// modal.js — generic modal, reminder picker, loading overlay
// Depends on: state.js, api.js

// ==================== GENERIC MODAL ====================

function openModal(options) {
    const title     = options.title;
    const value     = options.value !== undefined ? options.value : '';
    const onConfirm = options.onConfirm;
    const showInput = options.showInput !== undefined ? options.showInput : true;
    const showExtra = options.showExtra || false;
    const extraHTML = options.extraHTML || '';

    const modal      = document.getElementById('modal');
    const modalTitle = document.getElementById('modal-title');
    const modalInput = document.getElementById('modal-input');
    const modalExtra = document.getElementById('modal-extra');
    const confirmBtn = document.getElementById('modal-confirm');
    const cancelBtn  = document.getElementById('modal-cancel');

    if (!modal || !modalTitle || !modalInput || !confirmBtn || !cancelBtn) return;

    modalTitle.textContent      = title;
    modalInput.value            = value;
    modalInput.style.display    = showInput ? 'block' : 'none';

    if (showExtra && modalExtra) {
        modalExtra.innerHTML     = extraHTML;
        modalExtra.style.display = 'block';
    } else if (modalExtra) {
        modalExtra.style.display = 'none';
    }

    modal.classList.remove('hidden');

    confirmBtn.onclick    = null;
    cancelBtn.onclick     = null;
    modalInput.onkeydown  = null;

    function escHandler(e) {
        if (e.key === 'Escape') {
            closeModal();
            document.removeEventListener('keydown', escHandler);
        }
    }

    document.addEventListener('keydown', escHandler);

    if (showInput) {
        setTimeout(() => { modalInput.focus(); modalInput.select(); }, 100);

        modalInput.onkeydown = function(e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                confirmBtn.click();
            }
        };
    }

    confirmBtn.onclick = function() {
        const inputValue = modalInput.value.trim();
        if (showInput && !inputValue) return;
        document.removeEventListener('keydown', escHandler);
        closeModal();
        if (onConfirm) onConfirm(inputValue);
    };

    cancelBtn.onclick = function() {
        document.removeEventListener('keydown', escHandler);
        closeModal();
    };
}

function closeModal() {
    const modal = document.getElementById('modal');
    if (modal) modal.classList.add('hidden');
}

// ==================== TASK DETAIL MODAL ====================

