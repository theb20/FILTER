"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { GuideButton } from "@/components/guide/guide-button";
import { NotificationCenter, NotificationRealtime, useNotifications } from "@/components/ui/notifications";
import {
  BadgePercent, Bell, Boxes, Building2, CalendarDays, ChevronLeft, ChevronRight, ClipboardList, FileText, Factory, FolderTree, HelpCircle,
  KeyRound, Landmark, LayoutDashboard, LogOut, Mail, Menu, Newspaper, Package, ReceiptText, Repeat, Search, Settings,
  ShieldCheck, Star, Tags, Truck, UserCog, UserRound, Users, Wallet, X, Banknote, BookMarked, BookOpen, Scale, TrendingUp, Warehouse,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard, notifications: Bell, customers: Users, companies: Building2, products: Package, categories: FolderTree, brands: Tags,
  sectors: Factory, staff: UserCog, roles: KeyRound, audit: ClipboardList, settings: Settings, account: UserRound, attributes: Boxes,
  finance: Landmark, ledger: BookOpen, scale: Scale, approvals: ShieldCheck, calendar: CalendarDays, accounts: BookMarked, wallet: Wallet, bank: Banknote, forecast: TrendingUp, recurring: Repeat, shipping: Truck, promo: BadgePercent, pages: FileText, faq: HelpCircle, articles: Newspaper, mail: Mail, reviews: Star, quotes: ReceiptText, search: Search, stock: Warehouse,
};

export type NavItem = { href: string; label: string; icon: string };
export type NavGroup = { title: string; items: NavItem[] };

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
const REDIRECT_SUCCESS: Record<string, string> = {
  created: "Élément créé.", updated: "Modifications enregistrées.", moved: "Élément déplacé.", deleted: "Élément supprimé.",
  published: "Élément publié.", unpublished: "Publication retirée.", invited: "Invitation envoyée.",
  quota: "Budget enregistré.", enabled: "Source activée.", disabled: "Source désactivée.",
  "raw-on": "Stockage des résultats bruts autorisé.", "raw-off": "Stockage des résultats bruts interdit.",
  suspended: "Compte suspendu.", reactivated: "Compte réactivé.", "attr-created": "Attribut créé.",
  "attr-updated": "Attribut modifié.", "attr-deleted": "Attribut supprimé.", posted: "Écriture comptabilisée.",
  reversal: "Contrepassation créée.", closed: "Période clôturée.", requested: "Demande envoyée.",
  approved: "Demande approuvée.", rejected: "Demande rejetée.", entry: "Écriture créée.",
  "entry-cancelled": "Écriture annulée.", payment: "Paiement enregistré.", attached: "Pièce jointe ajoutée.",
  detached: "Pièce jointe retirée.", matched: "Rapprochement enregistré.", unmatched: "Rapprochement retiré.",
  unblocked: "Adresse débloquée.", absent: "Aucune adresse bloquée à retirer.",
};

