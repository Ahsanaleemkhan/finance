/**
 * FINANCE MANAGER — PROJECTS MODULE
 * Full CRUD: list, add, edit, delete, view, search, sort, paginate
 */

const Projects = (() => {
  let _state = { search:'', status:'', sort:'createdAt', dir:'desc', page:1, perPage:10, selected:[] };
  let _editId = null;

  // ── Computed fields ───────────────────────────────────────
  function _compute(p) {
    const totalValue = parseFloat(p.totalValue)||0;
    const amountReceived = parseFloat(p.amountReceived)||0;
    const remaining = totalValue - amountReceived;
    const progress  = Utils.percentage(amountReceived, totalValue);
    const daysLeft  = Utils.daysUntil(p.deadline);
    const overdue   = p.status !== 'completed' && p.status !== 'cancelled' && daysLeft !== null && daysLeft < 0;
    return { ...p, totalValue, amountReceived, remaining, progress, daysLeft, overdue };
  }

  // ── Filter & sort data ────────────────────────────────────
  function _getData() {
    let data = Store.getAll('projects').map(_compute);
    if (_state.search) {
      const q = _state.search.toLowerCase();
      data = data.filter(p => p.name?.toLowerCase().includes(q) || p.clientName?.toLowerCase().includes(q) || p.notes?.toLowerCase().includes(q));
    }
    if (_state.status) data = data.filter(p => p.status === _state.status);
    data = Utils.sortBy(data, _state.sort, _state.dir);
    return data;
  }

  // ── Render table ──────────────────────────────────────────
  function render() {
    const data = _getData();
    const paged = Utils.paginate(data, _state.page, _state.perPage);

    // Update counters
    const el = Utils.el('projects-count');
    if (el) el.textContent = `${data.length} project${data.length!==1?'s':''}`;

    // Table body
    const tbody = Utils.el('projects-tbody');
    if (!tbody) return;

    if (!paged.data.length) {
      tbody.innerHTML = `<tr><td colspan="9"><div class="empty-state"><div class="empty-state-icon">📁</div><h3>No projects found</h3><p>Add your first project or adjust filters</p></div></td></tr>`;
    } else {
      tbody.innerHTML = paged.data.map(p => {
        const daysLabel = Utils.getDaysLabel(p.daysLeft);
        const daysCls   = p.overdue ? 'danger' : (p.daysLeft !== null && p.daysLeft <= 3) ? 'warning' : 'muted';
        const checked   = _state.selected.includes(p.id) ? 'checked' : '';
        return `
        <tr class="${_state.selected.includes(p.id)?'selected':''}">
          <td><input type="checkbox" ${checked} onchange="Projects.toggleSelect('${p.id}',this.checked)"></td>
          <td>
            <div class="font-semibold">${Utils.truncate(p.name,28)}</div>
            ${p.overdue ? '<span class="badge badge-danger" style="font-size:9px">OVERDUE</span>' : ''}
          </td>
          <td><div class="text-secondary">${Utils.truncate(p.clientName||'—',20)}</div></td>
          <td class="font-mono">${Utils.formatCurrency(p.totalValue)}</td>
          <td class="font-mono text-success">${Utils.formatCurrency(p.amountReceived)}</td>
          <td>
            <div style="min-width:100px">
              <div class="flex justify-between text-xs mb-1">
                <span class="font-mono">${Utils.formatCurrency(p.remaining)}</span>
                <span class="text-muted">${p.progress.toFixed(0)}%</span>
              </div>
              <div class="progress-bar"><div class="progress-bar-fill ${p.progress>=100?'success':p.progress>=50?'primary':'warning'}" style="width:${p.progress}%"></div></div>
            </div>
          </td>
          <td>${Utils.formatDate(p.deadline)}<br><span class="text-${daysCls} text-xs">${daysLabel}</span></td>
          <td>${Utils.getStatusBadge(p.status)}</td>
          <td>
            <div class="table-actions">
              <button class="table-action-btn view" onclick="Projects.view('${p.id}')" title="View"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg></button>
              <button class="table-action-btn edit" onclick="Projects.edit('${p.id}')" title="Edit"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>
              <button class="table-action-btn delete" onclick="Projects.remove('${p.id}')" title="Delete"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>
            </div>
          </td>
        </tr>`;
      }).join('');
    }

    // Pagination
    const info = Utils.renderPagination('projects-pagination', paged, 'Projects.goToPage');
    const infoEl = Utils.el('projects-info');
    if (infoEl) infoEl.textContent = info || `${data.length} records`;

    // Bulk bar
    const bulk = Utils.el('projects-bulk-bar');
    if (bulk) {
      bulk.classList.toggle('visible', _state.selected.length > 0);
      const cnt = Utils.el('projects-bulk-count');
      if (cnt) cnt.textContent = `${_state.selected.length} selected`;
    }
  }

  // ── Modal open/close ──────────────────────────────────────
  function openModal(project = null) {
    _editId = project?.id || null;
    const modal = Utils.el('project-modal');
    const title = Utils.el('project-modal-title');
    const form  = Utils.el('project-form');
    if (!modal || !form) return;

    title.innerHTML = _editId ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg> Edit Project' : '➕ New Project';
    form.reset();
    Utils.clearFormValidation(form);

    if (project) {
      form.pname.value         = project.name || '';
      form.clientName.value    = project.clientName || '';
      form.totalValue.value    = project.totalValue || '';
      form.amountReceived.value= project.amountReceived || '';
      form.startDate.value     = project.startDate || '';
      form.deadline.value      = project.deadline || '';
      form.status.value        = project.status || 'pending';
      form.notes.value         = project.notes || '';
    } else {
      form.startDate.value = Utils.today();
      form.status.value = 'pending';
    }

    _updateRemaining();
    modal.classList.add('active');
    form.pname.focus();
  }

  function closeModal() {
    const modal = Utils.el('project-modal');
    if (modal) modal.classList.remove('active');
    _editId = null;
  }

  function _updateRemaining() {
    const total    = parseFloat(Utils.el('proj-totalValue')?.value)||0;
    const received = parseFloat(Utils.el('proj-received')?.value)||0;
    const rem = Utils.el('proj-remaining-display');
    const prog= Utils.el('proj-progress-display');
    if (rem) rem.textContent = Utils.formatCurrency(total - received);
    if (prog) {
      const pct = Utils.percentage(received, total);
      prog.textContent = pct.toFixed(1) + '%';
    }
  }

  // ── Save (create/update) ──────────────────────────────────
  function save() {
    const form = Utils.el('project-form');
    if (!form) return;
    const { valid } = Utils.validateForm(form);
    if (!valid) { Notifications.warning('Validation Error', 'Please fill required fields'); return; }

    const data = {
      name:           form.pname.value.trim(),
      clientName:     form.clientName.value.trim(),
      totalValue:     parseFloat(form.totalValue.value)||0,
      amountReceived: parseFloat(form.amountReceived.value)||0,
      startDate:      form.startDate.value,
      deadline:       form.deadline.value,
      status:         form.status.value,
      notes:          form.notes.value.trim()
    };

    if (_editId) {
      Store.update('projects', _editId, data);
      Notifications.success('Project Updated', `"${data.name}" has been updated`);
    } else {
      const p = Store.create('projects', data);
      Store.addTransaction({ type:'project', description:`New project: ${data.name}`, amount: data.totalValue, date: data.startDate||Utils.today(), isCredit: false, relatedId: p.id, relatedCollection:'projects' });
      Notifications.success('Project Created', `"${data.name}" has been added`);
    }

    closeModal();
    render();
    Dashboard.render();
  }

  // ── View detail ───────────────────────────────────────────
  function view(id) {
    const p = _compute(Store.getById('projects', id));
    if (!p) return;
    const modal = Utils.el('project-detail-modal');
    const body  = Utils.el('project-detail-body');
    if (!modal || !body) return;

    const payments = Store.getAll('payments').filter(pay => pay.projectId === id);

    body.innerHTML = `
      <div style="display:flex;align-items:center;gap:var(--space-4);margin-bottom:var(--space-5)">
        ${Utils.renderAvatar(p.name, 'avatar-lg')}
        <div>
          <h3 style="margin:0">${p.name}</h3>
          <div class="text-secondary">${p.clientName}</div>
          <div style="margin-top:var(--space-2)">${Utils.getStatusBadge(p.status)} ${p.overdue?'<span class="badge badge-danger">OVERDUE</span>':''}</div>
        </div>
      </div>
      <div class="detail-grid" style="margin-bottom:var(--space-4)">
        <div class="detail-item"><label>Total Value</label><div class="detail-value font-mono">${Utils.formatCurrency(p.totalValue)}</div></div>
        <div class="detail-item"><label>Amount Received</label><div class="detail-value font-mono text-success">${Utils.formatCurrency(p.amountReceived)}</div></div>
        <div class="detail-item"><label>Remaining</label><div class="detail-value font-mono text-warning">${Utils.formatCurrency(p.remaining)}</div></div>
        <div class="detail-item"><label>Progress</label><div class="detail-value">${p.progress.toFixed(1)}%</div></div>
        <div class="detail-item"><label>Start Date</label><div class="detail-value">${Utils.formatDate(p.startDate)}</div></div>
        <div class="detail-item"><label>Deadline</label><div class="detail-value">${Utils.formatDate(p.deadline)}<span class="text-${p.overdue?'danger':'muted'} text-xs" style="margin-left:6px">${Utils.getDaysLabel(p.daysLeft)}</span></div></div>
      </div>
      <div style="margin-bottom:var(--space-4)">
        <div class="progress-bar" style="height:12px"><div class="progress-bar-fill ${p.progress>=100?'success':p.progress>=50?'primary':'warning'}" style="width:${p.progress}%"></div></div>
      </div>
      ${p.notes ? `<div style="margin-bottom:var(--space-4)"><label style="font-size:var(--text-xs);font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--text-muted)">Notes</label><p style="margin-top:4px;font-size:var(--text-sm);color:var(--text-secondary)">${p.notes}</p></div>` : ''}
      ${payments.length ? `
        <div>
          <label style="font-size:var(--text-xs);font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--text-muted);display:block;margin-bottom:var(--space-3)">Payment History (${payments.length})</label>
          ${payments.map(pay => `
            <div class="list-item">
              <div class="list-item-icon" style="background:rgba(34,197,94,0.12)">💰</div>
              <div class="list-item-content">
                <div class="list-item-title">${Utils.formatCurrency(pay.amount)} · ${pay.method}</div>
                <div class="list-item-subtitle">${Utils.formatDate(pay.date)} ${pay.reference?'· Ref: '+pay.reference:''}</div>
              </div>
            </div>
          `).join('')}
        </div>
      ` : ''}
    `;
    modal.classList.add('active');
  }

  function closeDetailModal() {
    const modal = Utils.el('project-detail-modal');
    if (modal) modal.classList.remove('active');
  }

  // ── Edit ──────────────────────────────────────────────────
  function edit(id) {
    const p = Store.getById('projects', id);
    if (p) openModal(p);
  }

  // ── Delete ────────────────────────────────────────────────
  function remove(id) {
    const p = Store.getById('projects', id);
    if (!p) return;
    Notifications.confirm('Delete Project', `Delete "${p.name}"? This action cannot be undone.`, () => {
      Store.remove('projects', id);
      Notifications.success('Deleted', `"${p.name}" removed`);
      render();
      Dashboard.render();
    });
  }

  // ── Bulk actions ──────────────────────────────────────────
  function toggleSelect(id, checked) {
    if (checked) { if (!_state.selected.includes(id)) _state.selected.push(id); }
    else _state.selected = _state.selected.filter(s => s !== id);
    render();
  }

  function selectAll(checked) {
    _state.selected = checked ? _getData().map(p => p.id) : [];
    render();
  }

  function bulkDelete() {
    if (!_state.selected.length) return;
    Notifications.confirm('Bulk Delete', `Delete ${_state.selected.length} projects?`, () => {
      Store.bulkRemove('projects', _state.selected);
      _state.selected = [];
      Notifications.success('Deleted', 'Selected projects removed');
      render();
      Dashboard.render();
    });
  }

  function bulkExport() {
    const selected = Store.getAll('projects').filter(p => _state.selected.includes(p.id));
    const headers = ['Name','Client','Total Value','Received','Remaining','Deadline','Status'];
    const rows = selected.map(p => [p.name, p.clientName, p.totalValue, p.amountReceived, p.totalValue-p.amountReceived, p.deadline, p.status]);
    Exporter.exportCSV('Projects_Selected', headers, rows);
  }

  // ── Pagination ────────────────────────────────────────────
  function goToPage(page) { _state.page = page; render(); }

  // ── Search/filter ─────────────────────────────────────────
  function setSearch(q) { _state.search = q; _state.page = 1; render(); }
  function setStatus(s) { _state.status = s; _state.page = 1; render(); }
  function setSort(field) {
    if (_state.sort === field) _state.dir = _state.dir==='asc'?'desc':'asc';
    else { _state.sort = field; _state.dir = 'asc'; }
    render();
  }

  // ── Init ──────────────────────────────────────────────────
  function init() {
    render();
    // Set up live calc in form
    const tv = Utils.el('proj-totalValue');
    const ar = Utils.el('proj-received');
    if (tv) tv.addEventListener('input', _updateRemaining);
    if (ar) ar.addEventListener('input', _updateRemaining);
  }

  return { init, render, openModal, closeModal, save, view, closeDetailModal, edit, remove, toggleSelect, selectAll, bulkDelete, bulkExport, goToPage, setSearch, setStatus, setSort };
})();
