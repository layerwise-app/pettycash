/**
 * Lets the app open without a connection. It keeps 2 things: the built files
 * under /assets/, whose names change with their content, and the empty page
 * around the dashboard. Never an answer from the server, a receipt, or
 * anything else about a company.
 */
const box = 'petty-cash-1';
const shell = '/dashboard/sheet';
const most = 150;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(box)
      .then(async (cache) => {
        const page = await fetch(shell, { credentials: 'omit' });
        if (!page.ok || page.redirected) return;
        const files = (await page.clone().text()).match(/\/assets\/[\w.-]+/g) ?? [];
        await cache.put(shell, page);
        await cache.addAll([...new Set(files)]);
      })
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n !== box).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

const isAsset = (url) => url.origin === location.origin && url.pathname.startsWith('/assets/');

async function keep(request, response) {
  if (!response.ok || response.redirected) return;
  const cache = await caches.open(box);
  await cache.put(request, response);
  const all = await cache.keys();
  const old = all.filter((r) => new URL(r.url).pathname !== shell).slice(0, Math.max(0, all.length - most));
  await Promise.all(old.map((r) => cache.delete(r)));
}

self.addEventListener('message', (event) => {
  if (!Array.isArray(event.data)) return;
  event.waitUntil(
    caches.open(box).then((cache) =>
      Promise.all(
        event.data
          .filter((url) => typeof url === 'string' && isAsset(new URL(url, location.origin)))
          .map(async (url) => (await cache.match(url)) || cache.add(url).catch(() => undefined))
      )
    )
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (isAsset(url)) {
    event.respondWith(
      caches.match(request).then(
        (kept) =>
          kept ??
          fetch(request).then((fresh) => {
            event.waitUntil(keep(request, fresh.clone()));
            return fresh;
          })
      )
    );
    return;
  }
  if (request.mode === 'navigate' && url.origin === location.origin && url.pathname.startsWith('/dashboard'))
    event.respondWith(
      fetch(request).then(
        (fresh) => {
          event.waitUntil(keep(shell, fresh.clone()));
          return fresh;
        },
        async () => (await caches.match(shell)) ?? Response.error()
      )
    );
});
