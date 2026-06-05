/**
 * FINANCE MANAGER — SETTINGS MODULE
 * Data management, backup/restore, import, clear, preferences
 */

const Settings = (() => {

  function render() {
    const settings = Store.getSettings();
    const stats    = Store.getStorageStats();

    // Populate fields
    const currSym  = Utils.el('setting-currency-symbol');
    const dateFormatSel = Utils.el('setting-date-format');
    const currencySel   = Utils.el('setting-currency');
    const apiKeyInp     = Utils.el('setting-claude-key');

    if (currSym)      currSym.value        = settings.currencySymbol || '₨';
    if (dateFormatSel)dateFormatSel.value   = settings.dateFormat    || 'DD/MM/YYYY';
    if (currencySel)  currencySel.value     = settings.currency      || 'PKR';
    if (apiKeyInp)    apiKeyInp.value       = settings.claudeApiKey ? '••••••••••••••••' : '';
    if (apiKeyInp)    apiKeyInp.placeholder = settings.claudeApiKey ? 'Key saved — enter new to replace' : 'sk-ant-api03-...';
    const openingBalEl = Utils.el('setting-opening-balance');
    if (openingBalEl) openingBalEl.value = settings.openingBalance || '';

    // Storage stats
    Utils.setText('storage-used',   `${stats.usedKB} KB`);
    Utils.setText('storage-used-mb',`${stats.usedMB} MB`);
    Utils.setText('projects-count-stat',   Store.count('projects'));
    Utils.setText('payments-count-stat',   Store.count('payments'));
    Utils.setText('expenses-count-stat',   Store.count('expenses'));
    Utils.setText('friends-count-stat',    Store.count('friendEvents'));
    Utils.setText('liab-count-stat',       Store.count('liabilities'));
    Utils.setText('txn-count-stat',        Store.count('transactions'));
    Utils.setText('budgets-count-stat',    Store.count('budgets'));
    Utils.setText('recurring-count-stat',  Store.count('recurringExpenses'));

    // Storage bar (assume 5MB limit)
    const pct = Math.min(100, (stats.used / (5*1024*1024))*100);
    const bar = Utils.el('storage-bar');
    if (bar) bar.style.width = pct + '%';

    // Show saved active model
    const activeModelEl = Utils.el('setting-active-model');
    if (activeModelEl) {
      activeModelEl.textContent = settings.activeModel || 'auto-detect (click Test)';
    }
  }

  function saveSettings() {
    const currSym   = Utils.el('setting-currency-symbol')?.value || '₨';
    const dateFmt   = Utils.el('setting-date-format')?.value || 'DD/MM/YYYY';
    const currency  = Utils.el('setting-currency')?.value || 'PKR';

    Store.setSetting('currencySymbol', currSym);
    Store.setSetting('dateFormat', dateFmt);
    Store.setSetting('currency', currency);
    const openingBal = parseFloat(Utils.el('setting-opening-balance')?.value) || 0;
    Store.setSetting('openingBalance', openingBal);

    Notifications.success('Settings Saved', 'Your preferences have been updated');
    render();
  }

  // ── Key obfuscation (not encryption, but hides from casual snooping) ──
  function _encodeKey(key) { return btoa(key.split('').reverse().join('')); }
  function _decodeKey(encoded) { try { return atob(encoded).split('').reverse().join(''); } catch(e) { return encoded; } }

  function saveApiKey() {
    const key = Utils.el('setting-claude-key')?.value.trim();
    if (!key) { Notifications.warning('API Key', 'Please enter your Claude API key'); return; }
    if (!key.startsWith('sk-ant-')) { Notifications.warning('Invalid Key', 'Claude API keys start with sk-ant-...'); return; }
    Store.setSetting('claudeApiKey', _encodeKey(key));
    Notifications.success('API Key Saved', 'Claude AI (Haiku) is now ready to use!');
    render();
  }

  async function testApiKey() {
    const raw = Utils.el('setting-claude-key')?.value.trim();
    let key = raw && raw.startsWith('sk-ant-') ? raw : getApiKey();

    Notifications.info('Testing…', 'Checking which Claude model your key supports via server proxy');

    // Models to try (newest first — use full dated IDs for reliability)
    const MODELS = [
      'claude-haiku-4-5-20251001',
      'claude-3-5-haiku-20241022',
      'claude-3-5-sonnet-20241022',
      'claude-3-5-haiku-latest',
      'claude-3-5-sonnet-latest',
      'claude-3-haiku-20240307',
      'claude-3-opus-20240229'
    ];

    for (const model of MODELS) {
      try {
        const res = await fetch('/api/claude/test', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            apiKey: key,
            model
          })
        });

        if (res.ok) {
          // Save working model to settings
          Store.setSetting('activeModel', model);
          Notifications.success(`✓ Works! Using ${model}`, 'Model saved. AI is ready.');
          // Update the model display
          const el = Utils.el('setting-active-model');
          if (el) el.textContent = model;
          return;
        }

        let errBody = {};
        try { errBody = await res.json(); } catch(e) {}
        const msg = errBody?.error?.message || `HTTP ${res.status}`;
        console.warn(`[Settings] ${model} failed (${res.status}):`, msg);
        // Continue to next model
      } catch(err) {
        console.warn(`[Settings] ${model} network error:`, err.message);
      }
    }

    Notifications.error('All models failed', 'Your API key may be invalid, has zero balance, or is not set. Check server console for details.');
  }


  function clearApiKey() {
    Store.setSetting('claudeApiKey', '');
    const inp = Utils.el('setting-claude-key');
    if (inp) inp.value = '';
    Notifications.info('API Key Cleared', 'Claude API key removed');
    render();
  }

  function getApiKey() {
    const stored = Store.getSetting('claudeApiKey');
    if (!stored) return '';
    // If it starts with sk-ant- it's old plaintext, auto-migrate
    if (stored.startsWith('sk-ant-')) {
      Store.setSetting('claudeApiKey', _encodeKey(stored));
      return stored;
    }
    return _decodeKey(stored);
  }


  // ── Export / Backup ───────────────────────────────────────
  function exportBackup() { Exporter.exportBackup(); }

  function exportAllCSV() {
    Exporter.exportProjects('csv');
    setTimeout(()=>Exporter.exportPayments('csv'),500);
    setTimeout(()=>Exporter.exportExpenses('csv'),1000);
    setTimeout(()=>Exporter.exportTransactions('csv'),1500);
    setTimeout(()=>Exporter.exportSavedAdvice('csv'),2000);
    Notifications.info('Exporting...', 'All CSV files will download shortly');
  }

  function exportAllXLSX() {
    const projectHeaders = ['Name','Client','Total Value','Received','Remaining','Deadline','Status'];
    const projectRows = Store.getAll('projects').map(p=>[p.name,p.clientName,p.totalValue,p.amountReceived,p.totalValue-p.amountReceived,Utils.formatDate(p.deadline),p.status]);

    const paymentHeaders = ['Project','Amount','Date','Method','Reference','Notes'];
    const paymentRows = Store.getAll('payments').map(p=>[p.projectName,p.amount,Utils.formatDate(p.date),p.method,p.reference||'',p.notes||'']);

    const expHeaders = ['Title','Amount','Date','Category','Description'];
    const expRows = Store.getAll('expenses').map(e=>[e.title,e.amount,Utils.formatDate(e.date),e.category,e.description||'']);

    const txnHeaders = ['Type','Description','Amount','Date','Category'];
    const txnRows = Store.getAll('transactions').map(t=>[t.type,t.description,t.amount,Utils.formatDate(t.date),t.category||'']);

    const adviceHeaders = ['Category', 'Label/Question', 'Saved Date', 'Advice Text'];
    const adviceRows = Store.getAll('savedAdvice').map(s=>[s.category, s.question || s.label || 'Custom', Utils.formatDate(s.savedAt), s.text || '']);

    Exporter.exportXLSX(`FinanceManager_Full_${Utils.today()}`, [
      { name:'Projects',    headers:projectHeaders, rows:projectRows },
      { name:'Payments',    headers:paymentHeaders, rows:paymentRows },
      { name:'Expenses',    headers:expHeaders,     rows:expRows },
      { name:'Transactions',headers:txnHeaders,     rows:txnRows },
      { name:'Saved Advice',headers:adviceHeaders,  rows:adviceRows }
    ]);
  }

  // ── Import ────────────────────────────────────────────────
  function triggerImport(type) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = type === 'json' ? '.json' : type === 'csv' ? '.csv' : '.xlsx,.xls';
    input.onchange = e => {
      const file = e.target.files[0];
      if (!file) return;
      if (type === 'json') {
        Exporter.importJSON(file, data => {
          Notifications.confirm('Import Data', 'This will merge/overwrite existing data. Continue?', () => {
            Store.importAll(data);
            Notifications.success('Data Imported', 'Backup restored successfully');
            App.navigateTo('dashboard');
            Dashboard.render();
          }, null, false);
        });
      } else if (type === 'csv') {
        Exporter.importCSV(file, rows => {
          Notifications.info('CSV Imported', `${rows.length} rows read. Please verify data.`);
          console.log('CSV rows:', rows);
        });
      } else {
        Exporter.importXLSX(file, 0, rows => {
          Notifications.info('Excel Imported', `${rows.length} rows read from first sheet.`);
          console.log('XLSX rows:', rows);
        });
      }
    };
    input.click();
  }

  // ── Clear data ────────────────────────────────────────────
  function clearAllData() {
    Notifications.confirm('! Clear All Data', 'This will permanently delete ALL your data. This action CANNOT be undone. Are you absolutely sure?', () => {
      // Second confirmation
      Notifications.confirm('Final Warning', 'Last chance — delete everything?', () => {
        Store.clearAll();
        Notifications.success('Data Cleared', 'All data has been removed');
        App.navigateTo('dashboard');
        Dashboard.render();
        render();
      });
    });
  }

  function clearCollection(col) {
    const labels = { projects:'Projects', payments:'Payments', expenses:'Expenses', friendEvents:'Friend Events', liabilities:'Liabilities', receivables:'Receivables', transactions:'Transactions', notifications:'Notifications' };
    Notifications.confirm('Clear Collection', `Delete all ${labels[col]||col}?`, () => {
      Store.getAll(col).forEach(item => Store.remove(col, item.id));
      Notifications.success('Cleared', `All ${labels[col]||col} removed`);
      render();
    });
  }

  // ── Generate sample data ──────────────────────────────────
  function generateSampleData() {
    Notifications.confirm('Load Sample Data', 'This will add sample data to demonstrate the app. Continue?', () => {
      const today = Utils.today();
      const p1 = Store.create('projects',{ name:'E-Commerce Website', clientName:'TechStart Ltd', totalValue:250000, amountReceived:150000, startDate:'2026-01-01', deadline:'2026-07-01', status:'in-progress', notes:'React + Node.js project' });
      const p2 = Store.create('projects',{ name:'Mobile Banking App', clientName:'FinBank Corp', totalValue:500000, amountReceived:500000, startDate:'2025-10-01', deadline:'2026-03-01', status:'completed', notes:'Flutter mobile app' });
      const p3 = Store.create('projects',{ name:'HR Management System', clientName:'GlobalHR', totalValue:180000, amountReceived:0, startDate:today, deadline:'2026-09-01', status:'pending', notes:'Laravel + Vue.js' });

      Store.create('payments',{ projectId:p1.id, projectName:'E-Commerce Website', amount:100000, date:'2026-02-01', method:'Bank Transfer', reference:'PAY-001', notes:'First milestone' });
      Store.create('payments',{ projectId:p1.id, projectName:'E-Commerce Website', amount:50000,  date:'2026-04-01', method:'Online Banking', reference:'PAY-002', notes:'Second milestone' });
      Store.create('payments',{ projectId:p2.id, projectName:'Mobile Banking App', amount:500000, date:'2026-03-15', method:'Bank Transfer', reference:'PAY-003', notes:'Full payment' });

      const cats = ['Food & Dining','Transportation','Entertainment','Utilities','Shopping'];
      for (let i=0;i<8;i++) {
        Store.create('expenses',{ title:['Team Lunch','Cab Fare','Movie Night','Internet Bill','Office Supplies','Coffee','Grocery Run','Gym'][i], amount:[3500,800,2000,2500,4000,500,6000,3000][i], date:`2026-0${Math.min(i+1,5)}-${String((i%28)+1).padStart(2,'0')}`, category:cats[i%cats.length], description:'Sample expense' });
      }

      const ev = Store.create('friendEvents',{ eventName:'Lahore Trip', eventDate:'2026-05-15', description:'Weekend trip expenses', totalExpense:24000, participants:[
        { name:'Ali', amountPaid:14000, shareAmount:8000, notes:'' },
        { name:'Sara', amountPaid:5000,  shareAmount:8000, notes:'' },
        { name:'Usman', amountPaid:5000, shareAmount:8000, notes:'' }
      ]});

      Store.create('liabilities',{ personName:'Ahmed Bhai', amount:15000, date:'2026-04-01', reason:'Emergency loan', dueDate:'2026-07-01', status:'unpaid' });
      Store.create('receivables',{ personName:'Raza', amount:8000, date:'2026-03-15', reason:'Lent for bike repair', dueDate:'2026-06-15', status:'unpaid' });

      // Sample jobs
      Store.create('jobs', { title:'Senior Developer', company:'TechCorp', monthlySalary:150000, payDay:5,  startDate:'2025-01-01', isActive:true,  notes:'Primary job' });
      Store.create('jobs', { title:'Freelance Tutor',  company:'Self',     monthlySalary:30000,  payDay:15, startDate:'2025-06-01', isActive:true,  notes:'Weekend sessions' });

      // Sample work boards
      const wb1 = Store.create('workBoards', { clientName:'Ahmed Corp', tasks:[
        { id:'t1', description:'Landing page design', price:15000, done:true  },
        { id:'t2', description:'API integration',     price:25000, done:false },
        { id:'t3', description:'Admin dashboard',     price:20000, done:false }
      ], status:'open', notes:'Ongoing project', paidAt:null, paidAmount:null });
      Store.create('workBoards', { clientName:'Zara Designs', tasks:[
        { id:'t4', description:'Logo design',     price:8000,  done:true },
        { id:'t5', description:'Brand kit',       price:12000, done:true },
        { id:'t6', description:'Business cards',  price:3000,  done:true }
      ], status:'paid', notes:'Completed', paidAt:'2026-05-20', paidAmount:23000 });

      Notifications.success('Sample Data Loaded', 'App is now populated with demo data');
      Dashboard.render();
      Projects.render();
      Jobs.render();
      Work.render();
      render();
    }, null, false);
  }

  function init() { render(); }

  return { init, render, saveSettings, saveApiKey, testApiKey, clearApiKey, getApiKey, exportBackup, exportAllCSV, exportAllXLSX, triggerImport, clearAllData, clearCollection, generateSampleData };

})();
