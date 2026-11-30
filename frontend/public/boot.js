// Starts the sign-in check as soon as the page opens, while the app's code is still downloading.
// The app picks up this request instead of making its own, which saves a full trip to the server.
(function () {
  if (!/^\/(login|forgot-password|reset-password|privacy|terms)(\/|$)/.test(location.pathname)) {
    window.__bajogoSession = fetch('/api/v1/auth/session', {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-BAJOGO-Client': 'web' },
    }).then(function (response) {
      return response.ok ? response.json() : null;
    }).catch(function () {
      return null;
    });
  }
})();
