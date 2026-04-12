// script.js - Mini Todo с поддержкой OAuth
const API_URL = '/api.php';


const state = {
    lists: [],
    activeListId: null,
    searchMode: false,
    searchQuery: "",
    activeTag: null,
    activeDeadline: null,
    globalFilterMode: false,
    isTelegramUser: false,
    isOfflineMode: false,
    user: null,
    selectionMode: false,
    selectedTasks: [],
    selectAll: false
};

let telegramUser = null;

// ==================== ГОЛОСОВОЙ ВВОД ====================
let mediaRecorder = null;
let audioChunks = [];
let recordingTimeout = null;

// ==================== ФУНКЦИИ АВТОРИЗАЦИИ ====================

// Получение куки с декодированием
function getCookie(name) {
    const value = `; ${document.cookie}`;
    const parts = value.split(`; ${name}=`);
    if (parts.length === 2) {
        let cookieValue = parts.pop().split(';').shift();
        try {
            return decodeURIComponent(cookieValue);
        } catch (e) {
            return cookieValue;
        }
    }
    return null;
}

// Проверка сессии
function checkSession() {
    const sessionToken = getCookie('session_token');
    let userName = getCookie('user_name');
    
    
    // Достаточно только токена!
    if (sessionToken) {
        state.user = { 
            first_name: userName ? decodeURIComponent(userName) : 'Пользователь', 
            fullName: userName ? decodeURIComponent(userName) : 'Пользователь' 
        };
        return true;
    }
    return false;
}

// Показать экран входа
function showLoginScreen() {
    document.getElementById('loading').style.display = 'none';
    document.getElementById('app').style.display = 'none';
    document.getElementById('loginScreen').style.display = 'block';
    
    const userInfo = document.getElementById('userInfo');
    if (userInfo) userInfo.style.display = 'none';
    
}

// ==================== ИНФОРМАЦИЯ О ПОЛЬЗОВАТЕЛЕ ====================

