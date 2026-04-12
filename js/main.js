// main.js — app entry point, event listeners, input handler
// Depends on: all other modules

// ==================== INIT ====================

document.addEventListener('DOMContentLoaded', async function() {
    const loadingEl = document.getElementById('loading');
    const appEl     = document.getElementById('app');

    const showApp = () => {
        loadingEl.style.display = 'none';
        appEl.style.display     = 'block';
        setupEventListeners();
    };

    try {
        // Telegram Mini App
        if (window.Telegram?.WebApp) {
            const tg   = window.Telegram.WebApp;
            tg.ready();
            tg.expand();

            const user = tg.initDataUnsafe?.user;
            if (user) {
                telegramUser = {
                    telegram_id: user.id,
                    first_name:  user.first_name  || '',
                    last_name:   user.last_name   || '',
                    username:    user.username    || ''
                };

                state.user = {
                    id:        user.id,
                    first_name: user.first_name || '',
                    last_name:  user.last_name  || '',
                    username:   user.username   || '',
                    fullName:   user.first_name || user.username || 'Пользователь'
                };

                state.isTelegramUser = true;
                state.isOfflineMode  = false;

                updateUserInfo();
                await loadUserData();
                showApp();
                return;
            }
        }

        // Web session
        if (checkSession()) {
            updateUserInfo();
            await loadUserData();
            showApp();
        } else {
            showLoginScreen();
        }

    } catch (error) {
        console.error('Initialization error:', error);
        // If we have cached local data, load it instead of showing the login screen
        const hasCachedData = localStorage.getItem('miniTodoBackup') ||
            Object.keys(localStorage).some(k => k.startsWith('miniTodoBackup_'));
        if (hasCachedData) {
            loadLocalData();
            showApp();
        } else {
            showLoginScreen();
        }
    }

    // Service Worker
    if ('serviceWorker' in navigator) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('/sw.js').catch(console.error);
        });
    }
});

// ==================== EVENT LISTENERS ====================

