// data.js — server data loading, local fallback, default data, settings
// Depends on: state.js, api.js, auth.js, accounts.js, theme.js

function getStorageKey() {
    if (telegramUser?.telegram_id) return 'miniTodoBackup_' + telegramUser.telegram_id;
    const userId = getCookie('user_name');
    return userId ? 'miniTodoBackup_web_' + userId : 'miniTodoBackup';
}

function getCalendarEventsStorageKey() {
    return getStorageKey() + '_cal_ev';
}

async function loadUserData() {
    if (!telegramUser && !checkSession()) {
        loadLocalData();
        return;
    }

    try {
        // If we have queued offline ops — replay them first, then fetch fresh data
        if (queueLength() > 0) {
            await replayQueue();
        }

        const response = await apiRequest('getLists');

        if (!response?.lists || !Array.isArray(response.lists)) {
            throw new Error('Invalid response format');
        }

        // Update user profile from server response
        if (response.user) {
            const providerMap = {
                'google':   'Google',
                'yandex':   'Яндекс',
                'telegram': 'Telegram',
                'web':      'Web'
            };

            state.user = {
                id:            response.user.id,
                first_name:    response.user.first_name,
                email:         response.user.email,
                auth_provider: response.user.auth_provider || 'web',
                telegram_id:   response.user.telegram_id,
                google_id:     response.user.google_id,
                yandex_id:     response.user.yandex_id
            };

            if (response.user.auth_provider) {
                localStorage.setItem('loginMethod', providerMap[response.user.auth_provider] || 'Web');
            }
        }

        updateLinkedAccounts();

        // Restore active list
        const previousActiveId = state.activeListId;
        const savedListId      = localStorage.getItem('activeListId');

        state.lists           = response.lists;
        state.calendarEvents  = Array.isArray(response.calendar_events) ? response.calendar_events : [];
        state.isOfflineMode   = false;
        // После response.lists
        // После response.lists
        state.lists.forEach(list => {
            if (list.tasks) {
                list.tasks.forEach(task => {
                    task.expanded = false;  // сворачиваем все задачи
                });
            }
        });
        if (savedListId && response.lists.some(l => l.id == savedListId)) {
            state.activeListId = parseInt(savedListId);
        } else if (previousActiveId && response.lists.some(l => l.id == previousActiveId)) {
            state.activeListId = previousActiveId;
        } else if (response.lists.length > 0) {
            state.activeListId = response.lists[0].id;
        }

        // Cache to localStorage
        localStorage.setItem(getStorageKey(), JSON.stringify(response.lists));
        localStorage.setItem(getCalendarEventsStorageKey(), JSON.stringify(state.calendarEvents));

        await loadTheme();
        render();
        updateUserInfo();

    } catch (error) {
        console.error('❌ Failed to load from server:', error);
        state.isOfflineMode = true;
        loadLocalData();
        updateUserInfo();
    }
}

function loadLocalData() {
    const saved = localStorage.getItem(getStorageKey());

    if (saved) {
        try {
            state.lists = JSON.parse(saved);
        } catch (e) {
            createDefaultData();
        }
    } else {
        createDefaultData();
    }

    try {
        const evSaved = localStorage.getItem(getCalendarEventsStorageKey());
        state.calendarEvents = evSaved ? JSON.parse(evSaved) : [];
        if (!Array.isArray(state.calendarEvents)) state.calendarEvents = [];
    } catch (e) {
        state.calendarEvents = [];
    }

    const savedListId = localStorage.getItem('activeListId');
    if (savedListId && state.lists.some(l => l.id == savedListId)) {
        state.activeListId = parseInt(savedListId);
    } else if (state.lists?.length > 0) {
        state.activeListId = state.lists[0].id;
    }

    render();
}

function createDefaultData() {
    const defaultName = state.user?.first_name
        ? 'Список ' + state.user.first_name
        : 'Мой список';

    state.lists = [
        {
            id:             Date.now(),
            name:           defaultName,
            completed_open: false,
            tasks: [
                {
                    id:        Date.now() + 1,
                    text:      '✅ Добро пожаловать в Mini Todo!',
                    completed: false,
                    expanded:  false,
                    notes:     'Это приветственная заметка. Здесь можно писать любые заметки к задаче!',
                    tags:      ['приветствие']
                },
                {
                    id:        Date.now() + 2,
                    text:      '📝 Нажми на задачу чтобы развернуть',
                    completed: false,
                    expanded:  false,
                    notes:     'В развернутом виде ты увидишь кнопки: 📅 для дедлайна, # для тегов, 📝 для заметок',
                    tags:      ['подсказка']
                },
                {
                    id:        Date.now() + 3,
                    text:      '🏷️ Добавляй теги, дедлайны и заметки',
                    completed: false,
                    expanded:  false,
                    deadline:  '2026-12-31',
                    notes:     'Заметки автоматически сохраняются. Попробуй написать что-нибудь здесь!',
                    tags:      ['фишки']
                }
            ]
        }
    ];

    localStorage.setItem(getStorageKey(), JSON.stringify(state.lists));
}