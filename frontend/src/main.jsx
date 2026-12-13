import React, { StrictMode } from 'react'
import { BrowserRouter } from 'react-router-dom'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// Données structurées figées dans l'en-tête par le pré-rendu : l'application les reproduit elle-même (et les tient à
// jour en naviguant) ; on retire les copies statiques pour ne pas les déclarer deux fois.
document.querySelectorAll('script[type="application/ld+json"][data-prerender]').forEach((n) => n.remove())

// PWA : service worker en production seulement (en développement il gênerait le rechargement à chaud de Vite).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // sans service worker, le site fonctionne normalement (seuls l'installation et le hors-ligne manquent)
    })
  })
}

createRoot(document.getElementById('root')).render(
  
    <BrowserRouter>
      <StrictMode>
          <App />
      </StrictMode>
    </BrowserRouter>  
)
