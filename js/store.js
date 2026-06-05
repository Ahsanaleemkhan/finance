/**
 * FINANCE MANAGER — DATA STORE
 * localStorage CRUD operations with auto-save
 */

const Store = (() => {
  const PREFIX = 'finmgr_';
  const COLLECTIONS = ['projects','payments','expenses','friendEvents','liabilities','receivables','transactions','settings','notifications','jobs','workBoards','aiMessages','savedAdvice','budgets','recurringExpenses'];

  // ── Internal state cache ─────────────────────────────────
  let _data = {};
  let _saveTimers = {};
  let _serverSaveTimer = null;
  let _serverAvailable = false; // set to true once /api/data responds

  // ── Initialize: load all collections from localStorage ───
  function init() {
    // Run migration: Move any receivables stored in 'liabilities' to 'receivables'
    try {
      const liabRaw = localStorage.getItem(PREFIX + 'liabilities');
      if (liabRaw) {
        const liabilities = JSON.parse(liabRaw);
        if (Array.isArray(liabilities)) {
          const receivablesToMove = liabilities.filter(l => l.type === 'receivable');
          if (receivablesToMove.length > 0) {
            const remainingLiabilities = liabilities.filter(l => l.type !== 'receivable');
            const recRaw = localStorage.getItem(PREFIX + 'receivables');
            const existingReceivables = recRaw ? JSON.parse(recRaw) : [];
            
            const updatedReceivables = [...existingReceivables, ...receivablesToMove];
            
            localStorage.setItem(PREFIX + 'liabilities', JSON.stringify(remainingLiabilities));
            localStorage.setItem(PREFIX + 'receivables', JSON.stringify(updatedReceivables));
            console.log(`[Store Migration] Moved ${receivablesToMove.length} receivables from liabilities to receivables collection.`);
          }
        }
      }
    } catch(e) {
      console.error('[Store Migration] Failed:', e);
    }

    // Run Recovery: SAFE — only reconstruct records whose transaction has a relatedId
    // AND no record with that exact id exists. This prevents deleted items from coming back.
    try {
      const txRaw = localStorage.getItem(PREFIX + 'transactions');
      if (txRaw) {
        const txns = JSON.parse(txRaw);
        if (Array.isArray(txns)) {
          let liabilities = JSON.parse(localStorage.getItem(PREFIX + 'liabilities') || '[]');
          let receivables = JSON.parse(localStorage.getItem(PREFIX + 'receivables') || '[]');
          let storeChanged = false;

          // Build ID sets for fast lookup
          const liabIds = new Set(liabilities.map(l => l.id));
          const recIds  = new Set(receivables.map(r => r.id));

          txns.forEach(tx => {
            // CRITICAL: Only recover if transaction has a relatedId.
            // If relatedId is missing, we cannot safely recover — skip it.
            if (!tx.relatedId) return;

            if (tx.type === 'liability' && !liabIds.has(tx.relatedId)) {
              let name = tx.description.split(' — ')[0];
              if (name.startsWith('Owe: ')) name = name.substring(5);
              if (!name || name === 'undefined') name = 'Unknown';
              const newLiab = {
                id: tx.relatedId,
                personName: name,
                amount: tx.amount,
                date: tx.date,
                reason: tx.description.includes(' — ') ? tx.description.split(' — ')[1] : '',
                dueDate: '',
                status: 'unpaid',
                type: 'owe',
                createdAt: tx.createdAt || new Date().toISOString(),
                updatedAt: new Date().toISOString()
              };
              liabilities.push(newLiab);
              liabIds.add(tx.relatedId);
              storeChanged = true;
            } else if (tx.type === 'receivable' && !recIds.has(tx.relatedId)) {
              let name = tx.description.split(' — ')[0];
              if (name.startsWith('Receivable: ')) name = name.substring(12);
              if (!name || name === 'undefined') name = 'Unknown';
              const newRec = {
                id: tx.relatedId,
                personName: name,
                amount: tx.amount,
                date: tx.date,
                reason: tx.description.includes(' — ') ? tx.description.split(' — ')[1] : '',
                dueDate: '',
                status: 'unpaid',
                type: 'receivable',
                createdAt: tx.createdAt || new Date().toISOString(),
                updatedAt: new Date().toISOString()
              };
              receivables.push(newRec);
              recIds.add(tx.relatedId);
              storeChanged = true;
            }
          });

          if (storeChanged) {
            localStorage.setItem(PREFIX + 'liabilities', JSON.stringify(liabilities));
            localStorage.setItem(PREFIX + 'receivables', JSON.stringify(receivables));
            console.log('[Store Recovery] Safely reconstructed missing records from transactions.');
          }
        }
      }
    } catch(e) {
      console.error('[Store Recovery] Failed:', e);
    }

    // One-time cleanup: remove orphan liability/receivable transactions with no relatedId
    // These are ghost entries that caused deleted records to keep coming back on refresh.
    try {
      const alreadyCleaned = localStorage.getItem(PREFIX + 'orphanTxCleanedV2');
      if (!alreadyCleaned) {
        const txRaw = localStorage.getItem(PREFIX + 'transactions');
        if (txRaw) {
          const txns = JSON.parse(txRaw);
          if (Array.isArray(txns)) {
            const cleaned = txns.filter(tx => {
              // Keep all non liability/receivable transactions
              if (tx.type !== 'liability' && tx.type !== 'receivable') return true;
              // Keep only if it has a valid relatedId
              return !!tx.relatedId;
            });
            if (cleaned.length !== txns.length) {
              localStorage.setItem(PREFIX + 'transactions', JSON.stringify(cleaned));
              console.log(`[Store Cleanup] Removed ${txns.length - cleaned.length} orphan transactions without relatedId.`);
            }
            localStorage.setItem(PREFIX + 'orphanTxCleanedV2', '1');
          }
        }
      }
    } catch(e) {
      console.error('[Store Cleanup] Failed:', e);
    }

    COLLECTIONS.forEach(col => {
      const raw = localStorage.getItem(PREFIX + col);
      _data[col] = raw ? JSON.parse(raw) : _getDefaults(col);
    });
    console.log('[Store] Initialized');
    return _data;
  }

  // ── Defaults for each collection ─────────────────────────
  function _getDefaults(col) {
    const defaults = {
      settings: {
        theme: 'dark',
        currency: 'PKR',
        currencySymbol: '₨',
        dateFormat: 'DD/MM/YYYY',
        sidebarCollapsed: false,
        autoSave: true
      }
    };
    return defaults[col] || [];
  }

  // ── Save a collection to localStorage ────────────────────
  function _save(collection) {
    try {
      localStorage.setItem(PREFIX + collection, JSON.stringify(_data[collection]));
    } catch(e) {
      console.error('[Store] Save failed:', e);
      if (e.name === 'QuotaExceededError') {
        window.dispatchEvent(new CustomEvent('store:quota-exceeded'));
      }
    }
  }

  // ── Auto-save with debounce ───────────────────────────────
  function _autoSave(collection) {
    if (_saveTimers[collection]) clearTimeout(_saveTimers[collection]);
    _saveTimers[collection] = setTimeout(() => {
      _save(collection);
      delete _saveTimers[collection];
      // Also push to server JSON file (debounced 800ms)
      _schedulePushToServer();
    }, 300);
  }

  // ── Schedule a debounced push to server ───────────────────
  function _schedulePushToServer() {
    if (!_serverAvailable) return;
    if (_serverSaveTimer) clearTimeout(_serverSaveTimer);
    _serverSaveTimer = setTimeout(_pushToServer, 800);
  }

  // ── Push ALL data to server JSON file ─────────────────────
  function _pushToServer() {
    if (!_serverAvailable) return;
    const payload = {};
    COLLECTIONS.forEach(col => { payload[col] = _data[col]; });
    fetch('/api/data', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(payload)
    })
    .then(r => r.json())
    .then(r => { if (!r.ok) console.warn('[Store] Server save returned error:', r); })
    .catch(e => console.warn('[Store] Server push failed:', e.message));
  }

  // ── Load all data from server JSON file ───────────────────
  // Called once on app start BEFORE App.init(). 
  // Server data wins over localStorage (source of truth).
  async function loadFromServer() {
    try {
      const res = await fetch('/api/data');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const serverData = await res.json();
      _serverAvailable = true;

      // Check if server file has any real data
      const hasData = COLLECTIONS.some(col =>
        Array.isArray(serverData[col]) ? serverData[col].length > 0 :
        (serverData[col] && typeof serverData[col] === 'object' && Object.keys(serverData[col]).length > 0)
      );

      if (hasData) {
        // Server has data — use it (overrides localStorage)
        COLLECTIONS.forEach(col => {
          if (serverData[col] !== undefined) {
            _data[col] = serverData[col];
            try { localStorage.setItem(PREFIX + col, JSON.stringify(_data[col])); } catch(e) {}
          }
        });
        console.log('[Store] ✅ Loaded data from finance-data.json');
      } else {
        // First run or empty file — migrate localStorage data to server
        _pushToServer();
        console.log('[Store] 📤 First run: migrated localStorage data to finance-data.json');
      }
      return true;
    } catch(e) {
      console.warn('[Store] Server not available, using localStorage:', e.message);
      _serverAvailable = false;
      return false;
    }
  }

  // ── Generate UUID ─────────────────────────────────────────
  function generateId() {
    return 'id_' + Date.now() + '_' + Math.random().toString(36).substr(2,9);
  }

  // ── Get entire collection ─────────────────────────────────
  function getAll(collection) {
    return [...(_data[collection] || [])];
  }

  // ── Get by ID ─────────────────────────────────────────────
  function getById(collection, id) {
    return (_data[collection] || []).find(item => item.id === id) || null;
  }

  // ── Query with filters ────────────────────────────────────
  function query(collection, filters = {}) {
    let results = getAll(collection);
    Object.entries(filters).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '') {
        results = results.filter(item => {
          if (typeof val === 'string') return String(item[key]).toLowerCase().includes(val.toLowerCase());
          return item[key] === val;
        });
      }
    });
    return results;
  }

  // ── Create ────────────────────────────────────────────────
  function create(collection, data) {
    if (!_data[collection]) _data[collection] = [];
    const record = {
      ...data,
      id: data.id || generateId(),
      createdAt: data.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    _data[collection].push(record);
    _autoSave(collection);
    window.dispatchEvent(new CustomEvent('store:changed', { detail: { collection, action: 'create', record } }));
    return record;
  }

  // ── Update ────────────────────────────────────────────────
  function update(collection, id, data) {
    const idx = (_data[collection] || []).findIndex(item => item.id === id);
    if (idx === -1) return null;
    const record = { ..._data[collection][idx], ...data, id, updatedAt: new Date().toISOString() };
    _data[collection][idx] = record;
    _autoSave(collection);
    window.dispatchEvent(new CustomEvent('store:changed', { detail: { collection, action: 'update', record } }));
    return record;
  }

  // ── Delete ────────────────────────────────────────────────
  function remove(collection, id) {
    const idx = (_data[collection] || []).findIndex(item => item.id === id);
    if (idx === -1) return false;
    const [record] = _data[collection].splice(idx, 1);
    _autoSave(collection);

    // If deleting a record that has related transactions, clean those up too
    if (collection !== 'transactions') {
      const txs = _data.transactions || [];
      const beforeLen = txs.length;
      _data.transactions = txs.filter(tx => !(tx.relatedId === id && tx.relatedCollection === collection));
      if (_data.transactions.length !== beforeLen) {
        _autoSave('transactions');
      }
    }

    window.dispatchEvent(new CustomEvent('store:changed', { detail: { collection, action: 'delete', record } }));
    return true;
  }

  // ── Bulk delete ───────────────────────────────────────────
  function bulkRemove(collection, ids) {
    _data[collection] = (_data[collection] || []).filter(item => !ids.includes(item.id));
    _save(collection);

    // Clean up related transactions in bulk
    if (collection !== 'transactions') {
      const txs = _data.transactions || [];
      const beforeLen = txs.length;
      _data.transactions = txs.filter(tx => !(ids.includes(tx.relatedId) && tx.relatedCollection === collection));
      if (_data.transactions.length !== beforeLen) {
        _save('transactions');
      }
    }

    window.dispatchEvent(new CustomEvent('store:changed', { detail: { collection, action: 'bulkDelete' } }));
  }

  // ── Settings (object, not array) ─────────────────────────
  function getSetting(key) {
    return _data.settings?.[key];
  }

  function setSetting(key, value) {
    if (!_data.settings) _data.settings = _getDefaults('settings');
    _data.settings[key] = value;
    _save('settings');
  }

  function getSettings() {
    return { ...(_data.settings || _getDefaults('settings')) };
  }

  // ── Export all data ───────────────────────────────────────
  function exportAll() {
    return JSON.parse(JSON.stringify(_data));
  }

  // ── Import / restore data ─────────────────────────────────
  function importAll(backup) {
    Object.entries(backup).forEach(([col, val]) => {
      _data[col] = val;
      _save(col);
    });
    window.dispatchEvent(new CustomEvent('store:restored'));
  }

  // ── Clear all data ────────────────────────────────────────
  function clearAll() {
    COLLECTIONS.forEach(col => {
      _data[col] = _getDefaults(col);
      localStorage.removeItem(PREFIX + col);
    });
    _pushToServer(); // Sync cleared state to JSON file too
    window.dispatchEvent(new CustomEvent('store:cleared'));
  }

  // ── Get count ─────────────────────────────────────────────
  function count(collection, filters = {}) {
    return query(collection, filters).length;
  }

  // ── Sum a field ───────────────────────────────────────────
  function sum(collection, field, filters = {}) {
    return query(collection, filters).reduce((acc, item) => acc + (parseFloat(item[field]) || 0), 0);
  }

  // ── Add a transaction log entry ───────────────────────────
  function addTransaction(txData) {
    return create('transactions', {
      type: txData.type,
      category: txData.category || '',
      description: txData.description || '',
      amount: txData.amount || 0,
      date: txData.date || new Date().toISOString().split('T')[0],
      reference: txData.reference || '',
      relatedId: txData.relatedId || null,
      relatedCollection: txData.relatedCollection || null,
      isCredit: txData.isCredit || false
    });
  }

  // ── Notification management ───────────────────────────────
  function addNotification(notif) {
    return create('notifications', {
      title: notif.title,
      message: notif.message,
      type: notif.type || 'info', // info, success, warning, danger
      link: notif.link || null,
      read: false
    });
  }

  function markNotificationRead(id) {
    return update('notifications', id, { read: true });
  }

  function getUnreadNotifications() {
    return query('notifications', { read: false });
  }

  // ── Persistence size stats ────────────────────────────────
  function getStorageStats() {
    let total = 0;
    COLLECTIONS.forEach(col => {
      const item = localStorage.getItem(PREFIX + col);
      if (item) total += item.length;
    });
    return {
      used: total,
      usedKB: (total / 1024).toFixed(1),
      usedMB: (total / 1024 / 1024).toFixed(2)
    };
  }

  // ── Exposed API ───────────────────────────────────────────
  return {
    init,
    loadFromServer,
    generateId,
    getAll,
    getById,
    query,
    create,
    update,
    remove,
    bulkRemove,
    getSetting,
    setSetting,
    getSettings,
    exportAll,
    importAll,
    clearAll,
    count,
    sum,
    addTransaction,
    addNotification,
    markNotificationRead,
    getUnreadNotifications,
    getStorageStats
  };
})();
