// tasks.js — task CRUD, notes, tags, deadlines, completed section
// Depends on: state.js, api.js, data.js, lists.js

// Helper: find a task across all lists by id
function findTask(taskId) {
    for (const list of state.lists) {
        if (!list.tasks) continue;
        const task = list.tasks.find(t => t.id === taskId);
        if (task) return task;
    }
    return null;
}

function isOnline() {
    return !state.isOfflineMode && (telegramUser || checkSession());
}

// ==================== ADD ====================

async function addTask(text) {
    const list = getActiveList();
    if (!list) return;
    if (!list.tasks) list.tasks = [];

    if (isOnline()) {
        try {
            const result = await apiRequest('addTask', { listId: list.id, text });
            if (result?.success) {
                await loadUserData();
                setActiveList(list.id);
            }
        } catch (error) {
            console.error('Add task error:', error);
            addTaskLocal(list.id, text);
        }
    } else {
        queueAdd('addTask', { listId: list.id, text });
        addTaskLocal(list.id, text);
    }
}

function addTaskLocal(listId, text) {
    const list = state.lists.find(l => l.id === listId);
    if (!list) return;
    if (!list.tasks) list.tasks = [];

    list.tasks.unshift({
        id: crypto.randomUUID(),
        text,
        completed: false,
        expanded:  false,
        deadline:  null,
        notes:     '',
        tags:      []
    });

    saveLocally();
    render();
}

// ==================== TOGGLE ====================

async function toggleTask(id) {
    const currentListId = state.activeListId;

    if (isOnline()) {
        try {
            await apiRequest('toggleTask', { taskId: id });
            await loadUserData();
            if (state.lists.some(l => l.id === currentListId)) {
                setActiveList(currentListId);
            } else if (state.lists.length) {
                setActiveList(state.lists[0].id);
            }
        } catch (error) {
            console.error('Toggle task error:', error);
            toggleTaskLocal(id);
        }
    } else {
        queueAdd('toggleTask', { taskId: id });
        toggleTaskLocal(id);
    }
}

function toggleTaskLocal(id) {
    const task = findTask(id);
    if (task) task.completed = !task.completed;
    saveLocally();
    render();
}

// ==================== RENAME ====================

async function renameTask(taskId) {
    const currentListId = state.activeListId;
    const task = findTask(taskId);
    if (!task) return;

    openModal({
        title: 'Переименовать задачу',
        value: task.text,
        onConfirm: async function(newName) {
            if (isOnline()) {
                try {
                    await apiRequest('updateTask', { taskId, text: newName });
                    await loadUserData();
                    if (state.lists.some(l => l.id === currentListId)) {
                        setActiveList(currentListId);
                    } else if (state.lists.length) {
                        setActiveList(state.lists[0].id);
                    }
                } catch (error) {
                    console.error('Rename task error:', error);
                    task.text = newName;
                    saveLocally();
                    render();
                }
            } else {
                task.text = newName;
                saveLocally();
                render();
            }
        }
    });
}

// ==================== DELETE ====================

async function deleteTask(taskId) {
    const currentListId = state.activeListId;

    if (isOnline()) {
        try {
            await apiRequest('deleteTask', { taskId });
            await loadUserData();
            if (state.lists.some(l => l.id === currentListId)) {
                setActiveList(currentListId);
            } else if (state.lists.length) {
                setActiveList(state.lists[0].id);
            }
        } catch (error) {
            console.error('Delete task error:', error);
            deleteTaskLocal(taskId);
        }
    } else {
        queueAdd('deleteTask', { taskId });
        deleteTaskLocal(taskId);
    }
}

function deleteTaskLocal(taskId) {
    for (const list of state.lists) {
        if (!list.tasks) continue;
        list.tasks = list.tasks.filter(t => t.id !== taskId);
    }
    saveLocally();
    render();
}

// ==================== EXPAND ====================

async function toggleExpand(id) {
    const list = getActiveList();
    if (!list?.tasks) return;

    const task = list.tasks.find(t => t.id === id);
    if (!task) return;

    const newExpanded = !task.expanded;
    list.tasks.forEach(t => t.expanded = (t.id === id) ? newExpanded : false);

    render();

    if (isOnline()) {
        try {
            await apiRequest('updateTask', { taskId: id, expanded: newExpanded });
        } catch (error) {
            console.error('Toggle expand error:', error);
        }
    }
}

// ==================== DEADLINE ====================
async function updateTaskDeadline(taskId, deadline) {
    const currentListId = state.activeListId;

    if (isOnline()) {
        try {
            await apiRequest('updateTask', { taskId, deadline });
            await loadUserData();
            if (state.lists.some(l => l.id === currentListId)) {
                setActiveList(currentListId);
            } else if (state.lists.length) {
                setActiveList(state.lists[0].id);
            }
        } catch (error) {
            console.error('Update deadline error:', error);
            updateTaskDeadlineLocal(taskId, deadline);
        }
    } else {
        queueAdd('updateTask', { taskId, deadline });
        updateTaskDeadlineLocal(taskId, deadline);
    }
}

