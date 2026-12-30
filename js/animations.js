/* ==========================================================
   animations.js — loader, typing effect, scroll reveal, cursor
   ========================================================== */
(function () {
  'use strict';

  var root = document.documentElement;
  root.classList.add('js');

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Loader ---------- */
  var loader = document.getElementById('loader');
  var loaderStart = Date.now();

  function hideLoader() {
    if (!loader || loader.classList.contains('is-done')) return;
    var wait = Math.max(0, 900 - (Date.now() - loaderStart));
    setTimeout(function () {
      loader.classList.add('is-done');
      document.body.classList.add('is-loaded');
    }, reduceMotion ? 0 : wait);
  }
  if (document.readyState === 'complete') hideLoader();
  else window.addEventListener('load', hideLoader);
  setTimeout(hideLoader, 3500); // failsafe if a slow external asset delays "load"

  /* ---------- Typing effect ---------- */
  var typingEl = document.getElementById('typing');
  if (typingEl) {
    var phrases = [];
    try { phrases = JSON.parse(typingEl.getAttribute('data-phrases')) || []; } catch (e) { phrases = []; }

    if (phrases.length && !reduceMotion) {
      var pi = 0, ci = 0, deleting = false;
      var tick = function () {
        var full = phrases[pi];
        ci += deleting ? -1 : 1;
        typingEl.textContent = full.slice(0, ci);

        var delay = deleting ? 28 : 62;
        if (!deleting && ci === full.length) { deleting = true; delay = 1700; }
        else if (deleting && ci === 0) { deleting = false; pi = (pi + 1) % phrases.length; delay = 380; }
        setTimeout(tick, delay);
      };
      typingEl.textContent = '';
      setTimeout(tick, 1100);
    } else if (phrases.length) {
      typingEl.textContent = phrases[0];
    }
  }

  /* ---------- Scroll reveal ---------- */
  var revealEls = Array.prototype.slice.call(document.querySelectorAll('.reveal'));

  // Stagger siblings inside grids / lists
  ['.dash', '.projects', '.roadmap', '.hero__content', '.gh'].forEach(function (sel) {
    var parent = document.querySelector(sel);
    if (!parent) return;
    Array.prototype.forEach.call(parent.querySelectorAll('.reveal'), function (el, i) {
      el.style.setProperty('--d', (i * 0.08).toFixed(2) + 's');
    });
  });

  if (!('IntersectionObserver' in window) || reduceMotion) {
    revealEls.forEach(function (el) { el.classList.add('is-visible'); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    revealEls.forEach(function (el) { io.observe(el); });
  }

  /* ---------- Custom cursor (desktop with fine pointer only) ---------- */
  var cursor = document.getElementById('cursor');
  var finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  if (cursor && finePointer && !reduceMotion) {
    var x = 0, y = 0, tx = 0, ty = 0, running = false;

    var loop = function () {
      x += (tx - x) * 0.22;
      y += (ty - y) * 0.22;
      cursor.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) translate(-50%,-50%)';
      if (Math.abs(tx - x) > 0.1 || Math.abs(ty - y) > 0.1) requestAnimationFrame(loop);
      else running = false;
    };

    window.addEventListener('mousemove', function (e) {
      tx = e.clientX; ty = e.clientY;
      cursor.classList.add('is-active');
      if (!running) { running = true; requestAnimationFrame(loop); }
    }, { passive: true });

    document.addEventListener('mouseleave', function () { cursor.classList.remove('is-active'); });

    document.addEventListener('mouseover', function (e) {
      cursor.classList.toggle('is-hover', !!e.target.closest('a, button, .tech, .project'));
    });
  } else if (cursor) {
    cursor.style.display = 'none';
  }
})();
