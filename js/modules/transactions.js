/**
 * FINANCE MANAGER — TRANSACTIONS MODULE
 * Central unified transaction log with advanced search & filters
 */

const Transactions = (() => {
  let _state = {
    search: '', type: '', category: '', dateFrom: '', dateTo: '',
    amountMin: '', amountMax: '',
    sort: 'date', dir: 'desc', page: 1, perPage: 15
  };

  const TYPE_ICONS = {
    payment:       { icon:'💰', label:'Payment',       color:'var(--success-500)' },
    expense:       { icon:'💸', label:'Expense',       color:'var(--danger-500)'  },
    liability:     { icon:'📤', label:'Liability',     color:'var(--warning-500)' },
    receivable:    { icon:'📥', label:'Receivable',    color:'var(--info-500)'    },
    settlement:    { icon:'🔄', label:'Settlement',    color:'var(--accent-500)'  },
    'friend-expense': { icon:'👥', label:'Shared Exp', color:'var(--primary-500)' },
    project:       { icon:'💼', label:'Project',       color:'var(--primary-400)' }
  };

  function _getData() {
    let data = Store.getAll('transactions');

    if (_state.search) {
      const q = _state.search.toLowerCase();
      data = data.filter(t => t.description?.toLowerCase().includes(q) || t.category?.toLowerCase().includes(q) || t.reference?.toLowerCase().includes(q));
    }
    if (_state.type)     data = data.filter(t => t.type === _state.type);
    if (_state.category) data = data.filter(t => t.category?.toLowerCase().includes(_state.category.toLowerCase()));
    if (_state.dateFrom) data = data.filter(t => t.date >= _state.dateFrom);
    if (_state.dateTo)   data = data.filter(t => t.date <= _state.dateTo);
    if (_state.amountMin !== '') data = data.filter(t => (parseFloat(t.amount)||0) >= parseFloat(_state.amountMin));
    if (_state.amountMax !== '') data = data.filter(t => (parseFloat(t.amount)||0) <= parseFloat(_state.amountMax));

    return Utils.sortBy(data, _state.sort, _state.dir);
  }

  function render() {
    const data  = _getData();
    const paged = Utils.paginate(data, _state.page, _state.perPage);

    // Summary
    const totalIn  = data.filter(t=>t.isCredit).reduce((s,t)=>s+(parseFloat(t.amount)||0),0);
    const totalOut = data.filter(t=>!t.isCredit).reduce((s,t)=>s+(parseFloat(t.amount)||0),0);
    Utils.setText('txn-total-in',  Utils.formatCurrency(totalIn));
    Utils.setText('txn-total-out', Utils.formatCurrency(totalOut));
    Utils.setText('txn-net',       Utils.formatCurrency(totalIn - totalOut));
    Utils.setText('txn-count',     `${data.length} transaction${data.length!==1?'s':''}`);
    const netEl = Utils.el('txn-net');
    if (netEl) netEl.className = `font-mono font-bold ${totalIn>=totalOut?'text-success':'text-danger'}`;

    const tbody = Utils.el('txn-tbody');
    if (!tbody) return;

    if (!paged.data.length) {
      tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state"><div class="empty-state-icon">📋</div><h3>No transactions found</h3><p>Transactions are recorded automatically as you use the app</p></div></td></tr>`;
      Utils.renderPagination('txn-pagination', paged, 'Transactions.goToPage');
      return;
    }

    tbody.innerHTML = paged.data.map(t => {
      const cfg = TYPE_ICONS[t.type] || { icon:'📄', label: t.type, color:'var(--text-muted)' };
      return `
      <tr>
        <td>
          <div style="display:flex;align-items:center;gap:var(--space-2)">
            <div style="width:32px;height:32px;border-radius:var(--radius-md);background:${cfg.color}22;display:flex;align-items:center;justify-content:center;font-size:.9rem;flex-shrink:0">${cfg.icon}</div>
            <span class="badge" style="background:${cfg.color}18;color:${cfg.color};border-color:${cfg.color}30">${cfg.label}</span>
          </div>
        </td>
        <td>
          <div class="font-semibold text-sm">${Utils.truncate(t.description||'—',40)}</div>
          ${t.category?`<div class="text-xs text-muted">${t.category}</div>`:''}
        </td>
        <td class="font-mono font-bold ${t.isCredit?'text-success':'text-danger'}">
          ${t.isCredit?'+ ':'-  '}${Utils.formatCurrency(t.amount)}
        </td>
        <td>${Utils.formatDate(t.date)}</td>
        <td class="text-xs text-muted font-mono">${t.reference||'—'}</td>
        <td>${Utils.formatRelativeTime(t.createdAt)}</td>
        <td>
          <button class="table-action-btn delete" onclick="Transactions.remove('${t.id}')" title="Delete"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>
        </td>
      </tr>`;
    }).join('');

    const info = Utils.renderPagination('txn-pagination', paged, 'Transactions.goToPage');
    const infoEl = Utils.el('txn-info');
    if (infoEl) infoEl.textContent = info || `${data.length} records`;
  }

  function remove(id) {
    Notifications.confirm('Delete Transaction', 'Remove this transaction record?', () => {
      Store.remove('transactions', id);
      Notifications.success('Deleted');
      render();
    });
  }

  function clearFilters() {
    _state = { search:'', type:'', category:'', dateFrom:'', dateTo:'', amountMin:'', amountMax:'', sort:'date', dir:'desc', page:1, perPage:15 };
    // Reset form elements
    ['txn-search','txn-type-filter','txn-cat-filter','txn-date-from','txn-date-to','txn-amount-min','txn-amount-max'].forEach(id => {
      const el = Utils.el(id);
      if (el) el.value = '';
    });
    render();
  }

  function goToPage(page) { _state.page = page; render(); }
  function setSearch(q)     { _state.search    = q; _state.page = 1; render(); }
  function setType(t)       { _state.type      = t; _state.page = 1; render(); }
  function setDateFrom(d)   { _state.dateFrom  = d; _state.page = 1; render(); }
  function setDateTo(d)     { _state.dateTo    = d; _state.page = 1; render(); }
  function setAmountMin(v)  { _state.amountMin = v; _state.page = 1; render(); }
  function setAmountMax(v)  { _state.amountMax = v; _state.page = 1; render(); }
  function setSort(field) {
    if (_state.sort === field) _state.dir = _state.dir==='asc'?'desc':'asc';
    else { _state.sort = field; _state.dir = 'desc'; }
    render();
  }

  function exportAll(format) { Exporter.exportTransactions(format); }

  function init() { render(); }

  return { init, render, remove, clearFilters, goToPage, setSearch, setType, setDateFrom, setDateTo, setAmountMin, setAmountMax, setSort, exportAll };
})();
