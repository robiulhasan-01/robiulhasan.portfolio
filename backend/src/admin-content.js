import { UUID_RE, validateProject, validateSkill } from './validate.js';

const PROJECT_FIELDS = 'id,sort_order,name,category,description,status,tags,repo_url,live_url,visible,updated_at';
const SKILL_FIELDS = 'id,sort_order,category,name,icon,invert,visible';
const CHECK_VIOLATION = '23514';

/**
 * Projects and skills CRUD for the admin. Every query runs with the signed-in
 * admin's token, so RLS (public.is_admin()) is the real gatekeeper.
 */
export function mountContentRoutes(router, requireAdmin) {
  crud({ router, requireAdmin, path: 'projects', table: 'projects', fields: PROJECT_FIELDS, validate: validateProject, touch: true });
  crud({ router, requireAdmin, path: 'skills', table: 'skills', fields: SKILL_FIELDS, validate: validateSkill, scope: 'category' });
}

function fail(res, status, error, extra = {}) {
  return res.status(status).json({ ok: false, error, ...extra });
}

function crud({ router, requireAdmin, path, table, fields, validate, touch = false, scope = null }) {
  const label = path === 'projects' ? 'project' : 'skill';

  router.get(`/${path}`, requireAdmin, async (req, res) => {
    try {
      let q = req.sb.from(table).select(fields);
      if (scope) q = q.order(scope, { ascending: true });
      const { data, error } = await q
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true });
      if (error) return fail(res, 502, `Could not load ${path}.`);
      return res.json({ ok: true, items: data || [] });
    } catch {
      return fail(res, 502, `Could not load ${path}.`);
    }
  });

  router.post(`/${path}`, requireAdmin, async (req, res) => {
    const parsed = validate(req.body);
    if (!parsed.ok) return res.status(400).json({ ok: false, errors: parsed.errors });
    const values = { ...parsed.values };

    try {
      // Put new items at the end unless an explicit order was given.
      if (values.sort_order === undefined) {
        let q = req.sb.from(table).select('sort_order');
        if (scope) q = q.eq(scope, values[scope]);
        const { data } = await q.order('sort_order', { ascending: false }).limit(1);
        values.sort_order = ((data && data[0] && data[0].sort_order) || 0) + 10;
      }
      const { data, error } = await req.sb.from(table).insert(values).select(fields);
      if (error) {
        if (error.code === CHECK_VIOLATION) return fail(res, 400, 'One of the values is not allowed.');
        console.error(`[admin] create ${label} failed`, { code: error.code });
        return fail(res, 502, `Could not create the ${label}.`);
      }
      return res.json({ ok: true, item: data && data[0] });
    } catch {
      return fail(res, 502, `Could not create the ${label}.`);
    }
  });

  // Registered before /:id routes; ids arrive already in the wanted order.
  router.post(`/${path}/reorder`, requireAdmin, async (req, res) => {
    const ids = req.body && req.body.ids;
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 200 || !ids.every((i) => typeof i === 'string' && UUID_RE.test(i))) {
      return fail(res, 400, 'Invalid list.');
    }
    try {
      const results = await Promise.all(
        ids.map((id, i) => req.sb.from(table).update({ sort_order: (i + 1) * 10 }).eq('id', id).select('id'))
      );
      if (results.some((r) => r.error)) return fail(res, 502, 'Could not save the new order.');
      return res.json({ ok: true });
    } catch {
      return fail(res, 502, 'Could not save the new order.');
    }
  });

  router.patch(`/${path}/:id`, requireAdmin, async (req, res) => {
    if (!UUID_RE.test(req.params.id)) return fail(res, 400, 'Invalid id.');
    const parsed = validate(req.body, { partial: true });
    if (!parsed.ok) return res.status(400).json({ ok: false, errors: parsed.errors });
    const values = touch ? { ...parsed.values, updated_at: new Date().toISOString() } : parsed.values;

    try {
      const { data, error } = await req.sb.from(table).update(values).eq('id', req.params.id).select(fields);
      if (error) {
        if (error.code === CHECK_VIOLATION) return fail(res, 400, 'One of the values is not allowed.');
        return fail(res, 502, `Could not update the ${label}.`);
      }
      if (!data || data.length === 0) return fail(res, 404, `${label[0].toUpperCase()}${label.slice(1)} not found.`);
      return res.json({ ok: true, item: data[0] });
    } catch {
      return fail(res, 502, `Could not update the ${label}.`);
    }
  });

  router.delete(`/${path}/:id`, requireAdmin, async (req, res) => {
    if (!UUID_RE.test(req.params.id)) return fail(res, 400, 'Invalid id.');
    try {
      const { data, error } = await req.sb.from(table).delete().eq('id', req.params.id).select('id');
      if (error) return fail(res, 502, `Could not delete the ${label}.`);
      if (!data || data.length === 0) return fail(res, 404, `${label[0].toUpperCase()}${label.slice(1)} not found.`);
      return res.json({ ok: true });
    } catch {
      return fail(res, 502, `Could not delete the ${label}.`);
    }
  });
}