function openTaskModal(taskId) {
    // Find task and its list
    let task = null;
    let taskList = null;
    for (const list of state.lists) {
        if (!list.tasks) continue;
        task = list.tasks.find(t => t.id === taskId);
        if (task) { taskList = list; break; }
    }
    if (!task) return;

    // Remove existing if any
    const existing = document.getElementById('taskDetailModal');
    if (existing) existing.remove();

    const overlay = el('div', 'task-modal-overlay');
    overlay.id = 'taskDetailModal';
    overlay.onclick = (e) => { if (e.target === overlay) closeTaskModal(); };

    const modal = el('div', 'task-modal');

    // ── Header ────────────────────────────────────────────────
    const header = el('div', 'task-modal-header');

    const titleInput = el('input', 'task-modal-title-input');
    titleInput.type = 'text';
    titleInput.value = task.text;
    titleInput.placeholder = 'Название задачи...';
    titleInput.onblur = () => {
        const newText = titleInput.value.trim();
        if (newText && newText !== task.text) {
            task.text = newText;
            saveLocally();
            if (typeof apiRequest === 'function') {
                apiRequest('updateTask', { taskId: task.id, text: newText });
            }
        }
    };
    titleInput.onkeydown = (e) => {
        if (e.key === 'Enter') titleInput.blur();
        e.stopPropagation();
    };

    const closeBtn = el('button', 'task-modal-close');
    closeBtn.type = 'button';
    closeBtn.textContent = '✕';
    closeBtn.onclick = closeTaskModal;

    // List badge
    if (taskList) {
        const badge = el('span', 'task-modal-list-badge');
        badge.textContent = taskList.name;
        badge.style.background = listColorBg(taskList.id);
        badge.style.color = listColor(taskList.id);
        badge.title = 'Перейти к списку';
        badge.onclick = () => {
            closeTaskModal();
            setActiveList(taskList.id);
            render();
        };
        header.append(titleInput, badge, closeBtn);
    } else {
        header.append(titleInput, closeBtn);
    }

    // ── Body ──────────────────────────────────────────────────
    const body = el('div', 'task-modal-body');

    // Notes — big textarea
    const notesLabel = el('div', 'task-modal-label');
    notesLabel.textContent = '📝 Заметки';

    const notesTA = el('textarea', 'task-modal-notes');
    notesTA.placeholder = 'Подробное описание, ссылки, детали...';
    notesTA.value = task.notes || '';

    // Auto-resize
    const autoResize = () => {
        notesTA.style.height = 'auto';
        notesTA.style.height = Math.max(120, notesTA.scrollHeight) + 'px';
    };
    notesTA.oninput = () => { autoResize(); };
    setTimeout(autoResize, 50);

    let notesSaveTimeout = null;
    const saveIndicator = el('span', 'task-modal-save-indicator');

    notesTA.onkeydown = (e) => { e.stopPropagation(); };
    notesTA.oninput = () => {
        autoResize();
        saveIndicator.textContent = '✎ Редактируется...';
        saveIndicator.className = 'task-modal-save-indicator editing';
        clearTimeout(notesSaveTimeout);
        notesSaveTimeout = setTimeout(() => {
            const newNotes = notesTA.value;
            task.notes = newNotes;
            saveLocally();
            if (typeof updateTaskNotes === 'function') {
                updateTaskNotes(task.id, newNotes);
            }
            saveIndicator.textContent = '✓ Сохранено';
            saveIndicator.className = 'task-modal-save-indicator saved';
            setTimeout(() => { saveIndicator.textContent = ''; saveIndicator.className = 'task-modal-save-indicator'; }, 2000);
        }, 800);
    };

    // ── Meta row (deadline, reminder, tags) ───────────────────
    const metaRow = el('div', 'task-modal-meta');

    // Deadline
    const deadlineWrap = el('div', 'task-modal-meta-item');
    const deadlineLabel = el('div', 'task-modal-meta-label');
    deadlineLabel.textContent = '📅 Дедлайн';
    const deadlineInput = el('input', 'task-modal-meta-input');
    deadlineInput.type = 'date';
    deadlineInput.value = task.deadline || '';
    deadlineInput.onchange = (e) => {
        updateTaskDeadline(task.id, e.target.value || null);
        task.deadline = e.target.value || null;
    };
    deadlineWrap.append(deadlineLabel, deadlineInput);

    // Reminder
    const reminderWrap = el('div', 'task-modal-meta-item');
    const reminderLabel = el('div', 'task-modal-meta-label');
    reminderLabel.textContent = '⏰ Напоминание';
    const reminderBtn = el('button', 'task-modal-meta-btn');
    reminderBtn.type = 'button';
    if (task.reminder) {
        try { reminderBtn.textContent = new Date(task.reminder).toLocaleString('ru-RU', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' }); }
        catch { reminderBtn.textContent = task.reminder; }
    } else {
        reminderBtn.textContent = 'Не задано';
    }
    reminderBtn.onclick = () => {
        closeTaskModal();
        showReminderPicker(task.id, task.reminder);
    };
    reminderWrap.append(reminderLabel, reminderBtn);

    // Tags
    const tagsWrap = el('div', 'task-modal-meta-item task-modal-tags-wrap');
    const tagsMetaLabel = el('div', 'task-modal-meta-label');
    tagsMetaLabel.textContent = '🏷️ Теги';

    const tagsRow = el('div', 'task-modal-tags-row');
    const renderModalTags = () => {
        tagsRow.innerHTML = '';
        (task.tags || []).forEach(tag => {
            const chip = el('span', 'tag-chip');
            chip.textContent = '#' + tag;
            const x = el('span', 'chip-remove');
            x.textContent = '×';
            x.onclick = (e) => { e.stopPropagation(); removeTagFromTask(task.id, tag); chip.remove(); };
            chip.appendChild(x);
            tagsRow.appendChild(chip);
        });
        const tagInput = el('input', 'task-modal-tag-input');
        tagInput.type = 'text';
        tagInput.placeholder = '+ тег';
        tagInput.onkeydown = (e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
                const val = tagInput.value.trim().toLowerCase();
                if (val) { addTagToTask(task.id, val); tagInput.value = ''; }
            }
        };
        tagsRow.appendChild(tagInput);
    };
    renderModalTags();
    tagsWrap.append(tagsMetaLabel, tagsRow);

    metaRow.append(deadlineWrap, reminderWrap, tagsWrap);

    // ── Footer actions ────────────────────────────────────────
    const footer = el('div', 'task-modal-footer');

    const deleteBtn = el('button', 'task-modal-delete-btn');
    deleteBtn.type = 'button';
    deleteBtn.textContent = '🗑️ Удалить задачу';
    deleteBtn.onclick = () => {
        closeTaskModal();
        deleteTask(task.id);
    };

    footer.append(saveIndicator, deleteBtn);

    body.append(notesLabel, notesTA, metaRow);
    modal.append(header, body, footer);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    // Animate in
    requestAnimationFrame(() => overlay.classList.add('visible'));

    // Esc to close
    const escHandler = (e) => {
        if (e.key === 'Escape') { closeTaskModal(); document.removeEventListener('keydown', escHandler); }
    };
    document.addEventListener('keydown', escHandler);

    setTimeout(() => titleInput.focus(), 100);
}

function closeTaskModal() {
    const overlay = document.getElementById('taskDetailModal');
    if (!overlay) return;
    overlay.classList.remove('visible');
    setTimeout(() => { overlay.remove(); render(); }, 200);
}


function showReminderPicker(taskId, currentReminder) {

    let dateValue = '';
    let timeValue = '09:00';

    if (currentReminder) {
        const d = new Date(currentReminder);

        dateValue = d.toISOString().split('T')[0];
        timeValue = d.toTimeString().slice(0,5);
    }

    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.id = 'reminderModal';

    modal.innerHTML = `
        <div class="modal-content">
            <div class="modal-title">⏰ Напомнить о задаче</div>

            <input type="date"
                   id="reminderDate"
                   value="${dateValue}"
                   class="modal-input"
                   style="margin-bottom:10px;">

            <input type="time"
                   id="reminderTime"
                   value="${timeValue}"
                   class="modal-input"
                   style="margin-bottom:10px;">

            <div style="display:flex; gap:10px; margin-bottom:20px;">
                <button onclick="setQuickReminder(${taskId},15)"   class="modal-btn">+15 мин</button>
                <button onclick="setQuickReminder(${taskId},60)"   class="modal-btn">+1 час</button>
                <button onclick="setQuickReminder(${taskId},1440)" class="modal-btn">+1 день</button>
            </div>

            <div class="modal-actions">
                <button onclick="closeReminderModal()" class="modal-btn cancel">Отмена</button>
                <button onclick="saveReminder(${taskId})" class="modal-btn confirm">Сохранить</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
}

function closeReminderModal() {
    const modal = document.getElementById('reminderModal');
    if (modal) modal.remove();
}

function setQuickReminder(taskId, minutes) {
    const dateInput = document.getElementById('reminderDate');
    const timeInput = document.getElementById('reminderTime');

    if (!dateInput || !timeInput) return;

    // Если оба поля пустые — берём текущее время
    const baseDate = dateInput.value && timeInput.value
        ? new Date(dateInput.value + 'T' + timeInput.value)
        : new Date();

    baseDate.setMinutes(baseDate.getMinutes() + minutes);

    const pad = n => String(n).padStart(2, '0');

    dateInput.value = `${baseDate.getFullYear()}-${pad(baseDate.getMonth()+1)}-${pad(baseDate.getDate())}`;
    timeInput.value = `${pad(baseDate.getHours())}:${pad(baseDate.getMinutes())}`;

    [dateInput, timeInput].forEach(input => {
        input.style.borderColor = 'var(--success-color)';
        setTimeout(() => input.style.borderColor = '', 500);
    });
}

async function saveReminder(taskId) {

    const modal = document.getElementById('reminderModal');
    const dateInput = document.getElementById('reminderDate');
    const timeInput = document.getElementById('reminderTime');
    const confirmBtn = modal?.querySelector('.confirm');

    if (!dateInput?.value) {
        showNotification('Выберите дату', 'warning');
        return;
    }

    const time = timeInput?.value || "09:00";

    const datetime =
        `${dateInput.value} ${time}:00`;

    if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.textContent = '⏳';
    }

    try {

        await apiRequest('updateTask', {
            taskId,
            reminder: datetime
        });

        closeReminderModal();

        const formattedDate =
            new Date(datetime).toLocaleString('ru-RU', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });

        showNotification(
            `⏰ Напоминание установлено на ${formattedDate}`,
            'success'
        );

        await loadUserData();

    } catch (error) {

        showNotification(
            'Ошибка при сохранении: ' + error.message,
            'error'
        );

        if (confirmBtn) {
            confirmBtn.disabled = false;
            confirmBtn.textContent = 'Сохранить';
        }
    }
}

// ==================== LOADING OVERLAY ====================

function showLoading(message = 'Загрузка...') {
    const loader = document.createElement('div');
    loader.id        = 'mergeLoader';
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
    if (loader) loader.remove();
}