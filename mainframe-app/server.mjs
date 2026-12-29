import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { randomBytes, randomInt, createHash, createHmac, scryptSync, timingSafeEqual } from 'node:crypto'
import { createReadStream, mkdirSync, statSync } from 'node:fs'
import { dirname, extname, isAbsolute, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = globalThis.__WAREDIGITISE_CLOUDFLARE__ ? '/' : dirname(fileURLToPath(import.meta.url))
const env = globalThis.__WAREDIGITISE_ENV__ || process.env
const injectedDatabase = globalThis.__WAREDIGITISE_DATABASE__
const configuredDbPath = env.WAREDIGITISE_DB
if (!injectedDatabase && env.NODE_ENV === 'production' && (!configuredDbPath || !isAbsolute(configuredDbPath))) {
  throw new Error('Production requires WAREDIGITISE_DB to be an absolute path on persistent storage.')
}
const dbPath = configuredDbPath ? resolve(configuredDbPath) : join(root, 'data', 'waredigitise.sqlite')
if (!injectedDatabase) mkdirSync(dirname(dbPath), { recursive: true })
const db = injectedDatabase || new DatabaseSync(dbPath)
db.exec(`PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS warehouses (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, username TEXT, email TEXT NOT NULL UNIQUE COLLATE NOCASE, email_verified INTEGER NOT NULL DEFAULT 0, role TEXT NOT NULL CHECK(role IN ('super_admin','warehouse_admin','staff')), warehouse_id TEXT REFERENCES warehouses(id), password_salt TEXT, password_hash TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS auth_tokens (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK(kind IN ('verify_email','password_reset')), expires_at INTEGER NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS invitations (id TEXT, token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('warehouse_admin','staff')), warehouse_id TEXT NOT NULL REFERENCES warehouses(id), page_access TEXT NOT NULL DEFAULT '', expires_at INTEGER NOT NULL, created_by TEXT NOT NULL REFERENCES users(id));
CREATE TABLE IF NOT EXISTS staff_pins (id TEXT PRIMARY KEY, warehouse_id TEXT NOT NULL REFERENCES warehouses(id), name TEXT NOT NULL, pin_salt TEXT NOT NULL, pin_hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS attendance_events (id TEXT PRIMARY KEY, staff_id TEXT NOT NULL REFERENCES staff_pins(id) ON DELETE CASCADE, warehouse_id TEXT NOT NULL REFERENCES warehouses(id), type TEXT NOT NULL CHECK(type IN ('clock_in','lunch_out','lunch_in','clock_out')), at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS user_page_access (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, page_id TEXT NOT NULL, PRIMARY KEY(user_id,page_id));
CREATE TABLE IF NOT EXISTS suppliers (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE);
CREATE TABLE IF NOT EXISTS categories (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE);
CREATE TABLE IF NOT EXISTS product_types (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE);
CREATE TABLE IF NOT EXISTS warehouse_catalog (id TEXT PRIMARY KEY, warehouse_id TEXT NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK(kind IN ('suppliers','categories','productTypes')), name TEXT NOT NULL COLLATE NOCASE, UNIQUE(warehouse_id,kind,name));
CREATE TABLE IF NOT EXISTS loads (id TEXT PRIMARY KEY, supplier TEXT NOT NULL, reference TEXT NOT NULL, code TEXT NOT NULL, product_type TEXT NOT NULL, category TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '', warehouse_id TEXT NOT NULL REFERENCES warehouses(id), received_at TEXT NOT NULL, created_by TEXT NOT NULL REFERENCES users(id));
CREATE TABLE IF NOT EXISTS stocks (id TEXT PRIMARY KEY, load_id TEXT NOT NULL REFERENCES loads(id) ON DELETE CASCADE, position INTEGER NOT NULL, gross_weight REAL NOT NULL CHECK(gross_weight > 0), package_weight REAL CHECK(package_weight IS NULL OR package_weight >= 0), net_weight REAL CHECK(net_weight IS NULL OR net_weight >= 0), total_items INTEGER CHECK(total_items IS NULL OR total_items >= 1), note TEXT NOT NULL DEFAULT '', stage TEXT NOT NULL CHECK(stage IN ('Received','Processing','Ready to dispatch','Dispatched')), updated_at TEXT NOT NULL, UNIQUE(load_id, position));
CREATE TABLE IF NOT EXISTS processing_runs (id TEXT PRIMARY KEY, warehouse_id TEXT NOT NULL REFERENCES warehouses(id), created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS processing_run_stocks (run_id TEXT NOT NULL REFERENCES processing_runs(id) ON DELETE CASCADE, stock_id TEXT NOT NULL UNIQUE REFERENCES stocks(id) ON DELETE CASCADE, PRIMARY KEY(run_id,stock_id));
CREATE TABLE IF NOT EXISTS processing_products (id TEXT PRIMARY KEY, run_id TEXT NOT NULL REFERENCES processing_runs(id) ON DELETE CASCADE, name TEXT NOT NULL, weight_kg REAL NOT NULL CHECK(weight_kg > 0), total_items INTEGER CHECK(total_items IS NULL OR total_items >= 1), note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS dispatch_runs (id TEXT PRIMARY KEY, warehouse_id TEXT NOT NULL REFERENCES warehouses(id), created_by TEXT NOT NULL REFERENCES users(id), dispatch_reference TEXT NOT NULL, carrier TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', dispatched_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS dispatch_run_stocks (run_id TEXT NOT NULL REFERENCES dispatch_runs(id) ON DELETE CASCADE, stock_id TEXT NOT NULL UNIQUE REFERENCES stocks(id) ON DELETE CASCADE, PRIMARY KEY(run_id,stock_id));
CREATE TABLE IF NOT EXISTS audit_log (id TEXT PRIMARY KEY, warehouse_id TEXT, actor_user_id TEXT, action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, window_start INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS stocks_stage_idx ON stocks(stage);
CREATE INDEX IF NOT EXISTS loads_warehouse_idx ON loads(warehouse_id, received_at);
CREATE INDEX IF NOT EXISTS processing_runs_warehouse_idx ON processing_runs(warehouse_id, created_at);`)

if (!injectedDatabase && !db.prepare('PRAGMA table_info(users)').all().some(column => column.name === 'username')) db.exec('ALTER TABLE users ADD COLUMN username TEXT')
if (!injectedDatabase && !db.prepare('PRAGMA table_info(users)').all().some(column => column.name === 'email_verified')) db.exec('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0')
db.exec("UPDATE users SET email_verified=1 WHERE email LIKE '%@local.waredigitise' OR email LIKE '%@local.invalid'")
if (!injectedDatabase && !db.prepare('PRAGMA table_info(stocks)').all().some(column => column.name === 'total_items')) db.exec('ALTER TABLE stocks ADD COLUMN total_items INTEGER')
if (!injectedDatabase && !db.prepare('PRAGMA table_info(processing_products)').all().some(column => column.name === 'total_items')) db.exec('ALTER TABLE processing_products ADD COLUMN total_items INTEGER')
if (!injectedDatabase && !db.prepare('PRAGMA table_info(invitations)').all().some(column => column.name === 'page_access')) db.exec("ALTER TABLE invitations ADD COLUMN page_access TEXT NOT NULL DEFAULT ''")
db.exec('CREATE INDEX IF NOT EXISTS dispatch_runs_warehouse_idx ON dispatch_runs(warehouse_id, dispatched_at)')
// Migration-safe column adds (works for Node SQLite and the Cloudflare Durable Object wrapper).
const addColumn = (table, column, definition) => { try { db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`) } catch { /* already exists */ } }
addColumn('users', 'account_type', "TEXT NOT NULL DEFAULT 'user'")
addColumn('auth_tokens', 'attempts', 'INTEGER NOT NULL DEFAULT 0')
addColumn('invitations', 'id', 'TEXT')
addColumn('stocks', 'stock_number', 'TEXT')
addColumn('users', 'mfa_secret', 'TEXT')
addColumn('users', 'mfa_pending_secret', 'TEXT')
addColumn('users', 'mfa_enabled', 'INTEGER NOT NULL DEFAULT 0')
db.exec("UPDATE stocks SET stock_number=id WHERE stock_number IS NULL OR stock_number=''")
db.exec("UPDATE users SET account_type='tablet' WHERE account_type!='tablet' AND email LIKE '%@local.waredigitise' AND name LIKE 'Time clock tablet%'")
db.exec("DELETE FROM user_page_access WHERE user_id IN (SELECT id FROM users WHERE account_type='tablet')")
for (const row of db.prepare('SELECT token_hash FROM invitations WHERE id IS NULL').all()) db.prepare('UPDATE invitations SET id=? WHERE token_hash=?').run(`inv-${randomBytes(12).toString('hex')}`, row.token_hash)
try { db.exec('CREATE UNIQUE INDEX IF NOT EXISTS invitations_id_unique ON invitations(id)') } catch {}
// Invalidate legacy verification codes stored as a bare sha256(code) (no user binding).
db.exec("DELETE FROM auth_tokens WHERE kind='verify_email' AND typeof(created_at)='integer'")
db.exec("UPDATE users SET username=email WHERE username IS NULL OR username=''; CREATE UNIQUE INDEX IF NOT EXISTS users_username_unique ON users(username COLLATE NOCASE)")

const transact = (callback) => {
  if (typeof db.transactionSync === 'function') return db.transactionSync(callback)
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = callback()
    db.exec('COMMIT')
    return result
  } catch (error) {
    try { db.exec('ROLLBACK') } catch {}
    throw error
  }
}

const warehouses = [['wh-london', 'London Central'], ['wh-manchester', 'Manchester North'], ['wh-bristol', 'Bristol West']]
for (const [id, name] of warehouses) db.prepare('INSERT OR IGNORE INTO warehouses(id,name) VALUES(?,?)').run(id, name)
const seedCatalog = (table, values) => { for (const name of values) db.prepare(`INSERT OR IGNORE INTO ${table}(id,name) VALUES(?,?)`).run(randomBytes(12).toString('hex'), name) }
seedCatalog('suppliers', ['Northstar Supply Co.', 'PackRight UK', 'HomeWorks Ltd.', 'Voltline Distribution'])
seedCatalog('categories', ['Electronics', 'Packaging', 'Home & storage', 'Raw materials', 'Other'])
seedCatalog('product_types', ['Wireless barcode scanner', 'Kraft shipping cartons · M', 'USB-C power adapter', 'Stackable storage bin · Grey'])

const id = (prefix) => `${prefix}-${randomBytes(12).toString('hex')}`
const seedWarehouseCatalog = (warehouseId) => {
  for (const [kind, table] of [['suppliers','suppliers'],['categories','categories'],['productTypes','product_types']]) {
    const insert = db.prepare('INSERT OR IGNORE INTO warehouse_catalog(id,warehouse_id,kind,name) VALUES(?,?,?,?)')
    for (const row of db.prepare(`SELECT name FROM ${table}`).all()) insert.run(id('catalog'),warehouseId,kind,row.name)
  }
}
for (const warehouse of db.prepare('SELECT id FROM warehouses').all()) seedWarehouseCatalog(warehouse.id)
const pageIds = ['overview','receiving','processing','dispatch','inventory']
const workflowStages = { receiving: ['Received'], processing: ['Received','Processing'], dispatch: ['Ready to dispatch'] }
const setPageAccess = (userId, pages) => {
  db.prepare('DELETE FROM user_page_access WHERE user_id=?').run(userId)
  const insert = db.prepare('INSERT INTO user_page_access(user_id,page_id) VALUES(?,?)')
  for (const page of [...new Set(pages)].filter(page => pageIds.includes(page))) insert.run(userId,page)
}
const pageAccessFor = (user) => user.account_type === 'tablet' ? [] : user.role === 'super_admin' || user.role === 'warehouse_admin'
  ? pageIds
  : db.prepare('SELECT page_id FROM user_page_access WHERE user_id=? ORDER BY page_id').all(user.id).map(row => row.page_id)
const canUsePage = (user, page) => pageAccessFor(user).includes(page)
// No startup page-access backfill: staff/tablet accounts only get pages explicitly granted.
const sha = (value) => createHash('sha256').update(value).digest('hex')
const passwordHash = async (password) => {
  if (!globalThis.__WAREDIGITISE_CLOUDFLARE__) {
    const salt = randomBytes(16).toString('hex')
    return { salt, hash: scryptSync(password, salt, 64).toString('hex') }
  }
  const iterations = 600_000
  const salt = randomBytes(16)
  const key = await globalThis.crypto.subtle.importKey('raw', Buffer.from(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await globalThis.crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, key, 512)
  return { salt: `pbkdf2-sha256$${iterations}$${salt.toString('hex')}`, hash: Buffer.from(bits).toString('hex') }
}
const validPassword = async (password, salt, expected) => {
  let actual
  if (salt.startsWith('pbkdf2-sha256$')) {
    const parts = salt.split('$')
    const iterations = parts.length === 3 ? Number(parts[1]) : 600_000
    const saltHex = parts.length === 3 ? parts[2] : parts[1]
    const key = await globalThis.crypto.subtle.importKey('raw', Buffer.from(password), 'PBKDF2', false, ['deriveBits'])
    const saltBytes = Buffer.from(saltHex, 'hex')
    const bits = await globalThis.crypto.subtle.deriveBits({ name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' }, key, 512)
    actual = Buffer.from(bits)
  } else {
    actual = scryptSync(password, salt, 64)
  }
  const target = Buffer.from(expected, 'hex')
  return actual.length === target.length && timingSafeEqual(actual, target)
}
const parseCookies = (header = '') => Object.fromEntries(header.split(';').map(part => part.trim().split(/=(.*)/s)).filter(([key, value]) => key && value !== undefined).map(([key, value]) => [key, decodeURIComponent(value)]))
const cookie = (token, maxAge) => `wd_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${env.NODE_ENV === 'production' ? '; Secure' : ''}`
const readBody = (req) => new Promise((resolve, reject) => {
  const type = String(req.headers['content-type'] || '')
  if (type && !type.toLowerCase().includes('application/json')) { req.resume(); reject(Object.assign(new Error('Content-Type must be application/json.'), { status: 415 })); return }
  let data = '', size = 0, rejected = false
  req.on('data', chunk => { if (rejected) return; size += chunk.length; if (size > 1_000_000) { rejected = true; reject(Object.assign(new Error('Request too large.'), { status: 413 })); return } data += chunk })
  req.on('end', () => { if (rejected) return; try { resolve(data ? JSON.parse(data) : {}) } catch { reject(Object.assign(new Error('Invalid JSON.'), { status: 400 })) } })
  req.on('error', reject)
})
const send = (res, status, value, headers = {}) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY', ...headers }); res.end(JSON.stringify(value)) }
const fail = (res, status, message) => send(res, status, { error: message })
const webRoot = resolve(root, '..')
const appDist = resolve(root, 'dist')
const mimeTypes = {
  '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.mp4': 'video/mp4', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.webp': 'image/webp', '.xml': 'application/xml; charset=utf-8',
}
const resolveInside = (base, relativePath) => {
  let decodedPath
  try { decodedPath = decodeURIComponent(relativePath) } catch { return null }
  const filePath = resolve(base, decodedPath.replace(/^[/\\]+/, ''))
  return filePath.startsWith(base + sep) ? filePath : null
}
const serveFile = (req, res, filePath) => {
  try {
    if (!statSync(filePath).isFile()) return false
    const extension = extname(filePath).toLowerCase()
    res.writeHead(200, {
      'Content-Type': mimeTypes[extension] || 'application/octet-stream',
      'Cache-Control': extension === '.html' ? 'no-cache' : 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'SAMEORIGIN',
    })
    if (req.method === 'HEAD') { res.end(); return true }
    createReadStream(filePath).pipe(res)
    return true
  } catch { return false }
}
const serveStaticRequest = (req, res, route) => {
  if (!['GET', 'HEAD'].includes(req.method) || route === '/api' || route.startsWith('/api/')) return false
  if (route === '/app') {
    res.writeHead(308, { Location: '/app/' })
    res.end()
    return true
  }
  if (route === '/app/' || route.startsWith('/app/')) {
    const relativePath = route.slice('/app/'.length)
    const filePath = resolveInside(appDist, relativePath || 'index.html')
    if (filePath && serveFile(req, res, filePath)) return true
    if (!extname(relativePath)) {
      const indexPath = resolveInside(appDist, 'index.html')
      if (indexPath && serveFile(req, res, indexPath)) return true
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Workspace build not found. Run npm run build before starting the production server.')
    return true
  }
  const isAllowedRootFile = ['/', '/index.html', '/blog.html', '/privacy.html', '/terms.html', '/roi-calculator.html', '/sitemap.xml', '/warehouse-hero-illustration.svg', '/Logo.jpeg'].includes(route)
  const isAllowedRootDirectory = route.startsWith('/assets/') || route.startsWith('/posts/')
  if (!isAllowedRootFile && !isAllowedRootDirectory) return false
  const relativePath = route === '/' ? 'index.html' : route.slice(1)
  const filePath = resolveInside(webRoot, relativePath)
  if (filePath && serveFile(req, res, filePath)) return true
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
  res.end('Page not found')
  return true
}
const userFromRequest = (req) => {
  const token = parseCookies(req.headers.cookie).wd_session
  if (!token) return null
  const session = db.prepare(`SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?`).get(sha(token))
  if (!session || session.expires_at < Date.now() || !session.active) { db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha(token)); return null }
  return session
}
const safeUser = (user) => ({ id: user.id, name: user.name, username: user.username || user.email, email: user.email, role: user.role, warehouseId: user.warehouse_id, accountType: user.account_type || 'user', pageAccess: pageAccessFor(user) })
const scopeWarehouse = (user, requested) => user.role === 'super_admin' ? requested || null : user.warehouse_id
const canManage = (user) => user.role === 'super_admin' || user.role === 'warehouse_admin'
const clean = (value, max = 160) => typeof value === 'string' ? value.trim().slice(0, max) : ''
const validEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
const appBaseUrl = (env.WAREDIGITISE_APP_URL || 'http://localhost:5173').replace(/\/$/, '')
const publicAppUrlReady = () => {
  try { return new URL(env.WAREDIGITISE_APP_URL || '').protocol === 'https:' }
  catch { return false }
}
const emailReady = () => Boolean(env.RESEND_API_KEY && env.RESEND_FROM && (env.NODE_ENV !== 'production' || publicAppUrlReady()))
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[char])
const clientIp = (req) => {
  // Behind Cloudflare the socket address is not the client; CF-Connecting-IP is set by Cloudflare.
  const cf = clean(req.headers['cf-connecting-ip'], 64)
  if (cf) return cf
  if (env.WAREDIGITISE_TRUST_PROXY === '1') {
    const forwarded = clean(String(req.headers['x-forwarded-for'] || '').split(',')[0], 64)
    if (forwarded) return forwarded
  }
  return req.socket?.remoteAddress || 'unknown'
}
const audit = (warehouseId, actorUserId, action, detail = '') => {
  try { db.prepare('INSERT INTO audit_log(id,warehouse_id,actor_user_id,action,detail,created_at) VALUES(?,?,?,?,?,?)').run(id('audit'), warehouseId || null, actorUserId || null, action, clean(detail, 300), new Date().toISOString()) } catch {}
}
const validNewPassword = (password) => typeof password === 'string' && password.length >= 12 && password.length <= 128
const rateLimits = new Map()
// Persisted fixed-window limiter (survives restarts); falls back to bounded memory if DB write fails.
const rateLimited = (key, max = 5, windowMs = 15 * 60_000) => {
  const now = Date.now()
  try {
    db.prepare('DELETE FROM rate_limits WHERE window_start<?').run(now - 24 * 60 * 60_000)
    const row = db.prepare('SELECT count,window_start FROM rate_limits WHERE key=?').get(key)
    if (!row || row.window_start + windowMs <= now) { db.prepare('INSERT OR REPLACE INTO rate_limits(key,count,window_start) VALUES(?,?,?)').run(key, 1, now); return false }
    const count = row.count + 1
    db.prepare('UPDATE rate_limits SET count=? WHERE key=?').run(count, key)
    return count > max
  } catch {
    if (rateLimits.size > 5000) rateLimits.clear()
    const current = rateLimits.get(key)
    if (!current || current.until <= now) { rateLimits.set(key, { count: 1, until: now + windowMs }); return false }
    current.count += 1
    return current.count > max
  }
}
const clearRateLimit = (key) => { rateLimits.delete(key); try { db.prepare('DELETE FROM rate_limits WHERE key=?').run(key) } catch {} }
const rateLimitCount = (key, windowMs = 15 * 60_000) => { try { const row = db.prepare('SELECT count,window_start FROM rate_limits WHERE key=?').get(key); return row && row.window_start + windowMs > Date.now() ? row.count : 0 } catch { return 0 } }
const recordRateFailure = (key, windowMs = 15 * 60_000) => { rateLimited(key, Number.MAX_SAFE_INTEGER, windowMs) }
// TOTP (RFC 6238) helpers
const base32Encode = (buffer) => { const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = 0, value = 0, out = ''; for (const byte of buffer) { value = (value << 8) | byte; bits += 8; while (bits >= 5) { out += alphabet[(value >>> (bits - 5)) & 31]; bits -= 5 } } if (bits > 0) out += alphabet[(value << (5 - bits)) & 31]; return out }
const base32Decode = (text) => { const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = 0, value = 0; const bytes = []; for (const char of text.toUpperCase().replace(/[^A-Z2-7]/g, '')) { value = (value << 5) | alphabet.indexOf(char); bits += 5; if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 255); bits -= 8 } } return Buffer.from(bytes) }
const totpCode = (secret, at = Date.now()) => { const counter = Math.floor(at / 30_000); const message = Buffer.alloc(8); message.writeBigUInt64BE(BigInt(counter)); const digest = createHmac('sha1', base32Decode(secret)).update(message).digest(); const offset = digest[digest.length - 1] & 15; const binary = ((digest[offset] & 127) << 24) | ((digest[offset + 1] & 255) << 16) | ((digest[offset + 2] & 255) << 8) | (digest[offset + 3] & 255); return String(binary % 1_000_000).padStart(6, '0') }
const validTotp = (secret, code) => { if (!secret || !/^\d{6}$/.test(String(code || ''))) return false; return [-30_000, 0, 30_000].some(offset => timingSafeEqual(Buffer.from(totpCode(secret, Date.now() + offset)), Buffer.from(String(code)))) }
// Verification-code HMAC secret: WAREDIGITISE_AUTH_SECRET in production; dev-only fallback.
const authSecret = () => {
  const secret = env.WAREDIGITISE_AUTH_SECRET || env.WAREDIGITISE_SETUP_KEY || ''
  if (secret.length >= 32) return secret
  if (env.NODE_ENV === 'production') return null
  return 'waredigitise-local-development-only-secret'
}
const codeHash = (userId, code) => { const secret = authSecret(); return secret ? `hmac:${createHmac('sha256', secret).update(`${userId}:${code}`).digest('hex')}` : null }
const cleanupPendingSignups = () => {
  const cutoff = new Date(Date.now() - 24 * 60 * 60_000).toISOString()
  const stale = db.prepare("SELECT id,warehouse_id FROM users WHERE role='warehouse_admin' AND email_verified=0 AND password_hash IS NULL AND created_at<?").all(cutoff)
  for (const staleUser of stale) {
    db.prepare('DELETE FROM auth_tokens WHERE user_id=?').run(staleUser.id)
    db.prepare('DELETE FROM users WHERE id=?').run(staleUser.id)
    if (staleUser.warehouse_id && !db.prepare('SELECT 1 FROM users WHERE warehouse_id=?').get(staleUser.warehouse_id) && !db.prepare('SELECT 1 FROM loads WHERE warehouse_id=?').get(staleUser.warehouse_id)) {
      db.prepare('DELETE FROM warehouse_catalog WHERE warehouse_id=?').run(staleUser.warehouse_id)
      db.prepare('DELETE FROM warehouses WHERE id=?').run(staleUser.warehouse_id)
    }
  }
}
const createAuthToken = (userId, kind) => {
  const token = randomBytes(32).toString('base64url'), tokenHash = sha(token), now = Date.now()
  db.prepare('DELETE FROM auth_tokens WHERE expires_at<=?').run(now)
  db.prepare('DELETE FROM auth_tokens WHERE user_id=? AND kind=?').run(userId,kind)
  db.prepare('INSERT INTO auth_tokens(token_hash,user_id,kind,expires_at,created_at) VALUES(?,?,?,?,?)').run(tokenHash,userId,kind,now + 30 * 60_000,new Date(now).toISOString())
  return token
}

const createVerificationCode = (userId) => {
  const code = String(randomInt(100000, 1000000)), now = Date.now(), hash = codeHash(userId, code)
  if (!hash) throw new Error('WAREDIGITISE_AUTH_SECRET (32+ characters) must be configured in production.')
  db.prepare('DELETE FROM auth_tokens WHERE expires_at<=?').run(now)
  db.prepare('DELETE FROM auth_tokens WHERE user_id=? AND kind=?').run(userId, 'verify_email')
  db.prepare('INSERT INTO auth_tokens(token_hash,user_id,kind,expires_at,created_at,attempts) VALUES(?,?,?,?,?,0)').run(hash, userId, 'verify_email', now + 10 * 60_000, new Date(now).toISOString())
  return code
}

const deliverVerificationCode = async ({ to, name, code }) => {
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:32px auto;padding:32px;color:#17324b;border:1px solid #dbe4ec;border-radius:16px"><p style="font-weight:800;color:#25567c;letter-spacing:.08em">WAREDIGITISE</p><h1 style="font-size:24px">Verify your email</h1><p style="font-size:16px;line-height:1.6;color:#496176">Hello ${escapeHtml(name)}, enter this code to finish creating your WareDigitise account:</p><p style="margin:28px 0;font-size:34px;font-weight:800;letter-spacing:8px;color:#17324b">${escapeHtml(code)}</p><p style="font-size:13px;color:#66798c">This code expires in 10 minutes. If you did not request it, you can ignore this email.</p></div>`
  if (emailReady()) {
    const response = await fetch('https://api.resend.com/emails', { method:'POST', headers:{ Authorization:`Bearer ${env.RESEND_API_KEY}`, 'Content-Type':'application/json' }, body:JSON.stringify({ from:env.RESEND_FROM, to:[to], subject:'Your WareDigitise verification code', html }) })
    if (!response.ok) throw new Error(`Email provider rejected the message (${response.status}).`)
    return { developmentCode: null }
  }
  if (env.NODE_ENV === 'production') throw new Error('Email delivery is not configured.')
  return { developmentCode: code }
}

const deliverAuthEmail = async ({ to, subject, heading, message, button, url }) => {
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:32px auto;padding:32px;color:#17324b;border:1px solid #dbe4ec;border-radius:16px"><p style="font-weight:800;color:#25567c;letter-spacing:.08em">WAREDIGITISE</p><h1 style="font-size:24px">${escapeHtml(heading)}</h1><p style="font-size:16px;line-height:1.6;color:#496176">${escapeHtml(message)}</p><p style="margin:28px 0"><a href="${escapeHtml(url)}" style="display:inline-block;padding:14px 20px;background:#275a94;color:#fff;text-decoration:none;border-radius:8px;font-weight:700">${escapeHtml(button)}</a></p><p style="font-size:13px;color:#66798c">This link expires in 30 minutes and can only be used once. If you did not request this, you can ignore this email.</p><p style="font-size:12px;color:#8291a0;word-break:break-all">If the button does not work, open this link:<br>${escapeHtml(url)}</p></div>`
  if (emailReady()) {
    const response = await fetch('https://api.resend.com/emails', { method:'POST', headers:{ Authorization:`Bearer ${env.RESEND_API_KEY}`, 'Content-Type':'application/json' }, body:JSON.stringify({ from:env.RESEND_FROM, to:[to], subject, html }) })
    if (!response.ok) throw new Error(`Email provider rejected the message (${response.status}).`)
    return { developmentLink: null }
  }
  if (env.NODE_ENV === 'production') throw new Error('Email delivery is not configured.')
  return { developmentLink: url }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost')
  const route = url.pathname
  const allowedOrigin = env.WAREDIGITISE_ALLOWED_ORIGIN
  if (allowedOrigin && req.headers.origin === allowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin)
    res.setHeader('Access-Control-Allow-Credentials', 'true')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS')
    res.setHeader('Vary', 'Origin')
  }
  try {
    if (req.method === 'OPTIONS' && route.startsWith('/api/')) {
      res.writeHead(204)
      res.end()
      return
    }
    if (serveStaticRequest(req, res, route)) return
    if (route.startsWith('/api/') && !['GET','HEAD','OPTIONS'].includes(req.method) && req.headers.cookie?.includes('wd_session=')) {
      const origin = req.headers.origin
      const allowed = [allowedOrigin, appBaseUrl].filter(Boolean)
      let originOk = !origin
      if (origin) { try { originOk = allowed.includes(new URL(origin).origin) || allowed.includes(origin) } catch { originOk = false } }
      if (!originOk) return fail(res, 403, 'Request origin is not allowed.')
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && route === '/api/health') return send(res, 200, { ok: true })
    if (req.method === 'GET' && route === '/api/auth/status') {
      const setupRequired = !db.prepare("SELECT 1 FROM users WHERE role='super_admin'").get()
      return send(res, 200, { setupRequired, setupKeyRequired: setupRequired && env.NODE_ENV === 'production' })
    }
    if (req.method === 'POST' && route === '/api/auth/signup/start') {
      if (!db.prepare("SELECT 1 FROM users WHERE role='super_admin'").get()) return fail(res, 403, 'Complete the initial WareDigitise administrator setup before opening account registration.')
      const body = await readBody(req)
      const name = clean(body.name, 100), email = clean(body.email, 200).toLowerCase(), company = clean(body.warehouse || body.company, 120)
      if (name.length < 2 || !validEmail(email)) return fail(res, 400, 'Enter your name and a valid email address.')
      const ip = clientIp(req)
      if (rateLimited(`signup-ip:${ip}`, 10, 60 * 60_000) || rateLimited(`signup-start:${ip}:${sha(email)}`, 5)) return fail(res, 429, 'Too many signup requests. Wait a few minutes before trying again.')
      if (env.NODE_ENV === 'production' && (!emailReady() || !authSecret())) return fail(res, 503, 'Email verification is temporarily unavailable. Please try again later.')
      cleanupPendingSignups()
      const generic = { message: 'If that email can be registered, we sent a 6-digit verification code to it. It expires in 10 minutes.', email, developmentCode: null }
      const existing = db.prepare('SELECT * FROM users WHERE email=? COLLATE NOCASE').get(email)
      if (existing && (existing.email_verified || existing.password_hash)) return send(res, 202, generic)
      let warehouseId, userId, created = false
      if (existing) { userId = existing.id; warehouseId = existing.warehouse_id; db.prepare('UPDATE users SET name=? WHERE id=?').run(name, userId) }
      else {
        warehouseId = id('wh'); userId = id('usr'); created = true
        const baseWarehouseName = company || `${name}'s workspace`
        let warehouseName = baseWarehouseName, suffix = 2
        while (db.prepare('SELECT 1 FROM warehouses WHERE name=? COLLATE NOCASE').get(warehouseName)) warehouseName = `${baseWarehouseName} ${suffix++}`
        transact(() => {
          db.prepare('INSERT INTO warehouses(id,name) VALUES(?,?)').run(warehouseId, warehouseName)
          seedWarehouseCatalog(warehouseId)
          db.prepare('INSERT INTO users(id,name,username,email,email_verified,role,warehouse_id,password_salt,password_hash,active,created_at) VALUES(?,?,?,?,0,\'warehouse_admin\',?,NULL,NULL,1,?)').run(userId, name, null, email, warehouseId, new Date().toISOString())
        })
      }
      try {
        const code = createVerificationCode(userId)
        const delivery = await deliverVerificationCode({ to: email, name, code })
        return send(res, 202, { ...generic, developmentCode: delivery.developmentCode })
      } catch (error) {
        db.prepare('DELETE FROM auth_tokens WHERE user_id=?').run(userId)
        if (created) {
          db.prepare('DELETE FROM users WHERE id=?').run(userId)
          db.prepare('DELETE FROM warehouse_catalog WHERE warehouse_id=?').run(warehouseId)
          db.prepare('DELETE FROM warehouses WHERE id=?').run(warehouseId)
        }
        console.error('Signup verification code delivery failed:', error)
        return fail(res, 503, 'We could not send the verification code. Check the email address or try again later.')
      }
    }
    if (req.method === 'POST' && route === '/api/auth/signup/complete') {
      const body = await readBody(req)
      const email = clean(body.email, 200).toLowerCase(), code = String(body.code || '').replace(/\D/g, '').slice(0, 6), password = String(body.password || ''), confirmPassword = String(body.confirmPassword || '')
      if (!validEmail(email) || code.length !== 6) return fail(res, 400, 'Enter the 6-digit code sent to your email.')
      if (!validNewPassword(password)) return fail(res, 400, 'Choose a password between 12 and 128 characters.')
      if (password !== confirmPassword) return fail(res, 400, 'The passwords do not match.')
      const ip = clientIp(req)
      if (rateLimited(`signup-code:${ip}:${sha(email)}`, 10)) return fail(res, 429, 'Too many verification attempts. Request a new code and try again.')
      const pendingUser = db.prepare('SELECT * FROM users WHERE email=? COLLATE NOCASE AND active=1 AND email_verified=0 AND password_hash IS NULL').get(email)
      const invalid = () => fail(res, 400, 'This verification code is invalid or has expired. Request a new code.')
      if (!pendingUser) return invalid()
      const authToken = db.prepare("SELECT * FROM auth_tokens WHERE user_id=? AND kind='verify_email' AND token_hash LIKE 'hmac:%'").get(pendingUser.id)
      if (!authToken || authToken.expires_at <= Date.now()) return invalid()
      const expected = codeHash(pendingUser.id, code)
      const matches = expected && expected.length === authToken.token_hash.length && timingSafeEqual(Buffer.from(expected), Buffer.from(authToken.token_hash))
      if (!matches) {
        const attempts = (authToken.attempts || 0) + 1
        if (attempts >= 5) db.prepare('DELETE FROM auth_tokens WHERE token_hash=?').run(authToken.token_hash)
        else db.prepare('UPDATE auth_tokens SET attempts=? WHERE token_hash=?').run(attempts, authToken.token_hash)
        return invalid()
      }
      const credentials = await passwordHash(password)
      const sessionToken = randomBytes(32).toString('base64url')
      transact(() => {
        db.prepare('UPDATE users SET email_verified=1,username=?,password_salt=?,password_hash=? WHERE id=?').run(email, credentials.salt, credentials.hash, pendingUser.id)
        db.prepare('DELETE FROM auth_tokens WHERE user_id=?').run(pendingUser.id)
        db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').run(sha(sessionToken), pendingUser.id, Date.now() + 28_800_000)
      })
      audit(pendingUser.warehouse_id, pendingUser.id, 'account.created', email)
      const verifiedUser = db.prepare('SELECT * FROM users WHERE id=?').get(pendingUser.id)
      return send(res, 200, { user: safeUser(verifiedUser) }, { 'Set-Cookie': cookie(sessionToken, 28800) })
    }
    if (req.method === 'POST' && route === '/api/auth/signup') return fail(res, 410, 'Use the verification-code signup flow.')
    if (req.method === 'POST' && route === '/api/auth/verify-email') {
      const token = clean((await readBody(req)).token,200), authToken = db.prepare("SELECT user_id FROM auth_tokens WHERE token_hash=? AND kind='verify_email' AND expires_at>?").get(sha(token),Date.now())
      if (!authToken) return fail(res,400,'This confirmation link has expired or has already been used. Request a new one.')
      db.prepare('UPDATE users SET email_verified=1 WHERE id=? AND active=1').run(authToken.user_id)
      db.prepare("DELETE FROM auth_tokens WHERE token_hash=?").run(sha(token))
      const verifiedUser = db.prepare('SELECT * FROM users WHERE id=? AND active=1').get(authToken.user_id)
      if (!verifiedUser) return fail(res,400,'This account is no longer available.')
      const sessionToken=randomBytes(32).toString('base64url')
      db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').run(sha(sessionToken),verifiedUser.id,Date.now()+28_800_000)
      return send(res,200,{user:safeUser(verifiedUser)},{'Set-Cookie':cookie(sessionToken,28800)})
    }
    if (req.method === 'POST' && route === '/api/auth/resend-verification') {
      const started=Date.now(), email=clean((await readBody(req)).email,200).toLowerCase(), ip=clientIp(req)
      if (env.NODE_ENV==='production' && !emailReady()) return fail(res,503,'Email confirmation is temporarily unavailable. Please contact WareDigitise support.')
      let developmentCode=null
      if (validEmail(email) && !rateLimited(`verify-ip:${ip}`,20) && !rateLimited(`verify:${ip}:${sha(email)}`,4)) {
        const pendingUser=db.prepare('SELECT id,name,email,password_hash FROM users WHERE email=? COLLATE NOCASE AND active=1 AND email_verified=0').get(email)
        if (pendingUser) {
          try {
            if (pendingUser.password_hash) {
              const token=createAuthToken(pendingUser.id,'verify_email')
              const url=`${appBaseUrl}/?verify-email=${encodeURIComponent(token)}`
              await deliverAuthEmail({to:email,subject:'Confirm your WareDigitise email',heading:'Confirm your email address',message:`Hello ${pendingUser.name}, confirm this email address to activate your WareDigitise account.`,button:'Confirm email',url})
            } else {
              const code=createVerificationCode(pendingUser.id)
              developmentCode=(await deliverVerificationCode({to:email,name:pendingUser.name,code})).developmentCode
            }
          }
          catch(error) { db.prepare('DELETE FROM auth_tokens WHERE user_id=? AND kind=?').run(pendingUser.id,'verify_email'); console.error('Verification resend failed:',error) }
        }
      }
      await new Promise(resolve=>setTimeout(resolve,Math.max(0,180-(Date.now()-started))))
      return send(res,200,{message:'If the account needs email confirmation, a new 6-digit code has been sent.',developmentCode})
    }
    if (req.method === 'POST' && route === '/api/auth/forgot-password') {
      const started=Date.now(), body=await readBody(req), email=clean(body.email,200).toLowerCase(), ip=clientIp(req)
      if (env.NODE_ENV==='production' && !emailReady()) return fail(res,503,'Password recovery is temporarily unavailable. Please contact WareDigitise support.')
      let developmentLink=null
      if (validEmail(email) && !rateLimited(`recovery-ip:${ip}`,30) && !rateLimited(`recovery:${ip}:${sha(email)}`,4)) {
        const recoveryUser=db.prepare('SELECT id FROM users WHERE email=? COLLATE NOCASE AND active=1 AND email_verified=1').get(email)
        if (recoveryUser && !email.endsWith('@local.waredigitise') && !email.endsWith('@local.invalid') && (emailReady() || env.NODE_ENV !== 'production')) {
          const token=createAuthToken(recoveryUser.id,'password_reset'), url=`${appBaseUrl}/?reset-password=${encodeURIComponent(token)}`
          try {
            const delivery=await deliverAuthEmail({to:email,subject:'Reset your WareDigitise password',heading:'Reset your password',message:'We received a request to reset the password for your WareDigitise account.',button:'Choose a new password',url})
            developmentLink=delivery.developmentLink
          } catch(error) { db.prepare("DELETE FROM auth_tokens WHERE token_hash=?").run(sha(token)); console.error('Password reset email delivery failed:',error) }
        }
      }
      await new Promise(resolve=>setTimeout(resolve,Math.max(0,180-(Date.now()-started))))
      return send(res,200,{message:'If an active account uses that email address, password reset instructions have been sent.',developmentLink})
    }
    if (req.method === 'POST' && route === '/api/auth/reset-password') {
      const body=await readBody(req), token=clean(body.token,200), password=String(body.password||'')
      if (!validNewPassword(password)) return fail(res,400,'Choose a password between 12 and 128 characters.')
      const reset=db.prepare("SELECT user_id FROM auth_tokens WHERE token_hash=? AND kind='password_reset' AND expires_at>?").get(sha(token),Date.now())
      if (!reset) return fail(res,400,'This reset link has expired or has already been used. Request a new one.')
      const credentials=await passwordHash(password)
      const updated = transact(() => {
        const result=db.prepare('UPDATE users SET password_salt=?,password_hash=? WHERE id=? AND active=1 AND email_verified=1').run(credentials.salt,credentials.hash,reset.user_id)
        if (!result.changes) return false
        db.prepare('DELETE FROM auth_tokens WHERE user_id=?').run(reset.user_id)
        db.prepare('DELETE FROM sessions WHERE user_id=?').run(reset.user_id)
        return true
      })
      if (!updated) return fail(res,400,'This account is no longer available.')
      if (emailReady()) {
        const resetUser=db.prepare('SELECT name,email FROM users WHERE id=?').get(reset.user_id)
        const html=`<div style="font-family:Arial,sans-serif;max-width:560px;margin:32px auto;padding:32px;color:#17324b;border:1px solid #dbe4ec;border-radius:16px"><p style="font-weight:800;color:#25567c">WAREDIGITISE</p><h1>Password changed</h1><p>Hello ${escapeHtml(resetUser.name)}, your WareDigitise password was changed. If this was not you, contact your workspace administrator or WareDigitise support immediately.</p></div>`
        void fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${env.RESEND_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({from:env.RESEND_FROM,to:[resetUser.email],subject:'Your WareDigitise password was changed',html})}).catch(error=>console.error('Password change notification failed:',error))
      }
      return send(res,200,{message:'Your password has been changed. Sign in with your new password.'})
    }
    if (req.method === 'POST' && route === '/api/auth/setup') {
      const body = await readBody(req)
      if (db.prepare("SELECT 1 FROM users WHERE role='super_admin'").get()) return fail(res, 409, 'Administrator setup is already complete.')
      if (env.NODE_ENV === 'production') {
        const setupKey = env.WAREDIGITISE_SETUP_KEY || ''
        if (setupKey.length < 32) return fail(res, 503, 'Initial administrator setup is unavailable until a strong setup key is configured.')
        if (rateLimited(`setup:${clientIp(req)}`, 5)) return fail(res, 429, 'Too many setup attempts. Please wait and try again.')
        const suppliedKeyHash = Buffer.from(sha(String(body.setupKey || '')), 'hex')
        const expectedKeyHash = Buffer.from(sha(setupKey), 'hex')
        if (!timingSafeEqual(suppliedKeyHash, expectedKeyHash)) return fail(res, 403, 'The administrator setup key is invalid.')
      }
      const name = clean(body.name, 100), email = clean(body.email, 200).toLowerCase(), password = String(body.password || '')
      if (name.length < 2 || !validEmail(email) || !validNewPassword(password)) return fail(res, 400, 'Enter your name, a valid email address, and a password between 12 and 128 characters.')
      if (db.prepare('SELECT 1 FROM users WHERE username=? COLLATE NOCASE OR email=? COLLATE NOCASE').get(email, email)) return fail(res, 409, 'That email address is already in use.')
      const creds = await passwordHash(password), userId = id('usr'), now = new Date().toISOString()
      let verificationToken
      try {
        verificationToken = transact(() => {
          if (db.prepare("SELECT 1 FROM users WHERE role='super_admin'").get()) return null
          db.prepare('INSERT INTO users(id,name,username,email,email_verified,role,warehouse_id,password_salt,password_hash,created_at) VALUES(?,?,?,?,0,\'super_admin\',NULL,?,?,?)').run(userId, name, email, email, creds.salt, creds.hash, now)
          return createAuthToken(userId,'verify_email')
        })
        if (!verificationToken) return fail(res, 409, 'Administrator setup is already complete.')
        const url=`${appBaseUrl}/?verify-email=${encodeURIComponent(verificationToken)}`
        const delivery=await deliverAuthEmail({to:email,subject:'Confirm your WareDigitise administrator account',heading:'Confirm your administrator email',message:`Hello ${name}, confirm this email address to activate the WareDigitise administrator account.`,button:'Confirm administrator account',url})
        return send(res,202,{message:'Check your email for a confirmation link. The administrator account is not active until email is confirmed.',developmentLink:delivery.developmentLink})
      } catch (error) {
        db.prepare('DELETE FROM auth_tokens WHERE user_id=?').run(userId)
        db.prepare('DELETE FROM users WHERE id=?').run(userId)
        console.error('Administrator verification email failed:',error)
        return fail(res,503,'We could not create the administrator account or send the confirmation email. Please try again.')
      }
    }
    if (req.method === 'POST' && route === '/api/auth/login') {
      const body = await readBody(req), login = clean(body.login || body.email, 200).toLowerCase(), password = String(body.password || '')
      const loginLimitKey = `login:${clientIp(req)}:${sha(login)}`
      if (rateLimited(loginLimitKey, 8)) return fail(res, 429, 'Too many sign-in attempts. Please wait and try again.')
      const user = db.prepare('SELECT * FROM users WHERE (email=? OR username=? COLLATE NOCASE) AND active=1').get(login, login)
      const dummySalt = 'pbkdf2-sha256$600000$' + '00'.repeat(16), dummyHash = '00'.repeat(64)
      const passwordOk = password.length <= 128 && await validPassword(password, user?.password_salt || dummySalt, user?.password_hash || dummyHash)
      if (!user?.password_hash || !passwordOk) { audit(user?.warehouse_id, user?.id, 'login.failed', login); return fail(res, 401, 'Email or password is incorrect.') }
      clearRateLimit(loginLimitKey)
      if (!user.email_verified) return fail(res,403,'Confirm your email address before signing in. Check your inbox for the confirmation link.')
      const token = randomBytes(32).toString('base64url')
      if (user.mfa_enabled && !validTotp(user.mfa_secret, body.mfaCode)) return send(res, 401, { error: 'Enter the 6-digit code from your authenticator app.', mfaRequired: true })
      const sessionSeconds = user.account_type === 'tablet' ? 86_400 : 28_800
      audit(user.warehouse_id, user.id, 'login.success', user.email)
      db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').run(sha(token), user.id, Date.now() + sessionSeconds * 1000)
      return send(res, 200, { user: safeUser(user) }, { 'Set-Cookie': cookie(token, sessionSeconds) })
    }
    if (req.method === 'POST' && route === '/api/auth/logout') {
      const token = parseCookies(req.headers.cookie).wd_session
      if (token) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha(token))
      return send(res, 200, { ok: true }, { 'Set-Cookie': cookie('', 0) })
    }
    const publicStaffMatch = route.match(/^\/api\/public\/staff$/)
    if (req.method === 'GET' && publicStaffMatch) {
      const sessionUser = userFromRequest(req)
      if (!sessionUser) return fail(res,401,'Sign in on this tablet first.')
      if (sessionUser.account_type !== 'tablet' && !canManage(sessionUser)) return fail(res,403,'Use the warehouse time-clock tablet account for this screen.')
      const warehouseId = sessionUser.role === 'super_admin' ? clean(new URL(req.url, 'http://localhost').searchParams.get('warehouse') || '',100) : sessionUser.warehouse_id
      const warehouse = warehouseId ? db.prepare('SELECT id,name FROM warehouses WHERE id=? AND active=1').get(warehouseId) : null
      if (!warehouse) return send(res,200,{warehouse:null,staff:[]})
      return send(res,200,{warehouse:{id:warehouse.id,name:warehouse.name},staff:db.prepare('SELECT id,name FROM staff_pins WHERE warehouse_id=? AND active=1 ORDER BY name').all(warehouseId)})
    }
    if (req.method === 'POST' && route === '/api/staff/clock') {
      const clockUser = userFromRequest(req)
      if (!clockUser) return fail(res,401,'Sign in on this tablet first.')
      if (clockUser.account_type !== 'tablet' && !canManage(clockUser)) return fail(res,403,'Use the warehouse time-clock tablet account for this screen.')
      const body = await readBody(req), staffId = clean(body.staffId,100), pin = String(body.pin || ''), action = clean(body.action,20)
      if (!['clock_in','lunch_out','lunch_in','clock_out'].includes(action)) return fail(res,400,'Choose a valid attendance action.')
      if (!/^\d{4}$/.test(pin)) return fail(res,400,'Enter your 4-digit PIN.')
      if (rateLimitCount(`pin:${staffId}`) >= 5) return fail(res,429,'Too many PIN attempts. Please wait 15 minutes or ask your supervisor.')
      const member = db.prepare('SELECT * FROM staff_pins WHERE id=? AND active=1').get(staffId)
      if (!member || (clockUser.role !== 'super_admin' && member.warehouse_id !== clockUser.warehouse_id) || !await validPassword(pin, member.pin_salt, member.pin_hash)) { recordRateFailure(`pin:${staffId}`); return fail(res,401,'Incorrect PIN. Check and try again.') }
      clearRateLimit(`pin:${staffId}`)
      const previous = db.prepare('SELECT type FROM attendance_events WHERE staff_id=? ORDER BY at DESC LIMIT 1').get(member.id)?.type
      const allowedNext = { clock_in: ['lunch_out','clock_out'], lunch_out: ['lunch_in'], lunch_in: ['lunch_out','clock_out'], clock_out: ['clock_in'] }
      if (previous ? !allowedNext[previous].includes(action) : action !== 'clock_in') return fail(res,409,`You are currently ${previous ? previous.replaceAll('_',' ') : 'not clocked in'}. Choose the next attendance action.`)
      const at = Date.now(), eventId = id('att')
      db.prepare('INSERT INTO attendance_events(id,staff_id,warehouse_id,type,at) VALUES(?,?,?,?,?)').run(eventId, member.id, member.warehouse_id, action, at)
      const last = db.prepare('SELECT type FROM attendance_events WHERE staff_id=? ORDER BY at DESC LIMIT 1').get(member.id)
      return send(res,200,{ok:true,staffName:member.name,type:action,at:new Date(at).toISOString(),state:last?.type || null})
    }
    if (req.method === 'POST' && route === '/api/staff-tablet') {
      const user = userFromRequest(req)
      if (!user) return fail(res,401,'Sign in required.')
      if (!canManage(user)) return fail(res,403,'Warehouse admin access is required to create a time-clock tablet account.')
      const body = await readBody(req)
      const username = clean(body.username,50).toLowerCase(), password = String(body.password || '')
      const warehouseId = user.role === 'super_admin' ? clean(body.warehouseId,100) : user.warehouse_id
      if (!/^[a-z0-9._-]{3,50}$/.test(username)) return fail(res,400,'Username must be 3–50 characters: letters, numbers, dots, dashes or underscores.')
      if (!validNewPassword(password)) return fail(res,400,'Tablet password must be between 12 and 128 characters.')
      if (!warehouseId || !db.prepare('SELECT 1 FROM warehouses WHERE id=? AND active=1').get(warehouseId)) return fail(res,400,'Pick a warehouse for this tablet account.')
      const email = `${username}@local.waredigitise`
      if (db.prepare('SELECT 1 FROM users WHERE username=? COLLATE NOCASE OR email=? COLLATE NOCASE').get(username, email)) return fail(res,409,'That username is already in use.')
      const credentials = await passwordHash(password), userId = id('usr'), now = new Date().toISOString()
      db.prepare('INSERT INTO users(id,name,username,email,email_verified,role,warehouse_id,password_salt,password_hash,active,created_at,account_type) VALUES(?,?,?,?,1,\'staff\',?,?,?,1,?,\'tablet\')').run(userId, `Time clock tablet (${username})`, username, email, warehouseId, credentials.salt, credentials.hash, now)
      audit(warehouseId, user.id, 'tablet.created', username)
      return send(res,201,{username,warehouseId,message:'Tablet account created. Sign in once on the warehouse tablet with this username and password.'})
    }
    const staffMembersMatch = route.match(/^\/api\/staff-members(?:\/([^/]+))?$/)
    if (staffMembersMatch) {
      const user = userFromRequest(req)
      if (!user) return fail(res,401,'Sign in required.')
      if (!canManage(user)) return fail(res,403,'Warehouse admin access is required to manage floor staff.')
      if (req.method === 'GET' && !staffMembersMatch[1]) {
        const staffRows = user.role === 'super_admin'
          ? db.prepare('SELECT sp.id,sp.name,sp.warehouse_id AS warehouseId,w.name AS warehouse,sp.active,sp.created_at AS createdAt FROM staff_pins sp JOIN warehouses w ON w.id=sp.warehouse_id ORDER BY w.name,sp.name').all()
          : db.prepare('SELECT sp.id,sp.name,sp.warehouse_id AS warehouseId,w.name AS warehouse,sp.active,sp.created_at AS createdAt FROM staff_pins sp JOIN warehouses w ON w.id=sp.warehouse_id WHERE sp.warehouse_id=? ORDER BY sp.name').all(user.warehouse_id)
        const staff = staffRows.map(row => ({ ...row, createdAt: row.createdAt ? new Date(row.createdAt).toISOString().slice(0,10) : null }))
        const range = new URL(req.url, 'http://localhost').searchParams.get('range'), rangeStart = new Date(); rangeStart.setHours(0,0,0,0)
        if (range === 'week') { const day = rangeStart.getDay(), diff = (day + 6) % 7; rangeStart.setDate(rangeStart.getDate() - diff) }
        const events = user.role === 'super_admin'
          ? db.prepare('SELECT staff_id AS staffId,type,at FROM attendance_events WHERE at>=? ORDER BY at').all(rangeStart.getTime()).map(e => ({ ...e, at: new Date(e.at).toISOString() }))
          : db.prepare('SELECT staff_id AS staffId,type,at FROM attendance_events WHERE warehouse_id=? AND at>=? ORDER BY at').all(user.warehouse_id, rangeStart.getTime()).map(e => ({ ...e, at: new Date(e.at).toISOString() }))
        return send(res,200,{staff,events,range: range === 'week' ? 'week' : 'today',rangeStart: rangeStart.toISOString()})
      }
      if (req.method === 'POST' && !staffMembersMatch[1]) {
        const body = await readBody(req), name = clean(body.name,100)
        const warehouseId = user.role === 'super_admin' ? clean(body.warehouseId,100) : user.warehouse_id
        if (name.length < 2) return fail(res,400,'Enter the staff member name.')
        if (!warehouseId || !db.prepare('SELECT 1 FROM warehouses WHERE id=? AND active=1').get(warehouseId)) return fail(res,400,'Pick a warehouse for this staff member.')
        let pin = '', credentials = null, tries = 0
        while (tries++ < 20) {
          pin = String(randomInt(1000,10000))
          const clash = db.prepare('SELECT pin_salt,pin_hash FROM staff_pins WHERE warehouse_id=? AND active=1').all(warehouseId)
          let taken = false
          for (const row of clash) { if (await validPassword(pin, row.pin_salt, row.pin_hash)) { taken = true; break } }
          if (!taken) { credentials = await passwordHash(pin); break }
        }
        if (!credentials) return fail(res,503,'Could not generate a unique PIN. Try again.')
        const staffId = id('staff')
        db.prepare('INSERT INTO staff_pins(id,warehouse_id,name,pin_salt,pin_hash,created_by,created_at) VALUES(?,?,?,?,?,?,?)').run(staffId, warehouseId, name, credentials.salt, credentials.hash, user.id, new Date().toISOString())
        audit(warehouseId, user.id, 'staff_pin.created', name)
        return send(res,201,{id:staffId,name,pin,warehouseId,message:`PIN created for ${name}. Share it privately — it is shown only once.`})
      }
      if (req.method === 'PATCH' && staffMembersMatch[1]) {
        const body = await readBody(req), staffId = decodeURIComponent(staffMembersMatch[1])
        const row = db.prepare('SELECT * FROM staff_pins WHERE id=?').get(staffId)
        if (!row || (user.role !== 'super_admin' && row.warehouse_id !== user.warehouse_id)) return fail(res,404,'Staff member not found.')
        if (body.resetPin) {
          let pin = '', credentials = null, tries = 0
          while (tries++ < 20) {
            pin = String(randomInt(1000,10000))
            let taken = false
            for (const other of db.prepare('SELECT pin_salt,pin_hash FROM staff_pins WHERE warehouse_id=? AND active=1 AND id!=?').all(row.warehouse_id, staffId)) { if (await validPassword(pin, other.pin_salt, other.pin_hash)) { taken = true; break } }
            if (!taken) { credentials = await passwordHash(pin); break }
          }
          if (!credentials) return fail(res,503,'Could not generate a unique PIN. Try again.')
          db.prepare('UPDATE staff_pins SET pin_salt=?,pin_hash=?,active=1 WHERE id=?').run(credentials.salt, credentials.hash, staffId)
          audit(row.warehouse_id, user.id, 'staff_pin.reset', row.name)
          return send(res,200,{pin,message:`New PIN for ${row.name}: ${pin}. Share it privately — shown only once.`})
        }
        const active = body.active ? 1 : 0
        db.prepare('UPDATE staff_pins SET active=? WHERE id=?').run(active, staffId)
        return send(res,200,{ok:true})
      }
      return fail(res,404,'Not found.')
    }
    const publicInviteMatch = route.match(/^\/api\/invitations\/([^/]+)$/)
    if (req.method === 'GET' && publicInviteMatch) {
      if (rateLimited(`invite-view:${clientIp(req)}`, 30)) return fail(res,429,'Too many invitation checks. Please wait and try again.')
      const invitation = db.prepare('SELECT i.name,i.role,i.expires_at AS expiresAt,w.name AS warehouse FROM invitations i JOIN warehouses w ON w.id=i.warehouse_id WHERE i.token_hash=? AND i.expires_at>?').get(sha(decodeURIComponent(publicInviteMatch[1])),Date.now())
      return invitation ? send(res,200,{ invitation: { ...invitation, email: '' } }) : fail(res,404,'This invitation has expired or has already been used.')
    }
    const inviteMatch = route.match(/^\/api\/invitations\/([^/]+)\/accept$/)
    if (req.method === 'POST' && inviteMatch) {
      if (rateLimited(`invite-accept:${clientIp(req)}:${sha(decodeURIComponent(inviteMatch[1])).slice(0,16)}`, 10)) return fail(res,429,'Too many invitation attempts. Please wait and try again.')
      const body = await readBody(req), invitationToken = sha(decodeURIComponent(inviteMatch[1]))
      const username = clean(body.username, 80), password = String(body.password || '')
      if (username.length < 2 || /\p{Cc}/u.test(username)) return fail(res,400,'Choose a username with at least 2 characters.')
      if (!validNewPassword(password)) return fail(res, 400, 'Choose a password between 12 and 128 characters.')
      const credentials = await passwordHash(password), userId = id('usr'), now = new Date().toISOString()
      try {
        const outcome = transact(() => {
          const invitation = db.prepare('SELECT * FROM invitations WHERE token_hash=? AND expires_at>?').get(invitationToken,Date.now())
          if (!invitation) return { status: 404, message: 'This invitation has expired or has already been used.' }
          if (db.prepare('SELECT 1 FROM users WHERE email=? COLLATE NOCASE OR username=? COLLATE NOCASE').get(invitation.email,username)) {
            return { status: 409, message: 'Those account details cannot be used. Try a different username or sign in.' }
          }
          db.prepare('INSERT INTO users(id,name,username,email,email_verified,role,warehouse_id,password_salt,password_hash,created_at) VALUES(?,?,?,?,1,?,?,?,?,?)').run(userId,invitation.name,username,invitation.email.toLowerCase(),invitation.role,invitation.warehouse_id,credentials.salt,credentials.hash,now)
          let invitedPages=[]
          try { invitedPages=invitation.page_access?JSON.parse(invitation.page_access):[] } catch {}
          setPageAccess(userId,invitation.role==='warehouse_admin'?pageIds:invitedPages.filter(page=>pageIds.includes(page)))
          db.prepare('DELETE FROM invitations WHERE token_hash=?').run(invitation.token_hash)
          return { status: 201 }
        })
        if (outcome.status !== 201) return fail(res,outcome.status,outcome.message)
      } catch (error) {
        if (String(error).includes('UNIQUE')) return fail(res,409,'Those account details cannot be used. Try a different username or sign in.')
        throw error
      }
      return send(res,201,{ok:true})
    }
    const user = userFromRequest(req)
    if (req.method === 'GET' && route === '/api/auth/me') return user ? send(res, 200, { user: safeUser(user) }) : fail(res, 401, 'Sign in to continue.')
    if (!user) return fail(res, 401, 'Sign in to continue.')
    if (user.account_type === 'tablet') return fail(res, 403, 'This tablet account can only use the staff time clock.')

    if (req.method === 'POST' && route === '/api/auth/change-password') {
      const body = await readBody(req), currentPassword = String(body.currentPassword || ''), newPassword = String(body.newPassword || '')
      if (!validNewPassword(newPassword)) return fail(res,400,'Choose a password between 12 and 128 characters.')
      if (!user.password_hash || !await validPassword(currentPassword, user.password_salt, user.password_hash)) return fail(res,401,'Current password is incorrect.')
      const credentials = await passwordHash(newPassword), sessionToken = randomBytes(32).toString('base64url')
      transact(() => {
        db.prepare('UPDATE users SET password_salt=?,password_hash=? WHERE id=?').run(credentials.salt, credentials.hash, user.id)
        db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id)
        db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').run(sha(sessionToken), user.id, Date.now() + 28_800_000)
      })
      audit(user.warehouse_id, user.id, 'password.changed', user.email)
      return send(res,200,{ok:true,message:'Password changed. Other sessions have been signed out.'},{'Set-Cookie':cookie(sessionToken,28800)})
    }
    if (req.method === 'POST' && route === '/api/auth/logout-all') {
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id)
      audit(user.warehouse_id, user.id, 'sessions.revoked', user.email)
      return send(res,200,{ok:true},{'Set-Cookie':cookie('',0)})
    }
    if (req.method === 'POST' && route === '/api/auth/mfa/setup') {
      if (!canManage(user)) return fail(res,403,'Two-factor authentication is available for admin accounts.')
      const body = await readBody(req)
      if (!await validPassword(String(body.password || ''), user.password_salt, user.password_hash)) return fail(res,401,'Current password is incorrect.')
      const secret = base32Encode(randomBytes(20))
      db.prepare('UPDATE users SET mfa_pending_secret=? WHERE id=?').run(secret, user.id)
      return send(res,200,{secret,otpauthUrl:`otpauth://totp/WareDigitise:${encodeURIComponent(user.email)}?secret=${secret}&issuer=WareDigitise&digits=6&period=30`})
    }
    if (req.method === 'POST' && route === '/api/auth/mfa/enable') {
      const body = await readBody(req), fresh = db.prepare('SELECT * FROM users WHERE id=?').get(user.id)
      if (!fresh.mfa_pending_secret || !validTotp(fresh.mfa_pending_secret, body.code)) return fail(res,400,'That authenticator code is incorrect. Check the time on your device and try again.')
      db.prepare('UPDATE users SET mfa_secret=?,mfa_pending_secret=NULL,mfa_enabled=1 WHERE id=?').run(fresh.mfa_pending_secret, user.id)
      audit(user.warehouse_id, user.id, 'mfa.enabled', user.email)
      return send(res,200,{ok:true,message:'Two-factor authentication is on.'})
    }
    if (req.method === 'POST' && route === '/api/auth/mfa/disable') {
      const body = await readBody(req), fresh = db.prepare('SELECT * FROM users WHERE id=?').get(user.id)
      if (!await validPassword(String(body.password || ''), fresh.password_salt, fresh.password_hash) || !validTotp(fresh.mfa_secret, body.code)) return fail(res,401,'Password or authenticator code is incorrect.')
      db.prepare('UPDATE users SET mfa_secret=NULL,mfa_pending_secret=NULL,mfa_enabled=0 WHERE id=?').run(user.id)
      audit(user.warehouse_id, user.id, 'mfa.disabled', user.email)
      return send(res,200,{ok:true,message:'Two-factor authentication is off.'})
    }
    if (req.method === 'GET' && route === '/api/auth/mfa') return send(res,200,{enabled:Boolean(db.prepare('SELECT mfa_enabled FROM users WHERE id=?').get(user.id)?.mfa_enabled)})
    if (req.method === 'GET' && route === '/api/export') {
      if (!canManage(user)) return fail(res,403,'Warehouse admin access is required to export workspace data.')
      const warehouseId = scopeWarehouse(user, url.searchParams.get('warehouseId'))
      if (!warehouseId) return fail(res,400,'Choose a warehouse to export.')
      const warehouse = db.prepare('SELECT id,name FROM warehouses WHERE id=?').get(warehouseId)
      if (!warehouse) return fail(res,404,'Warehouse not found.')
      const data = {
        exportedAt: new Date().toISOString(), warehouse,
        members: db.prepare('SELECT id,name,username,email,role,active,created_at AS createdAt FROM users WHERE warehouse_id=?').all(warehouseId),
        loads: db.prepare('SELECT * FROM loads WHERE warehouse_id=?').all(warehouseId),
        stocks: db.prepare('SELECT s.* FROM stocks s JOIN loads l ON l.id=s.load_id WHERE l.warehouse_id=?').all(warehouseId),
        processingRuns: db.prepare('SELECT * FROM processing_runs WHERE warehouse_id=?').all(warehouseId),
        dispatchRuns: db.prepare('SELECT * FROM dispatch_runs WHERE warehouse_id=?').all(warehouseId),
        staff: db.prepare('SELECT id,name,active,created_at AS createdAt FROM staff_pins WHERE warehouse_id=?').all(warehouseId),
        attendance: db.prepare('SELECT * FROM attendance_events WHERE warehouse_id=?').all(warehouseId),
        auditLog: db.prepare('SELECT action,detail,created_at AS createdAt FROM audit_log WHERE warehouse_id=? ORDER BY created_at').all(warehouseId),
      }
      audit(warehouseId, user.id, 'data.exported', warehouse.name)
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="waredigitise-export-${warehouseId}.json"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
      res.end(JSON.stringify(data, null, 2))
      return
    }
    if (req.method === 'GET' && route === '/api/audit-log') {
      if (!canManage(user)) return fail(res,403,'Warehouse admin access is required to view the audit log.')
      const entries = user.role === 'super_admin'
        ? db.prepare('SELECT a.action,a.detail,a.created_at AS createdAt,u.name AS actor,w.name AS warehouse FROM audit_log a LEFT JOIN users u ON u.id=a.actor_user_id LEFT JOIN warehouses w ON w.id=a.warehouse_id ORDER BY a.created_at DESC LIMIT 200').all()
        : db.prepare('SELECT a.action,a.detail,a.created_at AS createdAt,u.name AS actor,w.name AS warehouse FROM audit_log a LEFT JOIN users u ON u.id=a.actor_user_id LEFT JOIN warehouses w ON w.id=a.warehouse_id WHERE a.warehouse_id=? ORDER BY a.created_at DESC LIMIT 200').all(user.warehouse_id)
      return send(res,200,{entries})
    }
    if (req.method === 'POST' && route === '/api/auth/delete-account') {
      const body = await readBody(req)
      if (body.confirm !== 'DELETE') return fail(res,400,'Type DELETE to confirm account deletion.')
      if (!user.password_hash || !await validPassword(String(body.password || ''), user.password_salt, user.password_hash)) return fail(res,401,'Current password is incorrect.')
      if (user.role === 'super_admin') return fail(res,400,'The super admin account cannot be deleted here. Transfer administration first.')
      const warehouseId = user.warehouse_id
      const otherAdmins = warehouseId ? db.prepare("SELECT COUNT(*) AS n FROM users WHERE warehouse_id=? AND role='warehouse_admin' AND active=1 AND id!=?").get(warehouseId, user.id).n : 0
      transact(() => {
        if (user.role === 'warehouse_admin' && warehouseId && otherAdmins === 0) {
          // Sole admin deleting: remove the whole workspace and its records.
          db.prepare('DELETE FROM attendance_events WHERE warehouse_id=?').run(warehouseId)
          db.prepare('DELETE FROM staff_pins WHERE warehouse_id=?').run(warehouseId)
          db.prepare('DELETE FROM invitations WHERE warehouse_id=?').run(warehouseId)
          db.prepare('DELETE FROM dispatch_run_stocks WHERE run_id IN (SELECT id FROM dispatch_runs WHERE warehouse_id=?)').run(warehouseId)
          db.prepare('DELETE FROM dispatch_runs WHERE warehouse_id=?').run(warehouseId)
          db.prepare('DELETE FROM processing_products WHERE run_id IN (SELECT id FROM processing_runs WHERE warehouse_id=?)').run(warehouseId)
          db.prepare('DELETE FROM processing_run_stocks WHERE run_id IN (SELECT id FROM processing_runs WHERE warehouse_id=?)').run(warehouseId)
          db.prepare('DELETE FROM processing_runs WHERE warehouse_id=?').run(warehouseId)
          db.prepare('DELETE FROM stocks WHERE load_id IN (SELECT id FROM loads WHERE warehouse_id=?)').run(warehouseId)
          db.prepare('DELETE FROM loads WHERE warehouse_id=?').run(warehouseId)
          db.prepare('DELETE FROM warehouse_catalog WHERE warehouse_id=?').run(warehouseId)
          db.prepare('DELETE FROM audit_log WHERE warehouse_id=?').run(warehouseId)
          const members = db.prepare('SELECT id FROM users WHERE warehouse_id=?').all(warehouseId)
          for (const member of members) { db.prepare('DELETE FROM sessions WHERE user_id=?').run(member.id); db.prepare('DELETE FROM auth_tokens WHERE user_id=?').run(member.id); db.prepare('DELETE FROM user_page_access WHERE user_id=?').run(member.id) }
          db.prepare('DELETE FROM users WHERE warehouse_id=?').run(warehouseId)
          db.prepare('DELETE FROM warehouses WHERE id=?').run(warehouseId)
        } else {
          db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id)
          db.prepare('DELETE FROM auth_tokens WHERE user_id=?').run(user.id)
          db.prepare('DELETE FROM user_page_access WHERE user_id=?').run(user.id)
          try { db.prepare('DELETE FROM users WHERE id=?').run(user.id) }
          catch { db.prepare("UPDATE users SET name='Deleted user',username=?,email=?,password_salt=NULL,password_hash=NULL,active=0,mfa_secret=NULL,mfa_enabled=0 WHERE id=?").run(`deleted-${user.id}`, `deleted-${user.id}@local.invalid`, user.id) }
          audit(warehouseId, null, 'account.deleted', '')
        }
      })
      return send(res,200,{ok:true,message:'Your account and workspace data have been deleted.'},{'Set-Cookie':cookie('',0)})
    }
    if (req.method === 'GET' && route === '/api/bootstrap') {
      const wh = user.role === 'super_admin' ? db.prepare('SELECT id,name FROM warehouses WHERE active=1 ORDER BY name').all() : db.prepare('SELECT id,name FROM warehouses WHERE id=? AND active=1').all(user.warehouse_id)
      const list = (table, kind) => {
        const shared = db.prepare(`SELECT name FROM ${table} ORDER BY name`).all().map(row => row.name)
        const local = user.warehouse_id ? db.prepare('SELECT name FROM warehouse_catalog WHERE warehouse_id=? AND kind=? ORDER BY name').all(user.warehouse_id, kind).map(row => row.name) : []
        return (user.warehouse_id ? local : shared).sort((a, b) => a.localeCompare(b))
      }
      const members = user.role === 'super_admin' ? db.prepare(`SELECT u.id,u.name,u.username,u.email,u.email_verified AS emailVerified,u.role,u.warehouse_id AS warehouseId,u.active,w.name AS warehouse FROM users u LEFT JOIN warehouses w ON w.id=u.warehouse_id WHERE u.role!='super_admin' ORDER BY w.name,u.name`).all() : user.role === 'warehouse_admin' ? db.prepare(`SELECT u.id,u.name,u.username,u.email,u.email_verified AS emailVerified,u.role,u.warehouse_id AS warehouseId,u.active,w.name AS warehouse FROM users u LEFT JOIN warehouses w ON w.id=u.warehouse_id WHERE u.warehouse_id=? ORDER BY u.name`).all(user.warehouse_id) : []
      const membersWithAccess = members.map(member => ({ ...member, pageAccess: pageAccessFor(member) }))
      const invitations = canManage(user) ? (user.role === 'super_admin'
        ? db.prepare('SELECT i.id AS id,i.name,i.email,i.role,i.warehouse_id AS warehouseId,i.page_access AS pageAccess,i.expires_at AS expiresAt,w.name AS warehouse FROM invitations i JOIN warehouses w ON w.id=i.warehouse_id WHERE i.expires_at>? ORDER BY i.expires_at').all(Date.now())
        : db.prepare('SELECT i.id AS id,i.name,i.email,i.role,i.warehouse_id AS warehouseId,i.page_access AS pageAccess,i.expires_at AS expiresAt,w.name AS warehouse FROM invitations i JOIN warehouses w ON w.id=i.warehouse_id WHERE i.warehouse_id=? AND i.expires_at>? ORDER BY i.expires_at').all(user.warehouse_id,Date.now()))
        .map(invitation => ({ ...invitation, expiresAt: new Date(invitation.expiresAt).toISOString(), pageAccess: (() => { try { return JSON.parse(invitation.pageAccess) } catch { return [] } })() })) : []
      return send(res, 200, { user: safeUser(user), warehouses: wh, suppliers: list('suppliers','suppliers'), categories: list('categories','categories'), productTypes: list('product_types','productTypes'), members: membersWithAccess, invitations })
    }
    if (req.method === 'GET' && route === '/api/loads') {
      const access = pageAccessFor(user)
      if (!access.length) return fail(res, 403, 'No warehouse pages are assigned to this account.')
      const wh = scopeWarehouse(user, url.searchParams.get('warehouseId'))
      const allStock = access.includes('overview') || access.includes('inventory')
      const allowedStages = allStock ? [] : [...new Set(access.flatMap(page => workflowStages[page] || []))]
      const whereParams = []
      const where = []
      if (wh) { where.push('l.warehouse_id=?'); whereParams.push(wh) }
      const stageJoin = allowedStages.length ? ` AND s.stage IN (${allowedStages.map(() => '?').join(',')})` : ''
      const loads = db.prepare(`SELECT l.id,l.supplier,l.reference,l.code,l.product_type AS productType,l.category,l.notes,l.warehouse_id AS warehouseId,l.received_at AS receivedAt,w.name AS warehouse,COUNT(s.id) AS stockCount,COALESCE(SUM(s.net_weight),0) AS totalNetWeight,COALESCE(SUM(s.gross_weight),0) AS totalGrossWeight FROM loads l JOIN warehouses w ON w.id=l.warehouse_id LEFT JOIN stocks s ON s.load_id=l.id${stageJoin}${where.length ? ' WHERE ' + where.join(' AND ') : ''} GROUP BY l.id ${allowedStages.length ? 'HAVING COUNT(s.id)>0 ' : ''}ORDER BY l.received_at DESC`).all(...allowedStages,...whereParams)
      const getStocks = allowedStages.length
        ? db.prepare(`SELECT id,stock_number,position,gross_weight,package_weight,net_weight,total_items,note,stage,updated_at FROM stocks WHERE load_id=? AND stage IN (${allowedStages.map(() => '?').join(',')}) ORDER BY position`)
        : db.prepare('SELECT id,stock_number,position,gross_weight,package_weight,net_weight,total_items,note,stage,updated_at FROM stocks WHERE load_id=? ORDER BY position')
      return send(res, 200, { loads: loads.map(load => ({ ...load, stocks: getStocks.all(load.id, ...allowedStages) })) })
    }
    if (req.method === 'GET' && route === '/api/stocks') {
      const access = pageAccessFor(user)
      if (!access.length) return fail(res, 403, 'No warehouse pages are assigned to this account.')
      const wh = scopeWarehouse(user, url.searchParams.get('warehouseId'))
      const allStock = access.includes('overview') || access.includes('inventory')
      const allowedStages = allStock ? [] : [...new Set(access.flatMap(page => workflowStages[page] || []))]
      const params = []
      let sql = `SELECT s.id,s.stock_number,s.load_id,s.position,s.gross_weight,s.package_weight,s.net_weight,s.total_items,s.note,s.stage,s.updated_at,l.supplier,l.reference,l.code,l.product_type AS productType,l.category,l.notes AS loadNote,l.warehouse_id AS warehouseId,w.name AS warehouse,l.received_at AS receivedAt FROM stocks s JOIN loads l ON l.id=s.load_id JOIN warehouses w ON w.id=l.warehouse_id`
      const where = []
      if (wh) { where.push('l.warehouse_id=?'); params.push(wh) }
      if (allowedStages.length) { where.push(`s.stage IN (${allowedStages.map(() => '?').join(',')})`); params.push(...allowedStages) }
      if (where.length) sql += ' WHERE ' + where.join(' AND ')
      sql += ' ORDER BY l.received_at DESC,s.position'
      return send(res, 200, { stocks: db.prepare(sql).all(...params) })
    }
    if (req.method === 'GET' && route === '/api/processing') {
      if (!canUsePage(user,'processing') && !canUsePage(user,'inventory')) return send(res,200,{runs:[]})
      const wh = scopeWarehouse(user,url.searchParams.get('warehouseId'))
      const runs = wh
        ? db.prepare(`SELECT r.id,r.warehouse_id AS warehouseId,w.name AS warehouse,r.created_at AS createdAt,u.name AS createdBy FROM processing_runs r JOIN warehouses w ON w.id=r.warehouse_id JOIN users u ON u.id=r.created_by WHERE r.warehouse_id=? ORDER BY r.created_at DESC LIMIT 100`).all(wh)
        : db.prepare(`SELECT r.id,r.warehouse_id AS warehouseId,w.name AS warehouse,r.created_at AS createdAt,u.name AS createdBy FROM processing_runs r JOIN warehouses w ON w.id=r.warehouse_id JOIN users u ON u.id=r.created_by ORDER BY r.created_at DESC LIMIT 100`).all()
      const getStocks = db.prepare(`SELECT s.id,s.stock_number AS stockNumber,s.load_id AS loadId,s.position,s.gross_weight AS grossWeightKg,s.net_weight AS netWeightKg,s.stage,l.supplier,l.reference,l.product_type AS productType FROM processing_run_stocks rs JOIN stocks s ON s.id=rs.stock_id JOIN loads l ON l.id=s.load_id WHERE rs.run_id=? ORDER BY l.received_at,s.position`)
      const getProducts = db.prepare('SELECT id,name,weight_kg AS weightKg,total_items AS totalItems,note FROM processing_products WHERE run_id=? ORDER BY rowid')
      return send(res,200,{runs:runs.map(run=>{
        const runStocks=getStocks.all(run.id)
        const stage=runStocks.every(stock=>stock.stage==='Dispatched')?'Dispatched':runStocks.every(stock=>['Ready to dispatch','Dispatched'].includes(stock.stage))?'Ready to dispatch':'In Process'
        return {...run,stocks:runStocks,products:getProducts.all(run.id),stage}
      })})
    }
    if (req.method === 'POST' && route === '/api/processing') {
      if (!canUsePage(user,'processing')) return fail(res,403,'Processing access is not assigned to this account.')
      const body=await readBody(req)
      const stockIds=Array.isArray(body.stockIds)?[...new Set(body.stockIds.map(value=>clean(value,100)).filter(Boolean))]:[]
      const products=Array.isArray(body.products)?body.products.map(product=>({name:clean(product.name,160),weightKg:Number(product.weightKg),totalItems:product.totalItems==null||product.totalItems===''?null:Number(product.totalItems),note:clean(product.note,1000)})):[]
      if (!stockIds.length || stockIds.length>1000) return fail(res,400,'Select at least one received stock item.')
      if (!products.length || products.length>100 || products.some(product=>!product.name||!Number.isFinite(product.weightKg)||product.weightKg<=0||(product.totalItems!==null&&(!Number.isInteger(product.totalItems)||product.totalItems<1)))) return fail(res,400,'Each product needs a name and valid net KG. Total items must be a whole number above zero when entered.')
      const stockRows=db.prepare(`SELECT s.id,s.stage,s.gross_weight AS grossWeight,s.net_weight AS netWeight,l.warehouse_id AS warehouseId FROM stocks s JOIN loads l ON l.id=s.load_id WHERE s.id IN (${stockIds.map(()=>'?').join(',')})`).all(...stockIds)
      if (stockRows.length!==stockIds.length) return fail(res,404,'One or more selected stock items could not be found.')
      if (stockRows.some(stock=>stock.stage!=='Received')) return fail(res,409,'Only received stock can be added to a new processing batch.')
      const selectedWeight=stockRows.reduce((total,stock)=>total+(stock.netWeight ?? stock.grossWeight),0)
      const productWeight=products.reduce((total,product)=>total+product.weightKg,0)
      if (productWeight-selectedWeight>0.000001) return fail(res,400,'Product weight cannot exceed the selected stock weight.')
      const warehouses=[...new Set(stockRows.map(stock=>stock.warehouseId))]
      if (warehouses.length!==1 || (user.role!=='super_admin' && warehouses[0]!==user.warehouse_id)) return fail(res,404,'One or more selected stock items could not be found.')
      const runId=id('process'), now=new Date().toISOString()
      try {
        transact(() => {
          db.prepare('INSERT INTO processing_runs(id,warehouse_id,created_by,created_at) VALUES(?,?,?,?)').run(runId,warehouses[0],user.id,now)
          const linkStock=db.prepare('INSERT INTO processing_run_stocks(run_id,stock_id) VALUES(?,?)')
          for (const stockId of stockIds) linkStock.run(runId,stockId)
          const addProduct=db.prepare('INSERT INTO processing_products(id,run_id,name,weight_kg,total_items,note) VALUES(?,?,?,?,?,?)')
          for (const product of products) addProduct.run(id('product'),runId,product.name,product.weightKg,product.totalItems,product.note)
          db.prepare(`UPDATE stocks SET stage='Processing',updated_at=? WHERE id IN (${stockIds.map(()=>'?').join(',')}) AND stage='Received'`).run(now,...stockIds)
        })
      } catch (error) {
        if (String(error).includes('UNIQUE')) return fail(res,409,'A selected stock item has already been processed.')
        throw error
      }
      return send(res,201,{runId,createdAt:now,stockCount:stockIds.length,productCount:products.length})
    }
    const completeRunMatch=route.match(/^\/api\/processing\/([^/]+)\/complete$/)
    if (req.method==='POST' && completeRunMatch) {
      if (!canUsePage(user,'processing')) return fail(res,403,'Processing access is not assigned to this account.')
      const runId=decodeURIComponent(completeRunMatch[1])
      const run=db.prepare('SELECT * FROM processing_runs WHERE id=?').get(runId)
      if (!run || (user.role!=='super_admin' && run.warehouse_id!==user.warehouse_id)) return fail(res,404,'Processing batch not found.')
      const now=new Date().toISOString()
      const result=db.prepare(`UPDATE stocks SET stage='Ready to dispatch',updated_at=? WHERE stage='Processing' AND id IN (SELECT stock_id FROM processing_run_stocks WHERE run_id=?)`).run(now,runId)
      if (!result.changes) return fail(res,409,'This batch is already complete.')
      return send(res,200,{runId,readyCount:result.changes,updatedAt:now})
    }
    if (req.method === 'POST' && route === '/api/loads') {
      if (!canUsePage(user,'receiving')) return fail(res, 403, 'Receiving access is not assigned to this account.')
      const body = await readBody(req), supplier = clean(body.supplier), reference = clean(body.reference), code = clean(body.code), productType = clean(body.productType), category = clean(body.category), notes = clean(body.notes, 2000), warehouseId = scopeWarehouse(user, body.warehouseId)
      const lines = Array.isArray(body.stocks) ? body.stocks : []
      if (!supplier || !productType || !category || !warehouseId || lines.length === 0 || lines.length > 1000) return fail(res, 400, 'Choose a supplier, product type, category, warehouse, and enter at least one stock item.')
      const warehouse = db.prepare('SELECT id FROM warehouses WHERE id=? AND active=1').get(warehouseId)
      if (!warehouse) return fail(res, 400, 'Choose an active warehouse.')
      for (const line of lines) {
        const gross = Number(line.grossWeightKg)
        const packageWeight = line.packageWeightKg == null ? null : Number(line.packageWeightKg)
        const net = line.netWeightKg == null ? null : Number(line.netWeightKg)
        const totalItems = line.totalItems == null || line.totalItems === '' ? null : Number(line.totalItems)
        const expectedNet = packageWeight === null ? null : Math.round((gross - packageWeight) * 100) / 100
        if (!clean(line.stockNumber, 80) || !Number.isFinite(gross) || gross <= 0 || (packageWeight !== null && (!Number.isFinite(packageWeight) || packageWeight < 0 || packageWeight > gross)) || (net !== null && (!Number.isFinite(net) || expectedNet === null || Math.abs(net - expectedNet) > 0.001)) || (totalItems !== null && (!Number.isInteger(totalItems) || totalItems < 1))) {
          return fail(res, 400, 'Every stock item needs valid weights. Total items must be a whole number above zero when entered.')
        }
      }
      const stockNumbers = lines.map(line => clean(line.stockNumber,80))
      if (new Set(stockNumbers.map(value => value.toLowerCase())).size !== stockNumbers.length) return fail(res, 400, 'Each stock item in a delivery needs a different stock number.')
      const clash = db.prepare(`SELECT s.stock_number FROM stocks s JOIN loads l ON l.id=s.load_id WHERE l.warehouse_id=? AND s.stock_number IN (${stockNumbers.map(() => '?').join(',')})`).get(warehouseId, ...stockNumbers)
      if (clash) return fail(res, 409, 'A stock item with that number already exists in this warehouse.')
      const now = new Date().toISOString(), loadId = id('load')
      transact(() => {
        db.prepare('INSERT INTO loads(id,supplier,reference,code,product_type,category,notes,warehouse_id,received_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)').run(loadId,supplier,reference,code,productType,category,notes,warehouseId,now,user.id)
        const insert = db.prepare(`INSERT INTO stocks(id,stock_number,load_id,position,gross_weight,package_weight,net_weight,total_items,note,stage,updated_at) VALUES(?,?,?,?,?,?,?,?,?,'Received',?)`)
        lines.forEach((line,index) => insert.run(id('stock'),clean(line.stockNumber,80),loadId,index+1,Number(line.grossWeightKg),line.packageWeightKg == null ? null : Number(line.packageWeightKg),line.netWeightKg == null ? null : Number(line.netWeightKg),line.totalItems == null || line.totalItems === '' ? null : Number(line.totalItems),clean(line.note,1000),now))
      })
      audit(warehouseId, user.id, 'stock.received', reference || supplier)
      return send(res, 201, { loadId, receivedAt: now, stockCount: lines.length })
    }
    if (req.method === 'GET' && route === '/api/dispatch') {
      if (!canUsePage(user,'dispatch') && !canUsePage(user,'inventory')) return send(res,200,{dispatches:[]})
      const wh = scopeWarehouse(user,url.searchParams.get('warehouseId'))
      const runs = wh
        ? db.prepare(`SELECT d.id,d.warehouse_id AS warehouseId,w.name AS warehouse,d.dispatch_reference AS reference,d.carrier,d.notes,d.dispatched_at AS dispatchedAt,u.name AS createdBy FROM dispatch_runs d JOIN warehouses w ON w.id=d.warehouse_id JOIN users u ON u.id=d.created_by WHERE d.warehouse_id=? ORDER BY d.dispatched_at DESC LIMIT 100`).all(wh)
        : db.prepare(`SELECT d.id,d.warehouse_id AS warehouseId,w.name AS warehouse,d.dispatch_reference AS reference,d.carrier,d.notes,d.dispatched_at AS dispatchedAt,u.name AS createdBy FROM dispatch_runs d JOIN warehouses w ON w.id=d.warehouse_id JOIN users u ON u.id=d.created_by ORDER BY d.dispatched_at DESC LIMIT 100`).all()
      const getStocks = db.prepare(`SELECT s.id,s.stock_number AS stockNumber,s.position,s.gross_weight AS grossWeightKg,s.net_weight AS netWeightKg,s.total_items AS totalItems,l.supplier,l.reference AS receivingReference,l.product_type AS productType FROM dispatch_run_stocks ds JOIN stocks s ON s.id=ds.stock_id JOIN loads l ON l.id=s.load_id WHERE ds.run_id=? ORDER BY l.received_at,s.position`)
      return send(res,200,{dispatches:runs.map(run=>({...run,stocks:getStocks.all(run.id)}))})
    }
    if (req.method === 'POST' && route === '/api/dispatch') {
      if (!canUsePage(user,'dispatch')) return fail(res,403,'Dispatch access is not assigned to this account.')
      const body = await readBody(req)
      const stockIds = Array.isArray(body.stockIds) ? [...new Set(body.stockIds.map(value => clean(value,100)).filter(Boolean))] : []
      const reference = clean(body.reference,120), carrier = clean(body.carrier,200), notes = clean(body.notes,1000)
      if (!stockIds.length || stockIds.length > 1000) return fail(res,400,'Select at least one stock item ready to dispatch.')
      if (!reference) return fail(res,400,'Enter a dispatch reference before confirming dispatch.')
      const now = new Date().toISOString()
      const dispatchId = id('dispatch')
      try {
        const outcome = transact(() => {
          const rows = db.prepare(`SELECT s.id,s.stage,l.warehouse_id AS warehouseId FROM stocks s JOIN loads l ON l.id=s.load_id WHERE s.id IN (${stockIds.map(() => '?').join(',')})`).all(...stockIds)
          if (rows.length !== stockIds.length) return { status: 404, message: 'One or more selected stock items could not be found.' }
          if (rows.some(stock => stock.stage !== 'Ready to dispatch')) return { status: 409, message: 'Every selected stock item must be ready to dispatch.' }
          const warehouseIds = [...new Set(rows.map(stock => stock.warehouseId))]
          if (warehouseIds.length !== 1 || (user.role !== 'super_admin' && warehouseIds[0] !== user.warehouse_id)) return { status: 404, message: 'One or more selected stock items could not be found.' }
          db.prepare('INSERT INTO dispatch_runs(id,warehouse_id,created_by,dispatch_reference,carrier,notes,dispatched_at) VALUES(?,?,?,?,?,?,?)').run(dispatchId,warehouseIds[0],user.id,reference,carrier,notes,now)
          const linkStock = db.prepare('INSERT INTO dispatch_run_stocks(run_id,stock_id) VALUES(?,?)')
          for (const stockId of stockIds) linkStock.run(dispatchId,stockId)
          const updated = db.prepare(`UPDATE stocks SET stage='Dispatched',updated_at=? WHERE stage='Ready to dispatch' AND id IN (${stockIds.map(() => '?').join(',')})`).run(now,...stockIds)
          if (updated.changes !== stockIds.length) throw Object.assign(new Error('Some stock changed before dispatch could be recorded. Refresh and review your selection.'), { status: 409 })
          return null
        })
        if (outcome) return fail(res,outcome.status,outcome.message)
      } catch (error) {
        if ((error).status) return fail(res,error.status,error.message)
        throw error
      }
      audit(user.warehouse_id, user.id, 'dispatch.recorded', reference)
      return send(res,200,{dispatchId,dispatchedCount:stockIds.length,dispatchedAt:now})
    }
    const stageMatch = route.match(/^\/api\/stocks\/([^/]+)\/stage$/)
    if (req.method === 'PATCH' && stageMatch) {
      const body = await readBody(req), stock = db.prepare('SELECT s.*,l.warehouse_id FROM stocks s JOIN loads l ON l.id=s.load_id WHERE s.id=?').get(decodeURIComponent(stageMatch[1]))
      if (!stock) return fail(res, 404, 'Stock item not found.')
      if (user.role !== 'super_admin' && stock.warehouse_id !== user.warehouse_id) return fail(res, 404, 'Stock item not found.')
      const permission = ['Received','Processing'].includes(stock.stage) ? 'processing' : stock.stage === 'Ready to dispatch' ? 'dispatch' : null
      if (permission && !canUsePage(user,permission)) return fail(res,403,`The ${permission} page is not assigned to this account.`)
      if (stock.stage === 'Ready to dispatch') return fail(res,409,'Enter a dispatch reference on the Dispatch page to record this stock as dispatched.')
      const next = { Received: 'Processing', Processing: 'Ready to dispatch', 'Ready to dispatch': 'Dispatched' }[stock.stage]
      if (body.stage !== next) return fail(res, 409, `This item must move from ${stock.stage} to ${next || 'no further stage'}.`)
      const now = new Date().toISOString()
      db.prepare('UPDATE stocks SET stage=?,updated_at=? WHERE id=?').run(next,now,stock.id)
      return send(res, 200, { id: stock.id, stage: next, updatedAt: now })
    }
    const catalogMatch = route.match(/^\/api\/catalog\/(suppliers|categories|productTypes)$/)
    if (req.method === 'POST' && catalogMatch) {
      if (!canManage(user)) return fail(res,403,'Account management access is required to manage catalog options.')
      const body = await readBody(req), name = clean(body.name)
      if (!name) return fail(res, 400, 'Enter a name.')
      const table = { suppliers: 'suppliers', categories: 'categories', productTypes: 'product_types' }[catalogMatch[1]]
      if (user.role !== 'super_admin') {
        try { db.prepare('INSERT INTO warehouse_catalog(id,warehouse_id,kind,name) VALUES(?,?,?,?)').run(id('catalog'),user.warehouse_id,catalogMatch[1],name) } catch { return fail(res, 409, 'That option already exists.') }
      } else try { db.prepare(`INSERT INTO ${table}(id,name) VALUES(?,?)`).run(id('catalog'),name) } catch { return fail(res, 409, 'That option already exists.') }
      return send(res, 201, { name })
    }
    const catalogItemMatch = route.match(/^\/api\/catalog\/(suppliers|categories|productTypes)\/([^/]+)$/)
    if (catalogItemMatch) {
      const table = { suppliers: 'suppliers', categories: 'categories', productTypes: 'product_types' }[catalogItemMatch[1]]
      const currentName = decodeURIComponent(catalogItemMatch[2])
      if (user.role !== 'super_admin') {
        if (!canManage(user)) return fail(res,403,'You do not have permission to manage warehouse options.')
        if (req.method === 'PATCH') {
          const name = clean((await readBody(req)).name)
          if (!name) return fail(res,400,'Enter a name.')
          try {
            const result=db.prepare('UPDATE warehouse_catalog SET name=? WHERE warehouse_id=? AND kind=? AND name=? COLLATE NOCASE').run(name,user.warehouse_id,catalogItemMatch[1],currentName)
            return result.changes ? send(res,200,{name}) : fail(res,404,'That warehouse option no longer exists.')
          } catch { return fail(res,409,'That option already exists.') }
        }
        if (req.method === 'DELETE') {
          const result=db.prepare('DELETE FROM warehouse_catalog WHERE warehouse_id=? AND kind=? AND name=? COLLATE NOCASE').run(user.warehouse_id,catalogItemMatch[1],currentName)
          return result.changes ? send(res,200,{name:currentName}) : fail(res,404,'That warehouse option no longer exists.')
        }
      }
      if (req.method === 'PATCH') {
        const name = clean((await readBody(req)).name)
        if (!name) return fail(res, 400, 'Enter a name.')
        try {
          const result = db.prepare(`UPDATE ${table} SET name=? WHERE name=? COLLATE NOCASE`).run(name,currentName)
          return result.changes ? send(res, 200, { name }) : fail(res, 404, 'That option no longer exists.')
        } catch { return fail(res, 409, 'That option already exists.') }
      }
      if (req.method === 'DELETE') {
        const result = db.prepare(`DELETE FROM ${table} WHERE name=? COLLATE NOCASE`).run(currentName)
        return result.changes ? send(res, 200, { name: currentName }) : fail(res, 404, 'That option no longer exists.')
      }
    }
    if (req.method === 'POST' && route === '/api/warehouses') {
      if (user.role !== 'super_admin') return fail(res, 403, 'Only the super admin can add warehouses.')
      const body = await readBody(req), name = clean(body.name)
      if (!name) return fail(res, 400, 'Enter a warehouse name.')
      const warehouseId = id('wh')
      try { db.prepare('INSERT INTO warehouses(id,name) VALUES(?,?)').run(warehouseId,name); seedWarehouseCatalog(warehouseId) } catch { return fail(res, 409, 'That warehouse already exists.') }
      return send(res, 201, { id: warehouseId, name })
    }
    if (req.method === 'POST' && route === '/api/invitations') {
      if (!canManage(user)) return fail(res, 403, 'You do not have permission to invite team members.')
      const body = await readBody(req), name = clean(body.name,100), email = clean(body.email,200).toLowerCase(), role = body.role, warehouseId = scopeWarehouse(user, body.warehouseId)
      if (name.length < 2 || !validEmail(email) || !warehouseId || !['staff','warehouse_admin'].includes(role) || (user.role === 'warehouse_admin' && role !== 'staff')) return fail(res, 400, 'Check the teammate details and access level.')
      if (!db.prepare('SELECT id FROM warehouses WHERE id=? AND active=1').get(warehouseId)) return fail(res,400,'Choose an active warehouse.')
      if (env.NODE_ENV==='production' && !emailReady()) return fail(res,503,'Email delivery is not configured. The invitation was not created.')
      if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) return fail(res, 409, 'That invitation cannot be created for those details.')
      if (db.prepare('SELECT 1 FROM invitations WHERE email=? COLLATE NOCASE AND expires_at>?').get(email,Date.now())) return fail(res,409,'That invitation cannot be created for those details.')
      const token = randomBytes(32).toString('base64url'), tokenHash = sha(token)
      const requestedPages=Array.isArray(body.pageAccess)?[...new Set(body.pageAccess.filter(page=>pageIds.includes(page)))]:[]
      if (role==='staff' && requestedPages.length===0) return fail(res,400,'Select at least one page for this invitation.')
      const expiresAt = Date.now()+259200000
      db.prepare('INSERT INTO invitations(id,token_hash,email,name,role,warehouse_id,page_access,expires_at,created_by) VALUES(?,?,?,?,?,?,?,?,?)').run(id('inv'),tokenHash,email,name,role,warehouseId,role==='staff'?JSON.stringify(requestedPages):JSON.stringify(pageIds),expiresAt,user.id)
      audit(warehouseId, user.id, 'invitation.created', email)
      const invitationUrl = `${appBaseUrl}/?invite=${encodeURIComponent(token)}`
      try {
        const delivery = await deliverAuthEmail({to:email,subject:'You are invited to WareDigitise',heading:'Set up your WareDigitise account',message:`Hello ${name}, you have been invited to join ${db.prepare('SELECT name FROM warehouses WHERE id=?').get(warehouseId).name}. Set a username and password to activate your account.`,button:'Accept invitation',url:invitationUrl})
        const developmentLink = delivery.developmentLink
        return send(res,201,{email,expiresAt:new Date(expiresAt).toISOString(),message:developmentLink?'Local invitation preview is ready. Email delivery is not configured.':'Invitation email sent.',developmentLink,deliveryMode:developmentLink?'preview':'email'})
      } catch(error) {
        db.prepare('DELETE FROM invitations WHERE token_hash=?').run(tokenHash)
        console.error('Invitation email delivery failed:',error)
        return fail(res,503,'We could not send the invitation email. No invitation was created; please try again.')
      }
    }
    if (req.method === 'DELETE' && publicInviteMatch) {
      if (!canManage(user)) return fail(res,403,'You do not have permission to manage invitations.')
      const invitation = db.prepare('SELECT warehouse_id FROM invitations WHERE id=? AND expires_at>?').get(decodeURIComponent(publicInviteMatch[1]),Date.now())
      if (!invitation || (user.role !== 'super_admin' && invitation.warehouse_id !== user.warehouse_id)) return fail(res,404,'Invitation not found.')
      db.prepare('DELETE FROM invitations WHERE id=?').run(decodeURIComponent(publicInviteMatch[1]))
      audit(invitation.warehouse_id, user.id, 'invitation.revoked', '')
      return send(res,200,{ok:true})
    }
    if (req.method === 'POST' && route === '/api/users/invite') return fail(res, 410, 'Use the invitation flow.')
    if (req.method === 'POST' && route === '/api/users') return fail(res,410,'Use the invitation flow.')
    if (req.method === 'GET' && route === '/api/users') {
      if (!canManage(user)) return fail(res, 403, 'You do not have permission to manage team members.')
      const members = user.role === 'super_admin' ? db.prepare(`SELECT u.id,u.name,u.username,u.email,u.email_verified AS emailVerified,u.role,u.active,w.id AS warehouseId,w.name AS warehouse FROM users u LEFT JOIN warehouses w ON w.id=u.warehouse_id WHERE u.role!='super_admin' ORDER BY w.name,u.name`).all() : db.prepare(`SELECT u.id,u.name,u.username,u.email,u.email_verified AS emailVerified,u.role,u.active,w.id AS warehouseId,w.name AS warehouse FROM users u LEFT JOIN warehouses w ON w.id=u.warehouse_id WHERE u.warehouse_id=? ORDER BY u.name`).all(user.warehouse_id)
      return send(res,200,{members:members.map(member => ({ ...member, pageAccess: pageAccessFor(member) }))})
    }
    const accessMatch = route.match(/^\/api\/users\/([^/]+)\/access$/)
    if (req.method === 'PATCH' && accessMatch) {
      if (!canManage(user)) return fail(res,403,'You do not have permission to manage team access.')
      const memberId = decodeURIComponent(accessMatch[1])
      const member = db.prepare("SELECT * FROM users WHERE id=? AND role='staff'").get(memberId)
      if (!member || (user.role === 'warehouse_admin' && member.warehouse_id !== user.warehouse_id)) return fail(res,404,'Staff account not found.')
      const body = await readBody(req)
      const pages = Array.isArray(body.pageAccess) ? [...new Set(body.pageAccess.filter(page => pageIds.includes(page)))] : []
      if (!pages.length) return fail(res,400,'Select at least one page for this account.')
      setPageAccess(memberId,pages)
      return send(res,200,{ok:true,pageAccess:pages})
    }
    if (req.method === 'PATCH' && /^\/api\/users\/[^/]+\/deactivate$/.test(route)) {
      if (!canManage(user)) return fail(res,403,'You do not have permission to manage team members.')
      const memberId=route.split('/')[3], member=db.prepare('SELECT * FROM users WHERE id=? AND role!=\'super_admin\'').get(memberId)
      if (!member || (user.role==='warehouse_admin' && (member.warehouse_id!==user.warehouse_id || member.role!=='staff'))) return fail(res,404,'Team member not found.')
      if (member.id===user.id) return fail(res,400,'You cannot deactivate your own account.')
      db.prepare('UPDATE users SET active=0 WHERE id=?').run(memberId); db.prepare('DELETE FROM sessions WHERE user_id=?').run(memberId); audit(member.warehouse_id, user.id, 'user.deactivated', member.email)
      return send(res,200,{ok:true})
    }
    return fail(res,404,'Endpoint not found.')
  } catch (error) {
    if (error?.status) return fail(res, error.status, error.message)
    console.error(error)
    return fail(res,500,'The workspace server could not complete that request.')
  }
})

const port = Number(env.PORT || 8787)
const host = env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1'
if (globalThis.__WAREDIGITISE_CLOUDFLARE__) server.listen(port)
else server.listen(port, host, () => console.log(`WareDigitise server listening on http://${host}:${port}`))

export { server }
