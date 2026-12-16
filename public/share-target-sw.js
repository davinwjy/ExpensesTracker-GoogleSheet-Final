/*
 * Web Share Target handler, loaded into the generated service worker via workbox.importScripts.
 * When an image is shared to the installed PWA (Android "Share" menu), the browser POSTs it to
 * ./share-target. We keep the file in Cache Storage and open the app at ./?shared=1, where
 * src/lib/launchActions.ts picks it up and the Add Expense modal scans it.
 */
(function () {
  var CACHE_NAME = 'wealthtrack-share';
  var CACHE_KEY = 'shared-image';

  self.addEventListener('fetch', function (event) {
    var request = event.request;
    if (request.method !== 'POST') return;
    var url = new URL(request.url);
    if (!url.pathname.endsWith('/share-target')) return;

    event.respondWith(
      (async function () {
        var appUrl = new URL('./?shared=1', self.registration.scope).toString();
        try {
          var form = await request.formData();
          var file = form.get('image');
          if (file && typeof file !== 'string' && file.size > 0) {
            var cache = await caches.open(CACHE_NAME);
            await cache.put(
              CACHE_KEY,
              new Response(file, { headers: { 'Content-Type': file.type || 'image/jpeg' } })
            );
          }
        } catch (err) {
          // Open the app anyway; the scanner will simply start empty.
        }
        return Response.redirect(appUrl, 303);
      })()
    );
  });
})();
