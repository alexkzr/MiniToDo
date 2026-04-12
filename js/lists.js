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
    if (Array.isArray(state.calendarEvents)) {
        localStorage.setItem(getCalendarEventsStorageKey(), JSON.stringify(state.calendarEvents));
    }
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

    const currentColor = list.color || null;
    let selectedColor = currentColor;

    const paletteHTML = `
        <div style="margin-top:12px;">
            <div style="font-size:0.78rem;color:var(--text-secondary);margin-bottom:8px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;">Цвет списка</div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;">
                ${PASTEL_COLORS.map(c => `
                    <div onclick="selectListColor('${c}')"
                         data-color="${c}"
                         style="width:28px;height:28px;border-radius:50%;background:${c};cursor:pointer;border:3px solid ${c === currentColor ? '#fff' : 'transparent'};box-shadow:${c === currentColor ? '0 0 0 2px ' + c : 'none'};transition:all 0.15s;">
                    </div>
                `).join('')}
            </div>
        </div>
    `;

    openModal({
        title: 'Переименовать список',
        value: list.name,
        showExtra: true,
        extraHTML: paletteHTML,
        onConfirm: async function(newName) {
            // Get selected color from palette
            const selected = document.querySelector('[data-color].color-selected');
            if (selected) selectedColor = selected.dataset.color;

            if (!state.isOfflineMode && (telegramUser || checkSession())) {
                try {
                    await apiRequest('renameList', { listId: list.id, name: newName, color: selectedColor });
                    if (selectedColor) list.color = selectedColor;
                    await loadUserData();
                    setActiveList(list.id);
                } catch (error) {
                    console.error('Rename list error:', error);
                    renameListLocal(list.id, newName, selectedColor);
                }
            } else {
                renameListLocal(list.id, newName, selectedColor);
            }
        }
    });

    // Wire up color selection after modal renders
    setTimeout(() => {
        document.querySelectorAll('[data-color]').forEach(el => {
            el.onclick = () => selectListColor(el.dataset.color);
        });
    }, 50);
}

function renameListLocal(listId, newName, color) {
    const list = state.lists.find(l => l.id === listId);
    if (list) {
        list.name = newName;
        if (color) list.color = color;
    }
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
// ==================== COLOR PICKER HELPER ====================

function selectListColor(color) {
    document.querySelectorAll('[data-color]').forEach(el => {
        const c = el.dataset.color;
        el.style.border = '3px solid transparent';
        el.style.boxShadow = 'none';
        el.classList.remove('color-selected');
    });
    const selected = document.querySelector(`[data-color="${color}"]`);
    if (selected) {
        selected.style.border = '3px solid #fff';
        selected.style.boxShadow = '0 0 0 2px ' + color;
        selected.classList.add('color-selected');
    }
}