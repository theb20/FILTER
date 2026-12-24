// Pré-rendu au build des pages PUBLIQUES et génération du sitemap (décision du 7 déc. 2026).
//
// Le site est une application monopage : sans pré-rendu, toutes les adresses renvoient le même HTML générique (même
// titre, même description, même aperçu de partage). Ce script, lancé APRÈS `vite build` :
//   1. garde le HTML vierge de l'application dans dist/app.html (servi pour toute adresse non pré-rendue) ;
//   2. ouvre chaque page publique dans Chromium, contre l'API réelle, et enregistre le HTML obtenu
//      (dist/index.html pour l'accueil, dist/<chemin>.html sinon : Firebase sert /brands depuis brands.html) ;
//   3. écrit dist/sitemap.xml (pages indexables uniquement) et dist/robots.txt.
// Une page qui se déclare « noindex » (produit retiré, page non publiée…) n'est ni pré-rendue ni listée.
//
// Usage : PRERENDER_API=https://… npm run build:seo   (API publique qui sert les données ; par défaut l'API locale)
//         SITE_URL=https://…                          (domaine public ; par défaut expertises-services-holding.com)
//         PRERENDER_DIST=…                            (dossier de build, si autre que dist/)
import { spawn } from "node:child_process";
import { copyFile, mkdir, writeFile, readFile, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = process.env.PRERENDER_DIST || join(ROOT, "dist"); // dossier de build (vite build --outDir)
const SITE_URL = (process.env.SITE_URL || process.env.VITE_SITE_URL || "https://expertises-services-holding.com").replace(/\/+$/, "");
const API = (process.env.PRERENDER_API || "http://127.0.0.1:8080").replace(/\/+$/, "");
const PORT = Number(process.env.PRERENDER_PORT || 4179);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const CONCURRENCY = 2;
const API_RETRIES = 3;
const TRANSIENT_API_STATUSES = new Set([429, 502, 503, 504]);
const prerenderApiCache = new Map();

const log = (...a) => console.log("[pré-rendu]", ...a);

function retryDelay(response, attempt) {
  const retryAfter = response.headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    const retryAt = Number.isFinite(seconds) ? Date.now() + seconds * 1000 : Date.parse(retryAfter);
    if (Number.isFinite(retryAt)) return Math.min(30_000, Math.max(0, retryAt - Date.now()));
  }
  return 500 * 2 ** attempt;
}

async function api(path) {
  for (let attempt = 0; attempt < API_RETRIES; attempt++) {
    let response;
    try {
      response = await fetch(`${API}/v1${path}`, { headers: { Accept: "application/json", "Accept-Language": "fr" } });
    } catch (error) {
      if (attempt === API_RETRIES - 1) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
      continue;
    }
    if (!response.ok) {
      const error = Object.assign(new Error(`${path} → ${response.status}`), { status: response.status });
      if (!TRANSIENT_API_STATUSES.has(response.status) || attempt === API_RETRIES - 1) throw error;
      await new Promise((resolve) => setTimeout(resolve, retryDelay(response, attempt)));
      continue;
    }
    return response.json();
  }
  throw new Error(`API indisponible après ${API_RETRIES} tentatives : ${path}`);
}
async function all(path) {
  const out = [];
  for (let page = 1; ; page++) {
    const sep = path.includes("?") ? "&" : "?";
    const r = await api(`${path}${sep}page=${page}&pageSize=100`);
    out.push(...(r.items ?? []));
    if (!r.page || page >= r.page.totalPages) return out;
  }
}
const flat = (tree, acc = []) => {
  for (const c of tree ?? []) {
    acc.push(c);
    flat(c.children, acc);
  }
  return acc;
};

/** Adresses publiques : `prerender` = page servie depuis un fichier HTML ; sinon listée au sitemap seulement
 * (pages à paramètres d'URL : leur contenu et leur canonique sont posés dans le navigateur). */
