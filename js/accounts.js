// accounts.js — account merging, linked accounts display, unlink
// Depends on: state.js, api.js, modal.js

// ==================== HELPERS ====================

function getCurrentUserDisplay() {
    if (telegramUser && telegramUser.telegram_id) {
        return {
            name:   telegramUser.first_name || 'Telegram User',
            avatar: '🤖'
        };
    } else if (state.user) {
        let avatar = '🌐';
        if      (state.user.auth_provider === 'google')   avatar = '🔴';
        else if (state.user.auth_provider === 'yandex')   avatar = '🟡';
        else if (state.user.auth_provider === 'telegram') avatar = '🤖';

        return {
            name:   state.user.first_name || state.user.email || 'Пользователь',
            avatar: avatar
        };
    }
    return { name: 'Пользователь', avatar: '👤' };
}

function getCurrentUserEmail() {
    return state.user?.email || '';
}

// ==================== MERGE DIALOG ====================

function showMergeDialog() {
    const userInfo  = getCurrentUserDisplay();
    const userEmail = getCurrentUserEmail();

    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.id        = 'mergeModal';
    modal.innerHTML = `
        <div class="modal-content merge-modal-content">
            <div class="modal-title">🔄 Объединение аккаунтов</div>

            <div class="merge-current-account">
                <p class="merge-label">Текущий аккаунт:</p>
                <div class="current-account-card">
                    <span class="account-avatar-large">${userInfo.avatar}</span>
                    <div class="account-details">
                        <div class="account-name-large">${userInfo.name}</div>
                        ${userEmail ? `<div class="account-email">${userEmail}</div>` : ''}
                    </div>
                </div>

                <p class="merge-label">Войдите в аккаунт для объединения:</p>

                <div class="provider-buttons">
                    <button onclick="mergeWithProvider('telegram')" class="modal-btn provider-btn telegram-btn">
                        🤖 Войти через Telegram
                    </button>
                    <button onclick="mergeWithProvider('google')" class="modal-btn provider-btn google-btn">
                        🔴 Войти через Google
                    </button>
                    <button onclick="mergeWithProvider('yandex')" class="modal-btn provider-btn yandex-btn">
                        🟡 Войти через Яндекс
                    </button>
                </div>
            </div>

            <div class="merge-warning">
                <strong>⚠️ Важно:</strong> После объединения все задачи из обоих аккаунтов будут
                доступны в текущем. Второй аккаунт будет удален.
            </div>

            <div class="modal-actions">
                <button onclick="closeMergeModal()" class="modal-btn cancel">Отмена</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
}

function closeMergeModal() {
    const modal = document.getElementById('mergeModal');
    if (modal) modal.remove();
}

async function mergeWithProvider(provider) {
    const currentToken = getCookie('session_token');

    if (!currentToken) {
        alert('Ошибка: вы не авторизованы');
        return;
    }

    sessionStorage.setItem('merge_mode',     'true');
    sessionStorage.setItem('current_token',  currentToken);

    const width  = 600;
    const height = 700;
    const left   = (screen.width  - width)  / 2;
    const top    = (screen.height - height) / 2;

    const authWindow = window.open(
        `/auth.php?provider=${provider}&merge=1`,
        'Merge Account',
        `width=${width},height=${height},left=${left},top=${top},scrollbars=yes`
    );

    if (!authWindow) {
        alert('Пожалуйста, разрешите всплывающие окна для этого сайта');
        sessionStorage.removeItem('merge_mode');
        sessionStorage.removeItem('current_token');
        return;
    }

    const messageHandler = async function(event) {
        if (event.origin !== window.location.origin) return;

        if (event.data?.type === 'auth-success') {
            window.removeEventListener('message', messageHandler);
            clearInterval(checkInterval);

            if (authWindow && !authWindow.closed) authWindow.close();

            const secondaryToken = event.data.token;

            if (secondaryToken === currentToken) {
                alert('Ошибка: получен тот же токен. Возможно, вы уже вошли в этот аккаунт.');
                sessionStorage.removeItem('merge_mode');
                sessionStorage.removeItem('current_token');
                return;
            }

            try {
                showLoading('Объединение аккаунтов...');

                const result = await apiRequest('mergeAccounts', { secondary_token: secondaryToken });

                hideLoading();

                if (result?.success) {
                    alert('✅ Аккаунты успешно объединены!');
                    closeMergeModal();
                    sessionStorage.removeItem('merge_mode');
                    sessionStorage.removeItem('current_token');
                    await loadUserData();
                } else {
                    alert('❌ Ошибка при объединении: ' + (result.error || 'Неизвестная ошибка'));
                }

            } catch (error) {
                hideLoading();
                alert('❌ Ошибка при объединении: ' + error.message);
            }

        } else if (event.data?.type === 'auth-error') {
            window.removeEventListener('message', messageHandler);
            clearInterval(checkInterval);
            alert('❌ Ошибка входа: ' + (event.data.error || 'Неизвестная ошибка'));
            sessionStorage.removeItem('merge_mode');
            sessionStorage.removeItem('current_token');
        }
    };

    window.addEventListener('message', messageHandler);

    const checkInterval = setInterval(() => {
        if (authWindow && authWindow.closed) {
            clearInterval(checkInterval);
            window.removeEventListener('message', messageHandler);
            sessionStorage.removeItem('merge_mode');
            sessionStorage.removeItem('current_token');
        }
    }, 500);
}

// ==================== LINKED ACCOUNTS ====================

function updateLinkedAccounts() {
    if (!state.user) return;

    const telegramDiv = document.getElementById('telegramAccount');
    const googleDiv   = document.getElementById('googleAccount');
    const yandexDiv   = document.getElementById('yandexAccount');

    if (telegramDiv) {
        telegramDiv.style.display = state.user.telegram_id ? 'flex' : 'none';
        if (state.user.telegram_id) {
            document.getElementById('telegramName').textContent = state.user.first_name || 'Telegram User';
        }
    }

    if (googleDiv) {
        googleDiv.style.display = state.user.google_id ? 'flex' : 'none';
        if (state.user.google_id) {
            document.getElementById('googleEmail').textContent = state.user.email || 'Google Account';
        }
    }

    if (yandexDiv) {
        yandexDiv.style.display = state.user.yandex_id ? 'flex' : 'none';
        if (state.user.yandex_id) {
            document.getElementById('yandexEmail').textContent = state.user.email || 'Yandex Account';
        }
    }
}

async function unlinkAccount(provider) {
    if (!confirm(`Отвязать ${provider} аккаунт? Задачи останутся в текущем аккаунте.`)) return;

    try {
        await apiRequest('unlinkAccount', { provider });
        await loadUserData();
        updateLinkedAccounts();
        alert('✅ Аккаунт отвязан');
    } catch (error) {
        alert('❌ Ошибка при отвязке');
    }
}