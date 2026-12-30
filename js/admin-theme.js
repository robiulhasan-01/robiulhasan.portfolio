/* Applies the saved admin theme before first paint (separate file: the CSP blocks inline scripts). */
(function () {
  try {
    var t = localStorage.getItem('admin_theme');
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
  } catch (e) { /* storage unavailable: keep the default dark theme */ }
})();
