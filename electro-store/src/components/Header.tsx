import { ChevronDown, Search, User, Heart, ShoppingBag, Menu, Home, Store, Smartphone, Headphones, Percent } from "lucide-react";

export const TopBar = () => (
  <div className="border-b border-line text-[11px] text-muted">
    <div className="mx-auto flex h-8 max-w-[1200px] items-center justify-between px-4">
      <nav className="flex gap-4">{["About Us", "My account", "Featured Products", "Wishlist"].map(l => <a key={l} href="#" className="hover:text-ink">{l}</a>)}</nav>
      <div className="flex items-center gap-4">
        <a href="#">Order Tracking</a>
        <span className="flex items-center gap-1">English <ChevronDown className="size-3" /></span>
        <span className="flex items-center gap-1">USD <ChevronDown className="size-3" /></span>
      </div>
    </div>
  </div>
);

export const Header = () => (
  <header className="mx-auto flex h-[72px] max-w-[1200px] items-center gap-8 px-4">
    <a href="#" className="flex items-center gap-1.5 text-[26px] font-extrabold tracking-tight">
      <span className="size-6 rounded-full bg-logo [clip-path:polygon(0_0,100%_0,100%_45%,0_100%)]" />voltix<sup className="text-xs">®</sup>
    </a>
    <div className="flex h-11 flex-1 items-center rounded-md border-2 border-line bg-soft pl-3">
      <button className="flex items-center gap-1 border-r border-line pr-3 text-xs font-medium">All <ChevronDown className="size-3" /></button>
      <Search className="ml-3 size-4 text-muted" />
      <input placeholder="Search your favorite product..." className="h-full flex-1 bg-transparent px-2 text-sm outline-none" />
      <button className="h-full rounded-r bg-brand px-6 text-xs font-semibold text-white">Search</button>
    </div>
    <div className="flex items-center gap-6">
      <div className="flex items-center gap-2"><User className="size-5" /><div className="leading-tight"><div className="text-[10px] text-muted">Sign In</div><div className="text-xs font-semibold">Account</div></div></div>
      <div className="relative"><Heart className="size-5" /><span className="absolute -right-2 -top-1.5 grid size-4 place-items-center rounded-full bg-logo text-[9px] font-bold">0</span></div>
      <div className="flex items-center gap-2">
        <div className="relative"><ShoppingBag className="size-5" /><span className="absolute -right-2 -top-1.5 grid size-4 place-items-center rounded-full bg-logo text-[9px] font-bold">0</span></div>
        <div className="leading-tight"><div className="text-[10px] text-muted">Total</div><div className="text-xs font-semibold">$0.00</div></div>
      </div>
    </div>
  </header>
);

export const NavBar = () => (
  <div className="border-b border-line">
    <div className="mx-auto flex h-11 max-w-[1200px] items-center gap-6 px-4">
      <button className="flex w-[240px] items-center justify-between rounded-t-md border border-b-0 border-line px-3 py-2.5 text-xs font-semibold">
        <span className="flex items-center gap-2"><Menu className="size-4" /> All Departments</span><ChevronDown className="size-3" />
      </button>
      <nav className="flex flex-1 items-center gap-6 text-xs font-medium">
        <a className="flex items-center gap-1 text-brand"><Home className="size-3.5 hidden" />Home <ChevronDown className="size-3" /></a>
        <a className="flex items-center gap-1"><Store className="size-3.5 hidden" />Shop <ChevronDown className="size-3" /></a>
        <a className="flex items-center gap-1.5"><Smartphone className="size-4" />Cell Phones</a>
        <a className="flex items-center gap-1.5"><Headphones className="size-4" />Headphones</a>
        <a>Blog</a><a>Contact</a>
      </nav>
      <div className="flex items-center gap-2">
        <span className="grid size-5 place-items-center rounded-full bg-price text-white"><Percent className="size-3" /></span>
        <div className="leading-tight"><div className="text-[9px] text-muted">Only this weekend</div><div className="text-xs font-semibold">Super Discount</div></div>
        <ChevronDown className="size-3" />
      </div>
    </div>
  </div>
);
