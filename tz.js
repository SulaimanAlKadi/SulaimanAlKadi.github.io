(function () {
  var zone = '';
  try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) {}
  if (zone !== 'Asia/Riyadh') return;
  function replacePage() {
    document.documentElement.innerHTML =
      '<head><title>Not available</title><meta name="viewport" content="width=device-width, initial-scale=1"></head>' +
      '<body style="margin:0;padding:20vh 1.5rem;text-align:center;font:1rem/1.6 sans-serif;color:#444;background:#fff">' +
      '<p>This page is not available.</p></body>';
  }
  if (window.stop) window.stop();
  replacePage();
  document.addEventListener('DOMContentLoaded', replacePage);
})();
