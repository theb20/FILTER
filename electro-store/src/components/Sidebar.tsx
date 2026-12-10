import { ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { categories, features, dealOfWeek, images } from "../data";
import { money } from "./ui";
import { Icon, ShopNow, Eyebrow, Stars, Badge } from "./ui";
import { Heart, Star } from "lucide-react";

export const CategoryMenu = () => (
  <ul className="rounded-b-md border border-t-0 border-line py-1">
    {categories.map(c => (
      <li key={c.name} className="flex cursor-pointer items-center justify-between px-3 py-2 text-[12px] hover:text-brand">
        <span className="flex items-center gap-3"><Icon name={c.icon} className="size-4 text-gray-600" />{c.name}</span>
        {"sub" in c && c.sub && <ChevronRight className="size-3 text-muted" />}
        {"badge" in c && c.badge && <span className="rounded-full bg-price px-2 py-0.5 text-[9px] font-bold text-white">{c.badge}</span>}
      </li>
    ))}
  </ul>
);

export const FeatureList = () => (
  <div className="rounded-md border border-line px-4">
    {features.map((f, i) => (
      <div key={f.title} className={`flex gap-3 py-4 ${i ? "border-t border-line" : ""}`}>
        <Icon name={f.icon} className="size-6 shrink-0 text-gray-600" />
        <div><div className="text-[12px] font-medium">{f.title}</div><p className="mt-1 text-[11px] leading-snug text-muted">{f.text}</p></div>
      </div>
    ))}
  </div>
);

export const VerticalPromo = () => (
  <div className="overflow-hidden rounded-md bg-soft p-4 pb-0">
    <Eyebrow>Watch Discount</Eyebrow>
    <h3 className="mt-1 text-lg font-bold">New Phone 11</h3>
    <p className="mb-3 text-[11px] text-muted">Don't miss the last opportunity.</p>
    <ShopNow />
    <img src={images.phone11} alt="" className="mt-3 w-full object-contain" />
  </div>
);

const pad = (n: number) => String(n).padStart(2, "0");
function useCountdown(seconds: number) {
  const [s, setS] = useState(seconds);
  useEffect(() => { const t = setInterval(() => setS(v => Math.max(0, v - 1)), 1000); return () => clearInterval(t); }, []);
  return [Math.floor(s / 86400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60].map(pad);
}

export const DealOfWeek = () => {
  const p = dealOfWeek; const t = useCountdown(21 * 86400 + 9 * 3600 + 13 * 60 + 53);
  return (
    <div>
      <h3 className="mb-3 text-[13px] font-medium">Deals of the week!</h3>
      <div className="relative rounded-md border border-line p-4 text-center">
        <div className="absolute left-4 top-4">{p.badge && <Badge b={p.badge} />}</div>
        <div className="absolute right-4 top-4 flex flex-col items-center gap-1.5"><Heart className="size-4 text-gray-500" /><Star className="size-3.5 fill-star text-star" /></div>
        <img src={p.image} alt={p.name} className="mx-auto aspect-square w-4/5 object-contain" />
        <h4 className="mt-2 text-[12px] font-medium text-brand">{p.name}</h4>
        <div className="mt-2 flex justify-center"><Stars value={p.rating} count={p.reviews} /></div>
        <div className="mt-2"><span className="text-lg font-semibold text-price">{money(p.price)}</span> <span className="text-[11px] text-muted line-through">{money(p.oldPrice)}</span></div>
        <div className="mt-1 text-[11px] text-muted">{p.delivery}</div>
        <div className="mt-4 flex justify-center gap-2 border-t border-line pt-4">
          {t.map((v, i) => <span key={i} className="grid h-8 w-8 place-items-center rounded bg-soft text-xs font-semibold">{v}</span>)}
        </div>
        <p className="mt-2 text-[10px] text-muted">Remains until the end of the offer</p>
      </div>
    </div>
  );
};
