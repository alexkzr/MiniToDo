// syncQueue.js — offline operation queue
// Saves operations made offline and replays them when internet returns.
// Depends on: state.js, api.js

const QUEUE_KEY = 'miniTodoSyncQueue';

// ── Read / Write queue ────────────────────────────────────────

function queueLoad() {
    try {
        return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
    } catch {
        return [];
    }
}

function queueSave(queue) {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
}

function queueAdd(action, params) {
    const queue = queueLoad();
    queue.push({ action, params, timestamp: Date.now(), id: crypto.randomUUID() });
    queueSave(queue);
    console.log('📥 Queued offline op:', action, params);
}

function queueClear() {
    localStorage.removeItem(QUEUE_KEY);
}

function queueLength() {
    return queueLoad().length;
}

// ── Replay ────────────────────────────────────────────────────
// Called in data.js before loadUserData() when coming back online.
// Maps each queued operation to the correct API call.

async function replayQueue() {
    const queue = queueLoad();
    if (queue.length === 0) return;

    console.log(`🔄 Replaying ${queue.length} offline operation(s)...`);

    // Show subtle notification
    showNotification(`🔄 Синхронизируем ${queue.length} офлайн-операций...`);

    const failed = [];

    for (const op of queue) {
        try {
            await replayOne(op);
            console.log('✅ Replayed:', op.action, op.params);
        } catch (err) {
            console.error('❌ Failed to replay:', op.action, err);
            failed.push(op);
        }
    }

    if (failed.length === 0) {
        queueClear();
        showNotification('✅ Все офлайн-изменения синхронизированы!');
    } else {
        // Keep only failed ops for retry next time
        queueSave(failed);
        showNotification(`⚠️ ${failed.length} операций не удалось синхронизировать`);
    }
}

async function replayOne(op) {
    const { action, params } = op;

    switch (action) {

        case 'addTask':
            // Offline tasks get a temporary UUID id — server will assign a real one
            return await apiRequest('addTask', { listId: params.listId, text: params.text });

        case 'toggleTask':
            return await apiRequest('toggleTask', { taskId: params.taskId });

        case 'deleteTask':
            return await apiRequest('deleteTask', { taskId: params.taskId });

        case 'updateTask':
            return await apiRequest('updateTask', params);

        case 'addTag':
            return await apiRequest('addTag', { taskId: params.taskId, tagName: params.tagName });

        case 'removeTag':
            return await apiRequest('removeTag', { taskId: params.taskId, tagName: params.tagName });

        case 'clearCompleted':
            return await apiRequest('clearCompleted', { listId: params.listId });

        case 'toggleCompletedOpen':
            return await apiRequest('toggleCompletedOpen', { listId: params.listId, open: params.open });

        case 'createList':
            return await apiRequest('createList', { name: params.name });

        case 'deleteList':
            return await apiRequest('deleteList', { listId: params.listId });

        case 'renameList':
            return await apiRequest('renameList', { listId: params.listId, name: params.name });

        case 'createCalendarEvent':
            return await apiRequest('createCalendarEvent', params);

        case 'updateCalendarEvent':
            return await apiRequest('updateCalendarEvent', params);

        case 'deleteCalendarEvent':
            return await apiRequest('deleteCalendarEvent', { id: params.id });

        default:
            console.warn('Unknown queued action:', action);
    }
}
