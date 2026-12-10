import * as Icons from "lucide-react";
import { Heart, Star, ShoppingCart } from "lucide-react";
import type { Product } from "../data";

export const Icon = ({ name, className = "size-4" }: { name: string; className?: string }) => {
  const C = (Icons as unknown as Record<string, React.ComponentType<{ className?: string }>>)[name] ?? Icons.Circle;
  return <C className={className} />;
};

export const money = (n: number) => `$${n.toFixed(2)}`;

export const ShopNow = () => (
  <button className="rounded-full bg-brand px-4 py-1.5 text-[11px] font-semibold text-white hover:bg-brand-dark">Shop Now</button>
);

export const Eyebrow = ({ children }: { children: React.ReactNode }) => (
  <span className="text-[9px] font-semibold uppercase tracking-wider text-brand">{children}</span>
);

export const Stars = ({ value, count }: { value: number; count: number }) => (
  <div className="flex items-center gap-1">
    {Array.from({ length: 5 }).map((_, i) => (
      <Star key={i} className={`size-3 ${i < value ? "fill-star text-star" : "fill-gray-200 text-gray-200"}`} />
    ))}
    <span className="ml-1 text-[11px] text-muted">{count}</span>
  </div>
);

export const Badge = ({ b }: { b: NonNullable<Product["badge"]> }) => (
  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold text-white ${b.tone === "top" ? "bg-ok" : "bg-price"}`}>{b.label}</span>
);

export const SectionTitle = ({ title }: { title: string }) => (
  <div className="mb-4 flex items-center justify-between">
    <h2 className="text-[15px] font-semibold">{title}</h2>
    <a href="#" className="text-[11px] font-medium text-brand">View All →</a>
  </div>
);

export const ProductCard = ({ p }: { p: Product }) => (
  <div className="group relative flex flex-col p-3">
    <div className="absolute left-3 top-3 z-10">{p.badge && <Badge b={p.badge} />}</div>
    <div className="absolute right-3 top-3 z-10 flex flex-col items-center gap-1.5">
      <Heart className="size-4 text-gray-500 hover:text-price" />
      <Star className="size-3.5 fill-star text-star" />
    </div>
    <img src={p.image} alt={p.name} className="mx-auto aspect-square w-full object-contain transition group-hover:scale-105" />
    <h3 className="mt-3 line-clamp-2 text-[12px] font-medium leading-snug">{p.name}</h3>
    <div className="mt-1.5"><Stars value={p.rating} count={p.reviews} /></div>
    <div className="mt-2 flex items-end justify-between">
      <div>
        <div className="text-[11px] text-muted line-through">{money(p.oldPrice)}</div>
        <div className="text-lg font-semibold text-price">{money(p.price)}</div>
      </div>
      <button className="grid size-8 place-items-center rounded-full text-ok hover:bg-green-50"><ShoppingCart className="size-4" /></button>
    </div>
    <div className="mt-1 text-[11px] text-muted">{p.delivery}</div>
    {p.stockNote && <div className="text-[11px] text-price">{p.stockNote}</div>}
  </div>
);
