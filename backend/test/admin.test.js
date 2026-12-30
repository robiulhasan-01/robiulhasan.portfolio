import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { cleanQuery, csvCell } from '../src/admin.js';

const ID = '3f2b8c1e-5d4a-4b7e-9a10-1c2d3e4f5a6b';
const ID2 = '4f2b8c1e-5d4a-4b7e-9a10-1c2d3e4f5a6c';
const log = [];

const rows = [
  { id: ID, email: 'a@b.com', subject: 'Hello', message: 'Hi there, nice site', is_read: false, is_starred: false, status: 'inbox', admin_note: null, created_at: '2026-11-29T10:00:00Z' },
  { id: ID2, email: 'c@d.com', subject: '=HYPERLINK("evil")', message: 'm', is_read: true, is_starred: true, status: 'archived', admin_note: 'call back', created_at: '2026-11-28T10:00:00Z' }
];

// Chainable, awaitable stand-in for a Supabase query builder. Every call is recorded in `log`.
function makeBuilder(table, resolveResult) {
  const ops = [];
  const proxy = new Proxy({}, {
    get(_t, prop) {
      if (prop === 'then') return (resolve) => resolve(resolveResult(table, ops));
      return (...args) => { log.push([prop, ...args]); ops.push([prop, ...args]); return proxy; };
    }
  });
  return proxy;
}
function defaultResult(table, ops) {
  const isHead = ops.some((o) => o[0] === 'select' && o[2] && o[2].head);
  if (isHead) return { count: 2, error: null };
  if (ops.some((o) => ['update', 'delete', 'insert'].includes(o[0]))) return { data: [{ id: ID }], error: null };
  if (table === 'contact_messages') return { data: rows, count: 2, error: null };
  return { data: [], count: 0, error: null };
}
const fakeClient = (isAdmin) => ({ rpc: async () => ({ data: isAdmin, error: null }), from: (t) => makeBuilder(t, defaultResult) });

let changedPassword = null;
const adapter = {
  async login(email, password) {
    if (password !== 'secret') return null;
    if (email === 'admin@example.com') return { token: 'tok-admin', expiresIn: 3600, email };
    if (email === 'user@example.com') return { token: 'tok-user', expiresIn: 3600, email };
    return null;
  },
  forToken(token) { return fakeClient(token === 'tok-admin'); },
  async getUser(token) { return token === 'tok-admin' ? 'admin@example.com' : null; },
  async changePassword(_token, password) { changedPassword = password; return { ok: true }; }
};

let ctx;
before(async () => {
  const app = createApp({ supabase: null, admin: adapter, adminLoginLimit: 1000 });
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  ctx = { server, base: `http://127.0.0.1:${server.address().port}` };
});
after(() => ctx.server.close());

