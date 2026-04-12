// render.js — render pipeline, tabs, filter bar, task list, drag-to-reorder, notifications
// Depends on: state.js, api.js, data.js, lists.js, filters.js

// ==================== MAIN RENDER ====================

function render() {
    renderOfflineBanner();
    renderTabs();
    renderFilterBar();
    renderTasks();
    if (state.calendarMode && typeof renderCalendar === 'function') {
        renderCalendar();
    }
}

function renderOfflineBanner() {
    const existing = document.getElementById('offlineBanner');
    if (state.isOfflineMode) {
        if (existing) return;
        const banner = document.createElement('div');
        banner.id        = 'offlineBanner';
        banner.className = 'offline-banner';
        banner.textContent = '📡 Офлайн — данные сохранены локально';
        document.body.appendChild(banner);
    } else {
        existing?.remove();
    }
}

// ==================== LIST COLOR ====================

const PASTEL_COLORS = [
    '#7EB8A0', // зелёный
    '#7BAFD4', // синий
    '#A78BC4', // фиолетовый
    '#D4849A', // розовый
    '#D4A76A', // оранжевый
    '#C4C46A', // жёлтый
    '#6AC4C4', // бирюзовый
    '#C47E6A', // терракота
    '#8AB4D4', // голубой
    '#B4A07E', // бежевый
    '#9AC47E', // салатовый
    '#C47EA8', // малиновый
];

function listColor(id, customColor) {
    if (customColor) return customColor;
    return PASTEL_COLORS[id % PASTEL_COLORS.length];
}

function listColorBg(id, customColor) {
    const hex = listColor(id, customColor);
    return hex + '28'; // ~15% opacity
}

// ==================== TABS ====================

function renderTabs() {
    const tabsEl = document.getElementById('tabs');
    if (!tabsEl) return;

    tabsEl.innerHTML = '';

    if (state.globalFilterMode) {
        tabsEl.classList.add('hidden');
        return;
    }

    tabsEl.classList.remove('hidden');

    if (!Array.isArray(state.lists)) return;

    const sorted = [...state.lists].sort((a, b) => (a.position || 0) - (b.position || 0));
    const isDesktop = window.innerWidth > 768;

    sorted.forEach((list, i) => {
        const tab = document.createElement('div');
        const isActive = list.id === state.activeListId;
        const color = listColor(list.id, list.color);
        tab.className = 'tab' + (isActive ? ' active' : '');
        tab.setAttribute('data-list-id', list.id);

        // Color dot
        const dot = document.createElement('span');
        dot.className = 'tab-color-dot';
        dot.style.background = color;
        tab.appendChild(dot);

        // Label
        const label = document.createElement('span');
        label.textContent = isActive ? list.name : String(i + 1);
        tab.appendChild(label);

        // Active tab — colored border + tinted background
        if (isActive) {
            tab.style.borderBottomColor = color;
            tab.style.background = listColorBg(list.id, list.color);
            tab.style.color = color;
        }

        tab.onclick = function(e) {
            if (!e.target.classList.contains('move-list-btn')) {
                const id = parseInt(this.getAttribute('data-list-id'));
                if (id) { setActiveList(id); render(); }
            }
        };

        if (isDesktop) attachDragHandlers(tab);

        tabsEl.appendChild(tab);
    });

    // "+" new list tab
    const plus = document.createElement('div');
    plus.className   = 'tab';
    plus.textContent = '+';
    plus.onclick     = (e) => { e.preventDefault(); createList(); };
    tabsEl.appendChild(plus);
}

// ==================== DRAG TO REORDER TABS ====================

function attachDragHandlers(tab) {
    tab.setAttribute('draggable', 'true');

    tab.addEventListener('dragstart', function(e) {
        e.dataTransfer.setData('text/plain', this.getAttribute('data-list-id'));
        e.dataTransfer.effectAllowed = 'move';
        this.classList.add('dragging');
        this.style.opacity = '0.5';
    });

    tab.addEventListener('dragend', function() {
        this.classList.remove('dragging');
        this.style.opacity = '';
        document.querySelectorAll('.tab').forEach(t => t.classList.remove('drag-over'));
    });

    tab.addEventListener('dragover', function(e) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (!this.classList.contains('dragging')) this.classList.add('drag-over');
    });

    tab.addEventListener('dragleave', function() {
        this.classList.remove('drag-over');
    });

    tab.addEventListener('drop', function(e) {
        e.preventDefault();
        this.classList.remove('drag-over');

        const draggedId = parseInt(e.dataTransfer.getData('text/plain'));
        const targetId  = parseInt(this.getAttribute('data-list-id'));

        if (!draggedId || !targetId || draggedId === targetId) return;

        const draggedIndex = state.lists.findIndex(l => l.id === draggedId);
        const targetIndex  = state.lists.findIndex(l => l.id === targetId);

        if (draggedIndex === -1 || targetIndex === -1) return;

        const [dragged] = state.lists.splice(draggedIndex, 1);
        state.lists.splice(targetIndex, 0, dragged);
        state.lists.forEach((l, i) => l.position = i);

        saveLocally();

        if (isOnline()) {
            apiRequest('reorderLists', { listIds: state.lists.map(l => l.id) })
                .catch(console.error);
        }

        render();
    });
}

