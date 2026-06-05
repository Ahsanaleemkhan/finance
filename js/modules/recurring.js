/**
 * FINANCE MANAGER — RECURRING EXPENSES MODULE
 * Templates that auto-create expenses each month on their scheduled day
 */

const Recurring = (() => {
  let _editId = null;

  // ── Init: auto-create due recurring expenses on startup ───
  function init() {
    _checkAndCreate();
    window.addEventListener('store:changed', e => {
      if (e.detail?.collection === 'recurringExpenses') {
        if (document.getElementById('section-recurring')?.classList.contains('active')) render();
      }
    });
  }

  // ── Auto-create expenses for due recurring templates ───────
  function _checkAndCreate() {
    const today = Utils.today();
    const thisMonth = today.slice(0, 7); // YYYY-MM
    const dayOfMonth = parseInt(today.slice(8, 10));

    const templates = Store.getAll('recurringExpenses');
    let created = 0;

    templates.forEach(tmpl => {
      if (tmpl.isActive === false) return;

      const scheduledDay = parseInt(tmpl.dayOfMonth) || 1;
      if (dayOfMonth < scheduledDay) return; // Not due yet this month

      // Guard: already created this month?
      const alreadyCreated = Store.getAll('expenses').some(e =>
        e.recurringId === tmpl.id && (e.date || '').startsWith(thisMonth)
      );
      if (alreadyCreated) return;

      // Create the expense
      const expDate = `${thisMonth}-${String(scheduledDay).padStart(2, '0')}`;
      const expense = Store.create('expenses', {
        title:       tmpl.title,
        amount:      tmpl.amount,
        category:    tmpl.category,
        date:        expDate,
        notes:       `Auto-created by recurring: ${tmpl.title}`,
        recurringId: tmpl.id
      });

      Store.addTransaction({
        type:              'expense',
        category:          tmpl.category,
        description:       `Recurring: ${tmpl.title}`,
        amount:            tmpl.amount,
        date:              expDate,
        reference:         Utils.generateRef('REC'),
        isCredit:          false,
        relatedId:         expense.id,
        relatedCollection: 'expenses'
      });

      created++;
    });

    if (created > 0) {
      Notifications.info('Auto-Expenses', `${created} recurring expense${created > 1 ? 's' : ''} created for this month`);
    }
  }

  // ── Status helper for a template this month ───────────────
  function _getMonthStatus(tmplId) {
    const today     = Utils.today();
    const thisMonth = today.slice(0, 7);
    const exp = Store.getAll('expenses').find(e =>
      e.recurringId === tmplId && (e.date || '').startsWith(thisMonth)
    );
    return exp ? { created: true, expenseId: exp.id, date: exp.date } : { created: false };
  }

  // ── Main render ───────────────────────────────────────────
  function render() {
    _renderSummary();
    _renderTable();
  }

  function _renderSummary() {
    const templates = Store.getAll('recurringExpenses');
    const active    = templates.filter(t => t.isActive !== false);
    const monthly   = active.reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
    const today     = Utils.today();
    const thisMonth = today.slice(0, 7);
    const doneCount = active.filter(t => _getMonthStatus(t.id).created).length;

    Utils.setHTML('recurring-summary', `
      <div class="stats-grid" style="margin-bottom:0">
        <div class="stat-card primary">
          <div class="stat-label">Monthly Recurring</div>
          <div class="stat-value text-danger" style="font-size:var(--text-2xl)">${Utils.formatCurrency(monthly)}</div>
          <div class="stat-label" style="margin-top:4px">${active.length} active template${active.length !== 1 ? 's' : ''}</div>
        </div>
        <div class="stat-card accent">
          <div class="stat-label">Annual Commitment</div>
          <div class="stat-value" style="font-size:var(--text-2xl)">${Utils.formatCurrency(monthly * 12)}</div>
        </div>
        <div class="stat-card ${doneCount === active.length && active.length > 0 ? 'success' : 'warning'}">
          <div class="stat-label">This Month</div>
          <div class="stat-value" style="font-size:var(--text-2xl)">${doneCount} / ${active.length}</div>
          <div class="stat-label" style="margin-top:4px">auto-created</div>
        </div>
        <div class="stat-card info">
          <div class="stat-label">Total Templates</div>
          <div class="stat-value" style="font-size:var(--text-2xl)">${templates.length}</div>
          <div class="stat-label" style="margin-top:4px">${templates.length - active.length} paused</div>
        </div>
      </div>
    `);
  }

  function _renderTable() {
    const tbody = document.getElementById('recurring-tbody');
    if (!tbody) return;

    const templates = Store.getAll('recurringExpenses');
    Utils.setText('recurring-count-label', `${templates.length} template${templates.length !== 1 ? 's' : ''}`);

    if (!templates.length) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:var(--space-10);color:var(--text-muted)">
        No recurring expenses yet.
        <a href="#" onclick="Recurring.openModal()" style="color:var(--primary-400)">Add your first recurring expense →</a>
      </td></tr>`;
      return;
    }

    tbody.innerHTML = templates.map(t => {
      const status    = _getMonthStatus(t.id);
      const dayOfMonth = parseInt(t.dayOfMonth) || 1;
      const statusBadge = !t.isActive
        ? `<span class="badge badge-gray">Paused</span>`
        : status.created
          ? `<span class="badge badge-success">✓ Done</span>`
          : `<span class="badge badge-warning">Pending</span>`;

      const today   = Utils.today();
      const thisM   = today.slice(0, 7);
      const dueDate = `${thisM}-${String(dayOfMonth).padStart(2,'0')}`;
      const isPast  = today >= dueDate;

      return `
        <tr>
          <td>
            <div style="font-weight:600">${t.title}</div>
            ${t.notes ? `<div style="font-size:var(--text-xs);color:var(--text-muted)">${Utils.truncate(t.notes, 40)}</div>` : ''}
          </td>
          <td><span style="font-weight:700;color:var(--danger-400)">${Utils.formatCurrency(t.amount)}</span></td>
          <td>${t.category || '—'}</td>
          <td>Every ${dayOfMonth}${_ordinal(dayOfMonth)} of month</td>
          <td>${statusBadge}</td>
          <td><span class="badge ${t.isActive !== false ? 'badge-success' : 'badge-gray'}">${t.isActive !== false ? 'Active' : 'Paused'}</span></td>
          <td>
            <div class="table-actions">
              ${t.isActive !== false && !status.created ? `
                <button class="table-action-btn" onclick="Recurring.createNow('${t.id}')" title="Create expense now" style="color:var(--success-400)">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                </button>` : ''}
              <button class="table-action-btn" onclick="Recurring.toggleActive('${t.id}')" title="${t.isActive !== false ? 'Pause' : 'Resume'}" style="color:var(--warning-400)">
                ${t.isActive !== false
                  ? `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>`
                  : `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"/></svg>`
                }
              </button>
              <button class="table-action-btn edit" onclick="Recurring.openModal('${t.id}')" title="Edit">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
              <button class="table-action-btn delete" onclick="Recurring.remove('${t.id}')" title="Delete">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
              </button>
            </div>
          </td>
        </tr>`;
    }).join('');
  }

  function _ordinal(n) {
    n = parseInt(n);
    const s = ['th','st','nd','rd'], v = n % 100;
    return s[(v - 20) % 10] || s[v] || s[0];
  }

  // ── Manual trigger ────────────────────────────────────────
  function createNow(id) {
    const tmpl = Store.getById('recurringExpenses', id);
    if (!tmpl) return;

    const today     = Utils.today();
    const thisMonth = today.slice(0, 7);
    const alreadyCreated = Store.getAll('expenses').some(e =>
      e.recurringId === id && (e.date || '').startsWith(thisMonth)
    );

    if (alreadyCreated) {
      Notifications.warning('Already Created', `"${tmpl.title}" was already created for this month`);
      return;
    }

    const scheduledDay = parseInt(tmpl.dayOfMonth) || 1;
    const expDate = `${thisMonth}-${String(scheduledDay).padStart(2,'0')}`;

    const expense = Store.create('expenses', {
      title:       tmpl.title,
      amount:      tmpl.amount,
      category:    tmpl.category,
      date:        expDate,
      notes:       `Manual: recurring expense "${tmpl.title}"`,
      recurringId: id
    });

    Store.addTransaction({
      type:              'expense',
      category:          tmpl.category,
      description:       `Recurring: ${tmpl.title}`,
      amount:            tmpl.amount,
      date:              expDate,
      reference:         Utils.generateRef('REC'),
      isCredit:          false,
      relatedId:         expense.id,
      relatedCollection: 'expenses'
    });

    Notifications.success('Expense Created', `${tmpl.title} — ${Utils.formatCurrency(tmpl.amount)} logged`);
    render();
  }

  // ── Toggle active/paused ──────────────────────────────────
  function toggleActive(id) {
    const tmpl = Store.getById('recurringExpenses', id);
    if (!tmpl) return;
    const next = tmpl.isActive === false ? true : false;
    Store.update('recurringExpenses', id, { isActive: next });
    Notifications.success(next ? 'Resumed' : 'Paused', `"${tmpl.title}" is now ${next ? 'active' : 'paused'}`);
    render();
  }

  // ── Modal ─────────────────────────────────────────────────
  function openModal(id = null) {
    _editId = id;
    const tmpl  = id ? Store.getById('recurringExpenses', id) : null;
    const modal = document.getElementById('rec-modal');
    if (!modal) return;

    document.getElementById('rec-modal-title').innerHTML = id
      ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg> Edit Recurring Expense'
      : '🔁 Add Recurring Expense';

    document.getElementById('rm-title').value       = tmpl?.title || '';
    document.getElementById('rm-amount').value      = tmpl?.amount || '';
    document.getElementById('rm-day').value         = tmpl?.dayOfMonth || '1';
    document.getElementById('rm-notes').value       = tmpl?.notes || '';

    const catSel = document.getElementById('rm-category');
    if (catSel) {
      catSel.innerHTML = Utils.EXPENSE_CATEGORIES.map(c =>
        `<option value="${c}" ${tmpl?.category === c ? 'selected' : ''}>${c}</option>`
      ).join('');
      if (tmpl?.category) catSel.value = tmpl.category;
    }

    modal.classList.add('active');
    setTimeout(() => document.getElementById('rm-title')?.focus(), 100);
  }

  function closeModal() {
    document.getElementById('rec-modal')?.classList.remove('active');
    _editId = null;
  }

  function save() {
    const title  = document.getElementById('rm-title')?.value.trim();
    const amount = parseFloat(document.getElementById('rm-amount')?.value);
    const cat    = document.getElementById('rm-category')?.value;
    const day    = parseInt(document.getElementById('rm-day')?.value) || 1;
    const notes  = document.getElementById('rm-notes')?.value.trim();

    if (!title)              { Notifications.warning('Validation', 'Title is required'); return; }
    if (!amount || amount <= 0) { Notifications.warning('Validation', 'Amount must be greater than 0'); return; }
    if (day < 1 || day > 28) { Notifications.warning('Validation', 'Day must be between 1 and 28'); return; }

    const data = { title, amount, category: cat, dayOfMonth: day, notes, isActive: true };

    if (_editId) {
      // preserve isActive from existing record
      const existing = Store.getById('recurringExpenses', _editId);
      Store.update('recurringExpenses', _editId, { ...data, isActive: existing?.isActive !== false });
      Notifications.success('Updated', `"${title}" updated`);
    } else {
      Store.create('recurringExpenses', data);
      Notifications.success('Recurring Added', `"${title}" will auto-create on the ${day}${_ordinal(day)} each month`);
    }

    closeModal();
    render();
  }

  function remove(id) {
    const tmpl = Store.getById('recurringExpenses', id);
    if (!tmpl) return;
    Notifications.confirm('Remove Recurring Expense', `Remove template "${tmpl.title}"? Future auto-creation will stop. Past expenses are NOT deleted.`, () => {
      Store.remove('recurringExpenses', id);
      render();
      Notifications.success('Removed', `"${tmpl.title}" template deleted`);
    });
  }

  return { init, render, openModal, closeModal, save, remove, createNow, toggleActive };
})();
