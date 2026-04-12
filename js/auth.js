// auth.js — session, login screen, user info display, logout
// Depends on: state.js, api.js

function checkSession() {
    const sessionToken = getCookie('session_token');
    const userName     = getCookie('user_name');

    if (sessionToken) {
        state.user = {
            first_name: userName ? decodeURIComponent(userName) : 'Пользователь',
            fullName:   userName ? decodeURIComponent(userName) : 'Пользователь'
        };
        return true;
    }
    return false;
}

function showLoginScreen() {
    document.getElementById('loading').style.display     = 'none';
    document.getElementById('app').style.display         = 'none';
    document.getElementById('loginScreen').style.display = 'block';

    const userInfo = document.getElementById('userInfo');
    if (userInfo) userInfo.style.display = 'none';
}

function updateUserInfo() {
    const userInfoDiv      = document.getElementById('userInfo');
    const userNameSpan     = document.getElementById('userName');
    const userProviderSpan = document.getElementById('userProvider');
    const userAvatarSpan   = document.getElementById('userAvatar');
    const logoutBtn        = document.getElementById('logoutBtn');

    if (!userInfoDiv || !userNameSpan || !userProviderSpan || !userAvatarSpan) return;

    const sessionToken  = getCookie('session_token');
    const userNameCookie = getCookie('user_name');

    if (sessionToken && (userNameCookie || telegramUser || state.user)) {

        let displayName  = '';
        let provider     = 'Web';
        let avatar       = '🌐';
        let providerColor = '#7090a8'; // Mist accent — no more purple

        if (logoutBtn) {
            logoutBtn.classList.add('logout-btn-active');
            logoutBtn.title = 'Выйти из аккаунта';
        }

        if (telegramUser && telegramUser.telegram_id) {
            displayName   = telegramUser.first_name || telegramUser.username || 'Telegram User';
            provider      = 'Telegram';
            avatar        = '🤖';
            providerColor = '#0088cc';

        } else if (state.user) {
            displayName = state.user.first_name || state.user.fullName || userNameCookie || 'Пользователь';

            if (state.user.auth_provider) {
                const providerMap = {
                    'google':   { name: 'Google',   avatar: '🔴', color: '#DB4437' },
                    'yandex':   { name: 'Яндекс',   avatar: '🟡', color: '#FC3F1D' },
                    'telegram': { name: 'Telegram', avatar: '🤖', color: '#0088cc' },
                    'web':      { name: 'Web',       avatar: '🌐', color: '#7090a8' }
                };

                const p    = providerMap[state.user.auth_provider] || providerMap.web;
                provider      = p.name;
                avatar        = p.avatar;
                providerColor = p.color;

            } else {
                const savedProvider = localStorage.getItem('loginMethod');
                if (savedProvider) {
                    provider = savedProvider;
                    if (savedProvider === 'Google') {
                        avatar        = '🔴';
                        providerColor = '#DB4437';
                    } else if (savedProvider === 'Яндекс') {
                        avatar        = '🟡';
                        providerColor = '#FC3F1D';
                    }
                }
            }

        } else if (userNameCookie) {
            displayName = userNameCookie;
            const savedProvider = localStorage.getItem('loginMethod') || 'Web';
            provider = savedProvider;
            if (savedProvider === 'Google') {
                avatar        = '🔴';
                providerColor = '#DB4437';
            } else if (savedProvider === 'Яндекс') {
                avatar        = '🟡';
                providerColor = '#FC3F1D';
            }
        }

        if (displayName.length > 20) {
            displayName = displayName.substring(0, 17) + '...';
        }

        userNameSpan.textContent         = displayName;
        userProviderSpan.textContent     = provider;
        userAvatarSpan.textContent       = avatar;
        userProviderSpan.style.background = providerColor;

        userInfoDiv.style.display = 'flex';

    } else {
        if (logoutBtn) {
            logoutBtn.classList.remove('logout-btn-active');
            logoutBtn.title = 'Войти';
        }
        userInfoDiv.style.display = 'none';
    }
}

function logout() {
    stopVoiceInput();
    hideVoiceIndicator();

    document.cookie = 'session_token=; path=/; domain=askraft.ru; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    document.cookie = 'user_name=; path=/; domain=askraft.ru; expires=Thu, 01 Jan 1970 00:00:00 GMT';

    localStorage.removeItem('activeListId');
    localStorage.removeItem('loginMethod');
    localStorage.removeItem('theme');

    state.user          = null;
    telegramUser        = null;
    state.lists         = [];
    state.activeListId  = null;
    state.selectedTasks = [];
    state.selectionMode = false;

    updateUserInfo();

    document.getElementById('app').style.display         = 'none';
    document.getElementById('loginScreen').style.display = 'block';
}