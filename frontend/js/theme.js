// Applies the saved (or system) colour theme before the page paints, so there is no flash.
(function () {
  var t = null;
  try { t = localStorage.getItem('ss_theme'); } catch (e) { /* storage unavailable */ }
  if (t !== 'light' && t !== 'dark') t = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', t);
})();
