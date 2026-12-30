/* ==========================================================
   main.js — navigation, scrolling, GitHub data, asset checks
   ========================================================== */
(function () {
  'use strict';

  var GITHUB_USER = 'robiulhasan-01';

  /* ---------- API base URL ----------
     Express serves the site and the API on port 3000 (same origin -> '').
     Opened from another local server (VS Code Live Server :5502, file://) the API
     calls go to the Express server explicitly. On a separate production host, set
     window.PORTFOLIO_API_BASE = 'https://your-backend' before this script. */
  var API_BASE = (function () {
    if (typeof window.PORTFOLIO_API_BASE === 'string') return window.PORTFOLIO_API_BASE.replace(/\/+$/, '');
    var h = location.hostname;
    var isLocal = location.protocol === 'file:' || h === 'localhost' || h === '127.0.0.1';
    return isLocal && location.port !== '3000' ? 'http://localhost:3000' : '';
  })();
  window.PORTFOLIO_API_BASE = API_BASE; // shared with the later blocks in this file

  /* ---------- Footer year ---------- */
  var yearEl = document.getElementById('year');
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  /* ---------- Sticky nav state ---------- */
  var nav = document.getElementById('nav');
  var fabTop = document.getElementById('fabTop');

  function onScroll() {
    var y = window.scrollY || window.pageYOffset;
    if (nav) nav.classList.toggle('is-scrolled', y > 20);
    if (fabTop) fabTop.classList.toggle('is-visible', y > 600);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- Mobile menu ---------- */
  var toggle = document.getElementById('navToggle');
  var menu = document.getElementById('navMenu');

  function setMenu(open) {
    if (!toggle || !menu) return;
    toggle.setAttribute('aria-expanded', String(open));
    menu.classList.toggle('is-open', open);
    document.body.style.overflow = open ? 'hidden' : '';
  }

  if (toggle && menu) {
    toggle.addEventListener('click', function () {
      setMenu(toggle.getAttribute('aria-expanded') !== 'true');
    });
    menu.addEventListener('click', function (e) {
      if (e.target.closest('a')) setMenu(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { setMenu(false); toggle.focus(); }
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 900) setMenu(false);
    });
  }

  /* ---------- Active navigation indicator ---------- */
  var links = Array.prototype.slice.call(document.querySelectorAll('.nav__link'));
  var map = {};
  links.forEach(function (a) { map[a.getAttribute('href').slice(1)] = a; });

  var sections = Object.keys(map)
    .map(function (id) { return document.getElementById(id); })
    .filter(Boolean);

  function setActive(id) {
    links.forEach(function (a) {
      var on = a === map[id];
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }

  function updateActive() {
    var probe = (window.scrollY || window.pageYOffset) + window.innerHeight * 0.35;
    var current = sections[0] ? sections[0].id : null;
    sections.forEach(function (s) { if (s.offsetTop <= probe) current = s.id; });
    if (current) setActive(current);
  }
  window.addEventListener('scroll', updateActive, { passive: true });
  window.addEventListener('resize', updateActive);
  updateActive();

  /* ---------- Back to top ---------- */
  function toTop() {
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  }
  ['toTop', 'fabTop'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.addEventListener('click', toTop);
  });

  /* ---------- Image asset verification (never substitutes another image) ---------- */
  function markMissing(img) {
    var path = img.getAttribute('data-asset') || img.getAttribute('src');
    img.classList.add('asset-missing');
    img.removeAttribute('src');
    img.setAttribute('alt', 'Missing file: ' + path);
    // Show a readable label instead of a broken-image icon
    var label = document.createElement('span');
    label.className = 'asset-missing';
    label.textContent = 'Missing: ' + path;
    if (img.parentNode) { img.parentNode.insertBefore(label, img); img.style.display = 'none'; }
    console.warn('[portfolio] Required image not found: ' + path + '. Place the file at this exact path.');
  }

  Array.prototype.forEach.call(document.querySelectorAll('img[data-asset]'), function (img) {
    if (img.complete && img.naturalWidth === 0) markMissing(img);
    else img.addEventListener('error', function () { markMissing(img); }, { once: true });
  });

  /* ---------- Technology icons: hide broken CDN icons gracefully ---------- */
  Array.prototype.forEach.call(document.querySelectorAll('.tech img'), function (img) {
    img.addEventListener('error', function () {
      var span = img.nextElementSibling;
      var letter = document.createElement('span');
      letter.className = 'tech__svg';
      letter.style.cssText = 'display:grid;place-items:center;font-family:var(--font-mono);font-weight:700;font-size:1.3rem;';
      letter.textContent = span ? span.textContent.charAt(0) : '?';
      img.replaceWith(letter);
    }, { once: true });
  });

  /* ---------- GitHub image widgets: graceful fallback ---------- */
  Array.prototype.forEach.call(document.querySelectorAll('.gh__img-wrap'), function (wrap) {
    var img = wrap.querySelector('img');
    if (!img) return;
    function fail() {
      var p = document.createElement('p');
      p.className = 'gh__fallback';
      p.textContent = wrap.getAttribute('data-fallback') || 'Unavailable right now.';
      wrap.replaceChildren(p);
    }
    if (img.complete && img.naturalWidth === 0) fail();
    else img.addEventListener('error', fail, { once: true });
  });

  /* ---------- GitHub live stats (public API, no fabricated data) ---------- */
  var LANG_COLORS = {};

  function setStat(key, value) {
    var el = document.querySelector('[data-stat="' + key + '"]');
    if (el) el.textContent = value;
  }

  function renderLangs(repos) {
    var list = document.getElementById('ghLangs');
    var note = document.getElementById('ghLangsNote');
    if (!list) return;

    var counts = {};
    repos.forEach(function (r) {
      if (r.fork || !r.language) return;
      counts[r.language] = (counts[r.language] || 0) + 1;
    });
    var entries = Object.keys(counts).map(function (k) { return [k, counts[k]]; })
      .sort(function (a, b) { return b[1] - a[1]; }).slice(0, 6);
    var total = entries.reduce(function (s, e) { return s + e[1]; }, 0);

    list.replaceChildren();
    if (!entries.length) {
      var li = document.createElement('li');
      li.className = 'langs__empty';
      li.textContent = 'No public repositories with a detected language yet.';
      list.appendChild(li);
      return;
    }

    entries.forEach(function (e) {
      var pct = Math.round((e[1] / total) * 100);
      var li = document.createElement('li');
      var row = document.createElement('div');
      row.className = 'langs__row';
      var name = document.createElement('span'); name.textContent = e[0];
      var val = document.createElement('span'); val.textContent = pct + '% · ' + e[1] + (e[1] === 1 ? ' repo' : ' repos');
      row.appendChild(name); row.appendChild(val);
      var bar = document.createElement('div'); bar.className = 'langs__bar';
      var fill = document.createElement('span'); bar.appendChild(fill);
      li.appendChild(row); li.appendChild(bar);
      list.appendChild(li);
      requestAnimationFrame(function () { requestAnimationFrame(function () { fill.style.width = pct + '%'; }); });
    });
    if (note) note.hidden = true;
  }

  function githubFail() {
    ['public_repos', 'followers', 'following', 'stars'].forEach(function (k) { setStat(k, '—'); });
    var n = document.getElementById('ghStatsNote'); if (n) n.hidden = false;
    var list = document.getElementById('ghLangs'); if (list) list.replaceChildren();
    var ln = document.getElementById('ghLangsNote'); if (ln) ln.hidden = false;
  }

  /* Cache GitHub data for 1 hour: unauthenticated calls are limited to 60/hour per IP
     and reloads used to burn that quota (HTTP 403). Stale data is shown if GitHub refuses. */
  var GH_CACHE_KEY = 'gh_cache_v1:' + GITHUB_USER;
  var GH_TTL = 60 * 60 * 1000;
  function readGhCache() {
    try { var raw = localStorage.getItem(GH_CACHE_KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function writeGhCache(user, repos) {
    try { localStorage.setItem(GH_CACHE_KEY, JSON.stringify({ t: Date.now(), user: user, repos: repos })); } catch (e) { /* storage unavailable */ }
  }
  function renderGitHub(user, repos) {
    var stars = repos.reduce(function (sum, r) { return sum + (r.stargazers_count || 0); }, 0);
    setStat('public_repos', user.public_repos);
    setStat('followers', user.followers);
    setStat('following', user.following);
    setStat('stars', stars);
    renderLangs(repos);
  }

  function loadGitHub() {
    var cached = readGhCache();
    if (cached && Date.now() - cached.t < GH_TTL) return renderGitHub(cached.user, cached.repos);
    if (!('fetch' in window)) return cached ? renderGitHub(cached.user, cached.repos) : githubFail();
    var base = 'https://api.github.com/users/' + GITHUB_USER;

    Promise.all([
      fetch(base).then(function (r) { if (!r.ok) throw new Error('user ' + r.status); return r.json(); }),
      fetch(base + '/repos?per_page=100&sort=updated').then(function (r) { if (!r.ok) throw new Error('repos ' + r.status); return r.json(); })
    ]).then(function (res) {
      writeGhCache(res[0], res[1]);
      renderGitHub(res[0], res[1]);
    }).catch(function () {
      if (cached) renderGitHub(cached.user, cached.repos); else githubFail();
    });
  }

  /* ---------- Projects & skills managed from the admin panel ----------
     The static HTML stays as the fallback: it is only replaced when the API answers. */
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var ICON_BASE = 'https://cdn.jsdelivr.net/gh/devicons/devicon/icons/';
  var ICON_RE = /^[a-z0-9._-]+\/[a-z0-9._-]+\.svg$/;
  var SPRITE_RE = /^sprite:(i-[a-z]+)$/;
  var SKILL_CATS = [
    ['frontend', 'Frontend Development', ''], ['backend', 'Backend Development', ''], ['database', 'Database & Storage', ''],
    ['tools', 'Development Tools', 'dash-card--wide'], ['ai', 'AI & Modern Development', 'dash-card--wide']
  ];
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }
  function isHttp(u) { return typeof u === 'string' && /^https?:\/\//i.test(u); }
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  function extLink(href, label) {
    var a = el('a', 'link');
    a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.appendChild(document.createTextNode(label + ' '));
    var arrow = el('span', null, '\u2197'); arrow.setAttribute('aria-hidden', 'true');
    a.appendChild(arrow);
    return a;
  }

  function renderProjects(items) {
    var wrap = document.querySelector('#projects .projects');
    if (!wrap) return;
    if (!items.length) { wrap.replaceChildren(el('p', 'section__sub', 'New projects are on the way.')); return; }
    var frag = document.createDocumentFragment();
    items.forEach(function (p, i) {
      var art = el('article', 'project reveal is-visible');
      var top = el('div', 'project__top');
      top.appendChild(el('span', 'project__num', pad(i + 1)));
      top.appendChild(el('span', 'badge ' + (p.status === 'live' ? 'badge--live' : 'badge--wip'), p.status === 'live' ? 'Live' : 'In Development'));
      art.appendChild(top);
      if (p.category) art.appendChild(el('p', 'project__cat', p.category));
      art.appendChild(el('h3', 'project__name', p.name));
      if (p.description) art.appendChild(el('p', 'project__desc', p.description));
      if (p.tags && p.tags.length) {
        var ul = el('ul', 'tags');
        p.tags.forEach(function (t) { ul.appendChild(el('li', null, t)); });
        art.appendChild(ul);
      }
      var links = el('div', 'project__links');
      var repo = isHttp(p.repo_url) ? extLink(p.repo_url, 'Repository') : el('span', 'link-soon', 'Repository \u00B7 Coming Soon');
      if (isHttp(p.live_url)) { links.appendChild(extLink(p.live_url, 'Visit Website')); links.appendChild(repo); }
      else { links.appendChild(repo); if (p.status !== 'live') links.appendChild(el('span', 'link-soon', 'Live Demo \u00B7 Coming Soon')); }
      art.appendChild(links);
      frag.appendChild(art);
    });
    wrap.replaceChildren(frag);
  }

  function renderSkills(items) {
    var dash = document.querySelector('#skills .dash');
    if (!dash) return;
    var frag = document.createDocumentFragment();
    var n = 0;
    SKILL_CATS.forEach(function (c) {
      var list = items.filter(function (s) { return s.category === c[0]; });
      if (!list.length) return;
      n++;
      var card = el('article', 'dash-card reveal is-visible' + (c[2] ? ' ' + c[2] : ''));
      var head = el('header', 'dash-card__head');
      head.appendChild(el('span', 'dash-card__num', pad(n)));
      head.appendChild(el('h3', null, c[1]));
      card.appendChild(head);
      var ul = el('ul', 'tech-grid' + (c[0] === 'ai' ? ' tech-grid--ai' : ''));
      list.forEach(function (s) {
        var li = el('li', 'tech');
        var m = SPRITE_RE.exec(s.icon || '');
        if (s.icon && ICON_RE.test(s.icon) && s.icon.indexOf('..') === -1) {
          var img = document.createElement('img');
          if (s.invert) img.className = 'invert';
          img.src = ICON_BASE + s.icon; img.alt = ''; img.loading = 'lazy';
          li.appendChild(img);
        } else if (m) {
          var svg = document.createElementNS(SVG_NS, 'svg');
          svg.setAttribute('class', 'tech__svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
          var use = document.createElementNS(SVG_NS, 'use');
          use.setAttribute('href', '#' + m[1]);
          svg.appendChild(use);
          li.appendChild(svg);
        }
        li.appendChild(el('span', null, s.name));
        ul.appendChild(li);
      });
      card.appendChild(ul);
      frag.appendChild(card);
    });
    dash.replaceChildren(frag);
  }

  function loadManagedContent() {
    if (!('fetch' in window)) return;
    function get(path, render) {
      fetch(API_BASE + path, { headers: { Accept: 'application/json' } })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) { if (d && d.ok && Array.isArray(d.items)) render(d.items); })
        .catch(function () { /* keep the static HTML */ });
    }
    get('/api/projects', renderProjects);
    get('/api/skills', renderSkills);
  }
  loadManagedContent();

  // Fetch lazily when the section approaches the viewport
  var ghSection = document.getElementById('github');
  if (ghSection && 'IntersectionObserver' in window) {
    var gio = new IntersectionObserver(function (entries) {
      if (entries[0].isIntersecting) { gio.disconnect(); loadGitHub(); }
    }, { rootMargin: '300px 0px' });
    gio.observe(ghSection);
  } else {
    loadGitHub();
  }
})();

/* ---------- Newsletter form (talks to the Express backend, which stores emails in Supabase) ---------- */
(function () {
  'use strict';

  // Same-origin when the Express server serves the site.
  // If the site is hosted elsewhere, use the full backend URL and add that
  // site's origin to ALLOWED_ORIGINS in backend/.env.
  var NEWSLETTER_ENDPOINT = window.PORTFOLIO_API_BASE + '/api/newsletter/subscribe';

  var form = document.getElementById('newsletterForm');
  if (!form) return;

  var input = document.getElementById('nlEmail');
  var status = document.getElementById('nlStatus');
  var button = form.querySelector('button[type="submit"]');
  var emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function say(msg, type) {
    status.textContent = msg;
    status.className = 'newsletter__status' + (type ? ' is-' + type : '');
  }

  input.addEventListener('input', function () {
    input.classList.remove('is-invalid');
    say('');
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (form.elements._gotcha && form.elements._gotcha.value) return;

    var email = input.value.trim();
    if (!emailRe.test(email)) {
      input.classList.add('is-invalid');
      say('Please enter a valid email address.', 'error');
      input.focus();
      return;
    }

    button.disabled = true;
    say('Subscribing…');

    fetch(NEWSLETTER_ENDPOINT, {
      method: 'POST',
      headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email })
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (res.ok && data.ok) {
          form.reset();
          say('Thanks for subscribing!', 'success');
        } else if (res.status === 429) {
          say('Too many attempts. Please try again later.', 'error');
        } else if (res.status === 400) {
          input.classList.add('is-invalid');
          say(data.error || 'Please enter a valid email address.', 'error');
        } else {
          say('Signup is unavailable right now. Please try again later.', 'error');
        }
      });
    }).catch(function () {
      say('Could not reach the server. Please try again later.', 'error');
    }).then(function () {
      button.disabled = false;
    });
  });
})();

