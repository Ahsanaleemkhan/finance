/**
 * FINANCE MANAGER — WORK / TASK BOARD MODULE
 * Client task boards: add tasks with prices, mark as paid when client pays
 */

const Work = (() => {
  let _historyPage = 1;
  const PER_PAGE   = 8;
  let _histSearch  = '';

  // ── Init ─────────────────────────────────────────────────
  function init() {
    window.addEventListener('store:changed', e => {
      if (e.detail?.collection === 'workBoards') render();
    });
  }

  // ── Main render ───────────────────────────────────────────
  function render() {
    _renderSummary();
    _renderActiveBoards();
    _renderHistory();
  }

  // ── Summary ───────────────────────────────────────────────
  function _renderSummary() {
    const boards = Store.getAll('workBoards');
    const open   = boards.filter(b => b.status === 'open');
    const paid   = boards.filter(b => b.status === 'paid');

    const openTotal  = open.reduce((s, b) => s + _boardTotal(b), 0);
    const paidTotal  = paid.reduce((s, b) => s + (b.paidAmount || _boardTotal(b)), 0);

    // This month earnings
    const now   = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
    const thisMonth = paid.filter(b => (b.paidAt || '').startsWith(month))
      .reduce((s, b) => s + (b.paidAmount || _boardTotal(b)), 0);

    Utils.setHTML('work-summary', `
      <div class="stats-grid" style="margin-bottom:0">
        <div class="stat-card warning">
          <div class="stat-label">Open / Pending</div>
          <div class="stat-value text-warning" style="font-size:var(--text-2xl)">${Utils.formatCurrency(openTotal)}</div>
          <div class="stat-label" style="margin-top:4px">${open.length} active board${open.length !== 1 ? 's' : ''}</div>
        </div>
        <div class="stat-card success">
          <div class="stat-label">Paid This Month</div>
          <div class="stat-value text-success" style="font-size:var(--text-2xl)">${Utils.formatCurrency(thisMonth)}</div>
        </div>
        <div class="stat-card primary">
          <div class="stat-label">Total Earned</div>
          <div class="stat-value" style="font-size:var(--text-2xl)">${Utils.formatCurrency(paidTotal)}</div>
          <div class="stat-label" style="margin-top:4px">${paid.length} completed board${paid.length !== 1 ? 's' : ''}</div>
        </div>
        <div class="stat-card accent">
          <div class="stat-label">Active Clients</div>
          <div class="stat-value" style="font-size:var(--text-2xl)">${new Set(open.map(b => b.clientName)).size}</div>
        </div>
      </div>
    `);
  }

  // ── Board total ───────────────────────────────────────────
  function _boardTotal(board) {
    return (board.tasks || []).reduce((s, t) => s + (parseFloat(t.price) || 0), 0);
  }

  function _boardDone(board) {
    return (board.tasks || []).filter(t => t.done).length;
  }

  // ── Active boards (widgets) ───────────────────────────────
  function _renderActiveBoards() {
    const open = Store.getAll('workBoards').filter(b => b.status === 'open');
    const container = document.getElementById('work-boards-grid');
    if (!container) return;

    if (!open.length) {
      container.innerHTML = `
        <div class="empty-state" style="grid-column:1/-1;padding:var(--space-12)">
          <div style="width:60px;height:60px;background:var(--gradient-primary);border-radius:50%;display:flex;align-items:center;justify-content:center;margin:0 auto var(--space-4)">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="9" x2="15" y2="9"/><line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="15" x2="12" y2="15"/></svg>
          </div>
          <h3>No active work boards</h3>
          <p>Create a board for a client, add tasks with prices, and mark as paid when they pay you.</p>
          <button class="btn btn-primary" style="margin-top:var(--space-4)" onclick="Work.openNewBoard()">+ New Board</button>
        </div>`;
      return;
    }

    container.innerHTML = open.map(b => _renderBoardCard(b)).join('');
  }

  function _renderBoardCard(board) {
    const total   = _boardTotal(board);
    const done    = _boardDone(board);
    const tasks   = board.tasks || [];
    const color   = Utils.getAvatarColor(board.clientName || 'C');
    const initials = Utils.initials(board.clientName || 'C');

    const taskRows = tasks.map((t, i) => `
      <div class="work-task-row" id="task-row-${board.id}-${i}">
        <label class="work-task-check">
          <input type="checkbox" ${t.done ? 'checked' : ''} onchange="Work.toggleTask('${board.id}', ${i}, this.checked)">
          <span class="work-task-checkmark"></span>
        </label>
        <span class="work-task-desc ${t.done ? 'done' : ''}">${Utils.truncate(t.description || 'Task', 38)}</span>
        <span class="work-task-price">${Utils.formatCurrency(t.price)}</span>
        <button class="work-task-del" onclick="Work.removeTask('${board.id}', ${i})" title="Remove">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
    `).join('');

    return `
      <div class="work-board-card" id="board-${board.id}">
        <div class="work-board-header">
          <div style="display:flex;align-items:center;gap:var(--space-3)">
            <div class="avatar avatar-sm" style="background:${color}">${initials}</div>
            <div>
              <div style="font-weight:700;font-size:var(--text-base)">${Utils.truncate(board.clientName, 20)}</div>
              <div style="font-size:var(--text-xs);color:var(--text-muted)">Started ${Utils.formatDate(board.createdAt?.split('T')[0] || Utils.today())}</div>
            </div>
          </div>
          <div style="text-align:right">
            <div style="font-size:var(--text-xl);font-weight:800;color:var(--warning-400)">${Utils.formatCurrency(total)}</div>
            <div style="font-size:var(--text-xs);color:var(--text-muted)">${done}/${tasks.length} done</div>
          </div>
        </div>

        <div class="work-task-list">${taskRows || '<p style="color:var(--text-muted);font-size:var(--text-xs);padding:var(--space-2) 0">No tasks yet — add one below</p>'}</div>

        <div class="work-add-task-row">
          <input type="text" class="work-task-input" id="task-desc-${board.id}" placeholder="Task description…" onkeydown="if(event.key==='Enter')Work.addTask('${board.id}')">
          <input type="number" class="work-task-price-input" id="task-price-${board.id}" placeholder="Price" min="0" onkeydown="if(event.key==='Enter')Work.addTask('${board.id}')">
          <button class="btn btn-primary btn-sm" onclick="Work.addTask('${board.id}')">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            Add
          </button>
        </div>

        ${board.notes ? `<div style="font-size:var(--text-xs);color:var(--text-muted);margin-top:var(--space-2);padding:var(--space-2) var(--space-3);background:var(--bg-elevated);border-radius:var(--radius-md)">${board.notes}</div>` : ''}

        <div class="work-board-footer">
          <button class="btn btn-ghost btn-sm" onclick="Work.editBoardNotes('${board.id}')">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            Notes
          </button>
          <button class="btn btn-danger btn-sm" onclick="Work.deleteBoard('${board.id}')">Delete</button>
          <button class="btn btn-success" onclick="Work.markPaid('${board.id}')" ${!tasks.length ? 'disabled' : ''}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
            Mark as Paid — ${Utils.formatCurrency(total)}
          </button>
        </div>
      </div>
    `;
  }

  // ── Add task to board ─────────────────────────────────────
  function addTask(boardId) {
    const desc  = document.getElementById(`task-desc-${boardId}`)?.value.trim();
    const price = parseFloat(document.getElementById(`task-price-${boardId}`)?.value) || 0;

    if (!desc)  { Notifications.warning('Task needed', 'Please enter a task description'); return; }
    if (price <= 0) { Notifications.warning('Price needed', 'Please enter a price > 0'); return; }

    const board = Store.getById('workBoards', boardId);
    if (!board) return;

    const tasks = [...(board.tasks || []), { id: Utils.generateRef('T'), description: desc, price, done: false }];
    Store.update('workBoards', boardId, { tasks });

    // Clear inputs
    const di = document.getElementById(`task-desc-${boardId}`);
    const pi = document.getElementById(`task-price-${boardId}`);
    if (di) { di.value = ''; di.focus(); }
    if (pi) pi.value = '';

    render();
  }

  function removeTask(boardId, index) {
    const board = Store.getById('workBoards', boardId);
    if (!board) return;
    const tasks = (board.tasks || []).filter((_, i) => i !== index);
    Store.update('workBoards', boardId, { tasks });
    render();
  }

  function toggleTask(boardId, index, done) {
    const board = Store.getById('workBoards', boardId);
    if (!board) return;
    const tasks = (board.tasks || []).map((t, i) => i === index ? { ...t, done } : t);
    Store.update('workBoards', boardId, { tasks });
    // Don't full re-render, just update visuals
    const desc = document.querySelector(`#board-${boardId} .work-task-list .work-task-row:nth-child(${index + 1}) .work-task-desc`);
    if (desc) desc.classList.toggle('done', done);
    // Update total
    const updBoard = { ...board, tasks };
    const totalEl = document.querySelector(`#board-${boardId} .work-board-header div[style*="text-right"] div:first-child`);
    if (totalEl) totalEl.textContent = Utils.formatCurrency(_boardTotal(updBoard));
  }

  // ── Mark board as paid ────────────────────────────────────
  function markPaid(boardId) {
    const board = Store.getById('workBoards', boardId);
    if (!board) return;
    const total = _boardTotal(board);
    if (total <= 0) { Notifications.warning('No tasks', 'Add tasks with prices first'); return; }

    Notifications.confirm(
      `Mark as Paid — ${Utils.formatCurrency(total)}?`,
      `This will log ${Utils.formatCurrency(total)} as income from "${board.clientName}" and close this board.`,
      () => {
        const today = Utils.today();
        Store.update('workBoards', boardId, { status: 'paid', paidAt: today, paidAmount: total });

        Store.addTransaction({
          type: 'payment',
          category: 'work',
          description: `Work: ${board.clientName} (${(board.tasks || []).length} tasks)`,
          amount: total,
          date: today,
          reference: Utils.generateRef('WRK'),
          isCredit: true,
          relatedId: boardId,
          relatedCollection: 'workBoards'
        });

        Notifications.success('Payment Received!', `${Utils.formatCurrency(total)} from "${board.clientName}" logged as income`);
        render();
      }
    );
  }

  // ── Edit notes ────────────────────────────────────────────
  function editBoardNotes(boardId) {
    const board = Store.getById('workBoards', boardId);
    if (!board) return;
    const notes = prompt('Board notes (optional):', board.notes || '');
    if (notes !== null) {
      Store.update('workBoards', boardId, { notes: notes.trim() });
      render();
    }
  }

  // ── Delete board ──────────────────────────────────────────
  function deleteBoard(boardId) {
    const board = Store.getById('workBoards', boardId);
    if (!board) return;
    Notifications.confirm(`Delete board for "${board.clientName}"?`, 'All tasks will be lost.', () => {
      Store.remove('workBoards', boardId);
      Notifications.success('Deleted', 'Board removed');
      render();
    });
  }

  // ── New board modal ───────────────────────────────────────
  function openNewBoard() {
    const overlay = document.getElementById('work-modal');
    if (!overlay) return;
    document.getElementById('wm-client').value = '';
    document.getElementById('wm-notes').value  = '';
    overlay.classList.add('active');
    setTimeout(() => document.getElementById('wm-client')?.focus(), 100);
  }

  function closeModal() {
    document.getElementById('work-modal')?.classList.remove('active');
  }

  function saveNewBoard() {
    const client = document.getElementById('wm-client')?.value.trim();
    if (!client) { Notifications.error('Validation', 'Client name is required'); return; }

    Store.create('workBoards', {
      clientName: client,
      notes:      document.getElementById('wm-notes')?.value.trim() || '',
      tasks:      [],
      status:     'open',
      paidAt:     null,
      paidAmount: null
    });

    Notifications.success('Board Created', `New board for "${client}" is ready`);
    closeModal();
    render();
  }

  // ── History ───────────────────────────────────────────────
  function _renderHistory() {
    let paid = Store.getAll('workBoards').filter(b => b.status === 'paid');

    if (_histSearch) {
      const q = _histSearch.toLowerCase();
      paid = paid.filter(b => b.clientName?.toLowerCase().includes(q));
    }

    paid.sort((a, b) => (b.paidAt || '').localeCompare(a.paidAt || ''));

    const pg   = Utils.paginate(paid, _historyPage, PER_PAGE);
    const info = Utils.renderPagination('work-hist-pagination', pg, 'Work.histPage');
    Utils.setText('work-hist-info', info || '');

    const tbody = document.getElementById('work-hist-tbody');
    if (!tbody) return;

    if (!pg.data.length) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:var(--space-8);color:var(--text-muted)">No paid boards yet</td></tr>`;
      return;
    }

    tbody.innerHTML = pg.data.map(b => `
      <tr>
        <td>
          <div style="font-weight:600">${Utils.truncate(b.clientName, 24)}</div>
          <div style="font-size:var(--text-xs);color:var(--text-muted)">${(b.tasks || []).length} tasks</div>
        </td>
        <td><span style="font-weight:700;color:var(--success-400)">${Utils.formatCurrency(b.paidAmount || _boardTotal(b))}</span></td>
        <td>${Utils.formatDate(b.paidAt || '')}</td>
        <td style="font-size:var(--text-xs);color:var(--text-muted)">${Utils.truncate(b.notes || '—', 30)}</td>
        <td>
          <button class="table-action-btn view" onclick="Work.viewBoard('${b.id}')" title="View Tasks">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
          </button>
          <button class="table-action-btn delete" onclick="Work.deleteBoard('${b.id}')" title="Delete">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
          </button>
        </td>
      </tr>
    `).join('');
  }

  function viewBoard(boardId) {
    const board = Store.getById('workBoards', boardId);
    if (!board) return;
    const tasks = (board.tasks || []).map(t => `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border-subtle)">
        <span style="font-size:var(--text-sm);${t.done ? 'text-decoration:line-through;opacity:0.6' : ''}">${t.description}</span>
        <span style="font-weight:600;color:var(--success-400)">${Utils.formatCurrency(t.price)}</span>
      </div>
    `).join('') || '<p style="color:var(--text-muted)">No tasks</p>';

    const total = _boardTotal(board);
    Notifications.alert(
      `Board: ${board.clientName}`,
      `<div style="max-height:300px;overflow-y:auto">${tasks}</div>
       <div style="display:flex;justify-content:space-between;padding-top:12px;font-weight:700">
         <span>Total Paid</span><span style="color:var(--success-400)">${Utils.formatCurrency(board.paidAmount || total)}</span>
       </div>`
    );
  }

  function setHistSearch(q) { _histSearch = q; _historyPage = 1; _renderHistory(); }
  function histPage(p)      { _historyPage = p; _renderHistory(); }

  return { init, render, openNewBoard, closeModal, saveNewBoard, addTask, removeTask, toggleTask, markPaid, editBoardNotes, deleteBoard, viewBoard, setHistSearch, histPage };
})();