async function discoverRoutes() {
  const routes = [
    { path: "/", prerender: true, priority: "1.0" },
    { path: "/brands", prerender: true },
    { path: "/blog", prerender: true },
    { path: "/contact", prerender: true },
    { path: "/quote", prerender: true },
    { path: "/privacy", prerender: true },
    { path: "/category", prerender: false, priority: "0.9" },
  ];
  for (const slug of ["about", "terms", "refund"]) {
    try {
      await api(`/pages/${slug}`);
      routes.push({ path: `/${slug}`, prerender: true });
    } catch (e) {
      if (e.status !== 404) throw e; // page non publiée : non indexable, ignorée
    }
  }
  const [cats, brands, sectors, products, articles] = await Promise.all([
    api("/categories").catch(() => []),
    api("/brands").catch(() => []),
    api("/sectors").catch(() => []),
    all("/products").catch(() => []),
    api("/blog/articles").then((r) => (Array.isArray(r) ? r : r.items ?? [])).catch(() => []),
  ]);
  for (const c of flat(Array.isArray(cats) ? cats : cats.items)) routes.push({ path: `/category?cat=${encodeURIComponent(c.slug)}`, prerender: false });
  for (const b of Array.isArray(brands) ? brands : brands.items ?? []) routes.push({ path: `/category?brand=${encodeURIComponent(b.name)}`, prerender: false });
  for (const s of Array.isArray(sectors) ? sectors : sectors.items ?? []) routes.push({ path: `/category?sector=${encodeURIComponent(s.slug)}`, prerender: false });
  for (const p of products) if (p.slug) routes.push({ path: `/produit/${encodeURIComponent(p.slug)}`, prerender: true, priority: "0.8" });
  for (const a of articles) if (a.slug) routes.push({ path: `/blog/${encodeURIComponent(a.slug)}`, prerender: true, lastmod: (a.updatedAt || a.publishedAt || "").slice(0, 10) || undefined });
  return routes;
}

function startPreview() {
  const child = spawn("npx", ["vite", "preview", "--outDir", DIST, "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], {
    cwd: ROOT, env: { ...process.env, API_URL: API }, stdio: ["ignore", "pipe", "pipe"],
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("vite preview n'a pas démarré")), 30000);
    const onData = async () => {
      try {
        const r = await fetch(ORIGIN);
        if (r.ok) {
          clearTimeout(timer);
          resolve(child);
        }
      } catch { /* pas encore prêt */ }
    };
    child.stdout.on("data", onData);
    child.on("exit", (code) => reject(new Error(`vite preview arrêté (${code})`)));
  });
}

// L'accueil est écrit à part puis mis en place à la fin : pendant le rendu, la prévisualisation sert index.html à
// toutes les adresses (application monopage) et ne doit pas recevoir une page déjà pré-rendue.
const HOME_TMP = join(DIST, "__home.prerender.html");
const fileFor = (path) => (path === "/" ? HOME_TMP : join(DIST, `${decodeURIComponent(path.slice(1))}.html`));

