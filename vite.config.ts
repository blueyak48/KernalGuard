import crypto from 'node:crypto';
import { defineConfig, type Plugin } from 'vite';

function buildServiceWorkerSource(version: string, precacheUrls: string[]): string {
  const serializedList = JSON.stringify(precacheUrls, null, 2);
  return `/* Auto-generated Kernel Guard PWA Service Worker (${version}) */
const SHELL_CACHE = 'kernel-guard-shell-${version}';
const AUDIO_CACHE = 'kernel-guard-audio-v2';
const PRECACHE_URLS = ${serializedList};
const audioCacheInFlight = new Set();

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE_URLS))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (k) =>
                (k.startsWith('kernel-guard-shell-') && k !== SHELL_CACHE) ||
                (k.startsWith('kernel-guard-audio-') && k !== AUDIO_CACHE)
            )
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

async function respondWithRangeFromCache(request, cachedResponse) {
  const rangeHeader = request.headers.get('range');
  if (!rangeHeader) return cachedResponse;

  const buffer = await cachedResponse.arrayBuffer();
  const total = buffer.byteLength;
  const match = /bytes=(\\d*)-(\\d*)/.exec(rangeHeader);
  if (!match) {
    return new Response(buffer, {
      status: 200,
      headers: {
        'Content-Type': cachedResponse.headers.get('Content-Type') || 'audio/mp4',
        'Content-Length': String(total),
        'Accept-Ranges': 'bytes',
      },
    });
  }

  const start = match[1] ? parseInt(match[1], 10) : 0;
  const end = match[2] ? Math.min(total - 1, parseInt(match[2], 10)) : total - 1;
  if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': 'bytes */' + total },
    });
  }

  const sliced = buffer.slice(start, end + 1);
  return new Response(sliced, {
    status: 206,
    statusText: 'Partial Content',
    headers: {
      'Content-Type': cachedResponse.headers.get('Content-Type') || 'audio/mp4',
      'Content-Range': 'bytes ' + start + '-' + end + '/' + total,
      'Content-Length': String(sliced.byteLength),
      'Accept-Ranges': 'bytes',
    },
  });
}

async function handleAudioRequest(request, event) {
  const cache = await caches.open(AUDIO_CACHE);
  const canonicalUrl = request.url;
  const canonicalReq = new Request(canonicalUrl, { method: 'GET' });
  const cached = await cache.match(canonicalReq);
  if (cached && cached.status === 200) {
    try {
      return await respondWithRangeFromCache(request, cached);
    } catch {
      // Fall through to live network if cached slicing ever fails
    }
  }

  const networkResponse = await fetch(request);
  if (networkResponse.ok && networkResponse.status === 200) {
    event.waitUntil(cache.put(canonicalReq, networkResponse.clone()).catch(() => undefined));
  } else if (networkResponse.status === 206 && !audioCacheInFlight.has(canonicalUrl)) {
    // Deduplicated single background fetch to cache full 200 audio entry for future offline playback
    audioCacheInFlight.add(canonicalUrl);
    event.waitUntil(
      fetch(canonicalReq)
        .then((fullRes) => {
          if (fullRes.ok && fullRes.status === 200) {
            return cache.put(canonicalReq, fullRes);
          }
        })
        .catch(() => undefined)
        .finally(() => {
          audioCacheInFlight.delete(canonicalUrl);
        })
    );
  }
  return networkResponse;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // 1. Lazy Range-safe CacheFirst for soundtrack tracks (.m4a)
  if (url.pathname.includes('/audio/music/') || url.pathname.endsWith('.m4a')) {
    event.respondWith(
      handleAudioRequest(request, event).catch(() => new Response(null, { status: 503 }))
    );
    return;
  }

  // 2. NetworkFirst for HTML navigations so deployed updates appear immediately when online
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok && res.status === 200) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((c) => c.put('./index.html', copy));
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match('./index.html');
          return cached || caches.match('./');
        })
    );
    return;
  }

  // 3. CacheFirst with network fill for hashed JS/CSS bundles, manifest & icons
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((res) => {
        if (res.ok && res.status === 200) {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then((c) => c.put(request, copy));
        }
        return res;
      });
    })
  );
});
`;
}

function kernelGuardPwaSwPlugin(): Plugin {
  return {
    name: 'kernel-guard-pwa-sw',
    apply: 'build',
    generateBundle(_options, bundle) {
      const assets = new Set<string>([
        './',
        './index.html',
        './manifest.webmanifest',
        './icons/icon-192.png',
        './icons/icon-512.png',
        './icons/icon-512-maskable.png',
        './icons/apple-touch-icon.png',
      ]);

      const hash = crypto.createHash('sha256');
      for (const [fileName, chunk] of Object.entries(bundle)) {
        if (fileName.endsWith('.map')) continue;
        if (fileName.endsWith('.js') || fileName.endsWith('.css') || fileName.endsWith('.html')) {
          assets.add(`./${fileName}`);
          if (chunk.type === 'chunk') {
            hash.update(chunk.code);
          } else if (typeof chunk.source === 'string') {
            hash.update(chunk.source);
          } else {
            hash.update(chunk.source);
          }
        }
      }

      const version = hash.digest('hex').slice(0, 10);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: buildServiceWorkerSource(version, Array.from(assets).sort()),
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [kernelGuardPwaSwPlugin()],
  server: {
    port: 5173,
    strictPort: false,
    watch: {
      awaitWriteFinish: {
        stabilityThreshold: 400,
        pollInterval: 100,
      },
    },
  },
  build: {
    target: 'es2022',
    sourcemap: true,
  },
});
