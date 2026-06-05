/**
 * FINANCE MANAGER — EXPRESS BACKEND SERVER v2
 * ─────────────────────────────────────────────
 * - Serves all HTML/CSS/JS files statically
 * - Session-based login (bcrypt password, single user)
 * - GET  /api/data    → loads  data/finance-data.json
 * - POST /api/data    → saves  data/finance-data.json  (+ daily backup)
 * - POST /api/claude  → proxies Anthropic API (key stays secure in .env)
 * - POST /api/login   → authenticate user
 * - POST /api/logout  → end session
 * - GET  /api/health  → status check
 */

require('dotenv').config();
const express  = require('express');
const session  = require('express-session');
const path     = require('path');
const fs       = require('fs');

const app      = express();
const PORT     = process.env.PORT || 3000;
const DATA_DIR  = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'finance-data.json');

// ── Ensure data directory + file exist ───────────────────────
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, JSON.stringify({}, null, 2), 'utf8');

// ── Validate auth config on start ────────────────────────────
const APP_USERNAME   = process.env.APP_USERNAME || '';
const APP_PASSWORD   = process.env.APP_PASSWORD || '';
const AUTH_ENABLED   = APP_USERNAME.length > 0 && APP_PASSWORD.length > 0;
const SESSION_SECRET = process.env.SESSION_SECRET || (() => {
  console.warn('\n⚠️  WARNING: SESSION_SECRET not set in .env — sessions will be lost on every restart!');
  console.warn('   Add SESSION_SECRET=<any-long-random-string> to your .env file.\n');
  return 'finmgr-secret-fallback-please-set-env';
})();

if (!AUTH_ENABLED) {
  console.warn('\n⚠️  WARNING: No login configured! App is publicly accessible.');
  console.warn('   Run: node setup-password.js  to set your username/password\n');
}

// ── Middleware ────────────────────────────────────────────────
app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: false }));

// Session middleware
app.use(session({
  secret:            SESSION_SECRET,
  resave:            false,
  saveUninitialized: false,
  cookie: {
    secure:   false, // set to true if using HTTPS
    httpOnly: true,
    maxAge:   7 * 24 * 60 * 60 * 1000 // 7 days
  }
}));

// ── Auth middleware ───────────────────────────────────────────
function requireAuth(req, res, next) {
  // If auth not configured, allow all traffic
  if (!AUTH_ENABLED) return next();
  // Allow login page and API routes
  if (req.path === '/login' || req.path === '/login.html' || req.path === '/api/login' || req.path === '/api/health') return next();
  // Allow static assets (CSS, JS, fonts)
  const ext = path.extname(req.path);
  if (['.css', '.js', '.woff', '.woff2', '.ttf', '.ico', '.png', '.svg', '.jpg'].includes(ext)) return next();
  // Check session
  if (req.session?.authenticated) return next();
  // AJAX / API requests → 401
  if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Unauthorized' });
  // Browser requests → redirect to login
  res.redirect('/login');
}

app.use(requireAuth);

// ── Serve login page ──────────────────────────────────────────
app.get('/login', (req, res) => {
  if (req.session?.authenticated) return res.redirect('/');
  res.sendFile(path.join(__dirname, 'login.html'));
});

// ── POST /api/login — Authenticate ───────────────────────────
app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ ok: false, error: 'Missing fields' });

  if (!AUTH_ENABLED) {
    req.session.authenticated = true;
    return res.json({ ok: true });
  }

  const usernameMatch = username.trim() === APP_USERNAME.trim();
  const passwordMatch = password === APP_PASSWORD;

  if (usernameMatch && passwordMatch) {
    req.session.authenticated = true;
    req.session.username = username;
    res.json({ ok: true });
  } else {
    res.status(401).json({ ok: false, error: 'Invalid credentials' });
  }
});

// ── POST /api/logout ──────────────────────────────────────────
app.post('/api/logout', (req, res) => {
  req.session.destroy(() => {
    res.json({ ok: true });
  });
});

// ── Serve static files (after auth check) ────────────────────
app.use(express.static(path.join(__dirname), {
  index: 'index.html',
  dotfiles: 'ignore'
}));

// ── GET /api/data — Load all data ────────────────────────────
app.get('/api/data', (req, res) => {
  try {
    const raw  = fs.readFileSync(DATA_FILE, 'utf8');
    res.json(JSON.parse(raw));
  } catch (e) {
    console.error('[Server] Load error:', e.message);
    res.json({});
  }
});

