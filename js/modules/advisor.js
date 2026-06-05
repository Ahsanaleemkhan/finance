/**
 * FINANCE MANAGER — AI ADVISOR PAGE MODULE
 * Dedicated full-page AI advisor tab with saveable advice cards
 */

const AIAdvisor = (() => {
  const FALLBACK_MODELS = ['claude-haiku-4-5-20251001','claude-3-5-haiku-20241022','claude-3-5-sonnet-20241022','claude-3-haiku-20240307'];
  function _getModel() {
    try { const s = JSON.parse(localStorage.getItem('finmgr_settings')||'{}'); return s.activeModel || FALLBACK_MODELS[0]; } catch(e) { return FALLBACK_MODELS[0]; }
  }
  const API_URL = 'https://api.anthropic.com/v1/messages';
  let _isLoading = false;
  let _lastAdviceText = '';
  let _lastQuestion = '';

  const ADVICE_CATEGORIES = [
    { key: 'overall',     label: 'Overall Health',   icon: 'M22 12h-4l-3 9L9 3l-3 9H2', color: 'var(--primary-400)' },
    { key: 'savings',     label: 'Savings Tips',     icon: 'M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6', color: 'var(--success-400)' },
    { key: 'expenses',    label: 'Cut Expenses',     icon: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z', color: 'var(--danger-400)' },
    { key: 'income',      label: 'Grow Income',      icon: 'M18 20V10M12 20V4M6 20v-6M2 20h20', color: 'var(--warning-400)' },
    { key: 'projects',    label: 'Project Strategy', icon: 'M2 7h20M2 17h20M12 3v18', color: 'var(--accent-400)' },
    { key: 'liabilities', label: 'Debt Strategy',    icon: 'M22 12h-4l-3 9L9 3l-3 9H2',        color: 'var(--info-400)' },
  ];

  // ── Init ─────────────────────────────────────────────────
  function init() {
    window.addEventListener('store:changed', e => {
      if (e.detail?.collection === 'savedAdvice') _renderSaved();
    });
  }

  // ── Main render ───────────────────────────────────────────
  function render() {
    _renderCategories();
    _renderSaved();
    _renderCustomInput();
  }

  // ── Build financial context ───────────────────────────────
  function _buildContext() {
    const projects    = Store.getAll('projects');
    const payments    = Store.getAll('payments');
    const expenses    = Store.getAll('expenses');
    const liabilities = Store.getAll('liabilities');
    const jobs        = Store.getAll('jobs');
    const workBoards  = Store.getAll('workBoards');
    const settings    = Store.getSettings();
    const sym         = settings.currencySymbol || '₨';

    const totalValue    = projects.reduce((s, p) => s + (parseFloat(p.totalValue) || 0), 0);
    const totalReceived = payments.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
    const totalExp      = expenses.reduce((s, e) => s + (parseFloat(e.amount) || 0), 0);
    const totalOwe      = liabilities.filter(l => l.status !== 'paid').reduce((s, l) => s + (parseFloat(l.amount) || 0), 0);
    const receivables   = Store.getAll('receivables');
    const totalOwed     = receivables.filter(r => r.status !== 'paid').reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
    const monthlySal    = jobs.filter(j => j.isActive !== false).reduce((s, j) => s + (parseFloat(j.monthlySalary) || 0), 0);
    const pendingWork   = workBoards.filter(b => b.status === 'open').reduce((s, b) =>
      s + (b.tasks || []).reduce((ts, t) => ts + (parseFloat(t.price) || 0), 0), 0);

    const catBreakdown = {};
    expenses.forEach(e => { catBreakdown[e.category] = (catBreakdown[e.category] || 0) + (parseFloat(e.amount) || 0); });
    const topCats = Object.entries(catBreakdown).sort((a,b) => b[1]-a[1]).slice(0,5).map(([c,v]) => `${c}: ${sym}${v.toLocaleString()}`).join(', ');

    const pendingProjects = projects.filter(p => p.status !== 'completed' && p.status !== 'cancelled').length;
    const overdueProjects = projects.filter(p => {
      if (!p.deadline || p.status === 'completed' || p.status === 'cancelled') return false;
      return Utils.daysUntil(p.deadline) < 0;
    }).length;

    return `You are an expert financial advisor for a freelance professional/business owner.

## Their Complete Financial Data (Currency: ${sym})

### Projects
- Total: ${projects.length} projects | Total value: ${sym}${totalValue.toLocaleString()}
- Received so far: ${sym}${totalReceived.toLocaleString()} | Pending: ${sym}${(totalValue - totalReceived).toLocaleString()}
- Active: ${pendingProjects} | Overdue: ${overdueProjects}

### Monthly Income
- Salary jobs: ${jobs.length} jobs | ${sym}${monthlySal.toLocaleString()}/month | ${sym}${(monthlySal*12).toLocaleString()}/year
- Pending work boards: ${sym}${pendingWork.toLocaleString()}

### Expenses
- Total tracked: ${sym}${totalExp.toLocaleString()}
- By category: ${topCats || 'none recorded'}

### Liabilities
- I owe: ${sym}${totalOwe.toLocaleString()}
- Owed to me: ${sym}${totalOwed.toLocaleString()}
- Net position: ${sym}${(totalOwed - totalOwe).toLocaleString()}

### Financial Ratios
- Collection rate: ${totalValue > 0 ? Math.round((totalReceived/totalValue)*100) : 0}%
- Debt-to-income: ${monthlySal > 0 ? (totalOwe / monthlySal).toFixed(1) : 'N/A'} months

Today: ${Utils.today()}`;
  }

  // ── Get API key directly from storage ──
  function _getApiKey() {
    const stored = localStorage.getItem('finmgr_settings');
    if (!stored) return '';
    try {
      const s = JSON.parse(stored);
      const raw = s.claudeApiKey || '';
      if (!raw) return '';
      if (raw.startsWith('sk-ant-')) return raw;
      try { return atob(raw).split('').reverse().join(''); } catch(e) { return raw; }
    } catch(e) { return ''; }
  }

  // ── Call Claude for advice ────────────────────────────────
  async function _getAdvice(category, customPrompt = '') {
    const context = _buildContext();
    const prompts = {
      overall:     'Analyze all my financial data holistically. Give me a financial health score (0-100), explain the top 3 strengths and top 3 areas needing improvement, and provide 5 specific actionable recommendations prioritized by impact.',
      savings:     'Based on my income and expense data, give me 6 specific, concrete savings strategies. Include estimated monthly savings for each. Be specific to my actual numbers.',
      expenses:    'Analyze my expense categories and identify the top areas where I am overspending. Give 5 specific ways to reduce expenses with realistic targets. Mention which categories to cut first.',
      income:      'Based on my projects, jobs, and work boards, give me 6 strategies to grow my income. Include both short-term (this month) and long-term (6 months) strategies.',
      projects:    'Analyze my project portfolio. Give advice on: pricing strategy, payment terms to improve cash flow, which project types to focus on, and how to reduce the payment gap.',
      liabilities: 'Analyze my debt situation. Give a debt repayment strategy, advice on recovering money owed to me, and how to avoid future debt accumulation.',
    };

    const userPrompt = customPrompt || prompts[category] || prompts.overall;

    const systemPrompt = `${context}

You are a professional financial advisor. Provide detailed, structured financial advice based on the data above.

Format your response as clean, well-organized text using these rules:
- Use **bold** for key numbers and important points
- Use numbered lists (1. 2. 3.) for recommendations
- Use clear section headers with ---
- Be specific — reference actual numbers from their data
- Be direct and actionable, not generic
- Keep it thorough but scannable (aim for 300-500 words)
- End with one "Priority Action" — the single most important thing they should do this week`;

    const baseBody = { max_tokens: 1200, system: systemPrompt, messages: [{ role: 'user', content: userPrompt }] };

    // Build candidate model list: saved model first, then fallbacks (deduped)
    const savedModel = _getModel();
    const models = [savedModel, ...FALLBACK_MODELS.filter(m => m !== savedModel)];

    // 1️⃣ Try server-side proxy (uses CLAUDE_API_KEY from .env / Hostinger)
    let useDirect = false;
    for (const model of models) {
      try {
        const res = await fetch('/api/claude', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...baseBody, model })
        });

        if (res.status === 400) {
          let errData = {};
          try { errData = await res.json(); } catch(e) {}
          if (errData?.error?.type === 'no_key') { useDirect = true; break; }
        }

        if (!res.ok) {
          let errBody = {};
          try { errBody = await res.json(); } catch(e) {}
          const msg = errBody?.error?.message || errBody?.message || `HTTP ${res.status}`;
          if (msg.toLowerCase().includes('model')) { console.warn(`[AIAdvisor] Model ${model} failed, trying next...`); continue; }
          throw new Error(msg);
        }

        const data = await res.json();
        return { error: null, text: data.content?.[0]?.text || '' };

      } catch (proxyErr) {
        if (proxyErr.message?.includes('Failed to fetch') || proxyErr.message?.includes('NetworkError')) {
          useDirect = true; break;
        }
        console.error('[AIAdvisor] Proxy error:', proxyErr.message);
        return { error: 'API', text: proxyErr.message };
      }
    }

    if (!useDirect) {
      return { error: 'API', text: 'All models failed via server proxy.' };
    }

    // 2️⃣ Fallback to browser direct call using Local Settings API Key
    const apiKey = _getApiKey();
    if (!apiKey) return { error: 'NO_KEY', text: '' };

    for (const model of models) {
      try {
        const res = await fetch(API_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
            'anthropic-dangerous-direct-browser-access': 'true'
          },
          body: JSON.stringify({ ...baseBody, model })
        });

        if (!res.ok) {
          let errBody = {};
          try { errBody = await res.json(); } catch(e) {}
          const msg = errBody?.error?.message || errBody?.message || `HTTP ${res.status}`;
          if (msg.toLowerCase().includes('model')) { console.warn(`[AIAdvisor] Direct: model ${model} failed, trying next...`); continue; }
          throw new Error(msg);
        }

        const data = await res.json();
        return { error: null, text: data.content?.[0]?.text || '' };
      } catch (directErr) {
        console.error('[AIAdvisor] Direct fallback error:', directErr);
        return { error: 'API', text: directErr.message };
      }
    }
    return { error: 'API', text: 'All models failed.' };
  }

  // ── Format markdown-like text to HTML ────────────────────
  function _formatAdvice(text) {
    return text
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/^---+$/gm, '<hr style="border-color:var(--border-subtle);margin:12px 0">')
      .replace(/^(\d+)\. (.+)$/gm, '<div style="display:flex;gap:8px;margin:6px 0"><span style="color:var(--primary-400);font-weight:700;flex-shrink:0">$1.</span><span>$2</span></div>')
      .replace(/^### (.+)$/gm, '<h4 style="font-size:var(--text-sm);font-weight:700;color:var(--primary-400);margin:14px 0 6px">$1</h4>')
      .replace(/^## (.+)$/gm, '<h3 style="font-size:var(--text-base);font-weight:700;margin:16px 0 8px">$1</h3>')
      .replace(/^- (.+)$/gm, '<div style="display:flex;gap:8px;margin:4px 0"><span style="color:var(--text-muted);flex-shrink:0">•</span><span>$1</span></div>')
      .replace(/\n\n/g, '<br><br>')
      .replace(/\n/g, '<br>');
  }

  // ── Render advice category cards ──────────────────────────
  function _renderCategories() {
    const container = document.getElementById('advisor-categories');
    if (!container) return;

    container.innerHTML = ADVICE_CATEGORIES.map(cat => `
      <div class="advisor-cat-card" onclick="AIAdvisor.getAdvice('${cat.key}')" id="cat-card-${cat.key}">
        <div class="advisor-cat-icon" style="color:${cat.color}">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${cat.icon}"/></svg>
        </div>
        <div class="advisor-cat-label">${cat.label}</div>
        <div class="advisor-cat-arrow">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
        </div>
      </div>
    `).join('');
  }

  // ── Fetch and show advice ─────────────────────────────────
  async function getAdvice(category) {
    if (_isLoading) return;
    _isLoading = true;

    const cat = ADVICE_CATEGORIES.find(c => c.key === category) || ADVICE_CATEGORIES[0];

    // Show result panel with loading
    const panel = document.getElementById('advisor-result-panel');
    if (panel) {
      panel.style.display = 'block';
      panel.innerHTML = `
        <div class="advisor-result-header">
          <div style="display:flex;align-items:center;gap:var(--space-3)">
            <div class="advisor-result-icon" style="background:${cat.color}20;color:${cat.color}">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${cat.icon}"/></svg>
            </div>
            <div>
              <div style="font-weight:700;font-size:var(--text-base)">${cat.label} Advice</div>
              <div style="font-size:var(--text-xs);color:var(--text-muted)">Analyzing your financial data…</div>
            </div>
          </div>
        </div>
        <div class="advisor-result-body">
          <div style="display:flex;align-items:center;justify-content:center;padding:var(--space-10);gap:var(--space-3);color:var(--text-muted)">
            <div class="spinner"></div>
            <span style="font-size:var(--text-sm)">Claude is analyzing your finances…</span>
          </div>
        </div>`;
      panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    const result = await _getAdvice(category);
    _isLoading = false;

    if (!panel) return;

    if (result.error === 'NO_KEY') {
      panel.innerHTML = `
        <div class="advisor-result-header">
          <div style="font-weight:700">${cat.label} Advice</div>
        </div>
        <div class="advisor-result-body">
          <div style="background:rgba(245,158,11,0.08);border:1px solid rgba(245,158,11,0.2);border-radius:var(--radius-lg);padding:var(--space-5);text-align:center">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--warning-400)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin:0 auto var(--space-3)"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
            <p style="font-weight:600;margin-bottom:var(--space-2)">Claude API Key Required</p>
            <p style="font-size:var(--text-sm);color:var(--text-muted);margin-bottom:var(--space-4)">Go to <strong>Settings → Claude AI Configuration</strong> and enter your API key to unlock AI advice.</p>
            <button class="btn btn-primary" onclick="App.navigateTo('settings')">Open Settings</button>
          </div>
        </div>`;
      return;
    }

    if (result.error) {
      panel.innerHTML = `
        <div class="advisor-result-header">
          <div style="font-weight:700">${cat.label} Advice</div>
        </div>
        <div class="advisor-result-body">
          <div style="background:rgba(239,68,68,0.08);border:1px solid rgba(239,68,68,0.2);border-radius:var(--radius-lg);padding:var(--space-5)">
            <p style="font-weight:600;color:var(--danger-400)">Error: ${result.error}</p>
            <p style="font-size:var(--text-sm);color:var(--text-muted);margin-top:var(--space-2)">${result.text}</p>
            ${result.error === 'CORS' ? '<p style="font-size:var(--text-xs);color:var(--text-muted);margin-top:var(--space-2)">Tip: Try opening the app via a local server instead of directly from the file system.</p>' : ''}
          </div>
        </div>`;
      return;
    }

    _lastAdviceText = result.text || '';
    const timestamp = new Date().toLocaleString();
    const formatted = _formatAdvice(result.text);

    panel.innerHTML = `
      <div class="advisor-result-header">
        <div style="display:flex;align-items:center;gap:var(--space-3)">
          <div class="advisor-result-icon" style="background:${cat.color}20;color:${cat.color}">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${cat.icon}"/></svg>
          </div>
          <div>
            <div style="font-weight:700;font-size:var(--text-base)">${cat.label} Advice</div>
            <div style="font-size:var(--text-xs);color:var(--text-muted)">Generated ${timestamp} · Powered by Claude</div>
          </div>
        </div>
        <div style="display:flex;gap:var(--space-2)">
          <button class="btn btn-success btn-sm" onclick="AIAdvisor.saveAdvice('${category}')">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
            Save Advice
          </button>
          <button class="btn btn-ghost btn-sm" onclick="AIAdvisor.getAdvice('${category}')">Regenerate</button>
        </div>
      </div>
      <div class="advisor-result-body">
        <div class="advisor-advice-text">${formatted}</div>
      </div>`;
  }

  // ── Custom question ───────────────────────────────────────
  function _renderCustomInput() {
    // Already in HTML, just ensure event is bound
  }

  async function askCustom() {
    const inp = document.getElementById('advisor-custom-input');
    const question = inp?.value.trim();
    if (!question) { Notifications.warning('Question needed', 'Please type a question first'); return; }
    if (_isLoading) return;

    // Show result with custom category
    const catCustom = { key: 'custom', label: 'Custom Question', icon: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z', color: 'var(--primary-400)' };
    const panel = document.getElementById('advisor-result-panel');
    if (panel) {
      panel.style.display = 'block';
      panel.innerHTML = `
        <div class="advisor-result-header">
          <div style="font-weight:700">Your Question</div>
        </div>
        <div class="advisor-result-body">
          <p style="color:var(--text-muted);font-size:var(--text-sm);margin-bottom:var(--space-3);font-style:italic">"${question}"</p>
          <div style="display:flex;align-items:center;gap:var(--space-3);color:var(--text-muted)">
            <div class="spinner"></div><span style="font-size:var(--text-sm)">Analyzing…</span>
          </div>
        </div>`;
      panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    _isLoading = true;
    const result = await _getAdvice('custom', question);
    _isLoading = false;

    if (!panel) return;

    if (result.error === 'NO_KEY') {
      panel.innerHTML = `<div class="advisor-result-body"><div style="padding:var(--space-5);text-align:center;color:var(--warning-400)">Please add your Claude API key in Settings first.</div></div>`;
      return;
    }

    _lastAdviceText = result.text || '';
    _lastQuestion = question;

    const formatted = _formatAdvice(result.text || result.error || 'No response');
    const safeQ = question.replace(/"/g, '&quot;');

    panel.innerHTML = `
      <div class="advisor-result-header">
        <div>
          <div style="font-weight:700">AI Response</div>
          <div style="font-size:var(--text-xs);color:var(--text-muted);font-style:italic">"${safeQ}"</div>
        </div>
        <div style="display:flex;gap:var(--space-2)">
          <button class="btn btn-success btn-sm" onclick="AIAdvisor.saveAdvice('custom')">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
            Save
          </button>
        </div>
      </div>
      <div class="advisor-result-body">
        <div class="advisor-advice-text">${formatted}</div>
      </div>`;

    if (inp) inp.value = '';
  }

  // ── Save advice ───────────────────────────────────────────
  function saveAdvice(category) {
    const text = _lastAdviceText;
    if (!text) {
      Notifications.warning('No Advice', 'No advice text is loaded.');
      return;
    }
    const cat = ADVICE_CATEGORIES.find(c => c.key === category);
    const customQuestion = (category === 'custom') ? _lastQuestion : '';

    Store.create('savedAdvice', {
      category,
      label:    cat?.label || customQuestion || 'Custom',
      question: customQuestion,
      text:     text,
      savedAt:  new Date().toISOString(),
      color:    cat?.color || 'var(--primary-400)',
      icon:     cat?.icon || ''
    });
    Notifications.success('Advice Saved', 'Added to your saved advice collection');
    _renderSaved();
  }

  // ── Render saved advice ───────────────────────────────────
  function _renderSaved() {
    const container = document.getElementById('advisor-saved');
    if (!container) return;

    const saved = Store.getAll('savedAdvice').reverse();

    if (!saved.length) {
      container.innerHTML = `
        <div class="empty-state" style="padding:var(--space-8)">
          <div style="width:48px;height:48px;background:var(--bg-elevated);border-radius:50%;display:flex;align-items:center;justify-content:center;margin:0 auto var(--space-3)">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/></svg>
          </div>
          <p style="color:var(--text-muted);font-size:var(--text-sm)">No saved advice yet — generate advice above and click "Save Advice"</p>
        </div>`;
      return;
    }

    container.innerHTML = saved.map(s => {
      const formatted = _formatAdvice(s.text);
      const dateStr = new Date(s.savedAt).toLocaleDateString();
      return `
        <div class="saved-advice-card">
          <div class="saved-advice-header">
            <div style="display:flex;align-items:center;gap:var(--space-3)">
              ${s.icon ? `<div style="width:32px;height:32px;background:${s.color}20;border-radius:var(--radius-md);display:flex;align-items:center;justify-content:center;flex-shrink:0;color:${s.color}">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${s.icon}"/></svg>
              </div>` : ''}
              <div>
                <div style="font-weight:600;font-size:var(--text-sm)">${s.label}</div>
                ${s.question ? `<div style="font-size:var(--text-xs);color:var(--text-muted);font-style:italic">"${Utils.truncate(s.question, 50)}"</div>` : ''}
                <div style="font-size:10px;color:var(--text-muted)">${dateStr}</div>
              </div>
            </div>
            <button class="table-action-btn delete" onclick="AIAdvisor.deleteAdvice('${s.id}')" title="Delete">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
            </button>
          </div>
          <div class="saved-advice-body collapsed" id="advice-body-${s.id}">
            <div class="advisor-advice-text">${formatted}</div>
          </div>
          <button class="saved-advice-toggle" onclick="AIAdvisor.toggleAdvice('${s.id}', this)">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="toggle-chevron"><polyline points="6 9 12 15 18 9"/></svg>
            Show advice
          </button>
        </div>`;
    }).join('');
  }

  function toggleAdvice(id, btn) {
    const body = document.getElementById(`advice-body-${id}`);
    if (!body) return;
    const isCollapsed = body.classList.toggle('collapsed');
    const chevron = btn.querySelector('.toggle-chevron');
    if (chevron) chevron.style.transform = isCollapsed ? '' : 'rotate(180deg)';
    btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="toggle-chevron" style="transform:${isCollapsed ? '' : 'rotate(180deg)'}"><polyline points="6 9 12 15 18 9"/></svg> ${isCollapsed ? 'Show advice' : 'Hide advice'}`;
  }

  function deleteAdvice(id) {
    Notifications.confirm('Delete saved advice?', 'This cannot be undone.', () => {
      Store.remove('savedAdvice', id);
      _renderSaved();
    });
  }

  return { init, render, getAdvice, saveAdvice, askCustom, toggleAdvice, deleteAdvice };
})();
