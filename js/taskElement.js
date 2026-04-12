// taskElement.js — builds the DOM element for a single task
// Depends on: state.js, tasks.js, bulk.js, filters.js, modal.js

// Простые функции-обёртки для удаления
function removeTaskDeadline(taskId) {
    if (typeof updateTaskDeadline === 'function') {
        updateTaskDeadline(taskId, null);
    } else {
        setTimeout(() => {
            if (typeof updateTaskDeadline === 'function') {
                updateTaskDeadline(taskId, null);
            }
        }, 100);
    }
}

function removeTaskReminder(taskId) {
    if (typeof updateTaskReminder === 'function') {
        updateTaskReminder(taskId, null);
    } else {
        setTimeout(() => {
            if (typeof updateTaskReminder === 'function') {
                updateTaskReminder(taskId, null);
            }
        }, 100);
    }
}

function createTaskElement(task, listName, listId) {
    const div = el('div', 'task');

    // ── Main row ──────────────────────────────────────────────
    const main = el('div', 'task-main');
    main.onclick = (e) => { e.stopPropagation(); toggleExpand(task.id); };

    const left = el('div', 'task-left');

    // Expand-to-modal button
    const expandBtn = el('button', 'task-expand-btn');
    expandBtn.type = 'button';
    expandBtn.title = 'Открыть подробно';
    expandBtn.textContent = '⤢';
    expandBtn.onclick = (e) => { e.stopPropagation(); openTaskModal(task.id); };
    main.appendChild(expandBtn);

    // Bulk-select checkbox
    const selectCb = el('input');
    selectCb.type    = 'checkbox';
    selectCb.className = 'task-checkbox' + (state.selectionMode ? '' : ' hidden');
    selectCb.checked = state.selectedTasks.includes(task.id);
    selectCb.onclick = (e) => {
        e.stopPropagation();
        toggleTaskSelection(task.id);
        selectCb.checked = state.selectedTasks.includes(task.id);
        div.classList.toggle('selected', selectCb.checked);
    };

    // Complete checkbox
    const completeCb = el('input');
    completeCb.type    = 'checkbox';
    completeCb.checked = task.completed;
    if (state.selectionMode) completeCb.classList.add('hidden');
    completeCb.onclick = (e) => { e.stopPropagation(); e.preventDefault(); toggleTask(task.id); };

    // Text + notes dot
    const textWrapper = el('div', 'task-text-wrapper');
    const textEl      = el('div', 'task-text' + (task.completed ? ' completed' : ''));
    textEl.textContent = task.text;
    textWrapper.appendChild(textEl);

    if (task.notes?.trim()) {
        const dot = el('span', 'notes-indicator');
        dot.title = 'Есть заметки';
        textWrapper.appendChild(dot);
    }

    left.append(selectCb, completeCb, textWrapper);
    main.appendChild(left);
    div.appendChild(main);

    // Selection mode styling
    if (state.selectionMode) {
        div.classList.add('select-mode');
        if (state.selectedTasks.includes(task.id)) div.classList.add('selected');
    }

    // ── Notes preview ─────────────────────────────────────────
    if (task.notes?.trim()) {
        const preview = el('div', 'notes-preview');
        const short   = task.notes.trim();
        preview.textContent = '📝 ' + (short.length > 30 ? short.slice(0, 30) + '...' : short);
        div.appendChild(preview);
    }

    // ── Tag chips ─────────────────────────────────────────────
    if (task.tags?.length) {
        const tagsRow = el('div', 'task-tags');
        task.tags.forEach(tag => {
            const chip = el('span', 'tag-chip');
            chip.textContent = '#' + tag;
            chip.onclick = (e) => { e.stopPropagation(); activateTag(tag); };

            const x = el('span', 'chip-remove');
            x.setAttribute('type', 'button');  // ← обязательно!
            x.textContent = '×';
            x.title = 'Удалить тег';
            x.onclick = (e) => { 
                e.stopPropagation(); 
                console.log('Клик по крестику тега');
                if (typeof removeTagFromTask === 'function') {
                    removeTagFromTask(task.id, tag);
                }
            };
            chip.appendChild(x);

            tagsRow.appendChild(chip);
        });
        div.appendChild(tagsRow);
    }

    // ── Deadline chip ─────────────────────────────────────────
    // ── Deadline chip ─────────────────────────────────────────
    if (task.deadline) {
        const chip = el('span', 'deadline-chip');
        try { chip.textContent = '📅 ' + new Date(task.deadline).toLocaleDateString('ru-RU'); }
        catch { chip.textContent = '📅 ' + task.deadline; }
        chip.onclick = (e) => { e.stopPropagation(); activateDeadline(task.deadline); };
    
        const x = el('span', 'chip-remove');
        x.setAttribute('type', 'button');  // ← критично!
        x.textContent = '×';
        x.title = 'Удалить дедлайн';
        x.onclick = function(e) {
            e.stopPropagation();
            e.preventDefault();  // ← критично!
            console.log('Удаляем дедлайн задачи', task.id);
            if (typeof updateTaskDeadline === 'function') {
                updateTaskDeadline(task.id, null);
            } else {
                console.error('updateTaskDeadline не найдена!');
            }
        };
        chip.appendChild(x);
        div.appendChild(chip);
    }

    // ── Reminder chip ─────────────────────────────────────────
    if (task.reminder) {
        const chip = el('span', 'reminder-chip');
        try { chip.textContent = '⏰ ' + new Date(task.reminder).toLocaleString('ru-RU'); }
        catch { chip.textContent = '⏰ ' + task.reminder; }
        chip.onclick = (e) => { e.stopPropagation(); showReminderPicker(task.id, task.reminder); };

        const x = el('span', 'chip-remove');
        x.setAttribute('type', 'button');  // ← обязательно!
        x.textContent = '×';
        x.title = 'Удалить напоминание';
        x.onclick = function(e) { 
            e.stopPropagation(); 
            console.log('Клик по крестику напоминания');
            removeTaskReminder(task.id);
        };
        chip.appendChild(x);

        div.appendChild(chip);
    }

    if (!task.expanded) return div;

    // ── Expanded section ──────────────────────────────────────
    const expanded = el('div', 'task-expanded');

    if (state.globalFilterMode && listName) {
        const badge = el('span', 'list-badge');
        badge.textContent = listName;
        expanded.appendChild(badge);
    }

    // Tool buttons
    const tools       = el('div', 'task-tools');
    const reminderBtn = toolBtn('⏰', 'Установить напоминание');
    const deadlineBtn = toolBtn('📅', 'Установить дедлайн');
    const tagsBtn     = toolBtn('#',  'Добавить теги');
    const notesBtn    = toolBtn('📝', 'Добавить заметку');
    tools.append(reminderBtn, deadlineBtn, tagsBtn, notesBtn);
    expanded.appendChild(tools);

    // ── Deadline picker ───────────────────────────────────────
    const deadlineInput = el('input', 'hidden-block');
    deadlineInput.type  = 'date';
    deadlineInput.value = task.deadline || '';
    deadlineInput.onchange = (e) => {
        e.stopPropagation();
        updateTaskDeadline(task.id, e.target.value || null);
        deadlineInput.classList.add('hidden-block');
    };

    // ── Tags panel ────────────────────────────────────────────
    const tagsContainer = el('div', 'tags-container hidden-block');
    const tagsHeader    = el('div', 'tags-header');
    const tagsLabel     = el('span', 'tags-label');
    tagsLabel.textContent = '# Теги';

    const clearTagsBtn  = el('button', 'clear-tags-btn');
    clearTagsBtn.type   = 'button';
    clearTagsBtn.textContent = 'очистить все';
    clearTagsBtn.onclick = (e) => {
        e.stopPropagation();
        if (task.tags?.length) {
            task.tags.forEach(tag => {
                if (typeof removeTagFromTask === 'function') {
                    removeTagFromTask(task.id, tag);
                }
            });
        }
    };

    tagsHeader.append(tagsLabel, clearTagsBtn);
    const tagsList      = el('div', 'tags-list');

    task.tags?.forEach(tag => {
        const tagEl = el('span', 'tag');
        tagEl.textContent = '#' + tag;
        tagEl.onclick = (e) => { e.stopPropagation(); activateTag(tag); };

        const removeBtn = el('span', 'tag-remove');
        removeBtn.textContent = '×';
        removeBtn.onclick = (e) => { 
            e.stopPropagation(); 
            if (typeof removeTagFromTask === 'function') {
                removeTagFromTask(task.id, tag);
            }
        };

        tagEl.appendChild(removeBtn);
        tagsList.appendChild(tagEl);
    });

    const tagInputWrapper = el('div', 'tag-input-wrapper');
    const tagInput        = el('input', 'tag-input');
    tagInput.type         = 'text';
    tagInput.placeholder  = 'Добавить тег...';

    const addTagBtn       = toolBtn('➕', '');
    addTagBtn.className   = 'icon-btn add-tag-btn';

    const doAddTag = () => {
        const val = tagInput.value.trim().toLowerCase();
        if (!val) return;
        if (typeof addTagToTask === 'function') {
            addTagToTask(task.id, val);
        }
        tagInput.value = '';
    };

    tagInput.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') { e.preventDefault(); doAddTag(); }
    });
    addTagBtn.onclick = (e) => { e.stopPropagation(); doAddTag(); };

    tagInputWrapper.append(tagInput, addTagBtn);
    tagsContainer.append(tagsHeader, tagsList, tagInputWrapper);

    // ── Notes panel ───────────────────────────────────────────
    const notesWrapper  = el('div', 'notes-wrapper hidden-block');
    const notesSection  = el('div', 'notes-section');
    const notesHeader   = el('div', 'notes-header');
    notesHeader.innerHTML =
        '<span class="notes-title">📝 Заметки</span>' +
        '<span class="notes-hint">Enter для сохранения</span>';

    const notesInput    = el('textarea', 'notes-textarea');
    notesInput.rows     = 3;
    notesInput.placeholder = 'Напишите заметку... (Enter — сохранить, Shift+Enter — новая строка)';
    notesInput.value    = task.notes || '';

    const notesFooter   = el('div', 'notes-footer');
    const saveIndicator = el('span', 'save-indicator hidden');
    saveIndicator.textContent = '✓ Сохранено';
    notesFooter.appendChild(saveIndicator);

    let saveTimeout     = null;
    let lastSavedValue  = task.notes || '';

    const showSaved = () => {
        saveIndicator.classList.remove('hidden');
        saveIndicator.style.opacity = '1';
        saveIndicator.style.color   = '';
        saveIndicator.textContent   = '✓ Сохранено';
        if (saveTimeout) clearTimeout(saveTimeout);
        saveTimeout = setTimeout(() => saveIndicator.classList.add('hidden'), 2000);
    };

    notesInput.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); notesInput.blur(); }
    });

    notesInput.addEventListener('blur', (e) => {
        e.stopPropagation();
        const newVal = notesInput.value;
        if (newVal !== lastSavedValue) {
            if (typeof updateTaskNotes === 'function') {
                updateTaskNotes(task.id, newVal);
            }
            task.notes    = newVal;
            lastSavedValue = newVal;
            showSaved();
        }
    });

    notesInput.addEventListener('input', (e) => {
        e.stopPropagation();
        if (notesInput.value !== lastSavedValue) {
            saveIndicator.classList.remove('hidden');
            saveIndicator.textContent = '✎ Редактируется...';
            saveIndicator.style.color = 'var(--text-muted)';
        } else {
            saveIndicator.classList.add('hidden');
        }
    });

    notesSection.append(notesHeader, notesInput, notesFooter);
    notesWrapper.appendChild(notesSection);

    expanded.append(deadlineInput, tagsContainer, notesWrapper);

    // ── Panel toggle logic ────────────────────────────────────
    const panels = [deadlineInput, tagsContainer, notesWrapper];
    const hideAll = () => panels.forEach(p => p.classList.add('hidden-block'));

    const togglePanel = (panel, onOpen) => (e) => {
        e.stopPropagation(); e.preventDefault();
        const wasHidden = panel.classList.contains('hidden-block');
        hideAll();
        if (wasHidden) {
            panel.classList.remove('hidden-block');
            onOpen?.();
        }
    };

    reminderBtn.onclick = (e) => {
        e.stopPropagation(); e.preventDefault();
        hideAll();
        showReminderPicker(task.id, task.reminder);
    };
    deadlineBtn.onclick = togglePanel(deadlineInput);
    tagsBtn.onclick     = togglePanel(tagsContainer);
    notesBtn.onclick    = togglePanel(notesWrapper, () => notesInput.focus());

    // ── Edit / Delete actions ─────────────────────────────────
    const actions   = el('div', 'task-actions');
    const editBtn   = toolBtn('✏️', 'Переименовать');
    const deleteBtn = toolBtn('🗑️', 'Удалить');
    deleteBtn.classList.add('danger');

    editBtn.onclick   = (e) => { e.stopPropagation(); e.preventDefault(); renameTask(task.id); };
    deleteBtn.onclick = (e) => { e.stopPropagation(); e.preventDefault(); deleteTask(task.id); };

    actions.append(editBtn, deleteBtn);
    expanded.appendChild(actions);
    div.appendChild(expanded);

    return div;
}

// ── Small DOM helpers ─────────────────────────────────────────

function el(tag, className = '') {
    const node = document.createElement(tag);
    if (className) node.className = className;
    return node;
}

function toolBtn(icon, title) {
    const btn = el('button', 'icon-btn');
    btn.type        = 'button';
    btn.textContent = icon;
    btn.title       = title;
    return btn;
}