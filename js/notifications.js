/**
 * FINANCE MANAGER — NOTIFICATIONS MODULE
 * Toast system, deadline watchers, alert engine
 */

const Notifications = (() => {
  let container = null;

  function init() {
    container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      container.className = 'toast-container';
      document.body.appendChild(container);
    }
    // Run deadline checks
    scheduleChecks();
  }

  // ── Toast system ──────────────────────────────────────────
  function show(title, message = '', type = 'info', duration = 4000) {
    const icons = { success: '✓', error: '✕', warning: '⚠', info: 'ℹ' };
    const toast = document.createElement('div');
    toast.className = `toast ${type} animate-slide-right`;
    toast.innerHTML = `
      <div class="toast-icon">${icons[type] || icons.info}</div>
      <div class="toast-content">
        <div class="toast-title">${title}</div>
        ${message ? `<div class="toast-message">${message}</div>` : ''}
      </div>
      <button class="toast-close" onclick="this.parentElement.remove()">✕</button>
      <div class="toast-progress"></div>
    `;
    container.appendChild(toast);
    // Auto-remove
    setTimeout(() => {
      toast.style.animation = 'fadeOut 0.3s ease forwards';
      setTimeout(() => toast.remove(), 300);
    }, duration);
    return toast;
  }

  function success(title, message = '') { return show(title, message, 'success'); }
  function error(title, message = '')   { return show(title, message, 'error'); }
  function warning(title, message = '') { return show(title, message, 'warning'); }
  function info(title, message = '')    { return show(title, message, 'info'); }

  // ── Confirmation Dialog ───────────────────────────────────
  function confirm(title, message, onConfirm, onCancel = null, dangerMode = true) {
    const overlay = document.getElementById('confirm-modal-overlay');
    const confirmTitle = document.getElementById('confirm-title');
    const confirmMsg   = document.getElementById('confirm-message');
    const confirmBtn   = document.getElementById('confirm-ok-btn');
    const cancelBtn    = document.getElementById('confirm-cancel-btn');

    if (!overlay) return window.confirm(message) && onConfirm();

    confirmTitle.textContent = title;
    confirmMsg.textContent   = message;
    confirmBtn.className = `btn ${dangerMode ? 'btn-danger' : 'btn-primary'}`;
    confirmBtn.textContent = dangerMode ? 'Delete' : 'Confirm';

    overlay.classList.add('active');

    const ok = () => {
      overlay.classList.remove('active');
      confirmBtn.removeEventListener('click', ok);
      cancelBtn.removeEventListener('click', cancel);
      onConfirm();
    };
    const cancel = () => {
      overlay.classList.remove('active');
      confirmBtn.removeEventListener('click', ok);
      cancelBtn.removeEventListener('click', cancel);
      if (onCancel) onCancel();
    };

    confirmBtn.addEventListener('click', ok);
    cancelBtn.addEventListener('click', cancel);
    overlay.addEventListener('click', e => { if (e.target === overlay) cancel(); }, { once: true });
  }

  // ── Deadline & Alert Checks ───────────────────────────────
  function scheduleChecks() {
    // Run immediately, then every hour
    runChecks();
    setInterval(runChecks, 3600000);
  }

  function runChecks() {
    const alerts = [];
    const now = new Date();

    // Check project deadlines
    const projects = Store.getAll('projects');
    projects.forEach(p => {
      if (p.status === 'completed' || p.status === 'cancelled') return;
      const days = Utils.daysUntil(p.deadline);
      if (days !== null) {
        if (days < 0) {
          alerts.push({ type: 'danger', title: 'Overdue Project', message: `"${p.name}" is ${Math.abs(days)} days overdue`, link: 'projects' });
        } else if (days <= 3) {
          alerts.push({ type: 'warning', title: 'Deadline Soon', message: `"${p.name}" deadline in ${days} days`, link: 'projects' });
        }
      }
    });

    // Check liabilities due
    const liabilities = Store.getAll('liabilities');
    liabilities.forEach(l => {
      if (l.status === 'paid') return;
      const days = Utils.daysUntil(l.dueDate);
      if (days !== null) {
        if (days < 0) {
          alerts.push({ type: 'danger', title: 'Liability Overdue', message: `You owe ${Utils.formatCurrency(l.amount)} to ${l.personName} (overdue ${Math.abs(days)}d)`, link: 'liabilities' });
        } else if (days <= 3) {
          alerts.push({ type: 'warning', title: 'Liability Due Soon', message: `${Utils.formatCurrency(l.amount)} due to ${l.personName} in ${days}d`, link: 'liabilities' });
        }
      }
    });

    // Check receivables due
    const receivables = Store.getAll('receivables');
    receivables.forEach(r => {
      if (r.status === 'paid') return;
      const days = Utils.daysUntil(r.dueDate);
      if (days !== null && days < 0) {
        alerts.push({ type: 'warning', title: 'Receivable Overdue', message: `${r.personName} owes you ${Utils.formatCurrency(r.amount)} (overdue)`, link: 'liabilities' });
      }
    });

    // Budget over-limit alerts (only if Budget module is loaded)
    if (typeof Budget !== 'undefined') {
      try {
        Budget.checkAlerts().forEach(b => {
          alerts.push({
            type: b.over ? 'danger' : 'warning',
            title: b.over ? `Budget Exceeded: ${b.category}` : `Budget Warning: ${b.category}`,
            message: `${b.pct}% used — ${Utils.formatCurrency(b.spent)} of ${Utils.formatCurrency(b.monthlyLimit)}`,
            link: 'budget'
          });
        });
      } catch(e) { /* Budget not ready yet */ }
    }

    // Store & update badge — deduplicate by title+message per calendar day
    const today = Utils.today();
    const allNotifs = Store.getAll('notifications');
    alerts.forEach(a => {
      const dedupKey = `${today}:${a.title}`;
      const existing = allNotifs.find(n => n.dedupKey === dedupKey);
      if (!existing) {
        Store.addNotification({ ...a, dedupKey });
      }
    });

    updateBadge();
  }

  function updateBadge() {
    const unread = Store.getUnreadNotifications();
    const badge = document.getElementById('notif-badge');
    const dot   = document.querySelector('#notif-btn .notification-dot');
    if (badge) badge.textContent = unread.length || '';
    if (dot)   dot.style.display = unread.length ? 'block' : 'none';
  }

  function renderNotificationPanel() {
    const list = document.getElementById('notification-list');
    if (!list) return;
    const notifications = Store.getAll('notifications').reverse();

    if (!notifications.length) {
      list.innerHTML = `<div class="empty-state" style="padding:var(--space-8)">
        <div class="empty-state-icon"></div>
        <h3>All caught up!</h3>
        <p>No notifications at this time.</p>
      </div>`;
      return;
    }

    const icons = { danger: '●', warning: '●', success: '●', info: '🔵' };
    const colors = { danger: 'rgba(239,68,68,0.12)', warning: 'rgba(245,158,11,0.12)', success: 'rgba(34,197,94,0.12)', info: 'rgba(14,165,233,0.12)' };

    list.innerHTML = notifications.map(n => `
      <div class="notification-item ${n.read ? '' : 'unread'}" onclick="Notifications.markRead('${n.id}')">
        <div class="notification-icon" style="background:${colors[n.type]||colors.info}">
          ${icons[n.type] || '🔵'}
        </div>
        <div style="flex:1;min-width:0">
          <div style="font-size:var(--text-sm);font-weight:600">${n.title}</div>
          <div style="font-size:var(--text-xs);color:var(--text-secondary);margin-top:2px">${n.message}</div>
          <div style="display:flex;align-items:center;gap:var(--space-3);margin-top:4px">
            <span style="font-size:10px;color:var(--text-muted)">${Utils.formatRelativeTime(n.createdAt)}</span>
            ${n.link ? `<a href="#" style="font-size:10px;color:var(--primary-400)" onclick="event.stopPropagation();App.navigateTo('${n.link}');document.getElementById('notification-panel')?.classList.remove('open')">View →</a>` : ''}
          </div>
        </div>
        ${!n.read ? '<div style="width:8px;height:8px;background:var(--primary-500);border-radius:50%;flex-shrink:0;margin-top:6px"></div>' : ''}
      </div>
    `).join('');
  }

  function markRead(id) {
    Store.markNotificationRead(id);
    updateBadge();
    renderNotificationPanel();
  }

  function markAllRead() {
    Store.getAll('notifications').forEach(n => Store.markNotificationRead(n.id));
    updateBadge();
    renderNotificationPanel();
  }

  function clearAll() {
    Store.getAll('notifications').forEach(n => Store.remove('notifications', n.id));
    updateBadge();
    renderNotificationPanel();
  }

  function alert(title, htmlContent) {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay active';
    overlay.style.zIndex = 'var(--z-modal)';
    overlay.innerHTML = `
      <div class="modal modal-sm">
        <div class="modal-header">
          <h3>${title}</h3>
          <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
        </div>
        <div class="modal-body">${htmlContent}</div>
        <div class="modal-footer">
          <button class="btn btn-primary" onclick="this.closest('.modal-overlay').remove()">Close</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
  }

  return { init, show, success, error, warning, info, confirm, alert, runChecks, updateBadge, renderNotificationPanel, markRead, markAllRead, clearAll };
})();
