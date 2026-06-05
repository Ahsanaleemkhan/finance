/**
 * FINANCE MANAGER — EXPENSES MODULE
 * Personal expenses: CRUD, categories, monthly grouping, charts
 */

const Expenses = (() => {
  let _state = { search:'', category:'', month:'', sort:'date', dir:'desc', page:1, perPage:10 };
  let _editId = null;

  function _getData() {
    let data = Store.getAll('expenses');
    if (_state.search) {
      const q = _state.search.toLowerCase();
      data = data.filter(e => e.title?.toLowerCase().includes(q) || e.description?.toLowerCase().includes(q) || e.category?.toLowerCase().includes(q));
    }
    if (_state.category) data = data.filter(e => e.category === _state.category);
    if (_state.month)    data = data.filter(e => e.date?.startsWith(_state.month));
    return Utils.sortBy(data, _state.sort, _state.dir);
  }

  function render() {
    const data  = _getData();
    const paged = Utils.paginate(data, _state.page, _state.perPage);

    // Summary stats
    const total = data.reduce((s,e) => s + (parseFloat(e.amount)||0), 0);
    const now = new Date();
    const thisMonth = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
    const monthTotal = Store.getAll('expenses').filter(e => e.date?.startsWith(thisMonth)).reduce((s,e)=>s+(parseFloat(e.amount)||0),0);

    Utils.setText('exp-total',       Utils.formatCurrency(total));
    Utils.setText('exp-month-total', Utils.formatCurrency(monthTotal));
    Utils.setText('exp-count',       `${data.length} expense${data.length!==1?'s':''}`);

    const tbody = Utils.el('expenses-tbody');
    if (!tbody) return;

    if (!paged.data.length) {
      tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state"><div class="empty-state-icon">💸</div><h3>No expenses found</h3><p>Track your personal expenses here</p></div></td></tr>`;
    } else {
      tbody.innerHTML = paged.data.map(e => `
        <tr>
          <td class="font-semibold">${Utils.truncate(e.title,30)}</td>
          <td class="font-mono text-danger font-bold">${Utils.formatCurrency(e.amount)}</td>
          <td>${Utils.formatDate(e.date)}</td>
          <td><span class="badge badge-primary">${e.category||'—'}</span></td>
          <td class="text-secondary text-sm">${Utils.truncate(e.description||'—',35)}</td>
          <td>${Utils.formatRelativeTime(e.createdAt)}</td>
          <td>
            <div class="table-actions">
              <button class="table-action-btn edit" onclick="Expenses.edit('${e.id}')" title="Edit"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>
              <button class="table-action-btn delete" onclick="Expenses.remove('${e.id}')" title="Delete"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>
            </div>
          </td>
        </tr>
      `).join('');
    }

    const info = Utils.renderPagination('expenses-pagination', paged, 'Expenses.goToPage');
    const infoEl = Utils.el('expenses-info');
    if (infoEl) infoEl.textContent = info || `${data.length} records`;

    renderCategoryBreakdown();
    renderExpenseChart();
  }

  function renderCategoryBreakdown() {
    const el = Utils.el('exp-categories');
    if (!el) return;
    const allExp = Store.getAll('expenses');
    const grouped = Utils.groupBy(allExp, 'category');
    const entries = Object.entries(grouped).map(([cat, items]) => ({
      cat, total: items.reduce((s,e)=>s+(parseFloat(e.amount)||0),0), count: items.length
    })).sort((a,b) => b.total - a.total);

    if (!entries.length) { el.innerHTML = '<div class="text-muted text-sm">No data</div>'; return; }

    const grandTotal = entries.reduce((s,e)=>s+e.total,0);
    el.innerHTML = entries.slice(0,8).map((e,i) => `
      <div style="margin-bottom:var(--space-3)">
        <div class="flex justify-between text-sm mb-1">
          <span style="font-weight:500">${e.cat}</span>
          <span class="font-mono text-danger">${Utils.formatCurrency(e.total)}</span>
        </div>
        <div class="progress-bar" style="height:6px">
          <div class="progress-bar-fill" style="width:${Utils.percentage(e.total,grandTotal)}%;background:${Utils.getChartColor(i)}"></div>
        </div>
        <div class="text-xs text-muted mt-1">${e.count} transaction${e.count!==1?'s':''} · ${Utils.percentage(e.total,grandTotal).toFixed(1)}%</div>
      </div>
    `).join('');
  }

  function renderExpenseChart() {
    const allExp = Store.getAll('expenses');
    const grouped = Utils.groupBy(allExp, 'category');
    const labels  = Object.keys(grouped);
    const values  = labels.map(k => grouped[k].reduce((s,e)=>s+(parseFloat(e.amount)||0),0));
    if (labels.length) {
      Charts.renderExpenseCategory('chart-expense-category', labels, values);
    }
  }

  function openModal(expense = null) {
    _editId = expense?.id || null;
    const modal = Utils.el('expense-modal');
    const title = Utils.el('expense-modal-title');
    const form  = Utils.el('expense-form');
    if (!modal || !form) return;

    title.innerHTML = _editId ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg> Edit Expense' : '💸 New Expense';
    form.reset();
    Utils.clearFormValidation(form);

    // Populate category
    const catSel = Utils.el('exp-category');
    if (catSel) {
      catSel.innerHTML = `<option value="">Select Category</option>` +
        Utils.EXPENSE_CATEGORIES.map(c => `<option value="${c}">${c}</option>`).join('');
    }

    if (expense) {
      form['exp-title'].value       = expense.title || '';
      form['exp-amount'].value      = expense.amount || '';
      form['exp-date'].value        = expense.date || '';
      form['exp-category'].value    = expense.category || '';
      form['exp-description'].value = expense.description || '';
    } else {
      form['exp-date'].value = Utils.today();
    }

    modal.classList.add('active');
    form['exp-title'].focus();
  }

  function closeModal() {
    const modal = Utils.el('expense-modal');
    if (modal) modal.classList.remove('active');
    _editId = null;
  }

  function save() {
    const form = Utils.el('expense-form');
    if (!form) return;
    const { valid } = Utils.validateForm(form);
    if (!valid) { Notifications.warning('Validation Error', 'Please fill required fields'); return; }

    const data = {
      title:       form['exp-title'].value.trim(),
      amount:      parseFloat(form['exp-amount'].value)||0,
      date:        form['exp-date'].value,
      category:    form['exp-category'].value,
      description: form['exp-description'].value.trim()
    };

    if (_editId) {
      Store.update('expenses', _editId, data);
      // Keep the linked transaction in sync (amount/date/category may have changed)
      const linkedTx = Store.getAll('transactions').find(t => t.relatedId === _editId && t.relatedCollection === 'expenses');
      if (linkedTx) {
        Store.update('transactions', linkedTx.id, {
          description: data.title,
          amount:      data.amount,
          date:        data.date,
          category:    data.category
        });
      }
      Notifications.success('Expense Updated');
    } else {
      const exp = Store.create('expenses', data);
      Store.addTransaction({ type:'expense', description:data.title, amount:data.amount, date:data.date, isCredit:false, category:data.category, relatedId:exp.id, relatedCollection:'expenses' });
      Notifications.success('Expense Added', `${Utils.formatCurrency(data.amount)} recorded`);
    }

    closeModal();
    render();
    Dashboard.render();
  }

  function edit(id) {
    const e = Store.getById('expenses', id);
    if (e) openModal(e);
  }

  function remove(id) {
    const e = Store.getById('expenses', id);
    if (!e) return;
    Notifications.confirm('Delete Expense', `Delete "${e.title}"?`, () => {
      Store.remove('expenses', id);
      Notifications.success('Deleted', 'Expense removed');
      render();
      Dashboard.render();
    });
  }

  function goToPage(page) { _state.page = page; render(); }
  function setSearch(q)   { _state.search = q;   _state.page = 1; render(); }
  function setCategory(c) { _state.category = c; _state.page = 1; render(); }
  function setMonth(m)    { _state.month = m;    _state.page = 1; render(); }

  function init() {
    // Category filter dropdown — populate once on startup
    const catFilter = Utils.el('exp-cat-filter');
    if (catFilter) {
      catFilter.innerHTML = `<option value="">All Categories</option>` +
        Utils.EXPENSE_CATEGORIES.map(c => `<option value="${c}">${c}</option>`).join('');
    }
    window.addEventListener('store:changed', e => {
      if (e.detail?.collection === 'expenses') {
        if (document.getElementById('section-expenses')?.classList.contains('active')) render();
      }
    });
  }

  return { init, render, openModal, closeModal, save, edit, remove, goToPage, setSearch, setCategory, setMonth };
})();
