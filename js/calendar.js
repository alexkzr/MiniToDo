// calendar.js — calendar view (day, work week, week, month)
// Depends on: state.js, api.js, render.js (listColor)

// ── State ─────────────────────────────────────────────────────
const calState = {
    view:        'workweek', // 'day' | 'workweek' | 'week' | 'month'
    currentDate: new Date(), // anchor date
};

const calendarSplitMq = typeof window !== 'undefined'
    ? window.matchMedia('(min-width: 768px)')
    : { matches: false, addEventListener: () => {} };

function isCalendarDesktopSplit() {
    return calendarSplitMq.matches;
}

function taskUiNodesForCalendar() {
    return [
        document.querySelector('.tabs-wrapper'),
        document.getElementById('tagFilterBar'),
        document.getElementById('filterBar'),
        document.querySelector('.input-wrapper'),
        document.getElementById('taskList'),
        document.getElementById('bulkActions'),
        document.getElementById('completedSection'),
    ].filter(Boolean);
}

function hideTaskUiForCalendarFullscreen() {
    taskUiNodesForCalendar().forEach((el) => { el.style.display = 'none'; });
}

function clearTaskUiDisplayOverrides() {
    taskUiNodesForCalendar().forEach((el) => { el.style.display = ''; });
}

if (typeof window !== 'undefined') {
    calendarSplitMq.addEventListener('change', () => {
        if (state.calendarMode) renderCalendar();
    });
}

// ── Entry point ───────────────────────────────────────────────

function openCalendar() {
    state.calendarMode = true;
    renderCalendar();
}

function closeCalendar() {
    showTasksView();
}

function renderCalendar() {
    const app = document.getElementById('app');
    if (!app) return;

    let calWrap = document.getElementById('calendarWrap');
    if (!calWrap) {
        calWrap = document.createElement('div');
        calWrap.id = 'calendarWrap';
        calWrap.className = 'calendar-wrap';
        const row = document.getElementById('appBodyRow');
        if (row) row.appendChild(calWrap);
        else app.appendChild(calWrap);
    }

    const split = isCalendarDesktopSplit();
    if (split) {
        app.classList.add('app--calendar-split');
        clearTaskUiDisplayOverrides();
    } else {
        app.classList.remove('app--calendar-split');
        hideTaskUiForCalendarFullscreen();
    }

    calWrap.style.display = 'block';
    calWrap.removeAttribute('aria-hidden');
    calWrap.innerHTML = '';

    // ── Toolbar ───────────────────────────────────────────────
    const toolbar = document.createElement('div');
    toolbar.className = 'cal-toolbar';

    // Nav buttons
    const navLeft = calBtn('←', () => { navigateCalendar(-1); });
    const todayBtn = calBtn('Сегодня', () => { calState.currentDate = new Date(); renderCalendar(); });
    const navRight = calBtn('→', () => { navigateCalendar(1); });

    navLeft.className  = 'cal-nav-btn';
    todayBtn.className = 'cal-today-btn';
    navRight.className = 'cal-nav-btn';

    const navGroup = document.createElement('div');
    navGroup.className = 'cal-nav-group';
    navGroup.append(navLeft, todayBtn, navRight);

    // View switcher
    const views = [
        { key: 'day',      label: 'День' },
        { key: 'workweek', label: 'Рабочая неделя' },
        { key: 'week',     label: 'Неделя' },
        { key: 'month',    label: 'Месяц' },
    ];

    const viewGroup = document.createElement('div');
    viewGroup.className = 'cal-view-group';

    views.forEach(v => {
        const btn = calBtn(v.label, () => { calState.view = v.key; renderCalendar(); });
        btn.className = 'cal-view-btn' + (calState.view === v.key ? ' active' : '');
        viewGroup.appendChild(btn);
    });

    toolbar.append(navGroup, viewGroup);
    calWrap.appendChild(toolbar);

    // ── Period title ──────────────────────────────────────────
    const title = document.createElement('div');
    title.className = 'cal-period-title';
    title.textContent = getPeriodTitle();
    calWrap.appendChild(title);

    // ── Grid ──────────────────────────────────────────────────
    const grid = document.createElement('div');
    grid.className = 'cal-grid';

    const days = getDaysForView();
    grid.style.setProperty('--cal-cols', days.length);

    if (calState.view === 'month') {
        renderMonthGrid(grid, days);
    } else {
        renderWeekGrid(grid, days);
    }

    calWrap.appendChild(grid);
}

