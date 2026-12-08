// Vérifie que CHAQUE bouton des e-mails mène à une page qui existe.
//
// Les gabarits d'e-mails vivent dans le service notification et ne portent qu'un CHEMIN (« /reset »,
// « /verify-email?token={token} ») : la base de l'URL vient de la configuration. Rien, dans le backend, ne
// peut savoir si ce chemin correspond à une route du site — et un bouton mort dans un e-mail de sécurité ne
// se voit qu'au moment où quelqu'un en a besoin. D'où ce contrôle, ici, où les routes sont déclarées.
//
//   node scripts/check-mail-links.mjs
//
// Le backoffice a ses propres routes (cta_base = 'backoffice') : elles sont contrôlées de la même façon.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const migrations = join(root, "backend/services/notification/internal/adapters/postgres/migrations");

/** Routes déclarées par le site (react-router, dans App.jsx). */
function siteRoutes() {
  const src = readFileSync(join(root, "frontend/src/App.jsx"), "utf8");
  return [...src.matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1]);
}

/** Routes du backoffice (Next.js : un dossier par segment sous src/app). */
function backofficeRoutes(dir = join(root, "backoffice/src/app"), prefix = "") {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name.startsWith(".")) continue;
    // Les segments entre parenthèses sont des GROUPES : ils n'apparaissent pas dans l'URL.
    const seg = e.name.startsWith("(") ? prefix : `${prefix}/${e.name}`;
    if (existsSync(join(dir, e.name, "page.jsx")) || existsSync(join(dir, e.name, "page.tsx")) || existsSync(join(dir, e.name, "page.js"))) {
      out.push(seg || "/");
    }
    out.push(...backofficeRoutes(join(dir, e.name), seg));
  }
  return out;
}

/** Chemins et bases cités par les gabarits, lus dans les migrations de contenu. */
function templateLinks() {
  const links = new Map(); // chemin -> { base, keys:Set }
  for (const f of readdirSync(migrations).sort()) {
    if (!f.endsWith(".sql")) continue;
    for (const line of readFileSync(join(migrations, f), "utf8").split("\n")) {
      const row = line.trim().match(/^\('([^']+)',\s*'([a-z]{2})'.*?,\s*'((?:\/[^']*)?)',\s*'(site|backoffice)',/);
      if (!row) continue;
      const [, key, , path, base] = row;
      if (!path) continue; // pas de bouton
      if (!links.has(path)) links.set(path, { base, keys: new Set() });
      links.get(path).keys.add(key);
    }
  }
  return links;
}

/** Un chemin correspond-il à une route ? L'ancre et la requête ne font pas partie de la route. */
function matches(path, routes) {
  const clean = path.split("#")[0].split("?")[0];
  return routes.some((r) => r === clean || (r.includes(":") && new RegExp("^" + r.replace(/:[^/]+/g, "[^/]+") + "$").test(clean)));
}

const site = siteRoutes();
const backoffice = backofficeRoutes();
const links = templateLinks();
if (links.size === 0) {
  console.error("aucun lien trouvé dans les migrations de contenu : le format a changé, ce contrôle ne vérifie plus rien");
  process.exit(1);
}

let bad = 0;
for (const [path, { base, keys }] of [...links].sort()) {
  const routes = base === "backoffice" ? backoffice : site;
  if (matches(path, routes)) {
    console.log(`  ok   ${base.padEnd(10)} ${path}`);
    continue;
  }
  bad++;
  console.error(`  MORT ${base.padEnd(10)} ${path}   (gabarits : ${[...keys].join(", ")})`);
}
if (bad) {
  console.error(`\n${bad} lien(s) d'e-mail ne mènent à aucune page. Corrigez le chemin dans une migration du`);
  console.error("service notification, ou ajoutez la route manquante.");
  process.exit(1);
}
console.log(`\n${links.size} lien(s) d'e-mail vérifiés : ${site.length} routes du site, ${backoffice.length} du backoffice.`);