/* ---------- Contact form (email + subject + message -> Express backend -> Supabase) ---------- */
(function () {
  'use strict';

  // Same-origin when the Express server serves the site.
  // If the site is hosted elsewhere, use the full backend URL and add that
  // site's origin to ALLOWED_ORIGINS in backend/.env.
  var CONTACT_ENDPOINT = window.PORTFOLIO_API_BASE + '/api/contact';

  var form = document.getElementById('contactForm');
  if (!form) return;

  var fields = {
    email: document.getElementById('cfEmail'),
    subject: document.getElementById('cfSubject'),
    message: document.getElementById('cfMessage')
  };
  var errEls = {
    email: document.getElementById('cfEmailErr'),
    subject: document.getElementById('cfSubjectErr'),
    message: document.getElementById('cfMessageErr')
  };
  var count = document.getElementById('cfCount');
  var status = document.getElementById('cfStatus');
  var button = form.querySelector('button[type="submit"]');
  var emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function setError(name, msg) {
    var wrap = fields[name].closest('.field');
    wrap.classList.toggle('is-invalid', !!msg);
    errEls[name].textContent = msg || '';
    if (msg) fields[name].setAttribute('aria-invalid', 'true');
    else fields[name].removeAttribute('aria-invalid');
  }

  function say(msg, type) {
    status.textContent = msg;
    status.className = 'cform__status' + (type ? ' is-' + type : '');
  }

  function check() {
    var v = {
      email: fields.email.value.trim(),
      subject: fields.subject.value.trim(),
      message: fields.message.value.trim()
    };
    var errors = {};
    if (!emailRe.test(v.email) || v.email.length > 254) errors.email = 'Please enter a valid email address.';
    if (v.subject.length < 3 || v.subject.length > 120) errors.subject = 'Subject must be 3-120 characters.';
    if (v.message.length < 10 || v.message.length > 2000) errors.message = 'Message must be 10-2000 characters.';
    return { values: v, errors: errors };
  }

  Object.keys(fields).forEach(function (name) {
    fields[name].addEventListener('input', function () { setError(name, ''); say(''); });
  });
  fields.message.addEventListener('input', function () {
    count.textContent = fields.message.value.length + ' / 2000';
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (form.elements._gotcha && form.elements._gotcha.value) return;

    var result = check();
    var names = Object.keys(fields);
    names.forEach(function (n) { setError(n, result.errors[n] || ''); });
    var firstBad = names.filter(function (n) { return result.errors[n]; })[0];
    if (firstBad) { fields[firstBad].focus(); return; }

    button.disabled = true;
    say('Sending…');

    fetch(CONTACT_ENDPOINT, {
      method: 'POST',
      headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(result.values)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (res.ok && data.ok) {
          form.reset();
          count.textContent = '0 / 2000';
          say("Message sent. Thank you, I'll get back to you soon!", 'success');
        } else if (res.status === 400 && data.errors) {
          names.forEach(function (n) { setError(n, data.errors[n] || ''); });
          say('Please fix the highlighted fields.', 'error');
        } else if (res.status === 429) {
          say('Too many messages. Please try again later.', 'error');
        } else {
          say('Sending is unavailable right now. Please try again later.', 'error');
        }
      });
    }).catch(function () {
      say('Could not reach the server. Please try again later.', 'error');
    }).then(function () {
      button.disabled = false;
    });
  });
})();