const H = { 'Content-Type': 'application/json', 'X-Admin-Request': '1' };
const authed = (extra = {}) => ({ ...H, Cookie: 'admin_token=tok-admin', ...extra });
const call = (method, path, { headers = {}, body } = {}) =>
  fetch(`${ctx.base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });

test('helpers: cleanQuery strips filter-breaking characters', () => {
  assert.equal(cleanQuery('foo,bar)(baz'), 'foobarbaz');
  assert.equal(cleanQuery('a@b.com'), 'a@b.com');
  assert.equal(cleanQuery('x'.repeat(200)).length, 60);
  assert.equal(cleanQuery(42), '');
});

test('helpers: csvCell escapes quotes and blocks formulas', () => {
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('=1+1'), `"'=1+1"`);
  assert.equal(csvCell('@SUM(A1)'), `"'@SUM(A1)"`);
  assert.equal(csvCell(null), '""');
});

test('admin page is served with noindex', async () => {
  const res = await fetch(`${ctx.base}/admin`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('x-robots-tag'), /noindex/);
});

test('data endpoints require a login cookie', async () => {
  for (const [m, p] of [['GET', '/api/admin/session'], ['GET', '/api/admin/messages'], ['GET', '/api/admin/export.csv'],
    ['PATCH', `/api/admin/messages/${ID}`], ['DELETE', `/api/admin/messages/${ID}`]]) {
    const res = await call(m, p, { headers: H });
    assert.equal(res.status, 401, `${m} ${p}`);
  }
});

test('login: wrong password 401, bad input 400, non-admin 403', async () => {
  assert.equal((await call('POST', '/api/admin/login', { headers: H, body: { email: 'admin@example.com', password: 'nope' } })).status, 401);
  assert.equal((await call('POST', '/api/admin/login', { headers: H, body: { email: 'bad', password: '' } })).status, 400);
  const res = await call('POST', '/api/admin/login', { headers: H, body: { email: 'user@example.com', password: 'secret' } });
  assert.equal(res.status, 403);
  assert.equal(res.headers.get('set-cookie'), null, 'no cookie for non-admin');
});

test('login: admin gets an HttpOnly, SameSite=Strict cookie and no token in the body', async () => {
  const res = await call('POST', '/api/admin/login', { headers: H, body: { email: 'Admin@Example.com', password: 'secret' } });
  assert.equal(res.status, 200);
  const cookie = res.headers.get('set-cookie');
  assert.match(cookie, /^admin_token=tok-admin;/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.match(cookie, /Path=\/api\/admin/);
  const text = JSON.stringify(await res.json());
  assert.ok(!text.includes('tok-admin'));
});

test('a signed-in non-admin token is rejected', async () => {
  const res = await call('GET', '/api/admin/messages', { headers: { ...H, Cookie: 'admin_token=tok-user' } });
  assert.equal(res.status, 401);
});

test('list: folder filter, counts, paging; search text is sanitised', async () => {
  log.length = 0;
  const res = await call('GET', '/api/admin/messages?folder=unread&q=ab,c)d&page=2', { headers: authed() });
  const data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.messages.length, 2);
  assert.equal(data.page, 2);
  assert.equal(data.folder, 'unread');
  assert.equal(data.counts.all, 4); // inbox (2) + archived (2) from the fake head counts
  assert.ok(log.some((e) => e[0] === 'eq' && e[1] === 'status' && e[2] === 'inbox'), 'inbox only');
  assert.ok(log.some((e) => e[0] === 'eq' && e[1] === 'is_read' && e[2] === false), 'unread filter applied');
  assert.ok(log.some((e) => e[0] === 'range' && e[1] === 20 && e[2] === 39), 'page 2 range');
  assert.equal(log.find((e) => e[0] === 'or')[1], 'subject.ilike.%abcd%,email.ilike.%abcd%,message.ilike.%abcd%');
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('list: unknown folder falls back to "all" (inbox + archived)', async () => {
  log.length = 0;
  const res = await call('GET', '/api/admin/messages?folder=%27%3Bdrop', { headers: authed() });
  assert.equal((await res.json()).folder, 'all');
  assert.ok(log.some((e) => e[0] === 'in' && e[1] === 'status' && e[2].join() === 'inbox,archived'));
});

test('stats: counts, recent, series and totals', async () => {
  const res = await call('GET', '/api/admin/stats', { headers: authed() });
  const data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.counts.trash, 2);
  assert.ok(Array.isArray(data.recent) && Array.isArray(data.series));
  assert.equal(data.totals.subscribers, 2);
});

test('patch: validates id and body, then updates only known fields', async () => {
  assert.equal((await call('PATCH', '/api/admin/messages/not-a-uuid', { headers: authed(), body: { is_read: true } })).status, 400);
  assert.equal((await call('PATCH', `/api/admin/messages/${ID}`, { headers: authed(), body: { is_read: 'yes' } })).status, 400);
  assert.equal((await call('PATCH', `/api/admin/messages/${ID}`, { headers: authed(), body: { status: 'deleted' } })).status, 400);
  log.length = 0;
  const res = await call('PATCH', `/api/admin/messages/${ID}`, { headers: authed(), body: { is_starred: true, admin_note: ' call him ', evil: 1 } });
  assert.equal(res.status, 200);
  assert.deepEqual(log.find((e) => e[0] === 'update')[1], { is_starred: true, admin_note: 'call him' });
});

test('bulk: trash sets status and timestamp; validation; delete only hits the trash', async () => {
  log.length = 0;
  let res = await call('POST', '/api/admin/messages/bulk', { headers: authed(), body: { ids: [ID, ID2], action: 'trash' } });
  assert.equal(res.status, 200);
  const patch = log.find((e) => e[0] === 'update')[1];
  assert.equal(patch.status, 'trash');
  assert.ok(patch.trashed_at);

  log.length = 0;
  await call('POST', '/api/admin/messages/bulk', { headers: authed(), body: { ids: [ID], action: 'delete' } });
  assert.ok(log.some((e) => e[0] === 'delete'));
  assert.ok(log.some((e) => e[0] === 'eq' && e[1] === 'status' && e[2] === 'trash'));

  for (const body of [{ ids: [ID], action: 'rm -rf' }, { ids: [], action: 'read' }, { ids: ['x'], action: 'read' }, { ids: Array(101).fill(ID), action: 'read' }]) {
    assert.equal((await call('POST', '/api/admin/messages/bulk', { headers: authed(), body })).status, 400);
  }
});

test('delete: only from the trash; bad ids rejected', async () => {
  assert.equal((await call('DELETE', '/api/admin/messages/1;drop', { headers: authed() })).status, 400);
  log.length = 0;
  assert.equal((await call('DELETE', `/api/admin/messages/${ID}`, { headers: authed() })).status, 200);
  assert.ok(log.some((e) => e[0] === 'eq' && e[1] === 'status' && e[2] === 'trash'));
});

test('empty trash', async () => {
  const res = await call('POST', '/api/admin/messages/empty-trash', { headers: authed(), body: {} });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).deleted, 1);
});

test('projects: create validates and rejects javascript: links', async () => {
  assert.equal((await call('POST', '/api/admin/projects', { headers: authed(), body: {} })).status, 400);
  const bad = await call('POST', '/api/admin/projects', { headers: authed(), body: { name: 'X app', live_url: 'javascript:alert(1)' } });
  assert.equal(bad.status, 400);
  assert.ok((await bad.json()).errors.live_url);
  log.length = 0;
  const ok = await call('POST', '/api/admin/projects', { headers: authed(), body: { name: 'New App', tags: 'a, b', status: 'live', live_url: 'https://x.dev' } });
  assert.equal(ok.status, 200);
  const inserted = log.find((e) => e[0] === 'insert')[1];
  assert.deepEqual(inserted.tags, ['a', 'b']);
  assert.equal(typeof inserted.sort_order, 'number');
});

test('projects: patch touches updated_at, reorder numbers by 10', async () => {
  log.length = 0;
  assert.equal((await call('PATCH', `/api/admin/projects/${ID}`, { headers: authed(), body: { visible: false } })).status, 200);
  const upd = log.find((e) => e[0] === 'update')[1];
  assert.equal(upd.visible, false);
  assert.ok(upd.updated_at);

  log.length = 0;
  assert.equal((await call('POST', '/api/admin/projects/reorder', { headers: authed(), body: { ids: [ID, ID2] } })).status, 200);
  assert.deepEqual(log.filter((e) => e[0] === 'update').map((e) => e[1].sort_order), [10, 20]);
  assert.equal((await call('POST', '/api/admin/projects/reorder', { headers: authed(), body: { ids: ['bad'] } })).status, 400);
});

test('skills: category and icon are validated', async () => {
  assert.equal((await call('POST', '/api/admin/skills', { headers: authed(), body: { name: 'Go', category: 'nope' } })).status, 400);
  assert.equal((await call('POST', '/api/admin/skills', { headers: authed(), body: { name: 'Go', category: 'ai', icon: '../x.svg' } })).status, 400);
  assert.equal((await call('POST', '/api/admin/skills', { headers: authed(), body: { name: 'Go', category: 'backend', icon: 'go/go-original.svg' } })).status, 200);
});

test('newsletter: list, search, export and delete need admin', async () => {
  assert.equal((await call('GET', '/api/admin/newsletter', { headers: H })).status, 401);
  log.length = 0;
  assert.equal((await call('GET', '/api/admin/newsletter?q=a@b', { headers: authed() })).status, 200);
  assert.ok(log.some((e) => e[0] === 'ilike' && e[1] === 'email'));
  const csv = await call('GET', '/api/admin/newsletter/export.csv', { headers: authed() });
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  assert.equal((await call('DELETE', `/api/admin/newsletter/${ID}`, { headers: authed() })).status, 200);
});

test('password: needs the current password and a 10+ character new one', async () => {
  assert.equal((await call('POST', '/api/admin/password', { headers: authed(), body: { current: 'WRONG', next: 'a-new-strong-pass' } })).status, 400);
  assert.equal((await call('POST', '/api/admin/password', { headers: authed(), body: { current: 'secret', next: 'short' } })).status, 400);
  const res = await call('POST', '/api/admin/password', { headers: authed(), body: { current: 'secret', next: 'a-new-strong-pass' } });
  assert.equal(res.status, 200);
  assert.equal(changedPassword, 'a-new-strong-pass');
  assert.match(res.headers.get('set-cookie'), /admin_token=/);
});

test('login activity and session email', async () => {
  assert.equal((await call('GET', '/api/admin/logins', { headers: authed() })).status, 200);
  assert.equal((await (await call('GET', '/api/admin/session', { headers: authed() })).json()).email, 'admin@example.com');
});

test('public: /api/projects and /api/skills only ask for visible rows', async () => {
  const supabase = { from: (t) => makeBuilder(t, () => ({ data: [{ name: 'P', sort_order: 10 }], error: null })) };
  const app = createApp({ supabase, admin: null });
  const s = await new Promise((r) => { const x = app.listen(0, () => r(x)); });
  try {
    log.length = 0;
    const res = await fetch(`http://127.0.0.1:${s.address().port}/api/projects`);
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.items.length, 1);
    assert.match(res.headers.get('cache-control'), /public/);
    assert.ok(log.some((e) => e[0] === 'eq' && e[1] === 'visible' && e[2] === true));
    assert.equal((await fetch(`http://127.0.0.1:${s.address().port}/api/skills`)).status, 200);
  } finally { s.close(); }
});