// ── Navigation ────────────────────────────────────────────────

function navigateCalendar(dir) {
    const d = new Date(calState.currentDate);
    switch (calState.view) {
        case 'day':      d.setDate(d.getDate() + dir); break;
        case 'workweek':
        case 'week':     d.setDate(d.getDate() + dir * 7); break;
        case 'month':    d.setMonth(d.getMonth() + dir); break;
    }
    calState.currentDate = d;
    renderCalendar();
}

function getDaysForView() {
    const d = new Date(calState.currentDate);
    const days = [];

    if (calState.view === 'day') {
        days.push(new Date(d));
    } else if (calState.view === 'workweek') {
        // Mon–Fri of current week
        const mon = new Date(d);
        const dow = d.getDay() || 7; // 1=Mon..7=Sun
        mon.setDate(d.getDate() - dow + 1);
        for (let i = 0; i < 5; i++) {
            const day = new Date(mon);
            day.setDate(mon.getDate() + i);
            days.push(day);
        }
    } else if (calState.view === 'week') {
        // Mon–Sun
        const mon = new Date(d);
        const dow = d.getDay() || 7;
        mon.setDate(d.getDate() - dow + 1);
        for (let i = 0; i < 7; i++) {
            const day = new Date(mon);
            day.setDate(mon.getDate() + i);
            days.push(day);
        }
    } else if (calState.view === 'month') {
        // Full calendar grid (Mon-start, 6 weeks)
        const firstDay = new Date(d.getFullYear(), d.getMonth(), 1);
        const lastDay  = new Date(d.getFullYear(), d.getMonth() + 1, 0);
        const startDow = firstDay.getDay() || 7; // 1=Mon
        const start    = new Date(firstDay);
        start.setDate(firstDay.getDate() - startDow + 1);

        for (let i = 0; i < 42; i++) {
            const day = new Date(start);
            day.setDate(start.getDate() + i);
            days.push(day);
        }
    }

    return days;
}

