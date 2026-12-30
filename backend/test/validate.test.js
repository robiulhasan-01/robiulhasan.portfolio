import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bulkPatch, validateMessagePatch, parseUrl, parseTags,
  validateProject, validateSkill, validatePassword, UUID_RE
} from '../src/validate.js';

const NOW = new Date('2026-11-29T10:00:00Z');

test('bulkPatch maps actions and rejects unknown ones', () => {
  assert.deepEqual(bulkPatch('read'), { is_read: true });
  assert.deepEqual(bulkPatch('unstar'), { is_starred: false });
  assert.deepEqual(bulkPatch('archive'), { status: 'archived', trashed_at: null });
  assert.deepEqual(bulkPatch('trash', NOW), { status: 'trash', trashed_at: '2026-11-29T10:00:00.000Z' });
  assert.deepEqual(bulkPatch('restore'), { status: 'inbox', trashed_at: null });
  assert.equal(bulkPatch('drop table'), null);
  assert.equal(bulkPatch('delete'), null); // permanent delete is handled separately
});

test('validateMessagePatch accepts known fields only', () => {
  assert.deepEqual(validateMessagePatch({ is_read: true, evil: 1 }).values, { is_read: true });
  assert.equal(validateMessagePatch({ is_read: 'yes' }).ok, false);
  assert.equal(validateMessagePatch({}).ok, false);
  assert.equal(validateMessagePatch({ status: 'deleted' }).ok, false);
  const t = validateMessagePatch({ status: 'trash' }, NOW);
  assert.equal(t.values.trashed_at, '2026-11-29T10:00:00.000Z');
  assert.equal(validateMessagePatch({ status: 'inbox' }, NOW).values.trashed_at, null);
});

test('validateMessagePatch cleans and limits the note', () => {
  assert.equal(validateMessagePatch({ admin_note: '  hello\r\nworld\u0000 ' }).values.admin_note, 'hello\nworld');
  assert.equal(validateMessagePatch({ admin_note: '   ' }).values.admin_note, null);
  assert.equal(validateMessagePatch({ admin_note: null }).values.admin_note, null);
  assert.equal(validateMessagePatch({ admin_note: 'x'.repeat(2001) }).ok, false);
  assert.equal(validateMessagePatch({ admin_note: 5 }).ok, false);
});

test('parseUrl allows only http(s)', () => {
  assert.deepEqual(parseUrl('https://example.com/a'), { ok: true, value: 'https://example.com/a' });
  assert.deepEqual(parseUrl('  '), { ok: true, value: null });
  assert.deepEqual(parseUrl(null), { ok: true, value: null });
  assert.equal(parseUrl('javascript:alert(1)').ok, false);
  assert.equal(parseUrl('data:text/html,hi').ok, false);
  assert.equal(parseUrl('example.com').ok, false);
  assert.equal(parseUrl('https://a.com/\u0001').ok, false);
  assert.equal(parseUrl('https://a.com/' + 'x'.repeat(300)).ok, false);
  // regression: a rejected value must not poison the next call
  assert.equal(parseUrl('https://a.com').ok, true);
});

test('parseTags trims, de-duplicates and limits', () => {
  assert.deepEqual(parseTags('React, Node.js ,react,, ').value, ['React', 'Node.js']);
  assert.deepEqual(parseTags(['A', ' B ']).value, ['A', 'B']);
  assert.equal(parseTags(Array.from({ length: 13 }, (_, i) => 't' + i)).ok, false);
  assert.equal(parseTags(['x'.repeat(31)]).ok, false);
  assert.equal(parseTags([1]).ok, false);
  assert.equal(parseTags(5).ok, false);
});

test('validateProject: create requires a name, patch does not', () => {
  assert.equal(validateProject({}).ok, false);
  assert.equal(validateProject({ name: 'A' }).ok, false);
  const ok = validateProject({
    name: '  My   App ', status: 'live', tags: 'a,b', live_url: 'https://x.dev', repo_url: '', visible: false, sort_order: '30'
  });
  assert.deepEqual(ok.values, {
    name: 'My App', status: 'live', tags: ['a', 'b'], live_url: 'https://x.dev', repo_url: null, visible: false, sort_order: 30
  });
  assert.deepEqual(validateProject({ visible: false }, { partial: true }).values, { visible: false });
  assert.equal(validateProject({ status: 'done' }, { partial: true }).ok, false);
  assert.equal(validateProject({ live_url: 'javascript:1' }, { partial: true }).ok, false);
  assert.equal(validateProject({ description: 'x'.repeat(401) }, { partial: true }).ok, false);
  assert.equal(validateProject({ sort_order: 1.5 }, { partial: true }).ok, false);
  assert.equal(validateProject({}, { partial: true }).ok, false);
});

test('validateSkill: category and icon rules', () => {
  assert.equal(validateSkill({ name: 'Go' }).ok, false);
  assert.equal(validateSkill({ name: 'Go', category: 'hacking' }).ok, false);
  const ok = validateSkill({ name: 'React.js', category: 'frontend', icon: 'react/react-original.svg', invert: false });
  assert.equal(ok.ok, true);
  assert.equal(validateSkill({ name: 'AI', category: 'ai', icon: 'sprite:i-spark' }).ok, true);
  assert.equal(validateSkill({ name: 'X', category: 'ai', icon: '' }).values.icon, null);
  for (const bad of ['../x.svg', 'a/../b.svg', 'https://evil.com/x.svg', 'react.svg', 'a/b.png', '<img>']) {
    assert.equal(validateSkill({ name: 'X', category: 'ai', icon: bad }).ok, false, bad);
  }
});

test('validatePassword rules', () => {
  assert.equal(validatePassword('short', 'old').ok, false);
  assert.equal(validatePassword('x'.repeat(73), 'old').ok, false);
  assert.equal(validatePassword('samepassword1', 'samepassword1').ok, false);
  assert.equal(validatePassword(undefined, 'old').ok, false);
  assert.equal(validatePassword('a-long-new-pass', 'old').ok, true);
});

test('UUID_RE', () => {
  assert.ok(UUID_RE.test('3f2b8c1e-5d4a-4b7e-9a10-1c2d3e4f5a6b'));
  assert.ok(!UUID_RE.test('1; drop table'));
});
