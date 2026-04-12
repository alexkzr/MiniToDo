// calendarEventModal.js — создание/редактирование событий календаря (отдельно от задач)
// Depends on: state.js, api.js, data.js, calendar.js (renderCalendar), taskElement.js (el), render.js (showNotification)

const CAL_EVENT_COLORS = [
    '#7BAFD4', '#7EB8A0', '#A78BC4', '#D4849A', '#D4A76A', '#C4C46A', '#6AC4C4', '#C47E6A', '#8AB4D4',
];

function pad2(n) {
    return String(n).padStart(2, '0');
}

/** MySQL "YYYY-MM-DD HH:mm:ss" or ISO → { date, time "HH:mm" } */
function splitDateTimeForForm(value) {
    if (!value) return { date: '', time: '' };
    const s = String(value).replace('T', ' ').trim();
    const datePart = s.slice(0, 10);
    let timePart = '';
    if (s.length >= 16) {
        timePart = s.slice(11, 16);
    }
    return { date: datePart, time: timePart };
}

function combineDateTimeToApi(dateStr, timeStr) {
    if (!dateStr) return null;
    const t = (timeStr && timeStr.length >= 4) ? timeStr : '09:00';
    const norm = t.length === 5 ? t + ':00' : t;
    return `${dateStr}T${norm}`;
}

function closeCalendarEventModal() {
    document.getElementById('calendarEventModal')?.remove();
}

