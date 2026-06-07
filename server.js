/**
 * FINANCE MANAGER — EXPRESS BACKEND v3.0
 * Multi-User Edition
 * ─────────────────────────────────────────────
 * - Per-user data isolation (data/users/{id}.json)
 * - POST /api/signup  → create account
 * - POST /api/login   → authenticate
 * - POST /api/logout  → end session
 * - GET  /api/data    → load current user's data
 * - POST /api/data    → save current user's data
 * - GET  /api/me      → current user info
 * - GET  /api/admin/users → superadmin: list all users
 * - POST /api/claude  → proxy Anthropic API
 * - GET  /api/health  → status check
 */

require('dotenv').config();
const express  = require('express');
const session  = require('express-session');
const path     = require('path');
const fs       = require('fs');
const crypto   = require('crypto');

const app    = express();
const PORT   = process.env.PORT || 3000;

// ── Directory paths ───────────────────────────────────────────
const DATA_DIR   = path.join(__dirname, 'data');
const USERS_DIR  = path.join(DATA_DIR, 'users');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const LEGACY_FILE = path.join(DATA_DIR, 'finance-data.json');

// ── Ensure directories exist ──────────────────────────────────
if (!fs.existsSync(DATA_DIR))  fs.mkdirSync(DATA_DIR,  { recursive: true });
if (!fs.existsSync(USERS_DIR)) fs.mkdirSync(USERS_DIR, { recursive: true });

// ── Password hashing (built-in crypto — no bcrypt needed) ─────
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  try {
    const [salt, hash] = stored.split(':');
    if (!salt || !hash) return false;
    const testHash = crypto.scryptSync(password, salt, 64).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(testHash, 'hex'));
  } catch(e) { return false; }
}

// ── Users store helpers ───────────────────────────────────────
function loadUsers() {
  try { return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8')); }
  catch(e) { return []; }
}

function saveUsers(users) {
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
}

// ── Per-user data helpers ─────────────────────────────────────
function userDataFile(userId) {
  return path.join(USERS_DIR, `${userId}.json`);
}

function loadUserData(userId) {
  try { return JSON.parse(fs.readFileSync(userDataFile(userId), 'utf8')); }
  catch(e) { return {}; }
}

const EMPTY_DATA = {
  projects: [], payments: [], expenses: [], friendEvents: [],
  liabilities: [], receivables: [], transactions: [], settings: {},
  notifications: [], jobs: [], workBoards: [], aiMessages: [],
  savedAdvice: [], budgets: [], recurringExpenses: []
};

function saveUserData(userId, data) {
  const file = userDataFile(userId);
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');

  // Daily backup
  const today      = new Date().toISOString().split('T')[0];
  const backupDir  = path.join(USERS_DIR, 'backups');
  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
  const backupFile = path.join(backupDir, `${userId}-${today}.json`);
  if (!fs.existsSync(backupFile)) {
    fs.writeFileSync(backupFile, JSON.stringify(data, null, 2), 'utf8');
  }
  // Keep only last 7 backups per user
  try {
    const all = fs.readdirSync(backupDir)
      .filter(f => f.startsWith(`${userId}-`) && f.endsWith('.json'))
      .sort();
    if (all.length > 7) {
      all.slice(0, all.length - 7).forEach(f => fs.unlinkSync(path.join(backupDir, f)));
    }
  } catch(e) {}
}

// ── First-run: create superadmin from .env ────────────────────
const APP_USERNAME   = process.env.APP_USERNAME   || '';
const APP_PASSWORD   = process.env.APP_PASSWORD   || '';
const SESSION_SECRET = process.env.SESSION_SECRET || (() => {
  console.warn('⚠️  SESSION_SECRET not set — sessions lost on restart! Add to .env');
  return 'finmgr-fallback-secret-set-env';
})();

if (!fs.existsSync(USERS_FILE)) {
  const users = [];
  if (APP_USERNAME && APP_PASSWORD) {
    const adminId = crypto.randomBytes(8).toString('hex');
    users.push({
      id:        adminId,
      username:  APP_USERNAME,
      email:     '',
      password:  hashPassword(APP_PASSWORD),
      role:      'superadmin',
      createdAt: new Date().toISOString()
    });
    saveUsers(users);

    // Migrate existing data → superadmin's file
    if (fs.existsSync(LEGACY_FILE)) {
      fs.copyFileSync(LEGACY_FILE, userDataFile(adminId));
      console.log(`[Server] Migrated existing data → superadmin (${APP_USERNAME})`);
    } else {
      fs.writeFileSync(userDataFile(adminId), JSON.stringify(EMPTY_DATA, null, 2), 'utf8');
    }
    console.log(`[Server] Superadmin created: ${APP_USERNAME}`);
  } else {
    saveUsers([]);
    console.warn('[Server] No APP_USERNAME/APP_PASSWORD in .env — no superadmin created');
  }
}

// ── Middleware ────────────────────────────────────────────────
app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: false }));
app.use(session({
  secret:            SESSION_SECRET,
  resave:            false,
  saveUninitialized: false,
  cookie: { secure: false, httpOnly: true, maxAge: 7 * 24 * 60 * 60 * 1000 }
}));

