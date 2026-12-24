/* Service worker du site (PWA) : installation sur l'écran d'accueil, chargement rapide et page hors connexion.
 *
 * Règles :
 * - l'API (autre origine, et tout /v1) n'est JAMAIS mise en cache : prix, stocks, session et devis restent en direct ;
 * - pages : réseau d'abord ; hors connexion, la coquille de l'application prend le relais ;
 * - fichiers /assets/* (noms à empreinte, immuables) : cache d'abord ;
 * - images et icônes du site : cache puis mise à jour en arrière-plan.
 * Changer VERSION purge les anciens caches à l'activation.
 */
const VERSION = "v1";
const SHELL = `ff-shell-${VERSION}`;
const ASSETS = `ff-assets-${VERSION}`;
const MEDIA = `ff-media-${VERSION}`;
const SHELL_URL = "/app"; // coquille de l'application (app.html servi en adresse propre par Firebase)
const PRECACHE = [SHELL_URL, "/img/logo/site.webmanifest", "/img/logo/web-app-manifest-192x192.png", "/apple-touch-icon.png"];
const MEDIA_MAX = 120;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  const keep = new Set([SHELL, ASSETS, MEDIA]);
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("ff-") && !keep.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i += 1) await cache.delete(keys[i]);
}

// Pages : jamais mises en cache sous leur adresse (certaines portent un code à usage unique, ex. /oauth/callback).
// Seule la coquille /app est gardée, rafraîchie au plus une fois par heure, pour servir de secours hors connexion.
let shellRefreshedAt = 0;
async function refreshShell() {
  if (Date.now() - shellRefreshedAt < 3600_000) return;
  shellRefreshedAt = Date.now();
  try {
    const res = await fetch(SHELL_URL, { cache: "no-cache" });
    if (res.ok) await (await caches.open(SHELL)).put(SHELL_URL, res);
  } catch {
    // hors connexion : on garde la copie existante
  }
}

async function networkFirstPage(request, event) {
  try {
    const res = await fetch(request);
    event.waitUntil(refreshShell());
    return res;
  } catch {
    return (await caches.match(SHELL_URL)) || Response.error();
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

async function staleWhileRevalidate(request, event) {
  const cache = await caches.open(MEDIA);
  const hit = await cache.match(request);
  const update = fetch(request)
    .then((res) => {
      if (res.ok) cache.put(request, res.clone()).then(() => trim(MEDIA, MEDIA_MAX));
      return res;
    })
    .catch(() => hit);
  if (hit) {
    event.waitUntil(update);
    return hit;
  }
  return update;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  // Autres origines (API, Google, images externes) et API relayée : le navigateur s'en occupe, sans cache.
  if (url.origin !== self.location.origin || url.pathname.startsWith("/v1/")) return;
  if (url.pathname === "/sw.js") return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request, event));
  } else if (url.pathname.startsWith("/assets/")) {
    event.respondWith(cacheFirst(request));
  } else if (/\.(png|jpe?g|webp|svg|ico|gif|webmanifest|woff2?)$/i.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request, event));
  }
});
