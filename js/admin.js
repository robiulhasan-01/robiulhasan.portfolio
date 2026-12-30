/* ==========================================================
   admin.js — admin panel v2 (overview, messages, projects,
   skills, newsletter, security). No innerHTML: every value is
   inserted with textContent, so message content can never run as code.
   ========================================================== */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var SVGNS = 'http://www.w3.org/2000/svg';
  var API = '/api/admin';
  var content = $('content');
  var modal = $('modal');
  var renderId = 0; // bumped on every navigation so late responses never paint the wrong view

  /* ---------- tiny DOM helpers ---------- */
  function h(tag, props) {
    var el = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (k) {
        var v = props[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'value') el.value = v;
        else if (k === 'checked') el.checked = !!v;
        else if (k === 'dataset') Object.keys(v).forEach(function (d) { el.dataset[d] = v[d]; });
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : v);
      });
    }
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }
  function append(el, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { append(el, x); }); return; }
    el.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
  }
  function icon(name, cls) {
    var s = document.createElementNS(SVGNS, 'svg');
    s.setAttribute('class', 'i' + (cls ? ' ' + cls : ''));
    s.setAttribute('aria-hidden', 'true');
    var u = document.createElementNS(SVGNS, 'use');
    u.setAttribute('href', '#ic-' + name);
    s.appendChild(u);
    return s;
  }
  function iconBtn(name, label, onclick, cls, disabled) {
    return h('button', { type: 'button', class: 'icon-btn' + (cls ? ' ' + cls : ''), 'aria-label': label, title: label, onclick: onclick, disabled: disabled }, icon(name));
  }
  function btn(label, onclick, cls, iconName) {
    return h('button', { type: 'button', class: 'btn ' + (cls || ''), onclick: onclick }, iconName ? icon(iconName, 'i--sm') : null, label);
  }
  function pill(text, kind) { return h('span', { class: 'pill' + (kind ? ' pill--' + kind : ''), text: text }); }
  function empty(text) { return h('p', { class: 'empty', text: text }); }

  /* ---------- formatting ---------- */
  function fmtDate(iso) {
    var d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  }
  function shortDate(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    var now = new Date();
    if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    var opts = d.getFullYear() === now.getFullYear() ? { month: 'short', day: 'numeric' } : { year: '2-digit', month: 'short', day: 'numeric' };
    return d.toLocaleDateString(undefined, opts);
  }
  function snippet(t) { return String(t || '').replace(/\s+/g, ' ').slice(0, 120); }
  function ymd(d) { return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function parseUA(ua) {
    ua = String(ua || '');
    var b = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
    var o = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
    return o ? b + ' on ' + o : b;
  }

  /* ---------- notices ---------- */
  var noticeTimer;
  function notify(msg, type) {
    var el = $('notice');
    clearTimeout(noticeTimer);
    el.textContent = msg || '';
    el.className = 'notice' + (type ? ' is-' + type : '');
    if (msg) noticeTimer = setTimeout(function () { notify(''); }, type === 'error' ? 6000 : 2600);
  }

  /* ---------- API ---------- */
  function api(method, path, body) {
    var opts = { method: method, credentials: 'same-origin', headers: { Accept: 'application/json' } };
    if (method !== 'GET') opts.headers['X-Admin-Request'] = '1';
    if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    return fetch(path, opts).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { status: res.status, ok: res.ok && data.ok !== false, data: data || {} };
      });
    }).catch(function () {
      return { status: 0, ok: false, data: { error: 'Could not reach the server.' } };
    });
  }
  function call(method, path, body) {
    return api(method, path, body).then(function (r) {
      if (r.status === 401 && path.indexOf('/login') === -1 && path.indexOf('/session') === -1) sessionExpired();
      return r;
    });
  }

  /* ---------- modal ---------- */
  function openModal(title, body) {
    modal.replaceChildren(h('div', { class: 'modal__box' },
      h('div', { class: 'modal__head' }, h('h2', { id: 'modalTitle', text: title }), iconBtn('x', 'Close', closeModal)),
      body));
    if (!modal.open) modal.showModal();
  }
  function closeModal() { if (modal.open) modal.close(); }
  modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
  modal.addEventListener('close', function () { modal.replaceChildren(); });

  function confirmBox(title, text, okLabel, danger) {
    return new Promise(function (resolve) {
      var done = false;
      function finish(v) { if (done) return; done = true; resolve(v); closeModal(); }
      openModal(title, h('div', null,
        h('p', { class: 'muted', text: text }),
        h('div', { class: 'modal__foot' },
          btn('Cancel', function () { finish(false); }, 'btn--ghost'),
          btn(okLabel || 'Confirm', function () { finish(true); }, danger ? 'btn--solid-danger' : 'btn--primary'))));
      modal.addEventListener('close', function once() { modal.removeEventListener('close', once); finish(false); });
    });
  }

  /* ---------- forms ---------- */
  function fieldEl(label, control, key, hint) {
    var id = 'f-' + key;
    control.id = id;
    return h('div', { class: 'field', dataset: { key: key } },
      h('label', { for: id, text: label }), control,
      hint ? h('p', { class: 'field__hint', text: hint }) : null,
      h('p', { class: 'field__error' }));
  }
  function showErrors(root, errors) {
    Array.prototype.forEach.call(root.querySelectorAll('.field'), function (f) {
      f.classList.remove('is-invalid');
      f.querySelector('.field__error').textContent = '';
    });
    var shown = false;
    Object.keys(errors || {}).forEach(function (k) {
      var f = root.querySelector('.field[data-key="' + k + '"]');
      if (f) { f.classList.add('is-invalid'); f.querySelector('.field__error').textContent = errors[k]; shown = true; }
    });
    return shown;
  }

  /* ---------- auth / shell ---------- */
  var me = { email: '' };
  function showLogin(message) {
    $('appView').hidden = true;
    $('loginView').hidden = false;
    $('loginError').textContent = message || '';
    $('loginPassword').value = '';
    document.title = 'Admin | Robiul Hasan Rayhan';
    setTimeout(function () { $('loginEmail').focus(); }, 50);
  }
  function showApp(email) {
    me.email = email || me.email;
    $('loginView').hidden = true;
    $('appView').hidden = false;
    $('whoami').textContent = me.email;
    route();
  }
  function sessionExpired() {
    if ($('appView').hidden) return;
    closeModal();
    showLogin('Your session has expired. Please sign in again.');
  }

  $('pwToggle').addEventListener('click', function () {
    var input = $('loginPassword');
    var show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    this.textContent = show ? 'Hide' : 'Show';
    this.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  });
  $('loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var email = $('loginEmail').value.trim();
    var password = $('loginPassword').value;
    var btnEl = $('loginBtn');
    $('loginError').textContent = '';
    if (!email || !password) { $('loginError').textContent = 'Enter your email and password.'; return; }
    btnEl.disabled = true;
    btnEl.textContent = 'Signing in…';
    api('POST', API + '/login', { email: email, password: password }).then(function (r) {
      if (r.ok) { $('loginPassword').value = ''; showApp(r.data.email || email); }
      else $('loginError').textContent = r.data.error || 'Could not sign in.';
    }).then(function () { btnEl.disabled = false; btnEl.textContent = 'Sign in'; });
  });
  $('logoutBtn').addEventListener('click', function () {
    api('POST', API + '/logout').then(function () { M.items = []; M.sel = {}; M.active = null; showLogin(''); });
  });

  /* theme */
  function applyThemeUI() {
    var light = document.documentElement.getAttribute('data-theme') === 'light';
    $('themeIcon').setAttribute('href', light ? '#ic-moon' : '#ic-sun');
    $('themeLabel').textContent = light ? 'Dark theme' : 'Light theme';
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', light ? '#F3F6FB' : '#050B14');
  }
  $('themeBtn').addEventListener('click', function () {
    var next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('admin_theme', next); } catch (e) { /* ignore */ }
    applyThemeUI();
  });

  /* mobile sidebar */
  function openSidebar() { $('sidebar').classList.add('is-open'); $('scrim').hidden = false; }
  function closeSidebar() { $('sidebar').classList.remove('is-open'); $('scrim').hidden = true; }
  $('menuBtn').addEventListener('click', openSidebar);
  $('scrim').addEventListener('click', closeSidebar);

  /* ---------- router ---------- */
  var VIEWS = {
    overview: { title: 'Overview', render: viewOverview },
    messages: { title: 'Messages', render: viewMessages },
    projects: { title: 'Projects', render: viewProjects },
    skills: { title: 'Skills', render: viewSkills },
    newsletter: { title: 'Newsletter', render: viewNewsletter },
    settings: { title: 'Security', render: viewSettings }
  };
  var currentView = 'overview';
  function route() {
    var name = location.hash.replace(/^#\/?/, '').split('/')[0] || 'overview';
    if (!VIEWS[name]) name = 'overview';
    currentView = name;
    renderId++;
    Array.prototype.forEach.call(document.querySelectorAll('.nav__link[data-view]'), function (a) {
      a.classList.toggle('is-active', a.getAttribute('data-view') === name);
    });
    $('pageTitle').textContent = VIEWS[name].title;
    document.title = VIEWS[name].title + ' | Admin';
    $('topActions').replaceChildren();
    content.replaceChildren();
    closeSidebar();
    window.scrollTo(0, 0);
    VIEWS[name].render();
  }
  window.addEventListener('hashchange', function () { if (!$('appView').hidden) route(); });

  function setUnread(n) {
    var b = $('navUnread');
    b.textContent = n > 99 ? '99+' : String(n);
    b.hidden = !n;
  }
  function loadingBlock() { return h('div', { class: 'grid' }, h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' })); }
  function errorCard(msg, retry) {
    return h('div', { class: 'card' }, h('p', { class: 'form-error', text: msg || 'Something went wrong.' }), retry ? btn('Try again', retry, 'btn--sm', 'refresh') : null);
  }

  /* ==========================================================
     OVERVIEW
     ========================================================== */
  function viewOverview() {
    var mine = renderId;
    $('topActions').appendChild(btn('Refresh', function () { route(); }, 'btn--ghost btn--sm', 'refresh'));
    content.appendChild(loadingBlock());
    call('GET', API + '/stats').then(function (r) {
      if (mine !== renderId) return;
      if (!r.ok) { content.replaceChildren(errorCard(r.data.error, route)); return; }
      paintOverview(r.data);
    });
  }

  function statCard(label, value, href, sub, accent) {
    return h('a', { class: 'stat' + (accent ? ' stat--accent' : ''), href: href },
      h('span', { class: 'stat__label', text: label }),
      h('strong', { class: 'stat__num', text: String(value) }),
      sub ? h('span', { class: 'stat__sub', text: sub }) : null);
  }

  function buildChart(series) {
    var days = 30, now = new Date(), buckets = [], index = {};
    for (var i = days - 1; i >= 0; i--) {
      var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      index[ymd(d)] = buckets.length;
      buckets.push({ date: d, n: 0 });
    }
    series.forEach(function (iso) {
      var k = ymd(new Date(iso));
      if (k in index) buckets[index[k]].n++;
    });
    var max = Math.max.apply(null, buckets.map(function (b) { return b.n; }).concat([1]));
    var W = 600, H = 170, padL = 26, padB = 22, padT = 8, plotW = W - padL, plotH = H - padB - padT;
    var bw = plotW / days;
    var svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('class', 'chart');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Messages received per day, last 30 days');
    function el(name, attrs, text) {
      var e = document.createElementNS(SVGNS, name);
      Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
      if (text !== undefined) e.textContent = text;
      return e;
    }
    [0, 0.5, 1].forEach(function (f) {
      var y = padT + plotH - plotH * f;
      svg.appendChild(el('line', { x1: padL, x2: W, y1: y, y2: y, class: 'grid-line' }));
      svg.appendChild(el('text', { x: 0, y: y + 4 }, String(Math.round(max * f))));
    });
    buckets.forEach(function (b, i2) {
      var bh = b.n ? Math.max((b.n / max) * plotH, 3) : 2;
      var rect = el('rect', { x: padL + i2 * bw + 2, y: padT + plotH - bh, width: Math.max(bw - 4, 2), height: bh, rx: 2, class: 'bar' + (b.n ? '' : ' bar--zero') });
      rect.appendChild(el('title', {}, b.date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ': ' + b.n));
      svg.appendChild(rect);
    });
    [0, 14, 29].forEach(function (i3) {
      svg.appendChild(el('text', { x: padL + i3 * bw, y: H - 4 }, buckets[i3].date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })));
    });
    var last7 = buckets.slice(-7).reduce(function (s, b) { return s + b.n; }, 0);
    var total = buckets.reduce(function (s, b) { return s + b.n; }, 0);
    return { svg: svg, last7: last7, total: total };
  }

  function paintOverview(d) {
    var c = d.counts;
    setUnread(c.unread);
    var chart = buildChart(d.series || []);

    var recentList = h('ul', { class: 'list' });
    (d.recent || []).forEach(function (m) {
      recentList.appendChild(h('li', {
        class: 'item' + (m.is_read ? '' : ' is-unread'), style: 'grid-template-columns: minmax(0,1fr) auto',
        onclick: function () { M.folder = 'all'; M.page = 1; M.q = ''; M.openId = m.id; location.hash = '#/messages'; }
      },
      h('div', null, h('div', { class: 'item__from', text: m.email }), h('div', { class: 'item__subject', text: m.subject })),
      h('div', { class: 'item__time' }, h('span', { text: shortDate(m.created_at) }), m.is_read ? null : h('span', { class: 'dot' }))));
    });

    content.replaceChildren(
      h('div', { class: 'grid grid--stats' },
        statCard('Unread', c.unread, '#/messages', 'in your inbox', true),
        statCard('Inbox', c.inbox, '#/messages', c.starred + ' starred'),
        statCard('Subscribers', d.totals.subscribers, '#/newsletter'),
        statCard('Projects', d.totals.projects, '#/projects'),
        statCard('Skills', d.totals.skills, '#/skills')),
      h('div', { class: 'grid grid--2' },
        h('section', { class: 'card' },
          h('div', { class: 'card__head' }, h('h2', { text: 'Messages, last 30 days' })),
          chart.svg,
          h('div', { class: 'legend' },
            h('span', null, 'Last 7 days: ', h('strong', { text: String(chart.last7) })),
            h('span', null, 'Last 30 days: ', h('strong', { text: String(chart.total) })))),
        h('section', { class: 'card' },
          h('div', { class: 'card__head' }, h('h2', { text: 'Recent messages' }), h('a', { class: 'btn btn--ghost btn--sm', href: '#/messages', text: 'View all' })),
          (d.recent || []).length ? recentList : empty('No messages yet.'))));
  }

  /* ==========================================================
     MESSAGES
     ========================================================== */
  var M = { folder: 'all', page: 1, q: '', items: [], total: 0, pageSize: 20, counts: null, sel: {}, active: null, openId: null };
  var ui = {};
  var FOLDER_TABS = [['all', 'All'], ['inbox', 'Inbox'], ['unread', 'Unread'], ['starred', 'Starred'], ['archived', 'Archived'], ['spam', 'Spam'], ['trash', 'Trash']];
  var DONE = {
    read: 'Marked as read', unread: 'Marked as unread', star: 'Starred', unstar: 'Star removed', archive: 'Archived',
    inbox: 'Moved to inbox', restore: 'Restored', spam: 'Marked as spam', trash: 'Moved to trash', 'delete': 'Deleted permanently'
  };

  function findMsg(id) {
    for (var i = 0; i < M.items.length; i++) if (M.items[i].id === id) return M.items[i];
    return null;
  }
  function selectedIds() { return Object.keys(M.sel); }

  function viewMessages() {
    var mine = renderId;
    ui.tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Message folders' });
    ui.search = h('input', { type: 'search', placeholder: 'Search email, subject or message…', maxlength: '60', autocomplete: 'off', 'aria-label': 'Search messages', value: M.q });
    ui.emptyTrash = btn('Empty trash', emptyTrash, 'btn--danger btn--sm', 'trash');
    ui.emptyTrash.hidden = true;
    ui.bulk = h('div', { class: 'bulk', hidden: true });
    ui.selectAll = h('input', { type: 'checkbox', 'aria-label': 'Select all on this page', onchange: function () {
      M.sel = {};
      if (this.checked) M.items.forEach(function (m) { M.sel[m.id] = true; });
      paintBulk(); paintList();
    } });
    ui.listInfo = h('span');
    ui.listBody = h('ul');
    ui.pager = h('nav', { class: 'pager', 'aria-label': 'Pagination', hidden: true });
    ui.detail = h('aside', { class: 'detail is-empty-mobile', 'aria-label': 'Message details' });

    var timer;
    ui.search.addEventListener('input', function () {
      clearTimeout(timer);
      var v = ui.search.value;
      timer = setTimeout(function () { M.q = v.trim(); M.page = 1; loadMessages(); }, 300);
    });

    $('topActions').appendChild(h('a', { class: 'btn btn--ghost btn--sm', href: API + '/export.csv', download: true }, icon('download', 'i--sm'), 'Export CSV'));

    content.replaceChildren(
      ui.tabs,
      h('div', { class: 'toolbar' },
        h('div', { class: 'search' }, ui.search),
        btn('Refresh', function () { loadMessages(); }, 'btn--ghost btn--sm', 'refresh'),
        ui.emptyTrash),
      ui.bulk,
      h('div', { class: 'mail' },
        h('section', { class: 'list', 'aria-label': 'Messages' },
          h('div', { class: 'list__head' }, ui.selectAll, ui.listInfo),
          ui.listBody, ui.pager),
        ui.detail));
    paintDetail();
    loadMessages(mine);
  }

  function loadMessages() {
    var mine = renderId;
    var qs = '?folder=' + encodeURIComponent(M.folder) + '&page=' + M.page + (M.q ? '&q=' + encodeURIComponent(M.q) : '');
    return call('GET', API + '/messages' + qs).then(function (r) {
      if (mine !== renderId) return;
      if (!r.ok) { notify(r.data.error || 'Could not load messages.', 'error'); return; }
      M.items = r.data.messages || [];
      M.total = r.data.total || 0;
      M.pageSize = r.data.pageSize || 20;
      M.counts = r.data.counts;
      if (!M.items.length && M.page > 1) { M.page = Math.max(1, Math.ceil(M.total / M.pageSize)); return loadMessages(); }
      var keep = {};
      M.items.forEach(function (m) { if (M.sel[m.id]) keep[m.id] = true; });
      M.sel = keep;
      if (M.active && !findMsg(M.active)) M.active = null;
      if (M.openId) { if (findMsg(M.openId)) { M.active = M.openId; markRead(findMsg(M.openId)); } M.openId = null; }
      setUnread(M.counts.unread);
      paintAll();
    });
  }

  function paintAll() { paintTabs(); paintBulk(); paintList(); paintDetail(); }

  function paintTabs() {
    ui.tabs.replaceChildren.apply(ui.tabs, FOLDER_TABS.map(function (t) {
      var n = M.counts ? M.counts[t[0]] : 0;
      return h('button', {
        type: 'button', role: 'tab', class: 'tab' + (M.folder === t[0] ? ' is-active' : ''), 'aria-selected': M.folder === t[0] ? 'true' : 'false',
        onclick: function () { if (M.folder === t[0]) return; M.folder = t[0]; M.page = 1; M.sel = {}; M.active = null; loadMessages(); }
      }, t[1], h('small', { text: String(n) }));
    }));
    ui.emptyTrash.hidden = !(M.folder === 'trash' && M.counts && M.counts.trash > 0);
  }

  function paintBulk() {
    var ids = selectedIds();
    ui.bulk.hidden = ids.length === 0;
    if (!ids.length) { ui.bulk.replaceChildren(); return; }
    var buttons = M.folder === 'trash'
      ? [btn('Restore', function () { act(ids, 'restore'); }, 'btn--sm', 'restore'),
         btn('Delete forever', function () { deleteForever(ids); }, 'btn--sm btn--danger', 'trash')]
      : [btn('Mark read', function () { act(ids, 'read'); }, 'btn--sm', 'check'),
         btn('Mark unread', function () { act(ids, 'unread'); }, 'btn--sm', 'mail'),
         btn('Star', function () { act(ids, 'star'); }, 'btn--sm', 'star'),
         btn('Archive', function () { act(ids, 'archive'); }, 'btn--sm', 'archive'),
         btn('Spam', function () { act(ids, 'spam'); }, 'btn--sm', 'spam'),
         btn('Trash', function () { act(ids, 'trash'); }, 'btn--sm btn--danger', 'trash')];
    ui.bulk.replaceChildren(h('strong', { text: ids.length + ' selected' }), buttons,
      btn('Clear', function () { M.sel = {}; paintBulk(); paintList(); }, 'btn--sm btn--ghost'));
  }

  function paintList() {
    ui.selectAll.checked = M.items.length > 0 && M.items.every(function (m) { return M.sel[m.id]; });
    var from = M.total ? (M.page - 1) * M.pageSize + 1 : 0;
    ui.listInfo.textContent = M.total ? from + '–' + Math.min(M.page * M.pageSize, M.total) + ' of ' + M.total : 'No messages';

    if (!M.items.length) {
      ui.listBody.replaceChildren(h('li', null, empty(M.q ? 'No messages match “' + M.q + '”.' : 'Nothing here yet.')));
    } else {
      ui.listBody.replaceChildren.apply(ui.listBody, M.items.map(function (m) {
        var cb = h('input', { type: 'checkbox', 'aria-label': 'Select message from ' + m.email, checked: !!M.sel[m.id], onclick: function (e) { e.stopPropagation(); },
          onchange: function () { if (this.checked) M.sel[m.id] = true; else delete M.sel[m.id]; paintBulk(); ui.selectAll.checked = M.items.every(function (x) { return M.sel[x.id]; }); } });
        return h('li', { class: 'item' + (m.is_read ? '' : ' is-unread') + (M.active === m.id ? ' is-selected' : ''), onclick: function () { openMessage(m.id); } },
          cb,
          iconBtn('star', m.is_starred ? 'Remove star' : 'Star', function (e) { e.stopPropagation(); act([m.id], m.is_starred ? 'unstar' : 'star', true); }, m.is_starred ? 'is-on' : ''),
          h('div', { style: 'min-width:0' },
            h('div', { class: 'item__from', text: m.email }),
            h('div', { class: 'item__subject', text: m.subject }),
            h('div', { class: 'item__snippet', text: snippet(m.message) })),
          h('div', { class: 'item__time' }, h('span', { text: shortDate(m.created_at) }), m.is_read ? null : h('span', { class: 'dot', title: 'Unread' })));
      }));
    }

    var pages = Math.max(1, Math.ceil(M.total / M.pageSize));
    ui.pager.hidden = pages <= 1;
    ui.pager.replaceChildren(
      btn('← Prev', function () { M.page--; loadMessages(); }, 'btn--ghost btn--sm', null),
      h('span', { text: 'Page ' + M.page + ' of ' + pages }),
      btn('Next →', function () { M.page++; loadMessages(); }, 'btn--ghost btn--sm', null));
    ui.pager.firstChild.disabled = M.page <= 1;
    ui.pager.lastChild.disabled = M.page >= pages;
  }

  function openMessage(id) {
    M.active = id;
    var m = findMsg(id);
    paintList(); paintDetail();
    if (m && !m.is_read && m.status !== 'trash') markRead(m);
  }
  function markRead(m) {
    if (!m || m.is_read) return;
    call('POST', API + '/messages/bulk', { ids: [m.id], action: 'read' }).then(function (r) {
      if (!r.ok) return;
      m.is_read = true;
      if (M.counts && m.status === 'inbox' && M.counts.unread > 0) { M.counts.unread--; setUnread(M.counts.unread); }
      if (currentView === 'messages') { paintTabs(); paintList(); paintDetail(); }
    });
  }

  function act(ids, action, quiet) {
    return call('POST', API + '/messages/bulk', { ids: ids, action: action }).then(function (r) {
      if (!r.ok) { notify(r.data.error || 'That did not work.', 'error'); return r; }
      if (!quiet) notify(DONE[action] + (ids.length > 1 ? ' (' + ids.length + ')' : ''), 'ok');
      M.sel = {};
      return loadMessages().then(function () { return r; });
    });
  }
  function deleteForever(ids) {
    confirmBox('Delete permanently?', ids.length === 1 ? 'This message will be gone for good.' : ids.length + ' messages will be gone for good.', 'Delete forever', true)
      .then(function (ok) { if (ok) act(ids, 'delete'); });
  }
  function emptyTrash() {
    confirmBox('Empty the trash?', 'Every message in the trash will be deleted permanently.', 'Empty trash', true).then(function (ok) {
      if (!ok) return;
      call('POST', API + '/messages/empty-trash', {}).then(function (r) {
        if (!r.ok) { notify(r.data.error || 'Could not empty the trash.', 'error'); return; }
        notify('Trash emptied', 'ok'); M.sel = {}; M.active = null; loadMessages();
      });
    });
  }

  function paintDetail() {
    var m = M.active ? findMsg(M.active) : null;
    if (!m) {
      ui.detail.classList.add('is-empty-mobile');
      ui.detail.replaceChildren(h('div', { class: 'detail__empty' }, h('p', { text: 'Select a message to read it.' })));
      return;
    }
    ui.detail.classList.remove('is-empty-mobile');

    function a(label, iconName, action, cls) {
      return btn(label, function () { act([m.id], action); }, 'btn--sm ' + (cls || ''), iconName);
    }
    var actions = [
      h('a', { class: 'btn btn--primary btn--sm', href: 'mailto:' + m.email + '?subject=' + encodeURIComponent('Re: ' + m.subject) }, icon('reply', 'i--sm'), 'Reply'),
      a(m.is_starred ? 'Unstar' : 'Star', 'star', m.is_starred ? 'unstar' : 'star'),
      a(m.is_read ? 'Mark unread' : 'Mark read', 'mail', m.is_read ? 'unread' : 'read')
    ];
    if (m.status === 'inbox') actions.push(a('Archive', 'archive', 'archive'), a('Spam', 'spam', 'spam'), a('Trash', 'trash', 'trash', 'btn--danger'));
    else if (m.status === 'archived') actions.push(a('Move to inbox', 'inbox', 'inbox'), a('Spam', 'spam', 'spam'), a('Trash', 'trash', 'trash', 'btn--danger'));
    else if (m.status === 'spam') actions.push(a('Not spam', 'inbox', 'inbox'), a('Trash', 'trash', 'trash', 'btn--danger'));
    else actions.push(a('Restore', 'restore', 'restore'), btn('Delete forever', function () { deleteForever([m.id]); }, 'btn--sm btn--danger', 'trash'));

    var note = h('textarea', { maxlength: '2000', placeholder: 'Private note (only you can see this)…', 'aria-label': 'Private note', value: m.admin_note || '' });
    var saved = h('span', { class: 'muted', style: 'font-size:.8rem' });
    var save = btn('Save note', function () {
      save.disabled = true;
      call('PATCH', API + '/messages/' + m.id, { admin_note: note.value }).then(function (r) {
        save.disabled = false;
        if (!r.ok) { notify(r.data.error || 'Could not save the note.', 'error'); return; }
        m.admin_note = note.value.trim() || null;
        saved.textContent = 'Saved';
        setTimeout(function () { saved.textContent = ''; }, 2000);
      });
    }, 'btn--sm', 'check');

    ui.detail.replaceChildren(
      btn('Close', function () { M.active = null; paintList(); paintDetail(); }, 'btn--ghost btn--sm detail__back', 'x'),
      h('h2', { text: m.subject }),
      h('div', { class: 'detail__meta' },
        h('span', null, 'From ', h('a', { href: 'mailto:' + m.email, text: m.email })),
        h('span', { text: fmtDate(m.created_at) }),
        m.status !== 'inbox' ? h('span', null, pill(m.status)) : null),
      h('div', { class: 'detail__actions' }, actions),
      h('div', { class: 'detail__body', text: m.message }),
      h('div', { class: 'note' }, h('p', { class: 'label', text: 'Private note', style: 'margin-bottom:6px' }), note, h('div', { class: 'note__row', style: 'margin-top:8px' }, save, saved)));
  }

  document.addEventListener('keydown', function (e) {
    if (currentView !== 'messages' || modal.open || e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target, tag = t && t.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
    var cur = M.active ? findMsg(M.active) : null;
    var idx = cur ? M.items.indexOf(cur) : -1;
    if (e.key === 'j' || e.key === 'k') {
      var next = e.key === 'j' ? idx + 1 : idx - 1;
      if (next >= 0 && next < M.items.length) { openMessage(M.items[next].id); e.preventDefault(); }
    } else if (cur && e.key === 's') { act([cur.id], cur.is_starred ? 'unstar' : 'star', true); }
    else if (cur && e.key === 'e' && cur.status === 'inbox') { act([cur.id], 'archive'); }
    else if (cur && e.key === 'u') { act([cur.id], cur.is_read ? 'unread' : 'read', true); }
    else if (cur && e.key === '#' && cur.status !== 'trash') { act([cur.id], 'trash'); }
    else if (e.key === 'Escape' && M.active) { M.active = null; paintList(); paintDetail(); }
  });

  /* ==========================================================
     shared: reorder + delete helpers for projects / skills
     ========================================================== */
  function reorder(kind, list, i, delta, done) {
    var j = i + delta;
    if (j < 0 || j >= list.length) return;
    var ids = list.map(function (x) { return x.id; });
    var tmp = ids[i]; ids[i] = ids[j]; ids[j] = tmp;
    call('POST', API + '/' + kind + '/reorder', { ids: ids }).then(function (r) {
      if (!r.ok) { notify(r.data.error || 'Could not save the new order.', 'error'); return; }
      done();
    });
  }
  function removeItem(kind, item, label, done) {
    confirmBox('Delete ' + label + '?', '“' + item.name + '” will be removed from your admin and from your portfolio site.', 'Delete', true).then(function (ok) {
      if (!ok) return;
      call('DELETE', API + '/' + kind + '/' + item.id).then(function (r) {
        if (!r.ok) { notify(r.data.error || 'Could not delete.', 'error'); return; }
        notify('Deleted', 'ok'); done();
      });
    });
  }
  function toggleVisible(kind, item, done) {
    call('PATCH', API + '/' + kind + '/' + item.id, { visible: !item.visible }).then(function (r) {
      if (!r.ok) { notify(r.data.error || 'Could not update.', 'error'); return; }
      notify(item.visible ? 'Hidden from the site' : 'Visible on the site', 'ok'); done();
    });
  }

  /* ==========================================================
     PROJECTS
     ========================================================== */
  var P = { items: [] };

  function viewProjects() {
    var mine = renderId;
    var listEl = h('div', { class: 'rows' });
    $('topActions').appendChild(btn('New project', function () { projectForm(null); }, 'btn--primary btn--sm', 'plus'));
    content.replaceChildren(
      h('p', { class: 'muted', style: 'margin-bottom:14px', text: 'These appear in “Featured Projects” on your site, in this order. Hidden projects stay here but are not shown.' }),
      listEl);
    listEl.appendChild(loadingBlock());
    loadProjects(mine, listEl);
  }
  function loadProjects(mine, listEl) {
    call('GET', API + '/projects').then(function (r) {
      if (mine !== renderId) return;
      if (!r.ok) { listEl.replaceChildren(errorCard(r.data.error, function () { loadProjects(mine, listEl); })); return; }
      P.items = r.data.items || [];
      paintProjects(mine, listEl);
    });
  }
  function paintProjects(mine, listEl) {
    var again = function () { loadProjects(mine, listEl); };
    if (!P.items.length) { listEl.replaceChildren(h('div', { class: 'card' }, empty('No projects yet. Add your first one.'))); return; }
    listEl.replaceChildren.apply(listEl, P.items.map(function (p, i) {
      var links = [];
      if (p.live_url) links.push(h('a', { class: 'pill', href: p.live_url, target: '_blank', rel: 'noopener noreferrer' }, 'Live link ', icon('external', 'i--sm')));
      if (p.repo_url) links.push(h('a', { class: 'pill', href: p.repo_url, target: '_blank', rel: 'noopener noreferrer' }, 'Repository ', icon('external', 'i--sm')));
      return h('article', { class: 'row' + (p.visible ? '' : ' is-off') },
        h('div', { class: 'row__order' },
          iconBtn('up', 'Move up', function () { reorder('projects', P.items, i, -1, again); }, '', i === 0),
          iconBtn('down', 'Move down', function () { reorder('projects', P.items, i, 1, again); }, '', i === P.items.length - 1)),
        h('div', { style: 'min-width:0' },
          h('div', { class: 'row__title' }, p.name, pill(p.status === 'live' ? 'Live' : 'In development', p.status), p.visible ? null : pill('Hidden', 'off')),
          h('p', { class: 'row__meta', text: [p.category, p.description].filter(Boolean).join(' · ') }),
          p.tags && p.tags.length ? h('ul', { class: 'tags' }, p.tags.map(function (t) { return h('li', { text: t }); })) : null,
          links.length ? h('div', { class: 'tags' }, links) : null),
        h('div', { class: 'row__actions' },
          iconBtn(p.visible ? 'eye' : 'eyeoff', p.visible ? 'Hide from site' : 'Show on site', function () { toggleVisible('projects', p, again); }),
          iconBtn('edit', 'Edit', function () { projectForm(p, again); }),
          iconBtn('trash', 'Delete', function () { removeItem('projects', p, 'project', again); }, 'icon-btn--danger')));
    }));
  }
  function projectForm(p, done) {
    var isNew = !p;
    p = p || { status: 'wip', visible: true, tags: [] };
    var name = h('input', { type: 'text', maxlength: '80', value: p.name || '', required: true });
    var category = h('input', { type: 'text', maxlength: '60', value: p.category || '', placeholder: 'e.g. Web Application' });
    var status = h('select', null, h('option', { value: 'wip', text: 'In development' }), h('option', { value: 'live', text: 'Live' }));
    status.value = p.status;
    var description = h('textarea', { maxlength: '400', value: p.description || '' });
    var tags = h('input', { type: 'text', value: (p.tags || []).join(', '), placeholder: 'React, Node.js, MySQL' });
    var repo = h('input', { type: 'url', maxlength: '300', value: p.repo_url || '', placeholder: 'https://github.com/…' });
    var live = h('input', { type: 'url', maxlength: '300', value: p.live_url || '', placeholder: 'https://…' });
    var visible = h('input', { type: 'checkbox', checked: p.visible });
    var submit = h('button', { type: 'submit', class: 'btn btn--primary', text: isNew ? 'Add project' : 'Save changes' });

    var form = h('form', { novalidate: true },
      fieldEl('Name', name, 'name'),
      h('div', { class: 'row-2' }, fieldEl('Category', category, 'category'), fieldEl('Status', status, 'status')),
      fieldEl('Description', description, 'description', 'Up to 400 characters.'),
      fieldEl('Tags', tags, 'tags', 'Separate with commas (max 12).'),
      h('div', { class: 'row-2' }, fieldEl('Repository link', repo, 'repo_url', 'Empty shows “Coming Soon”.'), fieldEl('Live link', live, 'live_url')),
      h('label', { class: 'check', style: 'margin-bottom:8px' }, visible, 'Show on my portfolio site'),
      h('div', { class: 'modal__foot' }, btn('Cancel', closeModal, 'btn--ghost'), submit));
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var body = {
        name: name.value, category: category.value, status: status.value, description: description.value,
        tags: tags.value, repo_url: repo.value, live_url: live.value, visible: visible.checked
      };
      submit.disabled = true;
      call(isNew ? 'POST' : 'PATCH', API + '/projects' + (isNew ? '' : '/' + p.id), body).then(function (r) {
        submit.disabled = false;
        if (r.ok) { closeModal(); notify(isNew ? 'Project added' : 'Project saved', 'ok'); if (done) done(); else route(); return; }
        if (!showErrors(form, r.data.errors)) notify(r.data.error || 'Could not save the project.', 'error');
      });
    });
    openModal(isNew ? 'New project' : 'Edit project', form);
    name.focus();
  }

  /* ==========================================================
     SKILLS
     ========================================================== */
  var CATS = [['frontend', 'Frontend Development'], ['backend', 'Backend Development'], ['database', 'Database & Storage'], ['tools', 'Development Tools'], ['ai', 'AI & Modern Development']];
  var ICON_BASE = 'https://cdn.jsdelivr.net/gh/devicons/devicon/icons/';
  var ICON_OK = /^[a-z0-9._-]+\/[a-z0-9._-]+\.svg$/;
  var K = { items: [] };

  function skillIcon(s) {
    if (s.icon && ICON_OK.test(s.icon) && s.icon.indexOf('..') === -1) {
      return h('img', { class: 'skill-icon' + (s.invert ? ' skill-icon--invert' : ''), src: ICON_BASE + s.icon, alt: '', width: '28', height: '28', loading: 'lazy' });
    }
    return h('span', { class: 'skill-letter', text: (s.name || '?').charAt(0).toUpperCase() });
  }

  function viewSkills() {
    var mine = renderId;
    var wrap = h('div');
    $('topActions').appendChild(btn('Add skill', function () { skillForm(null, 'frontend'); }, 'btn--primary btn--sm', 'plus'));
    content.replaceChildren(
      h('p', { class: 'muted', style: 'margin-bottom:14px', text: 'These appear under “Technologies & Tools” on your site. The five groups are fixed; add, reorder or hide the skills inside them.' }),
      wrap);
    wrap.appendChild(loadingBlock());
    loadSkills(mine, wrap);
  }
  function loadSkills(mine, wrap) {
    call('GET', API + '/skills').then(function (r) {
      if (mine !== renderId) return;
      if (!r.ok) { wrap.replaceChildren(errorCard(r.data.error, function () { loadSkills(mine, wrap); })); return; }
      K.items = r.data.items || [];
      paintSkills(mine, wrap);
    });
  }
  function paintSkills(mine, wrap) {
    var again = function () { loadSkills(mine, wrap); };
    wrap.replaceChildren.apply(wrap, CATS.map(function (c) {
      var list = K.items.filter(function (s) { return s.category === c[0]; });
      return h('section', { class: 'group' },
        h('div', { class: 'group__head' }, h('h2', null, c[1], ' ', h('span', { class: 'muted', text: '(' + list.length + ')' })), btn('Add', function () { skillForm(null, c[0], again); }, 'btn--ghost btn--sm', 'plus')),
        h('div', { class: 'card', style: 'padding:0' },
          list.length ? list.map(function (s, i) {
            return h('div', { class: 'sub-row' + (s.visible ? '' : ' is-off') },
              h('div', { style: 'display:flex' },
                iconBtn('up', 'Move up', function () { reorder('skills', list, i, -1, again); }, '', i === 0),
                iconBtn('down', 'Move down', function () { reorder('skills', list, i, 1, again); }, '', i === list.length - 1)),
              skillIcon(s),
              h('div', { style: 'min-width:0' }, h('strong', { text: s.name }), ' ', s.visible ? null : pill('Hidden', 'off')),
              h('div', { class: 'row__actions' },
                iconBtn(s.visible ? 'eye' : 'eyeoff', s.visible ? 'Hide from site' : 'Show on site', function () { toggleVisible('skills', s, again); }),
                iconBtn('edit', 'Edit', function () { skillForm(s, c[0], again); }),
                iconBtn('trash', 'Delete', function () { removeItem('skills', s, 'skill', again); }, 'icon-btn--danger')));
          }) : empty('No skills in this group yet.')));
    }));
  }
  function skillForm(s, category, done) {
    var isNew = !s;
    s = s || { category: category, visible: true, invert: false };
    var name = h('input', { type: 'text', maxlength: '40', value: s.name || '' });
    var cat = h('select', null, CATS.map(function (c) { return h('option', { value: c[0], text: c[1] }); }));
    cat.value = s.category;
    var iconInput = h('input', { type: 'text', maxlength: '80', value: s.icon || '', placeholder: 'react/react-original.svg', autocomplete: 'off', spellcheck: 'false' });
    var invert = h('input', { type: 'checkbox', checked: s.invert });
    var visible = h('input', { type: 'checkbox', checked: s.visible });
    var preview = h('span');
    function refreshPreview() { preview.replaceChildren(skillIcon({ name: name.value || '?', icon: iconInput.value.trim(), invert: invert.checked })); }
    [name, iconInput].forEach(function (el) { el.addEventListener('input', refreshPreview); });
    invert.addEventListener('change', refreshPreview);
    refreshPreview();
    var submit = h('button', { type: 'submit', class: 'btn btn--primary', text: isNew ? 'Add skill' : 'Save changes' });

    var form = h('form', { novalidate: true },
      h('div', { class: 'row-2' }, fieldEl('Name', name, 'name'), fieldEl('Group', cat, 'category')),
      fieldEl('Icon', iconInput, 'icon', 'Optional. Use a devicon path such as react/react-original.svg (find names at devicon.dev), or sprite:i-spark for the built-in AI icons.'),
      h('div', { style: 'display:flex;align-items:center;gap:18px;flex-wrap:wrap;margin-bottom:12px' },
        h('span', { class: 'muted', text: 'Preview' }), preview,
        h('label', { class: 'check' }, invert, 'Invert (for dark logos)'),
        h('label', { class: 'check' }, visible, 'Show on site')),
      h('div', { class: 'modal__foot' }, btn('Cancel', closeModal, 'btn--ghost'), submit));
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var body = { name: name.value, category: cat.value, icon: iconInput.value, invert: invert.checked, visible: visible.checked };
      submit.disabled = true;
      call(isNew ? 'POST' : 'PATCH', API + '/skills' + (isNew ? '' : '/' + s.id), body).then(function (r) {
        submit.disabled = false;
        if (r.ok) { closeModal(); notify(isNew ? 'Skill added' : 'Skill saved', 'ok'); if (done) done(); else route(); return; }
        if (!showErrors(form, r.data.errors)) notify(r.data.error || 'Could not save the skill.', 'error');
      });
    });
    openModal(isNew ? 'Add skill' : 'Edit skill', form);
    name.focus();
  }

  /* ==========================================================
     NEWSLETTER
     ========================================================== */
  var N = { page: 1, q: '', items: [], total: 0, pageSize: 20 };

  function viewNewsletter() {
    var mine = renderId;
    var search = h('input', { type: 'search', placeholder: 'Search email…', maxlength: '60', autocomplete: 'off', 'aria-label': 'Search subscribers', value: N.q });
    var box = h('div', { class: 'card', style: 'padding:0' });
    var timer;
    search.addEventListener('input', function () {
      clearTimeout(timer);
      var v = search.value;
      timer = setTimeout(function () { N.q = v.trim(); N.page = 1; loadNewsletter(mine, box); }, 300);
    });
    $('topActions').appendChild(h('a', { class: 'btn btn--ghost btn--sm', href: API + '/newsletter/export.csv', download: true }, icon('download', 'i--sm'), 'Export CSV'));
    content.replaceChildren(h('div', { class: 'toolbar', style: 'margin-top:0' }, h('div', { class: 'search' }, search)), box);
    box.appendChild(loadingBlock());
    loadNewsletter(mine, box);
  }
  function loadNewsletter(mine, box) {
    call('GET', API + '/newsletter?page=' + N.page + (N.q ? '&q=' + encodeURIComponent(N.q) : '')).then(function (r) {
      if (mine !== renderId) return;
      if (!r.ok) { box.replaceChildren(errorCard(r.data.error, function () { loadNewsletter(mine, box); })); return; }
      N.items = r.data.items || []; N.total = r.data.total || 0; N.pageSize = r.data.pageSize || 20;
      if (!N.items.length && N.page > 1) { N.page = Math.max(1, Math.ceil(N.total / N.pageSize)); loadNewsletter(mine, box); return; }
      var pages = Math.max(1, Math.ceil(N.total / N.pageSize));
      var table = h('table', { class: 'table' },
        h('thead', null, h('tr', null, h('th', { text: 'Email' }), h('th', { text: 'Subscribed' }), h('th', { text: '' }))),
        h('tbody', null, N.items.map(function (s) {
          return h('tr', null,
            h('td', { text: s.email }), h('td', { class: 'muted', text: fmtDate(s.created_at) }),
            h('td', { style: 'text-align:right' }, iconBtn('trash', 'Remove subscriber', function () {
              confirmBox('Remove subscriber?', s.email + ' will be removed from the list.', 'Remove', true).then(function (ok) {
                if (!ok) return;
                call('DELETE', API + '/newsletter/' + s.id).then(function (d) {
                  if (!d.ok) { notify(d.data.error || 'Could not remove.', 'error'); return; }
                  notify('Subscriber removed', 'ok'); loadNewsletter(mine, box);
                });
              });
            }, 'icon-btn--danger')));
        })));
      var prev = btn('← Prev', function () { N.page--; loadNewsletter(mine, box); }, 'btn--ghost btn--sm');
      var next = btn('Next →', function () { N.page++; loadNewsletter(mine, box); }, 'btn--ghost btn--sm');
      prev.disabled = N.page <= 1; next.disabled = N.page >= pages;
      box.replaceChildren(
        h('div', { class: 'list__head' }, h('span', { text: N.total + (N.total === 1 ? ' subscriber' : ' subscribers') })),
        N.items.length ? h('div', { class: 'scroll-x' }, table) : empty(N.q ? 'No subscribers match your search.' : 'No subscribers yet.'),
        pages > 1 ? h('nav', { class: 'pager', 'aria-label': 'Pagination' }, prev, h('span', { text: 'Page ' + N.page + ' of ' + pages }), next) : null);
    });
  }

  /* ==========================================================
     SECURITY (password + login activity)
     ========================================================== */
  var EVENT_LABEL = { login: 'Signed in', logout: 'Signed out', password_change: 'Password changed' };

  function viewSettings() {
    var mine = renderId;
    var activity = h('div', { class: 'card', style: 'padding:0' });
    var cur = h('input', { type: 'password', autocomplete: 'current-password', maxlength: '200' });
    var nxt = h('input', { type: 'password', autocomplete: 'new-password', maxlength: '72' });
    var again = h('input', { type: 'password', autocomplete: 'new-password', maxlength: '72' });
    var submit = h('button', { type: 'submit', class: 'btn btn--primary', text: 'Change password' });
    var form = h('form', { novalidate: true, style: 'max-width:420px' },
      fieldEl('Current password', cur, 'current'),
      fieldEl('New password', nxt, 'next', 'At least 10 characters.'),
      fieldEl('Repeat new password', again, 'again'),
      submit);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var errs = {};
      if (!cur.value) errs.current = 'Enter your current password.';
      if (nxt.value.length < 10) errs.next = 'Use at least 10 characters.';
      else if (nxt.value === cur.value) errs.next = 'The new password must be different.';
      if (again.value !== nxt.value) errs.again = 'The passwords do not match.';
      if (showErrors(form, errs) && Object.keys(errs).length) return;
      submit.disabled = true;
      call('POST', API + '/password', { current: cur.value, next: nxt.value }).then(function (r) {
        submit.disabled = false;
        if (!r.ok) { showErrors(form, { current: r.status === 400 && /current/i.test(r.data.error || '') ? r.data.error : '', next: /current/i.test(r.data.error || '') ? '' : (r.data.error || '') }); if (!(r.data.error)) notify('Could not change the password.', 'error'); return; }
        cur.value = ''; nxt.value = ''; again.value = '';
        showErrors(form, {});
        notify('Password changed', 'ok');
        loadActivity(mine, activity);
      });
    });

    content.replaceChildren(
      h('div', { class: 'grid grid--2' },
        h('section', { class: 'card' },
          h('div', { class: 'card__head' }, h('h2', { text: 'Change password' })),
          h('p', { class: 'muted', style: 'margin-bottom:14px', text: 'Signed in as ' + (me.email || 'admin') + '.' }),
          form),
        h('section', { class: 'card' },
          h('div', { class: 'card__head' }, h('h2', { text: 'Good to know' })),
          h('ul', { class: 'muted', style: 'display:grid;gap:10px;font-size:.88rem' },
            h('li', { text: 'Sessions last up to 8 hours, then you sign in again.' }),
            h('li', { text: 'Only successful sign-ins, sign-outs and password changes are logged.' }),
            h('li', { text: 'Repeated wrong passwords are slowed down automatically.' })))),
      h('section', { style: 'margin-top:16px' }, h('div', { class: 'card__head' }, h('h2', { text: 'Login activity' })), activity));
    activity.appendChild(loadingBlock());
    loadActivity(mine, activity);
  }
  function loadActivity(mine, box) {
    call('GET', API + '/logins').then(function (r) {
      if (mine !== renderId) return;
      if (!r.ok) { box.replaceChildren(errorCard(r.data.error, function () { loadActivity(mine, box); })); return; }
      var items = r.data.items || [];
      box.replaceChildren(items.length
        ? h('div', { class: 'scroll-x' }, h('table', { class: 'table' },
            h('thead', null, h('tr', null, h('th', { text: 'Event' }), h('th', { text: 'When' }), h('th', { text: 'IP' }), h('th', { text: 'Device' }))),
            h('tbody', null, items.map(function (l) {
              return h('tr', null, h('td', { text: EVENT_LABEL[l.event] || l.event }), h('td', { class: 'muted', text: fmtDate(l.created_at) }),
                h('td', { class: 'muted', text: l.ip || '–' }), h('td', { class: 'muted', text: parseUA(l.user_agent) }));
            }))))
        : empty('No activity recorded yet.'));
    });
  }

  /* ---------- boot ---------- */
  applyThemeUI();
  api('GET', API + '/session').then(function (r) {
    if (r.ok) showApp(r.data.email); else showLogin('');
  });
})();