// ── Auth guard ────────────────────────────────────────────────
function requireAuth(req, res, next) {
  // Public paths (no login required)
  const publicPaths = ['/login', '/login.html', '/api/login', '/api/signup', '/api/health'];
  if (publicPaths.includes(req.path)) return next();

  // Static assets (CSS/JS/fonts) always allowed
  const ext = path.extname(req.path);
  if (['.css','.js','.woff','.woff2','.ttf','.ico','.png','.svg','.jpg','.webp'].includes(ext)) return next();

  // Session check
  if (req.session?.userId) return next();

  // API → 401 JSON
  if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Unauthorized' });

  // Browser → redirect to login
  res.redirect('/login');
}
app.use(requireAuth);

// ── Serve login page ──────────────────────────────────────────
app.get('/login', (req, res) => {
  if (req.session?.userId) return res.redirect('/');
  res.sendFile(path.join(__dirname, 'login.html'));
});

// ── POST /api/login ───────────────────────────────────────────
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password)
    return res.status(400).json({ ok: false, error: 'Username and password required' });

  const users = loadUsers();
  const user  = users.find(u => u.username.toLowerCase() === username.trim().toLowerCase());
  if (!user) return res.status(401).json({ ok: false, error: 'Invalid username or password' });

  // Support both hashed (new) and plain-text (legacy .env) passwords
  const valid = user.password.includes(':')
    ? verifyPassword(password, user.password)
    : password === user.password;

  if (!valid) return res.status(401).json({ ok: false, error: 'Invalid username or password' });

  req.session.userId   = user.id;
  req.session.username = user.username;
  req.session.role     = user.role || 'user';

  res.json({ ok: true, username: user.username, role: user.role || 'user' });
});

// ── POST /api/signup ──────────────────────────────────────────
app.post('/api/signup', (req, res) => {
  const { username, email, password } = req.body;
  if (!username?.trim() || !password)
    return res.status(400).json({ ok: false, error: 'Username and password are required' });
  if (username.trim().length < 3)
    return res.status(400).json({ ok: false, error: 'Username must be at least 3 characters' });
  if (password.length < 6)
    return res.status(400).json({ ok: false, error: 'Password must be at least 6 characters' });
  if (!/^[a-zA-Z0-9_.-]+$/.test(username.trim()))
    return res.status(400).json({ ok: false, error: 'Username can only contain letters, numbers, _ . -' });

  const users  = loadUsers();
  const exists = users.find(u => u.username.toLowerCase() === username.trim().toLowerCase());
  if (exists) return res.status(409).json({ ok: false, error: 'Username is already taken' });

  const userId = crypto.randomBytes(8).toString('hex');
  const newUser = {
    id:        userId,
    username:  username.trim(),
    email:     (email || '').trim(),
    password:  hashPassword(password),
    role:      'user',
    createdAt: new Date().toISOString()
  };

  users.push(newUser);
  saveUsers(users);
  fs.writeFileSync(userDataFile(userId), JSON.stringify(EMPTY_DATA, null, 2), 'utf8');

  // Auto-login
  req.session.userId   = userId;
  req.session.username = newUser.username;
  req.session.role     = 'user';

  res.json({ ok: true, username: newUser.username, role: 'user' });
});