function openCalendarEventModal(opts) {
    closeCalendarEventModal();

    const day        = opts.day;
    const existing   = opts.event || null;
    const isEdit     = !!(existing && existing.id);

    const dStr = toDateStr(day);
    const startParts = isEdit
        ? splitDateTimeForForm(existing.start_at)
        : { date: dStr, time: opts.startTime || '09:00' };
    const endParts = isEdit
        ? splitDateTimeForForm(existing.end_at)
        : { date: dStr, time: opts.startTime
                ? String(parseInt(opts.startTime.slice(0,2)) + 1).padStart(2,'0') + ':' + opts.startTime.slice(3,5)
                : '10:00' };

    const overlay = el('div', 'cal-event-modal-overlay');
    overlay.id = 'calendarEventModal';
    overlay.onclick = (e) => { if (e.target === overlay) closeCalendarEventModal(); };

    const box = el('div', 'cal-event-modal');
    const titleEl = el('h2', 'cal-event-modal-title');
    titleEl.textContent = isEdit ? 'Редактировать событие' : 'Новое событие';

    const titleInput = el('input', 'cal-event-field');
    titleInput.type = 'text';
    titleInput.placeholder = 'Название';
    titleInput.value = existing?.title || '';

    const desc = el('textarea', 'cal-event-field cal-event-textarea');
    desc.placeholder = 'Описание';
    desc.rows = 3;
    desc.value = existing?.description || '';

    const rowDates = el('div', 'cal-event-dates-grid');
    const startWrap = el('div', 'cal-event-date-block');
    startWrap.appendChild(el('span', 'cal-event-label')).textContent = 'Дата и время начала';
    const startDate = el('input', 'cal-event-field');
    startDate.type = 'date';
    startDate.value = startParts.date;
    const startTime = el('input', 'cal-event-field');
    startTime.type = 'time';
    startTime.value = startParts.time || '09:00';
    startWrap.append(startDate, startTime);

    const endWrap = el('div', 'cal-event-date-block');
    endWrap.appendChild(el('span', 'cal-event-label')).textContent = 'Дата и время окончания';
    const endDate = el('input', 'cal-event-field');
    endDate.type = 'date';
    endDate.value = endParts.date;
    const endTime = el('input', 'cal-event-field');
    endTime.type = 'time';
    endTime.value = endParts.time || '10:00';
    endWrap.append(endDate, endTime);

    rowDates.append(startWrap, endWrap);

    const lblRem = el('label', 'cal-event-label');
    lblRem.textContent = 'Напоминание';
    const reminderInput = el('input', 'cal-event-field');
    reminderInput.type = 'datetime-local';
    if (existing?.reminder_at) {
        const r = splitDateTimeForForm(existing.reminder_at);
        if (r.date) {
            reminderInput.value = `${r.date}T${r.time || '09:00'}`;
        }
    }

    const lblColor = el('label', 'cal-event-label');
    lblColor.textContent = 'Цвет';
    const colorRow = el('div', 'cal-event-colors');
    let selectedColor = existing?.color || CAL_EVENT_COLORS[0];
    const colorRadios = [];
    CAL_EVENT_COLORS.forEach((c) => {
        const wrap = el('label', 'cal-event-color-swatch');
        const radio = el('input', '');
        radio.type = 'radio';
        radio.name = 'calEvColor';
        radio.value = c;
        if (c === selectedColor) radio.checked = true;
        radio.onchange = () => { selectedColor = c; };
        const dot = el('span', 'cal-event-color-dot');
        dot.style.background = c;
        wrap.append(radio, dot);
        colorRow.appendChild(wrap);
        colorRadios.push(radio);
    });

    const actions = el('div', 'cal-event-actions');
    const btnSave = el('button', 'cal-event-btn cal-event-btn-primary');
    btnSave.type = 'button';
    btnSave.textContent = isEdit ? 'Сохранить' : 'Создать';
    const btnCancel = el('button', 'cal-event-btn');
    btnCancel.type = 'button';
    btnCancel.textContent = 'Отмена';
    btnCancel.onclick = () => closeCalendarEventModal();

    const btnDelete = el('button', 'cal-event-btn cal-event-btn-danger');
    btnDelete.type = 'button';
    btnDelete.textContent = 'Удалить';
    btnDelete.style.display = isEdit ? 'inline-block' : 'none';

    actions.append(btnDelete, btnCancel, btnSave);

    box.append(titleEl, titleInput, desc, rowDates, lblRem, reminderInput, lblColor, colorRow, actions);
    overlay.appendChild(box);
    document.body.appendChild(overlay);

    btnDelete.onclick = async () => {
        if (!isEdit) return;
        if (!confirm('Удалить событие?')) return;
        if (state.isOfflineMode) {
            state.calendarEvents = (state.calendarEvents || []).filter((e) => e.id !== existing.id);
            saveLocally();
            closeCalendarEventModal();
            if (typeof renderCalendar === 'function') renderCalendar();
            return;
        }
        try {
            await apiRequest('deleteCalendarEvent', { id: existing.id });
            await loadUserData();
            closeCalendarEventModal();
            if (typeof renderCalendar === 'function') renderCalendar();
        } catch (err) {
            console.error(err);
            queueAdd('deleteCalendarEvent', { id: existing.id });
            state.calendarEvents = (state.calendarEvents || []).filter((e) => e.id !== existing.id);
            saveLocally();
            closeCalendarEventModal();
            if (typeof renderCalendar === 'function') renderCalendar();
        }
    };

    btnSave.onclick = async () => {
        const title = titleInput.value.trim();
        if (!title) {
            showNotification('Введите название', 'error');
            return;
        }
        const start_at = combineDateTimeToApi(startDate.value, startTime.value);
        const end_at   = combineDateTimeToApi(endDate.value, endTime.value);
        if (!start_at || !end_at) {
            showNotification('Укажите даты начала и окончания', 'error');
            return;
        }
        if (new Date(end_at) < new Date(start_at)) {
            showNotification('Окончание раньше начала', 'error');
            return;
        }
        const sel = colorRow.querySelector('input[name="calEvColor"]:checked');
        const color = sel ? sel.value : selectedColor;
        const reminder_at = reminderInput.value
            ? combineDateTimeToApi(reminderInput.value.slice(0, 10), reminderInput.value.slice(11, 16))
            : null;

        const payload = {
            title,
            description: desc.value.trim(),
            color,
            start_at,
            end_at,
            reminder_at,
        };

        if (state.isOfflineMode) {
            if (isEdit) {
                const ev = (state.calendarEvents || []).find((e) => e.id === existing.id);
                if (ev) Object.assign(ev, payload, { id: existing.id });
            } else {
                if (!state.calendarEvents) state.calendarEvents = [];
                state.calendarEvents.push({
                    id: Date.now(),
                    ...payload,
                });
            }
            queueAdd(isEdit ? 'updateCalendarEvent' : 'createCalendarEvent', isEdit ? { id: existing.id, ...payload } : payload);
            saveLocally();
            closeCalendarEventModal();
            if (typeof renderCalendar === 'function') renderCalendar();
            return;
        }

        try {
            if (isEdit) {
                await apiRequest('updateCalendarEvent', { id: existing.id, ...payload });
            } else {
                await apiRequest('createCalendarEvent', payload);
            }
            await loadUserData();
            closeCalendarEventModal();
            if (typeof renderCalendar === 'function') renderCalendar();
        } catch (err) {
            console.error(err);
            if (isEdit) {
                queueAdd('updateCalendarEvent', { id: existing.id, ...payload });
                const ev = (state.calendarEvents || []).find((e) => e.id === existing.id);
                if (ev) Object.assign(ev, payload, { id: existing.id });
            } else {
                queueAdd('createCalendarEvent', payload);
                if (!state.calendarEvents) state.calendarEvents = [];
                state.calendarEvents.push({ id: Date.now(), ...payload });
            }
            saveLocally();
            closeCalendarEventModal();
            if (typeof renderCalendar === 'function') renderCalendar();
        }
    };

    setTimeout(() => titleInput.focus(), 50);
}