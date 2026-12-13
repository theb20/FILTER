import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'

// CSP injectée uniquement au build : en développement, Vite/React Refresh
// injectent des scripts inline. Idéalement, la CSP est aussi posée en
// en-tête HTTP par l'hébergeur (une balise meta ne couvre pas frame-ancestors).
// En production le site (Firebase) et l'API (VITE_API_URL) sont sur deux origines distinctes : connect-src doit
// autoriser l'origine de l'API, sinon le navigateur bloque tous les appels (connexion, catalogue, réglages…).
const buildCsp = (apiUrl) => {
  let apiOrigin = ''
  if (apiUrl) {
    try {
      apiOrigin = new URL(apiUrl).origin
    } catch {
      throw new Error(`VITE_API_URL invalide : ${apiUrl}`)
    }
  }
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'", // styles inline : index.html + attributs style React
    "img-src 'self' data: https:",
    "media-src 'self'",
    "font-src 'self' data:",
    `connect-src 'self'${apiOrigin ? ` ${apiOrigin}` : ''}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')
}

const cspPlugin = () => {
  let csp = ''
  return {
    name: 'inject-csp',
    apply: 'build',
    configResolved(config) {
      csp = buildCsp(config.env.VITE_API_URL)
    },
    transformIndexHtml(html) {
      return html.replace(
        '</title>',
        `</title>\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`,
      )
    },
  }
}

// GARDE-FOU. L'hébergeur réécrit TOUTE adresse non pré-rendue vers /app.html (voir firebase.json) : sans ce
// fichier, le site entier répond « Page Not Found », seule l'accueil survit. `npm run build:seo` le produit via
// scripts/prerender.mjs, mais un simple `npm run build` ne le produisait pas — un déploiement fait avec cette
// commande partait donc cassé. Ce greffon l'écrit à la fin de chaque build : au pire le site perd le pré-rendu
// (les en-têtes de partage et le référencement), jamais ses pages.
const appShellPlugin = () => {
  let outDir = 'dist'
  return {
    name: 'write-app-shell',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      const index = path.join(outDir, 'index.html')
      if (fs.existsSync(index)) fs.copyFileSync(index, path.join(outDir, 'app.html'))
    },
  }
}

export default defineConfig({
  plugins: [
    react({
      babel: {
        plugins: [['babel-plugin-react-compiler']],
      },
    }),
    cspPlugin(),
    appShellPlugin(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    host: '0.0.0.0', // développement : pas d'exposition sur le réseau local
    port: 5173,
    open: false,
    strictPort: true, // port fixe : il figure dans la liste blanche CORS/CSRF du gateway
    // Même origine que le site : pas de CORS, et le cookie de session (SameSite=Strict) reste attaché.
    proxy: { '/v1': { target: process.env.API_URL ?? 'http://127.0.0.1:8080', changeOrigin: false } },
  },
  // Aperçu du build (utilisé par le pré-rendu, scripts/prerender.mjs) : même relais vers l'API que le serveur de
  // développement. Sans lui, les fiches produit ne trouvaient pas leur produit et n'étaient jamais pré-rendues.
  preview: {
    proxy: { '/v1': { target: process.env.PRERENDER_API ?? process.env.API_URL ?? 'http://127.0.0.1:8080', changeOrigin: false } },
  },
})