function setupEventListeners() {

    // Add task button
    on('addTaskBtn', 'click', (e) => { e.preventDefault(); addFromInput(); });

    // Task input — add on Enter, clear search on Escape, live search
    const taskInput = document.getElementById('taskInput');
    if (taskInput) {
        taskInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                if (!state.searchMode) addFromInput();
            }
            if (e.key === 'Escape' && state.searchMode) {
                state.searchMode       = false;
                state.searchQuery      = '';
                state.globalFilterMode = false;
                updateInputMode();
                render();
            }
        });

        taskInput.addEventListener('input', (e) => {
            if (state.searchMode) {
                state.searchQuery = e.target.value.toLowerCase();
                render();
            }
        });
    }

    // Calendar toggle
    on('calendarBtn', 'click', (e) => {
        e.preventDefault();
        if (state.calendarMode) {
            showTasksView();
            document.getElementById('calendarBtn').classList.remove('active');
            document.getElementById('tasksBtn').classList.remove('active');
        } else {
            openCalendar();
            document.getElementById('calendarBtn').classList.add('active');
            document.getElementById('tasksBtn').classList.remove('active');
        }
    });

    on('tasksBtn', 'click', (e) => {
        e.preventDefault();
        showTasksView();
        document.getElementById('tasksBtn').classList.add('active');
        document.getElementById('calendarBtn').classList.remove('active');
    });

    // Search toggle
    on('searchBtn',  'click', (e) => { e.preventDefault(); toggleSearchMode(); });

    // List actions
    on('renameList', 'click', (e) => { e.preventDefault(); renameList(); });
    on('deleteList', 'click', (e) => { e.preventDefault(); deleteList(); });

    // Completed section
    on('completedToggle', 'click', (e) => {
        e.preventDefault();
        if (!state.globalFilterMode) toggleCompletedOpen();
    });
    on('clearCompleted', 'click', (e) => {
        e.preventDefault();
        if (!state.globalFilterMode) clearCompleted();
    });

    // Modal backdrop close
    const modal = document.getElementById('modal');
    if (modal) {
        modal.addEventListener('click', (e) => {
            if (e.target === e.currentTarget) closeModal();
        });
    }

    // Settings panel
    on('settingsBtn',    'click', (e) => {
        e.preventDefault();
        document.getElementById('settingsPanel')?.classList.toggle('hidden');
    });
    on('closeSettings',  'click', (e) => {
        e.preventDefault();
        document.getElementById('settingsPanel')?.classList.add('hidden');
    });

    // Voice input
    on('voiceBtn', 'click', (e) => { e.preventDefault(); startVoiceInput(); });

    // Voice method selector
    const voiceMethodSelect = document.getElementById('voiceMethod');
    if (voiceMethodSelect) {
        voiceMethodSelect.value = localStorage.getItem('voiceMethod') || 'web';
        voiceMethodSelect.addEventListener('change', (e) => {
            localStorage.setItem('voiceMethod', e.target.value);
        });
    }

    // Logout — clone to remove any stale listeners
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
        const fresh = logoutBtn.cloneNode(true);
        logoutBtn.replaceWith(fresh);
        fresh.addEventListener('click', (e) => { e.preventDefault(); logout(); });
    }

    // Merge accounts
    on('mergeAccountsBtn', 'click', (e) => { e.preventDefault(); showMergeDialog(); });

    // Theme selector
    loadTheme();
    const themeSelect = document.getElementById('themeSelect');
    if (themeSelect) {
        themeSelect.addEventListener('change', (e) => saveTheme(e.target.value, true));
    }

    // Bulk selection
    on('selectBtn',    'click',  (e) => { e.preventDefault(); toggleSelectionMode(); });
    on('bulkCancelBtn','click',  (e) => { e.preventDefault(); toggleSelectionMode(); });
    on('bulkDeleteBtn','click',  (e) => { e.preventDefault(); deleteSelectedTasks(); });

    const bulkMoveSelect = document.getElementById('bulkMoveSelect');
    if (bulkMoveSelect) {
        bulkMoveSelect.onchange = function() {
            if (this.value) { moveSelectedTasks(this.value); this.value = ''; }
        };
    }

    // Ctrl+A to select all in selection mode
    document.addEventListener('keydown', (e) => {
        if (state.selectionMode && (e.ctrlKey || e.metaKey) && e.key === 'a') {
            e.preventDefault();
            selectAllTasks();
        }
    });
    // В setupEventListeners() добавь:

    // Крестик в шапке
    on('closeSettingsTop', 'click', (e) => {
        e.preventDefault();
        closeSettingsPanel();
    });

    // Свайп вниз для закрытия
    const settingsPanel = document.getElementById('settingsPanel');
    let startY = 0;
    let currentY = 0;

    settingsPanel.addEventListener('touchstart', (e) => {
        if (e.target.closest('.settings-content')) return; // не свайпаем, если скроллим контент
        startY = e.touches[0].clientY;
    }, { passive: true });

    settingsPanel.addEventListener('touchmove', (e) => {
        if (!startY) return;
        currentY = e.touches[0].clientY;
        const diff = currentY - startY;
        
        if (diff > 0) { // тянем вниз
            e.preventDefault();
            settingsPanel.style.transform = `translateY(${diff}px)`;
        }
    }, { passive: false });

    settingsPanel.addEventListener('touchend', (e) => {
        if (!startY) return;
        const diff = currentY - startY;
        
        if (diff > 100) { // если протянули больше 100px — закрываем
            closeSettingsPanel();
        } else {
            settingsPanel.style.transform = ''; // возвращаем на место
        }
        
        startY = 0;
        currentY = 0;
    });

    // Функция закрытия с анимацией
    function closeSettingsPanel() {
        const panel = document.getElementById('settingsPanel');
        panel.classList.add('closing');
        setTimeout(() => {
            panel.classList.add('hidden');
            panel.classList.remove('closing');
            panel.style.transform = ''; // сбрасываем transform от свайпа
        }, 200);
    }

    // Обнови существующий обработчик для кнопки закрытия внизу
    const oldCloseBtn = document.getElementById('closeSettings');
    if (oldCloseBtn) {
        oldCloseBtn.addEventListener('click', (e) => {
            e.preventDefault();
            closeSettingsPanel();
        });
    }

    // При открытии панели сбрасываем трансформ
    document.getElementById('settingsBtn')?.addEventListener('click', () => {
        const panel = document.getElementById('settingsPanel');
        panel.classList.remove('hidden', 'closing');
        panel.style.transform = '';
    });
}

// ==================== ADD FROM INPUT ====================

function addFromInput() {
    const input = document.getElementById('taskInput');
    if (input?.value.trim()) {
        addTask(input.value.trim());
        input.value = '';
    }
}

// ==================== HELPERS ====================

// Attach a single event listener to an element by id — null-safe
function on(id, event, handler) {
    document.getElementById(id)?.addEventListener(event, handler);
}