async function render(browser, route) {
  const ctx = await browser.newContext({ locale: "fr-FR", reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });
  await ctx.route(`${ORIGIN}/v1/**`, async (intercepted) => {
    const request = intercepted.request();
    const requestHeaders = request.headers();
    if (request.method() !== "GET" || requestHeaders.authorization) {
      await intercepted.continue();
      return;
    }

    const cacheKey = `${request.url()}|${requestHeaders["accept-language"] ?? ""}`;
    const cached = prerenderApiCache.get(cacheKey);
    if (cached) {
      await intercepted.fulfill(cached);
      return;
    }

    const response = await intercepted.fetch();
    const body = await response.body();
    const headers = response.headers();
    const result = { status: response.status(), headers, body };
    if (response.ok() && !headers["set-cookie"]) prerenderApiCache.set(cacheKey, result);
    await intercepted.fulfill(result);
  });
  // Le bandeau de cookies et la langue enregistrée ne doivent pas figer dans le HTML : choix « nécessaires seulement ».
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem("ff_cookie_consent", JSON.stringify({ preferences: { necessary: true, analytics: false, marketing: false, functional: false }, consented: false, decisionDate: new Date().toISOString() }));
    } catch { /* aucun */ }
  });
  const page = await ctx.newPage();
  const errors = [];
  const productApiFailures = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (
      url.origin === ORIGIN &&
      /^\/v1\/products\/[^/]+$/.test(url.pathname) &&
      TRANSIENT_API_STATUSES.has(response.status())
    ) {
      productApiFailures.push({ path: url.pathname, status: response.status() });
    }
  });
  try {
    const res = await page.goto(ORIGIN + route.path, { waitUntil: "networkidle", timeout: 30000 });
    if (!res || !res.ok()) throw new Error(`HTTP ${res?.status()}`);
    await page.waitForFunction(() => document.getElementById("root")?.childElementCount > 0 && !document.querySelector('[role="status"]'), null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(250);
    const meta = await page.evaluate(() => ({
      robots: document.querySelector('meta[name="robots"]')?.getAttribute("content") ?? "",
      canonical: document.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? "",
      title: document.title,
      h1: document.querySelectorAll("h1").length,
    }));
    if (productApiFailures.length) {
      const failure = productApiFailures[0];
      return { ...route, skipped: `API ${failure.status} ${failure.path}` };
    }
    if (/noindex/.test(meta.robots)) return { ...route, skipped: "noindex", meta };
    if (errors.length) return { ...route, skipped: `erreur JS : ${errors[0]}`, meta };
    // Seul l'EN-TÊTE de la page est figé (titre, description, robots, canonique, aperçus de partage, données
    // structurées) ; le corps reste celui de l'application. Figer aussi le contenu a été mesuré nuisible : React le
    // remplace au démarrage par ses états de chargement, ce qui fait sauter la page (CLS 0,26 à 0,89 sur mobile).
    const head = await page.evaluate(() => {
      const pick = (sel) => [...document.head.querySelectorAll(sel)].map((n) => n.outerHTML);
      return {
        title: document.title,
        tags: [
          ...pick('meta[name="description"], meta[name="robots"], link[rel="canonical"], meta[property^="og:"], meta[property^="product:"], meta[name^="twitter:"]'),
          ...[...document.querySelectorAll('script[type="application/ld+json"]')].map((n) => `<script type="application/ld+json" data-prerender>${n.textContent}</script>`),
        ],
      };
    });
    const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const html = SHELL
      .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(head.title)}</title>`)
      .replace(/^\s*<(meta (name="(description|robots|twitter:[^"]+)"|property="og:[^"]+")|link rel="canonical")[^>]*>\s*$/gm, "")
      .replace("</head>", `    ${head.tags.join("\n    ")}\n  </head>`);
    const file = fileFor(route.path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, html);
    return { ...route, meta };
  } catch (e) {
    return { ...route, skipped: e.message };
  } finally {
    await ctx.close();
  }
}

let SHELL = ""; // HTML vierge de l'application (dist/app.html), base de chaque page pré-rendue

const xmlEscape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

async function main() {
  // 1. Le HTML vierge de l'application, servi pour toute adresse non pré-rendue (voir firebase.json).
  await copyFile(join(DIST, "index.html"), join(DIST, "app.html"));
  SHELL = await readFile(join(DIST, "app.html"), "utf8");
  const routes = await discoverRoutes();
  log(`${routes.length} adresses publiques (${routes.filter((r) => r.prerender).length} à pré-rendre) ; API ${API}`);

  const preview = await startPreview();
  const browser = await chromium.launch();
  const results = [];
  try {
    const queue = routes.filter((r) => r.prerender);
    await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
      for (let r = queue.shift(); r; r = queue.shift()) results.push(await render(browser, r));
    }));
  } finally {
    await browser.close();
    preview.kill();
  }

  const failedProductRequests = results.filter((r) => r.skipped?.startsWith("API "));
  if (failedProductRequests.length) {
    throw new Error(`${failedProductRequests.length} fiche(s) produit non pré-rendue(s) : l’API a renvoyé une erreur temporaire`);
  }

  if (results.some((r) => r.path === "/" && !r.skipped)) await rename(HOME_TMP, join(DIST, "index.html"));
  const skipped = results.filter((r) => r.skipped);
  for (const r of skipped) log(`ignorée : ${r.path} (${r.skipped})`);
  const indexable = routes.filter((r) => !r.prerender || results.some((x) => x.path === r.path && !x.skipped));

  // 3. sitemap.xml et robots.txt (domaine public, jamais l'adresse de build).
  const urls = indexable.map((r) => `  <url><loc>${xmlEscape(SITE_URL + r.path)}</loc>${r.lastmod ? `<lastmod>${r.lastmod}</lastmod>` : ""}</url>`);
  await writeFile(join(DIST, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`);
  const robots = (await readFile(join(ROOT, "public", "robots.txt"), "utf8")).replace(/^Sitemap:.*$/m, `Sitemap: ${SITE_URL}/sitemap.xml`);
  await writeFile(join(DIST, "robots.txt"), robots);

  log(`${results.length - skipped.length} pages pré-rendues, ${skipped.length} ignorées ; sitemap : ${indexable.length} adresses`);
  if (results.length - skipped.length === 0) process.exitCode = 1; // rien de pré-rendu : déploiement à ne pas faire
}

main().catch((e) => {
  console.error("[pré-rendu] échec :", e);
  process.exit(1);
});
