// filters.js — search mode, tag and deadline filters
// Depends on: state.js

function toggleSearchMode() {
    state.searchMode = !state.searchMode;
    state.searchQuery = '';

    state.globalFilterMode = state.searchMode;

    updateInputMode();
    render();
}

function updateInputMode() {
    const input  = document.getElementById('taskInput');
    const addBtn = document.getElementById('addTaskBtn');

    if (!input || !addBtn) return;

    if (state.searchMode) {
        input.placeholder = 'Начните поиск...';
        input.value       = state.searchQuery || '';
        input.classList.add('search-mode');

        addBtn.textContent = '✕';
        addBtn.onclick = function() {
            state.searchQuery      = '';
            state.searchMode       = false;
            state.globalFilterMode = false;
            updateInputMode();
            render();
        };
    } else {
        input.placeholder = 'Добавить задачу...';
        input.value       = '';
        input.classList.remove('search-mode');

        addBtn.textContent = '+';
        addBtn.onclick     = addFromInput;
    }
}

function activateTag(tag) {
    state.activeTag        = tag;
    state.activeDeadline   = null;
    state.globalFilterMode = true;
    render();
}

function activateDeadline(date) {
    state.activeDeadline   = date;
    state.activeTag        = null;
    state.globalFilterMode = true;
    render();
}

function clearFilters() {
    state.activeTag        = null;
    state.activeDeadline   = null;
    state.globalFilterMode = false;
    state.searchMode       = false;
    state.searchQuery      = '';
    updateInputMode();
    render();
}