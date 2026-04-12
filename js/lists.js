// lists.js — list CRUD: get, set, create, rename, delete
// Depends on: state.js, api.js, data.js

function getActiveList() {
    if (!state.lists || !Array.isArray(state.lists) || !state.activeListId) return null;
    return state.lists.find(l => l.id === state.activeListId) || null;
}

function setActiveList(listId) {
    if (!listId) return;
    state.activeListId = listId;
    localStorage.setItem('activeListId', listId);
}

function saveLocally() {
    localStorage.setItem(getStorageKey(), JSON.stringify(state.lists));
}

// ==================== CREATE ====================

async function createList() {
    const defaultName = 'Лист ' + ((state.lists?.length || 0) + 1);

    openModal({
        title: 'Создать новый список',
        value: defaultName,
        onConfirm: async function(name) {
            if (!state.isOfflineMode && (telegramUser || checkSession())) {
                try {
                    const result = await apiRequest('createList', { name });
                    if (result?.success) {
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
    if (!Array.isArray(state.lists)) state.lists = [];

    const newList = { id: Date.now(), name, completed_open: false, tasks: [] };
    state.lists.push(newList);
    setActiveList(newList.id);
    saveLocally();
    render();
}

// ==================== RENAME ====================

async function renameList() {
    const list = getActiveList();
    if (!list) return;

    openModal({
        title: 'Переименовать список',
        value: list.name,
        onConfirm: async function(newName) {
            if (!state.isOfflineMode && (telegramUser || checkSession())) {
                try {
                    await apiRequest('renameList', { listId: list.id, name: newName });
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
    const list = state.lists.find(l => l.id === listId);
    if (list) list.name = newName;
    saveLocally();
    render();
}

// ==================== DELETE ====================

async function deleteList() {
    if (!state.lists || state.lists.length <= 1) {
        alert('Должен быть хотя бы один список');
        return;
    }

    const list = getActiveList();
    if (!list) return;

    if (list.tasks?.length > 0) {
        if (!confirm(`Удалить список "${list.name}" с ${list.tasks.length} задачами?`)) return;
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
    state.lists = state.lists.filter(l => l.id !== listId);
    if (state.lists.length > 0) setActiveList(state.lists[0].id);
    saveLocally();
    render();
}