// bulk.js — selection mode, bulk move and delete
// Depends on: state.js, api.js, data.js, lists.js, tasks.js

function toggleSelectionMode() {
    state.selectionMode  = !state.selectionMode;
    state.selectedTasks  = [];
    state.selectAll      = false;

    const selectBtn   = document.getElementById('selectBtn');
    const bulkActions = document.getElementById('bulkActions');

    if (selectBtn) {
        selectBtn.classList.toggle('active', state.selectionMode);
        selectBtn.textContent = state.selectionMode ? '✓ Готово' : '🖱️ Выбрать';
    }

    if (bulkActions) {
        bulkActions.classList.toggle('hidden', !state.selectionMode);
    }

    if (state.selectionMode) updateBulkMoveSelect();

    render();
}

function updateBulkMoveSelect() {
    const select = document.getElementById('bulkMoveSelect');
    if (!select) return;

    // Clear all options except the first placeholder
    while (select.options.length > 1) select.remove(1);

    const currentList = getActiveList();
    if (!currentList) return;

    state.lists
        .filter(l => l.id !== currentList.id)
        .forEach(l => {
            const option = document.createElement('option');
            option.value       = l.id;
            option.textContent = `${l.name} (${l.tasks?.length || 0})`;
            select.appendChild(option);
        });
}

function toggleTaskSelection(taskId) {
    const index = state.selectedTasks.indexOf(taskId);
    if (index === -1) {
        state.selectedTasks.push(taskId);
    } else {
        state.selectedTasks.splice(index, 1);
    }
    updateSelectedCount();
}

function updateSelectedCount() {
    const countSpan = document.getElementById('selectedCount');
    if (countSpan) countSpan.textContent = state.selectedTasks.length;
}

function selectAllTasks() {
    const list = getActiveList();
    if (!list?.tasks) return;

    state.selectAll     = !state.selectAll;
    state.selectedTasks = state.selectAll ? list.tasks.map(t => t.id) : [];

    updateSelectedCount();
    render();
}

async function moveSelectedTasks(targetListId) {
    if (state.selectedTasks.length === 0) return;

    const sourceList = getActiveList();
    const targetList = state.lists.find(l => l.id == targetListId);
    if (!targetList) return;

    if (!targetList.tasks) targetList.tasks = [];

    const tasksToMove = sourceList.tasks.filter(t =>  state.selectedTasks.includes(t.id));
    sourceList.tasks  = sourceList.tasks.filter(t => !state.selectedTasks.includes(t.id));
    targetList.tasks.push(...tasksToMove.map(t => ({ ...t })));

    saveLocally();

    if (isOnline()) {
        try {
            await apiRequest('moveTasks', {
                taskIds:      state.selectedTasks,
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

    const list = getActiveList();
    list.tasks = list.tasks.filter(t => !state.selectedTasks.includes(t.id));

    saveLocally();

    if (isOnline()) {
        for (const taskId of state.selectedTasks) {
            try {
                await apiRequest('deleteTask', { taskId });
            } catch (error) {
                console.error('Delete task error:', error);
            }
        }
    }

    toggleSelectionMode();
}