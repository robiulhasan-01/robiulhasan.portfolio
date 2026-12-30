const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export const INVALID_EMAIL_MESSAGE = 'Please enter a valid email address.';

/** Validates and normalises an email. Never trusts the input type. */
export function validateEmail(value) {
  if (typeof value !== 'string') return { ok: false, error: INVALID_EMAIL_MESSAGE };

  const email = value.trim().toLowerCase();
  const [local = ''] = email.split('@');

  if (
    email.length < 5 ||
    email.length > 254 ||
    local.length > 64 ||
    CONTROL_CHARS.test(email) ||
    !EMAIL_RE.test(email)
  ) {
    return { ok: false, error: INVALID_EMAIL_MESSAGE };
  }
  return { ok: true, email };
}

const SUBJECT_MIN = 3, SUBJECT_MAX = 120, MESSAGE_MIN = 10, MESSAGE_MAX = 2000;
// eslint-disable-next-line no-control-regex
const SUBJECT_BAD = /[\u0000-\u001f\u007f]/;
// eslint-disable-next-line no-control-regex
const MESSAGE_BAD = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g; // keeps \n and \t

/** Validates the contact form. Returns { ok, values } or { ok:false, errors:{field:msg} }. */
export function validateContact(body) {
  const b = body && typeof body === 'object' ? body : {};
  const errors = {};

  const e = validateEmail(b.email);
  if (!e.ok) errors.email = e.error;

  const subject = typeof b.subject === 'string' ? b.subject.trim().replace(/\s+/g, ' ') : '';
  if (subject.length < SUBJECT_MIN || subject.length > SUBJECT_MAX || SUBJECT_BAD.test(subject)) {
    errors.subject = `Subject must be ${SUBJECT_MIN}-${SUBJECT_MAX} characters.`;
  }

  const message =
    typeof b.message === 'string' ? b.message.replace(/\r\n?/g, '\n').replace(MESSAGE_BAD, '').trim() : '';
  if (message.length < MESSAGE_MIN || message.length > MESSAGE_MAX) {
    errors.message = `Message must be ${MESSAGE_MIN}-${MESSAGE_MAX} characters.`;
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, values: { email: e.email, subject, message } };
}

/* ======================================================================
   Admin panel validators (no dependencies, so they are easy to unit test)
   ====================================================================== */
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MESSAGE_STATUSES = ['inbox', 'archived', 'spam', 'trash'];
export const PROJECT_STATUSES = ['live', 'wip'];
export const SKILL_CATEGORIES = ['frontend', 'backend', 'database', 'tools', 'ai'];
export const BULK_ACTION_NAMES = [
  'read', 'unread', 'star', 'unstar', 'archive', 'inbox', 'restore', 'spam', 'trash', 'delete'
];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// eslint-disable-next-line no-control-regex
const CTRL_ALL = /[\u0000-\u001f\u007f]/g;
// eslint-disable-next-line no-control-regex
const CTRL_TEST = /[\u0000-\u001f\u007f]/; // non-global: safe to use with .test()
// eslint-disable-next-line no-control-regex
const CTRL_KEEP_NL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

/** Single-line text: control characters become spaces, whitespace is collapsed. */
const oneLine = (s) => s.replace(CTRL_ALL, ' ').replace(/\s+/g, ' ').trim();

/** Patch applied to a message for a bulk/one-off action. Returns null for unknown actions. */
export function bulkPatch(action, now = new Date()) {
  switch (action) {
    case 'read': return { is_read: true };
    case 'unread': return { is_read: false };
    case 'star': return { is_starred: true };
    case 'unstar': return { is_starred: false };
    case 'archive': return { status: 'archived', trashed_at: null };
    case 'inbox':
    case 'restore': return { status: 'inbox', trashed_at: null };
    case 'spam': return { status: 'spam', trashed_at: null };
    case 'trash': return { status: 'trash', trashed_at: now.toISOString() };
    default: return null;
  }
}

/** Validates PATCH /messages/:id. Only known fields are ever passed on. */
export function validateMessagePatch(body, now = new Date()) {
  const b = isObj(body) ? body : {};
  const values = {};
  const errors = {};

  if (has(b, 'is_read')) {
    if (typeof b.is_read !== 'boolean') errors.is_read = 'is_read must be true or false.';
    else values.is_read = b.is_read;
  }
  if (has(b, 'is_starred')) {
    if (typeof b.is_starred !== 'boolean') errors.is_starred = 'is_starred must be true or false.';
    else values.is_starred = b.is_starred;
  }
  if (has(b, 'status')) {
    if (!MESSAGE_STATUSES.includes(b.status)) errors.status = 'Invalid status.';
    else {
      values.status = b.status;
      values.trashed_at = b.status === 'trash' ? now.toISOString() : null;
    }
  }
  if (has(b, 'admin_note')) {
    if (b.admin_note === null) values.admin_note = null;
    else if (typeof b.admin_note !== 'string') errors.admin_note = 'Note must be text.';
    else {
      const note = b.admin_note.replace(/\r\n?/g, '\n').replace(CTRL_KEEP_NL, '').trim();
      if (note.length > 2000) errors.admin_note = 'Note must be at most 2000 characters.';
      else values.admin_note = note || null;
    }
  }

  if (!Object.keys(values).length && !Object.keys(errors).length) errors.body = 'Nothing to update.';
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, values };
}

