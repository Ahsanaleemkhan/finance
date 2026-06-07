/**
 * FINANCE MANAGER — APP.JS
 * Bootstrap, router, theme manager, global search, sidebar
 */

const App = (() => {
  const PAGES = {
    dashboard:    { title:'Dashboard',           module: () => Dashboard.render()   },
    projects:     { title:'Projects',            module: () => Projects.render()    },
    payments:     { title:'Payments',            module: () => Payments.render()    },
    expenses:     { title:'Expenses',            module: () => Expenses.render()    },
    friends:      { title:'Shared Expenses',     module: () => Friends.render()     },
    liabilities:  { title:'Liabilities',         module: () => Liabilities.render() },
    transactions: { title:'Transactions',        module: () => Transactions.render()},
    reports:      { title:'Reports',             module: () => Reports.render()     },
    calendar:     { title:'Calendar',            module: () => Calendar.render()    },
    budget:       { title:'Budget Planner',      module: () => Budget.render()      },
    recurring:    { title:'Recurring Expenses',  module: () => Recurring.render()   },
    jobs:         { title:'Salary Jobs',         module: () => Jobs.render()        },
    work:         { title:'Work Boards',         module: () => Work.render()        },
    advisor:      { title:'AI Advisor',          module: () => AIAdvisor.render()   },
    settings:     { title:'Settings',            module: () => Settings.render()    }
  };

  let _currentPage = 'dashboard';

  // ── Navigation ────────────────────────────────────────────
  function navigateTo(page) {
    if (!PAGES[page]) return;
    _currentPage = page;

    // Hide all sections
    document.querySelectorAll('.page-section').forEach(s => s.classList.remove('active'));

    // Show target section
    const section = document.getElementById(`section-${page}`);
    if (section) section.classList.add('active');

    // Update nav items
    document.querySelectorAll('.nav-item').forEach(item => {
      item.classList.toggle('active', item.dataset.page === page);
    });

    // Update topbar title
    const titleEl = document.getElementById('page-title');
    if (titleEl) titleEl.textContent = PAGES[page].title;

    // Trigger module render
    PAGES[page].module();

    // Scroll to top
    document.querySelector('.main-content')?.scrollTo(0,0);

    // Close mobile sidebar
    closeMobileSidebar();
  }

  // ── Theme ─────────────────────────────────────────────────
  const SVG_SUN  = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>`;
  const SVG_MOON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;

  function setTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    Store.setSetting('theme', theme);
    const icon  = document.getElementById('theme-icon');
    const label = document.getElementById('theme-label');
    if (icon)  icon.innerHTML  = theme === 'dark' ? SVG_SUN : SVG_MOON;
    if (label) label.textContent = theme === 'dark' ? 'Light' : 'Dark';
    Charts.updateTheme();
  }

  function toggleTheme() {
    const current = Store.getSetting('theme') || 'dark';
    setTheme(current === 'dark' ? 'light' : 'dark');
  }

  // ── Sidebar collapse ──────────────────────────────────────
  function toggleSidebar() {
    const sidebar = document.getElementById('sidebar');
    const topbar  = document.getElementById('topbar');
    const main    = document.getElementById('main-wrapper');
    if (!sidebar) return;
    const collapsed = sidebar.classList.toggle('collapsed');
    Store.setSetting('sidebarCollapsed', collapsed);
    if (topbar) topbar.style.left = collapsed ? 'var(--sidebar-collapsed-width)' : 'var(--sidebar-width)';
    if (main)   main.style.marginLeft = collapsed ? 'var(--sidebar-collapsed-width)' : 'var(--sidebar-width)';
  }

  function openMobileSidebar() {
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebar-overlay');
    if (sidebar) sidebar.classList.add('mobile-open');
    if (overlay) overlay.classList.add('active');
    document.body.classList.add('sidebar-open');
  }

  function closeMobileSidebar() {
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebar-overlay');
    if (sidebar) sidebar.classList.remove('mobile-open');
    if (overlay) overlay.classList.remove('active');
    document.body.classList.remove('sidebar-open');
  }

  // ── Notification panel ────────────────────────────────────
  function toggleNotifPanel() {
    const panel = document.getElementById('notification-panel');
    if (panel) {
      panel.classList.toggle('open');
      if (panel.classList.contains('open')) {
        Notifications.renderNotificationPanel();
      }
    }
  }

  // ── Global search ─────────────────────────────────────────
  const _doSearch = Utils.debounce((q) => {
    if (!q || q.length < 2) {
      document.getElementById('global-search-results')?.classList.add('hidden');
      return;
    }

    q = q.toLowerCase();
    const results = [];

    Store.getAll('projects').forEach(p => {
      if (p.name?.toLowerCase().includes(q) || p.clientName?.toLowerCase().includes(q)) {
        results.push({ type:'Project', label: p.name, sub: p.clientName, page:'projects', id: p.id });
      }
    });
    Store.getAll('expenses').forEach(e => {
      if (e.title?.toLowerCase().includes(q)) {
        results.push({ type:'Expense', label: e.title, sub: Utils.formatCurrency(e.amount), page:'expenses', id: e.id });
      }
    });
    Store.getAll('payments').forEach(p => {
      if (p.projectName?.toLowerCase().includes(q)) {
        results.push({ type:'Payment', label: p.projectName, sub: Utils.formatCurrency(p.amount), page:'payments', id: p.id });
      }
    });
    Store.getAll('liabilities').forEach(l => {
      if (l.personName?.toLowerCase().includes(q)) {
        results.push({ type:'Liability', label: l.personName, sub: Utils.formatCurrency(l.amount), page:'liabilities', id: l.id });
      }
    });
    Store.getAll('friendEvents').forEach(ev => {
      if (ev.eventName?.toLowerCase().includes(q)) {
        results.push({ type:'Event', label: ev.eventName, sub: Utils.formatCurrency(ev.totalExpense), page:'friends', id: ev.id });
      }
    });

    const dropdown = document.getElementById('global-search-results');
    if (!dropdown) return;

    if (!results.length) {
      dropdown.innerHTML = `<div style="padding:var(--space-4);color:var(--text-muted);font-size:var(--text-sm)">No results found</div>`;
    } else {
      const typeColors = { Project:'#6366f1', Expense:'#ef4444', Payment:'#22c55e', Liability:'#f59e0b', Event:'#8b5cf6' };
      dropdown.innerHTML = results.slice(0,8).map(r => `
        <div class="search-result-item" onclick="App.navigateTo('${r.page}');document.getElementById('global-search-input').value='';document.getElementById('global-search-results').classList.add('hidden')">
          <span class="badge" style="background:${typeColors[r.type]||'#6366f1'}15;color:${typeColors[r.type]||'#6366f1'};border-color:${typeColors[r.type]||'#6366f1'}30;font-size:9px">${r.type}</span>
          <div style="flex:1;min-width:0">
            <div style="font-size:var(--text-sm);font-weight:600">${Utils.truncate(r.label,35)}</div>
            <div style="font-size:var(--text-xs);color:var(--text-muted)">${r.sub}</div>
          </div>
        </div>
      `).join('');
    }
    dropdown.classList.remove('hidden');
  }, 250);

  // ── Initialize app ─────────────────────────────────────────
  async function init() {
    // Init store from localStorage (sync — instant)
    Store.init();
    // Load from server JSON file (async — may override localStorage)
    // This is the source of truth; data persists even if browser cache is cleared
    await Store.loadFromServer();

    // Apply saved theme
    const theme = Store.getSetting('theme') || 'dark';
    setTheme(theme);

    // Apply sidebar state
    const collapsed = Store.getSetting('sidebarCollapsed');
    if (collapsed) {
      const sidebar = document.getElementById('sidebar');
      if (sidebar) sidebar.classList.add('collapsed');
    }

    // Init modules
    Notifications.init();
    Projects.init();
    Payments.init();
    Expenses.init();
    Friends.init();
    Liabilities.init();
    Transactions.init();
    Reports.init();
    Calendar.init();
    Settings.init();
    Budget.init();
    Recurring.init();
    Jobs.init();
    Work.init();
    AI.init();
    AIAdvisor.init();

    // Navigation event listeners
    document.querySelectorAll('.nav-item[data-page]').forEach(item => {
      item.addEventListener('click', () => navigateTo(item.dataset.page));
    });

    // Global search
    const searchInput = document.getElementById('global-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', e => _doSearch(e.target.value));
      searchInput.addEventListener('blur', () => {
        setTimeout(() => document.getElementById('global-search-results')?.classList.add('hidden'), 200);
      });
    }

    // Theme toggle
    document.getElementById('theme-toggle-btn')?.addEventListener('click', toggleTheme);

    // Sidebar toggle
    document.getElementById('sidebar-collapse-btn')?.addEventListener('click', toggleSidebar);

    // Mobile menu
    document.getElementById('mobile-menu-btn')?.addEventListener('click', openMobileSidebar);
    document.getElementById('sidebar-overlay')?.addEventListener('click', closeMobileSidebar);

    // Notification panel
    document.getElementById('notif-btn')?.addEventListener('click', toggleNotifPanel);
    document.getElementById('notif-mark-all')?.addEventListener('click', () => { Notifications.markAllRead(); });
    document.getElementById('notif-clear-all')?.addEventListener('click', () => { Notifications.clearAll(); });

    // Close notification panel when clicking outside
    document.addEventListener('click', e => {
      const panel = document.getElementById('notification-panel');
      const btn   = document.getElementById('notif-btn');
      if (panel && !panel.contains(e.target) && !btn?.contains(e.target)) {
        panel.classList.remove('open');
      }
    });

    // FAB — open modal for current page
    document.getElementById('fab-btn')?.addEventListener('click', () => {
      const fabActions = {
        dashboard:    () => Projects.openModal(),
        projects:     () => Projects.openModal(),
        payments:     () => Payments.openModal(),
        expenses:     () => Expenses.openModal(),
        friends:      () => Friends.openModal(),
        liabilities:  () => Liabilities.openModal(),
        budget:       () => Budget.openModal(),
        recurring:    () => Recurring.openModal(),
        work:         () => Work.openNewBoard(),
        jobs:         () => Jobs.openModal(),
      };
      if (fabActions[_currentPage]) fabActions[_currentPage]();
    });

    // Store change listener — refresh current page + always refresh dashboard stats
    window.addEventListener('store:changed', (e) => {
      const col = e.detail?.collection;
      // Always refresh dashboard stats when ANY data changes
      if (_currentPage === 'dashboard') {
        Dashboard.render();
      } else {
        // Also refresh the current page if its collection changed
        const pageRefreshMap = {
          workBoards:       () => _currentPage === 'work'         && Work.render(),
          jobs:             () => _currentPage === 'jobs'         && Jobs.render(),
          liabilities:      () => _currentPage === 'liabilities'  && Liabilities.render(),
          receivables:      () => _currentPage === 'liabilities'  && Liabilities.render(),
          payments:         () => _currentPage === 'payments'     && Payments.render(),
          expenses:         () => _currentPage === 'expenses'     && Expenses.render(),
          projects:         () => _currentPage === 'projects'     && Projects.render(),
          budgets:          () => _currentPage === 'budget'       && Budget.render(),
          recurringExpenses:() => _currentPage === 'recurring'    && Recurring.render(),
          transactions:     () => _currentPage === 'transactions' && Transactions.render(),
        };
        if (pageRefreshMap[col]) pageRefreshMap[col]();
      }
    });

    // Start with dashboard
    navigateTo('dashboard');

    // Check viewport & responsive setup
    _handleResponsive();
    window.addEventListener('resize', Utils.throttle(_handleResponsive, 200));
  }

  function _handleResponsive() {
    const sidebar = document.getElementById('sidebar');
    const topbar  = document.getElementById('topbar');
    const main    = document.getElementById('main-wrapper');
    const isMobile = window.innerWidth < 1024;

    if (isMobile) {
      if (topbar) topbar.style.left = '0';
      if (main)   main.style.marginLeft = '0';
    } else {
      const collapsed = Store.getSetting('sidebarCollapsed');
      if (topbar) topbar.style.left = collapsed ? 'var(--sidebar-collapsed-width)' : 'var(--sidebar-width)';
      if (main)   main.style.marginLeft = collapsed ? 'var(--sidebar-collapsed-width)' : 'var(--sidebar-width)';
    }
  }

  return { init, navigateTo, toggleTheme, toggleSidebar, openMobileSidebar, closeMobileSidebar, toggleNotifPanel };
})();

// ── Logout handler ────────────────────────────────────────────
async function handleLogout() {
  try {
    await fetch('/api/logout', { method: 'POST' });
  } catch(e) {}
  window.location.href = '/login';
}

// ── Start app when DOM ready ──────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  // Show user chip + logout when authenticated via server
  try {
    const me = await fetch('/api/me').then(r => r.json());
    if (me.authenticated) {
      const chip     = document.getElementById('topbar-user');
      const nameEl   = document.getElementById('topbar-username');
      const avatarEl = document.getElementById('topbar-avatar');
      if (chip)     chip.style.display   = 'flex';
      if (nameEl)   nameEl.textContent   = me.username || 'User';
      if (avatarEl) avatarEl.textContent = (me.username || 'U')[0].toUpperCase();
      // Make available globally for modules
      window._currentUser = { username: me.username, role: me.role, userId: me.userId };
    }
  } catch(e) { /* file:// mode — no server */ }

  App.init();
});
