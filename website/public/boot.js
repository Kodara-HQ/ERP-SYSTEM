// Starts loading the site's data as soon as the page opens, while the site's code is still downloading.
// The site uses these requests instead of making its own, which saves a full trip to the server.
(function () {
  // The website admin loads its own data.
  if (location.pathname.indexOf('/admin') === 0) return;
  var paths = ['/v1/public/website/bootstrap'];
  if (location.pathname === '/') paths.push('/v1/public/website/home');
  var prefetch = {};
  paths.forEach(function (path) {
    prefetch[path] = fetch('/api' + path).then(function (response) {
      return response.ok ? response.json() : null;
    }).catch(function () {
      return null;
    });
  });
  window.__bajogoPrefetch = prefetch;
})();
