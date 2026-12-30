import express from 'express';
import rateLimit from 'express-rate-limit';
import {
  validateEmail,
  validatePassword,
  validateMessagePatch,
  bulkPatch,
  BULK_ACTION_NAMES,
  UUID_RE
} from './validate.js';
import { mountContentRoutes } from './admin-content.js';

const COOKIE = 'admin_token';
const MESSAGES = 'contact_messages';
const SUBSCRIBERS = 'newsletter_subscribers';
const LOGIN_LOG = 'admin_login_log';
const PAGE_SIZE = 20;
const EXPORT_LIMIT = 5000;
const TRASH_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;
const FIELDS = 'id,email,subject,message,is_read,is_starred,status,admin_note,created_at';
const FOLDERS = ['all', 'inbox', 'unread', 'starred', 'archived', 'spam', 'trash'];
const VISIBLE = ['inbox', 'archived']; // "everything that is not spam or trash"

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

function setCookie(req, res, value, maxAge) {
  const parts = [
    `${COOKIE}=${encodeURIComponent(value)}`,
    'Path=/api/admin',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${maxAge}`
  ];
  if (req.secure) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

/** Keeps only letters, digits, spaces and @ . _ - so the value can never alter a filter expression. */
export function cleanQuery(q) {
  if (typeof q !== 'string') return '';
  return q.replace(/[^\p{L}\p{N}\s@._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 60);
}

/** Quotes a CSV cell and neutralises spreadsheet formulas (CSV injection). */
export function csvCell(value) {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/** Restricts a messages query to one folder. */
function applyFolder(query, folder) {
  switch (folder) {
    case 'inbox': return query.eq('status', 'inbox');
    case 'unread': return query.eq('status', 'inbox').eq('is_read', false);
    case 'starred': return query.eq('is_starred', true).in('status', VISIBLE);
    case 'archived': return query.eq('status', 'archived');
    case 'spam': return query.eq('status', 'spam');
    case 'trash': return query.eq('status', 'trash');
    default: return query.in('status', VISIBLE);
  }
}

/** Message counts per folder (head requests: no rows are transferred). */
async function getCounts(sb) {
  const head = () => sb.from(MESSAGES).select('id', { count: 'exact', head: true });
  const results = await Promise.all([
    head().eq('status', 'inbox'),
    head().eq('status', 'inbox').eq('is_read', false),
    head().eq('is_starred', true).in('status', VISIBLE),
    head().eq('status', 'archived'),
    head().eq('status', 'spam'),
    head().eq('status', 'trash')
  ]);
  const bad = results.find((r) => r.error);
  if (bad) throw Object.assign(new Error('count failed'), { code: bad.error.code });
  const [inbox, unread, starred, archived, spam, trash] = results.map((r) => r.count ?? 0);
  return { all: inbox + archived, inbox, unread, starred, archived, spam, trash };
}

/** Best-effort audit entry: never blocks or breaks the request. */
async function logEvent(sb, req, event) {
  try {
    await sb.from(LOGIN_LOG).insert({
      event,
      ip: String(req.ip || '').slice(0, 64) || null,
      user_agent: String(req.get('user-agent') || '').slice(0, 300) || null
    });
  } catch {
    /* ignore */
  }
}

const fail = (res, status, error, extra = {}) => res.status(status).json({ ok: false, error, ...extra });

/**
 * Admin API. Every data request runs with the signed-in user's own token, so the
 * database's Row Level Security (public.is_admin()) is the real gatekeeper.
 *
 * @param {object} deps
 * @param {{login:Function, forToken:Function, getUser?:Function, changePassword?:Function}|null} deps.admin
 * @param {number} [deps.loginLimit]
 */
export function createAdminRouter({ admin, loginLimit = 10 }) {
  const router = express.Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use(express.json({ limit: '16kb', type: 'application/json' }));

  const limiter = (limit, windowMs = 15 * 60 * 1000) =>
    rateLimit({
      windowMs,
      limit,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: { ok: false, error: 'Too many attempts. Please try again later.' }
    });
  const loginLimiter = limiter(loginLimit);
  const passwordLimiter = limiter(Math.max(5, Math.floor(loginLimit / 2)));

  // ---------- login / logout ----------
  router.post('/login', loginLimiter, async (req, res) => {
    if (!admin) return fail(res, 503, 'Admin is not available right now.');

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const email = validateEmail(body.email);
    const password = typeof body.password === 'string' ? body.password : '';
    if (!email.ok || password.length < 1 || password.length > 200) {
      return fail(res, 400, 'Enter a valid email and password.');
    }

    try {
      const session = await admin.login(email.email, password);
      if (!session) return fail(res, 401, 'Incorrect email or password.');

      const sb = admin.forToken(session.token);
      const { data, error } = await sb.rpc('is_admin');
      if (error || data !== true) return fail(res, 403, 'This account is not an admin.');

      const maxAge = Math.min(Math.max(Number(session.expiresIn) | 0, 60), 8 * 3600);
      setCookie(req, res, session.token, maxAge);
      await logEvent(sb, req, 'login');
      return res.json({ ok: true, email: session.email });
    } catch {
      console.error('[admin] login error');
      return fail(res, 502, 'Could not sign in right now.');
    }
  });

  router.post('/logout', async (req, res) => {
    if (req.get('x-admin-request') !== '1') return fail(res, 403, 'Forbidden.');
    const token = readCookie(req, COOKIE);
    if (token && admin) await logEvent(admin.forToken(token), req, 'logout');
    setCookie(req, res, '', 0);
    return res.json({ ok: true });
  });

  // ---------- auth gate for everything below ----------
  async function requireAdmin(req, res, next) {
    if (!admin) return fail(res, 503, 'Admin is not available right now.');

    const token = readCookie(req, COOKIE);
    if (!token) return fail(res, 401, 'Not signed in.');

    // Custom header blocks cross-site form posts (browsers cannot add it without CORS approval).
    if (req.method !== 'GET' && req.get('x-admin-request') !== '1') return fail(res, 403, 'Forbidden.');

    try {
      const sb = admin.forToken(token);
      const { data, error } = await sb.rpc('is_admin');
      if (error || data !== true) {
        setCookie(req, res, '', 0);
        return fail(res, 401, 'Session expired. Please sign in again.');
      }
      req.sb = sb;
      req.adminToken = token;
      return next();
    } catch {
      console.error('[admin] auth check error');
      return fail(res, 502, 'Something went wrong.');
    }
  }

  router.get('/session', requireAdmin, async (req, res) => {
    let email = null;
    try {
      email = admin.getUser ? await admin.getUser(req.adminToken) : null;
    } catch {
      /* optional */
    }
    return res.json({ ok: true, email });
  });

  // ---------- dashboard ----------
  router.get('/stats', requireAdmin, async (req, res) => {
    const sb = req.sb;
    const since = new Date(Date.now() - 30 * DAY).toISOString();

    try {
      // Trash older than 30 days is removed for good (best effort).
      try {
        await sb.from(MESSAGES).delete().eq('status', 'trash').lt('trashed_at', new Date(Date.now() - TRASH_DAYS * DAY).toISOString());
      } catch {
        /* ignore */
      }

      const [counts, recent, series, subs, projects, skills] = await Promise.all([
        getCounts(sb),
        sb.from(MESSAGES).select(FIELDS).in('status', VISIBLE).order('created_at', { ascending: false }).limit(5),
        sb.from(MESSAGES).select('created_at').in('status', VISIBLE).gte('created_at', since).order('created_at', { ascending: false }).limit(2000),
        sb.from(SUBSCRIBERS).select('id', { count: 'exact', head: true }),
        sb.from('projects').select('id', { count: 'exact', head: true }),
        sb.from('skills').select('id', { count: 'exact', head: true })
      ]);
      const bad = [recent, series, subs, projects, skills].find((r) => r.error);
      if (bad) {
        console.error('[admin] stats failed', { code: bad.error.code });
        return fail(res, 502, 'Could not load the dashboard.');
      }
      return res.json({
        ok: true,
        counts,
        recent: recent.data || [],
        series: (series.data || []).map((r) => r.created_at),
        totals: { subscribers: subs.count ?? 0, projects: projects.count ?? 0, skills: skills.count ?? 0 }
      });
    } catch {
      console.error('[admin] stats error');
      return fail(res, 502, 'Could not load the dashboard.');
    }
  });

  // ---------- messages ----------
  router.get('/messages', requireAdmin, async (req, res) => {
    const folder = FOLDERS.includes(req.query.folder) ? req.query.folder : 'all';
    const q = cleanQuery(req.query.q);
    const page = Math.min(Math.max(Number.parseInt(req.query.page, 10) || 1, 1), 10000);
    const from = (page - 1) * PAGE_SIZE;

    try {
      let list = req.sb
        .from(MESSAGES)
        .select(FIELDS, { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(from, from + PAGE_SIZE - 1);
      list = applyFolder(list, folder);
      if (q) list = list.or(`subject.ilike.%${q}%,email.ilike.%${q}%,message.ilike.%${q}%`);

      const [rows, counts] = await Promise.all([list, getCounts(req.sb)]);
      if (rows.error) {
        console.error('[admin] list failed', { code: rows.error.code });
        return fail(res, 502, 'Could not load messages.');
      }
      return res.json({
        ok: true,
        messages: rows.data || [],
        total: rows.count ?? 0,
        page,
        pageSize: PAGE_SIZE,
        folder,
        counts
      });
    } catch {
      console.error('[admin] list error');
      return fail(res, 502, 'Could not load messages.');
    }
  });

  router.post('/messages/bulk', requireAdmin, async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const { ids, action } = body;
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 100 || !ids.every((i) => typeof i === 'string' && UUID_RE.test(i))) {
      return fail(res, 400, 'Select between 1 and 100 messages.');
    }
    if (!BULK_ACTION_NAMES.includes(action)) return fail(res, 400, 'Unknown action.');

    try {
      let result;
      if (action === 'delete') {
        // Permanent deletion is only allowed for messages that are already in the trash.
        result = await req.sb.from(MESSAGES).delete().in('id', ids).eq('status', 'trash').select('id');
      } else {
        result = await req.sb.from(MESSAGES).update(bulkPatch(action)).in('id', ids).select('id');
      }
      if (result.error) return fail(res, 502, 'Could not update the messages.');
      return res.json({ ok: true, affected: (result.data || []).length });
    } catch {
      return fail(res, 502, 'Could not update the messages.');
    }
  });

  router.post('/messages/empty-trash', requireAdmin, async (req, res) => {
    try {
      const { data, error } = await req.sb.from(MESSAGES).delete().eq('status', 'trash').select('id');
      if (error) return fail(res, 502, 'Could not empty the trash.');
      return res.json({ ok: true, deleted: (data || []).length });
    } catch {
      return fail(res, 502, 'Could not empty the trash.');
    }
  });

  router.patch('/messages/:id', requireAdmin, async (req, res) => {
    if (!UUID_RE.test(req.params.id)) return fail(res, 400, 'Invalid id.');
    const parsed = validateMessagePatch(req.body);
    if (!parsed.ok) return res.status(400).json({ ok: false, error: 'Invalid update.', errors: parsed.errors });

    try {
      const { data, error } = await req.sb.from(MESSAGES).update(parsed.values).eq('id', req.params.id).select('id');
      if (error) return fail(res, 502, 'Could not update the message.');
      if (!data || data.length === 0) return fail(res, 404, 'Message not found.');
      return res.json({ ok: true });
    } catch {
      return fail(res, 502, 'Could not update the message.');
    }
  });

  router.delete('/messages/:id', requireAdmin, async (req, res) => {
    if (!UUID_RE.test(req.params.id)) return fail(res, 400, 'Invalid id.');
    try {
      const { data, error } = await req.sb.from(MESSAGES).delete().eq('id', req.params.id).eq('status', 'trash').select('id');
      if (error) return fail(res, 502, 'Could not delete the message.');
      if (!data || data.length === 0) return fail(res, 404, 'Message not found in the trash.');
      return res.json({ ok: true });
    } catch {
      return fail(res, 502, 'Could not delete the message.');
    }
  });

  router.get('/export.csv', requireAdmin, async (req, res) => {
    try {
      const { data, error } = await req.sb
        .from(MESSAGES)
        .select(FIELDS)
        .order('created_at', { ascending: false })
        .limit(EXPORT_LIMIT);
      if (error) return fail(res, 502, 'Could not export.');

      const head = ['Date', 'Email', 'Subject', 'Message', 'Folder', 'Starred', 'Read', 'Note'].map(csvCell).join(',');
      const lines = (data || []).map((m) =>
        [m.created_at, m.email, m.subject, m.message, m.status, m.is_starred ? 'yes' : 'no', m.is_read ? 'yes' : 'no', m.admin_note]
          .map(csvCell)
          .join(',')
      );
      res.set({
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="messages.csv"'
      });
      return res.send('\uFEFF' + [head, ...lines].join('\r\n'));
    } catch {
      return fail(res, 502, 'Could not export.');
    }
  });

  // ---------- newsletter subscribers ----------
  router.get('/newsletter', requireAdmin, async (req, res) => {
    const q = cleanQuery(req.query.q);
    const page = Math.min(Math.max(Number.parseInt(req.query.page, 10) || 1, 1), 10000);
    const from = (page - 1) * PAGE_SIZE;
    try {
      let list = req.sb
        .from(SUBSCRIBERS)
        .select('id,email,created_at', { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(from, from + PAGE_SIZE - 1);
      if (q) list = list.ilike('email', `%${q}%`);
      const { data, count, error } = await list;
      if (error) return fail(res, 502, 'Could not load subscribers.');
      return res.json({ ok: true, items: data || [], total: count ?? 0, page, pageSize: PAGE_SIZE });
    } catch {
      return fail(res, 502, 'Could not load subscribers.');
    }
  });

  router.get('/newsletter/export.csv', requireAdmin, async (req, res) => {
    try {
      const { data, error } = await req.sb
        .from(SUBSCRIBERS)
        .select('email,created_at')
        .order('created_at', { ascending: false })
        .limit(EXPORT_LIMIT);
      if (error) return fail(res, 502, 'Could not export.');
      const lines = (data || []).map((s) => [s.email, s.created_at].map(csvCell).join(','));
      res.set({
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="subscribers.csv"'
      });
      return res.send('\uFEFF' + [['Email', 'Subscribed'].map(csvCell).join(','), ...lines].join('\r\n'));
    } catch {
      return fail(res, 502, 'Could not export.');
    }
  });

  router.delete('/newsletter/:id', requireAdmin, async (req, res) => {
    if (!UUID_RE.test(req.params.id)) return fail(res, 400, 'Invalid id.');
    try {
      const { data, error } = await req.sb.from(SUBSCRIBERS).delete().eq('id', req.params.id).select('id');
      if (error) return fail(res, 502, 'Could not remove the subscriber.');
      if (!data || data.length === 0) return fail(res, 404, 'Subscriber not found.');
      return res.json({ ok: true });
    } catch {
      return fail(res, 502, 'Could not remove the subscriber.');
    }
  });

  // ---------- projects & skills ----------
  mountContentRoutes(router, requireAdmin);

  // ---------- security: login activity + password change ----------
  router.get('/logins', requireAdmin, async (req, res) => {
    try {
      const { data, error } = await req.sb
        .from(LOGIN_LOG)
        .select('id,event,ip,user_agent,created_at')
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) return fail(res, 502, 'Could not load activity.');
      return res.json({ ok: true, items: data || [] });
    } catch {
      return fail(res, 502, 'Could not load activity.');
    }
  });

  router.post('/password', passwordLimiter, requireAdmin, async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const current = typeof body.current === 'string' ? body.current : '';
    if (!current || current.length > 200) return fail(res, 400, 'Enter your current password.');
    const check = validatePassword(body.next, current);
    if (!check.ok) return fail(res, 400, check.error);
    if (!admin.getUser || !admin.changePassword) return fail(res, 503, 'Password change is not available.');

    try {
      const email = await admin.getUser(req.adminToken);
      if (!email) return fail(res, 401, 'Session expired. Please sign in again.');

      // Re-check the current password before changing it.
      const session = await admin.login(email, current);
      if (!session) return fail(res, 400, 'Your current password is incorrect.');

      const result = await admin.changePassword(session.token, body.next);
      if (!result.ok) {
        return result.weak
          ? fail(res, 400, 'That password was rejected. Choose a stronger one.')
          : fail(res, 502, 'Could not change the password right now.');
      }
      await logEvent(admin.forToken(session.token), req, 'password_change');
      const maxAge = Math.min(Math.max(Number(session.expiresIn) | 0, 60), 8 * 3600);
      setCookie(req, res, session.token, maxAge);
      return res.json({ ok: true });
    } catch {
      console.error('[admin] password change error');
      return fail(res, 502, 'Could not change the password right now.');
    }
  });

  router.use((_req, res) => fail(res, 404, 'Not found'));
  return router;
}