async function saveListOrder() {
    if (!isOnline()) return;
    try {
        await apiRequest('reorderLists', { listIds: state.lists.map(l => l.id) });
    } catch (error) {
        console.error('❌ Failed to save list order:', error);
    }
}

// ==================== FILTER BAR ====================

function renderFilterBar() {
    const bar = document.getElementById('filterBar');
    if (!bar) return;

    bar.innerHTML = '';

    if (!state.activeTag && !state.activeDeadline && !state.searchQuery) {
        bar.classList.add('hidden');
        return;
    }

    bar.classList.remove('hidden');

    const makeChip = (label, onClear) => {
        const chip     = document.createElement('div');
        chip.className = 'active-filter-chip';

        const text       = document.createElement('span');
        text.textContent = label;

        const btn       = document.createElement('button');
        btn.textContent = '✕';
        btn.onclick     = (e) => { e.preventDefault(); onClear(); };

        chip.appendChild(text);
        chip.appendChild(btn);
        return chip;
    };

    if (state.searchMode && state.searchQuery) {
        bar.appendChild(makeChip('🔎 ' + state.searchQuery, () => {
            state.searchQuery      = '';
            state.searchMode       = false;
            state.globalFilterMode = false;
            updateInputMode();
            render();
        }));
    }

    if (state.activeTag) {
        bar.appendChild(makeChip('#' + state.activeTag, clearFilters));
    }

    if (state.activeDeadline) {
        let label;
        try {
            label = '📅 ' + new Date(state.activeDeadline).toLocaleDateString('ru-RU');
        } catch (e) {
            label = '📅 ' + state.activeDeadline;
        }
        bar.appendChild(makeChip(label, clearFilters));
    }
}

// ==================== TASK LIST ====================

function renderTasks() {
    
    const taskList        = document.getElementById('taskList');
    const completedList   = document.getElementById('completedList');
    const completedSection = document.getElementById('completedSection');
    const completedToggle = document.getElementById('completedToggle');

    if (!taskList || !completedList || !completedSection || !completedToggle) return;

    taskList.innerHTML      = '';
    completedList.innerHTML = '';

    if (!state.activeListId && state.lists?.length > 0) {
        state.activeListId = state.lists[0].id;
    }

    if (!Array.isArray(state.lists)) return;

    // Collect tasks with list metadata
    let tasksWithMeta = [];

    if (state.globalFilterMode) {
        state.lists.forEach(list => {
            if (!Array.isArray(list.tasks)) return;
            list.tasks.forEach(task => tasksWithMeta.push({
                task, listName: list.name, listId: list.id
            }));
        });
    } else {
        const list = getActiveList();
        if (Array.isArray(list?.tasks)) {
            list.tasks.forEach(task => tasksWithMeta.push({
                task, listName: list.name, listId: list.id
            }));
        }
    }

    // Apply filters
    if (state.activeTag) {
        tasksWithMeta = tasksWithMeta.filter(({ task }) =>
            task.tags?.includes(state.activeTag)
        );
    }

    if (state.activeDeadline) {
        tasksWithMeta = tasksWithMeta.filter(({ task }) =>
            task.deadline === state.activeDeadline
        );
    }

    if (state.searchQuery) {
        const q = state.searchQuery.toLowerCase();
        tasksWithMeta = tasksWithMeta.filter(({ task }) =>
            task.text?.toLowerCase().includes(q)  ||
            task.notes?.toLowerCase().includes(q) ||
            task.tags?.some(t => t.toLowerCase().includes(q))
        );
    }

    const activeItems    = tasksWithMeta.filter(({ task }) => !task.completed);
    const completedItems = tasksWithMeta.filter(({ task }) =>  task.completed);

    activeItems.forEach(({ task, listName, listId }) => {
        taskList.appendChild(createTaskElement(task, listName, listId));
    });

    if (completedItems.length > 0) {
        completedSection.classList.remove('hidden');

        const list = getActiveList();
        const isOpen = state.globalFilterMode || list?.completed_open;

        completedToggle.textContent =
            (isOpen ? '▲' : '▼') + ` Выполненные (${completedItems.length})`;

        if (isOpen) {
            completedItems.forEach(({ task, listName, listId }) => {
                completedList.appendChild(createTaskElement(task, listName, listId));
            });
        }
    } else {
        completedSection.classList.add('hidden');
    }
}

// ==================== NOTIFICATIONS ====================

function showNotification(message, type = 'success', duration = 2000) {
    document.querySelector('.notification-toast')?.remove();

    const toast       = document.createElement('div');
    toast.className   = `notification-toast ${type}`;
    toast.innerHTML   = `
        <span>${message}</span>
        <button onclick="this.parentElement.remove()">✕</button>
    `;

    document.body.appendChild(toast);
    setTimeout(() => toast.parentElement && toast.remove(), duration);
}