function updateTaskDeadlineLocal(taskId, deadline) {
    const task = findTask(taskId);
    if (task) task.deadline = deadline || null;
    saveLocally();
    render();
}

// ==================== REMINDER ====================

async function updateTaskReminder(taskId, reminder) {
    const currentListId = state.activeListId;

    if (isOnline()) {
        try {
            await apiRequest('updateTask', { taskId, reminder });
            await loadUserData();
            if (state.lists.some(l => l.id === currentListId)) {
                setActiveList(currentListId);
            } else if (state.lists.length) {
                setActiveList(state.lists[0].id);
            }
        } catch (error) {
            console.error('Update reminder error:', error);
            updateTaskReminderLocal(taskId, reminder);
        }
    } else {
        queueAdd('updateTask', { taskId, reminder });
        updateTaskReminderLocal(taskId, reminder);
    }
}

function updateTaskReminderLocal(taskId, reminder) {
    const task = findTask(taskId);
    if (task) task.reminder = reminder || null;
    saveLocally();
    render();
}

// ==================== NOTES ====================

async function updateTaskNotes(taskId, notes) {
    const task = findTask(taskId);
    if (task) task.notes = notes;
    saveLocally();

    if (isOnline()) {
        try {
            await apiRequest('updateTask', { taskId, notes });
        } catch (error) {
            console.error('Update notes error:', error);
            queueAdd('updateTask', { taskId, notes });
        }
    } else {
        queueAdd('updateTask', { taskId, notes });
    }
}

// ==================== TAGS ====================

async function addTagToTask(taskId, tagName) {
    const currentListId = state.activeListId;

    if (isOnline()) {
        try {
            await apiRequest('addTag', { taskId, tagName });
            await loadUserData();
            if (state.lists.some(l => l.id === currentListId)) {
                setActiveList(currentListId);
            } else if (state.lists.length) {
                setActiveList(state.lists[0].id);
            }
        } catch (error) {
            console.error('Add tag error:', error);
            addTagToTaskLocal(taskId, tagName);
        }
    } else {
        queueAdd('addTag', { taskId, tagName });
        addTagToTaskLocal(taskId, tagName);
    }
}

function addTagToTaskLocal(taskId, tagName) {
    const task = findTask(taskId);
    if (!task) return;
    if (!task.tags) task.tags = [];
    if (!task.tags.includes(tagName)) task.tags.push(tagName);
    saveLocally();
    render();
}

async function removeTagFromTask(taskId, tagName) {
    const currentListId = state.activeListId;

    if (isOnline()) {
        try {
            await apiRequest('removeTag', { taskId, tagName });
            await loadUserData();
            if (state.lists.some(l => l.id === currentListId)) {
                setActiveList(currentListId);
            } else if (state.lists.length) {
                setActiveList(state.lists[0].id);
            }
        } catch (error) {
            console.error('Remove tag error:', error);
            removeTagFromTaskLocal(taskId, tagName);
        }
    } else {
        queueAdd('removeTag', { taskId, tagName });
        removeTagFromTaskLocal(taskId, tagName);
    }
}

function removeTagFromTaskLocal(taskId, tagName) {
    const task = findTask(taskId);
    if (task?.tags) task.tags = task.tags.filter(t => t !== tagName);
    saveLocally();
    render();
}

// ==================== COMPLETED SECTION ====================

async function toggleCompletedOpen() {
    const list = getActiveList();
    if (!list) return;
    const currentListId = state.activeListId;

    if (isOnline()) {
        try {
            await apiRequest('toggleCompletedOpen', { listId: list.id, open: !list.completed_open });
            await loadUserData();
            if (state.lists.some(l => l.id === currentListId)) {
                setActiveList(currentListId);
            } else if (state.lists.length) {
                setActiveList(state.lists[0].id);
            }
        } catch (error) {
            console.error('Toggle completed error:', error);
            list.completed_open = !list.completed_open;
            saveLocally();
            render();
        }
    } else {
        queueAdd('toggleCompletedOpen', { listId: list.id, open: !list.completed_open });
        list.completed_open = !list.completed_open;
        saveLocally();
        render();
    }
}

async function clearCompleted() {
    const list = getActiveList();
    if (!list) return;
    const currentListId = state.activeListId;

    if (isOnline()) {
        try {
            await apiRequest('clearCompleted', { listId: list.id });
            await loadUserData();
            if (state.lists.some(l => l.id === currentListId)) {
                setActiveList(currentListId);
            } else if (state.lists.length) {
                setActiveList(state.lists[0].id);
            }
        } catch (error) {
            console.error('Clear completed error:', error);
            clearCompletedLocal(list.id);
        }
    } else {
        queueAdd('clearCompleted', { listId: list.id });
        clearCompletedLocal(list.id);
    }
}

function clearCompletedLocal(listId) {
    const list = state.lists.find(l => l.id === listId);
    if (!list?.tasks) return;
    list.tasks = list.tasks.filter(t => !t.completed);
    saveLocally();
    render();
}