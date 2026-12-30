import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { validateEmail, validateContact } from '../src/validate.js';
import { loadConfig } from '../src/config.js';

// A fake Supabase client: records inserts, can simulate errors.
function fakeSupabase(result = { error: null }) {
  const calls = [];
  return {
    calls,
    from(table) {
      return {
        insert: async (row) => {
          calls.push({ table, row });
          return result;
        }
      };
    }
  };
}

async function start(app) {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

const post = (base, body, raw = false) =>
  fetch(`${base}/api/newsletter/subscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: raw ? body : JSON.stringify(body)
  });

// ---------- validateEmail ----------
test('validateEmail normalises and accepts good emails', () => {
  assert.deepEqual(validateEmail('  Rayhan@Example.COM '), { ok: true, email: 'rayhan@example.com' });
});

test('validateEmail rejects bad input', () => {
  for (const v of ['', 'nope', 'a@b', 'a b@c.com', 'x@y.c', 123, null, undefined, {}, ['a@b.com'], 'a@b.com\n.evil']) {
    assert.equal(validateEmail(v).ok, false, `should reject ${JSON.stringify(v)}`);
  }
  assert.equal(validateEmail(`${'a'.repeat(65)}@example.com`).ok, false);
  assert.equal(validateEmail(`a@${'b'.repeat(250)}.com`).ok, false);
});

// ---------- loadConfig ----------
test('loadConfig reports missing variable names, not values', () => {
  const c = loadConfig({ SUPABASE_URL: 'https://x.supabase.co' });
  assert.equal(c.supabaseConfigured, false);
  assert.deepEqual(c.problems, ['SUPABASE_PUBLISHABLE_KEY is missing']);
});

test('loadConfig rejects non-https URLs and accepts a full config', () => {
  assert.equal(loadConfig({ SUPABASE_URL: 'http://evil.example', SUPABASE_PUBLISHABLE_KEY: 'k' }).supabaseConfigured, false);
  const ok = loadConfig({ SUPABASE_URL: 'https://x.supabase.co/', SUPABASE_PUBLISHABLE_KEY: 'k' });
  assert.equal(ok.supabaseConfigured, true);
  assert.equal(ok.supabaseUrl, 'https://x.supabase.co');
});

// ---------- API ----------
let ctx;
let sb;

before(async () => {
  sb = fakeSupabase();
  ctx = await start(createApp({ supabase: sb, rateLimitMax: 1000 }));
});
after(() => ctx.server.close());

test('GET /api/health works and leaks nothing', async () => {
  const res = await fetch(`${ctx.base}/api/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, supabaseConfigured: true });
});

test('valid signup inserts a normalised email', async () => {
  sb.calls.length = 0;
  const res = await post(ctx.base, { email: ' Test@Example.com ' });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
  assert.deepEqual(sb.calls, [{ table: 'newsletter_subscribers', row: { email: 'test@example.com' } }]);
});

test('invalid email returns 400 and does not touch the database', async () => {
  sb.calls.length = 0;
  const res = await post(ctx.base, { email: 'not-an-email' });
  assert.equal(res.status, 400);
  assert.equal(sb.calls.length, 0);
});

test('honeypot is silently accepted and never inserted', async () => {
  sb.calls.length = 0;
  const res = await post(ctx.base, { email: 'bot@example.com', _gotcha: 'i am a bot' });
  assert.equal(res.status, 200);
  assert.equal(sb.calls.length, 0);
});

test('malformed JSON returns 400', async () => {
  const res = await post(ctx.base, '{not json', true);
  assert.equal(res.status, 400);
});

test('oversized body is rejected', async () => {
  const res = await post(ctx.base, { email: 'a@b.com', pad: 'x'.repeat(5000) });
  assert.equal(res.status, 400);
});

test('duplicate email (23505) looks like success', async () => {
  const dup = await start(createApp({ supabase: fakeSupabase({ error: { code: '23505' } }) }));
  const res = await post(dup.base, { email: 'dup@example.com' });
  assert.equal(res.status, 200);
  dup.server.close();
});

test('database error returns generic 502 with no internals', async () => {
  const bad = await start(
    createApp({ supabase: fakeSupabase({ error: { code: 'XX000', message: 'SECRET INTERNAL DETAIL' } }) })
  );
  const res = await post(bad.base, { email: 'ok@example.com' });
  const text = await res.text();
  assert.equal(res.status, 502);
  assert.ok(!text.includes('SECRET INTERNAL DETAIL'));
  bad.server.close();
});