// Обновление информации о пользователе
function updateUserInfo() {
    const userInfoDiv = document.getElementById('userInfo');
    const userNameSpan = document.getElementById('userName');
    const userProviderSpan = document.getElementById('userProvider');
    const userAvatarSpan = document.getElementById('userAvatar');
    const logoutBtn = document.getElementById('logoutBtn');
    
    if (!userInfoDiv || !userNameSpan || !userProviderSpan || !userAvatarSpan) return;
    
    const sessionToken = getCookie('session_token');
    const userNameCookie = getCookie('user_name');
    

    if (sessionToken && (userNameCookie || telegramUser || state.user)) {
        
        let displayName = '';
        let provider = 'Web';
        let avatar = '🌐';
        let providerColor = '#667eea';
        
        if (logoutBtn) {
            logoutBtn.classList.add('logout-btn-active');
            logoutBtn.title = 'Выйти из аккаунта';
        }
        
        if (telegramUser && telegramUser.telegram_id) {
            displayName = telegramUser.first_name || telegramUser.username || 'Telegram User';
            provider = 'Telegram';
            avatar = '🤖';
            providerColor = '#0088cc';
        }
        else if (state.user) {
            displayName = state.user.first_name || state.user.fullName || userNameCookie || 'Пользователь';
            
            if (state.user.auth_provider) {
                const providerMap = {
                    'google': { name: 'Google', avatar: '🔴', color: '#DB4437' },
                    'yandex': { name: 'Яндекс', avatar: '🟡', color: '#FC3F1D' },
                    'telegram': { name: 'Telegram', avatar: '🤖', color: '#0088cc' },
                    'web': { name: 'Web', avatar: '🌐', color: '#667eea' }
                };
                
                const p = providerMap[state.user.auth_provider] || providerMap.web;
                provider = p.name;
                avatar = p.avatar;
                providerColor = p.color;
            } else {
                const savedProvider = localStorage.getItem('loginMethod');
                if (savedProvider) {
                    provider = savedProvider;
                    if (savedProvider === 'Google') {
                        avatar = '🔴';
                        providerColor = '#DB4437';
                    } else if (savedProvider === 'Яндекс') {
                        avatar = '🟡';
                        providerColor = '#FC3F1D';
                    }
                }
            }
        }
        else if (userNameCookie) {
            displayName = userNameCookie;
            const savedProvider = localStorage.getItem('loginMethod') || 'Web';
            provider = savedProvider;
            if (savedProvider === 'Google') {
                avatar = '🔴';
                providerColor = '#DB4437';
            } else if (savedProvider === 'Яндекс') {
                avatar = '🟡';
                providerColor = '#FC3F1D';
            }
        }
        
        if (displayName.length > 20) {
            displayName = displayName.substring(0, 17) + '...';
        }
        
        userNameSpan.textContent = displayName;
        userProviderSpan.textContent = provider;
        userAvatarSpan.textContent = avatar;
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

// Функция выхода
function logout() {
    stopVoiceInput();
    hideVoiceIndicator();
    
    document.cookie = 'session_token=; path=/; domain=kozyrev.site; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    document.cookie = 'user_name=; path=/; domain=kozyrev.site; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    
    localStorage.removeItem('activeListId');
    localStorage.removeItem('loginMethod');
    localStorage.removeItem('theme');
    
    state.user = null;
    telegramUser = null;
    state.lists = [];
    state.activeListId = null;
    state.selectedTasks = [];
    state.selectionMode = false;
    
    updateUserInfo();
    
    document.getElementById('app').style.display = 'none';
    document.getElementById('loginScreen').style.display = 'block';
}

// ==================== API ФУНКЦИИ ====================

async function apiRequest(method, data = {}) {
    const requestData = {
        ...data,
        telegram_id: telegramUser?.telegram_id || null
    };
        // Добавляем session_token если есть
    const sessionToken = getCookie('session_token');
    if (sessionToken) {
        requestData.session_token = sessionToken;
    }

    if (telegramUser) {
        requestData.first_name = telegramUser.first_name;
        requestData.last_name = telegramUser.last_name;
        requestData.username = telegramUser.username;
    }

    try {
        const options = {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(requestData)
        };

        if (window.Telegram?.WebApp?.initData) {
            options.headers['Authorization'] = window.Telegram.WebApp.initData;
        }

        const url = API_URL + '?method=' + method;

        const response = await fetch(url, options);

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const result = await response.json();

        if (result.error) {
            throw new Error(result.error);
        }

        return result;
    } catch (error) {
        console.error('❌ API Request failed (' + method + '):', error);
        throw error;
    }
}

// ==================== ИНИЦИАЛИЗАЦИЯ ====================

document.addEventListener('DOMContentLoaded', async function() {
    const loadingEl = document.getElementById('loading');
    const appEl = document.getElementById('app');
    
    try {
        const isTelegramWebApp = window.Telegram && window.Telegram.WebApp;
        
        if (isTelegramWebApp) {
           
            const tg = window.Telegram.WebApp;
            tg.ready();
            tg.expand();
            
            if (tg.initDataUnsafe && tg.initDataUnsafe.user) {
                const user = tg.initDataUnsafe.user;
                telegramUser = {
                    telegram_id: user.id,
                    first_name: user.first_name || '',
                    last_name: user.last_name || '',
                    username: user.username || ''
                };
                
                state.user = {
                    id: user.id,
                    first_name: user.first_name || '',
                    last_name: user.last_name || '',
                    username: user.username || '',
                    fullName: user.first_name || (user.username || 'Пользователь')
                };
                
                state.isTelegramUser = true;
                state.isOfflineMode = false;
                
               
                updateUserInfo();
                
                await loadUserData();
                
                loadingEl.style.display = 'none';
                appEl.style.display = 'block';
                setupEventListeners();
                return;
            }
        }
        
        if (checkSession()) {
            updateUserInfo();
            
            await loadUserData();
            loadingEl.style.display = 'none';
            appEl.style.display = 'block';
            setupEventListeners();
        } else {
            showLoginScreen();
        }
        
    } catch (error) {
        console.error('Initialization error:', error);
        showLoginScreen();
    }
    
    if ('serviceWorker' in navigator) {
        window.addEventListener('load', function() {
            navigator.serviceWorker.register('/sw.js').catch(console.error);
        });
    }
});

// ==================== ЗАГРУЗКА ДАННЫХ ====================

async function loadUserData() {
    if (!telegramUser && !checkSession()) {
        loadLocalData();
        return;
    }
    
    let userId = telegramUser?.telegram_id;
    
    if (!userId && checkSession()) {
        userId = 'web_' + (getCookie('user_name') || 'user');
    }

    try {
        
        const response = await apiRequest('getLists');
        
        if (response && response.lists && Array.isArray(response.lists)) {
            
            if (response.user) {
                state.user = {
                    id: response.user.id,
                    first_name: response.user.first_name,
                    email: response.user.email,
                    auth_provider: response.user.auth_provider || 'web',
                    telegram_id: response.user.telegram_id,
                    google_id: response.user.google_id,
                    yandex_id: response.user.yandex_id
                };
                
                if (response.user.auth_provider) {
                    const providerMap = {
                        'google': 'Google',
                        'yandex': 'Яндекс',
                        'telegram': 'Telegram',
                        'web': 'Web'
                    };
                    localStorage.setItem('loginMethod', providerMap[response.user.auth_provider] || 'Web');
                }
            }
            
            updateLinkedAccounts();
            
            var previousActiveId = state.activeListId;
            state.lists = response.lists;
            state.isOfflineMode = false;
            
            var savedListId = localStorage.getItem('activeListId');
            
            if (savedListId && response.lists.some(l => l.id == savedListId)) {
                state.activeListId = parseInt(savedListId);
            } 
            else if (previousActiveId && response.lists.some(l => l.id == previousActiveId)) {
                state.activeListId = previousActiveId;
            }
            else if (response.lists.length > 0) {
                state.activeListId = response.lists[0].id;
            }
            
            var storageKey = userId ? 'miniTodoBackup_' + userId : 'miniTodoBackup';
            localStorage.setItem(storageKey, JSON.stringify(response.lists));
            
            await loadSettings();
            await loadTheme();
            render();
            
            updateUserInfo();
            
        } else {
            throw new Error('Invalid response format');
        }
    } catch (error) {
        console.error('❌ Failed to load from server:', error);
        state.isOfflineMode = true;
        loadLocalData();
        updateUserInfo();
    }
}

function loadLocalData() {
    
    var storageKey = 'miniTodoBackup';
    if (telegramUser && telegramUser.telegram_id) {
        storageKey = 'miniTodoBackup_' + telegramUser.telegram_id;
    }
    
    var savedLists = localStorage.getItem(storageKey);
    
    if (savedLists) {
        try {
            state.lists = JSON.parse(savedLists);
        } catch (e) {
            createDefaultData();
        }
    } else {
        createDefaultData();
    }
    
    var savedListId = localStorage.getItem('activeListId');
    if (savedListId && state.lists.some(l => l.id == savedListId)) {
        state.activeListId = parseInt(savedListId);
    } else if (state.lists && state.lists.length > 0) {
        state.activeListId = state.lists[0].id;
    }
    
    render();
}

function createDefaultData() {
    var defaultName = 'Мой список';
    if (state.user && state.user.first_name) {
        defaultName = 'Список ' + state.user.first_name;
    }
    
    state.lists = [
        {
            id: Date.now(),
            name: defaultName,
            completed_open: false,
            tasks: [
                {
                    id: Date.now() + 1,
                    text: '✅ Добро пожаловать в Mini Todo!',
                    completed: false,
                    expanded: false,
                    notes: 'Это приветственная заметка. Здесь можно писать любые заметки к задаче!',
                    tags: ['приветствие']
                },
                {
                    id: Date.now() + 2,
                    text: '📝 Нажми на задачу чтобы развернуть',
                    completed: false,
                    expanded: false,
                    notes: 'В развернутом виде ты увидишь кнопки: 📅 для дедлайна, # для тегов, 📝 для заметок',
                    tags: ['подсказка']
                },
                {
                    id: Date.now() + 3,
                    text: '🏷️ Добавляй теги, дедлайны и заметки',
                    completed: false,
                    expanded: false,
                    deadline: '2026-12-31',
                    notes: 'Заметки автоматически сохраняются. Попробуй написать что-нибудь здесь!',
                    tags: ['фишки']
                }
            ]
        }
    ];
    
    var storageKey = 'miniTodoBackup';
    if (telegramUser && telegramUser.telegram_id) {
        storageKey = 'miniTodoBackup_' + telegramUser.telegram_id;
    }
    localStorage.setItem(storageKey, JSON.stringify(state.lists));
}

async function loadSettings() {
    if (!telegramUser || !telegramUser.telegram_id) return;
    
    try {
        var settings = await apiRequest('getSettings');
        if (settings && settings.dark_mode) {
            document.body.classList.add('dark');
            var darkToggle = document.getElementById('darkModeToggle');
            if (darkToggle) darkToggle.checked = true;
        }
    } catch (error) {
    }
}

// ==================== ТЕМЫ ====================
function loadTheme() {
    // Сначала пробуем загрузить с сервера
    if (!state.isOfflineMode && (telegramUser || checkSession())) {
        apiRequest('getSettings')
            .then(settings => {
                if (settings && settings.theme) {
                    saveTheme(settings.theme, false);
                } else {
                    // Если нет на сервере - грузим из localStorage
                    const localTheme = localStorage.getItem('theme') || 'corporate';
                    saveTheme(localTheme, true); // true = отправить на сервер
                }
            })
            .catch(() => {
                // Ошибка - грузим из localStorage
                const localTheme = localStorage.getItem('theme') || 'corporate';
                saveTheme(localTheme, false);
            });
    } else {
        // Офлайн - только localStorage
        const localTheme = localStorage.getItem('theme') || 'corporate';
        saveTheme(localTheme, false);
    }
}

function saveTheme(theme, syncToServer = true) {
    localStorage.setItem('theme', theme);
    document.body.className = theme === 'corporate' ? '' : 'theme-' + theme;
    
    document.body.classList.add('theme-changing');
    setTimeout(function() {
        document.body.classList.remove('theme-changing');
    }, 500);
    
    // Отправляем на сервер
    if (syncToServer && !state.isOfflineMode && (telegramUser || checkSession())) {
        apiRequest('updateSettings', { theme: theme })
            .catch(error => console.error('Failed to save theme to server:', error));
    }
}

// ==================== РАБОТА СО СПИСКАМИ ====================
function getActiveList() {
    if (!state.lists || !Array.isArray(state.lists) || !state.activeListId) {
        return null;
    }
    
    for (var i = 0; i < state.lists.length; i++) {
        if (state.lists[i].id === state.activeListId) {
            return state.lists[i];
        }
    }
    return null;
}

function setActiveList(listId) {
    if (listId) {
        state.activeListId = listId;
        localStorage.setItem('activeListId', listId);
    }
}

async function createList() {
    var nextNumber = (state.lists && state.lists.length ? state.lists.length : 0) + 1;
    var defaultName = 'Лист ' + nextNumber;

    openModal({
        title: "Создать новый список",
        value: defaultName,
        onConfirm: async function(name) {
            if (!state.isOfflineMode && (telegramUser || checkSession())) {
                try {
                    var result = await apiRequest('createList', { name: name });
                    if (result && result.success) {
                        await loadUserData();
                        setActiveList(result.id);
                    }
                } catch (error) {
                    console.error('Create list error:', error);
                    createListLocal(name);
                }
            } else {
                createListLocal(name);
            }
        }
    });
}

function createListLocal(name) {
    var newList = {
        id: Date.now(),
        name: name,
        completed_open: false,
        tasks: []
    };
    
    if (!state.lists || !Array.isArray(state.lists)) {
        state.lists = [];
    }
    
    state.lists.push(newList);
    setActiveList(newList.id);
    
    var storageKey = 'miniTodoBackup';
    if (telegramUser && telegramUser.telegram_id) {
        storageKey = 'miniTodoBackup_' + telegramUser.telegram_id;
    }
    localStorage.setItem(storageKey, JSON.stringify(state.lists));
    render();
}

async function renameList() {
    var list = getActiveList();
    if (!list) return;
    
    openModal({
        title: "Переименовать список",
        value: list.name,
        onConfirm: async function(newName) {
            if (!state.isOfflineMode && (telegramUser || checkSession())) {
                try {
                    await apiRequest('renameList', {
                        listId: list.id,
                        name: newName
                    });
                    await loadUserData();
                    setActiveList(list.id);
                } catch (error) {
                    console.error('Rename list error:', error);
                    renameListLocal(list.id, newName);
                }
            } else {
                renameListLocal(list.id, newName);
            }
        }
    });
}

function renameListLocal(listId, newName) {
    for (var i = 0; i < state.lists.length; i++) {
        if (state.lists[i].id === listId) {
            state.lists[i].name = newName;
            break;
        }
    }
    var storageKey = 'miniTodoBackup';
    if (telegramUser && telegramUser.telegram_id) {
        storageKey = 'miniTodoBackup_' + telegramUser.telegram_id;
    }
    localStorage.setItem(storageKey, JSON.stringify(state.lists));
    render();
}

async function deleteList() {
    if (!state.lists || state.lists.length <= 1) {
        alert("Должен быть хотя бы один список");
        return;
    }

    var list = getActiveList();
    if (!list) return;
    
    var hasTasks = list.tasks && list.tasks.length > 0;

    if (hasTasks) {
        if (!confirm('Удалить список "' + list.name + '" с ' + list.tasks.length + ' задачами?')) {
            return;
        }
    }

    if (!state.isOfflineMode && (telegramUser || checkSession())) {
        try {
            await apiRequest('deleteList', { listId: list.id });
            await loadUserData();
        } catch (error) {
            console.error('Delete list error:', error);
            deleteListLocal(list.id);
        }
    } else {
        deleteListLocal(list.id);
    }
}

function deleteListLocal(listId) {
    var newLists = [];
    for (var i = 0; i < state.lists.length; i++) {
        if (state.lists[i].id !== listId) {
            newLists.push(state.lists[i]);
        }
    }
    state.lists = newLists;
    
    if (state.lists.length > 0) {
        setActiveList(state.lists[0].id);
    }
    
    var storageKey = 'miniTodoBackup';
    if (telegramUser && telegramUser.telegram_id) {
        storageKey = 'miniTodoBackup_' + telegramUser.telegram_id;
    }
    localStorage.setItem(storageKey, JSON.stringify(state.lists));
    render();
}

// ==================== РАБОТА С ЗАДАЧАМИ ====================
async function addTask(text) {
    var list = getActiveList();
    if (!list) return;
    
    if (!list.tasks) {
        list.tasks = [];
    }
    
    if (!state.isOfflineMode && (telegramUser || checkSession())) {
        try {
            var result = await apiRequest('addTask', {
                listId: list.id,
                text: text
            });
            
            if (result && result.success) {
                await loadUserData();
                setActiveList(list.id);
            }
        } catch (error) {
            console.error('Add task error:', error);
            addTaskLocal(list.id, text);
        }
    } else {
        addTaskLocal(list.id, text);
    }
}

function addTaskLocal(listId, text) {
    for (var i = 0; i < state.lists.length; i++) {
        if (state.lists[i].id === listId) {
            var list = state.lists[i];
            if (!list.tasks) list.tasks = [];
            
            var newTask = {
                id: Date.now(),
                text: text,
                completed: false,
                expanded: false,
                deadline: null,
                notes: '',
                tags: []
            };
            list.tasks.unshift(newTask);
            break;
        }
    }
    var storageKey = 'miniTodoBackup';
    if (telegramUser && telegramUser.telegram_id) {
        storageKey = 'miniTodoBackup_' + telegramUser.telegram_id;
    }
    localStorage.setItem(storageKey, JSON.stringify(state.lists));
    render();
}

async function toggleTask(id) {
    
    var currentListId = state.activeListId;
    
    if (!state.isOfflineMode && (telegramUser || checkSession())) {
        try {
            await apiRequest('toggleTask', { taskId: id });
            await loadUserData();
            setActiveList(currentListId);
        } catch (error) {
            console.error('Toggle task error:', error);
            toggleTaskLocal(id);
        }
    } else {
        toggleTaskLocal(id);
    }
}

function toggleTaskLocal(id) {
    for (var i = 0; i < state.lists.length; i++) {
        var list = state.lists[i];
        if (!list.tasks) continue;
        
        for (var j = 0; j < list.tasks.length; j++) {
            if (list.tasks[j].id === id) {
                list.tasks[j].completed = !list.tasks[j].completed;
                break;
            }
        }
    }
    var storageKey = 'miniTodoBackup';
    if (telegramUser && telegramUser.telegram_id) {
        storageKey = 'miniTodoBackup_' + telegramUser.telegram_id;
    }
    localStorage.setItem(storageKey, JSON.stringify(state.lists));
    render();
}

async function renameTask(taskId) {
    var currentListId = state.activeListId;
    
    for (var i = 0; i < state.lists.length; i++) {
        var list = state.lists[i];
        if (!list.tasks) continue;
        
        for (var j = 0; j < list.tasks.length; j++) {
            var task = list.tasks[j];
            if (task.id === taskId) {
                openModal({
                    title: "Переименовать задачу",
                    value: task.text,
                    onConfirm: async function(newName) {
                        if (!state.isOfflineMode && (telegramUser || checkSession())) {
                            try {
                                await apiRequest('updateTask', {
                                    taskId: taskId,
                                    text: newName
                                });
                                await loadUserData();
                                setActiveList(currentListId);
                            } catch (error) {
                                console.error('Rename task error:', error);
                                task.text = newName;
                                var storageKey = 'miniTodoBackup';
                                if (telegramUser && telegramUser.telegram_id) {
                                    storageKey = 'miniTodoBackup_' + telegramUser.telegram_id;
                                }
                                localStorage.setItem(storageKey, JSON.stringify(state.lists));
                                render();
                            }
                        } else {
                            task.text = newName;
                            var storageKey = 'miniTodoBackup';
                            if (telegramUser && telegramUser.telegram_id) {
                                storageKey = 'miniTodoBackup_' + telegramUser.telegram_id;
                            }
                            localStorage.setItem(storageKey, JSON.stringify(state.lists));
                            render();
                        }
                    }
                });
                return;
            }
        }
    }
}

async function deleteTask(taskId) {
    
    var currentListId = state.activeListId;
    
    if (!state.isOfflineMode && (telegramUser || checkSession())) {
        try {
            await apiRequest('deleteTask', { taskId: taskId });
            await loadUserData();
            setActiveList(currentListId);
        } catch (error) {
            console.error('Delete task error:', error);
            deleteTaskLocal(taskId);
        }
    } else {
        deleteTaskLocal(taskId);
    }
}

function deleteTaskLocal(taskId) {
    for (var i = 0; i < state.lists.length; i++) {
        var list = state.lists[i];
        if (!list.tasks) continue;
        
        var newTasks = [];
        for (var j = 0; j < list.tasks.length; j++) {
            if (list.tasks[j].id !== taskId) {
                newTasks.push(list.tasks[j]);
            }
        }
        list.tasks = newTasks;
    }
    var storageKey = 'miniTodoBackup';
    if (telegramUser && telegramUser.telegram_id) {
        storageKey = 'miniTodoBackup_' + telegramUser.telegram_id;
    }
    localStorage.setItem(storageKey, JSON.stringify(state.lists));
    render();
}

async function toggleExpand(id) {
    var list = getActiveList();
    if (!list || !list.tasks) return;
    
    var task = null;
    for (var i = 0; i < list.tasks.length; i++) {
        if (list.tasks[i].id === id) {
            task = list.tasks[i];
            break;
        }
    }
    
    if (!task) return;
    
    var newExpanded = !task.expanded;
    
    for (var i = 0; i < list.tasks.length; i++) {
        list.tasks[i].expanded = (list.tasks[i].id === id) ? newExpanded : false;
    }
    
    render();
    
    if (!state.isOfflineMode && (telegramUser || checkSession())) {
        try {
            await apiRequest('updateTask', {
                taskId: id,
                expanded: newExpanded
            });
        } catch (error) {
            console.error('Toggle expand error:', error);
        }
    }
}

async function updateTaskDeadline(taskId, deadline) {
    var currentListId = state.activeListId;
    
    if (!state.isOfflineMode && (telegramUser || checkSession())) {
        try {
            await apiRequest('updateTask', {
                taskId: taskId,
                deadline: deadline
            });
            await loadUserData();
            setActiveList(currentListId);
        } catch (error) {
            console.error('Update deadline error:', error);
            updateTaskDeadlineLocal(taskId, deadline);
        }
    } else {
        updateTaskDeadlineLocal(taskId, deadline);
    }
}

function updateTaskDeadlineLocal(taskId, deadline) {
    for (var i = 0; i < state.lists.length; i++) {
        var list = state.lists[i];
        if (!list.tasks) continue;
        
        for (var j = 0; j < list.tasks.length; j++) {
            if (list.tasks[j].id === taskId) {
                list.tasks[j].deadline = deadline || null;
                break;
            }
        }
    }
    var storageKey = 'miniTodoBackup';
    if (telegramUser && telegramUser.telegram_id) {
        storageKey = 'miniTodoBackup_' + telegramUser.telegram_id;
    }
    localStorage.setItem(storageKey, JSON.stringify(state.lists));
    render();
}

// ==================== РАБОТА С ЗАМЕТКАМИ ====================
async function updateTaskNotes(taskId, notes) {
    
    var updated = false;
    for (var i = 0; i < state.lists.length; i++) {
        var list = state.lists[i];
        if (!list.tasks) continue;
        
        for (var j = 0; j < list.tasks.length; j++) {
            if (list.tasks[j].id === taskId) {
                list.tasks[j].notes = notes;
                updated = true;
                break;
            }
        }
        if (updated) break;
    }
    
    var storageKey = 'miniTodoBackup';
    if (telegramUser && telegramUser.telegram_id) {
        storageKey = 'miniTodoBackup_' + telegramUser.telegram_id;
    }
    localStorage.setItem(storageKey, JSON.stringify(state.lists));
    
    if (!state.isOfflineMode && (telegramUser || checkSession())) {
        try {
            await apiRequest('updateTask', {
                taskId: taskId,
                notes: notes
            });
        } catch (error) {
            console.error('Update notes error:', error);
        }
    }
}

// ==================== РАБОТА С ТЕГАМИ ====================
async function addTagToTask(taskId, tagName) {
    var currentListId = state.activeListId;
    
    if (!state.isOfflineMode && (telegramUser || checkSession())) {
        try {
            await apiRequest('addTag', {
                taskId: taskId,
                tagName: tagName
            });
            await loadUserData();
            setActiveList(currentListId);
        } catch (error) {
            console.error('Add tag error:', error);
            addTagToTaskLocal(taskId, tagName);
        }
    } else {
        addTagToTaskLocal(taskId, tagName);
    }
}

function addTagToTaskLocal(taskId, tagName) {
    for (var i = 0; i < state.lists.length; i++) {
        var list = state.lists[i];
        if (!list.tasks) continue;
        
        for (var j = 0; j < list.tasks.length; j++) {
            if (list.tasks[j].id === taskId) {
                if (!list.tasks[j].tags) {
                    list.tasks[j].tags = [];
                }
                if (list.tasks[j].tags.indexOf(tagName) === -1) {
                    list.tasks[j].tags.push(tagName);
                }
                break;
            }
        }
    }
    var storageKey = 'miniTodoBackup';
    if (telegramUser && telegramUser.telegram_id) {
        storageKey = 'miniTodoBackup_' + telegramUser.telegram_id;
    }
    localStorage.setItem(storageKey, JSON.stringify(state.lists));
    render();
}

async function removeTagFromTask(taskId, tagName) {
    var currentListId = state.activeListId;
    
    if (!state.isOfflineMode && (telegramUser || checkSession())) {
        try {
            await apiRequest('removeTag', {
                taskId: taskId,
                tagName: tagName
            });
            await loadUserData();
            setActiveList(currentListId);
        } catch (error) {
            console.error('Remove tag error:', error);
            removeTagFromTaskLocal(taskId, tagName);
        }
    } else {
        removeTagFromTaskLocal(taskId, tagName);
    }
}

function removeTagFromTaskLocal(taskId, tagName) {
    for (var i = 0; i < state.lists.length; i++) {
        var list = state.lists[i];
        if (!list.tasks) continue;
        
        for (var j = 0; j < list.tasks.length; j++) {
            if (list.tasks[j].id === taskId && list.tasks[j].tags) {
                var newTags = [];
                for (var k = 0; k < list.tasks[j].tags.length; k++) {
                    if (list.tasks[j].tags[k] !== tagName) {
                        newTags.push(list.tasks[j].tags[k]);
                    }
                }
                list.tasks[j].tags = newTags;
                break;
            }
        }
    }
    var storageKey = 'miniTodoBackup';
    if (telegramUser && telegramUser.telegram_id) {
        storageKey = 'miniTodoBackup_' + telegramUser.telegram_id;
    }
    localStorage.setItem(storageKey, JSON.stringify(state.lists));
    render();
}

// ==================== РАБОТА С ВЫПОЛНЕННЫМИ ====================
async function toggleCompletedOpen() {
    var list = getActiveList();
    if (!list) return;
    
    var currentListId = state.activeListId;
    
    if (!state.isOfflineMode && (telegramUser || checkSession())) {
        try {
            await apiRequest('toggleCompletedOpen', {
                listId: list.id,
                open: !list.completed_open
            });
            await loadUserData();
            setActiveList(currentListId);
        } catch (error) {
            console.error('Toggle completed error:', error);
            list.completed_open = !list.completed_open;
            var storageKey = 'miniTodoBackup';
            if (telegramUser && telegramUser.telegram_id) {
                storageKey = 'miniTodoBackup_' + telegramUser.telegram_id;
            }
            localStorage.setItem(storageKey, JSON.stringify(state.lists));
            render();
        }
    } else {
        list.completed_open = !list.completed_open;
        var storageKey = 'miniTodoBackup';
        if (telegramUser && telegramUser.telegram_id) {
            storageKey = 'miniTodoBackup_' + telegramUser.telegram_id;
        }
        localStorage.setItem(storageKey, JSON.stringify(state.lists));
        render();
    }
}

async function clearCompleted() {
    var list = getActiveList();
    if (!list) return;
    
    var currentListId = state.activeListId;
    
    if (!state.isOfflineMode && (telegramUser || checkSession())) {
        try {
            await apiRequest('clearCompleted', { listId: list.id });
            await loadUserData();
            setActiveList(currentListId);
        } catch (error) {
            console.error('Clear completed error:', error);
            clearCompletedLocal(list.id);
        }
    } else {
        clearCompletedLocal(list.id);
    }
}

function clearCompletedLocal(listId) {
    for (var i = 0; i < state.lists.length; i++) {
        if (state.lists[i].id === listId) {
            var list = state.lists[i];
            if (!list.tasks) return;
            
            var newTasks = [];
            for (var j = 0; j < list.tasks.length; j++) {
                if (!list.tasks[j].completed) {
                    newTasks.push(list.tasks[j]);
                }
            }
            list.tasks = newTasks;
            break;
        }
    }
    
    var storageKey = 'miniTodoBackup';
    if (telegramUser && telegramUser.telegram_id) {
        storageKey = 'miniTodoBackup_' + telegramUser.telegram_id;
    }
    localStorage.setItem(storageKey, JSON.stringify(state.lists));
    render();
}

// ==================== РЕЖИМ ПОИСКА ====================
function toggleSearchMode() {
    state.searchMode = !state.searchMode;
    state.searchQuery = "";

    if (state.searchMode) {
        state.globalFilterMode = true;
    } else {
        state.globalFilterMode = false;
    }

    updateInputMode();
    render();
}

function updateInputMode() {
    var input = document.getElementById("taskInput");
    var addBtn = document.getElementById("addTaskBtn");
    
    if (!input || !addBtn) return;

    if (state.searchMode) {
        input.placeholder = "Начните поиск...";
        input.value = state.searchQuery || "";
        input.classList.add("search-mode");

        addBtn.textContent = "✕";
        addBtn.onclick = function() {
            state.searchQuery = "";
            state.searchMode = false;
            state.globalFilterMode = false;
            updateInputMode();
            render();
        };
    } else {
        input.placeholder = "Добавить задачу...";
        input.value = "";
        input.classList.remove("search-mode");

        addBtn.textContent = "+";
        addBtn.onclick = addFromInput;
    }
}

// ==================== ФИЛЬТРЫ ====================
function activateTag(tag) {
    state.activeTag = tag;
    state.activeDeadline = null;
    state.globalFilterMode = true;
    render();
}

function activateDeadline(date) {
    state.activeDeadline = date;
    state.activeTag = null;
    state.globalFilterMode = true;
    render();
}

function clearFilters() {
    state.activeTag = null;
    state.activeDeadline = null;
    state.globalFilterMode = false;
    state.searchMode = false;
    state.searchQuery = "";
    updateInputMode();
    render();
}

// ==================== МОДАЛЬНЫЕ ОКНА ====================
function openModal(options) {
    var title = options.title;
    var value = options.value !== undefined ? options.value : "";
    var onConfirm = options.onConfirm;
    var showInput = options.showInput !== undefined ? options.showInput : true;
    var showExtra = options.showExtra || false;
    var extraHTML = options.extraHTML || '';
    
    var modal = document.getElementById("modal");
    var modalTitle = document.getElementById("modal-title");
    var modalInput = document.getElementById("modal-input");
    var modalExtra = document.getElementById("modal-extra");
    var confirmBtn = document.getElementById("modal-confirm");
    var cancelBtn = document.getElementById("modal-cancel");

    if (!modal || !modalTitle || !modalInput || !confirmBtn || !cancelBtn) return;

    modalTitle.textContent = title;
    modalInput.value = value;
    modalInput.style.display = showInput ? "block" : "none";
    
    // Добавляем дополнительный контент если есть
    if (showExtra && modalExtra) {
        modalExtra.innerHTML = extraHTML;
        modalExtra.style.display = "block";
    } else if (modalExtra) {
        modalExtra.style.display = "none";
    }

    modal.classList.remove("hidden");

    // Убираем старые обработчики
    confirmBtn.onclick = null;
    cancelBtn.onclick = null;
    modalInput.onkeydown = null;

    function escHandler(e) {
        if (e.key === "Escape") {
            closeModal();
            document.removeEventListener("keydown", escHandler);
        }
    }

    document.addEventListener("keydown", escHandler);

    if (showInput) {
        setTimeout(function() {
            modalInput.focus();
            modalInput.select();
        }, 100);

        modalInput.onkeydown = function(e) {
            if (e.key === "Enter") {
                e.preventDefault();
                confirmBtn.click();
            }
        };
    }

    confirmBtn.onclick = function() {
        var inputValue = modalInput.value.trim();
        if (showInput && !inputValue) return;

        document.removeEventListener("keydown", escHandler);
        closeModal();
        if (onConfirm) onConfirm(inputValue);
    };

    cancelBtn.onclick = function() {
        document.removeEventListener("keydown", escHandler);
        closeModal();
    };
}

function closeModal() {
    var modal = document.getElementById("modal");
    if (modal) {
        modal.classList.add("hidden");
    }
}

// ==================== ОБЪЕДИНЕНИЕ АККАУНТОВ ====================
function getCurrentUserDisplay() {
    if (telegramUser && telegramUser.telegram_id) {
        return {
            name: telegramUser.first_name || 'Telegram User',
            avatar: '🤖'
        };
    } else if (state.user) {
        let avatar = '🌐';
        if (state.user.auth_provider === 'google') avatar = '🔴';
        else if (state.user.auth_provider === 'yandex') avatar = '🟡';
        else if (state.user.auth_provider === 'telegram') avatar = '🤖';
        
        return {
            name: state.user.first_name || state.user.email || 'Пользователь',
            avatar: avatar
        };
    }
    return {
        name: 'Пользователь',
        avatar: '👤'
    };
}

function getCurrentUserEmail() {
    if (state.user && state.user.email) {
        return state.user.email;
    }
    return '';
}

function showMergeDialog() {
    const userInfo = getCurrentUserDisplay();
    const userEmail = getCurrentUserEmail();
    
    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.id = 'mergeModal';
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
                <strong>⚠️ Важно:</strong> После объединения все задачи из обоих аккаунтов будут доступны в текущем. Второй аккаунт будет удален.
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
    if (modal) {
        modal.remove();
    }
}

async function mergeWithProvider(provider) {
    
    const currentToken = getCookie('session_token');
    
    if (!currentToken) {
        alert('Ошибка: вы не авторизованы');
        return;
    }
    
    sessionStorage.setItem('merge_mode', 'true');
    sessionStorage.setItem('current_token', currentToken);
    
    const width = 600;
    const height = 700;
    const left = (screen.width - width) / 2;
    const top = (screen.height - height) / 2;
    
    const url = `/auth.php?provider=${provider}&merge=1`;
    
    const authWindow = window.open(
        url,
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
        
        if (event.origin !== window.location.origin) {
            return;
        }
        
        if (event.data && event.data.type === 'auth-success') {
            
            window.removeEventListener('message', messageHandler);
            clearInterval(checkInterval);
            
            if (authWindow && !authWindow.closed) {
                authWindow.close();
            }
            
            const secondaryToken = event.data.token;
            
            if (secondaryToken === currentToken) {
                console.error('❌ Tokens are identical!');
                alert('Ошибка: получен тот же токен. Возможно, вы уже вошли в этот аккаунт.');
                sessionStorage.removeItem('merge_mode');
                sessionStorage.removeItem('current_token');
                return;
            }
            
            try {
                showLoading('Объединение аккаунтов...');
                
                const result = await apiRequest('mergeAccounts', {
                    secondary_token: secondaryToken
                });
                
                hideLoading();
                
                if (result && result.success) {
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
                console.error('Merge error:', error);
                alert('❌ Ошибка при объединении: ' + error.message);
            }
        } else if (event.data && event.data.type === 'auth-error') {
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
            
            if (sessionStorage.getItem('merge_mode') === 'true') {
                sessionStorage.removeItem('merge_mode');
                sessionStorage.removeItem('current_token');
            }
        }
    }, 500);
}

function updateLinkedAccounts() {
    if (!state.user) return;
    
    const telegramDiv = document.getElementById('telegramAccount');
    const googleDiv = document.getElementById('googleAccount');
    const yandexDiv = document.getElementById('yandexAccount');
    
    if (telegramDiv) {
        if (state.user.telegram_id) {
            telegramDiv.style.display = 'flex';
            document.getElementById('telegramName').textContent = state.user.first_name || 'Telegram User';
        } else {
            telegramDiv.style.display = 'none';
        }
    }
    
    if (googleDiv) {
        if (state.user.google_id) {
            googleDiv.style.display = 'flex';
            document.getElementById('googleEmail').textContent = state.user.email || 'Google Account';
        } else {
            googleDiv.style.display = 'none';
        }
    }
    
    if (yandexDiv) {
        if (state.user.yandex_id) {
            yandexDiv.style.display = 'flex';
            document.getElementById('yandexEmail').textContent = state.user.email || 'Yandex Account';
        } else {
            yandexDiv.style.display = 'none';
        }
    }
}

async function unlinkAccount(provider) {
    if (!confirm(`Отвязать ${provider} аккаунт? Задачи останутся в текущем аккаунте.`)) return;
    
    try {
        await apiRequest('unlinkAccount', { provider: provider });
        await loadUserData();
        updateLinkedAccounts();
        alert('✅ Аккаунт отвязан');
    } catch (error) {
        console.error('Unlink error:', error);
        alert('❌ Ошибка при отвязке');
    }
}

function showLoading(message = 'Загрузка...') {
    const loader = document.createElement('div');
    loader.id = 'mergeLoader';
    loader.className = 'loading-overlay';
    loader.innerHTML = `
        <div class="loading-content">
            <div class="loading-spinner"></div>
            <div>${message}</div>
        </div>
    `;
    document.body.appendChild(loader);
}

function hideLoading() {
    const loader = document.getElementById('mergeLoader');
    if (loader) {
        loader.remove();
    }
}

// ==================== ОТРИСОВКА ====================
function render() {
    renderTabs();
    renderFilterBar();
    renderTasks();
}

function renderTabs() {
    var tabsEl = document.getElementById("tabs");
    if (!tabsEl) return;
    
    tabsEl.innerHTML = "";
    
    if (state.globalFilterMode) {
        var tabsWrapper = document.getElementById("tabs");
        if (tabsWrapper) tabsWrapper.classList.add("hidden");
        return;
    } else {
        var tabsWrapper = document.getElementById("tabs");
        if (tabsWrapper) tabsWrapper.classList.remove("hidden");
    }
    
    if (!state.lists || !Array.isArray(state.lists)) {
        return;
    }
    
    var sortedLists = [...state.lists].sort((a, b) => (a.position || 0) - (b.position || 0));
    
    for (var i = 0; i < sortedLists.length; i++) {
        var list = sortedLists[i];
        var tab = document.createElement("div");
        tab.className = "tab" + (list.id === state.activeListId ? " active" : "");
        tab.textContent = list.id === state.activeListId ? list.name : (i + 1).toString();
        tab.setAttribute('data-list-id', list.id);
        
        tab.onclick = function(e) {
            if (!e.target.classList.contains('move-list-btn')) {
                var listId = parseInt(this.getAttribute('data-list-id'));
                if (listId) {
                    setActiveList(listId);
                    render();
                }
            }
        };
        
        if (window.innerWidth > 768) {
            tab.setAttribute('draggable', 'true');
            
            tab.addEventListener('dragstart', function(e) {
                e.dataTransfer.setData('text/plain', this.getAttribute('data-list-id'));
                this.classList.add('dragging');
            });
            
            tab.addEventListener('dragend', function(e) {
                this.classList.remove('dragging');
                document.querySelectorAll('.tab').forEach(t => t.classList.remove('drag-over'));
            });
            
            tab.addEventListener('dragover', function(e) {
                e.preventDefault();
                if (!this.classList.contains('dragging')) {
                    this.classList.add('drag-over');
                }
            });
            
            tab.addEventListener('dragleave', function(e) {
                this.classList.remove('drag-over');
            });
            
            tab.addEventListener('drop', function(e) {
                e.preventDefault();
                this.classList.remove('drag-over');
                
                var draggedId = parseInt(e.dataTransfer.getData('text/plain'));
                var targetId = parseInt(this.getAttribute('data-list-id'));
                
                if (draggedId === targetId) return;
                
                var draggedIndex = -1;
                var targetIndex = -1;
                
                for (var j = 0; j < state.lists.length; j++) {
                    if (state.lists[j].id === draggedId) draggedIndex = j;
                    if (state.lists[j].id === targetId) targetIndex = j;
                }
                
                if (draggedIndex === -1 || targetIndex === -1) return;
                
                var draggedList = state.lists[draggedIndex];
                state.lists.splice(draggedIndex, 1);
                state.lists.splice(targetIndex, 0, draggedList);
                
                for (var j = 0; j < state.lists.length; j++) {
                    state.lists[j].position = j;
                }
                
                var storageKey = 'miniTodoBackup';
                if (telegramUser && telegramUser.telegram_id) {
                    storageKey = 'miniTodoBackup_' + telegramUser.telegram_id;
                }
                localStorage.setItem(storageKey, JSON.stringify(state.lists));
                
                if (!state.isOfflineMode && telegramUser && telegramUser.telegram_id) {
                    apiRequest('reorderLists', {
                        listIds: state.lists.map(l => l.id)
                    }).catch(console.error);
                }
                
                render();
            });
        }
        
        tabsEl.appendChild(tab);
    }

    var plus = document.createElement("div");
    plus.className = "tab";
    plus.textContent = "+";
    plus.onclick = function(e) {
        e.preventDefault();
        createList();
    };
    tabsEl.appendChild(plus);
}

var draggedListId = null;

function handleDragStart(e) {
    draggedListId = parseInt(e.target.getAttribute('data-list-id'));
    e.dataTransfer.setData('text/plain', draggedListId);
    e.dataTransfer.effectAllowed = 'move';
    e.target.classList.add('dragging');
    e.target.style.opacity = '0.5';
}

function handleDragEnd(e) {
    e.target.classList.remove('dragging');
    e.target.style.opacity = '';
    
    document.querySelectorAll('.tab').forEach(tab => {
        tab.classList.remove('drag-over');
    });
}

function handleDragOver(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    
    var tab = e.target.closest('.tab');
    if (tab && !tab.classList.contains('dragging')) {
        tab.classList.add('drag-over');
    }
}

function handleDrop(e) {
    e.preventDefault();
    
    e.target.classList.remove('drag-over');
    
    var targetTab = e.target.closest('.tab');
    if (!targetTab) return;
    
    var targetListId = parseInt(targetTab.getAttribute('data-list-id'));
    
    if (!targetListId || draggedListId === targetListId) return;
    
    var draggedIndex = -1;
    var targetIndex = -1;
    
    for (var i = 0; i < state.lists.length; i++) {
        if (state.lists[i].id === draggedListId) {
            draggedIndex = i;
        }
        if (state.lists[i].id === targetListId) {
            targetIndex = i;
        }
    }
    
    if (draggedIndex === -1 || targetIndex === -1) return;
    
    var draggedList = state.lists[draggedIndex];
    state.lists.splice(draggedIndex, 1);
    state.lists.splice(targetIndex, 0, draggedList);
    
    for (var i = 0; i < state.lists.length; i++) {
        state.lists[i].position = i;
    }
    
    var storageKey = 'miniTodoBackup';
    if (telegramUser && telegramUser.telegram_id) {
        storageKey = 'miniTodoBackup_' + telegramUser.telegram_id;
    }
    localStorage.setItem(storageKey, JSON.stringify(state.lists));
    
    if (!state.isOfflineMode && telegramUser && telegramUser.telegram_id) {
        saveListOrder();
    }
    
    render();
}
// ==================== УВЕДОМЛЕНИЯ ====================
function showNotification(message, type = 'success', duration = 2000) {
    // Удаляем предыдущее уведомление, если есть
    const oldToast = document.querySelector('.notification-toast');
    if (oldToast) oldToast.remove();
    
    // Создаем новое
    const toast = document.createElement('div');
    toast.className = `notification-toast ${type}`;
    toast.innerHTML = `
        <span>${message}</span>
        <button onclick="this.parentElement.remove()">✕</button>
    `;
    
    document.body.appendChild(toast);
    
    // Автоматически скрываем через duration
    setTimeout(() => {
        if (toast.parentElement) {
            toast.remove();
        }
    }, duration);
}
async function saveListOrder() {
    var listIds = state.lists.map(list => list.id);
    
    if (!state.isOfflineMode && (telegramUser || checkSession())) {
        try {
            await apiRequest('reorderLists', {
                listIds: listIds
            });
        } catch (error) {
            console.error('❌ Failed to save list order:', error);
        }
    }
}

function renderFilterBar() {
    var bar = document.getElementById("filterBar");
    if (!bar) return;
    
    bar.innerHTML = "";

    if (!state.activeTag && !state.activeDeadline && !state.searchQuery) {
        bar.classList.add("hidden");
        return;
    }

    bar.classList.remove("hidden");

    if (state.searchMode && state.searchQuery) {
        var searchChip = document.createElement("div");
        searchChip.className = "active-filter-chip";

        var text = document.createElement("span");
        text.textContent = "🔎 " + state.searchQuery;

        var clearBtn = document.createElement("button");
        clearBtn.textContent = "✕";
        clearBtn.onclick = function(e) {
            e.preventDefault();
            state.searchQuery = "";
            state.searchMode = false;
            state.globalFilterMode = false;
            updateInputMode();
            render();
        };

        searchChip.appendChild(text);
        searchChip.appendChild(clearBtn);
        bar.appendChild(searchChip);
    }

    if (state.activeTag) {
        var tagChip = document.createElement("div");
        tagChip.className = "active-filter-chip";

        var text = document.createElement("span");
        text.textContent = "#" + state.activeTag;

        var clearBtn = document.createElement("button");
        clearBtn.textContent = "✕";
        clearBtn.onclick = function(e) {
            e.preventDefault();
            clearFilters();
        };

        tagChip.appendChild(text);
        tagChip.appendChild(clearBtn);
        bar.appendChild(tagChip);
    }

    if (state.activeDeadline) {
        var deadlineChip = document.createElement("div");
        deadlineChip.className = "active-filter-chip";

        try {
            var date = new Date(state.activeDeadline);
            var formatted = date.toLocaleDateString("ru-RU");
            var text = document.createElement("span");
            text.textContent = "📅 " + formatted;
        } catch (e) {
            var text = document.createElement("span");
            text.textContent = "📅 " + state.activeDeadline;
        }

        var clearBtn = document.createElement("button");
        clearBtn.textContent = "✕";
        clearBtn.onclick = function(e) {
            e.preventDefault();
            clearFilters();
        };

        deadlineChip.appendChild(text);
        deadlineChip.appendChild(clearBtn);
        bar.appendChild(deadlineChip);
    }
}

function renderTasks() {
    var taskList = document.getElementById("taskList");
    var completedList = document.getElementById("completedList");
    var completedSection = document.getElementById("completedSection");
    var completedToggle = document.getElementById("completedToggle");

    if (!taskList || !completedList || !completedSection || !completedToggle) return;

    taskList.innerHTML = "";
    completedList.innerHTML = "";
    
    if (!state.activeListId && state.lists && state.lists.length > 0) {
        state.activeListId = state.lists[0].id;
    }
    
    var tasksWithMeta = [];

    if (!state.lists || !Array.isArray(state.lists)) {
        return;
    }

    if (state.globalFilterMode) {
        for (var i = 0; i < state.lists.length; i++) {
            var list = state.lists[i];
            if (!list.tasks || !Array.isArray(list.tasks)) continue;
            
            for (var j = 0; j < list.tasks.length; j++) {
                var task = list.tasks[j];
                tasksWithMeta.push({
                    task: task,
                    listName: list.name,
                    listId: list.id
                });
            }
        }
    } else {
        var list = getActiveList();
        if (list && list.tasks && Array.isArray(list.tasks)) {
            for (var j = 0; j < list.tasks.length; j++) {
                var task = list.tasks[j];
                tasksWithMeta.push({
                    task: task,
                    listName: list.name,
                    listId: list.id
                });
            }
        }
    }
    
    var filtered = tasksWithMeta;

    if (state.activeTag) {
        filtered = filtered.filter(function(item) {
            return item.task.tags && Array.isArray(item.task.tags) && 
                   item.task.tags.indexOf(state.activeTag) !== -1;
        });
    }
    
    if (state.activeDeadline) {
        filtered = filtered.filter(function(item) {
            return item.task.deadline === state.activeDeadline;
        });
    }
    
    if (state.searchQuery) {
        var q = state.searchQuery.toLowerCase();
        filtered = filtered.filter(function(item) {
            var t = item.task;
            var inText = t.text && t.text.toLowerCase().indexOf(q) !== -1;
            var inNotes = t.notes && t.notes.toLowerCase().indexOf(q) !== -1;
            var inTags = false;
            
            if (t.tags && Array.isArray(t.tags)) {
                for (var i = 0; i < t.tags.length; i++) {
                    if (t.tags[i].toLowerCase().indexOf(q) !== -1) {
                        inTags = true;
                        break;
                    }
                }
            }
            
            return inText || inNotes || inTags;
        });
    }

    var activeItems = filtered.filter(function(item) { 
        return !item.task.completed; 
    });
    
    var completedItems = filtered.filter(function(item) { 
        return item.task.completed; 
    });

    for (var i = 0; i < activeItems.length; i++) {
        var item = activeItems[i];
        taskList.appendChild(
            createTaskElement(item.task, item.listName, item.listId)
        );
    }

    if (completedItems.length > 0) {
        completedSection.classList.remove("hidden");

        if (state.globalFilterMode) {
            completedToggle.textContent = "▼ Выполненные (" + completedItems.length + ")";
            
            for (var i = 0; i < completedItems.length; i++) {
                var item = completedItems[i];
                completedList.appendChild(
                    createTaskElement(item.task, item.listName, item.listId)
                );
            }
        } else {
            var list = getActiveList();
            if (list) {
                completedToggle.textContent = (list.completed_open ? "▲" : "▼") + 
                    " Выполненные (" + completedItems.length + ")";

                if (list.completed_open) {
                    for (var i = 0; i < completedItems.length; i++) {
                        var item = completedItems[i];
                        completedList.appendChild(
                            createTaskElement(item.task, item.listName, item.listId)
                        );
                    }
                }
            }
        }
    } else {
        completedSection.classList.add("hidden");
    }
}
function showReminderPicker(taskId, currentReminder) {
    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.id = 'reminderModal'; // добавим ID для удобства
    modal.innerHTML = `
        <div class="modal-content">
            <div class="modal-title">⏰ Напомнить о задаче</div>
            <input type="datetime-local" id="reminderDatetime" 
                   value="${currentReminder || ''}" 
                   class="modal-input" style="margin-bottom: 10px;">
            <div style="display: flex; gap: 10px; margin-bottom: 20px;">
                <button onclick="setQuickReminder(${taskId}, 15)" class="modal-btn">+15 мин</button>
                <button onclick="setQuickReminder(${taskId}, 60)" class="modal-btn">+1 час</button>
                <button onclick="setQuickReminder(${taskId}, 1440)" class="modal-btn">+1 день</button>
            </div>
            <div class="modal-actions">
                <button onclick="closeReminderModal()" class="modal-btn cancel">Отмена</button>
                <button onclick="saveReminder(${taskId})" class="modal-btn confirm">Сохранить</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
}

// Добавь эту функцию рядом с showReminderPicker
function closeReminderModal() {
    const modal = document.getElementById('reminderModal');
    if (modal) {
        modal.remove();
    }
}

function setQuickReminder(taskId, minutes) {
    const input = document.getElementById('reminderDatetime');
    if (!input) return;
    
    let date;
    
    // Если в инпуте уже есть значение - берем его
    if (input.value) {
        date = new Date(input.value);
        console.log("📅 Берем дату из инпута:", date.toLocaleString());
    } else {
        // Если нет - берем текущее время
        date = new Date();
        console.log("📅 Инпут пустой, берем текущее время:", date.toLocaleString());
    }
    
    // Добавляем минуты
    date.setMinutes(date.getMinutes() + minutes);
    
    // Форматируем для input datetime-local
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutesFormatted = String(date.getMinutes()).padStart(2, '0');
    
    const newValue = `${year}-${month}-${day}T${hours}:${minutesFormatted}`;
    
    console.log("➕ Добавляем", minutes, "минут → новое значение:", newValue);
    
    // Устанавливаем новое значение
    input.value = newValue;
    
    // Подсветка
    input.style.borderColor = 'var(--success-color)';
    setTimeout(() => {
        input.style.borderColor = '';
    }, 500);
}

async function saveReminder(taskId) {
    const modal = document.querySelector('.modal');
    const input = document.getElementById('reminderDatetime');
    
    if (!input || !input.value) {
        showNotification('Выберите дату и время', 'warning');
        return;
    }
    
    const datetime = input.value.replace('T', ' ') + ':00';
    
    // Показываем индикатор загрузки
    const confirmBtn = modal?.querySelector('.confirm');
    if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.textContent = '⏳';
    }
    
    try {
        await apiRequest('updateTask', {
            taskId: taskId,
            reminder: datetime
        });
        
        // Закрываем модальное окно
        if (modal) {
            modal.remove();
        }
        
        // Показываем уведомление
        const date = new Date(datetime);
        const formattedDate = date.toLocaleString('ru-RU', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
        showNotification(`⏰ Напоминание установлено на ${formattedDate}`, 'success');
        
        // Перезагружаем задачи чтобы показать чип с напоминанием
        await loadUserData();
        
    } catch (error) {
        showNotification('Ошибка при сохранении: ' + error.message, 'error');
        if (confirmBtn) {
            confirmBtn.disabled = false;
            confirmBtn.textContent = 'Сохранить';
        }
    }
    console.log("input in saveReminder", input.value);
}

// ==================== СОЗДАНИЕ ЭЛЕМЕНТА ЗАДАЧИ ====================
// ==================== СОЗДАНИЕ ЭЛЕМЕНТА ЗАДАЧИ ====================
function createTaskElement(task, listName, listId) {
    var div = document.createElement("div");
    div.className = "task";

    var main = document.createElement("div");
    main.className = "task-main";
    
    main.onclick = function(e) {
        e.stopPropagation();
        toggleExpand(task.id);
    };

    var left = document.createElement("div");
    left.className = "task-left";

    var checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = task.completed;
    
    checkbox.onclick = function(e) {
        e.stopPropagation();
        e.preventDefault();
        toggleTask(task.id);
    };

    var selectCheckbox = document.createElement("input");
    selectCheckbox.type = "checkbox";
    selectCheckbox.className = "task-checkbox hidden";
    selectCheckbox.checked = state.selectedTasks.includes(task.id);

    selectCheckbox.onclick = function(e) {
        e.stopPropagation();
        toggleTaskSelection(task.id);
        this.checked = state.selectedTasks.includes(task.id);
        div.classList.toggle('selected', this.checked);
    };

    left.appendChild(selectCheckbox);
    left.appendChild(checkbox);

    var textWrapper = document.createElement("div");
    textWrapper.className = "task-text-wrapper";

    var text = document.createElement("div");
    text.textContent = task.text;
    text.className = "task-text" + (task.completed ? " completed" : "");
    textWrapper.appendChild(text);

    if (task.notes && task.notes.trim()) {
        var notesIndicator = document.createElement("span");
        notesIndicator.className = "notes-indicator";
        notesIndicator.title = "Есть заметки";
        textWrapper.appendChild(notesIndicator);
    }

    left.appendChild(textWrapper);
    main.appendChild(left);
    div.appendChild(main);

    if (state.selectionMode) {
        selectCheckbox.classList.remove('hidden');
        checkbox.classList.add('hidden');
        div.classList.add('select-mode');
        if (state.selectedTasks.includes(task.id)) {
            div.classList.add('selected');
        }
    } else {
        selectCheckbox.classList.add('hidden');
        checkbox.classList.remove('hidden');
        div.classList.remove('select-mode', 'selected');
    }

    if (task.notes && task.notes.trim()) {
        var previewDiv = document.createElement("div");
        previewDiv.className = "notes-preview";
        
        var previewText = task.notes.trim();
        if (previewText.length > 30) {
            previewText = previewText.substring(0, 30) + "...";
        }
        previewDiv.innerHTML = "📝 " + previewText;
        div.appendChild(previewDiv);
    }

    if (task.tags && Array.isArray(task.tags) && task.tags.length) {
        var tagsDisplay = document.createElement("div");
        tagsDisplay.className = "task-tags";

        for (var i = 0; i < task.tags.length; i++) {
            var tag = task.tags[i];
            var tagEl = document.createElement("span");
            tagEl.className = "tag-chip";
            tagEl.textContent = "#" + tag;

            tagEl.onclick = (function(t) {
                return function(e) {
                    e.stopPropagation();
                    activateTag(t);
                };
            })(tag);

            tagsDisplay.appendChild(tagEl);
        }

        div.appendChild(tagsDisplay);
    }

    if (task.deadline) {
        var deadlineChip = document.createElement("span");
        deadlineChip.className = "deadline-chip";
        
        try {
            var date = new Date(task.deadline);
            var formatted = date.toLocaleDateString("ru-RU");
            deadlineChip.textContent = "📅 " + formatted;
        } catch (e) {
            deadlineChip.textContent = "📅 " + task.deadline;
        }

        deadlineChip.onclick = function(e) {
            e.stopPropagation();
            activateDeadline(task.deadline);
        };

        div.appendChild(deadlineChip);
    }

    // ===== ПОКАЗЫВАЕМ НАПОМИНАНИЕ, ЕСЛИ ОНО ЕСТЬ =====
    if (task.reminder) {
        var reminderChip = document.createElement("span");
        reminderChip.className = "reminder-chip";
        try {
            var remindDate = new Date(task.reminder);
            reminderChip.textContent = "⏰ " + remindDate.toLocaleString("ru-RU");
        } catch (e) {
            reminderChip.textContent = "⏰ " + task.reminder;
        }
        div.appendChild(reminderChip);
    }

    if (!task.expanded) return div;

    var expanded = document.createElement("div");
    expanded.className = "task-expanded";
    
    if (state.globalFilterMode && listName) {
        var listBadge = document.createElement("span");
        listBadge.className = "list-badge";
        listBadge.textContent = listName;
        expanded.appendChild(listBadge);
    }
    
    var tools = document.createElement("div");
    tools.className = "task-tools";

    // ===== КНОПКИ ИНСТРУМЕНТОВ =====
    var reminderBtn = document.createElement("button");
    reminderBtn.className = "icon-btn reminder-btn";
    reminderBtn.textContent = "⏰";
    reminderBtn.setAttribute('type', 'button');
    reminderBtn.title = "Установить напоминание";
    
    reminderBtn.onclick = function(e) {
        e.stopPropagation();
        e.preventDefault();
        showReminderPicker(task.id, task.reminder);
    };

    var deadlineBtn = document.createElement("button");
    deadlineBtn.className = "icon-btn deadline-btn";
    deadlineBtn.textContent = "📅";
    deadlineBtn.setAttribute('type', 'button');
    deadlineBtn.title = "Установить дедлайн";

    var tagsBtn = document.createElement("button");
    tagsBtn.className = "icon-btn tags-btn";
    tagsBtn.textContent = "#";
    tagsBtn.setAttribute('type', 'button');
    tagsBtn.title = "Добавить теги";

    var notesBtn = document.createElement("button");
    notesBtn.className = "icon-btn notes-btn";
    notesBtn.textContent = "📝";
    notesBtn.setAttribute('type', 'button');
    notesBtn.title = "Добавить заметку";

    // ===== ДОБАВЛЯЕМ КНОПКИ В ПРАВИЛЬНОМ ПОРЯДКЕ =====
    tools.appendChild(reminderBtn);  // ⏰ первой
    tools.appendChild(deadlineBtn);  // 📅 второй
    tools.appendChild(tagsBtn);      // # третьей
    tools.appendChild(notesBtn);     // 📝 четвертой
    expanded.appendChild(tools);

    // ===== ИНПУТ ДЛЯ ДЕДЛАЙНА =====
    var deadlineInput = document.createElement("input");
    deadlineInput.type = "date";
    deadlineInput.value = task.deadline || "";
    deadlineInput.className = "hidden-block";

    deadlineInput.onchange = function(e) {
        e.stopPropagation();
        updateTaskDeadline(task.id, e.target.value || null);
        deadlineInput.classList.add("hidden-block");
    };

    // ===== КОНТЕЙНЕР ДЛЯ ТЕГОВ =====
    var tagsContainer = document.createElement("div");
    tagsContainer.className = "tags-container hidden-block";

    var tagsList = document.createElement("div");
    tagsList.className = "tags-list";

    if (task.tags && Array.isArray(task.tags)) {
        for (var i = 0; i < task.tags.length; i++) {
            var tag = task.tags[i];
            var tagEl = document.createElement("span");
            tagEl.className = "tag";
            tagEl.textContent = "#" + tag;

            tagEl.onclick = (function(t) {
                return function(e) {
                    e.stopPropagation();
                    activateTag(t);
                };
            })(tag);
       
            var remove = document.createElement("span");
            remove.className = "tag-remove";
            remove.textContent = "×";
            
            remove.onclick = (function(t) {
                return function(e) {
                    e.stopPropagation();
                    removeTagFromTask(task.id, t);
                };
            })(tag);

            tagEl.appendChild(remove);
            tagsList.appendChild(tagEl);
        }
    }

    var tagInputWrapper = document.createElement("div");
    tagInputWrapper.className = "tag-input-wrapper";

    var tagInput = document.createElement("input");
    tagInput.type = "text";
    tagInput.placeholder = "Добавить тег...";
    tagInput.className = "tag-input";

    var addTagBtn = document.createElement("button");
    addTagBtn.className = "icon-btn add-tag-btn";
    addTagBtn.textContent = "➕";
    addTagBtn.setAttribute('type', 'button');

    function addTag() {
        var value = tagInput.value.trim().toLowerCase();
        if (!value) return;
        addTagToTask(task.id, value);
        tagInput.value = "";
    }

    tagInput.addEventListener("keydown", function(e) {
        e.stopPropagation();
        if (e.key === "Enter") {
            e.preventDefault();
            addTag();
        }
    });

    addTagBtn.onclick = function(e) {
        e.stopPropagation();
        addTag();
    };

    tagInputWrapper.appendChild(tagInput);
    tagInputWrapper.appendChild(addTagBtn);
    tagsContainer.appendChild(tagsList);
    tagsContainer.appendChild(tagInputWrapper);

    // ===== КОНТЕЙНЕР ДЛЯ ЗАМЕТОК =====
    var notesWrapper = document.createElement("div");
    notesWrapper.className = "notes-wrapper hidden-block";

    var notesSection = document.createElement("div");
    notesSection.className = "notes-section";

    var notesHeader = document.createElement("div");
    notesHeader.className = "notes-header";
    notesHeader.innerHTML = '<span class="notes-title">📝 Заметки</span> <span class="notes-hint">Enter для сохранения</span>';

    var notesInput = document.createElement("textarea");
    notesInput.rows = 3;
    notesInput.placeholder = "Напишите заметку... (Enter - сохранить, Shift+Enter - новая строка)";
    notesInput.value = task.notes || "";
    notesInput.className = "notes-textarea";

    var notesFooter = document.createElement("div");
    notesFooter.className = "notes-footer";

    var saveIndicator = document.createElement("span");
    saveIndicator.className = "save-indicator hidden";
    saveIndicator.textContent = "✓ Сохранено";

    notesFooter.appendChild(saveIndicator);
    notesSection.appendChild(notesHeader);
    notesSection.appendChild(notesInput);
    notesSection.appendChild(notesFooter);
    notesWrapper.appendChild(notesSection);

    var saveTimeout = null;
    var lastSavedValue = task.notes || "";

    function showSaved() {
        saveIndicator.classList.remove('hidden');
        saveIndicator.style.opacity = "1";
        if (saveTimeout) clearTimeout(saveTimeout);
        saveTimeout = setTimeout(function() {
            saveIndicator.classList.add('hidden');
        }, 2000);
    }

    notesInput.addEventListener("keydown", function(e) {
        e.stopPropagation();
        
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            notesInput.blur();
        }
    });

    notesInput.addEventListener("blur", function(e) {
        e.stopPropagation();
        var newValue = notesInput.value;
        if (newValue !== lastSavedValue) {
            updateTaskNotes(task.id, newValue);
            task.notes = newValue;
            lastSavedValue = newValue;
            showSaved();
        }
    });

    notesInput.addEventListener("input", function(e) {
        e.stopPropagation();
        if (notesInput.value !== lastSavedValue) {
            saveIndicator.classList.remove('hidden');
            saveIndicator.textContent = "✎ Редактируется...";
            saveIndicator.style.color = "#666";
        } else {
            saveIndicator.classList.add('hidden');
        }
    });

    expanded.appendChild(deadlineInput);
    expanded.appendChild(tagsContainer);
    expanded.appendChild(notesWrapper);

    // ===== ФУНКЦИЯ СКРЫТИЯ ВСЕХ БЛОКОВ =====
    function hideAll() {
        deadlineInput.classList.add("hidden-block");
        tagsContainer.classList.add("hidden-block");
        notesWrapper.classList.add("hidden-block");
    }

    // ===== ОБРАБОТЧИКИ КНОПОК =====
    reminderBtn.onclick = function(e) {
        e.stopPropagation();
        e.preventDefault();
        hideAll(); // скрываем другие блоки
        showReminderPicker(task.id, task.reminder);
    };

    deadlineBtn.onclick = function(e) {
        e.stopPropagation();
        e.preventDefault();
        var hidden = deadlineInput.classList.contains("hidden-block");
        hideAll();
        if (hidden) deadlineInput.classList.remove("hidden-block");
    };

    tagsBtn.onclick = function(e) {
        e.stopPropagation();
        e.preventDefault();
        var hidden = tagsContainer.classList.contains("hidden-block");
        hideAll();
        if (hidden) tagsContainer.classList.remove("hidden-block");
    };

    notesBtn.onclick = function(e) {
        e.stopPropagation();
        e.preventDefault();
        var hidden = notesWrapper.classList.contains("hidden-block");
        hideAll();
        if (hidden) {
            notesWrapper.classList.remove("hidden-block");
            notesInput.focus();
        }
    };

    // ===== ДЕЙСТВИЯ С ЗАДАЧЕЙ (РЕДАКТИРОВАТЬ/УДАЛИТЬ) =====
    var actions = document.createElement("div");
    actions.className = "task-actions";

    var editBtn = document.createElement("button");
    editBtn.className = "icon-btn edit-btn";
    editBtn.textContent = "✏️";
    editBtn.setAttribute('type', 'button');
    
    editBtn.onclick = function(e) {
        e.stopPropagation();
        e.preventDefault();
        renameTask(task.id);
    };

    var deleteBtn = document.createElement("button");
    deleteBtn.className = "icon-btn delete-btn";
    deleteBtn.textContent = "🗑️";
    deleteBtn.setAttribute('type', 'button');
    
    deleteBtn.onclick = function(e) {
        e.stopPropagation();
        e.preventDefault();
        deleteTask(task.id);
    };

    actions.appendChild(editBtn);
    actions.appendChild(deleteBtn);
    expanded.appendChild(actions);

    div.appendChild(expanded);
    return div;
}


// ==================== МАССОВЫЕ ДЕЙСТВИЯ ====================

function toggleSelectionMode() {
    state.selectionMode = !state.selectionMode;
    state.selectedTasks = [];
    state.selectAll = false;
    
    var selectBtn = document.getElementById('selectBtn');
    var bulkActions = document.getElementById('bulkActions');
    
    if (selectBtn) {
        selectBtn.classList.toggle('active', state.selectionMode);
        selectBtn.textContent = state.selectionMode ? '✓ Готово' : '🖱️ Выбрать';
    }
    
    if (bulkActions) {
        bulkActions.classList.toggle('hidden', !state.selectionMode);
    }
    
    if (state.selectionMode) {
        updateBulkMoveSelect();
    }
    
    render();
}

function updateBulkMoveSelect() {
    var select = document.getElementById('bulkMoveSelect');
    if (!select) return;
    
    while (select.options.length > 1) {
        select.remove(1);
    }
    
    var currentList = getActiveList();
    if (!currentList) return;
    
    for (var i = 0; i < state.lists.length; i++) {
        var list = state.lists[i];
        if (list.id !== currentList.id) {
            var option = document.createElement('option');
            option.value = list.id;
            option.textContent = list.name + ' (' + (list.tasks?.length || 0) + ')';
            select.appendChild(option);
        }
    }
}

function toggleTaskSelection(taskId) {
    var index = state.selectedTasks.indexOf(taskId);
    if (index === -1) {
        state.selectedTasks.push(taskId);
    } else {
        state.selectedTasks.splice(index, 1);
    }
    
    updateSelectedCount();
}

function updateSelectedCount() {
    var countSpan = document.getElementById('selectedCount');
    if (countSpan) {
        countSpan.textContent = state.selectedTasks.length;
    }
}

function selectAllTasks() {
    var list = getActiveList();
    if (!list || !list.tasks) return;
    
    state.selectAll = !state.selectAll;
    state.selectedTasks = [];
    
    if (state.selectAll) {
        for (var i = 0; i < list.tasks.length; i++) {
            state.selectedTasks.push(list.tasks[i].id);
        }
    }
    
    updateSelectedCount();
    render();
}

async function moveSelectedTasks(targetListId) {
    if (state.selectedTasks.length === 0) return;
    
    var sourceList = getActiveList();
    var targetList = null;
    
    for (var i = 0; i < state.lists.length; i++) {
        if (state.lists[i].id == targetListId) {
            targetList = state.lists[i];
            break;
        }
    }
    
    if (!targetList) return;
    
    if (!targetList.tasks) targetList.tasks = [];
    
    var tasksToMove = [];
    var remainingTasks = [];
    
    for (var i = 0; i < sourceList.tasks.length; i++) {
        var task = sourceList.tasks[i];
        if (state.selectedTasks.includes(task.id)) {
            tasksToMove.push({...task});
        } else {
            remainingTasks.push(task);
        }
    }
    
    targetList.tasks.push(...tasksToMove);
    sourceList.tasks = remainingTasks;
    
    var storageKey = 'miniTodoBackup';
    if (telegramUser && telegramUser.telegram_id) {
        storageKey = 'miniTodoBackup_' + telegramUser.telegram_id;
    }
    localStorage.setItem(storageKey, JSON.stringify(state.lists));
    
    if (!state.isOfflineMode && (telegramUser || checkSession())) {
        try {
            await apiRequest('moveTasks', {
                taskIds: state.selectedTasks,
                targetListId: targetListId
            });
        } catch (error) {
            console.error('Move tasks error:', error);
        }
    }
    
    toggleSelectionMode();
}

async function deleteSelectedTasks() {
    if (state.selectedTasks.length === 0) return;
    
    if (!confirm(`Удалить ${state.selectedTasks.length} задач?`)) return;
    
    var list = getActiveList();
    
    var remainingTasks = [];
    for (var i = 0; i < list.tasks.length; i++) {
        if (!state.selectedTasks.includes(list.tasks[i].id)) {
            remainingTasks.push(list.tasks[i]);
        }
    }
    
    list.tasks = remainingTasks;
    
    var storageKey = 'miniTodoBackup';
    if (telegramUser && telegramUser.telegram_id) {
        storageKey = 'miniTodoBackup_' + telegramUser.telegram_id;
    }
    localStorage.setItem(storageKey, JSON.stringify(state.lists));
    
    if (!state.isOfflineMode && (telegramUser || checkSession())) {
        for (var i = 0; i < state.selectedTasks.length; i++) {
            try {
                await apiRequest('deleteTask', { taskId: state.selectedTasks[i] });
            } catch (error) {
                console.error('Delete task error:', error);
            }
        }
    }
    
    toggleSelectionMode();
}

// ==================== ГОЛОСОВОЙ ВВОД ====================

function startVoiceInput() {
    const method = localStorage.getItem('voiceMethod') || 'web';
    
    if (method === 'whisper') {
        startVoiceInputWhisper();
    } else {
        startVoiceInputWeb();
    }
}

function startVoiceInputWeb() {
    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
        alert('Голосовой ввод не поддерживается вашим браузером. Используйте Whisper API в настройках.');
        return;
    }
    
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    
    recognition.lang = 'ru-RU';
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    
    showVoiceIndicator('web');
    
    recognition.onstart = () => {
    };
    
    recognition.onresult = (event) => {
        const text = event.results[0][0].transcript;
        
        addTask('🎤 ' + text);
        
        hideVoiceIndicator();
    };
    
    recognition.onerror = (event) => {
        console.error('❌ Ошибка Web Speech:', event.error);
        
        let errorMessage = 'Ошибка распознавания';
        if (event.error === 'not-allowed') {
            errorMessage = 'Доступ к микрофону запрещен';
        } else if (event.error === 'no-speech') {
            errorMessage = 'Ничего не услышал. Попробуйте еще раз.';
        } else if (event.error === 'network') {
            errorMessage = 'Ошибка сети. Попробуйте Whisper API в настройках.';
        }
        
        alert(errorMessage);
        hideVoiceIndicator();
    };
    
    recognition.onend = () => {
        hideVoiceIndicator();
    };
    
    try {
        recognition.start();
    } catch (error) {
        console.error('Failed to start recognition:', error);
        alert('Не удалось запустить голосовой ввод');
        hideVoiceIndicator();
    }
}

// Whisper API (точный, через сервер)
// Whisper API (точный, через сервер)
async function startVoiceInputWhisper() {
    // Если уже идет запись - останавливаем ее
    if (mediaRecorder && mediaRecorder.state === 'recording') {
        stopVoiceInput();
        return;
    }
    
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        
        showVoiceIndicator('whisper');
        
        // Используем MP3 кодек если поддерживается
        const options = { 
            mimeType: 'audio/mp4;codecs=mp4a.40.2' // MP4/AAC формат
        };
        
        // Проверяем поддержку MP4
        if (!MediaRecorder.isTypeSupported('audio/mp4;codecs=mp4a.40.2')) {
            options.mimeType = 'audio/webm;codecs=opus';
        }
        
        mediaRecorder = new MediaRecorder(stream, options);
        audioChunks = [];
        
        mediaRecorder.ondataavailable = (event) => {
            audioChunks.push(event.data);
        };
        
        mediaRecorder.onstop = async () => {
            hideVoiceIndicator();
            showVoiceIndicator('processing');
            
            
            if (audioChunks.length === 0) {
                console.error('🎤 Whisper: нет аудиоданных');
                alert('❌ Не удалось записать аудио');
                hideVoiceIndicator();
                stream.getTracks().forEach(track => track.stop());
                return;
            }
            
            // Создаем Blob с правильным типом
            const audioBlob = new Blob(audioChunks, { type: options.mimeType });
            
            if (audioBlob.size < 1000) {
                console.error('🎤 Whisper: аудио слишком маленькое');
                alert('❌ Запись слишком короткая');
                hideVoiceIndicator();
                stream.getTracks().forEach(track => track.stop());
                return;
            }
            
            // Конвертируем в MP3 если это WebM
            if (audioBlob.type.includes('webm')) {
                const mp3Blob = await convertWebMToMP3(audioBlob);
                await sendAudioToWhisper(mp3Blob);
            } else {
                await sendAudioToWhisper(audioBlob);
            }
            
            stream.getTracks().forEach(track => track.stop());
        };
        
        mediaRecorder.start();
        
        // Автоматически останавливаем через 7 секунд
        recordingTimeout = setTimeout(() => {
            if (mediaRecorder && mediaRecorder.state === 'recording') {
                stopVoiceInput();
            }
        }, 7000);
        
    } catch (error) {
        console.error('Microphone error:', error);
        alert('❌ Не удалось получить доступ к микрофону');
        hideVoiceIndicator();
    }
}

// Функция конвертации WebM в MP3
async function convertWebMToMP3(webmBlob) {
    return new Promise((resolve, reject) => {
        // Создаем аудио контекст
        const audioContext = new (window.AudioContext || window.webkitAudioContext)();
        const fileReader = new FileReader();
        
        fileReader.onload = async function() {
            try {
                // Декодируем аудио
                const audioBuffer = await audioContext.decodeAudioData(fileReader.result);
                
                // Создаем WAV буфер
                const wavBlob = audioBufferToWav(audioBuffer);
                
                // Здесь мы отправляем WAV, который Whisper точно понимает
                // WAV - это стандартный формат, который принимает Whisper
                resolve(wavBlob);
            } catch (error) {
                console.error('Ошибка конвертации:', error);
                // Если конвертация не удалась, отправляем как есть
                resolve(webmBlob);
            }
        };
        
        fileReader.onerror = () => {
            reject(new Error('Failed to read file'));
        };
        
        fileReader.readAsArrayBuffer(webmBlob);
    });
}

// Конвертация AudioBuffer в WAV Blob
function audioBufferToWav(buffer) {
    const numChannels = buffer.numberOfChannels;
    const sampleRate = buffer.sampleRate;
    const format = 1; // PCM
    const bitDepth = 16;
    
    let result = buffer.getChannelData(0);
    const samples = new Int16Array(result.length);
    
    // Конвертируем float в int16
    for (let i = 0; i < result.length; i++) {
        let s = Math.max(-1, Math.min(1, result[i]));
        samples[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
    }
    
    const dataSize = samples.length * 2; // 16-bit = 2 байта на сэмпл
    const headerSize = 44;
    const totalSize = headerSize + dataSize;
    
    const buffer_array = new ArrayBuffer(totalSize);
    const view = new DataView(buffer_array);
    
    // WAV Header
    writeString(view, 0, 'RIFF');
    view.setUint32(4, totalSize - 8, true);
    writeString(view, 8, 'WAVE');
    writeString(view, 12, 'fmt ');
    view.setUint32(16, 16, true); // fmt chunk size
    view.setUint16(20, format, true); // audio format
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * numChannels * 2, true); // byte rate
    view.setUint16(32, numChannels * 2, true); // block align
    view.setUint16(34, bitDepth, true); // bits per sample
    writeString(view, 36, 'data');
    view.setUint32(40, dataSize, true);
    
    // Write audio data
    for (let i = 0; i < samples.length; i++) {
        view.setInt16(44 + i * 2, samples[i], true);
    }
    
    return new Blob([buffer_array], { type: 'audio/wav' });
}

function writeString(view, offset, string) {
    for (let i = 0; i < string.length; i++) {
        view.setUint8(offset + i, string.charCodeAt(i));
    }
}

function stopVoiceInput() {
    if (recordingTimeout) {
        clearTimeout(recordingTimeout);
        recordingTimeout = null;
    }
    
    if (mediaRecorder && mediaRecorder.state === 'recording') {
        mediaRecorder.stop();
    }
}

// Отправка аудио на Whisper API
async function sendAudioToWhisper(audioBlob) {
    
    const formData = new FormData();
    formData.append('audio', audioBlob, 'voice.webm');
    
    
    try {
        
        const response = await fetch('/api.php?method=transcribe', {
            method: 'POST',
            body: formData
        });
        
        
        // Проверяем, что ответ вообще есть
        if (!response.ok) {
            console.error('🎤 Whisper: HTTP ошибка! Статус:', response.status);
            const errorText = await response.text();
            console.error('🎤 Whisper: Текст ошибки:', errorText);
            alert('❌ Ошибка сервера: ' + response.status);
            hideVoiceIndicator();
            return;
        }
        
        // Пробуем получить ответ как JSON
        let data;
        const responseText = await response.text();
        
        try {
            data = JSON.parse(responseText);
        } catch (e) {
            console.error('🎤 Whisper: Не удалось распарсить JSON:', e);
            alert('❌ Сервер вернул некорректный ответ');
            hideVoiceIndicator();
            return;
        }
        
        if (data.success && data.text) {
            addTask('🎤 ' + data.text);
            hideVoiceIndicator();
        } else {
            console.error('🎤 Whisper: ошибка распознавания:', data);
            alert('❌ Не удалось распознать речь: ' + (data.error || 'Неизвестная ошибка'));
            hideVoiceIndicator();
        }
    } catch (error) {
        console.error('🎤 Whisper: ИСКЛЮЧЕНИЕ:', error);
        console.error('🎤 Whisper: Имя ошибки:', error.name);
        console.error('🎤 Whisper: Сообщение:', error.message);
        console.error('🎤 Whisper: Стек:', error.stack);
        alert('❌ Ошибка при распознавании: ' + error.message);
        hideVoiceIndicator();
    }
}

// Показать индикатор записи
function showVoiceIndicator(mode = 'web') {
    const indicator = document.getElementById('voiceIndicator');
    const voiceBtn = document.getElementById('voiceBtn');
    
    if (!indicator) return;
    
    // Очищаем предыдущий таймер если был
    if (window.voiceTimerInterval) {
        clearInterval(window.voiceTimerInterval);
    }
    
    indicator.className = 'voice-indicator ' + mode;
    
    if (mode === 'processing') {
        indicator.innerHTML = `
            <div class="voice-pulse processing"></div>
            <span>⏳ Обработка...</span>
        `;
    } else if (mode === 'whisper') {
        indicator.innerHTML = `
            <div class="voice-pulse recording"></div>
            <span class="voice-timer">🎤 Запись (Whisper)... 7с</span>
            <button onclick="stopVoiceInput()" class="voice-stop">✕</button>
        `;
        
        let seconds = 7;
        const timerSpan = indicator.querySelector('.voice-timer');
        
        // Сохраняем интервал, чтобы можно было очистить
        window.voiceTimerInterval = setInterval(() => {
            seconds--;
            if (timerSpan && seconds > 0) {
                timerSpan.textContent = `🎤 Запись (Whisper)... ${seconds}с`;
            }
            if (seconds <= 0) {
                clearInterval(window.voiceTimerInterval);
            }
        }, 1000);
    } else {
        indicator.innerHTML = `
            <div class="voice-pulse recording"></div>
            <span>🎤 Говорите...</span>
        `;
    }
    
    indicator.classList.remove('hidden');
    
    if (voiceBtn) {
        voiceBtn.classList.add('recording');
    }
}

// Скрыть индикатор
function hideVoiceIndicator() {
    const indicator = document.getElementById('voiceIndicator');
    const voiceBtn = document.getElementById('voiceBtn');
    
    if (indicator) {
        indicator.classList.add('hidden');
    }
    
    if (voiceBtn) {
        voiceBtn.classList.remove('recording');
    }
    
    if (recordingTimeout) {
        clearTimeout(recordingTimeout);
        recordingTimeout = null;
    }
    
    // Очищаем таймер
    if (window.voiceTimerInterval) {
        clearInterval(window.voiceTimerInterval);
        window.voiceTimerInterval = null;
    }
}

// ==================== ОБРАБОТЧИКИ СОБЫТИЙ ====================

function setupEventListeners() {
    
    var addBtn = document.getElementById("addTaskBtn");
    if (addBtn) {
        addBtn.onclick = function(e) {
            e.preventDefault();
            addFromInput();
        };
    }

    var taskInput = document.getElementById("taskInput");
    if (taskInput) {
        taskInput.addEventListener("keydown", function(e) {
            if (e.key === "Enter") {
                e.preventDefault();
                if (!state.searchMode) {
                    addFromInput();
                }
            }

            if (e.key === "Escape" && state.searchMode) {
                state.searchMode = false;
                state.searchQuery = "";
                state.globalFilterMode = false;
                updateInputMode();
                render();
            }
        });

        taskInput.addEventListener("input", function(e) {
            if (state.searchMode) {
                state.searchQuery = e.target.value.toLowerCase();
                render();
            }
        });
    }

    var searchBtn = document.getElementById("searchBtn");
    if (searchBtn) {
        searchBtn.addEventListener("click", function(e) {
            e.preventDefault();
            toggleSearchMode();
        });
    }

    var renameListBtn = document.getElementById("renameList");
    if (renameListBtn) {
        renameListBtn.onclick = function(e) {
            e.preventDefault();
            renameList();
        };
    }
    
    const mergeBtn = document.getElementById('mergeAccountsBtn');
    if (mergeBtn) {
        mergeBtn.addEventListener('click', function(e) {
            e.preventDefault();
            showMergeDialog();
        });
    }
    
    var deleteListBtn = document.getElementById("deleteList");
    if (deleteListBtn) {
        deleteListBtn.onclick = function(e) {
            e.preventDefault();
            deleteList();
        };
    }

    var completedToggle = document.getElementById("completedToggle");
    if (completedToggle) {
        completedToggle.onclick = function(e) {
            e.preventDefault();
            if (!state.globalFilterMode) {
                toggleCompletedOpen();
            }
        };
    }

    var clearCompletedBtn = document.getElementById("clearCompleted");
    if (clearCompletedBtn) {
        clearCompletedBtn.onclick = function(e) {
            e.preventDefault();
            if (!state.globalFilterMode) {
                clearCompleted();
            }
        };
    }

    var modal = document.getElementById("modal");
    if (modal) {
        modal.addEventListener("click", function(e) {
            if (e.target === e.currentTarget) {
                closeModal();
            }
        });
    }

    var settingsBtn = document.getElementById("settingsBtn");
    if (settingsBtn) {
        settingsBtn.onclick = function(e) {
            e.preventDefault();
            var panel = document.getElementById("settingsPanel");
            if (panel) panel.classList.toggle("hidden");
        };
    }

    var closeSettingsBtn = document.getElementById("closeSettings");
    if (closeSettingsBtn) {
        closeSettingsBtn.onclick = function(e) {
            e.preventDefault();
            var panel = document.getElementById("settingsPanel");
            if (panel) panel.classList.add("hidden");
        };
    }
    
    const voiceBtn = document.getElementById('voiceBtn');
    if (voiceBtn) {
        voiceBtn.addEventListener('click', (e) => {
            e.preventDefault();
            startVoiceInput();
        });
    }
    
    const voiceMethodSelect = document.getElementById('voiceMethod');
    if (voiceMethodSelect) {
        const savedMethod = localStorage.getItem('voiceMethod') || 'web';
        voiceMethodSelect.value = savedMethod;
        
        voiceMethodSelect.addEventListener('change', (e) => {
            localStorage.setItem('voiceMethod', e.target.value);
        });
    }
    
    var darkModeToggle = document.getElementById("darkModeToggle");
    if (darkModeToggle) {
        darkModeToggle.onchange = async function(e) {
            document.body.classList.toggle("dark", e.target.checked);
            if (!state.isOfflineMode && telegramUser && telegramUser.telegram_id) {
                try {
                    await apiRequest('updateSettings', {
                        darkMode: e.target.checked
                    });
                } catch (error) {
                    console.error('Settings update error:', error);
                }
            }
        }
    }

    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
        logoutBtn.replaceWith(logoutBtn.cloneNode(true));
        
        const newLogoutBtn = document.getElementById('logoutBtn');
        
        newLogoutBtn.addEventListener('click', function(e) {
            e.preventDefault();
            logout();
        });
        
    }

    loadTheme();
    
    var themeSelect = document.getElementById('themeSelect');
    if (themeSelect) {
        themeSelect.addEventListener('change', function(e) {
            saveTheme(e.target.value, true);
        });
    }

    var selectBtn = document.getElementById('selectBtn');
    if (selectBtn) {
        selectBtn.style.display = 'inline-block';
        selectBtn.onclick = function(e) {
            e.preventDefault();
            toggleSelectionMode();
        };
    }

    var bulkCancelBtn = document.getElementById('bulkCancelBtn');
    if (bulkCancelBtn) {
        bulkCancelBtn.onclick = function(e) {
            e.preventDefault();
            toggleSelectionMode();
        };
    }

    var bulkDeleteBtn = document.getElementById('bulkDeleteBtn');
    if (bulkDeleteBtn) {
        bulkDeleteBtn.onclick = function(e) {
            e.preventDefault();
            deleteSelectedTasks();
        };
    }

    var bulkMoveSelect = document.getElementById('bulkMoveSelect');
    if (bulkMoveSelect) {
        bulkMoveSelect.onchange = function(e) {
            if (this.value) {
                moveSelectedTasks(this.value);
                this.value = '';
            }
        };
    }

    document.addEventListener('keydown', function(e) {
        if (state.selectionMode && (e.ctrlKey || e.metaKey) && e.key === 'a') {
            e.preventDefault();
            selectAllTasks();
        }
    });
}

function addFromInput() {
    var input = document.getElementById("taskInput");
    if (input && input.value.trim()) {
        addTask(input.value.trim());
        input.value = "";
    }
}