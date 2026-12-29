(function () {
  var zone = '';
  try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) {}
  if (zone !== 'Asia/Riyadh') return;
  window.goatcounter = { path: 'blocked' + location.pathname, title: 'Not available' };
  // <plaintext> turns the rest of the page into inert hidden text
  document.write(
    '<title>Not available</title>' +
    '<meta name="viewport" content="width=device-width, initial-scale=1"></head>' +
    '<body style="margin:0;padding:20vh 1.5rem;text-align:center;font:1rem/1.6 sans-serif;color:#444;background:#fff">' +
    '<p>This page is not available.</p>' +
    '<script data-goatcounter="https://salkadi.goatcounter.com/count" async src="https://gc.zgo.at/count.js"><\/script>' +
    '<plaintext hidden style="display:none">');
  document.addEventListener('DOMContentLoaded', function () {
    var rest = document.querySelector('plaintext');
    if (rest) rest.remove();
  });
})();