test('returns 503 when Supabase is not configured', async () => {
  const none = await start(createApp({ supabase: null }));
  const res = await post(none.base, { email: 'ok@example.com' });
  assert.equal(res.status, 503);
  const health = await (await fetch(`${none.base}/api/health`)).json();
  assert.equal(health.supabaseConfigured, false);
  none.server.close();
});

test('rate limit blocks repeated signups', async () => {
  const limited = await start(createApp({ supabase: fakeSupabase(), rateLimitMax: 2 }));
  const codes = [];
  for (let i = 0; i < 4; i++) codes.push((await post(limited.base, { email: `u${i}@example.com` })).status);
  assert.deepEqual(codes, [200, 200, 429, 429]);
  limited.server.close();
});

test('site is served, but backend/.env and source are not', async () => {
  assert.equal((await fetch(`${ctx.base}/`)).status, 200);
  for (const p of ['/backend/.env', '/.env', '/backend/src/app.js', '/css/../backend/.env']) {
    const res = await fetch(`${ctx.base}${p}`);
    assert.notEqual(res.status, 200, `${p} must not be served`);
  }
});

test('security headers are present and x-powered-by is hidden', async () => {
  const res = await fetch(`${ctx.base}/`);
  assert.ok(res.headers.get('content-security-policy'));
  assert.equal(res.headers.get('x-powered-by'), null);
});

// ---------- Contact form ----------
const goodContact = { email: ' Hi@Example.com ', subject: '  Hello   there ', message: 'I would like to work with you.' };

test('validateContact normalises good input', () => {
  const r = validateContact(goodContact);
  assert.equal(r.ok, true);
  assert.deepEqual(r.values, { email: 'hi@example.com', subject: 'Hello there', message: 'I would like to work with you.' });
});

test('validateContact reports each bad field', () => {
  const r = validateContact({ email: 'x', subject: 'a', message: 'short' });
  assert.equal(r.ok, false);
  assert.deepEqual(Object.keys(r.errors).sort(), ['email', 'message', 'subject']);
  assert.equal(validateContact({ ...goodContact, subject: 5 }).ok, false);
  assert.equal(validateContact({ ...goodContact, message: 'x'.repeat(2001) }).ok, false);
  assert.equal(validateContact(null).ok, false);
});

test('contact message is inserted into contact_messages', async () => {
  const s = fakeSupabase();
  const c = await start(createApp({ supabase: s }));
  const res = await fetch(`${c.base}/api/contact`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(goodContact)
  });
  assert.equal(res.status, 200);
  assert.deepEqual(s.calls, [{ table: 'contact_messages', row: { email: 'hi@example.com', subject: 'Hello there', message: 'I would like to work with you.' } }]);
  c.server.close();
});

test('contact: invalid input returns 400 with field errors, no insert', async () => {
  const s = fakeSupabase();
  const c = await start(createApp({ supabase: s }));
  const res = await fetch(`${c.base}/api/contact`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'bad', subject: '', message: '' })
  });
  const data = await res.json();
  assert.equal(res.status, 400);
  assert.ok(data.errors.email && data.errors.subject && data.errors.message);
  assert.equal(s.calls.length, 0);
  c.server.close();
});

test('contact: honeypot, 503, 502 without leaks, oversize, rate limit', async () => {
  const send = (base, body) => fetch(`${base}/api/contact`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });

  const s = fakeSupabase();
  let c = await start(createApp({ supabase: s }));
  assert.equal((await send(c.base, { ...goodContact, _gotcha: 'x' })).status, 200);
  assert.equal(s.calls.length, 0);
  assert.equal((await send(c.base, { ...goodContact, pad: 'x'.repeat(20000) })).status, 400);
  c.server.close();

  c = await start(createApp({ supabase: null }));
  assert.equal((await send(c.base, goodContact)).status, 503);
  c.server.close();

  c = await start(createApp({ supabase: fakeSupabase({ error: { code: 'XX', message: 'LEAKY DETAIL' } }) }));
  const r = await send(c.base, goodContact);
  assert.equal(r.status, 502);
  assert.ok(!(await r.text()).includes('LEAKY DETAIL'));
  c.server.close();

  c = await start(createApp({ supabase: fakeSupabase(), contactRateLimitMax: 2 }));
  const codes = [];
  for (let i = 0; i < 4; i++) codes.push((await send(c.base, goodContact)).status);
  assert.deepEqual(codes, [200, 200, 429, 429]);
  c.server.close();
});