export function AdminShell({ groups, user, org, logout, children }: {
  groups: NavGroup[]; user: { name: string; roles: string[] }; org: string; logout: () => Promise<void>; children: React.ReactNode;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { notify } = useNotifications();
  const handledRedirect = useRef<string | null>(null);
  const successCode = searchParams.get("ok");
  // Le tiroir est « ouvert pour la page où il a été ouvert » : naviguer le referme sans effet de bord.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const open = openAt === pathname;
  const setOpen = (v: boolean) => setOpenAt(v ? pathname : null);
  const flat = groups.flatMap((g) => g.items);
  const matches = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  // Entrée la plus spécifique : « /finance » ne doit pas rester actif sur « /finance/entries ».
  const current = flat.filter((i) => matches(i.href)).sort((a, b) => b.href.length - a.href.length)[0];
  const isActive = (href: string) => current?.href === href;

  useEffect(() => {
    if (!successCode) {
      handledRedirect.current = null;
      return;
    }
    const key = `${pathname}:${successCode}`;
    if (handledRedirect.current === key) return;
    handledRedirect.current = key;
    notify(REDIRECT_SUCCESS[successCode] ?? "Opération effectuée avec succès.", "success");
  }, [pathname, successCode, notify]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenAt(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const sidebar = (compact: boolean, showToggle: boolean) => (
    <div className="flex h-full flex-col border-r border-line bg-white text-night">
      <div className={`flex h-16 shrink-0 items-center border-b border-line ${compact ? "justify-center px-2" : "justify-between gap-2 px-4"}`}>
        <div className={`flex min-w-0 items-center ${compact ? "" : "gap-3"}`}>
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-blue-50 text-blue-700"><Building2 className="h-5 w-5" aria-hidden /></span>
          {!compact && <div className="min-w-0 leading-tight">
            <p className="truncate text-sm font-semibold">Expertises Services Holding</p>
            <p className="mt-0.5 text-xs text-slate">Espace d’administration</p>
          </div>}
        </div>
        {showToggle && <button
          type="button"
          onClick={() => setCollapsed((value) => !value)}
          aria-label={collapsed ? "Développer la navigation" : "Réduire la navigation"}
          aria-expanded={!collapsed}
          title={collapsed ? "Développer la navigation" : "Réduire la navigation"}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-slate transition-colors hover:bg-slate-100 hover:text-night"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" aria-hidden /> : <ChevronLeft className="h-4 w-4" aria-hidden />}
        </button>}
      </div>
      <nav aria-label="Navigation principale" data-guide="nav" className={`flex-1 space-y-5 overflow-y-auto py-4 ${compact ? "px-2" : "px-3"}`}>
        {groups.map((g) => (
          <div key={g.title} className="min-w-0">
            <p className={`px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate/70 ${compact ? "sr-only" : ""}`}>{g.title}</p>
            {compact && <div className="mx-2 mb-2 border-t border-line" aria-hidden />}
            <ul className="space-y-0.5">
              {g.items.map((n) => {
                const Icon = ICONS[n.icon] ?? LayoutDashboard;
                const active = isActive(n.href);
                return (
                  <li key={n.href}>
                    <Link
                      href={n.href}
                      aria-current={active ? "page" : undefined}
                      title={n.label}
                      aria-label={compact ? n.label : undefined}
                      className={`group relative flex min-h-9 items-center rounded-md text-[13px] transition-colors ${compact ? "justify-center px-0" : "gap-3 px-3"} ${active ? "bg-blue-50 font-medium text-blue-700" : "text-slate hover:bg-slate-50 hover:text-night"}`}
                    >
                      {active && <span className="absolute -left-2 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-r bg-action" aria-hidden />}
                      <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? "text-blue-700" : "text-slate/80 group-hover:text-night"}`} aria-hidden />
                      {!compact && <span className="truncate">{n.label}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="shrink-0 border-t border-line p-3">
        <div className={`flex items-center rounded-md py-2 ${compact ? "justify-center px-0" : "gap-3 px-2"}`}>
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-blue-100 text-sm font-semibold text-blue-800" aria-hidden>{initials(user.name)}</span>
          {!compact && <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-sm font-medium text-night">{user.name}</p>
            <p className="truncate text-xs text-slate">{user.roles.join(", ") || "—"}</p>
          </div>}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen">
      <a href="#contenu" className="sr-only z-[100] rounded-md bg-action px-3 py-2 font-medium text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Aller au contenu</a>

      {/* Barre latérale fixe (desktop) */}
      <aside className={`fixed inset-y-0 left-0 z-30 hidden transition-[width] duration-150 lg:block ${collapsed ? "w-[72px]" : "w-64"}`}>{sidebar(collapsed, true)}</aside>

      {/* Tiroir (mobile) */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Fermer le menu" className="absolute inset-0 bg-slate-900/35" onClick={() => setOpen(false)} />
          <aside className="relative h-full w-72 max-w-[85vw] shadow-xl">
            {sidebar(false, false)}
            <button type="button" onClick={() => setOpen(false)} aria-label="Fermer le menu" className="absolute right-3 top-4 rounded-lg p-1.5 text-white/70 hover:bg-white/10 hover:text-white"><X className="h-5 w-5" /></button>
          </aside>
        </div>
      )}

      <div className={`flex min-h-screen flex-col transition-[padding] duration-150 ${collapsed ? "lg:pl-[72px]" : "lg:pl-64"}`}>
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-white px-4 lg:px-7">
          <button type="button" onClick={() => setOpen(true)} aria-label="Ouvrir le menu" aria-expanded={open} className="grid h-9 w-9 place-items-center rounded-md text-slate hover:bg-slate-100 hover:text-night lg:hidden"><Menu className="h-5 w-5" /></button>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-sm font-semibold text-night">{current?.label ?? "Espace d’administration"}</p>
            <p className="truncate text-xs text-slate">{org}</p>
          </div>
          <form action="/search" method="get" role="search" className="relative hidden w-56 shrink-0 lg:block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate/60" aria-hidden />
            <input name="q" type="search" aria-label="Rechercher partout dans le back-office" placeholder="Rechercher partout…" maxLength={120} className="h-9 w-full rounded-md border border-line bg-page pl-9 pr-3 text-sm text-night placeholder:text-slate/60 focus:border-action focus:bg-white focus:outline-none focus:ring-2 focus:ring-action/15" />
          </form>
          <Link href="/search" aria-label="Rechercher partout" title="Rechercher partout" className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-slate transition-colors hover:bg-slate-100 hover:text-night lg:hidden">
            <Search className="h-5 w-5" aria-hidden />
          </Link>
          <NotificationRealtime />
          <NotificationCenter />
          <div className="hidden items-center gap-3 text-sm sm:flex">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-blue-100 text-xs font-semibold text-blue-800" aria-hidden>{initials(user.name)}</span>
            <span className="max-w-[12rem] truncate text-sm font-medium text-night">{user.name}</span>
          </div>
          <GuideButton />
          <form action={logout}>
            <button type="submit" className="inline-flex h-9 items-center gap-2 rounded-md border border-line bg-white px-3 text-sm font-medium text-slate transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-night">
              <LogOut className="h-4 w-4" aria-hidden /><span className="hidden sm:inline">Déconnexion</span>
              <span className="sr-only sm:hidden">Déconnexion</span>
            </button>
          </form>
        </header>
        <main id="contenu" className="mx-auto w-full max-w-[1600px] flex-1 p-4 sm:p-6 lg:px-8 lg:py-7">{children}</main>
        <footer className="border-t border-line bg-white px-6 py-3 text-center text-xs text-slate">© {new Date().getFullYear()} Expertises Services Holding · Espace réservé au personnel</footer>
      </div>
    </div>
  );
}
