import { useEffect, useId, useRef, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import Logo from "./Logo.jsx";
import {
  Menu,
  X,
  UserRound,
  ShoppingCart,
  LogOut,
  Globe,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Truck,
  Smartphone,
  MapPin,
  Ticket,
} from "lucide-react";

import { gsap, prefersReducedMotion } from "../animation/gsapSetup.js";
import LanguageSwitcher from "./LanguageSwitcher.jsx";
import SearchBar from "./SearchBar.jsx";
import { useI18n } from "../i18n/i18nContext.js";
import { useCartCount } from "../store/cartStore.js";
import { useAuth } from "../store/authStore.js";
import { useDeliveryLocationStore } from "../store/deliveryLocationStore.js";
import { fetchCategories, useAsync } from "../lib/catalog.js";

/*
  Police : la capture utilise une grotesque condensée type "Barlow".
  Ajoute dans index.html :
  <link href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600&display=swap" rel="stylesheet">
*/

const PROMOS = [
  { icon: ShieldCheck, label: "Qualité garantie" },
  { icon: Truck, label: "Livraison le jour même ou le lendemain" },
  { icon: ShieldCheck, label: "Retours gratuits sous 30 jours" },
  { icon: Truck, label: "Livraison offerte dès 99 €" },
];

// Utilisé tant que les catégories de l'API ne sont pas chargées
const FALLBACK_NAV = [
  { name: "Épicerie et Boissons", slug: "epicerie-et-boissons" },
  { name: "Tech, TV et Audio", slug: "tech-tv-et-audio" },
  { name: "Entretien et Hygiène", slug: "entretien-et-hygiene" },
  { name: "Électroménager", slug: "electromenager" },
  { name: "Beauté", slug: "beaute" },
  { name: "Maison et Jardin", slug: "maison-et-jardin" },
  { name: "Gaming", slug: "gaming" },
  { name: "Best of Asie", slug: "best-of-asie", highlight: true },
  { name: "Sport, Santé et Bien-être", slug: "sport-sante-et-bien-etre" },
  { name: "Mode", slug: "mode" },
  { name: "Animalerie", slug: "animalerie" },
];

export default function Header({ showCategoryNav = true }) {
  const { t, lang } = useI18n();

  const user = useAuth((a) => a.user);
  const authStatus = useAuth((a) => a.status);
  const logout = useAuth((a) => a.logout);
  const destination = useDeliveryLocationStore((s) => s.location);
  const saveDestination = useDeliveryLocationStore((s) => s.setLocation);

  const navigate = useNavigate();
  const count = useCartCount();

  const [menuOpen, setMenuOpen] = useState(false);
  const [catsOpen, setCatsOpen] = useState(false);
  const [categoryNavAtEnd, setCategoryNavAtEnd] = useState(false);
  const [categoryNavHasOverflow, setCategoryNavHasOverflow] = useState(false);
  const [promoIndex, setPromoIndex] = useState(0);
  const [locationOpen, setLocationOpen] = useState(false);
  const [locationCity, setLocationCity] = useState("");
  const [locationPostalCode, setLocationPostalCode] = useState("");
  const [locationError, setLocationError] = useState("");

  const tree =
    useAsync(() => fetchCategories().catch(() => []), [lang]).data ?? [];
  const navItems = tree.length
    ? tree.map((c) => ({
        name: c.name,
        slug: c.slug,
        highlight: /asie|asia/i.test(c.slug),
      }))
    : FALLBACK_NAV;
  const categoryNavKey = navItems.map(({ name, slug }) => `${slug}:${name}`).join("|");

  const headerRef = useRef(null);
  const menuRef = useRef(null);
  const categoryNavRef = useRef(null);
  const locationRef = useRef(null);
  const locationId = useId();

  // Apparition au chargement
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.from("[data-header]", {
        y: -12,
        rotationX: -75,
        transformPerspective: 900,
        transformOrigin: "50% 0%",
        opacity: 0,
        duration: 0.6,
        stagger: 0.07,
        ease: "power3.out",
      });
    }, headerRef);
    return () => ctx.revert();
  }, []);

  // Menu mobile
  useEffect(() => {
    if (!menuOpen || !menuRef.current || prefersReducedMotion()) return;
    gsap.fromTo(
      menuRef.current.querySelectorAll("li"),
      { x: -18, opacity: 0 },
      { x: 0, opacity: 1, duration: 0.35, stagger: 0.05, ease: "power3.out" }
    );
  }, [menuOpen]);

  useEffect(() => {
    if (!locationOpen) return undefined;
    const onDown = (e) => {
      if (!locationRef.current?.contains(e.target)) setLocationOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setLocationOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [locationOpen]);

  useEffect(() => {
    if (!showCategoryNav) return undefined;
    const element = categoryNavRef.current;
    if (!element) return undefined;

    const updatePosition = () => {
      setCategoryNavHasOverflow(element.scrollWidth > element.clientWidth + 1);
      setCategoryNavAtEnd(
        element.scrollLeft + element.clientWidth >= element.scrollWidth - 1
      );
    };

    updatePosition();
    element.addEventListener("scroll", updatePosition, { passive: true });
    window.addEventListener("resize", updatePosition);
    return () => {
      element.removeEventListener("scroll", updatePosition);
      window.removeEventListener("resize", updatePosition);
    };
  }, [categoryNavKey, showCategoryNav]);

  const closeMenu = () => setMenuOpen(false);
  const shift = (d) =>
    setPromoIndex((i) => (i + d + PROMOS.length) % PROMOS.length);
  const visiblePromos = [PROMOS[promoIndex], PROMOS[(promoIndex + 1) % PROMOS.length]];
  const shiftCategories = () => {
    const element = categoryNavRef.current;
    if (!element) return;
    const atEnd =
      element.scrollLeft + element.clientWidth >= element.scrollWidth - 1;
    element.scrollTo({
      left: atEnd ? 0 : element.scrollLeft + element.clientWidth,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  };
  const openLocationPicker = () => {
    setLocationCity(destination.city);
    setLocationPostalCode(destination.postalCode);
    setLocationError("");
    setLocationOpen((open) => !open);
  };
  const saveLocation = (e) => {
    e.preventDefault();
    if (!locationCity.trim() && !locationPostalCode.trim()) {
      setLocationError(t("header.delivery.error"));
      return;
    }
    saveDestination(locationCity, locationPostalCode);
    setLocationOpen(false);
  };

  const pill =
    "flex h-[52px] items-center gap-3 rounded-full bg-[#f1f2f6] px-5 text-[18px] font-medium text-[#14171f] transition hover:bg-[#e8eaf0]";

  return (
    <header
      ref={headerRef}
      className="relative z-[1000] w-full bg-white text-[#14171f]"
    >
      {/* 1. BARRE NOIRE */}
      <div
        data-header
        className="relative z-30 hidden h-[28px] items-center bg-[#14161a] px-6 text-[14px] font-medium text-white lg:flex xl:px-[7%]"
      >
        <div className="flex z-50 flex-1 items-center">
          <LanguageSwitcher tone="light" />
        </div>

        <div className="flex flex-[2] items-center justify-center gap-8">
          <button
            type="button"
            aria-label="Précédent"
            onClick={() => shift(-1)}
            className="p-1 text-white/90 hover:text-white"
          >
            <ChevronLeft size={12} />
          </button>
          {visiblePromos.map(({ icon: Icon, label }) => (
            <span key={label} className="flex text-[14px] items-center gap-2.5">
              <Icon size={10} strokeWidth={2} />
              {label}
            </span>
          ))}
          <button
            type="button"
            aria-label="Suivant"
            onClick={() => shift(1)}
            className="p-1 text-white/90 hover:text-white"
          >
            <ChevronRight size={12} />
          </button>
        </div>

        <div className="flex flex-1 items-center justify-end">
          <a href="#app" className="flex text-[14px] items-center gap-2.5 hover:underline">
            <Smartphone size={15} strokeWidth={1.6} />
            Téléchargez l’application
          </a>
        </div>
      </div>

      {/* 2. LIGNE PRINCIPALE */}
      <div
        data-header
        className="relative z-20 flex items-center gap-3 px-4 py-3 lg:gap-6 lg:px-6 lg:py-4 xl:px-[7%]"
      >
        {/* Burger mobile */}
        <button
          type="button"
          aria-label={menuOpen ? t("nav.closeMenu") : t("nav.openMenu")}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((v) => !v)}
          className="flex h-10 w-10 items-center justify-center lg:hidden"
        >
          {menuOpen ? <X size={22} /> : <Menu size={22} />}
        </button>

        {/* Logo : remplace par ton SVG */}
        <Logo className="shrink-0 text-[4px] font-semibold leading-none tracking-tight text-[#e0261c] " />

        {/* Bouton Catégories */}
        <div className="relative hidden lg:block">
          <button
            type="button"
            aria-expanded={catsOpen}
            onClick={() => setCatsOpen((v) => !v)}
            className={pill}
          >
            <Menu size={15} strokeWidth={2.2} />
            Catégories
          </button>

          {catsOpen && (
            <ul className="absolute left-0 top-full z-50 mt-2 max-h-[70vh] w-72 overflow-auto rounded-2xl border border-gray-200 bg-white py-2 shadow-xl">
              {navItems.map((c) => (
                <li key={c.slug}>
                  <Link
                    to={`/category?cat=${c.slug}`}
                    onClick={() => setCatsOpen(false)}
                    className="block px-5 py-2.5 text-[16px] hover:bg-gray-50"
                  >
                    {c.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Recherche : grande pilule, bouton noir rond à droite */}
        <div className="hidden min-w-0 flex-1 lg:block">
          <SearchBar
            id="header-search"
            guide="search"
            className="min-w-0 w-full"
            prefix={<Ticket size={20} strokeWidth={1.8} className="text-gray-500" />}
            buttonTone="dark"
            flipPlaceholder
          />
        </div>

        <div className="ml-auto flex items-center gap-2 lg:ml-0 lg:gap-4">
          {/* Livrer à */}
          <div ref={locationRef} className={`relative hidden ${showCategoryNav ? "xl:block" : "lg:block"}`}>
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={locationOpen}
              aria-controls={locationId}
              onClick={openLocationPicker}
              className="flex items-center gap-3 px-1 text-[14px] font-medium"
            >
              <MapPin size={17} strokeWidth={1.8} />
              {destination.postalCode || destination.city
                ? `${t("pd.delivery.shipTo")} ${destination.postalCode || destination.city}`
                : t("header.delivery.choose")}
            </button>

            {locationOpen && (
              <div
                id={locationId}
                role="dialog"
                aria-modal="false"
                aria-labelledby={`${locationId}-title`}
                className="absolute right-0 top-[calc(100%+12px)] z-[1400] w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-gray-200 bg-white p-5 text-night shadow-xl ring-1 ring-night/10"
              >
                <form onSubmit={saveLocation}>
                  <h2 id={`${locationId}-title`} className="text-base font-semibold">
                    {t("header.delivery.title")}
                  </h2>
                  <p className="mt-1 text-sm text-gray-600">{t("header.delivery.help")}</p>
                  <label htmlFor={`${locationId}-city`} className="mt-4 block text-sm font-medium">
                    {t("checkout.addr.city")}
                  </label>
                  <input
                    id={`${locationId}-city`}
                    value={locationCity}
                    onChange={(e) => setLocationCity(e.target.value)}
                    autoComplete="address-level2"
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                  />
                  <label htmlFor={`${locationId}-postal`} className="mt-3 block text-sm font-medium">
                    {t("checkout.addr.postalCode")}
                  </label>
                  <input
                    id={`${locationId}-postal`}
                    value={locationPostalCode}
                    onChange={(e) => setLocationPostalCode(e.target.value)}
                    autoComplete="postal-code"
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                  />
                  {locationError && <p role="alert" className="mt-2 text-sm text-red-700">{locationError}</p>}
                  <div className="mt-4 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setLocationOpen(false)}
                      className="rounded-lg px-3 py-2 text-sm font-medium hover:bg-gray-100"
                    >
                      {t("auth.cancel")}
                    </button>
                    <button
                      type="submit"
                      className="rounded-lg bg-night px-3 py-2 text-sm font-semibold text-white hover:bg-navy"
                    >
                      {t("profile.form.save")}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>

          {/* Panier */}
          <Link
            to="/basket"
            aria-label={t("nav.cartN", { n: count })}
            data-guide="cart"
            className="relative flex h-[52px] w-[52px] items-center justify-center rounded-full bg-[#f1f2f6] transition hover:bg-[#e8eaf0]"
          >
            <ShoppingCart size={24} strokeWidth={1.8} />
            {count > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-[19px] min-w-[19px] items-center justify-center rounded-full bg-[#e0261c] px-1 text-[11px] font-bold text-white">
                {count > 99 ? "99+" : count}
              </span>
            )}
          </Link>

          {/* Compte */}
          {user ? (
            <Link to="/profil" className={`${pill} hidden lg:flex`}>
              <UserRound size={20} strokeWidth={1.8} />
              {user.firstName || t("nav.myAccount")}
            </Link>
          ) : (
            <Link
              to="/sign"
              className={`${pill} hidden lg:flex ${
                authStatus === "unknown" ? "pointer-events-none opacity-60" : ""
              }`}
            >
              <UserRound size={20} strokeWidth={1.8} />
              Se connecter
            </Link>
          )}
        </div>
      </div>

      {/* Recherche mobile */}
      <div data-header className="px-4 pb-3 lg:hidden">
        <SearchBar
          id="header-search-mobile"
          className="min-w-0 w-full"
          prefix={<Ticket size={18} strokeWidth={1.8} className="text-gray-500" />}
          buttonTone="dark"
          flipPlaceholder
        />
      </div>

      {/* 3. LIGNE DES CATÉGORIES */}
      {showCategoryNav && (
        <nav
          data-header
          aria-label="Catégories"
          className="relative z-10 hidden items-center gap-3 px-6 pb-4 pt-1 lg:flex xl:px-[7%]"
        >
          <div
            ref={categoryNavRef}
            className="flex min-w-0 flex-1 items-center gap-6 overflow-x-auto [scrollbar-width:none]"
          >
            {navItems.map((c) => (
              <NavLink
                key={c.slug}
                to={`/category?cat=${c.slug}`}
                className={`whitespace-nowrap text-[13px] font-medium transition-colors hover:text-sky-700 ${
                  c.highlight ? "text-black" : "text-black"
                }`}
              >
                {c.name}
              </NavLink>
            ))}
          </div>
          {categoryNavHasOverflow && (
            <button
              type="button"
              aria-label={t(
                categoryNavAtEnd
                  ? "header.categories.previous"
                  : "header.categories.next"
              )}
              onClick={shiftCategories}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-night hover:bg-gray-100"
            >
              {categoryNavAtEnd ? (
                <ChevronLeft size={20} aria-hidden="true" />
              ) : (
                <ChevronRight size={20} aria-hidden="true" />
              )}
            </button>
          )}
        </nav>
      )}

      <div className="border-b border-gray-200" />

      {/* 4. MENU MOBILE */}
      {menuOpen && (
        <nav
          ref={menuRef}
          aria-label={t("nav.menu")}
          className="absolute left-0 top-full max-h-[80vh] w-full overflow-auto border-t border-gray-100 bg-white px-6 py-5 shadow-xl lg:hidden"
        >
          <div className="mb-3 flex items-center justify-between">
            <LanguageSwitcher tone="dark" />
            {user && (
              <p className="truncate text-sm font-semibold">
                {[user.firstName, user.lastName].filter(Boolean).join(" ") ||
                  user.email}
              </p>
            )}
          </div>

          <ul>
            {navItems.map((c) => (
              <li key={c.slug}>
                <Link
                  to={`/category?cat=${c.slug}`}
                  onClick={closeMenu}
                  className={`flex min-h-[46px] items-center border-b border-gray-100 text-[16px] font-medium ${
                    c.highlight ? "text-[#e0261c]" : ""
                  }`}
                >
                  {c.name}
                </Link>
              </li>
            ))}

            <li>
              <Link
                to={user ? "/profil" : "/sign"}
                onClick={closeMenu}
                className="flex min-h-[46px] items-center gap-2 text-[16px] font-medium"
              >
                <UserRound size={18} />
                {user ? t("nav.myAccount") : "Se connecter"}
              </Link>
            </li>

            {user && authStatus !== "unknown" && (
              <li>
                <button
                  type="button"
                  onClick={async () => {
                    closeMenu();
                    await logout();
                    navigate("/");
                  }}
                  className="flex min-h-[46px] items-center gap-2 text-[16px] font-medium text-red-600"
                >
                  <LogOut size={16} />
                  {t("nav.signout")}
                </button>
              </li>
            )}
          </ul>
        </nav>
      )}
    </header>
  );
}