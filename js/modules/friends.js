/**
 * FINANCE MANAGER — FRIENDS (Shared Expense) MODULE
 * Event-based expense sharing with auto settlement calculation
 */

const Friends = (() => {
  let _state = { search:'', sort:'eventDate', dir:'desc', page:1, perPage:10 };
  let _editId = null;
  let _participantCount = 0;

  // ── Settlement calculation ────────────────────────────────
  function _calcSettlement(participants) {
    if (!participants || !participants.length) return [];
    const total = participants.reduce((s,p)=>s+(parseFloat(p.amountPaid)||0),0);
    const perPerson = total / participants.length;
    return participants.map(p => {
      const paid  = parseFloat(p.amountPaid)||0;
      const share = parseFloat(p.shareAmount)||0 || perPerson;
      const net   = paid - share;
      return { ...p, shareAmount: share, net, shouldReceive: net > 0 ? net : 0, shouldPay: net < 0 ? Math.abs(net) : 0 };
    });
  }

  function _calcEventTotals(ev) {
    const participants = _calcSettlement(ev.participants || []);
    const totalPaid = participants.reduce((s,p)=>s+(parseFloat(p.amountPaid)||0),0);
    return { ...ev, participants, totalPaid };
  }

  // ── Render events list ────────────────────────────────────
  function render() {
    let data = Store.getAll('friendEvents').map(_calcEventTotals);
    if (_state.search) {
      const q = _state.search.toLowerCase();
      data = data.filter(ev => ev.eventName?.toLowerCase().includes(q) || ev.description?.toLowerCase().includes(q) || ev.participants?.some(p=>p.name?.toLowerCase().includes(q)));
    }
    data = Utils.sortBy(data, _state.sort, _state.dir);
    const paged = Utils.paginate(data, _state.page, _state.perPage);

    const totalShared = data.reduce((s,ev)=>s+(parseFloat(ev.totalExpense)||0),0);
    Utils.setText('friends-total', Utils.formatCurrency(totalShared));
    Utils.setText('friends-count', `${data.length} event${data.length!==1?'s':''}`);

    const list = Utils.el('friends-event-list');
    if (!list) return;

    if (!paged.data.length) {
      list.innerHTML = `<div class="empty-state"><div class="empty-state-icon">👥</div><h3>No shared expenses</h3><p>Create an event to split expenses with friends</p></div>`;
      return;
    }

    list.innerHTML = paged.data.map(ev => {
      const settled   = ev.participants.every(p => Math.abs(p.net) < 0.01);
      const debtors   = ev.participants.filter(p=>p.net<-0.01);
      const creditors = ev.participants.filter(p=>p.net>0.01);
      return `
      <div class="card" style="margin-bottom:var(--space-4)">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:var(--space-3);flex-wrap:wrap">
          <div style="flex:1;min-width:0">
            <div style="display:flex;align-items:center;gap:var(--space-3);margin-bottom:var(--space-2)">
              <div style="width:40px;height:40px;border-radius:var(--radius-lg);background:var(--gradient-primary);display:flex;align-items:center;justify-content:center;font-size:1.2rem;flex-shrink:0">🎉</div>
              <div>
                <h4 style="margin:0;font-size:var(--text-lg)">${ev.eventName}</h4>
                <div class="text-secondary text-sm">${Utils.formatDate(ev.eventDate)} · ${ev.participants.length} participants</div>
              </div>
            </div>
            ${ev.description?`<p class="text-sm text-secondary" style="margin-bottom:var(--space-3)">${ev.description}</p>`:''}
            <div style="display:flex;gap:var(--space-3);flex-wrap:wrap;margin-bottom:var(--space-3)">
              <div style="background:rgba(99,102,241,0.1);border-radius:var(--radius-lg);padding:var(--space-2) var(--space-3)">
                <div class="text-xs text-muted">Total Expense</div>
                <div class="font-mono font-bold">${Utils.formatCurrency(ev.totalExpense)}</div>
              </div>
              <div style="background:rgba(34,197,94,0.1);border-radius:var(--radius-lg);padding:var(--space-2) var(--space-3)">
                <div class="text-xs text-muted">Per Person</div>
                <div class="font-mono font-bold text-success">${Utils.formatCurrency(ev.totalExpense / (ev.participants.length||1))}</div>
              </div>
            </div>
            <!-- Participants -->
            <div style="display:flex;flex-wrap:wrap;gap:var(--space-2);margin-bottom:var(--space-3)">
              ${ev.participants.map(p=>`
                <div style="background:var(--bg-elevated);border:1px solid var(--border-subtle);border-radius:var(--radius-lg);padding:var(--space-2) var(--space-3);min-width:140px">
                  <div style="display:flex;align-items:center;gap:var(--space-2);margin-bottom:4px">
                    ${Utils.renderAvatar(p.name,'avatar-sm')}
                    <span class="font-semibold text-sm">${p.name}</span>
                  </div>
                  <div class="text-xs text-muted">Paid: <span class="font-mono text-success">${Utils.formatCurrency(p.amountPaid)}</span></div>
                  <div class="text-xs text-muted">Share: <span class="font-mono">${Utils.formatCurrency(p.shareAmount)}</span></div>
                  <div class="text-xs font-semibold mt-1 ${p.net>0.01?'text-success':p.net<-0.01?'text-danger':'text-muted'}">
                    ${p.net>0.01?'Receives '+Utils.formatCurrency(p.net):p.net<-0.01?'Owes '+Utils.formatCurrency(Math.abs(p.net)):'Settled ✓'}
                  </div>
                </div>
              `).join('')}
            </div>
            <!-- Settlement summary -->
            ${debtors.length && creditors.length ? `
              <div style="background:rgba(245,158,11,0.08);border:1px solid rgba(245,158,11,0.2);border-radius:var(--radius-lg);padding:var(--space-3)">
                <div class="text-xs font-semibold text-warning mb-2">💡 Settlement Summary</div>
                ${debtors.map(debtor => {
                  const cred = creditors[0];
                  return `<div class="text-sm" style="margin-bottom:4px">
                    <span class="text-danger font-semibold">${debtor.name}</span>
                    <span class="text-muted"> → pays </span>
                    <span class="font-mono">${Utils.formatCurrency(debtor.shouldPay)}</span>
                    <span class="text-muted"> → to </span>
                    <span class="text-success font-semibold">${cred?.name||''}</span>
                  </div>`;
                }).join('')}
              </div>
            ` : settled ? `<div class="badge badge-success">✓ All Settled</div>` : ''}
          </div>
          <div style="display:flex;flex-direction:column;gap:var(--space-2)">
            <button class="btn btn-ghost btn-sm" onclick="Friends.edit('${ev.id}')"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg> Edit</button>
            <button class="btn btn-outline-danger btn-sm" onclick="Friends.remove('${ev.id}')"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>
          </div>
        </div>
      </div>`;
    }).join('');

    Utils.renderPagination('friends-pagination', paged, 'Friends.goToPage');
    renderGlobalSettlement(data);
  }

  function renderGlobalSettlement(events) {
    const el = Utils.el('friends-global-settlement');
    if (!el) return;
    const balances = {};
    events.forEach(ev => {
      (ev.participants||[]).forEach(p => {
        if (!balances[p.name]) balances[p.name] = 0;
        balances[p.name] += parseFloat(p.net)||0;
      });
    });
    const entries = Object.entries(balances).sort((a,b)=>b[1]-a[1]);
    if (!entries.length) { el.innerHTML = '<div class="text-muted text-sm">No data</div>'; return; }
    el.innerHTML = entries.map(([name,net])=>`
      <div class="list-item">
        ${Utils.renderAvatar(name,'avatar-sm')}
        <div class="list-item-content">
          <div class="list-item-title">${name}</div>
          <div class="list-item-subtitle">${net>0.01?'Should receive':net<-0.01?'Should pay':'Settled'}</div>
        </div>
        <div class="list-item-right">
          <span class="font-mono font-bold ${net>0.01?'text-success':net<-0.01?'text-danger':'text-muted'}">${net>0.01?'+':net<-0.01?'-':''}${Utils.formatCurrency(Math.abs(net))}</span>
        </div>
      </div>
    `).join('');

    // Update friend chart
    const names = entries.map(([n])=>n);
    const amounts = entries.map(([,v])=>Utils.roundTo(v));
    if (names.length) Charts.renderFriendSettlement('chart-friend-settlement', names, amounts);
  }

  // ── Participant rows in modal ─────────────────────────────
  function addParticipantRow(data = null) {
    _participantCount++;
    const i = _participantCount;
    const container = Utils.el('participants-container');
    if (!container) return;
    const row = document.createElement('div');
    row.className = 'dynamic-row';
    row.id = `participant-row-${i}`;
    row.innerHTML = `
      <div style="flex:1;display:grid;grid-template-columns:1fr 1fr 1fr;gap:var(--space-2)">
        <div>
          <input type="text" class="form-control form-control-sm" placeholder="Friend Name *" id="pt-name-${i}" value="${data?.name||''}" required>
        </div>
        <div>
          <input type="number" class="form-control form-control-sm" placeholder="Amount Paid" id="pt-paid-${i}" value="${data?.amountPaid||''}" min="0" step="any" oninput="Friends.updateAutoShare()">
        </div>
        <div>
          <input type="number" class="form-control form-control-sm" placeholder="Share (auto)" id="pt-share-${i}" value="${data?.shareAmount||''}" min="0" step="any">
        </div>
      </div>
      <button class="row-remove" onclick="Friends.removeParticipantRow(${i})" title="Remove">✕</button>
    `;
    container.appendChild(row);
    _updateTotalPaid();
  }

  function removeParticipantRow(i) {
    const row = Utils.el(`participant-row-${i}`);
    if (row) row.remove();
    _updateTotalPaid();
  }

  function updateAutoShare() {
    const totalExpense = parseFloat(Utils.el('friend-total-expense')?.value)||0;
    const rows = document.querySelectorAll('[id^="participant-row-"]');
    const count = rows.length;
    if (!count || !totalExpense) return;
    const perPerson = totalExpense / count;
    rows.forEach(row => {
      const idx = row.id.replace('participant-row-','');
      const shareEl = Utils.el(`pt-share-${idx}`);
      if (shareEl && !shareEl.value) shareEl.placeholder = Utils.roundTo(perPerson).toString();
    });
    _updateTotalPaid();
  }

  function _updateTotalPaid() {
    let totalPaid = 0;
    document.querySelectorAll('[id^="pt-paid-"]').forEach(el => { totalPaid += parseFloat(el.value)||0; });
    const el = Utils.el('friend-total-paid-display');
    if (el) el.textContent = Utils.formatCurrency(totalPaid);
  }

  function _collectParticipants() {
    const rows = document.querySelectorAll('[id^="participant-row-"]');
    const totalExpense = parseFloat(Utils.el('friend-total-expense')?.value)||0;
    const perPerson = rows.length ? totalExpense / rows.length : 0;
    const participants = [];
    let valid = true;
    rows.forEach(row => {
      const idx = row.id.replace('participant-row-','');
      const name  = Utils.el(`pt-name-${idx}`)?.value?.trim();
      const paid  = parseFloat(Utils.el(`pt-paid-${idx}`)?.value)||0;
      const share = parseFloat(Utils.el(`pt-share-${idx}`)?.value)||perPerson;
      if (!name) { valid = false; return; }
      participants.push({ name, amountPaid: paid, shareAmount: Utils.roundTo(share), notes: '' });
    });
    return { participants, valid };
  }

  // ── Modal ─────────────────────────────────────────────────
  function openModal(event = null) {
    _editId = event?.id || null;
    _participantCount = 0;
    const modal = Utils.el('friends-modal');
    const title = Utils.el('friends-modal-title');
    const form  = Utils.el('friends-form');
    const container = Utils.el('participants-container');
    if (!modal || !form) return;

    title.innerHTML = _editId ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg> Edit Event' : '👥 New Shared Expense';
    form.reset();
    if (container) container.innerHTML = '';

    if (event) {
      form['friend-event-name'].value    = event.eventName || '';
      form['friend-event-date'].value    = event.eventDate || '';
      form['friend-description'].value   = event.description || '';
      form['friend-total-expense'].value = event.totalExpense || '';
      (event.participants || []).forEach(p => addParticipantRow(p));
    } else {
      form['friend-event-date'].value = Utils.today();
      addParticipantRow();
      addParticipantRow();
    }

    modal.classList.add('active');
  }

  function closeModal() {
    const modal = Utils.el('friends-modal');
    if (modal) modal.classList.remove('active');
    _editId = null;
  }

  function save() {
    const form = Utils.el('friends-form');
    if (!form) return;
    const { valid } = Utils.validateForm(form);
    const { participants, valid: pValid } = _collectParticipants();
    if (!valid || !pValid || !participants.length) {
      Notifications.warning('Validation Error', 'Fill all required fields including participant names');
      return;
    }

    const data = {
      eventName:    form['friend-event-name'].value.trim(),
      eventDate:    form['friend-event-date'].value,
      description:  form['friend-description'].value.trim(),
      totalExpense: parseFloat(form['friend-total-expense'].value)||0,
      participants
    };

    if (_editId) {
      Store.update('friendEvents', _editId, data);
      Notifications.success('Event Updated');
    } else {
      const ev = Store.create('friendEvents', data);
      Store.addTransaction({ type:'friend-expense', description:`Shared: ${data.eventName}`, amount:data.totalExpense, date:data.eventDate, isCredit:false, category:'Shared Expense', relatedId:ev.id });

      // Auto-create receivables for any participant who paid LESS than their share
      let autoCreated = 0;
      participants.forEach(p => {
        const owes = Utils.roundTo((p.shareAmount || 0) - (p.amountPaid || 0));
        if (owes > 0) {
          const rec = Store.create('receivables', {
            personName: p.name,
            amount:     owes,
            type:       'receivable',
            reason:     `${data.eventName} shared expense`,
            dueDate:    '',
            date:       data.eventDate,
            status:     'unpaid',
            relatedEventId: ev.id
          });
          Store.addTransaction({
            type: 'receivable',
            description: `Receivable: ${p.name} — ${data.eventName}`,
            amount: owes,
            date: data.eventDate,
            isCredit: true,
            relatedId: rec.id,
            relatedCollection: 'receivables'
          });
          autoCreated++;
        }
      });

      const msg = autoCreated > 0
        ? `${autoCreated} receivable${autoCreated > 1 ? 's' : ''} auto-created in Liabilities`
        : `${participants.length} participants recorded`;
      Notifications.success('Event Created', `${data.eventName} — ${msg}`);
    }

    closeModal();
    render();
    Dashboard.render();
  }

  function edit(id) {
    const ev = Store.getById('friendEvents', id);
    if (ev) openModal(ev);
  }

  function remove(id) {
    const ev = Store.getById('friendEvents', id);
    if (!ev) return;
    Notifications.confirm('Delete Event', `Delete "${ev.eventName}"?`, () => {
      Store.remove('friendEvents', id);
      Notifications.success('Deleted');
      render();
      Dashboard.render();
    });
  }

  function goToPage(page) { _state.page = page; render(); }
  function setSearch(q)   { _state.search = q; _state.page = 1; render(); }

  function init() { render(); }

  return { init, render, openModal, closeModal, save, edit, remove, addParticipantRow, removeParticipantRow, updateAutoShare, goToPage, setSearch };
})();
