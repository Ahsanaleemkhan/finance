/**
 * FINANCE MANAGER — PAYMENTS MODULE
 * Record payments, link to projects, full history
 */

const Payments = (() => {
  let _state = { search:'', projectId:'', method:'', sort:'date', dir:'desc', page:1, perPage:10 };
  let _editId = null;

  function _getData() {
    let data = Store.getAll('payments');
    if (_state.search) {
      const q = _state.search.toLowerCase();
      data = data.filter(p => p.projectName?.toLowerCase().includes(q) || p.reference?.toLowerCase().includes(q) || p.notes?.toLowerCase().includes(q));
    }
    if (_state.projectId) data = data.filter(p => p.projectId === _state.projectId);
    if (_state.method)    data = data.filter(p => p.method === _state.method);
    return Utils.sortBy(data, _state.sort, _state.dir);
  }

  function render() {
    const data  = _getData();
    const paged = Utils.paginate(data, _state.page, _state.perPage);

    const total = data.reduce((s,p) => s + (parseFloat(p.amount)||0), 0);
    const totalEl = Utils.el('payments-total');
    if (totalEl) totalEl.textContent = Utils.formatCurrency(total);
    const cntEl = Utils.el('payments-count');
    if (cntEl) cntEl.textContent = `${data.length} payment${data.length!==1?'s':''}`;

    const tbody = Utils.el('payments-tbody');
    if (!tbody) return;

    if (!paged.data.length) {
      tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state"><div class="empty-state-icon">💳</div><h3>No payments found</h3><p>Record your first payment</p></div></td></tr>`;
    } else {
      tbody.innerHTML = paged.data.map(p => `
        <tr>
          <td>
            <div class="font-semibold">${Utils.truncate(p.projectName||'—',25)}</div>
          </td>
          <td class="font-mono text-success font-bold">${Utils.formatCurrency(p.amount)}</td>
          <td>${Utils.formatDate(p.date)}</td>
          <td><span class="badge badge-info">${p.method}</span></td>
          <td class="font-mono text-xs text-muted">${p.reference||'—'}</td>
          <td class="text-secondary text-sm">${Utils.truncate(p.notes||'—',30)}</td>
          <td>${Utils.formatRelativeTime(p.createdAt)}</td>
          <td>
            <div class="table-actions">
              <button class="table-action-btn edit" onclick="Payments.edit('${p.id}')" title="Edit"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>
              <button class="table-action-btn delete" onclick="Payments.remove('${p.id}')" title="Delete"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>
            </div>
          </td>
        </tr>
      `).join('');
    }

    const info = Utils.renderPagination('payments-pagination', paged, 'Payments.goToPage');
    const infoEl = Utils.el('payments-info');
    if (infoEl) infoEl.textContent = info || `${data.length} records`;
  }

  function _populateProjectDropdown(selectId) {
    const sel = Utils.el(selectId);
    if (!sel) return;
    const projects = Store.getAll('projects').filter(p => p.status !== 'cancelled');
    sel.innerHTML = `<option value="">-- Select Project --</option>` +
      projects.map(p => `<option value="${p.id}">${p.name} (${p.clientName})</option>`).join('');
  }

  function openModal(payment = null) {
    _editId = payment?.id || null;
    const modal = Utils.el('payment-modal');
    const title = Utils.el('payment-modal-title');
    const form  = Utils.el('payment-form');
    if (!modal || !form) return;

    title.innerHTML = _editId ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg> Edit Payment' : 'Record Payment';
    form.reset();
    Utils.clearFormValidation(form);
    _populateProjectDropdown('pay-project');

    // Populate method dropdown
    const methodSel = Utils.el('pay-method');
    if (methodSel) {
      methodSel.innerHTML = Utils.PAYMENT_METHODS.map(m => `<option value="${m}">${m}</option>`).join('');
    }

    if (payment) {
      form['pay-project'].value   = payment.projectId || '';
      form['pay-amount'].value    = payment.amount || '';
      form['pay-date'].value      = payment.date || '';
      form['pay-method'].value    = payment.method || '';
      form['pay-reference'].value = payment.reference || '';
      form['pay-notes'].value     = payment.notes || '';
    } else {
      form['pay-date'].value = Utils.today();
      if (methodSel) methodSel.value = 'Bank Transfer';
      // Auto-generate reference
      const refEl = Utils.el('pay-reference');
      if (refEl) refEl.value = Utils.generateRef('PAY');
    }

    modal.classList.add('active');
  }

  function closeModal() {
    const modal = Utils.el('payment-modal');
    if (modal) modal.classList.remove('active');
    _editId = null;
  }

  function save() {
    const form = Utils.el('payment-form');
    if (!form) return;
    const { valid } = Utils.validateForm(form);
    if (!valid) { Notifications.warning('Validation Error', 'Please fill required fields'); return; }

    const projectId = form['pay-project'].value;
    const project   = Store.getById('projects', projectId);
    const amount    = parseFloat(form['pay-amount'].value)||0;

    const data = {
      projectId,
      projectName: project?.name || '',
      amount,
      date:      form['pay-date'].value,
      method:    form['pay-method'].value,
      reference: form['pay-reference'].value.trim(),
      notes:     form['pay-notes'].value.trim()
    };

    if (_editId) {
      // Reverse old amount from project
      const old = Store.getById('payments', _editId);
      if (old && old.projectId) {
        const oldProj = Store.getById('projects', old.projectId);
        if (oldProj) {
          Store.update('projects', old.projectId, { amountReceived: Math.max(0, (parseFloat(oldProj.amountReceived)||0) - (parseFloat(old.amount)||0)) });
        }
      }
      Store.update('payments', _editId, data);
      // Keep the linked transaction in sync
      const linkedTx = Store.getAll('transactions').find(t => t.relatedId === _editId && t.relatedCollection === 'payments');
      if (linkedTx) {
        Store.update('transactions', linkedTx.id, {
          description: `Payment from ${project?.clientName||'Client'} for ${project?.name||''}`,
          amount:      data.amount,
          date:        data.date
        });
      }
      Notifications.success('Payment Updated');
    } else {
      const pay = Store.create('payments', data);
      Store.addTransaction({ type:'payment', description:`Payment from ${project?.clientName||'Client'} for ${project?.name||''}`, amount, date: data.date, isCredit: true, relatedId: pay.id, relatedCollection:'payments', category: 'Income' });
      Notifications.success('Payment Recorded', `${Utils.formatCurrency(amount)} recorded`);
    }

    // Update project's received amount by summing ALL payment records.
    // This is always correct: after create/update the store already has the final state.
    if (projectId) {
      const proj = Store.getById('projects', projectId);
      if (proj) {
        const newTotal = Store.getAll('payments')
          .filter(p => p.projectId === projectId)
          .reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
        Store.update('projects', projectId, { amountReceived: newTotal });
      }
    }

    closeModal();
    render();
    Dashboard.render();
  }

  function edit(id) {
    const p = Store.getById('payments', id);
    if (p) openModal(p);
  }

  function remove(id) {
    const p = Store.getById('payments', id);
    if (!p) return;
    Notifications.confirm('Delete Payment', `Delete this ${Utils.formatCurrency(p.amount)} payment?`, () => {
      // Reverse from project
      if (p.projectId) {
        const proj = Store.getById('projects', p.projectId);
        if (proj) {
          Store.update('projects', p.projectId, { amountReceived: Math.max(0, (parseFloat(proj.amountReceived)||0) - (parseFloat(p.amount)||0)) });
        }
      }
      Store.remove('payments', id);
      Notifications.success('Deleted', 'Payment removed');
      render();
      Dashboard.render();
    });
  }

  function goToPage(page) { _state.page = page; render(); }
  function setSearch(q)   { _state.search = q; _state.page = 1; render(); }
  function setProject(id) { _state.projectId = id; _state.page = 1; render(); }

  function init() {
    render();
    // Populate project filter
    const projFilter = Utils.el('payments-project-filter');
    if (projFilter) {
      const projects = Store.getAll('projects');
      projFilter.innerHTML = `<option value="">All Projects</option>` + projects.map(p => `<option value="${p.id}">${p.name}</option>`).join('');
    }
  }

  return { init, render, openModal, closeModal, save, edit, remove, goToPage, setSearch, setProject };
})();
