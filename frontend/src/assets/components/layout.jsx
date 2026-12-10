import { lazy, Suspense } from "react";
import { Outlet, useLocation } from "react-router-dom";
import TopBar from "./TopBar.jsx";
import Header from "./header.jsx";
import CategoryBar from "./CategoryBar.jsx";
import GeoBanner from "./GeoBanner.jsx";
import Newsletter from "./Newsletter.jsx";
import Footer from "./Footer.jsx";
import Cookie from "./Cookie.jsx";
import MotionProvider from "../animation/MotionProvider.jsx";
import GuideProvider from "../guide/GuideProvider.jsx";
import Popup from "./Popup.jsx";

// Bande « À la une » : chargée à la demande, uniquement sur les pages du blog.
const FeaturedBar = lazy(() => import("./blog/FeaturedBar.jsx"));

// Pages plein écran sans header ni pied de page (connexion/inscription).
const NO_HEADER = ["/sign", "/reset", "/oauth/callback", "/web/:id", "/verify-email", "/confirm-email-change", "/404"];

// Espace client : on garde l'en-tête de navigation (logo, recherche, panier, menu du compte) et on retire tout
// le décor de boutique — bandeau promotionnel, barre des catégories, bandeau régional, newsletter et pied de page.
// Ces pages servent à gérer son compte, pas à parcourir le catalogue : le reste n'est que du bruit.
const ACCOUNT_PAGES = ["/profil", "/secure-account", "/paiement/retour"];

export default function Layout() {
  const { pathname } = useLocation();
  const showHeader = !NO_HEADER.includes(pathname);
  const isAccount = ACCOUNT_PAGES.includes(pathname);
  const isBlog = pathname === "/blog" || pathname.startsWith("/blog/");

  return (
    <MotionProvider>
    <GuideProvider>
    <div className="min-h-screen bg-page">
      {showHeader && (
        <>
          {isBlog && <Suspense fallback={null}><FeaturedBar /></Suspense>}
          {/* En-tête en trois étages : bande utilitaire (défile), puis bandeau de marque et
              bande bleue (recherche, catégories, raccourcis) qui restent collés en haut. 
          {!isAccount && <TopBar />}*/}
          <div className="sticky top-0 z-[1000]">
            <Header />
           {/* {!isAccount && <CategoryBar />}*/}
          </div>
          {/* {!isAccount && <GeoBanner />}*/}
        </>
      )}

      <main>
        <Outlet />
      </main>

      
      {showHeader && !isAccount && (
        <>
          
          <Newsletter />
          <Footer />
        </>
      )}
      <Popup />
      <Cookie />
    </div>
    </GuideProvider>
    </MotionProvider>
  );
}
