import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/** Sammelt alle Dateien unter dir, außer sw.js selbst. */
function listFiles(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'sw.js') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) listFiles(p, acc);
    else acc.push(p);
  }
  return acc;
}

function toAssetUrl(outDir, file) {
  return './' + relative(outDir, file).split('\\').join('/');
}

function renderSw(version, assets) {
  const list = JSON.stringify(assets, null, 2);
  return `/* Soap Shop Service Worker – Cache ${version}
 * Neue Builds bekommen eine neue Versions-ID (Hash aller Dist-Dateien).
 * Beim Aktivieren werden alte Caches gelöscht; sw.js selbst wird nicht
 * gecacht, damit ein frisches Deploy nicht auf einem alten Stand hängen bleibt.
 */
const VERSION = ${JSON.stringify(version)};
const CACHE = 'soap-shop-' + VERSION;
const ASSETS = ${list};

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(ASSETS);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/sw.js')) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (req.mode === 'navigate') {
      try {
        const fresh = await fetch(req);
        if (fresh && fresh.ok) {
          cache.put('./index.html', fresh.clone());
          return fresh;
        }
      } catch { /* offline: aus dem Cache */ }
      const cached = await cache.match('./index.html') || await cache.match(req, { ignoreSearch: true });
      if (cached) return cached;
      return Response.error();
    }

    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(req);
      return res;
    } catch {
      return Response.error();
    }
  })());
});
`;
}

/**
 * Schreibt nach dem Vite-Build ein versioniertes sw.js in dist/,
 * das alle Build-Assets (JS, CSS, Three-Chunk, Texturen, Fonts, Icons) precacht.
 */
export function pwaSwPlugin() {
  let outDir = 'dist';
  return {
    name: 'soap-pwa-sw',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle: {
      sequential: true,
      order: 'post',
      handler() {
        const files = listFiles(outDir).sort();
        if (!files.length) return;
        const hash = createHash('sha256');
        for (const f of files) {
          hash.update(toAssetUrl(outDir, f));
          hash.update(readFileSync(f));
        }
        const version = hash.digest('hex').slice(0, 12);
        const assets = files.map((f) => toAssetUrl(outDir, f));
        // index.html steht schon in der Liste (Vite schreibt sie nach public-Copy).
        writeFileSync(join(outDir, 'sw.js'), renderSw(version, assets));
        console.log(`PWA sw.js  cache soap-shop-${version}  (${assets.length} Dateien)`);
      },
    },
  };
}