test('CORS: dev mode allows localhost on any port; otherwise only listed origins', async () => {
  const dev = createApp({ supabase: null, admin: null, allowLocalDevOrigins: true });
  const prod = createApp({ supabase: null, admin: null, allowedOrigins: ['https://mysite.com'] });
  const [a, b] = await Promise.all([dev, prod].map((app) => new Promise((r) => { const x = app.listen(0, () => r(x)); })));
  try {
    const pre = await fetch(`http://127.0.0.1:${a.address().port}/api/contact`, {
      method: 'OPTIONS', headers: { Origin: 'http://127.0.0.1:5502', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' }
    });
    assert.equal(pre.headers.get('access-control-allow-origin'), 'http://127.0.0.1:5502');
    const bad = await fetch(`http://127.0.0.1:${b.address().port}/api/projects`, { headers: { Origin: 'http://localhost:5502' } });
    assert.equal(bad.headers.get('access-control-allow-origin'), null);
    const good = await fetch(`http://127.0.0.1:${b.address().port}/api/projects`, { headers: { Origin: 'https://mysite.com' } });
    assert.equal(good.headers.get('access-control-allow-origin'), 'https://mysite.com');
  } finally { a.close(); b.close(); }
});

test('state-changing requests without the custom header are blocked (CSRF)', async () => {
  const h = { 'Content-Type': 'application/json', Cookie: 'admin_token=tok-admin' };
  assert.equal((await call('DELETE', `/api/admin/messages/${ID}`, { headers: h })).status, 403);
  assert.equal((await call('PATCH', `/api/admin/messages/${ID}`, { headers: h, body: { is_read: true } })).status, 403);
  assert.equal((await call('POST', '/api/admin/logout', { headers: { Cookie: 'admin_token=tok-admin' } })).status, 403);
});

test('CSV export neutralises formulas', async () => {
  const res = await call('GET', '/api/admin/export.csv', { headers: authed() });
  const text = await res.text();
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/csv/);
  assert.ok(text.includes(`"'=HYPERLINK(""evil"")"`));
  assert.ok(!text.includes(',"=HYPERLINK'));
});

test('logout clears the cookie', async () => {
  const res = await call('POST', '/api/admin/logout', { headers: authed() });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('set-cookie'), /Max-Age=0/);
});

test('login is rate limited', async () => {
  const app = createApp({ supabase: null, admin: adapter, adminLoginLimit: 2 });
  const s = await new Promise((r) => { const x = app.listen(0, () => r(x)); });
  const base = `http://127.0.0.1:${s.address().port}`;
  const codes = [];
  for (let i = 0; i < 4; i++) {
    codes.push((await fetch(`${base}/api/admin/login`, { method: 'POST', headers: H, body: JSON.stringify({ email: 'admin@example.com', password: 'bad' }) })).status);
  }
  assert.deepEqual(codes, [401, 401, 429, 429]);
  s.close();
});

test('admin is unavailable (503) when Supabase is not configured', async () => {
  const app = createApp({ supabase: null, admin: null });
  const s = await new Promise((r) => { const x = app.listen(0, () => r(x)); });
  const res = await fetch(`http://127.0.0.1:${s.address().port}/api/admin/login`, { method: 'POST', headers: H, body: JSON.stringify({ email: 'a@b.com', password: 'x' }) });
  assert.equal(res.status, 503);
  s.close();
});
