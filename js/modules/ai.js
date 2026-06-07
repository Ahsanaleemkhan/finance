/**
 * FINANCE MANAGER — AI ASSISTANT MODULE
 * Claude API integration — floating chat panel with full data access
 * Supports multi-action responses, token-controlled context, markdown rendering
 */

const AI = (() => {
  const FALLBACK_MODELS = [
    'claude-haiku-4-5-20251001',
    'claude-3-5-haiku-20241022',
    'claude-3-5-sonnet-20241022',
    'claude-3-haiku-20240307'
  ];
  const API_URL    = 'https://api.anthropic.com/v1/messages';
  const MAX_TOKENS = 700;          // enough for JSON + natural reply
  const MAX_HISTORY= 6;            // message pairs kept in context (controls token burn)

  let _messages = [];
  let _isOpen   = false;
  let _isTyping = false;

  // ── Init ─────────────────────────────────────────────────
  function init() {
    _messages = [];
    _injectPanel();
    _bindEvents();
  }

  // ── Build LEAN financial context (minimise token burn) ────
  function _buildContext() {
    const projects    = Store.getAll('projects');
    const expenses    = Store.getAll('expenses');
    const liabilities = Store.getAll('liabilities');
    const receivables = Store.getAll('receivables');
    const jobs        = Store.getAll('jobs');
    const workBoards  = Store.getAll('workBoards');
    const sym         = Store.getSetting('currencySymbol') || '₨';

    const totalReceived    = Store.getAll('payments').reduce((s,p)=>s+(parseFloat(p.amount)||0),0);
    const totalProjectVal  = projects.reduce((s,p)=>s+(parseFloat(p.totalValue)||0),0);
    const totalExpenses    = expenses.reduce((s,e)=>s+(parseFloat(e.amount)||0),0);
    const totalOwed        = liabilities.filter(l=>l.status!=='paid').reduce((s,l)=>s+(parseFloat(l.amount)||0),0);
    const totalReceivables = receivables.filter(r=>r.status!=='paid').reduce((s,r)=>s+(parseFloat(r.amount)||0),0);
    const monthlyNetSalary = jobs.filter(j=>j.isActive!==false).reduce((s,j)=>{
      const g=parseFloat(j.monthlySalary)||0, net=parseFloat(j.netSalary)||g; return s+net;
    },0);

    // Top 3 expense categories (compact)
    const cats = {};
    expenses.forEach(e=>{ cats[e.category]=(cats[e.category]||0)+(parseFloat(e.amount)||0); });
    const topCats = Object.entries(cats).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([c,v])=>`${c}:${sym}${Math.round(v)}`).join(', ');

    // Active projects (names only — keep brief)
    const activeProjs = projects.filter(p=>p.status==='in-progress'||p.status==='pending')
      .slice(0,5).map(p=>`${p.name}(${sym}${Math.round((parseFloat(p.totalValue)||0)-(parseFloat(p.amountReceived)||0))} pending)`).join(', ');

    // Active jobs (names only)
    const activeJobs = jobs.filter(j=>j.isActive!==false).slice(0,4)
      .map(j=>`${j.title}@${j.company||'?'}:${sym}${Math.round(parseFloat(j.netSalary)||parseFloat(j.monthlySalary)||0)}/mo`).join(', ');

    return `You are a financial assistant for FinanceManager. TODAY: ${Utils.today()}. Currency: ${sym}.

FINANCIAL SNAPSHOT:
- Projects: ${projects.length} total | Value ${sym}${Math.round(totalProjectVal)} | Received ${sym}${Math.round(totalReceived)} | Pending ${sym}${Math.round(totalProjectVal-totalReceived)}
- Expenses: ${sym}${Math.round(totalExpenses)} total | Top: ${topCats||'none'}
- I Owe: ${sym}${Math.round(totalOwed)} | Owed to me: ${sym}${Math.round(totalReceivables)}
- Salary: ${sym}${Math.round(monthlyNetSalary)}/month net
- Active projects: ${activeProjs||'none'}
- Active jobs: ${activeJobs||'none'}
- Open work boards: ${workBoards.filter(b=>b.status==='open').length}

AVAILABLE ACTIONS — return as "actions" array (can have MULTIPLE):
- add_expense: {title,amount,category,date?,description?}
  Categories: ${Utils.EXPENSE_CATEGORIES.slice(0,10).join(',')}
- add_payment: {projectName,amount,date?,method?,notes?}  ← for project income received
- add_liability: {personName,amount,type("owe"|"receivable"),reason?,dueDate?}  ← owe=you owe them, receivable=they owe you
- add_project: {name,clientName,totalValue,amountReceived?,startDate?,deadline?,status?}
- add_job: {title,company?,monthlySalary,payDay?,taxDeduction?,otherDeductions?}
- add_work_board: {clientName,tasks?:[{description,price}]}
- none: just chat / advice

CRITICAL — respond ONLY with this exact JSON (no markdown, no code fences, no extra text):
{"message":"your reply here","actions":[{"action":"add_expense","data":{...}}]}

Rules:
- "message" must be plain text (no markdown symbols like ** or ##)
- If nothing to save, use "actions":[] or [{"action":"none","data":{}}]
- For compound statements ("I spent 500 on food AND earned 10000"), include ALL in "actions" array
- Confirm what you did in "message" naturally (e.g. "Done! Logged your grocery expense and recorded the payment.")
- amounts are always numbers (not strings)
- date always YYYY-MM-DD format`;
  }

  // ── API key helper ────────────────────────────────────────
  function _getApiKey() {
    try {
      const s = JSON.parse(localStorage.getItem('finmgr_settings') || '{}');
      const raw = s.claudeApiKey || '';
      if (!raw) return '';
      if (raw.startsWith('sk-ant-')) return raw;
      return atob(raw).split('').reverse().join('');
    } catch(e) { return ''; }
  }

  function _getModel() {
    try {
      const s = JSON.parse(localStorage.getItem('finmgr_settings') || '{}');
      return s.activeModel || FALLBACK_MODELS[0];
    } catch(e) { return FALLBACK_MODELS[0]; }
  }

  // ── Parse Claude's response robustly ─────────────────────
  function _parseResponse(raw) {
    let text = raw?.content?.[0]?.text || '';

    // Strip markdown code fences if Claude wraps it
    text = text.replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'').trim();

    // Extract outermost {...} JSON block
    const start = text.indexOf('{');
    const end   = text.lastIndexOf('}');
    if (start === -1 || end === -1) {
      return { message: text || 'Sorry, I could not understand that. Try again.', actions: [] };
    }

    try {
      const parsed = JSON.parse(text.slice(start, end + 1));

      // Normalise: support legacy single "action" field AND new "actions" array
      if (!parsed.actions) {
        if (parsed.action && parsed.action !== 'none') {
          parsed.actions = [{ action: parsed.action, data: parsed.data || {} }];
        } else {
          parsed.actions = [];
        }
      }

      // Filter out none-actions
      parsed.actions = (parsed.actions || []).filter(a => a.action && a.action !== 'none');

      return { message: parsed.message || '', actions: parsed.actions };
    } catch(e) {
      console.warn('[AI] JSON parse failed, raw text:', text.slice(0, 200));
      // Last resort: return as plain message
      return { message: text, actions: [] };
    }
  }

  // ── Proxy call ────────────────────────────────────────────
  async function _callProxy(body) {
    const res  = await fetch('/api/claude', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body) });
    const data = await res.json();
    if (res.status === 400 && data?.error?.type === 'no_key') throw new Error('no_server_key');
    // 401 = session expired — fall through to direct browser call
    if (res.status === 401) throw new Error('session_expired');
    if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);
    return _parseResponse(data);
  }

  // ── Direct browser call ───────────────────────────────────
  async function _callDirect(body) {
    const apiKey = _getApiKey();
    if (!apiKey) return {
      message: 'Session expired and no browser key found. Please sign out and sign back in — the server key will work again after re-login.',
      actions: []
    };
    const res  = await fetch(API_URL, {
      method:  'POST',
      headers: {
        'Content-Type':      'application/json',
        'x-api-key':         apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      let err = {};
      try { err = await res.json(); } catch(e) {}
      throw new Error(err?.error?.message || `HTTP ${res.status}`);
    }
    return _parseResponse(await res.json());
  }

  // ── Main call with model fallback ─────────────────────────
  async function _callClaude(userMessage) {
    const system  = _buildContext();
    const history = _messages.slice(-MAX_HISTORY).map(m => ({ role: m.role, content: m.content }));
    history.push({ role: 'user', content: userMessage });

    const savedModel = _getModel();
    const models     = [savedModel, ...FALLBACK_MODELS.filter(m => m !== savedModel)];

    // Try proxy first
    let useDirect = false;
    for (const model of models) {
      const body = { model, max_tokens: MAX_TOKENS, system, messages: history };
      try {
        return await _callProxy(body);
      } catch(err) {
        // No server key, network error, or session expired → try direct browser call
        if (
          err.message === 'no_server_key'  ||
          err.message === 'session_expired' ||
          err.message?.includes('Failed to fetch') ||
          err.message?.includes('NetworkError')
        ) {
          useDirect = true; break;
        }
        if (err.message?.toLowerCase().includes('model')) { continue; }
        return { message: `Claude error: ${err.message}`, actions: [] };
      }
    }

    if (!useDirect) return { message: 'Request failed. Please refresh and try again.', actions: [] };

    // Direct API fallback
    for (const model of models) {
      const body = { model, max_tokens: MAX_TOKENS, system, messages: history };
      try {
        return await _callDirect(body);
      } catch(err) {
        if (err.message?.toLowerCase().includes('model')) { continue; }
        return { message: `API error: ${err.message}`, actions: [] };
      }
    }
    return { message: 'All models failed. Please test your API key in Settings.', actions: [] };
  }

  // ── Execute ONE action — returns result chip or null ──────
  function _executeOne(action, data) {
    try {
      switch(action) {

        case 'add_expense': {
          if (!data.amount || parseFloat(data.amount) <= 0) return { label:'Skipped', detail:'Expense had no amount', color:'var(--warning-400)', ok:false };
          const cat = data.category || 'Miscellaneous';
          const exp = Store.create('expenses', {
            title:       String(data.title || 'Expense').trim(),
            amount:      parseFloat(data.amount),
            category:    cat,
            date:        data.date || Utils.today(),
            description: data.description || ''
          });
          Store.addTransaction({
            type: 'expense', category: cat,
            description: exp.title, amount: exp.amount,
            date: exp.date, isCredit: false,
            relatedId: exp.id, relatedCollection: 'expenses'
          });
          return { label:'Expense Added', detail:`${exp.title} — ${Utils.formatCurrency(exp.amount)}`, color:'var(--danger-400)', ok:true };
        }

        case 'add_payment': {
          if (!data.amount || parseFloat(data.amount) <= 0) return { label:'Skipped', detail:'Payment had no amount', color:'var(--warning-400)', ok:false };
          const amount   = parseFloat(data.amount);
          const projects = Store.getAll('projects');
          const needle   = (data.projectName || '').toLowerCase();
          let proj = projects.find(p =>
            needle && (
              p.name?.toLowerCase().includes(needle) ||
              needle.includes(p.name?.toLowerCase() || '')
            )
          );
          if (!proj) proj = projects[0]; // fallback to first project

          if (!proj) {
            // No projects at all — auto-create a generic one
            proj = Store.create('projects', {
              name: data.projectName || 'General',
              clientName: '', totalValue: amount,
              amountReceived: 0, status: 'in-progress',
              startDate: Utils.today()
            });
          }

          const pay = Store.create('payments', {
            projectId:   proj.id,
            projectName: proj.name,
            amount, date: data.date || Utils.today(),
            method: data.method || 'Cash',
            notes:  data.notes || ''
          });
          // Recalculate project received total
          const newTotal = Store.getAll('payments')
            .filter(p => p.projectId === proj.id)
            .reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
          Store.update('projects', proj.id, { amountReceived: newTotal });
          Store.addTransaction({
            type: 'payment', category: 'Income',
            description: `Payment: ${proj.name}`,
            amount, date: pay.date, isCredit: true,
            relatedId: pay.id, relatedCollection: 'payments'
          });
          return { label:'Payment Recorded', detail:`${Utils.formatCurrency(amount)} for ${proj.name}`, color:'var(--success-400)', ok:true };
        }

        case 'add_liability': {
          if (!data.amount || parseFloat(data.amount) <= 0) return { label:'Skipped', detail:'No amount', color:'var(--warning-400)', ok:false };
          const rawType  = String(data.type || data.typeOfLiability || 'owe').toLowerCase();
          const isOwe    = !['receivable','receivables','owe_me','owed','they owe','owed to me'].includes(rawType);
          const col      = isOwe ? 'liabilities' : 'receivables';
          const name     = String(data.personName || data.name || data.person || 'Unknown').trim();
          const amount   = parseFloat(data.amount);
          const liabDate = data.date || Utils.today();

          const rec = Store.create(col, {
            personName: name, amount, type: isOwe ? 'owe' : 'receivable',
            reason: data.reason || data.description || '',
            dueDate: data.dueDate || data.due_date || '',
            date: liabDate, status: 'unpaid'
          });
          Store.addTransaction({
            type: isOwe ? 'liability' : 'receivable',
            description: `${isOwe?'Owe':'Receivable'}: ${name}${rec.reason?' — '+rec.reason:''}`,
            amount, date: liabDate, isCredit: !isOwe,
            relatedId: rec.id, relatedCollection: col
          });
          return {
            label: isOwe ? 'Liability Added' : 'Receivable Added',
            detail: `${Utils.formatCurrency(amount)} — ${name}`,
            color: 'var(--warning-400)', ok: true
          };
        }

        case 'add_project': {
          const value    = parseFloat(data.totalValue) || 0;
          const received = parseFloat(data.amountReceived) || 0;
          const proj = Store.create('projects', {
            name:           String(data.name || 'New Project').trim(),
            clientName:     data.clientName || '',
            totalValue:     value,
            amountReceived: received,
            startDate:      data.startDate || Utils.today(),
            deadline:       data.deadline || '',
            status:         data.status || (received > 0 ? 'in-progress' : 'pending'),
            notes:          data.notes || ''
          });
          if (received > 0) {
            const pay = Store.create('payments', {
              projectId: proj.id, projectName: proj.name,
              amount: received, date: Utils.today(),
              method: 'Cash', notes: 'Initial payment (via AI)'
            });
            Store.addTransaction({
              type: 'payment', category: 'Income',
              description: `Payment: ${proj.name}`,
              amount: received, date: Utils.today(), isCredit: true,
              relatedId: pay.id, relatedCollection: 'payments'
            });
          }
          return {
            label: 'Project Created',
            detail: `${proj.name} — ${Utils.formatCurrency(value)}${received?` (${Utils.formatCurrency(received)} received)`:''}`,
            color: 'var(--primary-400)', ok: true
          };
        }

        case 'add_job': {
          if (!data.monthlySalary || parseFloat(data.monthlySalary) <= 0) return { label:'Skipped', detail:'No salary', color:'var(--warning-400)', ok:false };
          const gross = parseFloat(data.monthlySalary);
          const tax   = parseFloat(data.taxDeduction) || 0;
          const other = parseFloat(data.otherDeductions) || 0;
          const net   = Math.max(0, gross - tax - other);
          Store.create('jobs', {
            title:          String(data.title || 'New Job').trim(),
            company:        data.company || '',
            monthlySalary:  gross, taxDeduction: tax,
            otherDeductions: other, netSalary: net,
            payDay:         parseInt(data.payDay) || 1,
            startDate:      Utils.today(), isActive: true
          });
          return { label:'Job Added', detail:`${data.title} — ${Utils.formatCurrency(net)}/mo net`, color:'var(--success-400)', ok:true };
        }

        case 'add_work_board': {
          const tasks = (data.tasks || []).map(t => ({
            id:          Utils.generateRef('T'),
            description: t.description || 'Task',
            price:       parseFloat(t.price) || 0,
            done:        false
          }));
          Store.create('workBoards', {
            clientName: String(data.clientName || 'Client').trim(),
            tasks, status: 'open', notes: '',
            paidAt: null, paidAmount: null
          });
          return {
            label: 'Work Board Created',
            detail: `${data.clientName} — ${tasks.length} task${tasks.length!==1?'s':''}`,
            color: 'var(--accent-400)', ok: true
          };
        }

        default: return null;
      }
    } catch(err) {
      console.error('[AI] Action failed:', action, err);
      return { label:'Action failed', detail: err.message, color:'var(--danger-400)', ok:false };
    }
  }

  // ── Execute ALL actions in response ───────────────────────
  function _executeActions(actions) {
    if (!actions?.length) return [];
    const results = [];
    actions.forEach(({ action, data }) => {
      if (!action || action === 'none') return;
      const result = _executeOne(action, data || {});
      if (result) results.push(result);
    });
    return results;
  }

  // ── Send message ──────────────────────────────────────────
  async function sendMessage(content) {
    if (!content?.trim() || _isTyping) return;
    _isTyping = true;

    const userText = content.trim();
    _messages.push({ role: 'user', content: userText, timestamp: new Date().toISOString() });
    _appendBubble('user', userText);
    _clearInput();
    _showTyping();

    const response = await _callClaude(userText);
    _hideTyping();

    // Execute ALL actions
    const results = _executeActions(response.actions);

    // Persist (keep last MAX_HISTORY * 2 messages)
    _messages.push({ role: 'assistant', content: response.message, timestamp: new Date().toISOString(), results });
    localStorage.setItem('finmgr_aiMessages_v2', JSON.stringify(_messages.slice(-(MAX_HISTORY * 2))));

    _appendBubble('assistant', response.message, results);
    _isTyping = false;

    // Re-render relevant pages if data changed
    if (results.some(r => r.ok)) {
      setTimeout(_refreshCurrentPage, 350);
      setTimeout(() => { if (typeof Dashboard !== 'undefined') Dashboard.render(); }, 400);
    }
  }

  function _refreshCurrentPage() {
    const page = document.querySelector('.nav-item.active')?.dataset?.page;
    const map  = {
      dashboard:'Dashboard', projects:'Projects', payments:'Payments',
      expenses:'Expenses',   friends:'Friends',   liabilities:'Liabilities',
      transactions:'Transactions', reports:'Reports', calendar:'Calendar',
      jobs:'Jobs', work:'Work', budget:'Budget', recurring:'Recurring'
    };
    const mod = map[page];
    if (mod && typeof window[mod] !== 'undefined') {
      try { window[mod].render(); } catch(e) {}
    }
  }

  // ── Quick prompts ─────────────────────────────────────────
  function quickPrompt(text) {
    const inp = document.getElementById('ai-input');
    if (inp) inp.value = text;
    sendMessage(text);
  }

  // ── Render markdown-lite (safe subset) ───────────────────
  function _renderMarkdown(text) {
    if (!text) return '';
    return String(text)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;') // escape HTML first
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')                 // **bold**
      .replace(/\*(.+?)\*/g,     '<em>$1</em>')                         // *italic*
      .replace(/`(.+?)`/g,       '<code style="background:rgba(255,255,255,0.1);padding:1px 4px;border-radius:3px;font-size:.85em">$1</code>') // `code`
      .replace(/^[-•]\s(.+)/gm,  '<span style="display:block;padding-left:10px">• $1</span>')  // bullets
      .replace(/\n/g, '<br>');
  }

  // ── Append bubble ─────────────────────────────────────────
  function _appendBubble(role, text, results = []) {
    const list = document.getElementById('ai-messages');
    if (!list) return;

    const div = document.createElement('div');
    div.className = `ai-bubble ai-bubble-${role}`;

    // Build action chips
    const chips = (results || []).map(r => `
      <div class="ai-action-chip" style="background:${r.color}18;border:1px solid ${r.color}40;color:${r.color};margin-top:5px">
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
        <strong>${r.label}:</strong> ${r.detail}
      </div>`).join('');

    if (role === 'assistant') {
      div.innerHTML = `
        <div class="ai-avatar">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 2a2 2 0 0 1 2 2c0 .74-.4 1.39-1 1.73V7h1a7 7 0 0 1 7 7h1a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-1v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1H2a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h1a7 7 0 0 1 7-7h1V5.73c-.6-.34-1-.99-1-1.73a2 2 0 0 1 2-2z"/>
            <circle cx="9" cy="13" r="1"/><circle cx="15" cy="13" r="1"/>
          </svg>
        </div>
        <div class="ai-bubble-content">
          <div class="ai-bubble-text">${_renderMarkdown(text)}</div>
          ${chips}
        </div>`;
    } else {
      div.innerHTML = `
        <div class="ai-bubble-content">
          <div class="ai-bubble-text">${_renderMarkdown(text)}</div>
        </div>`;
    }

    list.appendChild(div);
    list.scrollTop = list.scrollHeight;
  }

  // ── Typing indicator ──────────────────────────────────────
  function _showTyping() {
    const list = document.getElementById('ai-messages');
    if (!list) return;
    const div = document.createElement('div');
    div.className = 'ai-bubble ai-bubble-assistant';
    div.id = 'ai-typing';
    div.innerHTML = `
      <div class="ai-avatar">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 2a2 2 0 0 1 2 2c0 .74-.4 1.39-1 1.73V7h1a7 7 0 0 1 7 7h1a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-1v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1H2a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h1a7 7 0 0 1 7-7h1V5.73c-.6-.34-1-.99-1-1.73a2 2 0 0 1 2-2z"/>
        </svg>
      </div>
      <div class="ai-bubble-content">
        <div class="ai-typing-indicator"><span></span><span></span><span></span></div>
      </div>`;
    list.appendChild(div);
    list.scrollTop = list.scrollHeight;
  }

  function _hideTyping() { document.getElementById('ai-typing')?.remove(); }

  function _clearInput() {
    const inp = document.getElementById('ai-input');
    if (inp) { inp.value = ''; inp.style.height = 'auto'; }
  }

  function _clearChat() {
    _messages = [];
    localStorage.removeItem('finmgr_aiMessages_v2');
    const list = document.getElementById('ai-messages');
    if (list) list.innerHTML = '';
    _appendBubble('assistant', 'Chat cleared! How can I help you with your finances?');
  }

  // ── Panel HTML ────────────────────────────────────────────
  function _injectPanel() {
    if (document.getElementById('ai-panel')) return;

    // Load saved messages
    try {
      const saved = localStorage.getItem('finmgr_aiMessages_v2');
      if (saved) _messages = JSON.parse(saved);
    } catch(e) { _messages = []; }

    const el = document.createElement('div');
    el.innerHTML = `
      <button class="ai-fab" id="ai-fab" onclick="AI.toggle()" title="AI Assistant">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
          <path d="M8 10h.01M12 10h.01M16 10h.01" stroke-width="3"/>
        </svg>
        <span class="ai-fab-label">AI</span>
      </button>

      <div class="ai-panel" id="ai-panel">
        <div class="ai-panel-header">
          <div style="display:flex;align-items:center;gap:var(--space-3)">
            <div class="ai-avatar ai-avatar-lg">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 2a2 2 0 0 1 2 2c0 .74-.4 1.39-1 1.73V7h1a7 7 0 0 1 7 7h1a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-1v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1H2a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h1a7 7 0 0 1 7-7h1V5.73c-.6-.34-1-.99-1-1.73a2 2 0 0 1 2-2z"/>
                <circle cx="9" cy="13" r="1"/><circle cx="15" cy="13" r="1"/>
              </svg>
            </div>
            <div>
              <div style="font-weight:700;font-size:var(--text-base)">Finance AI</div>
              <div style="font-size:var(--text-xs);color:rgba(255,255,255,0.6)">Powered by Claude · All data accessible</div>
            </div>
          </div>
          <div style="display:flex;gap:var(--space-2)">
            <button class="ai-header-btn" onclick="AI.clearChat()" title="Clear chat">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 .49-3.8"/></svg>
            </button>
            <button class="ai-header-btn" onclick="AI.close()" title="Close">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
        </div>

        <div class="ai-quick-prompts" id="ai-quick-prompts">
          <button class="ai-quick-btn" onclick="AI.quickPrompt('Give me a full financial summary and health check')">Health Check</button>
          <button class="ai-quick-btn" onclick="AI.quickPrompt('What are my biggest expenses this month?')">Top Expenses</button>
          <button class="ai-quick-btn" onclick="AI.quickPrompt('How much outstanding income do I have?')">Pending Income</button>
          <button class="ai-quick-btn" onclick="AI.quickPrompt('Summarise my liabilities and receivables')">Debts Summary</button>
        </div>

        <div class="ai-messages" id="ai-messages"></div>

        <div class="ai-input-area">
          <textarea
            class="ai-input"
            id="ai-input"
            placeholder="e.g. Spent 5000 on groceries, earned 50000 from web project, owe Ali 3000…"
            rows="1"
            onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();AI.sendMessage(this.value)}"
            oninput="this.style.height='auto';this.style.height=Math.min(this.scrollHeight,100)+'px'"
          ></textarea>
          <button class="ai-send-btn" id="ai-send-btn" onclick="AI.sendMessage(document.getElementById('ai-input').value)">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(el);

    // Restore history
    if (_messages.length) {
      _messages.forEach(m => _appendBubble(m.role, m.content, m.results || []));
    } else {
      _appendBubble('assistant',
        'Hi! I\'m your Finance AI. I can read all your data and add records directly.\n\nTry multi-step commands like:\n• "I spent 3000 on food, earned 20000 from Ahmed\'s project, and owe Bilal 5000"\n• "Add an expense of 1500 for Transport and create a work board for Sara with 2 tasks"\n\nOr ask for advice any time!'
      );
    }
  }

  function _bindEvents() {
    document.addEventListener('click', e => {
      const panel = document.getElementById('ai-panel');
      const fab   = document.getElementById('ai-fab');
      if (_isOpen && panel && !panel.contains(e.target) && !fab?.contains(e.target)) close();
    });
  }

  function toggle() { _isOpen ? close() : open(); }
  function open()   {
    _isOpen = true;
    document.getElementById('ai-panel')?.classList.add('open');
    document.getElementById('ai-fab')?.classList.add('active');
    setTimeout(() => document.getElementById('ai-input')?.focus(), 300);
  }
  function close()  {
    _isOpen = false;
    document.getElementById('ai-panel')?.classList.remove('open');
    document.getElementById('ai-fab')?.classList.remove('active');
  }
  function clearChat() { _clearChat(); }

  return { init, open, close, toggle, sendMessage, quickPrompt, clearChat };
})();
