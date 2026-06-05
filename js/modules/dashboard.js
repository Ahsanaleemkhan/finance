/**
 * FINANCE MANAGER — DASHBOARD MODULE
 * KPI cards, animated counters, 5 charts, health score
 */

const Dashboard = (() => {

  function getStats() {
    const projects    = Store.getAll('projects');
    const payments    = Store.getAll('payments');
    const expenses    = Store.getAll('expenses');
    const liabilities = Store.getAll('liabilities');
    const receivables = Store.getAll('receivables');
    const friendEvents= Store.getAll('friendEvents');
    const jobs        = Store.getAll('jobs');
    const workBoards  = Store.getAll('workBoards');

    const totalProjectValue = projects.reduce((s,p) => s + (parseFloat(p.totalValue)||0), 0);
    const totalReceived     = payments.reduce((s,p) => s + (parseFloat(p.amount)||0), 0);
    const totalRemaining    = totalProjectValue - totalReceived;
    const totalExpenses     = expenses.reduce((s,e) => s + (parseFloat(e.amount)||0), 0);
    const totalLiabilities  = liabilities.filter(l=>l.status!=='paid').reduce((s,l) => s + (parseFloat(l.amount)||0), 0);
    const totalReceivablesAmt = receivables.filter(r=>r.status!=='paid').reduce((s,r) => s + (parseFloat(r.amount)||0), 0);

    // Friend shared expenses total
    const totalShared = friendEvents.reduce((s,ev) => s + (parseFloat(ev.totalExpense)||0), 0);

    // Jobs (monthly salary)
    const activeJobs    = jobs.filter(j => j.isActive !== false);
    const monthlySalary = activeJobs.reduce((s,j) => s + (parseFloat(j.monthlySalary)||0), 0);

    // Work boards
    const openBoards    = workBoards.filter(b => b.status === 'open');
    const pendingWork   = openBoards.reduce((s,b) => s + (b.tasks||[]).reduce((ts,t) => ts + (parseFloat(t.price)||0), 0), 0);

    // Use payments collection as source of truth for project income.
    // Fall back to sum of project.amountReceived ONLY if no payment records exist at all.
    const projectReceived = projects.reduce((s,p) => s + (parseFloat(p.amountReceived)||0), 0);
    const actualReceived = payments.length > 0 ? totalReceived : projectReceived;

    // ALL income ever received: project payments + salary received + work board payments
    const allTimeIncome = Store.getAll('transactions')
      .filter(t => t.isCredit && t.type === 'payment')
      .reduce((s,t) => s + (parseFloat(t.amount)||0), 0);

    // Opening balance (user-configured) + all income − all expenses = estimated current balance
    const openingBalance = parseFloat(Store.getSetting('openingBalance')) || 0;
    const currentBalance = openingBalance + allTimeIncome - totalExpenses;

    const netCashFlow   = allTimeIncome - totalExpenses;
    const netBalance    = totalReceivablesAmt - totalLiabilities;
    const activeProjects    = projects.filter(p=>p.status==='in-progress').length;
    const completedProjects = projects.filter(p=>p.status==='completed').length;

    const healthScore = Utils.calcHealthScore({ totalProjectValue, totalReceived: actualReceived, totalExpenses, totalLiabilities, totalReceivables: totalReceivablesAmt });

    return {
      totalProjectValue, totalReceived: actualReceived, totalRemaining: totalProjectValue - actualReceived,
      totalExpenses, totalLiabilities, totalReceivablesAmt,
      totalShared, netCashFlow, netBalance,
      allTimeIncome, openingBalance, currentBalance,
      activeProjects, completedProjects,
      projectCount: projects.length,
      monthlySalary, activeJobsCount: activeJobs.length,
      pendingWork, openBoardsCount: openBoards.length,
      healthScore,
      projects, payments, expenses
    };
  }

  function renderStatCards(stats) {
    const cards = [
      { id:'stat-project-value',  label:'Total Project Value',  value: stats.totalProjectValue,  icon:'💼', variant:'primary',  change: `${stats.projectCount} projects` },
      { id:'stat-received',       label:'Total Received',        value: stats.totalReceived,       icon:'💰', variant:'success',  change: `${stats.activeProjects} active` },
      { id:'stat-remaining',      label:'Outstanding Amount',    value: stats.totalRemaining,      icon:'', variant:'warning',  change: Utils.formatCompact(stats.totalRemaining) },
      { id:'stat-expenses',       label:'Total Expenses',        value: stats.totalExpenses,       icon:'💸', variant:'danger',   change: 'Personal & shared' },
      { id:'stat-liabilities',    label:'Total I Owe',           value: stats.totalLiabilities,    icon:'📤', variant:'danger',   change: 'Pending liabilities' },
      { id:'stat-receivables',    label:'Total Owed To Me',      value: stats.totalReceivablesAmt, icon:'📥', variant:'success',  change: 'Pending receivables' },
      { id:'stat-salary',         label:'Monthly Salary',        value: stats.monthlySalary,       icon:'💼', variant:'accent',   change: `${stats.activeJobsCount} active job${stats.activeJobsCount !== 1 ? 's' : ''}` },
      { id:'stat-work',           label:'Pending Work',          value: stats.pendingWork,         icon:'📋', variant:'info',     change: `${stats.openBoardsCount} open board${stats.openBoardsCount !== 1 ? 's' : ''}` },
      { id:'stat-net-cash',       label:'Net Cash Flow',         value: stats.netCashFlow,         icon:'📊', variant: stats.netCashFlow >= 0 ? 'success' : 'danger', change: stats.netCashFlow >= 0 ? '▲ Positive' : '▼ Negative' },
      { id:'stat-net-balance',    label:'Net Debt Balance',      value: stats.netBalance,          icon:'⚖️', variant: stats.netBalance >= 0 ? 'success' : 'danger', change: stats.netBalance >= 0 ? 'Net receivable' : 'Net payable' },
      { id:'stat-current-bal',    label:'Est. Current Balance',  value: stats.currentBalance,      icon:'🏦', variant: stats.currentBalance >= 0 ? 'success' : 'danger', change: stats.openingBalance > 0 ? `Opening: ${Utils.formatCompact(stats.openingBalance)}` : 'Set opening balance in Settings' },
    ];

    const grid = document.getElementById('stats-grid');
    if (!grid) return;

    grid.innerHTML = cards.map(c => `
      <div class="stat-card ${c.variant}" style="--card-color-rgb:${getCardRGB(c.variant)}">
        <div class="stat-icon" style="background:rgba(${getCardRGB(c.variant)},0.12)">
          ${c.icon}
        </div>
        <div class="stat-value" id="${c.id}">${Utils.formatCompact(0)}</div>
        <div class="stat-label">${c.label}</div>
        <div class="stat-change text-${c.variant === 'primary' ? 'primary-color' : c.variant}">
          ${c.change}
        </div>
        <div class="stat-bg-icon">${c.icon}</div>
      </div>
    `).join('');

    // Animate counters after render
    requestAnimationFrame(() => {
      cards.forEach(c => {
        const el = document.getElementById(c.id);
        if (el) {
          const val = Math.abs(c.value);
          const sym = Store.getSetting('currencySymbol') || '₨';
          Utils.animateCounter(el, val, 1500, sym + ' ');
        }
      });
    });
  }

  function getCardRGB(variant) {
    const map = { primary:'99,102,241', success:'34,197,94', warning:'245,158,11', danger:'239,68,68', info:'14,165,233', accent:'139,92,246' };
    return map[variant] || map.primary;
  }

  function renderHealthScore(score) {
    const el = document.getElementById('health-score-ring');
    if (!el) return;
    const info = Utils.getHealthLabel(score);
    const circumference = 2 * Math.PI * 50;
    const offset = circumference - (score / 100) * circumference;
    el.innerHTML = `
      <div class="health-score-ring">
        <svg viewBox="0 0 120 120" width="120" height="120">
          <circle cx="60" cy="60" r="50" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="10"/>
          <circle cx="60" cy="60" r="50" fill="none" stroke="${info.color}" stroke-width="10"
            stroke-dasharray="${circumference}" stroke-dashoffset="${offset}"
            stroke-linecap="round" style="transition:stroke-dashoffset 1s ease"/>
        </svg>
        <div class="health-score-value">
          <strong style="color:${info.color}">${score}</strong>
          <span>${info.label}</span>
        </div>
      </div>
    `;
  }

  function renderRecentActivity(stats) {
    const el = document.getElementById('recent-activity');
    if (!el) return;
    const txns = Store.getAll('transactions').slice(-6).reverse();
    if (!txns.length) {
      el.innerHTML = `<div class="empty-state" style="padding:var(--space-6)"><div class="empty-state-icon">📋</div><p>No recent activity</p></div>`;
      return;
    }
    const typeIcons = { payment:'💰', expense:'💸', liability:'📤', receivable:'📥', settlement:'', 'friend-expense':'👥' };
    el.innerHTML = txns.map(t => `
      <div class="list-item">
        <div class="list-item-icon" style="background:rgba(99,102,241,0.12)">${typeIcons[t.type]||'📄'}</div>
        <div class="list-item-content">
          <div class="list-item-title">${Utils.truncate(t.description,35)}</div>
          <div class="list-item-subtitle">${Utils.formatDate(t.date)} · ${t.category||t.type}</div>
        </div>
        <div class="list-item-right">
          <div class="font-semibold ${t.isCredit?'text-success':'text-danger'}">${t.isCredit?'+':'-'}${Utils.formatCurrency(t.amount)}</div>
        </div>
      </div>
    `).join('');
  }

  function renderUpcomingDeadlines() {
    const el = document.getElementById('upcoming-deadlines');
    if (!el) return;
    const projects = Store.getAll('projects')
      .filter(p => p.status !== 'completed' && p.status !== 'cancelled' && p.deadline)
      .map(p => ({ ...p, days: Utils.daysUntil(p.deadline) }))
      .filter(p => p.days !== null && p.days <= 30)
      .sort((a,b) => a.days - b.days)
      .slice(0,5);

    if (!projects.length) {
      el.innerHTML = `<div class="empty-state" style="padding:var(--space-6)"><div class="empty-state-icon">📅</div><p>No upcoming deadlines</p></div>`;
      return;
    }
    el.innerHTML = projects.map(p => {
      const cls = p.days < 0 ? 'danger' : p.days <= 3 ? 'warning' : 'info';
      return `
        <div class="list-item">
          <div class="list-item-icon" style="background:rgba(${getCardRGB(cls)},0.12)">📅</div>
          <div class="list-item-content">
            <div class="list-item-title">${Utils.truncate(p.name,30)}</div>
            <div class="list-item-subtitle">${p.clientName}</div>
          </div>
          <div class="list-item-right">
            <span class="badge badge-${cls}">${Utils.getDaysLabel(p.days)}</span>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderCharts(stats) {
    // 1. Income vs Expense — last 6 months
    const months = [];
    const incomeData = [];
    const expenseData = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
      months.push(Utils.shortMonthName(d.getMonth()));
      const inc = stats.payments
        .filter(p => p.date && p.date.startsWith(key))
        .reduce((s,p) => s + (parseFloat(p.amount)||0), 0);
      const exp = stats.expenses
        .filter(e => e.date && e.date.startsWith(key))
        .reduce((s,e) => s + (parseFloat(e.amount)||0), 0);
      incomeData.push(inc);
      expenseData.push(exp);
    }
    Charts.renderIncomeExpense('chart-income-expense', months, incomeData, expenseData);

    // 2. Cash flow
    const netData = incomeData.map((v,i) => v - expenseData[i]);
    Charts.renderCashFlow('chart-cash-flow', months, netData);

    // 3. Project progress
    const projs = Store.getAll('projects').slice(0,6);
    const projLabels = projs.map(p => Utils.truncate(p.name,15));
    const projProgress = projs.map(p => Utils.percentage(p.amountReceived, p.totalValue));
    Charts.renderProjectProgress('chart-project-progress', projLabels, projProgress);

    // 4. Liability distribution
    const liabilities = Store.getAll('liabilities').filter(l=>l.status!=='paid');
    const receivables  = Store.getAll('receivables').filter(r=>r.status!=='paid');
    const liabLabels = ['I Owe', 'Owed To Me', 'Expenses', 'Shared'];
    const liabValues = [
      liabilities.reduce((s,l)=>s+(parseFloat(l.amount)||0),0),
      receivables.reduce((s,r)=>s+(parseFloat(r.amount)||0),0),
      stats.totalExpenses,
      stats.totalShared
    ];
    Charts.renderLiabilityDoughnut('chart-liability', liabLabels, liabValues, ['#ef4444','#22c55e','#f59e0b','#6366f1']);

    // 5. Friend settlement
    const friendEvents = Store.getAll('friendEvents');
    const friendBalances = {};
    friendEvents.forEach(ev => {
      (ev.participants||[]).forEach(pt => {
        const net = (parseFloat(pt.amountPaid)||0) - (parseFloat(pt.shareAmount)||0);
        if (!friendBalances[pt.name]) friendBalances[pt.name] = 0;
        friendBalances[pt.name] += net;
      });
    });
    const fNames = Object.keys(friendBalances).slice(0,8);
    const fAmounts = fNames.map(n => Utils.roundTo(friendBalances[n]));
    if (fNames.length) {
      Charts.renderFriendSettlement('chart-friend-settlement', fNames, fAmounts);
    }
  }

  function render() {
    const stats = getStats();
    renderStatCards(stats);
    renderHealthScore(stats.healthScore);
    renderRecentActivity(stats);
    renderUpcomingDeadlines();
    renderWorkBoardsPreview();
    renderJobsPreview();
    // Budget & Recurring widgets (only if modules loaded)
    if (typeof Budget    !== 'undefined') Budget.renderDashWidget();
    if (typeof Recurring !== 'undefined') _renderRecurringDashWidget();
    // Small delay for charts (DOM needs to be ready)
    setTimeout(() => renderCharts(stats), 100);

    // Project summary mini cards
    const projSummary = document.getElementById('proj-summary');
    if (projSummary) {
      projSummary.innerHTML = `
        <div style="display:flex;gap:var(--space-4);flex-wrap:wrap">
          <div style="text-align:center;padding:var(--space-3) var(--space-4);background:rgba(245,158,11,0.1);border-radius:var(--radius-lg);border:1px solid rgba(245,158,11,0.2)">
            <div style="font-size:var(--text-2xl);font-weight:800;color:var(--warning-400)">${Store.count('projects',{status:'pending'})}</div>
            <div style="font-size:var(--text-xs);color:var(--text-muted)">Pending</div>
          </div>
          <div style="text-align:center;padding:var(--space-3) var(--space-4);background:rgba(99,102,241,0.1);border-radius:var(--radius-lg);border:1px solid rgba(99,102,241,0.2)">
            <div style="font-size:var(--text-2xl);font-weight:800;color:var(--primary-400)">${stats.activeProjects}</div>
            <div style="font-size:var(--text-xs);color:var(--text-muted)">In Progress</div>
          </div>
          <div style="text-align:center;padding:var(--space-3) var(--space-4);background:rgba(34,197,94,0.1);border-radius:var(--radius-lg);border:1px solid rgba(34,197,94,0.2)">
            <div style="font-size:var(--text-2xl);font-weight:800;color:var(--success-400)">${stats.completedProjects}</div>
            <div style="font-size:var(--text-xs);color:var(--text-muted)">Completed</div>
          </div>
          <div style="text-align:center;padding:var(--space-3) var(--space-4);background:rgba(100,116,139,0.1);border-radius:var(--radius-lg);border:1px solid rgba(100,116,139,0.2)">
            <div style="font-size:var(--text-2xl);font-weight:800;color:var(--gray-400)">${Store.count('projects',{status:'cancelled'})}</div>
            <div style="font-size:var(--text-xs);color:var(--text-muted)">Cancelled</div>
          </div>
        </div>
      `;
    }
  }

  function renderWorkBoardsPreview() {
    const el = document.getElementById('dash-work-boards');
    if (!el) return;
    const boards = Store.getAll('workBoards').filter(b => b.status === 'open');
    if (!boards.length) {
      el.innerHTML = `<div style="color:var(--text-muted);font-size:var(--text-sm);padding:var(--space-4) 0">No open work boards. <a href="#" onclick="App.navigateTo('work');return false" style="color:var(--primary-400)">Create one</a></div>`;
      return;
    }
    const sym = Store.getSetting('currencySymbol') || '₨';
    el.innerHTML = boards.slice(0, 4).map(b => {
      const total = (b.tasks||[]).reduce((s,t) => s + (parseFloat(t.price)||0), 0);
      const done  = (b.tasks||[]).filter(t => t.done).length;
      const pct   = b.tasks?.length ? Math.round((done / b.tasks.length) * 100) : 0;
      const color = Utils.getAvatarColor(b.clientName || 'C');
      return `
        <div style="display:flex;align-items:center;gap:var(--space-3);padding:var(--space-3) 0;border-bottom:1px solid var(--border-subtle)">
          <div class="avatar avatar-sm" style="background:${color};flex-shrink:0">${Utils.initials(b.clientName||'C')}</div>
          <div style="flex:1;min-width:0">
            <div style="font-weight:600;font-size:var(--text-sm);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${b.clientName}</div>
            <div style="font-size:var(--text-xs);color:var(--text-muted)">${b.tasks?.length||0} tasks &bull; ${done} done</div>
            <div style="margin-top:4px;height:3px;background:var(--border-color);border-radius:2px">
              <div style="height:3px;background:var(--primary-500);border-radius:2px;width:${pct}%;transition:width 0.4s"></div>
            </div>
          </div>
          <div style="text-align:right;flex-shrink:0">
            <div style="font-weight:700;color:var(--warning-400);font-size:var(--text-sm)">${sym}${total.toLocaleString()}</div>
            <button onclick="App.navigateTo('work')" style="font-size:10px;color:var(--primary-400);background:none;border:none;cursor:pointer;padding:0">Open →</button>
          </div>
        </div>`;
    }).join('');
    if (boards.length > 4) {
      el.innerHTML += `<div style="font-size:var(--text-xs);color:var(--text-muted);padding:var(--space-2) 0">+${boards.length - 4} more boards — <a href="#" onclick="App.navigateTo('work');return false" style="color:var(--primary-400)">view all</a></div>`;
    }
  }

  function renderJobsPreview() {
    const el = document.getElementById('dash-jobs');
    if (!el) return;
    const jobs = Store.getAll('jobs').filter(j => j.isActive !== false);
    const sym  = Store.getSetting('currencySymbol') || '₨';
    if (!jobs.length) {
      el.innerHTML = `<div style="color:var(--text-muted);font-size:var(--text-sm);padding:var(--space-4) 0">No salary jobs. <a href="#" onclick="App.navigateTo('jobs');return false" style="color:var(--primary-400)">Add one</a></div>`;
      return;
    }
    const today = new Date();
    el.innerHTML = jobs.slice(0, 4).map(j => {
      const payDay  = parseInt(j.payDay) || 1;
      const next = new Date(today.getFullYear(), today.getMonth(), payDay);
      if (next <= today) next.setMonth(next.getMonth() + 1);
      const daysLeft = Math.ceil((next - today) / 86400000);
      const gross    = parseFloat(j.monthlySalary) || 0;
      const net      = parseFloat(j.netSalary) || gross;
      const hasDeductions = gross !== net;
      return `
        <div style="display:flex;align-items:center;justify-content:space-between;padding:var(--space-3) 0;border-bottom:1px solid var(--border-subtle)">
          <div>
            <div style="font-weight:600;font-size:var(--text-sm)">${j.title}</div>
            <div style="font-size:var(--text-xs);color:var(--text-muted)">${j.company||'Independent'} &bull; ${j.payDay}${['th','st','nd','rd'][(j.payDay%100-20)%10]||['th','st','nd','rd'][j.payDay%100]||'th'} of month</div>
          </div>
          <div style="text-align:right">
            <div style="font-weight:700;color:var(--success-400);font-size:var(--text-sm)">${sym}${net.toLocaleString()}<span style="font-size:10px;color:var(--text-muted)">/mo</span></div>
            ${hasDeductions ? `<div style="font-size:9px;color:var(--text-muted)">gross ${sym}${gross.toLocaleString()}</div>` : ''}
            <div style="font-size:10px;color:${daysLeft<=3?'var(--warning-400)':'var(--text-muted)'}">${daysLeft === 0 ? 'Today!' : daysLeft + 'd to pay'}</div>
          </div>
        </div>`;
    }).join('');
  }

  function _renderRecurringDashWidget() {
    const el = document.getElementById('dash-recurring-status');
    if (!el) return;
    const today     = Utils.today();
    const thisMonth = today.slice(0, 7);
    const templates = Store.getAll('recurringExpenses').filter(t => t.isActive !== false);
    if (!templates.length) {
      el.innerHTML = `<div style="color:var(--text-muted);font-size:var(--text-sm);padding:var(--space-2)">No recurring expenses set up yet.</div>`;
      return;
    }
    const done    = templates.filter(t => Store.getAll('expenses').some(e => e.recurringId === t.id && (e.date||'').startsWith(thisMonth)));
    const pending = templates.filter(t => !done.find(d => d.id === t.id));

    el.innerHTML = `
      <div style="display:flex;align-items:center;gap:var(--space-3);margin-bottom:var(--space-2)">
        <div style="font-size:var(--text-sm);color:var(--success-400);font-weight:600">✓ ${done.length} done</div>
        <div style="font-size:var(--text-sm);color:${pending.length ? 'var(--warning-400)' : 'var(--text-muted)'};font-weight:600">${pending.length} pending</div>
      </div>
      ${pending.slice(0,3).map(t => `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:var(--space-1) 0;border-bottom:1px solid var(--border-subtle)">
          <span style="font-size:var(--text-xs)">${t.title}</span>
          <span style="font-size:var(--text-xs);color:var(--warning-400);font-weight:600">${Utils.formatCurrency(t.amount)}</span>
        </div>`).join('')}
      ${pending.length > 3 ? `<div style="font-size:var(--text-xs);color:var(--text-muted);margin-top:4px">+${pending.length-3} more</div>` : ''}`;
  }

  return { render, getStats };
})();
