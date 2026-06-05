/**
 * FINANCE MANAGER — CHARTS MODULE
 * Chart.js wrappers for all dashboard & report charts
 */

const Charts = (() => {
  const _instances = {};

  function _destroy(id) {
    if (_instances[id]) { _instances[id].destroy(); delete _instances[id]; }
  }

  function _baseOptions(overrides = {}) {
    const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
    return {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: isDark ? '#1a1a35' : '#fff',
          titleColor: isDark ? '#f1f5f9' : '#0f172a',
          bodyColor: isDark ? '#94a3b8' : '#475569',
          borderColor: 'rgba(99,102,241,0.3)',
          borderWidth: 1,
          padding: 12,
          cornerRadius: 10,
          callbacks: {}
        }
      },
      scales: {
        x: {
          grid: { color: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)', drawBorder: false },
          ticks: { color: isDark ? '#64748b' : '#94a3b8', font: { family: 'Inter', size: 11 } }
        },
        y: {
          grid: { color: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)', drawBorder: false },
          ticks: { color: isDark ? '#64748b' : '#94a3b8', font: { family: 'Inter', size: 11 } }
        }
      },
      ...overrides
    };
  }

  // ── Income vs Expense Bar Chart ───────────────────────────
  function renderIncomeExpense(canvasId, labels, incomeData, expenseData) {
    _destroy(canvasId);
    const ctx = document.getElementById(canvasId)?.getContext('2d');
    if (!ctx) return;
    const opts = _baseOptions();
    opts.scales.y.ticks.callback = v => Utils.formatCompact(v).replace(/[₨$]/,'');
    opts.plugins.tooltip.callbacks.label = item => `${item.dataset.label}: ${Utils.formatCurrency(item.raw)}`;
    _instances[canvasId] = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Income',
            data: incomeData,
            backgroundColor: 'rgba(34,197,94,0.8)',
            borderColor: '#22c55e',
            borderWidth: 0,
            borderRadius: 6,
            borderSkipped: false
          },
          {
            label: 'Expenses',
            data: expenseData,
            backgroundColor: 'rgba(239,68,68,0.8)',
            borderColor: '#ef4444',
            borderWidth: 0,
            borderRadius: 6,
            borderSkipped: false
          }
        ]
      },
      options: opts
    });
  }

  // ── Monthly Cash Flow Line Chart ──────────────────────────
  function renderCashFlow(canvasId, labels, netData) {
    _destroy(canvasId);
    const ctx = document.getElementById(canvasId)?.getContext('2d');
    if (!ctx) return;
    const gradient = ctx.createLinearGradient(0, 0, 0, 250);
    gradient.addColorStop(0, 'rgba(99,102,241,0.3)');
    gradient.addColorStop(1, 'rgba(99,102,241,0)');
    const opts = _baseOptions();
    opts.elements = { point: { radius: 4, hoverRadius: 6 } };
    opts.plugins.tooltip.callbacks.label = item => Utils.formatCurrency(item.raw);
    _instances[canvasId] = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          label: 'Net Cash Flow',
          data: netData,
          borderColor: '#6366f1',
          backgroundColor: gradient,
          borderWidth: 2.5,
          fill: true,
          tension: 0.4,
          pointBackgroundColor: '#6366f1',
          pointBorderColor: '#fff',
          pointBorderWidth: 2
        }]
      },
      options: opts
    });
  }

  // ── Project Progress Horizontal Bar ──────────────────────
  function renderProjectProgress(canvasId, labels, progressData) {
    _destroy(canvasId);
    const ctx = document.getElementById(canvasId)?.getContext('2d');
    if (!ctx) return;
    const colors = progressData.map(v => v >= 100 ? '#22c55e' : v >= 50 ? '#6366f1' : '#f59e0b');
    const opts = _baseOptions();
    opts.indexAxis = 'y';
    delete opts.scales.x; delete opts.scales.y;
    opts.scales = {
      x: { max: 100, grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#64748b', callback: v => v + '%' } },
      y: { grid: { display: false }, ticks: { color: '#94a3b8', font: { size: 11 } } }
    };
    opts.plugins.tooltip.callbacks.label = item => `Progress: ${item.raw.toFixed(1)}%`;
    _instances[canvasId] = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: 'Progress',
          data: progressData,
          backgroundColor: colors,
          borderRadius: 6,
          borderSkipped: false
        }]
      },
      options: opts
    });
  }

  // ── Liability Distribution Doughnut ──────────────────────
  function renderLiabilityDoughnut(canvasId, labels, values, colors) {
    _destroy(canvasId);
    const ctx = document.getElementById(canvasId)?.getContext('2d');
    if (!ctx) return;
    const opts = {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '70%',
      plugins: {
        legend: { display: true, position: 'bottom', labels: { color: '#94a3b8', font: { family: 'Inter', size: 11 }, padding: 16, boxWidth: 10, borderRadius: 5 } },
        tooltip: {
          backgroundColor: '#1a1a35',
          titleColor: '#f1f5f9',
          bodyColor: '#94a3b8',
          borderColor: 'rgba(99,102,241,0.3)',
          borderWidth: 1,
          padding: 12,
          cornerRadius: 10,
          callbacks: { label: item => ` ${item.label}: ${Utils.formatCurrency(item.raw)}` }
        }
      }
    };
    _instances[canvasId] = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [{ data: values, backgroundColor: colors || Utils.CHART_COLORS, borderWidth: 0, hoverOffset: 8 }]
      },
      options: opts
    });
  }

  // ── Friend Settlement Bar Chart ───────────────────────────
  function renderFriendSettlement(canvasId, names, amounts) {
    _destroy(canvasId);
    const ctx = document.getElementById(canvasId)?.getContext('2d');
    if (!ctx) return;
    const colors = amounts.map(v => v >= 0 ? 'rgba(34,197,94,0.8)' : 'rgba(239,68,68,0.8)');
    const opts = _baseOptions();
    opts.plugins.tooltip.callbacks.label = item => `Balance: ${Utils.formatCurrency(Math.abs(item.raw))} ${item.raw >= 0 ? '(to receive)' : '(to pay)'}`;
    _instances[canvasId] = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: names,
        datasets: [{
          label: 'Settlement Balance',
          data: amounts,
          backgroundColor: colors,
          borderRadius: 6,
          borderSkipped: false
        }]
      },
      options: opts
    });
  }

  // ── Expense Category Pie ──────────────────────────────────
  function renderExpenseCategory(canvasId, labels, values) {
    _destroy(canvasId);
    const ctx = document.getElementById(canvasId)?.getContext('2d');
    if (!ctx) return;
    _instances[canvasId] = new Chart(ctx, {
      type: 'pie',
      data: {
        labels,
        datasets: [{ data: values, backgroundColor: Utils.CHART_COLORS, borderWidth: 0, hoverOffset: 6 }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: true, position: 'right', labels: { color: '#94a3b8', font: { family: 'Inter', size: 11 }, padding: 12, boxWidth: 10, borderRadius: 5 } },
          tooltip: {
            backgroundColor: '#1a1a35',
            titleColor: '#f1f5f9',
            bodyColor: '#94a3b8',
            borderColor: 'rgba(99,102,241,0.3)',
            borderWidth: 1,
            padding: 12,
            cornerRadius: 10,
            callbacks: { label: item => ` ${item.label}: ${Utils.formatCurrency(item.raw)}` }
          }
        }
      }
    });
  }

  // ── Multi-line Trend Chart ────────────────────────────────
  function renderTrend(canvasId, labels, datasets) {
    _destroy(canvasId);
    const ctx = document.getElementById(canvasId)?.getContext('2d');
    if (!ctx) return;
    const colors = ['#6366f1','#22c55e','#f59e0b','#ef4444','#0ea5e9'];
    const opts = _baseOptions();
    opts.plugins.legend = { display: true, position: 'top', labels: { color: '#94a3b8', font: { family: 'Inter', size: 11 }, padding: 16, boxWidth: 10, borderRadius: 5 } };
    opts.plugins.tooltip.callbacks.label = item => ` ${item.dataset.label}: ${Utils.formatCurrency(item.raw)}`;
    opts.elements = { point: { radius: 3, hoverRadius: 5 } };

    _instances[canvasId] = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: datasets.map((d, i) => ({
          label: d.label,
          data: d.data,
          borderColor: colors[i % colors.length],
          backgroundColor: Utils.hexToRgba(colors[i % colors.length], 0.1),
          borderWidth: 2,
          fill: false,
          tension: 0.4,
          pointBackgroundColor: colors[i % colors.length],
          pointBorderColor: '#fff',
          pointBorderWidth: 2
        }))
      },
      options: opts
    });
  }

  // ── Mini Sparkline ────────────────────────────────────────
  function renderSparkline(canvasId, data, color = '#6366f1') {
    _destroy(canvasId);
    const ctx = document.getElementById(canvasId)?.getContext('2d');
    if (!ctx) return;
    _instances[canvasId] = new Chart(ctx, {
      type: 'line',
      data: {
        labels: data.map((_, i) => i),
        datasets: [{
          data,
          borderColor: color,
          borderWidth: 2,
          fill: false,
          tension: 0.4,
          pointRadius: 0
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
        scales: { x: { display: false }, y: { display: false } },
        animation: { duration: 600 }
      }
    });
  }

  // ── Radar / Health ────────────────────────────────────────
  function renderRadar(canvasId, labels, values) {
    _destroy(canvasId);
    const ctx = document.getElementById(canvasId)?.getContext('2d');
    if (!ctx) return;
    _instances[canvasId] = new Chart(ctx, {
      type: 'radar',
      data: {
        labels,
        datasets: [{
          label: 'Financial Health',
          data: values,
          borderColor: '#6366f1',
          backgroundColor: 'rgba(99,102,241,0.15)',
          pointBackgroundColor: '#6366f1',
          pointBorderColor: '#fff',
          pointBorderWidth: 2,
          borderWidth: 2
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          r: {
            min: 0, max: 100,
            grid: { color: 'rgba(255,255,255,0.06)' },
            angleLines: { color: 'rgba(255,255,255,0.06)' },
            pointLabels: { color: '#94a3b8', font: { family: 'Inter', size: 11 } },
            ticks: { display: false }
          }
        }
      }
    });
  }

  // ── Update chart theme (when switching dark/light) ────────
  function updateTheme() {
    Object.keys(_instances).forEach(id => {
      const chart = _instances[id];
      if (!chart) return;
      chart.update();
    });
  }

  // ── Destroy all ───────────────────────────────────────────
  function destroyAll() {
    Object.keys(_instances).forEach(id => _destroy(id));
  }

  return {
    renderIncomeExpense,
    renderCashFlow,
    renderProjectProgress,
    renderLiabilityDoughnut,
    renderFriendSettlement,
    renderExpenseCategory,
    renderTrend,
    renderSparkline,
    renderRadar,
    updateTheme,
    destroyAll
  };
})();