// ── POST /api/logout ──────────────────────────────────────────
app.post('/api/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

// ── Static files (after auth) ─────────────────────────────────
app.use(express.static(path.join(__dirname), { index: 'index.html', dotfiles: 'ignore' }));

// ── GET /api/data ─────────────────────────────────────────────
app.get('/api/data', (req, res) => {
  if (!req.session?.userId) return res.status(401).json({ error: 'Unauthorized' });
  res.json(loadUserData(req.session.userId));
});

// ── POST /api/data ────────────────────────────────────────────
app.post('/api/data', (req, res) => {
  if (!req.session?.userId) return res.status(401).json({ error: 'Unauthorized' });
  const payload = req.body;
  if (!payload || typeof payload !== 'object')
    return res.status(400).json({ error: 'Invalid payload' });
  saveUserData(req.session.userId, payload);
  res.json({ ok: true, savedAt: new Date().toISOString() });
});

// ── POST /api/claude — AI proxy ───────────────────────────────
app.post('/api/claude', async (req, res) => {
  if (!req.session?.userId) return res.status(401).json({ error: 'Unauthorized' });
  const apiKey = process.env.CLAUDE_API_KEY;
  if (!apiKey || apiKey === 'your-claude-api-key-here' || !apiKey.trim())
    return res.status(400).json({ error: { type: 'no_key', message: 'Set CLAUDE_API_KEY in .env' } });
  try {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method:  'POST',
      headers: { 'Content-Type':'application/json', 'x-api-key': apiKey.trim(), 'anthropic-version':'2023-06-01' },
      body:    JSON.stringify(req.body)
    });
    res.status(resp.status).json(await resp.json());
  } catch(e) {
    res.status(500).json({ error: { message: e.message } });
  }
});

// ── POST /api/claude/test ─────────────────────────────────────
app.post('/api/claude/test', async (req, res) => {
  let key = req.body.apiKey;
  if (!key || key.includes('••••')) key = process.env.CLAUDE_API_KEY || '';
  if (!key || !key.trim())
    return res.status(400).json({ error: { message: 'No API key configured' } });
  try {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method:  'POST',
      headers: { 'Content-Type':'application/json', 'x-api-key': key.trim(), 'anthropic-version':'2023-06-01' },
      body:    JSON.stringify({ model: req.body.model || 'claude-3-5-sonnet-20241022', max_tokens: 10, messages: [{ role:'user', content:'Say OK' }] })
    });
    const data = await resp.json();
    resp.ok ? res.json({ ok: true, model: req.body.model }) : res.status(resp.status).json(data);
  } catch(e) {
    res.status(500).json({ error: { message: e.message } });
  }
});

// ── GET /api/me ───────────────────────────────────────────────
app.get('/api/me', (req, res) => {
  if (!req.session?.userId) return res.json({ authenticated: false });
  res.json({
    authenticated: true,
    userId:   req.session.userId,
    username: req.session.username,
    role:     req.session.role || 'user'
  });
});

// ── GET /api/admin/users (superadmin only) ────────────────────
app.get('/api/admin/users', (req, res) => {
  if (req.session?.role !== 'superadmin')
    return res.status(403).json({ error: 'Superadmin access required' });
  const users = loadUsers().map(({ id, username, email, role, createdAt }) =>
    ({ id, username, email, role, createdAt })
  );
  res.json(users);
});

// ── DELETE /api/admin/users/:id (superadmin only) ─────────────
app.delete('/api/admin/users/:id', (req, res) => {
  if (req.session?.role !== 'superadmin')
    return res.status(403).json({ error: 'Superadmin access required' });
  if (req.params.id === req.session.userId)
    return res.status(400).json({ error: 'Cannot delete yourself' });
  const users = loadUsers().filter(u => u.id !== req.params.id);
  saveUsers(users);
  // Optionally delete data file
  try { fs.unlinkSync(userDataFile(req.params.id)); } catch(e) {}
  res.json({ ok: true });
});

// ── GET /api/health ───────────────────────────────────────────
app.get('/api/health', (req, res) => {
  const key   = process.env.CLAUDE_API_KEY || '';
  const users = loadUsers();
  res.json({
    ok:          true,
    version:     '3.0.0',
    multiUser:   true,
    userCount:   users.length,
    hasClaudeKey: key.length > 10 && key !== 'your-claude-api-key-here'
  });
});

// ── Catch-all ─────────────────────────────────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// ── Start ─────────────────────────────────────────────────────
app.listen(PORT, () => {
  const users = loadUsers();
  const key   = process.env.CLAUDE_API_KEY || '';
  const keyOk = key.length > 10 && key !== 'your-claude-api-key-here';
  const admin = users.find(u => u.role === 'superadmin');

  console.log('\n╔══════════════════════════════════════════╗');
  console.log('║  Finance Manager — Backend v3.0          ║');
  console.log('║  Multi-User Edition                      ║');
  console.log('╚══════════════════════════════════════════╝');
  console.log(`\n  🌐 URL        : http://localhost:${PORT}`);
  console.log(`  👑 Superadmin : ${admin ? admin.username : '⚠️  none — set APP_USERNAME/APP_PASSWORD in .env'}`);
  console.log(`  👥 Users      : ${users.length} registered`);
  console.log(`  🔑 Claude key : ${keyOk ? '✅ Configured' : '⚠️  Not set'}`);
  console.log('\n  Press Ctrl+C to stop\n');
});
