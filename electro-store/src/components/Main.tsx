import { Ticket } from "lucide-react";
import { brands, bestSellers, latestDeals, images, type Product } from "../data";
import { ShopNow, Eyebrow, SectionTitle, ProductCard, Stars, Badge, money } from "./ui";

export const Hero = () => (
  <div className="relative h-[330px] overflow-hidden rounded-md bg-soft">
    <img src={images.hero} alt="" className="absolute inset-y-0 right-0 h-full w-[60%] object-cover" />
    <div className="relative flex h-full flex-col justify-center pl-12">
      <span className="w-fit rounded-full bg-logo px-2.5 py-1 text-[9px] font-bold uppercase">Weekend Discount</span>
      <h1 className="mt-4 text-[34px] font-light leading-tight">Enhance Your<br /><strong className="font-bold">Entertainment</strong></h1>
      <p className="mt-4 text-sm">Last call for up to <span className="text-2xl font-bold text-price">%20</span> off!</p>
      <div className="mt-5"><ShopNow /></div>
    </div>
    <div className="absolute bottom-4 left-1/2 flex gap-1.5">
      <span className="size-2 rounded-full bg-ink" /><span className="size-2 rounded-full bg-gray-300" />
    </div>
  </div>
);

export const BrandStrip = () => (
  <div className="grid grid-cols-6 items-center border-b border-line py-8">
    {brands.map(b => <span key={b} className="text-center text-xl font-semibold tracking-wide text-gray-400 grayscale hover:text-gray-600">{b}</span>)}
  </div>
);

const SmallPromo = ({ title, img }: { title: string; img: string }) => (
  <div className="relative flex h-[150px] items-center overflow-hidden rounded-md bg-soft p-5">
    <img src={img} alt="" className="absolute bottom-0 right-0 h-full w-1/2 object-contain" />
    <div className="relative">
      <Eyebrow>Weekend Discount</Eyebrow>
      <h3 className="mt-1 text-lg font-bold">{title}</h3>
      <p className="mb-3 text-[11px] text-muted">Don't miss the last opportunity.</p>
      <ShopNow />
    </div>
  </div>
);

export const PromoPair = () => (
  <div className="grid grid-cols-2 gap-5">
    <SmallPromo title="Home Speaker" img={images.speaker} />
    <SmallPromo title="New Smartphones" img={images.smartphones} />
  </div>
);

export const BestSellers = () => (
  <section>
    <SectionTitle title="Best Sellers" />
    <div className="grid grid-cols-4 divide-x divide-line rounded-md border border-line">
      {bestSellers.map(p => <ProductCard key={p.id} p={p} />)}
    </div>
  </section>
);

export const WideBanner = () => (
  <div className="relative flex h-[145px] items-center overflow-hidden rounded-md bg-soft px-8">
    <img src={images.headphone} alt="" className="absolute right-0 top-0 h-full w-[45%] object-cover" />
    <div className="relative">
      <Eyebrow>Weekend Discount</Eyebrow>
      <h3 className="mt-1 text-xl font-bold">Momentum 3 Headphone</h3>
      <p className="mb-3 text-[11px] text-muted">Don't miss the last opportunity.</p>
      <ShopNow />
    </div>
  </div>
);

const DealCard = ({ p }: { p: Product }) => {
  const pct = Math.round(((p.sold ?? 0) / ((p.sold ?? 0) + (p.available ?? 0))) * 100);
  return (
    <div className="flex gap-5 rounded-md border border-line p-5">
      <div className="relative w-[120px] shrink-0">
        <div className="absolute left-0 top-0">{p.badge && <Badge b={p.badge} />}</div>
        <img src={p.image} alt={p.name} className="aspect-square w-full object-contain" />
      </div>
      <div className="flex-1">
        <h3 className="text-[12px] font-medium leading-snug">{p.name}</h3>
        <div className="mt-1.5"><Stars value={p.rating} count={p.reviews} /></div>
        <div className="mt-2"><span className="text-lg font-semibold text-price">{money(p.price)}</span> <span className="text-[11px] text-muted line-through">{money(p.oldPrice)}</span></div>
        <div className="mt-2 h-1.5 rounded-full bg-gray-100"><div className="h-full rounded-full bg-logo" style={{ width: `${pct}%` }} /></div>
        <div className="mt-1.5 flex justify-between text-[10px] text-muted">
          <span>Available: <b className="text-ink">{p.available}</b></span><span>Sold: <b className="text-ink">{p.sold}</b></span>
        </div>
      </div>
    </div>
  );
};

export const LatestDeals = () => (
  <section>
    <SectionTitle title="Latest Deals" />
    <div className="grid grid-cols-2 gap-5">{latestDeals.map(p => <DealCard key={p.id} p={p} />)}</div>
  </section>
);

export const CouponBanner = () => (
  <div className="flex h-[60px] items-center justify-between rounded-md bg-navy px-6 text-white">
    <div><div className="text-[13px] font-semibold">Super discount for your first purchase</div><div className="text-[10px] text-gray-400">Use discount code in checkout page.</div></div>
    <div className="flex items-center gap-2 text-sm font-bold"><Ticket className="size-4" />FREE25BAC</div>
  </div>
);
