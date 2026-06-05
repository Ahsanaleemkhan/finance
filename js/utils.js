/**
 * FINANCE MANAGER — UTILITIES
 * Formatters, Validators, Date Helpers, Calculations
 */

const Utils = (() => {

  // ── Currency Formatting ───────────────────────────────────
  function formatCurrency(amount, symbol = null) {
    const sym = symbol || Store.getSetting('currencySymbol') || '₨';
    const num = parseFloat(amount) || 0;
    return `${sym} ${num.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
  }

  function formatCurrencyFull(amount, symbol = null) {
    const sym = symbol || Store.getSetting('currencySymbol') || '₨';
    const num = parseFloat(amount) || 0;
    return `${sym} ${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  // Compact format: 1.2M, 45K etc.
  function formatCompact(amount) {
    const num = Math.abs(parseFloat(amount) || 0);
    const sym = Store.getSetting('currencySymbol') || '₨';
    if (num >= 1e7)  return `${sym} ${(num/1e7).toFixed(1)}Cr`;
    if (num >= 1e5)  return `${sym} ${(num/1e5).toFixed(1)}L`;
    if (num >= 1e3)  return `${sym} ${(num/1e3).toFixed(1)}K`;
    return formatCurrency(amount);
  }

  // ── Date Formatting ───────────────────────────────────────
  function formatDate(dateStr, format = 'DD/MM/YYYY') {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    if (isNaN(d)) return dateStr;
    const day   = String(d.getDate()).padStart(2,'0');
    const month = String(d.getMonth()+1).padStart(2,'0');
    const year  = d.getFullYear();
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    switch(format) {
      case 'DD/MM/YYYY': return `${day}/${month}/${year}`;
      case 'MM/DD/YYYY': return `${month}/${day}/${year}`;
      case 'YYYY-MM-DD': return `${year}-${month}-${day}`;
      case 'DD MMM YYYY': return `${day} ${months[d.getMonth()]} ${year}`;
      case 'MMM YYYY':   return `${months[d.getMonth()]} ${year}`;
      case 'MMM DD':     return `${months[d.getMonth()]} ${day}`;
      default: return `${day}/${month}/${year}`;
    }
  }

  function formatDateTime(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    if (isNaN(d)) return dateStr;
    return formatDate(dateStr) + ' ' + d.toLocaleTimeString('en-US', { hour:'2-digit', minute:'2-digit' });
  }

  function formatRelativeTime(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    const now = new Date();
    const diff = now - d;
    const mins  = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days  = Math.floor(diff / 86400000);
    if (mins < 1)   return 'just now';
    if (mins < 60)  return `${mins}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days < 7)   return `${days}d ago`;
    return formatDate(dateStr);
  }

  // Today as YYYY-MM-DD (for input[type=date] default)
  function today() {
    return new Date().toISOString().split('T')[0];
  }

  // Days from today to a future date (negative if overdue)
  function daysUntil(dateStr) {
    if (!dateStr) return null;
    const target = new Date(dateStr);
    const now = new Date();
    target.setHours(0,0,0,0);
    now.setHours(0,0,0,0);
    return Math.round((target - now) / 86400000);
  }

  // Check if date is past (overdue)
  function isOverdue(dateStr) {
    if (!dateStr) return false;
    return daysUntil(dateStr) < 0;
  }

  function getDaysLabel(days) {
    if (days === null) return '';
    if (days < 0)  return `${Math.abs(days)}d overdue`;
    if (days === 0) return 'Due today';
    if (days === 1) return 'Due tomorrow';
    return `${days}d remaining`;
  }

  // Get month name
  function monthName(monthIndex) {
    const months = ['January','February','March','April','May','June',
                    'July','August','September','October','November','December'];
    return months[monthIndex] || '';
  }

  function shortMonthName(monthIndex) {
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return months[monthIndex] || '';
  }

  // Get week number
  function getWeekNumber(dateStr) {
    const d = new Date(dateStr);
    const start = new Date(d.getFullYear(), 0, 1);
    return Math.ceil(((d - start) / 86400000 + start.getDay() + 1) / 7);
  }

  // Get quarter from month (0-indexed)
  function getQuarter(month) {
    return Math.floor(month / 3) + 1;
  }

  // ── Number Utilities ──────────────────────────────────────
  function parseAmount(str) {
    if (typeof str === 'number') return str;
    return parseFloat(String(str).replace(/[^0-9.-]/g,'')) || 0;
  }

  function percentage(value, total) {
    if (!total || total === 0) return 0;
    return Math.min(100, Math.max(0, (value / total) * 100));
  }

  function roundTo(num, decimals = 2) {
    return Math.round(num * 10**decimals) / 10**decimals;
  }

  // ── String Utilities ──────────────────────────────────────
  function capitalize(str) {
    if (!str) return '';
    return str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();
  }

  function titleCase(str) {
    if (!str) return '';
    return str.split(' ').map(capitalize).join(' ');
  }

  function truncate(str, len = 40) {
    if (!str) return '';
    return str.length > len ? str.slice(0, len) + '…' : str;
  }

  function initials(name) {
    if (!name) return '?';
    return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0,2);
  }

  function slugify(str) {
    return str.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }

  // ── Validation ────────────────────────────────────────────
  function validateRequired(val) {
    return val !== null && val !== undefined && String(val).trim() !== '';
  }

  function validateAmount(val) {
    const n = parseFloat(val);
    return !isNaN(n) && n >= 0;
  }

  function validateDate(val) {
    if (!val) return false;
    const d = new Date(val);
    return !isNaN(d.getTime());
  }

  function validateEmail(val) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);
  }

  function validateForm(formEl) {
    let valid = true;
    const errors = {};
    formEl.querySelectorAll('[required]').forEach(el => {
      const val = el.value.trim();
      if (!val) {
        valid = false;
        errors[el.name || el.id] = 'This field is required';
        el.classList.add('is-invalid');
      } else {
        el.classList.remove('is-invalid');
        el.classList.add('is-valid');
      }
    });
    return { valid, errors };
  }

  function clearFormValidation(formEl) {
    formEl.querySelectorAll('.is-invalid,.is-valid').forEach(el => {
      el.classList.remove('is-invalid','is-valid');
    });
  }

  // ── Color Utilities ───────────────────────────────────────
  const CHART_COLORS = [
    '#6366f1','#8b5cf6','#ec4899','#f59e0b','#22c55e',
    '#0ea5e9','#f97316','#14b8a6','#a855f7','#ef4444',
    '#84cc16','#06b6d4','#fb923c','#e879f9','#34d399'
  ];

  function getChartColor(index) {
    return CHART_COLORS[index % CHART_COLORS.length];
  }

  function hexToRgba(hex, alpha = 1) {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    if (!result) return `rgba(99,102,241,${alpha})`;
    return `rgba(${parseInt(result[1],16)},${parseInt(result[2],16)},${parseInt(result[3],16)},${alpha})`;
  }

  // ── Status Helpers ────────────────────────────────────────
  const STATUS_CONFIG = {
    // Projects
    'pending':     { label: 'Pending',     class: 'badge-warning', icon: '' },
    'in-progress': { label: 'In Progress', class: 'badge-primary', icon: '' },
    'completed':   { label: 'Completed',   class: 'badge-success', icon: 'Paid' },
    'cancelled':   { label: 'Cancelled',   class: 'badge-gray',    icon: '❌' },
    // Liabilities
    'unpaid':      { label: 'Unpaid',      class: 'badge-danger',  icon: '●' },
    'partial':     { label: 'Partial',     class: 'badge-warning', icon: '●' },
    'paid':        { label: 'Paid',        class: 'badge-success', icon: '●' },
    'overdue':     { label: 'Overdue',     class: 'badge-danger',  icon: '!' },
    // Transaction types
    'income':      { label: 'Income',      class: 'badge-success', icon: '↑' },
    'expense':     { label: 'Expense',     class: 'badge-danger',  icon: '↓' },
    'transfer':    { label: 'Transfer',    class: 'badge-info',    icon: '↔' },
    'settlement':  { label: 'Settlement',  class: 'badge-accent',  icon: '' },
  };

  function getStatusBadge(status) {
    const cfg = STATUS_CONFIG[status] || { label: status, class: 'badge-gray', icon: '' };
    return `<span class="badge ${cfg.class}">${cfg.icon} ${cfg.label}</span>`;
  }

  function getStatusConfig(status) {
    return STATUS_CONFIG[status] || { label: status, class: 'badge-gray', icon: '' };
  }

  // ── DOM Helpers ───────────────────────────────────────────
  function el(id) { return document.getElementById(id); }
  function qs(sel, ctx = document) { return ctx.querySelector(sel); }
  function qsa(sel, ctx = document) { return [...ctx.querySelectorAll(sel)]; }

  function setHTML(id, html) {
    const e = el(id);
    if (e) e.innerHTML = html;
  }

  function setText(id, text) {
    const e = el(id);
    if (e) e.textContent = text;
  }

  function show(id) {
    const e = typeof id === 'string' ? el(id) : id;
    if (e) e.classList.remove('hidden');
  }

  function hide(id) {
    const e = typeof id === 'string' ? el(id) : id;
    if (e) e.classList.add('hidden');
  }

  function toggle(id) {
    const e = typeof id === 'string' ? el(id) : id;
    if (e) e.classList.toggle('hidden');
  }

  function addEventOnce(el, event, handler) {
    el.removeEventListener(event, handler);
    el.addEventListener(event, handler);
  }

  // Animate number counting up
  function animateCounter(element, target, duration = 1200, prefix = '', suffix = '') {
    const start = 0;
    const startTime = performance.now();
    function update(now) {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = Math.round(start + (target - start) * eased);
      element.textContent = prefix + current.toLocaleString() + suffix;
      if (progress < 1) requestAnimationFrame(update);
    }
    requestAnimationFrame(update);
  }

  // Debounce
  function debounce(fn, delay = 300) {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), delay);
    };
  }

  // Throttle
  function throttle(fn, limit = 100) {
    let inThrottle;
    return (...args) => {
      if (!inThrottle) {
        fn(...args);
        inThrottle = true;
        setTimeout(() => inThrottle = false, limit);
      }
    };
  }

  // ── Financial Calculations ────────────────────────────────

  // Compute financial health score (0–100)
  function calcHealthScore(data) {
    let score = 50;
    const { totalProjectValue, totalReceived, totalExpenses, totalLiabilities, totalReceivables } = data;
    // Collection rate
    if (totalProjectValue > 0) {
      const rate = totalReceived / totalProjectValue;
      score += rate * 20 - 10;
    }
    // Expense ratio
    if (totalReceived > 0) {
      const expRatio = totalExpenses / totalReceived;
      score += (1 - expRatio) * 15;
    }
    // Net position
    const netPos = totalReceivables - totalLiabilities;
    if (netPos > 0) score += Math.min(15, netPos / 10000 * 5);
    else score -= Math.min(15, Math.abs(netPos) / 10000 * 5);

    return Math.max(0, Math.min(100, Math.round(score)));
  }

  function getHealthLabel(score) {
    if (score >= 80) return { label: 'Excellent', color: '#22c55e' };
    if (score >= 60) return { label: 'Good',      color: '#84cc16' };
    if (score >= 40) return { label: 'Fair',       color: '#f59e0b' };
    if (score >= 20) return { label: 'Poor',       color: '#f97316' };
    return { label: 'Critical', color: '#ef4444' };
  }

  // Payment methods
  const PAYMENT_METHODS = ['Cash','Bank Transfer','Cheque','Online Banking','Credit Card','Debit Card','Mobile Wallet','Crypto','Other'];
  const EXPENSE_CATEGORIES = ['Food & Dining','Transportation','Shopping','Entertainment','Health','Education','Utilities','Rent','Travel','Salary','Investment','Insurance','Groceries','Communication','Fitness','Personal Care','Business','Miscellaneous'];

  // ── Sort helper ───────────────────────────────────────────
  function sortBy(arr, field, direction = 'asc') {
    return [...arr].sort((a, b) => {
      let va = a[field], vb = b[field];
      if (typeof va === 'string') va = va.toLowerCase();
      if (typeof vb === 'string') vb = vb.toLowerCase();
      if (va < vb) return direction === 'asc' ? -1 : 1;
      if (va > vb) return direction === 'asc' ? 1 : -1;
      return 0;
    });
  }

  // ── Pagination ────────────────────────────────────────────
  function paginate(arr, page, perPage = 10) {
    const total = arr.length;
    const totalPages = Math.ceil(total / perPage);
    const start = (page - 1) * perPage;
    const end   = start + perPage;
    return {
      data: arr.slice(start, end),
      page,
      perPage,
      total,
      totalPages,
      hasNext: page < totalPages,
      hasPrev: page > 1
    };
  }

  function renderPagination(containerId, paginationState, onPageChange) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const { page, totalPages, total, perPage } = paginationState;
    const start = (page - 1) * perPage + 1;
    const end   = Math.min(page * perPage, total);

    let html = '';
    if (totalPages <= 1) { el.innerHTML = ''; return; }

    html += `<button class="page-btn" onclick="${onPageChange}(${page-1})" ${page===1?'disabled':''}>‹</button>`;
    for (let i = 1; i <= totalPages; i++) {
      if (i === 1 || i === totalPages || Math.abs(i - page) <= 1) {
        html += `<button class="page-btn ${i===page?'active':''}" onclick="${onPageChange}(${i})">${i}</button>`;
      } else if (Math.abs(i - page) === 2) {
        html += `<span style="color:var(--text-muted);padding:0 4px">…</span>`;
      }
    }
    html += `<button class="page-btn" onclick="${onPageChange}(${page+1})" ${page===totalPages?'disabled':''}>›</button>`;
    el.innerHTML = html;
    return `Showing ${start}–${end} of ${total}`;
  }

  // ── Generate reference number ─────────────────────────────
  function generateRef(prefix = 'TXN') {
    const ts = Date.now().toString(36).toUpperCase();
    const rand = Math.random().toString(36).substr(2,4).toUpperCase();
    return `${prefix}-${ts}-${rand}`;
  }

  // ── Grouping ──────────────────────────────────────────────
  function groupBy(arr, key) {
    return arr.reduce((acc, item) => {
      const k = item[key];
      if (!acc[k]) acc[k] = [];
      acc[k].push(item);
      return acc;
    }, {});
  }

  function groupByMonth(arr, dateField = 'date') {
    return arr.reduce((acc, item) => {
      if (!item[dateField]) return acc;
      const d = new Date(item[dateField]);
      const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
      if (!acc[key]) acc[key] = [];
      acc[key].push(item);
      return acc;
    }, {});
  }

  // ── Avatar Color ──────────────────────────────────────────
  const AVATAR_COLORS = ['#6366f1','#8b5cf6','#ec4899','#f59e0b','#22c55e','#0ea5e9','#f97316','#14b8a6'];
  function getAvatarColor(name) {
    let hash = 0;
    for (const c of name) hash = c.charCodeAt(0) + ((hash << 5) - hash);
    return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
  }

  function renderAvatar(name, size = '') {
    const color = getAvatarColor(name || 'User');
    const init = initials(name || 'U');
    return `<div class="avatar ${size}" style="background:${color}">${init}</div>`;
  }

  // ── Export helpers (CSV) ──────────────────────────────────
  function toCSV(headers, rows) {
    const escape = v => `"${String(v||'').replace(/"/g,'""')}"`;
    const lines = [headers.map(escape).join(',')];
    rows.forEach(row => lines.push(row.map(escape).join(',')));
    return lines.join('\n');
  }

  function downloadFile(content, filename, type = 'text/plain') {
    const blob = new Blob([content], { type });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  return {
    formatCurrency, formatCurrencyFull, formatCompact,
    formatDate, formatDateTime, formatRelativeTime,
    today, daysUntil, isOverdue, getDaysLabel,
    monthName, shortMonthName, getWeekNumber, getQuarter,
    parseAmount, percentage, roundTo,
    capitalize, titleCase, truncate, initials, slugify,
    validateRequired, validateAmount, validateDate, validateEmail, validateForm, clearFormValidation,
    CHART_COLORS, getChartColor, hexToRgba,
    STATUS_CONFIG, getStatusBadge, getStatusConfig,
    el, qs, qsa, setHTML, setText, show, hide, toggle, addEventOnce,
    animateCounter, debounce, throttle,
    calcHealthScore, getHealthLabel,
    PAYMENT_METHODS, EXPENSE_CATEGORIES,
    sortBy, paginate, renderPagination,
    generateRef, groupBy, groupByMonth,
    getAvatarColor, renderAvatar,
    toCSV, downloadFile
  };
})();
