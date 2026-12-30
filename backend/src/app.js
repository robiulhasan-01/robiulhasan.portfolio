import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateEmail, validateContact } from './validate.js';
import { createAdminRouter } from './admin.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_ROOT = path.resolve(__dirname, '../..'); // the portfolio folder

const TABLE = 'newsletter_subscribers';
const CONTACT_TABLE = 'contact_messages';
const UNIQUE_VIOLATION = '23505'; // already subscribed

/**
 * @param {object} deps
 * @param {object|null} deps.supabase  Supabase client (or null if not configured)
 * @param {string[]}   deps.allowedOrigins
 * @param {boolean}    deps.trustProxy
 * @param {number}     [deps.rateLimitMax]  max signups per IP per 15 min
 */
export function createApp({
  supabase,
  admin = null,
  adminLoginLimit = 10,
  allowedOrigins = [],
  allowLocalDevOrigins = false,
  trustProxy = false,
  rateLimitMax = 5,
  contactRateLimitMax = 5
}) {
  const app = express();
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          'default-src': ["'self'"],
          'script-src': ["'self'"],
          'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          'font-src': ['https://fonts.gstatic.com'],
          'img-src': [
            "'self'",
            'data:',
            'https://cdn.jsdelivr.net',
            'https://ghchart.rshah.org',
            'https://streak-stats.demolab.com'
          ],
          'connect-src': ["'self'", 'https://api.github.com'],
          'object-src': ["'none'"],
          'base-uri': ["'self'"],
          'form-action': ["'self'"],
          'frame-ancestors': ["'none'"]
        }
      }
    })
  );

  // Cross-origin calls are allowed only for explicitly listed origins.
  // In development, any http://localhost:* / http://127.0.0.1:* origin is also
  // allowed so the public pages work from VS Code Live Server (e.g. :5502).
  // (The admin panel uses a same-origin cookie, so open it on the Express port.)
  const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
  app.use(
    '/api',
    cors({
      origin(origin, cb) {
        if (!origin) return cb(null, false);
        const ok = allowedOrigins.includes(origin) || (allowLocalDevOrigins && LOCAL_ORIGIN.test(origin));
        return cb(null, ok ? origin : false);
      },
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Accept'],
      maxAge: 600
    })
  );

  // Per-route body limits: tiny for newsletter, larger for contact messages.
  const jsonSmall = express.json({ limit: '2kb', type: 'application/json' });
  const jsonContact = express.json({ limit: '16kb', type: 'application/json' });

  // ---------- API ----------
  app.get('/api/health', (_req, res) => {
    // Reports only whether Supabase is configured. Never returns env values.
    res.json({ ok: true, supabaseConfigured: Boolean(supabase) });
  });

  const subscribeLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: rateLimitMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { ok: false, error: 'Too many attempts. Please try again later.' }
  });

  app.post('/api/newsletter/subscribe', subscribeLimiter, jsonSmall, async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};

    // Honeypot: bots fill hidden fields. Answer "ok" and do nothing.
    if (typeof body._gotcha === 'string' && body._gotcha.length > 0) {
      return res.json({ ok: true });
    }

    const parsed = validateEmail(body.email);
    if (!parsed.ok) return res.status(400).json({ ok: false, error: parsed.error });

    if (!supabase) {
      return res
        .status(503)
        .json({ ok: false, error: 'Newsletter signup is not available right now.' });
    }

    try {
      const { error } = await supabase.from(TABLE).insert({ email: parsed.email });

      // Duplicates return the same success response so the endpoint cannot be
      // used to find out whether an address is already subscribed.
      if (error && error.code !== UNIQUE_VIOLATION) {
        console.error('[newsletter] insert failed', { code: error.code, status: error.status });
        return res.status(502).json({ ok: false, error: 'Could not subscribe right now.' });
      }
      return res.json({ ok: true });
    } catch {
      console.error('[newsletter] unexpected error');
      return res.status(502).json({ ok: false, error: 'Could not subscribe right now.' });
    }
  });

  const contactLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: contactRateLimitMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { ok: false, error: 'Too many messages. Please try again later.' }
  });

  app.post('/api/contact', contactLimiter, jsonContact, async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};

    // Honeypot: bots fill hidden fields. Answer "ok" and do nothing.
    if (typeof body._gotcha === 'string' && body._gotcha.length > 0) {
      return res.json({ ok: true });
    }

    const parsed = validateContact(body);
    if (!parsed.ok) return res.status(400).json({ ok: false, errors: parsed.errors });

    if (!supabase) {
      return res.status(503).json({ ok: false, error: 'Messaging is not available right now.' });
    }

    try {
      const { error } = await supabase.from(CONTACT_TABLE).insert(parsed.values);
      if (error) {
        console.error('[contact] insert failed', { code: error.code, status: error.status, message: error.message, hint: error.hint });
        return res.status(502).json({ ok: false, error: 'Could not send your message right now.' });
      }
      return res.json({ ok: true });
    } catch {
      console.error('[contact] unexpected error');
      return res.status(502).json({ ok: false, error: 'Could not send your message right now.' });
    }
  });

  // ---------- Public content (managed from the admin panel) ----------
  // Read with the publishable key; RLS only exposes rows where visible = true.
  const publicList = (table, columns, orderBy) => async (_req, res) => {
    if (!supabase) return res.status(503).json({ ok: false, error: 'Not available right now.' });
    try {
      let q = supabase.from(table).select(columns).eq('visible', true);
      for (const col of orderBy) q = q.order(col, { ascending: true });
      const { data, error } = await q;
      if (error) {
        console.error(`[public] ${table} failed`, { code: error.code });
        return res.status(502).json({ ok: false, error: 'Could not load content.' });
      }
      res.set('Cache-Control', 'public, max-age=60');
      return res.json({ ok: true, items: data || [] });
    } catch {
      return res.status(502).json({ ok: false, error: 'Could not load content.' });
    }
  };
  app.get('/api/projects', publicList('projects', 'name,category,description,status,tags,repo_url,live_url,sort_order', ['sort_order', 'created_at']));
  app.get('/api/skills', publicList('skills', 'category,name,icon,invert,sort_order', ['sort_order', 'created_at']));

  app.use('/api/admin', createAdminRouter({ admin, loginLimit: adminLoginLimit }));

  app.use('/api', (_req, res) => res.status(404).json({ ok: false, error: 'Not found' }));

  // ---------- Static site (explicit allow-list: never serves backend/ or .env) ----------
  const staticOpts = { dotfiles: 'deny', index: false };
  app.use('/css', express.static(path.join(SITE_ROOT, 'css'), staticOpts));
  app.use('/js', express.static(path.join(SITE_ROOT, 'js'), staticOpts));
  app.use('/assets', express.static(path.join(SITE_ROOT, 'assets'), staticOpts));
  app.get('/', (_req, res) => res.sendFile(path.join(SITE_ROOT, 'index.html')));
  app.get('/admin', (_req, res) => {
    res.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' });
    res.sendFile(path.join(SITE_ROOT, 'admin.html'));
  });

  // ---------- Error handler ----------
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err && (err.type === 'entity.parse.failed' || err.type === 'entity.too.large')) {
      return res.status(400).json({ ok: false, error: 'Invalid request.' });
    }
    console.error('[server] unhandled error');
    return res.status(500).json({ ok: false, error: 'Something went wrong.' });
  });

  return app;
}