function getPeriodTitle() {
    const d = calState.currentDate;
    const months = ['Январь','Февраль','Март','Апрель','Май','Июнь',
                    'Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];

    if (calState.view === 'day') {
        return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
    }
    if (calState.view === 'month') {
        return months[d.getMonth()] + ' ' + d.getFullYear();
    }

    // week / workweek
    const days = getDaysForView();
    const first = days[0];
    const last  = days[days.length - 1];
    if (first.getMonth() === last.getMonth()) {
        return `${first.getDate()}–${last.getDate()} ${months[first.getMonth()]} ${first.getFullYear()}`;
    }
    return `${first.getDate()} ${months[first.getMonth()]} – ${last.getDate()} ${months[last.getMonth()]} ${last.getFullYear()}`;
}

// ── Week/Day grid ─────────────────────────────────────────────

const CAL_START_HOUR = 7;
const CAL_END_HOUR   = 22;
const CAL_SLOT_MIN   = 30;
const CAL_SLOT_H     = 44;

function renderWeekGrid(grid, days) {
    grid.className = 'cal-grid cal-timeline-grid';
    grid.innerHTML = '';

    const dayNames = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
    const todayStr = toDateStr(new Date());
    const nCols    = days.length;

    grid.style.setProperty('--cal-cols', nCols);

    // ── Строка 1: угол + заголовки дней ──────────────────────
    const corner = document.createElement('div');
    corner.className = 'cal-time-corner';
    grid.appendChild(corner);

    days.forEach(day => {
        const hdr = document.createElement('div');
        const isToday = toDateStr(day) === todayStr;
        hdr.className = 'cal-day-hdr-tl' + (isToday ? ' today' : '');
        const dow = document.createElement('span');
        dow.className = 'cal-dow';
        dow.textContent = dayNames[(day.getDay() + 6) % 7];
        const num = document.createElement('span');
        num.className = 'cal-day-num';
        num.textContent = day.getDate();
        hdr.append(dow, num);
        grid.appendChild(hdr);
    });

    // ── Строка 2: multi-day events bar ───────────────────────
    // Собираем события которые длятся больше 1 дня
    const multiDayEvents = getMultiDayEvents(days);

    if (multiDayEvents.length > 0) {
        // Угловая ячейка для этой строки
        const allDayCorner = document.createElement('div');
        allDayCorner.className = 'cal-allday-corner';
        grid.appendChild(allDayCorner);

        // Контейнер на все дни — используем subgrid
        const allDayRow = document.createElement('div');
        allDayRow.className = 'cal-allday-row';
        allDayRow.style.gridColumn = `2 / ${nCols + 2}`;
        allDayRow.style.display = 'grid';
        allDayRow.style.gridTemplateColumns = `repeat(${nCols}, 1fr)`;
        allDayRow.style.position = 'relative';
        allDayRow.style.minHeight = '28px';

        // Рисуем пустые ячейки под фон
        days.forEach(() => {
            const bg = document.createElement('div');
            bg.className = 'cal-allday-bg-cell';
            allDayRow.appendChild(bg);
        });

        // Рисуем бары событий
        multiDayEvents.forEach(({ event, startCol, spanCols }) => {
            const bar = document.createElement('div');
            bar.className = 'cal-multiday-bar';
            const col = event.color || '#7BAFD4';
            bar.style.background = col;
            bar.style.gridColumn = `${startCol + 1} / ${startCol + spanCols + 1}`;

            const text = document.createElement('span');
            text.textContent = event.title || 'Событие';
            bar.appendChild(text);

            bar.onclick = (e) => {
                e.stopPropagation();
                const d = String(event.start_at || '').replace(' ', 'T');
                const day = d ? new Date(d) : new Date();
                if (typeof openCalendarEventModal === 'function') {
                    openCalendarEventModal({ day, event });
                }
            };

            allDayRow.appendChild(bar);
        });

        grid.appendChild(allDayRow);
    }

    // ── Задачи с дедлайном — тоже в all-day строке ───────────
    const hasDeadlineTasks = days.some(day => getTasksForDay(day).length > 0);
    if (hasDeadlineTasks) {
        const taskCorner = document.createElement('div');
        taskCorner.className = 'cal-allday-corner';
        taskCorner.style.fontSize = '0.65rem';
        taskCorner.style.color = 'var(--text-muted)';
        taskCorner.textContent = '📌';
        grid.appendChild(taskCorner);

        const taskRow = document.createElement('div');
        taskRow.className = 'cal-allday-row cal-tasks-allday-row';
        taskRow.style.gridColumn = `2 / ${nCols + 2}`;
        taskRow.style.display = 'grid';
        taskRow.style.gridTemplateColumns = `repeat(${nCols}, 1fr)`;

        days.forEach(day => {
            const cell = document.createElement('div');
            cell.className = 'cal-allday-bg-cell';
            getTasksForDay(day).forEach(({ task, list }) => {
                cell.appendChild(renderCalTask(task, list, true));
            });
            taskRow.appendChild(cell);
        });

        grid.appendChild(taskRow);
    }

    // ── Временные слоты ───────────────────────────────────────
    const slots = [];
    for (let h = CAL_START_HOUR; h < CAL_END_HOUR; h++) {
        for (let m = 0; m < 60; m += CAL_SLOT_MIN) {
            slots.push({ h, m, label: `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}` });
        }
    }

    slots.forEach(slot => {
        const timeLabel = document.createElement('div');
        timeLabel.className = 'cal-time-label' + (slot.m !== 0 ? ' sub' : '');
        timeLabel.textContent = slot.m === 0 ? slot.label : '';
        grid.appendChild(timeLabel);

        days.forEach(day => {
            const cell = document.createElement('div');
            const isToday = toDateStr(day) === todayStr;
            cell.className = 'cal-slot-cell' + (isToday ? ' today' : '') + (slot.m !== 0 ? ' sub' : '');

            cell.onclick = (e) => {
                if (e.target.closest('.cal-task-pill') || e.target.closest('.cal-event-pill')) return;
                if (typeof openCalendarEventModal === 'function') {
                    const d = new Date(day.getTime());
                    d.setHours(slot.h, slot.m, 0, 0);
                    openCalendarEventModal({ day: d, startTime: slot.label });
                }
            };

            // Однодневные события по времени
            if (slot.m === 0) {
                getSingleDayEvents(day)
                    .filter(ev => {
                        const evH = ev.start_at
                            ? parseInt(String(ev.start_at).replace('T',' ').slice(11,13))
                            : CAL_START_HOUR;
                        return evH === slot.h;
                    })
                    .forEach(ev => cell.appendChild(renderCalEvent(ev, false)));
            }

            grid.appendChild(cell);
        });
    });
}

// ── Multi-day helpers ─────────────────────────────────────────

function getMultiDayEvents(days) {
    if (!Array.isArray(state.calendarEvents)) return [];
    const firstDay = toDateStr(days[0]);
    const lastDay  = toDateStr(days[days.length - 1]);
    const result   = [];

    state.calendarEvents.forEach(ev => {
        if (!ev.start_at || !ev.end_at) return;
        const evStart = String(ev.start_at).slice(0, 10);
        const evEnd   = String(ev.end_at).slice(0, 10);

        // Только если событие длится больше 1 дня
        if (evStart === evEnd) return;

        // Пересекается ли с текущим видом
        if (evEnd < firstDay || evStart > lastDay) return;

        // Находим startCol и spanCols в рамках видимых дней
        let startCol = 0;
        let spanCols = 0;

        days.forEach((day, i) => {
            const d = toDateStr(day);
            if (d >= evStart && d <= evEnd) {
                if (spanCols === 0) startCol = i;
                spanCols++;
            }
        });

        if (spanCols > 0) result.push({ event: ev, startCol, spanCols });
    });

    return result;
}

function getSingleDayEvents(day) {
    if (!Array.isArray(state.calendarEvents)) return [];
    const d = toDateStr(day);
    return state.calendarEvents.filter(ev => {
        if (!ev.start_at || !ev.end_at) return false;
        const evStart = String(ev.start_at).slice(0, 10);
        const evEnd   = String(ev.end_at).slice(0, 10);
        // Только однодневные которые попадают в этот день
        return evStart === evEnd && evStart === d;
    });
}

// ── Month grid ────────────────────────────────────────────────

function renderMonthGrid(grid, days) {
    grid.className = 'cal-grid cal-month-grid';

    const dayNames = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
    const todayStr = toDateStr(new Date());
    const currentMonth = calState.currentDate.getMonth();

    // Header row
    dayNames.forEach(name => {
        const hdr = document.createElement('div');
        hdr.className = 'cal-month-dow';
        hdr.textContent = name;
        grid.appendChild(hdr);
    });

    // Day cells
    days.forEach(day => {
        const cell = document.createElement('div');
        const isToday = toDateStr(day) === todayStr;
        const isOther = day.getMonth() !== currentMonth;
        cell.className = 'cal-month-cell'
            + (isToday ? ' today' : '')
            + (isOther ? ' other-month' : '');

        const numEl = document.createElement('div');
        numEl.className = 'cal-month-num';
        numEl.textContent = day.getDate();
        cell.appendChild(numEl);

        cell.onclick = (e) => {
            if (e.target.closest('.cal-task-pill') || e.target.closest('.cal-event-pill') || e.target.closest('.cal-more')) return;
            if (typeof openCalendarEventModal === 'function') {
                openCalendarEventModal({ day: new Date(day.getTime()) });
            }
        };

        const items = getMergedDayItems(day);
        const maxVisible = 3;
        items.slice(0, maxVisible).forEach((item) => {
            if (item.kind === 'task') {
                cell.appendChild(renderCalTask(item.task, item.list, true));
            } else {
                cell.appendChild(renderCalEvent(item.event, true));
            }
        });

        if (items.length > maxVisible) {
            const more = document.createElement('div');
            more.className = 'cal-more';
            more.textContent = `+${items.length - maxVisible} ещё`;
            cell.appendChild(more);
        }

        grid.appendChild(cell);
    });
}

// ── Task pill ─────────────────────────────────────────────────

function renderCalTask(task, list, compact = false) {
    const pill = document.createElement('div');
    pill.className = 'cal-task-pill' + (task.completed ? ' done' : '') + (compact ? ' compact' : '');

    const color = list ? listColor(list.id, list.color) : '#888';
    pill.style.borderLeftColor = color;
    pill.style.background = color + '18';

    const dot = document.createElement('span');
    dot.className = 'cal-task-dot';
    dot.style.background = color;

    const text = document.createElement('span');
    text.className = 'cal-task-text';
    text.textContent = task.text;

    pill.append(dot, text);

    pill.onclick = (e) => {
        e.stopPropagation();
        if (typeof openTaskModal === 'function') openTaskModal(task.id);
    };

    return pill;
}

function renderCalEvent(event, compact = false) {
    const pill = el('div', 'cal-event-pill' + (compact ? ' compact' : ''));
    const col  = event.color || '#7BAFD4';
    pill.style.borderLeftColor = col;
    pill.style.background = col + '22';

    const dot = document.createElement('span');
    dot.className = 'cal-task-dot';
    dot.style.background = col;

    const text = document.createElement('span');
    text.className = 'cal-task-text';
    text.textContent = (compact ? '' : '📌 ') + (event.title || 'Событие');

    pill.append(dot, text);

    pill.onclick = (e) => {
        e.stopPropagation();
        const d = String(event.start_at || '').replace(' ', 'T');
        const day = d ? new Date(d) : new Date();
        if (typeof openCalendarEventModal === 'function') {
            openCalendarEventModal({ day, event });
        }
    };

    return pill;
}

// ── Helpers ───────────────────────────────────────────────────

function toDateStr(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

/** Same “lens” as the task list (filters.js + render.js) so calendar cells stay in sync. */
function taskMatchesCalendarFilters(task) {
    if (state.activeTag && !task.tags?.includes(state.activeTag)) {
        return false;
    }
    if (state.activeDeadline) {
        const t = task.deadline ? String(task.deadline).slice(0, 10) : '';
        const f = String(state.activeDeadline).slice(0, 10);
        if (t !== f) {
            return false;
        }
    }
    if (state.searchQuery) {
        const q = state.searchQuery.toLowerCase();
        const hit = task.text?.toLowerCase().includes(q)
            || task.notes?.toLowerCase().includes(q)
            || task.tags?.some(tag => tag.toLowerCase().includes(q));
        if (!hit) {
            return false;
        }
    }
    return true;
}

function getTasksForDay(day) {
    const dateStr = toDateStr(day);
    const result  = [];

    for (const list of state.lists) {
        if (!list.tasks) continue;
        for (const task of list.tasks) {
            if (!task.deadline || task.deadline.slice(0, 10) !== dateStr) {
                continue;
            }
            if (!taskMatchesCalendarFilters(task)) {
                continue;
            }
            result.push({ task, list });
        }
    }

    return result;
}

function eventMatchesCalendarSearch(ev) {
    if (!state.searchQuery) return true;
    const q = state.searchQuery.toLowerCase();
    const t = (ev.title || '').toLowerCase();
    const d = (ev.description || '').toLowerCase();
    return t.includes(q) || d.includes(q);
}

function getEventsForDay(day) {
    const d = toDateStr(day);
    const list = state.calendarEvents || [];
    return list.filter((ev) => {
        if (!ev.start_at || !ev.end_at) return false;
        const s = String(ev.start_at).slice(0, 10);
        const e = String(ev.end_at).slice(0, 10);
        if (d < s || d > e) return false;
        return eventMatchesCalendarSearch(ev);
    });
}

function getMergedDayItems(day) {
    const items = [];
    getTasksForDay(day).forEach(({ task, list }) => {
        const sortKey = (task.deadline || '').replace(' ', 'T');
        items.push({ kind: 'task', task, list, sortKey });
    });
    getEventsForDay(day).forEach((event) => {
        const sortKey = String(event.start_at || '').replace(' ', 'T');
        items.push({ kind: 'event', event, sortKey });
    });
    items.sort((a, b) => (a.sortKey || '').localeCompare(b.sortKey || ''));
    return items;
}

function calBtn(label, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.onclick = onClick;
    return btn;
}

// ── Show/hide calendar ────────────────────────────────────────

function showTasksView() {
    state.calendarMode = false;

    const app = document.getElementById('app');
    if (app) app.classList.remove('app--calendar-split');

    const calWrap = document.getElementById('calendarWrap');
    if (calWrap) {
        calWrap.style.display = 'none';
        calWrap.setAttribute('aria-hidden', 'true');
    }

    clearTaskUiDisplayOverrides();

    document.getElementById('tasksBtn')?.classList.add('active');
    document.getElementById('calendarBtn')?.classList.remove('active');

    render();
}