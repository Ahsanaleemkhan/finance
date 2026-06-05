/**
 * FINANCE MANAGER — LIABILITIES MODULE
 * Money I Owe + Money Others Owe Me (Receivables)
 */

const Liabilities = (() => {
  let _tab = 'owe'; // 'owe' | 'receivable'
  let _state = { search:'', status:'', sort:'date', dir:'desc', page:1, perPage:10 };
  let _editId = null;

  function _getCollection() { return _tab === 'owe' ? 'liabilities' : 'receivables'; }

  function _getData() {
    let data = Store.getAll(_getCollection());
    if (_state.search) {
      const q = _state.search.toLowerCase();
      data = data.filter(l => l.personName?.toLowerCase().includes(q) || l.reason?.toLowerCase().includes(q));
    }
    if (_state.status) data = data.filter(l => l.status === _state.status);
    return Utils.sortBy(data, _state.sort, _state.dir);
  }

  function renderSummaryCards() {
    const liabilities  = Store.getAll('liabilities');
    const receivables  = Store.getAll('receivables');
    const totalOwed    = liabilities.filter(l=>l.status!=='paid').reduce((s,l)=>s+(parseFloat(l.amount)||0),0);
    const totalReceive = receivables.filter(r=>r.status!=='paid').reduce((s,r)=>s+(parseFloat(r.amount)||0),0);
    const netBalance   = totalReceive - totalOwed;

    Utils.setText('liab-total-owe',     Utils.formatCurrency(totalOwed));
    Utils.setText('liab-total-receive', Utils.formatCurrency(totalReceive));
    Utils.setText('liab-net-balance',   Utils.formatCurrency(Math.abs(netBalance)));
    const netEl = Utils.el('liab-net-balance');
    if (netEl) netEl.className = `font-mono font-bold ${netBalance>=0?'text-success':'text-danger'}`;
    const netLabelEl = Utils.el('liab-net-label');
    if (netLabelEl) netLabelEl.textContent = netBalance >= 0 ? '▲ Net receivable' : '▼ Net payable';
  }

  function render() {
    renderSummaryCards();
    const data  = _getData();
    const paged = Utils.paginate(data, _state.page, _state.perPage);

    const isOwe  = _tab === 'owe';
    const tbody  = Utils.el('liab-tbody');
    if (!tbody) return;

    Utils.setText('liab-count', `${data.length} record${data.length!==1?'s':''}`);

    // Total for current tab
    const tabTotal = data.filter(l=>l.status!=='paid').reduce((s,l)=>s+(parseFloat(l.amount)||0),0);
    Utils.setText('liab-tab-total', Utils.formatCurrency(tabTotal));

    if (!paged.data.length) {
      tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state"><div class="empty-state-icon">${isOwe?'📤':'📥'}</div><h3>No records found</h3><p>${isOwe?'Track money you owe others':'Track money others owe you'}</p></div></td></tr>`;
    } else {
      tbody.innerHTML = paged.data.map(l => {
        const days   = Utils.daysUntil(l.dueDate);
        const overdue = l.status!=='paid' && days!==null && days<0;
        const status = overdue && l.status!=='paid' ? 'overdue' : l.status;
        return `
        <tr>
          <td>
            <div style="display:flex;align-items:center;gap:var(--space-2)">
              ${Utils.renderAvatar(l.personName,'avatar-sm')}
              <span class="font-semibold">${Utils.truncate(l.personName,20)}</span>
            </div>
          </td>
          <td class="font-mono font-bold ${isOwe?'text-danger':'text-success'}">${Utils.formatCurrency(l.amount)}</td>
          <td>${Utils.formatDate(l.date)}</td>
          <td class="text-secondary text-sm">${Utils.truncate(l.reason||'—',30)}</td>
          <td>
            ${Utils.formatDate(l.dueDate)}
            ${days!==null?`<br><span class="text-xs text-${overdue?'danger':days<=3?'warning':'muted'}">${Utils.getDaysLabel(days)}</span>`:''}
          </td>
          <td>${Utils.getStatusBadge(status)}</td>
          <td>${Utils.formatRelativeTime(l.createdAt)}</td>
          <td>
            <div class="table-actions">
              ${l.status!=='paid'?`<button class="btn btn-ghost btn-sm" onclick="Liabilities.markPaid('${l.id}')" title="Mark Paid" style="font-size:10px;padding:3px 8px">✓ Paid</button>`:''}
              <button class="table-action-btn edit" onclick="Liabilities.edit('${l.id}')" title="Edit"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>
              <button class="table-action-btn delete" onclick="Liabilities.remove('${l.id}')" title="Delete"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>
            </div>
          </td>
        </tr>`;
      }).join('');
    }

    const info = Utils.renderPagination('liab-pagination', paged, 'Liabilities.goToPage');
    const infoEl = Utils.el('liab-info');
    if (infoEl) infoEl.textContent = info || `${data.length} records`;
  }

  function switchTab(tab) {
    _tab = tab;
    _state.page = 1;
    _state.search = '';
    _state.status = '';
    // Update tab buttons
    Utils.qsa('.liab-tab-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    // Update add button label
    const addBtn = Utils.el('liab-add-btn');
    if (addBtn) addBtn.textContent = tab === 'owe' ? '+ Add Debt' : '+ Add Receivable';
    // Table header
    const amtHeader = Utils.el('liab-amount-header');
    if (amtHeader) amtHeader.textContent = tab === 'owe' ? 'Amount I Owe' : 'Amount Owed To Me';
    render();
  }

  function openModal(record = null) {
    _editId = record?.id || null;
    const modal = Utils.el('liab-modal');
    const title = Utils.el('liab-modal-title');
    const form  = Utils.el('liab-form');
    if (!modal || !form) return;

    const isOwe = _tab === 'owe';
    title.innerHTML = _editId ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg> Edit Record' : (isOwe ? '📤 Money I Owe' : '📥 Money Owed To Me');
    form.reset();
    Utils.clearFormValidation(form);

    // Status options
    const statusSel = Utils.el('liab-status');
    if (statusSel) {
      statusSel.innerHTML = ['unpaid','partial','paid'].map(s=>`<option value="${s}">${Utils.capitalize(s)}</option>`).join('');
    }

    if (record) {
      form['liab-person'].value   = record.personName || '';
      form['liab-amount'].value   = record.amount || '';
      form['liab-date'].value     = record.date || '';
      form['liab-reason'].value   = record.reason || '';
      form['liab-due-date'].value = record.dueDate || '';
      form['liab-status'].value   = record.status || 'unpaid';
    } else {
      form['liab-date'].value   = Utils.today();
      form['liab-status'].value = 'unpaid';
    }

    modal.classList.add('active');
    form['liab-person'].focus();
  }

  function closeModal() {
    const modal = Utils.el('liab-modal');
    if (modal) modal.classList.remove('active');
    _editId = null;
  }

  function save() {
    const form = Utils.el('liab-form');
    if (!form) return;
    const { valid } = Utils.validateForm(form);
    if (!valid) { Notifications.warning('Validation Error', 'Please fill required fields'); return; }

    const data = {
      personName: form['liab-person'].value.trim(),
      amount:     parseFloat(form['liab-amount'].value)||0,
      date:       form['liab-date'].value,
      reason:     form['liab-reason'].value.trim(),
      dueDate:    form['liab-due-date'].value,
      status:     form['liab-status'].value
    };

    const col = _getCollection();
    const isOwe = _tab === 'owe';
    if (_editId) {
      Store.update(col, _editId, data);
      // Keep the linked transaction in sync (amount or date may have changed)
      const linkedTx = Store.getAll('transactions').find(t => t.relatedId === _editId && t.relatedCollection === col);
      if (linkedTx) {
        Store.update('transactions', linkedTx.id, {
          description: `${isOwe?'Owe':'Receivable'}: ${data.personName} — ${data.reason}`,
          amount:      data.amount,
          date:        data.date
        });
      }
      Notifications.success('Updated');
    } else {
      const rec = Store.create(col, data);
      Store.addTransaction({
        type: isOwe ? 'liability' : 'receivable',
        description: `${isOwe?'Owe':'Receivable'}: ${data.personName} — ${data.reason}`,
        amount: data.amount,
        date: data.date,
        isCredit: !isOwe,
        relatedId: rec.id,
        relatedCollection: col
      });
      Notifications.success('Record Added', `${Utils.formatCurrency(data.amount)} ${isOwe?'owed to':'receivable from'} ${data.personName}`);
    }

    closeModal();
    render();
    Dashboard.render();
  }

  function edit(id) {
    const rec = Store.getById(_getCollection(), id);
    if (rec) openModal(rec);
  }

  function remove(id) {
    const rec = Store.getById(_getCollection(), id);
    if (!rec) return;
    Notifications.confirm('Delete Record', `Delete this ${Utils.formatCurrency(rec.amount)} record?`, () => {
      Store.remove(_getCollection(), id);
      Notifications.success('Deleted');
      render();
      Dashboard.render();
    });
  }

  function markPaid(id) {
    const rec = Store.getById(_getCollection(), id);
    if (!rec) return;
    Store.update(_getCollection(), id, { status: 'paid' });
    Store.addTransaction({
      type: 'settlement',
      description: `Settled: ${rec.personName}`,
      amount: rec.amount,
      date: Utils.today(),
      isCredit: _tab === 'receivable',
      category: 'Settlement'
    });
    Notifications.success('Marked as Paid', `${rec.personName} settlement recorded`);
    render();
    Dashboard.render();
  }

  function goToPage(page) { _state.page = page; render(); }
  function setSearch(q)   { _state.search = q; _state.page = 1; render(); }
  function setStatus(s)   { _state.status = s; _state.page = 1; render(); }

  function init() {
    switchTab('owe');
  }

  return { init, render, switchTab, openModal, closeModal, save, edit, remove, markPaid, goToPage, setSearch, setStatus };
})();
