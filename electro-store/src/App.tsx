import { TopBar, Header, NavBar } from "./components/Header";
import { CategoryMenu, FeatureList, VerticalPromo, DealOfWeek } from "./components/Sidebar";
import { Hero, BrandStrip, PromoPair, BestSellers, WideBanner, LatestDeals, CouponBanner } from "./components/Main";
import { SectionTitle } from "./components/ui";

export default function App() {
  return (
    <>
      <TopBar /><Header /><NavBar />
      <main className="mx-auto max-w-[1200px] px-4">
        {/* Bloc 1 : menu catégories + hero */}
        <div className="grid grid-cols-[240px_1fr] gap-6">
          <CategoryMenu />
          <div className="pt-4"><Hero /></div>
        </div>
        <BrandStrip />
        {/* Bloc 2 : colonne gauche + contenu */}
        <div className="mt-6 grid grid-cols-[240px_1fr] gap-6 pb-16">
          <aside className="space-y-6"><FeatureList /><VerticalPromo /><DealOfWeek /></aside>
          <div className="space-y-8">
            <PromoPair /><BestSellers /><WideBanner /><LatestDeals /><CouponBanner />
            <SectionTitle title="Smartphones & Accessories" />
          </div>
        </div>
      </main>
    </>
  );
}
