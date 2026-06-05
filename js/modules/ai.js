/**
 * FINANCE MANAGER — AI ASSISTANT MODULE
 * Claude API integration — floating chat panel with full data access
 * Natural language data entry + financial advice
 */

const AI = (() => {
  // Claude models (most standard first — use full dated IDs for reliability)
  const FALLBACK_MODELS = ['claude-haiku-4-5-20251001','claude-3-5-haiku-20241022','claude-3-5-sonnet-20241022','claude-3-haiku-20240307'];
  const API_URL = 'https://api.anthropic.com/v1/messages';
  let _messages = [];  // [{role, content}]
  let _isOpen   = false;
  let _isTyping = false;

  // ── Init ─────────────────────────────────────────────────
  function init() {
    _messages = [];  // loaded from correct key inside _injectPanel
    _injectPanel();
    _bindEvents();
  }

  // ── Build financial context for Claude ────────────────────
  function _buildContext() {
    const projects    = Store.getAll('projects');
    const payments    = Store.getAll('payments');
    const expenses    = Store.getAll('expenses');
    const liabilities = Store.getAll('liabilities');
    const receivables = Store.getAll('receivables');
    const jobs        = Store.getAll('jobs');
    const workBoards  = Store.getAll('workBoards');
    const settings    = Store.getSettings();

    const sym = settings.currencySymbol || '₨';
    const totalProjectValue = projects.reduce((s, p) => s + (parseFloat(p.totalValue) || 0), 0);
    const totalReceived     = payments.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
    const totalExpenses     = expenses.reduce((s, e) => s + (parseFloat(e.amount) || 0), 0);
    const totalLiabilities  = liabilities.filter(l => l.status !== 'paid').reduce((s, l) => s + (parseFloat(l.amount) || 0), 0);
    const totalReceivables  = receivables.filter(r => r.status !== 'paid').reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
    const monthlyJobs       = jobs.filter(j => j.isActive !== false).reduce((s, j) => s + (parseFloat(j.monthlySalary) || 0), 0);
    const openWork          = workBoards.filter(b => b.status === 'open').reduce((s, b) => s + (b.tasks || []).reduce((ts, t) => ts + (parseFloat(t.price) || 0), 0), 0);

    const projectList = projects.slice(0, 5).map(p =>
      `  - ${p.name} (${p.status}): ${sym}${p.totalValue} total, ${sym}${p.amountReceived || 0} received`
    ).join('\n');

    const jobList = jobs.slice(0, 5).map(j =>
      `  - ${j.title} @ ${j.company || 'N/A'}: ${sym}${j.monthlySalary}/month, pay day ${j.payDay}`
    ).join('\n');

    const categories = {};
    expenses.forEach(e => { categories[e.category] = (categories[e.category] || 0) + (parseFloat(e.amount) || 0); });
    const topCats = Object.entries(categories).sort((a,b) => b[1]-a[1]).slice(0,3)
      .map(([c, v]) => `${c}: ${sym}${v}`).join(', ');

    return `You are a smart financial assistant for FinanceManager, a personal finance app. You have FULL access to the user's financial data below.

## Current Financial Data (currency: ${sym})
- **Projects**: ${projects.length} total | Value: ${sym}${totalProjectValue.toLocaleString()} | Received: ${sym}${totalReceived.toLocaleString()} | Pending: ${sym}${(totalProjectValue - totalReceived).toLocaleString()}
- **Expenses**: ${sym}${totalExpenses.toLocaleString()} total | Top categories: ${topCats || 'none'}
- **Liabilities (I Owe)**: ${sym}${totalLiabilities.toLocaleString()}
- **Receivables (Owed to me)**: ${sym}${totalReceivables.toLocaleString()}
- **Monthly Salary Jobs**: ${jobs.length} jobs | ${sym}${monthlyJobs.toLocaleString()}/month | ${sym}${(monthlyJobs * 12).toLocaleString()}/year
- **Open Work Boards**: ${workBoards.filter(b => b.status === 'open').length} boards | Pending: ${sym}${openWork.toLocaleString()}

## Top Projects:
${projectList || '  None'}

## Salary Jobs:
${jobList || '  None'}

## Your Capabilities
You can perform the following ACTIONS by including them in your JSON response.

Available actions:
- **add_expense**: Record a personal expense
  data: { title, amount (number), category, date (YYYY-MM-DD, default today), description? }
  Categories: ${Utils.EXPENSE_CATEGORIES.slice(0, 8).join(', ')}...

- **add_payment**: Record a payment received for a project. Use this when the user talks about income or payments received for their work/projects (e.g. "my received is 5000", "payment of 1000 for project X", "recieves for web development is 2000").
  data: { projectName (string, will match closest), amount (number), date?, method?, notes? }

- **add_liability**: Record personal debt/receivables (money you owe to a person or someone owes you directly, NOT project payments or project income, e.g., "I owe John 500", "Sarah owes me 200").
  data: { personName, amount (number), type ("owe" or "receivable"), reason?, dueDate? }

- **add_project**: Create a new project
  data: { name, clientName, totalValue (number), amountReceived (number, default 0), startDate?, deadline?, status? }
  IMPORTANT: If the user mentions they received some amount (or "recieves", "received", "payment made", "upfront"), include it as amountReceived.

- **add_job**: Add a salary job
  data: { title, company?, monthlySalary (number), payDay (1-31) }

- **add_work_board**: Create a new client work board
  data: { clientName, tasks: [{description, price}]? }

- **none**: Just chat, give advice, answer questions

## Response Format (CRITICAL)
You MUST ALWAYS respond with valid JSON in EXACTLY this format:
{
  "message": "Your friendly, concise response here (plain text, no markdown)",
  "action": "add_expense|add_payment|add_liability|add_project|add_job|add_work_board|none",
  "data": {}
}

Be conversational, helpful, and proactive. When the user says something like "I spent 500 on food", immediately add it as an expense. When they ask for advice, analyze their data and give specific, actionable recommendations. Always confirm what action you took.

Today's date: ${Utils.today()}`;
  }

  // ── Get API key (safe — reads and decodes from Store directly) ──
  function _getApiKey() {
    const stored = localStorage.getItem('finmgr_settings');
    if (!stored) return '';
    try {
      const settings = JSON.parse(stored);
      const raw = settings.claudeApiKey || '';
      if (!raw) return '';
      // Decode obfuscated key
      if (raw.startsWith('sk-ant-')) return raw; // plaintext (old format)
      try { return atob(raw).split('').reverse().join(''); } catch(e) { return raw; }
    } catch(e) { return ''; }
  }

  // ── Parse Claude JSON response ────────────────────────────
  function _parseResponse(data) {
    const text = data.content?.[0]?.text || '{}';
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try { return JSON.parse(jsonMatch[0]); } catch(e) { return { message: text, action: 'none', data: {} }; }
    }
    return { message: text, action: 'none', data: {} };
  }

  // ── Call Claude via server proxy (API key secure in .env) ──
  async function _callClaudeProxy(requestBody) {
    const res = await fetch('/api/claude', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(requestBody)
    });
    const data = await res.json();
    if (res.status === 400 && data?.error?.type === 'no_key') {
      throw new Error('no_server_key'); // signal to fall through to direct API
    }
    if (!res.ok) {
      throw new Error(data?.error?.message || `HTTP ${res.status}`);
    }
    return _parseResponse(data);
  }

  // ── Call Claude directly from browser (fallback) ───────────
  async function _callClaudeDirect(requestBody) {
    const apiKey = _getApiKey();
    if (!apiKey) {
      return {
        message: '🔑 No API key found.\n\n' +
          'Option 1 (Recommended): Open d:\\finance\\.env and set:\n  CLAUDE_API_KEY=sk-ant-...\n  Then restart the server.\n\n' +
          'Option 2: Go to Settings → Claude AI and paste your key there.',
        action: 'none', data: {}
      };
    }
    const res = await fetch(API_URL, {
      method:  'POST',
      headers: {
        'Content-Type':      'application/json',
        'x-api-key':         apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify(requestBody)
    });
    if (!res.ok) {
      let errBody = {};
      try { errBody = await res.json(); } catch(e) {}
      throw new Error(errBody?.error?.message || `HTTP ${res.status} ${res.statusText}`);
    }
    const data = await res.json();
    return _parseResponse(data);
  }

  // ── Main Claude call — proxy first, direct fallback ────────
  async function _callClaude(userMessage) {
    const systemPrompt  = _buildContext();
    const history       = _messages.slice(-10).map(m => ({ role: m.role, content: m.content }));
    history.push({ role: 'user', content: userMessage });

    function _getModel() {
      try {
        const s = JSON.parse(localStorage.getItem('finmgr_settings') || '{}');
        return s.activeModel || FALLBACK_MODELS[0];
      } catch(e) { return FALLBACK_MODELS[0]; }
    }

    // Build candidate model list: saved model first, then fallbacks (deduped)
    const savedModel = _getModel();
    const models = [savedModel, ...FALLBACK_MODELS.filter(m => m !== savedModel)];

    // 1️⃣ Try server proxy (API key stored securely in .env)
    let useDirect = false;
    for (const model of models) {
      const requestBody = { model, max_tokens: 1024, system: systemPrompt, messages: history };
      try {
        return await _callClaudeProxy(requestBody);
      } catch (proxyErr) {
        if (proxyErr.message === 'no_server_key') {
          console.info('[AI] No server key, trying Settings key...');
          useDirect = true;
          break;  // no point retrying other models via proxy — key is missing
        } else if (proxyErr.message?.includes('Failed to fetch') || proxyErr.message?.includes('NetworkError')) {
          console.info('[AI] Server not reachable, trying direct API...');
          useDirect = true;
          break;
        } else if (proxyErr.message?.toLowerCase().includes('model')) {
          console.warn(`[AI] Model ${model} failed, trying next...`);
          continue;  // try next model
        } else {
          console.error('[AI] Proxy error:', proxyErr.message);
          return { message: `❌ API Error: ${proxyErr.message}\n\nCheck your Claude API key in .env file.`, action: 'none', data: {} };
        }
      }
    }

    if (!useDirect) {
      return { message: '❌ All models failed. Please test your API key in Settings.', action: 'none', data: {} };
    }

    // 2️⃣ Fallback: direct browser API call with Settings key
    for (const model of models) {
      const requestBody = { model, max_tokens: 1024, system: systemPrompt, messages: history };
      try {
        return await _callClaudeDirect(requestBody);
      } catch (err) {
        if (err.message?.toLowerCase().includes('model')) {
          console.warn(`[AI] Direct: model ${model} failed, trying next...`);
          continue;
        }
        console.error('[AI] Direct error:', err);
        return { message: `❌ API Error: ${err.message}`, action: 'none', data: {} };
      }
    }
    return { message: '❌ All models failed. Please test your API key in Settings.', action: 'none', data: {} };
  }


  // ── Execute AI action ─────────────────────────────────────
  function _executeAction(action, data) {
    if (!action || action === 'none' || !data) return null;

    try {
      switch (action) {
        case 'add_expense': {
          const record = Store.create('expenses', {
            title:       data.title || 'Expense',
            amount:      parseFloat(data.amount) || 0,
            category:    data.category || 'Miscellaneous',
            date:        data.date || Utils.today(),
            description: data.description || ''
          });
          Store.addTransaction({ type:'expense', category: data.category, description: data.title, amount: data.amount, date: data.date || Utils.today(), isCredit: false });
          return { label: 'Expense Added', detail: `${data.title} — ${Utils.formatCurrency(data.amount)}`, color: 'var(--danger-400)' };
        }

        case 'add_payment': {
          // Find matching project
          const projects = Store.getAll('projects');
          const proj = projects.find(p =>
            p.name?.toLowerCase().includes((data.projectName || '').toLowerCase()) ||
            (data.projectName || '').toLowerCase().includes(p.name?.toLowerCase())
          ) || projects[0];

          if (proj) {
            Store.create('payments', {
              projectId:   proj.id,
              projectName: proj.name,
              amount:      parseFloat(data.amount) || 0,
              date:        data.date || Utils.today(),
              method:      data.method || 'Cash',
              notes:       data.notes || ''
            });
            const received = (parseFloat(proj.amountReceived) || 0) + (parseFloat(data.amount) || 0);
            Store.update('projects', proj.id, { amountReceived: received });
            Store.addTransaction({ type:'payment', description: `Payment: ${proj.name}`, amount: data.amount, date: data.date || Utils.today(), isCredit: true });
            return { label: 'Payment Recorded', detail: `${Utils.formatCurrency(data.amount)} for ${proj.name}`, color: 'var(--success-400)' };
          }
          return { label: 'No project found', detail: data.projectName, color: 'var(--warning-400)' };
        }

        case 'add_liability': {
          const typeStr = String(data.type || data.typeOfLiability || 'owe').toLowerCase();
          const isOwe = !['receivable', 'receivables', 'owe_me', 'owed_me', 'owed to me', 'owed'].includes(typeStr);
          const collection = isOwe ? 'liabilities' : 'receivables';
          
          const personName = data.personName || data.name || data.person || 'Unknown';
          const amount = parseFloat(data.amount) || parseFloat(data.value) || 0;
          const liabDate = data.date || Utils.today();
          
          const record = Store.create(collection, {
            personName,
            amount,
            type:       isOwe ? 'owe' : 'receivable',
            reason:     data.reason || data.description || '',
            dueDate:    data.dueDate || data.due_date || '',
            date:       liabDate,
            status:     'unpaid'
          });
          Store.addTransaction({
            type: isOwe ? 'liability' : 'receivable',
            description: `${isOwe ? 'Owe' : 'Receivable'}: ${personName}${record.reason ? ' — ' + record.reason : ''}`,
            amount,
            date: liabDate,
            isCredit: !isOwe,
            relatedId: record.id,
            relatedCollection: collection
          });
          return {
            label: isOwe ? 'Liability Added' : 'Receivable Added',
            detail: `${Utils.formatCurrency(amount)} — ${personName}`,
            color: 'var(--warning-400)'
          };
        }

        case 'add_project': {
          const received = parseFloat(data.amountReceived) || 0;
          const proj = Store.create('projects', {
            name:           data.name || 'New Project',
            clientName:     data.clientName || '',
            totalValue:     parseFloat(data.totalValue) || 0,
            amountReceived: received,
            startDate:      data.startDate || Utils.today(),
            deadline:       data.deadline || '',
            status:         data.status || 'pending',
            notes:          data.notes || ''
          });
          // Auto-create payment record if received > 0
          if (received > 0) {
            Store.create('payments', {
              projectId:   proj.id,
              projectName: data.name || 'New Project',
              amount:      received,
              date:        Utils.today(),
              method:      'Cash',
              notes:       'Initial payment (auto-created)'
            });
            Store.addTransaction({ type:'payment', description: `Payment: ${data.name}`, amount: received, date: Utils.today(), isCredit: true });
          }
          return { label: 'Project Created', detail: `${data.name} — ${Utils.formatCurrency(data.totalValue)}${received ? ' (received ' + Utils.formatCurrency(received) + ')' : ''}`, color: 'var(--primary-400)' };
        }

        case 'add_job': {
          Store.create('jobs', {
            title:         data.title || 'New Job',
            company:       data.company || '',
            monthlySalary: parseFloat(data.monthlySalary) || 0,
            payDay:        parseInt(data.payDay) || 1,
            startDate:     Utils.today(),
            isActive:      true
          });
          return { label: 'Job Added', detail: `${data.title} — ${Utils.formatCurrency(data.monthlySalary)}/mo`, color: 'var(--success-400)' };
        }

        case 'add_work_board': {
          Store.create('workBoards', {
            clientName: data.clientName || 'Client',
            tasks:      (data.tasks || []).map(t => ({ id: Utils.generateRef('T'), description: t.description, price: parseFloat(t.price) || 0, done: false })),
            status:     'open',
            notes:      '',
            paidAt:     null,
            paidAmount: null
          });
          return { label: 'Work Board Created', detail: `${data.clientName} — ${(data.tasks || []).length} tasks`, color: 'var(--accent-400)' };
        }

        default: return null;
      }
    } catch (err) {
      console.error('[AI] Action error:', err);
      return null;
    }
  }

  // ── Send a message ────────────────────────────────────────
  async function sendMessage(content) {
    if (!content.trim() || _isTyping) return;
    _isTyping = true;

    // Add user message
    const userMsg = { role: 'user', content: content.trim(), timestamp: new Date().toISOString() };
    _messages.push(userMsg);
    _appendBubble('user', content.trim());
    _clearInput();

    // Show typing indicator
    _showTyping();

    // Call Claude
    const response = await _callClaude(content.trim());
    _hideTyping();

    // Execute action
    let actionChip = null;
    if (response.action && response.action !== 'none') {
      actionChip = _executeAction(response.action, response.data);
    }

    // Add AI message
    const aiMsg = { role: 'assistant', content: response.message, timestamp: new Date().toISOString(), action: response.action, actionResult: actionChip };
    _messages.push(aiMsg);

    // Persist (keep last 50)
    const toSave = _messages.slice(-50);
    // We save as a single record approach - use a simpler method
    localStorage.setItem('finmgr_aiMessages_v2', JSON.stringify(toSave));

    _appendBubble('assistant', response.message, actionChip);
    _isTyping = false;

    // Trigger re-render of current page if data was changed
    if (response.action && response.action !== 'none') {
      const curr = document.querySelector('.nav-item.active')?.dataset?.page;
      if (curr) {
        setTimeout(() => {
          try { window[_pageModule(curr)]?.render?.(); } catch(e) {}
        }, 300);
      }
    }
  }

  function _pageModule(page) {
    const map = { dashboard:'Dashboard', projects:'Projects', payments:'Payments', expenses:'Expenses', friends:'Friends', liabilities:'Liabilities', transactions:'Transactions', reports:'Reports', calendar:'Calendar', settings:'Settings', jobs:'Jobs', work:'Work' };
    return map[page] || '';
  }

  // ── Quick prompts ─────────────────────────────────────────
  function quickPrompt(text) {
    document.getElementById('ai-input').value = text;
    sendMessage(text);
  }

  // ── UI Helpers ────────────────────────────────────────────
  function _appendBubble(role, text, actionChip = null) {
    const list = document.getElementById('ai-messages');
    if (!list) return;

    const div = document.createElement('div');
    div.className = `ai-bubble ai-bubble-${role}`;

    const chip = actionChip ? `
      <div class="ai-action-chip" style="background:${actionChip.color}18;border:1px solid ${actionChip.color}40;color:${actionChip.color}">
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
        ${actionChip.label}: ${actionChip.detail}
      </div>` : '';

    if (role === 'assistant') {
      div.innerHTML = `
        <div class="ai-avatar">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a2 2 0 0 1 2 2c0 .74-.4 1.39-1 1.73V7h1a7 7 0 0 1 7 7h1a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-1v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1H2a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h1a7 7 0 0 1 7-7h1V5.73c-.6-.34-1-.99-1-1.73a2 2 0 0 1 2-2z"/><circle cx="9" cy="13" r="1"/><circle cx="15" cy="13" r="1"/></svg>
        </div>
        <div class="ai-bubble-content">
          <div class="ai-bubble-text">${_escapeHtml(text)}</div>
          ${chip}
        </div>`;
    } else {
      div.innerHTML = `<div class="ai-bubble-content"><div class="ai-bubble-text">${_escapeHtml(text)}</div></div>`;
    }

    list.appendChild(div);
    list.scrollTop = list.scrollHeight;
  }

  function _escapeHtml(str) {
    return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\n/g,'<br>');
  }

  function _showTyping() {
    const list = document.getElementById('ai-messages');
    if (!list) return;
    const div = document.createElement('div');
    div.className = 'ai-bubble ai-bubble-assistant';
    div.id = 'ai-typing';
    div.innerHTML = `
      <div class="ai-avatar"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a2 2 0 0 1 2 2c0 .74-.4 1.39-1 1.73V7h1a7 7 0 0 1 7 7h1a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-1v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1H2a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h1a7 7 0 0 1 7-7h1V5.73c-.6-.34-1-.99-1-1.73a2 2 0 0 1 2-2z"/></svg></div>
      <div class="ai-bubble-content"><div class="ai-typing-indicator"><span></span><span></span><span></span></div></div>`;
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
      <!-- AI Floating Button -->
      <button class="ai-fab" id="ai-fab" onclick="AI.toggle()" title="AI Assistant">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
          <path d="M8 10h.01M12 10h.01M16 10h.01" stroke-width="3"/>
        </svg>
        <span class="ai-fab-label">AI</span>
      </button>

      <!-- AI Chat Panel -->
      <div class="ai-panel" id="ai-panel">
        <div class="ai-panel-header">
          <div style="display:flex;align-items:center;gap:var(--space-3)">
            <div class="ai-avatar ai-avatar-lg">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a2 2 0 0 1 2 2c0 .74-.4 1.39-1 1.73V7h1a7 7 0 0 1 7 7h1a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-1v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1H2a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h1a7 7 0 0 1 7-7h1V5.73c-.6-.34-1-.99-1-1.73a2 2 0 0 1 2-2z"/><circle cx="9" cy="13" r="1"/><circle cx="15" cy="13" r="1"/></svg>
            </div>
            <div>
              <div style="font-weight:700;font-size:var(--text-base)">Finance AI</div>
              <div style="font-size:var(--text-xs);color:rgba(255,255,255,0.6)">Powered by Claude · Full access</div>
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

        <!-- Quick prompts -->
        <div class="ai-quick-prompts" id="ai-quick-prompts">
          <button class="ai-quick-btn" onclick="AI.quickPrompt('What is my financial health? Give me advice.')">Financial Health</button>
          <button class="ai-quick-btn" onclick="AI.quickPrompt('Summarize my current finances')">Summary</button>
          <button class="ai-quick-btn" onclick="AI.quickPrompt('What are my biggest expenses?')">Top Expenses</button>
          <button class="ai-quick-btn" onclick="AI.quickPrompt('How much do I have pending from projects?')">Pending Income</button>
        </div>

        <!-- Messages -->
        <div class="ai-messages" id="ai-messages"></div>

        <!-- Input -->
        <div class="ai-input-area">
          <textarea
            class="ai-input"
            id="ai-input"
            placeholder="Ask AI or say 'Add expense 500'…"
            rows="1"
            onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();AI.sendMessage(this.value)}"
            oninput="this.style.height='auto';this.style.height=Math.min(this.scrollHeight,90)+'px';this.style.overflow='hidden'"
          ></textarea>
          <button class="ai-send-btn" id="ai-send-btn" onclick="AI.sendMessage(document.getElementById('ai-input').value)">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(el);

    // Restore chat history
    if (_messages.length) {
      _messages.forEach(m => {
        _appendBubble(m.role, m.content, m.actionResult || null);
      });
    } else {
      _appendBubble('assistant', 'Hi! I\'m your Finance AI powered by Claude. I have full access to all your financial data.\n\nYou can tell me things like:\n• "I spent 3000 on groceries today"\n• "Add a payment of 50000 from Project XYZ"\n• "I owe Ali 5000 for rent"\n• "Create a project for Ahmed, value 200000"\n\nOr just ask for advice on your finances!');
    }
  }

  function _bindEvents() {
    // Close panel on outside click
    document.addEventListener('click', e => {
      const panel = document.getElementById('ai-panel');
      const fab   = document.getElementById('ai-fab');
      if (_isOpen && panel && !panel.contains(e.target) && !fab?.contains(e.target)) {
        close();
      }
    });
  }

  // ── Toggle / Open / Close ─────────────────────────────────
  function toggle() { _isOpen ? close() : open(); }

  function open() {
    _isOpen = true;
    document.getElementById('ai-panel')?.classList.add('open');
    document.getElementById('ai-fab')?.classList.add('active');
    setTimeout(() => document.getElementById('ai-input')?.focus(), 300);
  }

  function close() {
    _isOpen = false;
    document.getElementById('ai-panel')?.classList.remove('open');
    document.getElementById('ai-fab')?.classList.remove('active');
  }

  function clearChat() { _clearChat(); }

  return { init, open, close, toggle, sendMessage, quickPrompt, clearChat };
})();
