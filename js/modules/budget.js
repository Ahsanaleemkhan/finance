/**
 * FINANCE MANAGER — BUDGET PLANNER MODULE
 * Set monthly spending limits per category, track vs actual
 */

const Budget = (() => {
  let _month  = new Date().toISOString().slice(0, 7); // YYYY-MM
  let _editId = null;

  // ── Init ─────────────────────────────────────────────────
  function init() {
    window.addEventListener('store:changed', e => {
      if (e.detail?.collection === 'expenses' || e.detail?.collection === 'budgets') {
        if (document.getElementById('section-budget')?.classList.contains('active')) render();
        // Always refresh dashboard budget widget
        _renderDashWidget();
      }
    });
  }

  // ── Category spending for a given month ───────────────────
  function _getSpend(category, month) {
    return Store.getAll('expenses')
      .filter(e => e.category === category && (e.date || '').startsWith(month))
      .reduce((s, e) => s + (parseFloat(e.amount) || 0), 0);
  }

  // ── Full budget status with live spend data ───────────────
  function getBudgetStatus(month) {
    const m = month || _month;
    return Store.getAll('budgets').map(b => {
      const spent     = _getSpend(b.category, m);
      const pct       = b.monthlyLimit > 0 ? Math.round((spent / b.monthlyLimit) * 100) : 0;
      const remaining = Math.max(0, b.monthlyLimit - spent);
      const over      = spent > b.monthlyLimit;
      return { ...b, spent, remaining, pct, over };
    }).sort((a, b) => b.pct - a.pct);
  }

  // ── Main render ───────────────────────────────────────────
  function render() {
    _renderMonthControls();
    _renderTopSummary();
    _renderCards();
    _renderBudgetTable();
  }

  function _renderMonthControls() {
    const [y, m] = _month.split('-');
    Utils.setText('budget-month-display', `${Utils.monthName(parseInt(m) - 1)} ${y}`);
  }

  function _renderTopSummary() {
    const statuses   = getBudgetStatus(_month);
    const totalLimit = statuses.reduce((s, b) => s + b.monthlyLimit, 0);
    const totalSpent = statuses.reduce((s, b) => s + b.spent, 0);
    const overCount  = statuses.filter(b => b.over).length;
    const warnCount  = statuses.filter(b => !b.over && b.pct >= 80).length;

    Utils.setText('budget-total-limit',   Utils.formatCurrency(totalLimit));
    Utils.setText('budget-total-spent',   Utils.formatCurrency(totalSpent));
    Utils.setText('budget-total-rem',     Utils.formatCurrency(Math.max(0, totalLimit - totalSpent)));
    Utils.setText('budget-over-count',    overCount);
    Utils.setText('budget-warning-count', warnCount);

    const pct = totalLimit > 0 ? Math.min((totalSpent / totalLimit) * 100, 100) : 0;
    const bar = document.getElementById('budget-total-bar');
    if (bar) {
      bar.style.width = pct.toFixed(1) + '%';
      bar.className   = `progress-bar-fill ${pct >= 100 ? 'danger' : pct >= 80 ? 'warning' : 'success'}`;
    }
    const pctEl = document.getElementById('budget-total-pct');
    if (pctEl) pctEl.textContent = pct.toFixed(0) + '%';
  }

  function _renderCards() {
    const container = document.getElementById('budget-cards');
    if (!container) return;

    const statuses = getBudgetStatus(_month);
    if (!statuses.length) {
      container.innerHTML = `
        <div class="empty-state" style="grid-column:1/-1;padding:var(--space-12)">
          <div style="font-size:3rem;margin-bottom:var(--space-3)">📊</div>
          <h3>No budgets set yet</h3>
          <p style="color:var(--text-muted);margin-bottom:var(--space-4)">
            Set monthly spending limits per category.<br>The app will warn you when you're approaching or over budget.
          </p>
          <button class="btn btn-primary" onclick="Budget.openModal()">+ Set First Budget</button>
        </div>`;
      return;
    }

    container.innerHTML = statuses.map(b => {
      const color    = b.over ? 'var(--danger-400)' : b.pct >= 80 ? 'var(--warning-400)' : 'var(--success-400)';
      const pctCap   = Math.min(b.pct, 100);
      const icon     = b.over ? '🔴' : b.pct >= 80 ? '🟡' : '🟢';
      const statusTxt = b.over
        ? `<span style="color:var(--danger-400);font-weight:600">Over by ${Utils.formatCurrency(b.spent - b.monthlyLimit)}</span>`
        : `<span style="color:var(--text-muted)">${Utils.formatCurrency(b.remaining)} left</span>`;

      return `
        <div class="card" style="border-left:3px solid ${color};transition:border-color .3s">
          <div style="display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:var(--space-3)">
            <div>
              <div style="font-weight:700;font-size:var(--text-base)">${icon} ${b.category}</div>
              <div style="font-size:var(--text-xs);margin-top:2px">${statusTxt}</div>
            </div>
            <div style="display:flex;gap:var(--space-1)">
              <button class="table-action-btn edit"   onclick="Budget.openModal('${b.id}')" title="Edit">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
              <button class="table-action-btn delete" onclick="Budget.remove('${b.id}')" title="Delete">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
              </button>
            </div>
          </div>

          <div style="display:flex;justify-content:space-between;margin-bottom:var(--space-2)">
            <span style="font-size:var(--text-sm);color:var(--text-muted)">
              ${Utils.formatCurrency(b.spent)} <span style="color:var(--text-muted)">/ ${Utils.formatCurrency(b.monthlyLimit)}</span>
            </span>
            <span style="font-weight:700;color:${color};font-size:var(--text-sm)">${b.pct}%</span>
          </div>
          <div class="progress-bar" style="height:8px">
            <div class="progress-bar-fill" style="width:${pctCap}%;background:${color};transition:width .6s ease"></div>
          </div>
        </div>`;
    }).join('');
  }

  function _renderBudgetTable() {
    const tbody = document.getElementById('budget-tbody');
    if (!tbody) return;

    const statuses = getBudgetStatus(_month);
    if (!statuses.length) { tbody.innerHTML = ''; return; }

    tbody.innerHTML = statuses.map(b => {
      const color = b.over ? 'var(--danger-400)' : b.pct >= 80 ? 'var(--warning-400)' : 'var(--success-400)';
      const badge = b.over
        ? `<span class="badge badge-danger">Over Budget</span>`
        : b.pct >= 80
          ? `<span class="badge badge-warning">Near Limit</span>`
          : `<span class="badge badge-success">On Track</span>`;
      return `
        <tr>
          <td><strong>${b.category}</strong></td>
          <td class="font-mono">${Utils.formatCurrency(b.monthlyLimit)}</td>
          <td class="font-mono" style="color:${color}">${Utils.formatCurrency(b.spent)}</td>
          <td class="font-mono">${Utils.formatCurrency(b.remaining)}</td>
          <td>
            <div style="display:flex;align-items:center;gap:var(--space-2)">
              <div class="progress-bar" style="width:80px;height:6px">
                <div class="progress-bar-fill" style="width:${Math.min(b.pct,100)}%;background:${color}"></div>
              </div>
              <span style="font-size:var(--text-xs);color:${color};font-weight:600">${b.pct}%</span>
            </div>
          </td>
          <td>${badge}</td>
        </tr>`;
    }).join('');
  }

  // ── Dashboard mini-widget ─────────────────────────────────
  function _renderDashWidget() {
    const el = document.getElementById('dash-budget-alerts');
    if (!el) return;

    const alerts = getBudgetStatus(_month).filter(b => b.pct >= 80).slice(0, 4);
    if (!alerts.length) {
      el.innerHTML = `<div style="color:var(--success-400);font-size:var(--text-sm);padding:var(--space-2)">✅ All budgets on track this month</div>`;
      return;
    }

    el.innerHTML = alerts.map(b => {
      const color = b.over ? 'var(--danger-400)' : 'var(--warning-400)';
      const icon  = b.over ? '🔴' : '🟡';
      return `
        <div style="display:flex;align-items:center;justify-content:space-between;padding:var(--space-2) 0;border-bottom:1px solid var(--border-subtle)">
          <div style="font-size:var(--text-sm);font-weight:600">${icon} ${b.category}</div>
          <div style="font-size:var(--text-xs);color:${color};font-weight:600">${b.pct}% — ${b.over ? 'OVER' : 'Near limit'}</div>
        </div>`;
    }).join('');
  }

  // ── Modal ─────────────────────────────────────────────────
  function openModal(id = null) {
    _editId = id;
    const existing = id ? Store.getById('budgets', id) : null;
    const modal = document.getElementById('budget-modal');
    if (!modal) return;

    document.getElementById('budget-modal-title').innerHTML = id
      ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg> Edit Budget'
      : '📊 Set Budget Limit';

    const sel = document.getElementById('bm-category');
    if (sel) {
      const usedCats = Store.getAll('budgets').filter(b => b.id !== id).map(b => b.category);
      sel.innerHTML = Utils.EXPENSE_CATEGORIES.map(c =>
        `<option value="${c}" ${usedCats.includes(c) ? 'disabled style="opacity:.4"' : ''} ${existing?.category === c ? 'selected' : ''}>${c}${usedCats.includes(c) ? ' ✓' : ''}</option>`
      ).join('');
      if (existing) sel.value = existing.category;
    }

    document.getElementById('bm-limit').value = existing?.monthlyLimit || '';
    document.getElementById('bm-notes').value = existing?.notes || '';

    modal.classList.add('active');
    setTimeout(() => document.getElementById('bm-limit')?.focus(), 100);
  }

  function closeModal() {
    document.getElementById('budget-modal')?.classList.remove('active');
    _editId = null;
  }

  function save() {
    const category = document.getElementById('bm-category')?.value;
    const limit    = parseFloat(document.getElementById('bm-limit')?.value);
    const notes    = document.getElementById('bm-notes')?.value.trim();

    if (!category)          { Notifications.warning('Validation', 'Please select a category'); return; }
    if (!limit || limit <= 0){ Notifications.warning('Validation', 'Limit must be greater than 0'); return; }

    if (_editId) {
      Store.update('budgets', _editId, { category, monthlyLimit: limit, notes });
      Notifications.success('Budget Updated', `${category}: ${Utils.formatCurrency(limit)}/month`);
    } else {
      // Upsert: if budget for this category already exists, update it
      const existing = Store.getAll('budgets').find(b => b.category === category);
      if (existing) {
        Store.update('budgets', existing.id, { monthlyLimit: limit, notes });
        Notifications.success('Budget Updated', `${category}: ${Utils.formatCurrency(limit)}/month`);
      } else {
        Store.create('budgets', { category, monthlyLimit: limit, notes });
        Notifications.success('Budget Set', `${category}: ${Utils.formatCurrency(limit)}/month`);
      }
    }

    closeModal();
    render();
    _renderDashWidget();
  }

  function remove(id) {
    const b = Store.getById('budgets', id);
    if (!b) return;
    Notifications.confirm('Remove Budget', `Remove the "${b.category}" budget limit?`, () => {
      Store.remove('budgets', id);
      render();
      _renderDashWidget();
      Notifications.success('Budget Removed');
    });
  }

  function changeMonth(delta) {
    const [y, m] = _month.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    _month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    render();
  }

  // Used by notifications.js to push alerts
  function checkAlerts() {
    return getBudgetStatus(_month).filter(b => b.pct >= 80);
  }

  return { init, render, openModal, closeModal, save, remove, changeMonth, getBudgetStatus, checkAlerts, renderDashWidget: _renderDashWidget };
})();