/** http(s) URLs only (blocks javascript:, data:, etc.). Empty -> null. */
export function parseUrl(value) {
  if (value === null || value === undefined) return { ok: true, value: null };
  if (typeof value !== 'string') return { ok: false };
  const s = value.trim();
  if (!s) return { ok: true, value: null };
  if (s.length > 300 || CTRL_TEST.test(s)) return { ok: false };
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false };
    return { ok: true, value: s };
  } catch {
    return { ok: false };
  }
}

/** Accepts an array or a comma-separated string. Max 12 tags of 1-30 chars. */
export function parseTags(value) {
  const raw = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : null;
  if (!raw) return { ok: false };
  const seen = new Set();
  const tags = [];
  for (const item of raw) {
    if (typeof item !== 'string') return { ok: false };
    const t = oneLine(item);
    if (!t) continue;
    if (t.length > 30) return { ok: false };
    const key = t.toLowerCase();
    if (!seen.has(key)) { seen.add(key); tags.push(t); }
  }
  if (tags.length > 12) return { ok: false };
  return { ok: true, value: tags };
}

function parseSort(value) {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isInteger(n) && n >= -100000 && n <= 100000 ? { ok: true, value: n } : { ok: false };
}

/** Validates a project. With { partial: true } only the fields present are checked (PATCH). */
export function validateProject(body, { partial = false } = {}) {
  const b = isObj(body) ? body : {};
  const values = {};
  const errors = {};

  if (has(b, 'name') || !partial) {
    const name = typeof b.name === 'string' ? oneLine(b.name) : '';
    if (name.length < 2 || name.length > 80) errors.name = 'Name must be 2-80 characters.';
    else values.name = name;
  }
  if (has(b, 'category')) {
    const c = b.category === null ? '' : typeof b.category === 'string' ? oneLine(b.category) : null;
    if (c === null || c.length > 60) errors.category = 'Category must be at most 60 characters.';
    else values.category = c;
  }
  if (has(b, 'description')) {
    const d = b.description === null ? '' : typeof b.description === 'string' ? oneLine(b.description) : null;
    if (d === null || d.length > 400) errors.description = 'Description must be at most 400 characters.';
    else values.description = d;
  }
  if (has(b, 'status')) {
    if (!PROJECT_STATUSES.includes(b.status)) errors.status = 'Status must be "live" or "wip".';
    else values.status = b.status;
  }
  if (has(b, 'tags')) {
    const t = parseTags(b.tags);
    if (!t.ok) errors.tags = 'Up to 12 tags, each at most 30 characters.';
    else values.tags = t.value;
  }
  for (const key of ['repo_url', 'live_url']) {
    if (has(b, key)) {
      const u = parseUrl(b[key]);
      if (!u.ok) errors[key] = 'Enter a valid http(s) link.';
      else values[key] = u.value;
    }
  }
  if (has(b, 'visible')) {
    if (typeof b.visible !== 'boolean') errors.visible = 'visible must be true or false.';
    else values.visible = b.visible;
  }
  if (has(b, 'sort_order')) {
    const s = parseSort(b.sort_order);
    if (!s.ok) errors.sort_order = 'Order must be a whole number.';
    else values.sort_order = s.value;
  }

  if (!Object.keys(values).length && !Object.keys(errors).length) errors.body = 'Nothing to update.';
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, values };
}

const ICON_RE = /^(sprite:i-[a-z]+|[a-z0-9._-]+\/[a-z0-9._-]+\.svg)$/;

/** Validates a skill. With { partial: true } only the fields present are checked (PATCH). */
export function validateSkill(body, { partial = false } = {}) {
  const b = isObj(body) ? body : {};
  const values = {};
  const errors = {};

  if (has(b, 'name') || !partial) {
    const name = typeof b.name === 'string' ? oneLine(b.name) : '';
    if (name.length < 1 || name.length > 40) errors.name = 'Name must be 1-40 characters.';
    else values.name = name;
  }
  if (has(b, 'category') || !partial) {
    if (!SKILL_CATEGORIES.includes(b.category)) errors.category = 'Choose a category.';
    else values.category = b.category;
  }
  if (has(b, 'icon')) {
    if (b.icon === null || (typeof b.icon === 'string' && b.icon.trim() === '')) values.icon = null;
    else if (typeof b.icon !== 'string' || !ICON_RE.test(b.icon.trim()) || b.icon.includes('..')) {
      errors.icon = 'Use a devicon path like react/react-original.svg (or sprite:i-spark).';
    } else values.icon = b.icon.trim();
  }
  if (has(b, 'invert')) {
    if (typeof b.invert !== 'boolean') errors.invert = 'invert must be true or false.';
    else values.invert = b.invert;
  }
  if (has(b, 'visible')) {
    if (typeof b.visible !== 'boolean') errors.visible = 'visible must be true or false.';
    else values.visible = b.visible;
  }
  if (has(b, 'sort_order')) {
    const s = parseSort(b.sort_order);
    if (!s.ok) errors.sort_order = 'Order must be a whole number.';
    else values.sort_order = s.value;
  }

  if (!Object.keys(values).length && !Object.keys(errors).length) errors.body = 'Nothing to update.';
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, values };
}

/** New admin password rules. */
export function validatePassword(next, current) {
  if (typeof next !== 'string') return { ok: false, error: 'Enter a new password.' };
  if (next.length < 10) return { ok: false, error: 'Use at least 10 characters.' };
  if (next.length > 72) return { ok: false, error: 'Use at most 72 characters.' };
  if (next === current) return { ok: false, error: 'The new password must be different from the current one.' };
  return { ok: true };
}
