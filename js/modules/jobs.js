/**
 * FINANCE MANAGER — JOBS / SALARY MODULE
 * Track monthly salary sources, upcoming pay dates, mark as received
 */

const Jobs = (() => {
  let _state = { search: '', filterStatus: 'all', page: 1, perPage: 10 };
  let _editId = null;

  // ── Init ─────────────────────────────────────────────────
  function init() {
    window.addEventListener('store:changed', e => {
      if (e.detail?.collection === 'jobs') render();
    });
  }

  // ── Main render ───────────────────────────────────────────
  function render() {
    _renderSummary();
    _renderUpcoming();
    _renderTable();
  }

  // ── Helpers ───────────────────────────────────────────────
  function _ordinal(n) {
    n = parseInt(n);
    const s = ['th','st','nd','rd'], v = n % 100;
    return s[(v - 20) % 10] || s[v] || s[0];
  }

  function _nextPayDate(job) {
    const today = new Date(); today.setHours(0,0,0,0);
    const day = Math.min(parseInt(job.payDay) || 1, 28);
    let d = new Date(today.getFullYear(), today.getMonth(), day);
    if (d <= today) d = new Date(today.getFullYear(), today.getMonth() + 1, day);
    return d.toISOString().split('T')[0];
  }

  function _daysToNext(job) { return Utils.daysUntil(_nextPayDate(job)); }

  // ── Summary cards ─────────────────────────────────────────
  function _renderSummary() {
    const all  = Store.getAll('jobs');
    const active = all.filter(j => j.isActive !== false);
    const monthlyGross = active.reduce((s, j) => s + (parseFloat(j.monthlySalary) || 0), 0);
    // Net = use netSalary if deductions exist, else gross
    const monthly = active.reduce((s, j) => {
      const gross = parseFloat(j.monthlySalary) || 0;
      const net   = parseFloat(j.netSalary);
      return s + (isNaN(net) ? gross : net);
    }, 0);

    // Find next pay job
    let nextJob = null, minDays = Infinity;
    active.forEach(j => {
      const d = _daysToNext(j);
      if (d < minDays) { minDays = d; nextJob = j; }
    });

    Utils.setHTML('jobs-summary', `
      <div class="stats-grid" style="margin-bottom:0">
        <div class="stat-card success">
          <div class="stat-label">Net Monthly Salary</div>
          <div class="stat-value text-success" style="font-size:var(--text-2xl)">${Utils.formatCurrency(monthly)}</div>
          <div class="stat-label" style="margin-top:4px">from ${active.length} active job${active.length !== 1 ? 's' : ''} · gross ${Utils.formatCurrency(monthlyGross)}</div>
        </div>
        <div class="stat-card primary">
          <div class="stat-label">Annual Net Income</div>
          <div class="stat-value" style="font-size:var(--text-2xl)">${Utils.formatCurrency(monthly * 12)}</div>
        </div>
        <div class="stat-card ${minDays === 0 ? 'success' : minDays <= 3 ? 'warning' : 'accent'}">
          <div class="stat-label">Next Pay Day</div>
          <div class="stat-value" style="font-size:var(--text-lg);font-weight:700">${nextJob ? Utils.truncate(nextJob.title, 18) : '—'}</div>
          <div class="stat-label" style="margin-top:4px">${nextJob ? (minDays === 0 ? 'Today!' : `In ${minDays} day${minDays !== 1 ? 's' : ''}`) : 'No active jobs'}</div>
        </div>
        <div class="stat-card info">
          <div class="stat-label">Total Jobs</div>
          <div class="stat-value" style="font-size:var(--text-2xl)">${all.length}</div>
          <div class="stat-label" style="margin-top:4px">${all.length - active.length} inactive</div>
        </div>
      </div>
    `);
  }

  // ── Upcoming salary panel ─────────────────────────────────
  function _renderUpcoming() {
    const jobs = Store.getAll('jobs').filter(j => j.isActive !== false)
      .map(j => ({ ...j, days: _daysToNext(j), nextDate: _nextPayDate(j) }))
      .sort((a, b) => a.days - b.days);

    const html = jobs.length ? jobs.map(j => `
      <div style="display:flex;align-items:center;gap:var(--space-3);padding:var(--space-3) 0;border-bottom:1px solid var(--border-subtle)">
        <div style="width:38px;height:38px;background:var(--gradient-success);border-radius:var(--radius-lg);display:flex;align-items:center;justify-content:center;flex-shrink:0">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>
        </div>
        <div style="flex:1;min-width:0">
          <div style="font-weight:600;font-size:var(--text-sm)">${Utils.truncate(j.title, 22)}</div>
          <div style="font-size:var(--text-xs);color:var(--text-muted)">${j.company || 'No company'} &middot; ${Utils.formatDate(j.nextDate)}</div>
        </div>
        <div style="text-align:right">
          <div style="font-weight:700;color:var(--success-400);font-size:var(--text-sm)">${Utils.formatCurrency(j.monthlySalary)}</div>
          <div style="font-size:10px;color:${j.days === 0 ? 'var(--success-400)' : j.days <= 3 ? 'var(--warning-400)' : 'var(--text-muted)'};margin-bottom:4px">${j.days === 0 ? 'Today!' : j.days + 'd left'}</div>
          <button class="btn btn-success" style="padding:3px 10px;font-size:11px;border-radius:var(--radius-md)" onclick="Jobs.markReceived('${j.id}')">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
            Received
          </button>
        </div>
      </div>
    `).join('') : `<p style="color:var(--text-muted);font-size:var(--text-sm);text-align:center;padding:var(--space-4)">No active jobs</p>`;

    Utils.setHTML('jobs-upcoming', html);
  }

  // ── Table ─────────────────────────────────────────────────
  function _renderTable() {
    let jobs = Store.getAll('jobs');

    if (_state.search) {
      const q = _state.search.toLowerCase();
      jobs = jobs.filter(j => j.title?.toLowerCase().includes(q) || j.company?.toLowerCase().includes(q));
    }
    if (_state.filterStatus === 'active')   jobs = jobs.filter(j => j.isActive !== false);
    if (_state.filterStatus === 'inactive') jobs = jobs.filter(j => j.isActive === false);

    jobs = jobs.map(j => ({ ...j, _days: _daysToNext(j), _next: _nextPayDate(j) }))
               .sort((a, b) => a._days - b._days);

    const pg = Utils.paginate(jobs, _state.page, _state.perPage);
    const info = Utils.renderPagination('jobs-pagination', pg, 'Jobs.goToPage');
    Utils.setText('jobs-info', info || '');
    Utils.setText('jobs-count-label', `${jobs.length} record${jobs.length !== 1 ? 's' : ''}`);

    const tbody = document.getElementById('jobs-tbody');
    if (!tbody) return;

    if (!pg.data.length) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:var(--space-10);color:var(--text-muted)">
        No jobs yet. <a href="#" onclick="Jobs.openModal()" style="color:var(--primary-400)">Add your first salary job →</a>
      </td></tr>`;
      return;
    }

    tbody.innerHTML = pg.data.map(j => {
      const dBadge = j._days === 0
        ? `<span class="badge badge-success">Today!</span>`
        : j._days <= 3
          ? `<span class="badge badge-warning">${j._days}d</span>`
          : `<span style="color:var(--text-muted);font-size:var(--text-xs)">${j._days}d</span>`;
      const gross = parseFloat(j.monthlySalary) || 0;
      const net   = parseFloat(j.netSalary) || gross;
      const hasDeductions = (parseFloat(j.taxDeduction)||0) + (parseFloat(j.otherDeductions)||0) > 0;
      return `
        <tr>
          <td>
            <div style="font-weight:600">${Utils.truncate(j.title, 28)}</div>
            <div style="font-size:var(--text-xs);color:var(--text-muted)">${j.company || '—'}</div>
          </td>
          <td>
            <span style="font-weight:700;color:var(--success-400)">${Utils.formatCurrency(net)}</span>
            ${hasDeductions ? `<div style="font-size:10px;color:var(--text-muted)">gross: ${Utils.formatCurrency(gross)}</div>` : ''}
          </td>
          <td style="color:var(--text-muted)">${Utils.formatCurrency(net * 12)}/yr</td>
          <td>Every ${j.payDay}${_ordinal(j.payDay)}</td>
          <td>${Utils.formatDate(j._next)} ${dBadge}</td>
          <td><span class="badge ${j.isActive !== false ? 'badge-success' : 'badge-gray'}">${j.isActive !== false ? 'Active' : 'Inactive'}</span></td>
          <td>
            <div class="table-actions">
              <button class="table-action-btn" onclick="Jobs.markReceived('${j.id}')" title="Mark Received" style="color:var(--success-400)">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
              </button>
              <button class="table-action-btn edit" onclick="Jobs.openModal('${j.id}')" title="Edit">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
              <button class="table-action-btn delete" onclick="Jobs.deleteJob('${j.id}')" title="Delete">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>
              </button>
            </div>
          </td>
        </tr>`;
    }).join('');
  }

  // ── Mark salary received ───────────────────────────────────
  function markReceived(id) {
    const job = Store.getById('jobs', id);
    if (!job) return;
    // Use net take-home salary (after deductions), falling back to gross if not set
    const gross  = parseFloat(job.monthlySalary) || 0;
    const tax    = parseFloat(job.taxDeduction) || 0;
    const other  = parseFloat(job.otherDeductions) || 0;
    const amount = (tax || other) ? Math.max(0, gross - tax - other) : gross;
    const today   = Utils.today();
    const thisMonth = today.slice(0, 7); // YYYY-MM

    // Guard: prevent duplicate salary entry for the same job in the same calendar month
    const alreadyReceived = Store.getAll('transactions').some(t =>
      t.relatedId === id &&
      t.relatedCollection === 'jobs' &&
      t.category === 'salary' &&
      (t.date || '').startsWith(thisMonth)
    );

    if (alreadyReceived) {
      Notifications.warning('Already Received', `Salary for "${job.title}" was already logged this month (${thisMonth}). Check Transactions if you need to correct it.`);
      return;
    }

    Store.addTransaction({
      type: 'payment',
      category: 'salary',
      description: `Salary: ${job.title}${job.company ? ' @ ' + job.company : ''}`,
      amount, date: today,
      reference: Utils.generateRef('SAL'),
      isCredit: true,
      relatedId: job.id,
      relatedCollection: 'jobs'
    });

    // Track last received date on the job record itself for UI display
    Store.update('jobs', id, { lastReceivedAt: today });

    Notifications.success('Salary Received', `${Utils.formatCurrency(amount)} from "${job.title}" logged as income`);
    render();
  }

  // ── Net take-home preview ─────────────────────────────────
  function updateNetPreview() {
    const gross = parseFloat(document.getElementById('jm-salary')?.value) || 0;
    const tax   = parseFloat(document.getElementById('jm-tax')?.value) || 0;
    const other = parseFloat(document.getElementById('jm-deductions')?.value) || 0;
    const net   = gross - tax - other;

    const preview = document.getElementById('jm-net-preview');
    const netEl   = document.getElementById('jm-net-amount');
    if (!preview || !netEl) return;

    if (gross > 0) {
      preview.style.display = 'block';
      netEl.textContent = Utils.formatCurrency(Math.max(0, net));
      netEl.style.color = net < 0 ? 'var(--danger-400)' : 'var(--success-400)';
    } else {
      preview.style.display = 'none';
    }
  }

  // ── Modal ─────────────────────────────────────────────────
  function openModal(id = null) {
    _editId = id;
    const job = id ? Store.getById('jobs', id) : null;
    const overlay = document.getElementById('jobs-modal');
    if (!overlay) return;

    document.getElementById('jobs-modal-title').textContent = id ? 'Edit Job' : 'Add Salary Job';
    document.getElementById('jm-title').value      = job?.title || '';
    document.getElementById('jm-company').value    = job?.company || '';
    document.getElementById('jm-salary').value     = job?.monthlySalary || '';
    document.getElementById('jm-tax').value        = job?.taxDeduction || '';
    document.getElementById('jm-deductions').value = job?.otherDeductions || '';
    document.getElementById('jm-payday').value     = job?.payDay || '1';
    document.getElementById('jm-start').value      = job?.startDate || Utils.today();
    document.getElementById('jm-notes').value      = job?.notes || '';
    document.getElementById('jm-active').checked   = job ? (job.isActive !== false) : true;

    // Show net preview if editing existing job
    setTimeout(() => updateNetPreview(), 50);

    overlay.classList.add('active');
    setTimeout(() => document.getElementById('jm-title')?.focus(), 100);
  }

  function closeModal() {
    document.getElementById('jobs-modal')?.classList.remove('active');
    _editId = null;
  }

  function save() {
    const title  = document.getElementById('jm-title')?.value.trim();
    const salary = parseFloat(document.getElementById('jm-salary')?.value);
    const payDay = parseInt(document.getElementById('jm-payday')?.value) || 1;

    if (!title)              { Notifications.error('Validation', 'Job title is required'); return; }
    if (!salary || salary <= 0) { Notifications.error('Validation', 'Monthly salary must be greater than 0'); return; }
    if (payDay < 1 || payDay > 31) { Notifications.error('Validation', 'Pay day must be between 1 and 31'); return; }

    const taxDeduction   = parseFloat(document.getElementById('jm-tax')?.value) || 0;
    const otherDeductions= parseFloat(document.getElementById('jm-deductions')?.value) || 0;
    const netSalary      = Math.max(0, salary - taxDeduction - otherDeductions);

    const data = {
      title,
      company:        document.getElementById('jm-company')?.value.trim(),
      monthlySalary:  salary,
      taxDeduction,
      otherDeductions,
      netSalary,
      payDay,
      startDate:      document.getElementById('jm-start')?.value,
      notes:          document.getElementById('jm-notes')?.value.trim(),
      isActive:       document.getElementById('jm-active')?.checked !== false,
    };

    if (_editId) {
      Store.update('jobs', _editId, data);
      Notifications.success('Updated', `"${title}" has been updated`);
    } else {
      Store.create('jobs', data);
      Notifications.success('Job Added', `"${title}" has been added to your salary jobs`);
    }
    closeModal();
    render();
  }

  function deleteJob(id) {
    const job = Store.getById('jobs', id);
    if (!job) return;
    Notifications.confirm(`Delete "${job.title}"?`, 'This cannot be undone.', () => {
      Store.remove('jobs', id);
      Notifications.success('Deleted', `"${job.title}" removed`);
      render();
    });
  }

  function setSearch(q)        { _state.search = q; _state.page = 1; _renderTable(); }
  function setFilterStatus(v)  { _state.filterStatus = v; _state.page = 1; _renderTable(); }
  function goToPage(p)         { _state.page = p; _renderTable(); }

  return { init, render, openModal, closeModal, save, markReceived, deleteJob, setSearch, setFilterStatus, goToPage, updateNetPreview };
})();
