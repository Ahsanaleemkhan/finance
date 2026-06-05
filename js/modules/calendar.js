/**
 * FINANCE MANAGER — CALENDAR MODULE
 * Monthly calendar with color-coded events by type
 */

const Calendar = (() => {
  let _year  = new Date().getFullYear();
  let _month = new Date().getMonth(); // 0-indexed
  let _selectedDay = null;

  // ── Collect all events for the current month ──────────────
  function _getEvents() {
    const events = [];
    const fromStr = `${_year}-${String(_month+1).padStart(2,'0')}-01`;
    const lastDay = new Date(_year, _month+1, 0).getDate();
    const toStr   = `${_year}-${String(_month+1).padStart(2,'0')}-${lastDay}`;

    // Project deadlines
    Store.getAll('projects').forEach(p => {
      if (p.deadline >= fromStr && p.deadline <= toStr) {
        events.push({ date: p.deadline, type: 'deadline', label: `${p.name}`, id: p.id });
      }
    });

    // Payments
    Store.getAll('payments').forEach(p => {
      if (p.date >= fromStr && p.date <= toStr) {
        events.push({ date: p.date, type: 'payment', label: `${p.projectName||'Payment'}`, id: p.id });
      }
    });

    // Expenses
    Store.getAll('expenses').forEach(e => {
      if (e.date >= fromStr && e.date <= toStr) {
        events.push({ date: e.date, type: 'expense', label: `💸 ${e.title}`, id: e.id });
      }
    });

    // Friend events
    Store.getAll('friendEvents').forEach(ev => {
      if (ev.eventDate >= fromStr && ev.eventDate <= toStr) {
        events.push({ date: ev.eventDate, type: 'event', label: `🎉 ${ev.eventName}`, id: ev.id });
      }
    });

    // Liabilities due
    Store.getAll('liabilities').forEach(l => {
      if (l.dueDate >= fromStr && l.dueDate <= toStr && l.status !== 'paid') {
        events.push({ date: l.dueDate, type: 'liability', label: `📤 ${l.personName}`, id: l.id });
      }
    });

    // Receivables due
    Store.getAll('receivables').forEach(r => {
      if (r.dueDate >= fromStr && r.dueDate <= toStr && r.status !== 'paid') {
        events.push({ date: r.dueDate, type: 'payment', label: `📥 ${r.personName}`, id: r.id });
      }
    });

    return events;
  }

  function _groupByDate(events) {
    const byDate = {};
    events.forEach(ev => {
      if (!byDate[ev.date]) byDate[ev.date] = [];
      byDate[ev.date].push(ev);
    });
    return byDate;
  }

  // ── Render calendar grid ──────────────────────────────────
  function render() {
    const title = Utils.el('calendar-title');
    if (title) title.textContent = `${Utils.monthName(_month)} ${_year}`;

    const grid = Utils.el('calendar-grid');
    if (!grid) return;

    const events  = _getEvents();
    const byDate  = _groupByDate(events);
    const today   = Utils.today();

    const firstDay   = new Date(_year, _month, 1).getDay(); // 0=Sun
    const totalDays  = new Date(_year, _month+1, 0).getDate();
    const prevDays   = new Date(_year, _month, 0).getDate();
    const startOffset = (firstDay + 6) % 7; // Mon=0

    let html = '';
    let dayCount = 1;
    let nextCount = 1;

    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 7; col++) {
        const cellIndex = row * 7 + col;
        let dayNum, dateStr, isOther = false;

        if (cellIndex < startOffset) {
          dayNum = prevDays - startOffset + cellIndex + 1;
          const prevMonth = _month === 0 ? 12 : _month;
          const prevYear  = _month === 0 ? _year-1 : _year;
          dateStr = `${prevYear}-${String(prevMonth).padStart(2,'0')}-${String(dayNum).padStart(2,'0')}`;
          isOther = true;
        } else if (dayCount > totalDays) {
          dayNum = nextCount++;
          const nextMonth = _month === 11 ? 1 : _month+2;
          const nextYear  = _month === 11 ? _year+1 : _year;
          dateStr = `${nextYear}-${String(nextMonth).padStart(2,'0')}-${String(dayNum).padStart(2,'0')}`;
          isOther = true;
        } else {
          dayNum  = dayCount++;
          dateStr = `${_year}-${String(_month+1).padStart(2,'0')}-${String(dayNum).padStart(2,'0')}`;
        }

        const isToday   = dateStr === today;
        const isSelected = dateStr === _selectedDay;
        const dayEvents  = byDate[dateStr] || [];
        const hasEvents  = dayEvents.length > 0;

        html += `
          <div class="calendar-day ${isOther?'other-month':''} ${isToday?'today':''} ${isSelected?'selected-day':''} ${hasEvents?'has-events':''}"
               onclick="Calendar.selectDay('${dateStr}')"
               style="${isSelected?'background:rgba(99,102,241,0.1);':''}">
            <div class="day-number">${dayNum}</div>
            <div class="day-events">
              ${dayEvents.slice(0,3).map(ev=>`
                <div class="day-event ${ev.type}" title="${ev.label}">${ev.label.slice(0,18)}</div>
              `).join('')}
              ${dayEvents.length > 3 ? `<div class="day-event" style="background:rgba(100,116,139,0.15);color:var(--text-muted)">+${dayEvents.length-3} more</div>` : ''}
            </div>
          </div>
        `;
      }
      // Stop at last row if we've rendered all days and no overflow
      if (dayCount > totalDays && row >= 4) break;
    }

    grid.innerHTML = html;
    renderDaySidebar(events);
  }

  function renderDaySidebar(allEvents) {
    const sidebar = Utils.el('calendar-sidebar');
    if (!sidebar) return;

    const dateStr = _selectedDay || Utils.today();
    const dayEvs  = allEvents.filter(ev => ev.date === dateStr);

    const dateLabel = _selectedDay ? Utils.formatDate(_selectedDay, 'DD MMM YYYY') : 'Today';
    sidebar.innerHTML = `
      <div style="font-size:var(--text-lg);font-weight:700;margin-bottom:var(--space-4)">${dateLabel}</div>
      ${!dayEvs.length
        ? `<div style="color:var(--text-muted);font-size:var(--text-sm)">No events on this day</div>`
        : dayEvs.map(ev => `
          <div class="list-item">
            <div class="day-event ${ev.type}" style="padding:6px 10px;border-radius:var(--radius-md);font-size:var(--text-xs);white-space:nowrap">
              ${ev.label.slice(0,3)}
            </div>
            <div class="list-item-content">
              <div class="list-item-title text-sm">${ev.label.slice(3).trim()}</div>
              <div class="list-item-subtitle capitalize">${ev.type}</div>
            </div>
          </div>
        `).join('')
      }
      <div style="margin-top:var(--space-4)">
        <div style="font-size:var(--text-xs);font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--text-muted);margin-bottom:var(--space-3)">Legend</div>
        <div style="display:flex;flex-direction:column;gap:6px">
          ${[['deadline','Project Deadline'],['payment','Payment / Receivable'],['expense','Expense'],['event','Friend Event'],['liability','Liability Due']].map(([t,l])=>`
            <div style="display:flex;align-items:center;gap:var(--space-2)">
              <span class="day-event ${t}" style="width:14px;height:14px;border-radius:3px;padding:0;min-width:14px"></span>
              <span class="text-xs text-secondary">${l}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  function selectDay(dateStr) {
    _selectedDay = dateStr;
    render();
  }

  function prevMonth() {
    if (_month === 0) { _month = 11; _year--; }
    else _month--;
    render();
  }

  function nextMonth() {
    if (_month === 11) { _month = 0; _year++; }
    else _month++;
    render();
  }

  function goToToday() {
    const now = new Date();
    _year  = now.getFullYear();
    _month = now.getMonth();
    _selectedDay = Utils.today();
    render();
  }

  function init() { render(); }

  return { init, render, selectDay, prevMonth, nextMonth, goToToday };
})();
