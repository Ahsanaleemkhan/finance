/**
 * FINANCE MANAGER — REPORTS MODULE
 * Daily/Weekly/Monthly/Quarterly/Yearly summaries + analytics
 */

const Reports = (() => {
  let _period = 'monthly';
  let _year = new Date().getFullYear();
  let _month = new Date().getMonth() + 1;

  function setPeriod(p) {
    _period = p;
    Utils.qsa('.period-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.period === p));
    render();
  }

  function _getDateRange() {
    const now = new Date();
    let from, to, label, labels = [], bucketFn;

    if (_period === 'daily') {
      from  = Utils.today();
      to    = Utils.today();
      label = `Today — ${Utils.formatDate(Utils.today())}`;
      labels = ['Today'];
      bucketFn = d => Utils.today();
    } else if (_period === 'weekly') {
      const day = now.getDay();
      const monday = new Date(now); monday.setDate(now.getDate() - (day===0?6:day-1));
      from = monday.toISOString().split('T')[0];
      to   = Utils.today();
      label = `This Week (${Utils.formatDate(from)} – ${Utils.formatDate(to)})`;
      for (let i=0;i<7;i++){const d=new Date(monday);d.setDate(monday.getDate()+i);labels.push(['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][i]);}
      bucketFn = d => { const day=new Date(d).getDay(); return ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][day]; };
    } else if (_period === 'monthly') {
      from = `${_year}-${String(_month).padStart(2,'0')}-01`;
      const lastDay = new Date(_year, _month, 0).getDate();
      to = `${_year}-${String(_month).padStart(2,'0')}-${lastDay}`;
      label = `${Utils.monthName(_month-1)} ${_year}`;
      labels = Array.from({length:lastDay},(_,i)=>String(i+1));
      bucketFn = d => String(new Date(d).getDate());
    } else if (_period === 'quarterly') {
      const q = Utils.getQuarter(now.getMonth());
      const startM = (q-1)*3+1;
      from = `${_year}-${String(startM).padStart(2,'0')}-01`;
      const endM = startM+2;
      const lastDay = new Date(_year, endM, 0).getDate();
      to = `${_year}-${String(endM).padStart(2,'0')}-${lastDay}`;
      label = `Q${q} ${_year}`;
      for(let m=startM;m<=endM;m++) labels.push(Utils.shortMonthName(m-1));
      bucketFn = d => Utils.shortMonthName(new Date(d).getMonth());
    } else { // yearly
      from = `${_year}-01-01`;
      to   = `${_year}-12-31`;
      label = `Year ${_year}`;
      labels = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
      bucketFn = d => Utils.shortMonthName(new Date(d).getMonth());
    }

    return { from, to, label, labels, bucketFn };
  }

  function _filterByRange(arr, dateField, from, to) {
    return arr.filter(item => item[dateField] >= from && item[dateField] <= to);
  }

  function render() {
    const { from, to, label, labels, bucketFn } = _getDateRange();

    // Data collections
    const payments    = _filterByRange(Store.getAll('payments'),    'date', from, to);
    const expenses    = _filterByRange(Store.getAll('expenses'),    'date', from, to);
    const liabilities = _filterByRange(Store.getAll('liabilities'), 'date', from, to);
    const receivables = _filterByRange(Store.getAll('receivables'), 'date', from, to);
    const friendEvs   = _filterByRange(Store.getAll('friendEvents'),'eventDate', from, to);

    // All credit transactions (project payments + salary + work boards) in this period
    const allIncomeTxns = _filterByRange(
      Store.getAll('transactions').filter(t => t.isCredit && t.type === 'payment'),
      'date', from, to
    );
    const totalIncome   = allIncomeTxns.reduce((s,t)=>s+(parseFloat(t.amount)||0),0);
    const totalExpenses = expenses.reduce((s,e)=>s+(parseFloat(e.amount)||0),0);
    const totalShared   = friendEvs.reduce((s,e)=>s+(parseFloat(e.totalExpense)||0),0);
    const totalLiab     = liabilities.reduce((s,l)=>s+(parseFloat(l.amount)||0),0);
    const totalReceiv   = receivables.reduce((s,r)=>s+(parseFloat(r.amount)||0),0);
    const netCashFlow   = totalIncome - totalExpenses;

    // Update period label
    Utils.setText('report-period-label', label);

    // Summary KPIs
    Utils.setText('rpt-income',     Utils.formatCurrency(totalIncome));
    Utils.setText('rpt-expenses',   Utils.formatCurrency(totalExpenses));
    Utils.setText('rpt-shared',     Utils.formatCurrency(totalShared));
    Utils.setText('rpt-net-flow',   Utils.formatCurrency(netCashFlow));
    Utils.setText('rpt-liab',       Utils.formatCurrency(totalLiab));
    Utils.setText('rpt-receivable', Utils.formatCurrency(totalReceiv));
    const netEl = Utils.el('rpt-net-flow');
    if (netEl) netEl.className = `font-mono font-bold text-2xl ${netCashFlow>=0?'text-success':'text-danger'}`;

    // Bucket income/expense by period label
    const incomeByBucket  = {};
    const expenseByBucket = {};
    labels.forEach(l => { incomeByBucket[l] = 0; expenseByBucket[l] = 0; });
    allIncomeTxns.forEach(t => { const b=bucketFn(t.date); if(b in incomeByBucket)  incomeByBucket[b]  += parseFloat(t.amount)||0; });
    expenses.forEach(e    => { const b=bucketFn(e.date);   if(b in expenseByBucket) expenseByBucket[b] += parseFloat(e.amount)||0; });

    const incArr = labels.map(l=>incomeByBucket[l]||0);
    const expArr = labels.map(l=>expenseByBucket[l]||0);
    const netArr = labels.map((_,i)=>incArr[i]-expArr[i]);

    setTimeout(() => {
      Charts.renderIncomeExpense('chart-rpt-income-expense', labels, incArr, expArr);
      Charts.renderCashFlow('chart-rpt-cash-flow', labels, netArr);
      Charts.renderTrend('chart-rpt-trend', labels, [
        { label:'Income',   data:incArr },
        { label:'Expenses', data:expArr },
        { label:'Net Flow', data:netArr }
      ]);
    }, 50);

    // Expense breakdown table
    renderExpenseBreakdown(expenses, from, to);
    renderOutstandingPayments(from, to);
    renderUpcomingDeadlines(to);
  }

  function renderExpenseBreakdown(expenses) {
    const el = Utils.el('rpt-expense-breakdown');
    if (!el) return;
    const grouped = Utils.groupBy(expenses, 'category');
    const entries = Object.entries(grouped).map(([cat,items])=>({
      cat,
      total: items.reduce((s,e)=>s+(parseFloat(e.amount)||0),0),
      count: items.length
    })).sort((a,b)=>b.total-a.total);

    if (!entries.length) { el.innerHTML='<div class="text-muted text-sm">No expenses in this period</div>'; return; }
    const grandTotal = entries.reduce((s,e)=>s+e.total,0);
    el.innerHTML = `
      <table class="data-table" style="min-width:auto">
        <thead><tr><th>Category</th><th>Transactions</th><th>Total</th><th>Share</th></tr></thead>
        <tbody>${entries.map((e,i)=>`
          <tr>
            <td><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${Utils.getChartColor(i)};margin-right:8px"></span>${e.cat}</td>
            <td>${e.count}</td>
            <td class="font-mono text-danger">${Utils.formatCurrency(e.total)}</td>
            <td>
              <div class="flex items-center gap-2">
                <div class="progress-bar" style="width:80px;height:5px"><div class="progress-bar-fill" style="width:${Utils.percentage(e.total,grandTotal)}%;background:${Utils.getChartColor(i)}"></div></div>
                <span class="text-xs">${Utils.percentage(e.total,grandTotal).toFixed(1)}%</span>
              </div>
            </td>
          </tr>
        `).join('')}</tbody>
      </table>
    `;
  }

  function renderOutstandingPayments(from, to) {
    const el = Utils.el('rpt-outstanding');
    if (!el) return;
    const projects = Store.getAll('projects').filter(p=>p.status!=='completed'&&p.status!=='cancelled');
    const outstanding = projects.filter(p=>(parseFloat(p.totalValue)||0)-(parseFloat(p.amountReceived)||0)>0);
    if (!outstanding.length) { el.innerHTML='<div class="text-muted text-sm">All payments collected ✓</div>'; return; }
    const total = outstanding.reduce((s,p)=>s+(parseFloat(p.totalValue)-parseFloat(p.amountReceived)),0);
    el.innerHTML = `
      <div class="text-sm font-semibold text-warning mb-3">Total Outstanding: ${Utils.formatCurrency(total)}</div>
      ${outstanding.slice(0,5).map(p=>`
        <div class="list-item">
          <div class="list-item-icon" style="background:rgba(245,158,11,0.12)">💼</div>
          <div class="list-item-content">
            <div class="list-item-title">${p.name}</div>
            <div class="list-item-subtitle">${p.clientName}</div>
          </div>
          <div class="list-item-right">
            <div class="font-mono text-warning font-bold">${Utils.formatCurrency(parseFloat(p.totalValue)-parseFloat(p.amountReceived))}</div>
            <div class="text-xs text-muted">${p.deadline?Utils.getDaysLabel(Utils.daysUntil(p.deadline)):''}</div>
          </div>
        </div>
      `).join('')}
    `;
  }

  function renderUpcomingDeadlines(to) {
    const el = Utils.el('rpt-deadlines');
    if (!el) return;
    const projects = Store.getAll('projects')
      .filter(p=>p.status!=='completed'&&p.status!=='cancelled'&&p.deadline)
      .map(p=>({...p,days:Utils.daysUntil(p.deadline)}))
      .filter(p=>p.days!==null&&p.days<=30)
      .sort((a,b)=>a.days-b.days)
      .slice(0,6);

    if (!projects.length) { el.innerHTML='<div class="text-muted text-sm">No upcoming deadlines</div>'; return; }
    el.innerHTML = projects.map(p=>`
      <div class="list-item">
        <div class="list-item-icon" style="background:rgba(${p.days<0?'239,68,68':p.days<=3?'245,158,11':'14,165,233'},0.12)">📅</div>
        <div class="list-item-content">
          <div class="list-item-title">${p.name}</div>
          <div class="list-item-subtitle">${Utils.formatDate(p.deadline)}</div>
        </div>
        <div class="list-item-right">
          <span class="badge badge-${p.days<0?'danger':p.days<=3?'warning':'info'}">${Utils.getDaysLabel(p.days)}</span>
        </div>
      </div>
    `).join('');
  }

  function generatePDF() {
    const { label } = _getDateRange();
    window.print();
    Notifications.info('Print / Save as PDF', 'Use your browser\'s print dialog to save as PDF');
  }

  function changeYear(delta) {
    _year += delta;
    Utils.setText('rpt-year', _year);
    // Sync the month select to reflect the year change
    const monthSel = Utils.el('rpt-month-select');
    if (monthSel) monthSel.value = _month;
    render();
  }
  function changeMonth(m) { _month = parseInt(m); render(); }

  function init() {
    // Year display
    Utils.setText('rpt-year', _year);
    // Month selector
    const monthSel = Utils.el('rpt-month-select');
    if (monthSel) {
      monthSel.innerHTML = Array.from({length:12},(_,i)=>`<option value="${i+1}" ${i+1===_month?'selected':''}>${Utils.monthName(i)}</option>`).join('');
      monthSel.addEventListener('change', e => changeMonth(e.target.value));
    }
    render();
  }

  return { init, render, setPeriod, generatePDF, changeYear, changeMonth };
})();