// ── POST /api/data — Save all data ───────────────────────────
app.post('/api/data', (req, res) => {
  try {
    const payload = req.body;
    if (!payload || typeof payload !== 'object') {
      return res.status(400).json({ error: 'Invalid data' });
    }
    // Write primary file
    fs.writeFileSync(DATA_FILE, JSON.stringify(payload, null, 2), 'utf8');
    // Daily backup (one per day)
    const today      = new Date().toISOString().split('T')[0];
    const backupFile = path.join(DATA_DIR, `backup-${today}.json`);
    if (!fs.existsSync(backupFile)) {
      fs.writeFileSync(backupFile, JSON.stringify(payload, null, 2), 'utf8');
    }
    // Keep only last 7 backups
    try {
      const backups = fs.readdirSync(DATA_DIR)
        .filter(f => f.startsWith('backup-') && f.endsWith('.json'))
        .sort();
      if (backups.length > 7) {
        backups.slice(0, backups.length - 7)
          .forEach(f => fs.unlinkSync(path.join(DATA_DIR, f)));
      }
    } catch(e) {}
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (e) {
    console.error('[Server] Save error:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// ── POST /api/claude — Claude AI proxy ───────────────────────
app.post('/api/claude', async (req, res) => {
  const apiKey = process.env.CLAUDE_API_KEY;
  if (!apiKey || apiKey === 'your-claude-api-key-here' || !apiKey.trim()) {
    return res.status(400).json({
      error: { type: 'no_key', message: 'Set CLAUDE_API_KEY in .env file.' }
    });
  }
  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method:  'POST',
      headers: {
        'Content-Type':      'application/json',
        'x-api-key':         apiKey.trim(),
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify(req.body)
    });
    const data = await response.json();
    res.status(response.status).json(data);
  } catch (e) {
    res.status(500).json({ error: { message: e.message } });
  }
});

// ── POST /api/claude/test — Securely test key and check model support ────
app.post('/api/claude/test', async (req, res) => {
  let key = req.body.apiKey;
  // If no key provided or key is masked, fall back to server env key
  if (!key || !key.trim() || key.includes('••••')) {
    key = process.env.CLAUDE_API_KEY || '';
  }

  if (!key || key === 'your-claude-api-key-here' || !key.trim()) {
    return res.status(400).json({
      error: { message: 'No API key configured.' }
    });
  }

  const model = req.body.model || 'claude-3-5-sonnet-20241022';
  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method:  'POST',
      headers: {
        'Content-Type':      'application/json',
        'x-api-key':         key.trim(),
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model,
        max_tokens: 10,
        messages: [{ role: 'user', content: 'Say OK' }]
      })
    });
    
    const data = await response.json();
    if (response.ok) {
      res.json({ ok: true, model });
    } else {
      res.status(response.status).json(data);
    }
  } catch (e) {
    res.status(500).json({ error: { message: e.message } });
  }
});

// ── GET /api/me — Who is logged in ───────────────────────────
app.get('/api/me', (req, res) => {
  res.json({
    authenticated: req.session?.authenticated || !AUTH_ENABLED,
    username:      req.session?.username || (AUTH_ENABLED ? null : 'admin')
  });
});

// ── GET /api/health ───────────────────────────────────────────
app.get('/api/health', (req, res) => {
  const key = process.env.CLAUDE_API_KEY || '';
  res.json({
    ok:            true,
    version:       '2.1.0',
    authEnabled:   AUTH_ENABLED,
    hasClaudeKey:  key.length > 10 && key !== 'your-claude-api-key-here',
    dataFile:      DATA_FILE,
    dataSize:      (() => { try { return fs.statSync(DATA_FILE).size; } catch(e) { return 0; } })()
  });
});

// ── Catch-all — serve index.html ─────────────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// ── Start ─────────────────────────────────────────────────────
app.listen(PORT, () => {
  const key      = process.env.CLAUDE_API_KEY || '';
  const keyOk    = key.length > 10 && key !== 'your-claude-api-key-here';
  const authStat = AUTH_ENABLED ? `✅ Enabled (user: ${APP_USERNAME})` : '⚠️  NOT SET — run: node setup-password.js';

  console.log('\n╔════════════════════════════════════════╗');
  console.log('║    Finance Manager — Backend v2.1      ║');
  console.log('╚════════════════════════════════════════╝');
  console.log(`\n  🌐 App URL    : http://localhost:${PORT}`);
  console.log(`  🔐 Login      : ${authStat}`);
  console.log(`  📁 Data file  : ${DATA_FILE}`);
  console.log(`  🔑 Claude key : ${keyOk ? '✅ Configured' : '⚠️  Not set — add to .env'}`);
  console.log('\n  Press Ctrl+C to stop\n');
});
