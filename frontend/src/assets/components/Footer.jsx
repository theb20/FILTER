import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronRight, Globe, Mail, MessageCircle, Monitor, Phone, Smartphone } from "lucide-react";
import { FaFacebookF, FaLinkedinIn, FaYoutube } from "react-icons/fa";
import Logo from "../components/Logo.jsx";
import GuideFooterToggle from "../guide/GuideFooterToggle.jsx";
import { LANGUAGES } from "../i18n/I18nProvider.jsx";
import { useI18n } from "../i18n/i18nContext.js";
import { useNotify } from "../configurations/notificationContext.js";
import { sendForm } from "../lib/forms.js";
import { useSite } from "../store/siteStore.js";
import { useAuth } from "../store/authStore.js";
import { useDeliveryLocationStore } from "../store/deliveryLocationStore.js";

const payments = [
  { label: "/img/payments/cb.png", name: "Carte bancaire", className: "bg-transparent" },
  { label: "/img/payments/moov.png", name: "Moov Money", className: "bg-transparent" },
  { label: "/img/payments/mtn.png", name: "MTN MoMo", className: "bg-transparent" },
  { label: "/img/payments/orange.png", name: "Orange Money", className: "bg-transparent" },
  { label: "/img/payments/wave.png", name: "Wave", className: "bg-transparent" },
];

const CURRENCY_SYMBOL = { XOF: "F CFA", EUR: "€" };
const selectCls = "flex h-[40px] items-center gap-2 rounded-[5px] border border-[#c9cbd1] bg-transparent px-3 text-[14px] font-medium transition-colors hover:border-[#9a9ca3] hover:bg-white sm:h-[46px] sm:px-4 sm:text-[16px]";

// Drapeau ivoirien en SVG : l'emoji s'affiche mal (ou pas du tout) selon les systèmes.
function FlagCI() {
  return (
    <svg viewBox="0 0 3 2" width="22" height="15" aria-hidden="true" className="shrink-0 rounded-[2px] ring-1 ring-black/10">
      <rect width="1" height="2" fill="#F77F00" /><rect x="1" width="1" height="2" fill="#fff" /><rect x="2" width="1" height="2" fill="#009E60" />
    </svg>
  );
}
const openCookieSettings = () => window.dispatchEvent(new Event("ff:cookie-settings"));

// Menu déroulant des sélecteurs de la barre supérieure : se ferme au clic extérieur et sur Échap.
function Dropdown({ button, label, children }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button type="button" aria-haspopup="true" aria-expanded={open} aria-controls={id} aria-label={label} onClick={() => setOpen((v) => !v)} className={selectCls}>
        {button}
      </button>
      {open && (
        <div id={id} className="absolute left-0 top-full z-[1100] sm:left-auto sm:right-0 mt-2 min-w-full rounded-[5px] bg-white py-1 text-[15px] shadow-lg ring-1 ring-black/10">
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

function Option({ selected, onClick, children }) {
  return (
    <button type="button" role="option" aria-selected={selected} onClick={onClick}
      className={`block w-full whitespace-nowrap px-4 py-2 text-left hover:bg-[#f5f6fa] ${selected ? "font-semibold" : ""}`}>
      {children}
    </button>
  );
}

// Lieu de livraison : le même que « Choisir une adresse » du header (prérempli à la commande).
function DeliveryForm({ close }) {
  const { t } = useI18n();
  const location = useDeliveryLocationStore((s) => s.location);
  const save = useDeliveryLocationStore((s) => s.setLocation);
  const [city, setCity] = useState(location.city);
  const [postalCode, setPostalCode] = useState(location.postalCode);
  const [error, setError] = useState("");
  const submit = (e) => {
    e.preventDefault();
    if (!city.trim() && !postalCode.trim()) return setError(t("header.delivery.error"));
    save(city, postalCode);
    close();
  };
  const field = "mt-1 h-[40px] w-full rounded-[5px] border border-[#c9cbd1] px-3 text-[15px] outline-none focus:ring-2 focus:ring-night/30";
  return (
    <form onSubmit={submit} className="w-[300px] space-y-3 p-4">
      <p className="font-bold">{t("header.delivery.title")}</p>
      <p className="text-[13px] text-[#55565c]">{t("header.delivery.help")}</p>
      <label className="block text-[13px] font-medium">{t("checkout.addr.city")}<input value={city} onChange={(e) => setCity(e.target.value)} className={field} /></label>
      <label className="block text-[13px] font-medium">{t("checkout.addr.postalCode")}<input value={postalCode} onChange={(e) => setPostalCode(e.target.value)} className={field} /></label>
      {error && <p role="alert" className="text-[13px] text-red-600">{error}</p>}
      <button type="submit" className="h-[40px] w-full rounded-[5px] bg-black text-[14px] font-semibold text-white hover:bg-[#292929]">{t("profile.form.save")}</button>
    </form>
  );
}

// Installation de l'application web : invite native du navigateur si disponible, sinon la marche à suivre.
function useInstallPrompt() {
  const [prompt, setPrompt] = useState(null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    if (window.matchMedia?.("(display-mode: standalone)").matches) setInstalled(true);
    const onPrompt = (e) => { e.preventDefault(); setPrompt(e); };
    const onInstalled = () => { setInstalled(true); setPrompt(null); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  const install = async () => {
    if (!prompt) return false;
    prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === "accepted") setInstalled(true);
    setPrompt(null);
    return true;
  };
  return { installed, install };
}

function StoreBadge({ store, Icon, onClick }) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-[42px] min-w-[136px] items-center gap-2.5 rounded-[7px] bg-black px-3.5 text-left text-white transition-colors hover:bg-[#292929]"
      aria-label={`${t("footer.app.on")} ${store}`}
    >
      <Icon size={22} strokeWidth={1.7} aria-hidden="true" />
      <span className="flex flex-col leading-[1.05]">
        <span className="text-[9px] uppercase tracking-wide text-white/80">{t("footer.app.on")}</span>
        <span className="whitespace-nowrap text-[16px] font-semibold">{store}</span>
      </span>
    </button>
  );
}

function NewsletterForm() {
  const { t, lang } = useI18n();
  const notify = useNotify();
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    setSending(true);
    const r = await sendForm("/newsletter/subscribe", { email, locale: lang });
    setSending(false);
    if (!r.ok) return notify(t(`form.err.${r.error}`), "error");
    notify(t("newsletter.thanks"), "success");
    setEmail("");
  };
  return (
    <form className="mt-4 flex max-w-[460px] flex-wrap gap-3" onSubmit={submit}>
      <input
        type="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder={t("footer.nl.placeholder")}
        aria-label={t("newsletter.email")}
        className="h-[42px] min-w-0 flex-1 basis-[220px] rounded-[5px] border-0 bg-[#e8e8f0] px-4 text-[16px] outline-none placeholder:text-[#85858d] focus:bg-white focus:ring-2 focus:ring-night/25"
      />
      <button type="submit" disabled={sending} className="h-[42px] min-w-[130px] flex-1 rounded-[5px] bg-black px-6 sm:flex-none text-[14px] font-semibold text-white hover:bg-[#292929] disabled:opacity-60">
        {t("newsletter.subscribe")}
      </button>
    </form>
  );
}

export default function Footer() {
  const { t, lang, setLang, currency, setCurrency, currencies } = useI18n();
  const SITE = useSite();
  const user = useAuth((a) => a.user);
  const destination = useDeliveryLocationStore((s) => s.location);
  const { installed, install } = useInstallPrompt();
  const [installHelp, setInstallHelp] = useState(false);
  const onInstall = async () => { if (!(await install())) setInstallHelp(true); };

  const wa = SITE.phone ? `https://wa.me/${SITE.phone.replace(/\D/g, "")}` : "";
  const legalIds = [[t("quote.p.rccm"), SITE.rccm], [t("quote.p.tax"), SITE.taxNumber], [t("quote.p.capital"), SITE.capital]].filter(([, v]) => v);
  const place = destination.city || destination.postalCode;
  const socials = [["LinkedIn", FaLinkedinIn, SITE.linkedinUrl], ["Facebook", FaFacebookF, SITE.facebookUrl], ["YouTube", FaYoutube, SITE.youtubeUrl]].filter(([, , href]) => href);

  // [libellé, lien interne | lien externe | action, icône facultative]
  const columns = [
    {
      title: t("footer.col.about"),
      links: [
        [t("nav.contact"), "/contact"],
        [t("info.about"), "/about"],
        [t("nav.blog"), "/blog"],
        [t("nav.brands"), "/brands"],
        [t("footer.allProducts"), "/category"],
      ],
    },
    {
      title: t("footer.col.policies"),
      links: [
        [t("footer.cookiePolicy"), openCookieSettings],
        [t("footer.terms"), "/terms"],
        [t("footer.privacy"), "/privacy"],
        [t("footer.refund"), "/refund"],
      ],
    },
    {
      title: t("footer.col.help"),
      links: [
        ...(SITE.phone ? [[SITE.phone, `tel:${SITE.phone.replace(/\s/g, "")}`, Phone]] : []),
        ...(SITE.email ? [[SITE.email.replace("@", "@\u200b"), `mailto:${SITE.email}`, Mail]] : []),
        ...(wa ? [[t("footer.whatsapp"), wa, MessageCircle]] : []),
        [t("footer.helpCenter"), "/contact", ChevronRight],
      ],
      socials,
    },
    {
      title: t("footer.col.services"),
      links: [
        [t("footer.quote"), "/quote"],
        [t("footer.perk.search.t"), "/category"],
        [t("nav.cart"), "/basket"],
        ...(user
          ? [[t("nav.myAccount"), "/profil"], [t("account.menu.drafts"), "/profil#devis"]]
          : [[t("nav.signin"), "/sign"], [t("footer.signup"), "/sign"]]),
      ],
    },
  ];

  const linkCls = "inline-flex items-start gap-2 text-[14px] sm:text-[15px] leading-[1.45] text-[#171717] transition-colors hover:text-black hover:underline";
  const renderLink = (label, target, Icon) => {
    const body = <>{Icon && <Icon size={16} strokeWidth={1.8} className="mt-[3px] shrink-0 text-[#62636a]" aria-hidden="true" />}<span className="break-words">{label}</span></>;
    if (typeof target === "function") return <button type="button" onClick={target} className={`${linkCls} text-left`}>{body}</button>;
    if (/^(https?:|tel:|mailto:)/.test(target)) {
      const external = target.startsWith("http");
      return <a href={target} className={linkCls} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{body}</a>;
    }
    return <Link to={target} className={linkCls}>{body}</Link>;
  };

  return (
    <footer className="w-full bg-[#f5f6fa] text-[#171717]">
      <div className="mx-auto max-w-[1632px] px-5 sm:px-8">
        {/* Barre supérieure */}
        <div className="flex min-h-[89px] flex-wrap items-center justify-between gap-5 border-b border-[#e1e2e7] py-5">
          <div className="flex items-center gap-5">
            <Logo tone="dark" />
            <span className="hidden border-l border-[#d5d7dd] pl-5 text-[15px] text-[#55565c] md:inline">{t("footer.tagline")}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <Dropdown label={t("lang.label")} button={<><Globe size={17} strokeWidth={1.8} aria-hidden="true" /> {t(`lang.${lang}`)} - {lang.toUpperCase()} <ChevronDown size={16} className="text-[#62636a]" aria-hidden="true" /></>}>
              {(close) => (
                <div role="listbox" aria-label={t("lang.label")}>
                  {LANGUAGES.map(({ code, label }) => (
                    <Option key={code} selected={code === lang} onClick={() => { setLang(code); close(); }}>{label} - {code.toUpperCase()}</Option>
                  ))}
                </div>
              )}
            </Dropdown>
            <Dropdown label={t("currency.label")} button={<>{CURRENCY_SYMBOL[currency]}-{currency}-{t(`footer.cur.${currency}`)} <ChevronDown size={16} className="text-[#62636a]" aria-hidden="true" /></>}>
              {(close) => (
                <div role="listbox" aria-label={t("currency.label")}>
                  {currencies.map((c) => (
                    <Option key={c} selected={c === currency} onClick={() => { setCurrency(c); close(); }}>{CURRENCY_SYMBOL[c]}-{c}-{t(`footer.cur.${c}`)}</Option>
                  ))}
                </div>
              )}
            </Dropdown>
            <Dropdown label={t("header.delivery.title")} button={<><FlagCI /> {t("footer.country")}{place ? ` · ${place}` : ""} <ChevronDown size={16} className="text-[#62636a]" aria-hidden="true" /></>}>
              {(close) => <DeliveryForm close={close} />}
            </Dropdown>
          </div>
        </div>

        {/* Newsletter et application */}
        <div className="grid gap-8 border-b border-[#e1e2e7] py-8 sm:py-9 lg:grid-cols-2 lg:gap-0">
          <section className="flex items-center gap-6 sm:gap-8 lg:border-r lg:border-[#e1e2e7] lg:pr-10">
            <img
              src="/colis.png"
              alt=""
              className="hidden h-[100px] w-[145px] shrink-0 object-contain sm:block lg:hidden xl:block"
            />
            <div className="min-w-0">
              <h2 className="mb-2 text-[18px] font-bold">{t("footer.nl.title")}</h2>
              <p className="max-w-[470px] text-[15px] leading-[1.55] text-[#55565c] sm:text-[16px]">{t("footer.nl.text")}</p>
              <NewsletterForm />
            </div>
          </section>

          <section id="app" className="flex scroll-mt-24 items-center gap-6 border-t border-[#e1e2e7] pt-8 sm:gap-8 lg:border-t-0 lg:pl-10 lg:pt-0">
            <img
              src="/img/logo/lt.png"
              alt=""
              className="hidden h-[100px] w-[145px] shrink-0 object-contain sm:block lg:hidden xl:block"
            />
            <div className="min-w-0">
              <h2 className="mb-2 text-[18px] font-bold">{t("footer.app.download")}</h2>
              <p className="max-w-[470px] text-[15px] leading-[1.55] text-[#55565c] sm:text-[16px]">{t("footer.app.text")}</p>
              {installed ? (
                <p className="mt-4 text-[14px] font-semibold">{t("footer.app.installed")}</p>
              ) : (
                <div className="mt-4 flex flex-wrap gap-3">
                  <StoreBadge store={t("footer.app.pc")} Icon={Monitor} onClick={onInstall} />
                  <StoreBadge store={t("footer.app.phone")} Icon={Smartphone} onClick={onInstall} />
                </div>
              )}
              {installHelp && !installed && <p role="status" className="mt-3 max-w-[470px] text-[13px] text-[#55565c]">{t("footer.app.manual")}</p>}
            </div>
          </section>
        </div>

        {/* Liens de navigation */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-9 py-9 md:grid-cols-4 md:gap-x-12">
          {columns.map((column) => (
            <section key={column.title} className="min-w-0">
              <h3 className="mb-4 text-[17px] font-bold">{column.title}</h3>
              <ul className="space-y-3.5">
                {column.links.map(([label, target, Icon]) => (
                  <li key={label}>{renderLink(label, target, Icon)}</li>
                ))}
              </ul>
              {column.socials?.length > 0 && (
                <ul className="mt-5 flex gap-2.5" aria-label={t("footer.follow")}>
                  {column.socials.map(([label, Icon, href]) => (
                    <li key={label}>
                      <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className="flex h-9 w-9 items-center justify-center rounded-full border border-[#c9cbd1] text-[#171717] transition-colors hover:border-black hover:bg-black hover:text-white"><Icon size={14} aria-hidden="true" /></a>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>

        {/* Moyens de paiement */}
        <div className="flex flex-wrap items-center justify-center gap-3 border-y border-[#e1e2e7] py-6">
          <span className="w-full text-center text-[15px] font-semibold text-[#62636a] sm:mr-2 sm:w-auto">{t("footer.accept")}</span>
          {payments.map((payment) => (
            <span
              key={payment.label}
              className={`flex h-[30px] w-[48px] items-center justify-center rounded-[4px] ${payment.className}`}
            >
              <img src={payment.label} alt={payment.name} title={payment.name} className="h-full w-full object-contain" />
            </span>
          ))}
        </div>

        {/* Mentions légales */}
        <div className="space-y-2 py-5 text-center text-[12px] text-[#777880]">
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            <span>{t("footer.allRights", { year: new Date().getFullYear(), name: SITE.name })}</span>
            <Link to={user ? "/profil" : "/sign"} className="underline underline-offset-2 hover:text-[#171717]">{t("footer.custom")}</Link>
            <button type="button" onClick={openCookieSettings} className="underline underline-offset-2 hover:text-[#171717]">{t("footer.cookies")}</button>
            <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} className="underline underline-offset-2 hover:text-[#171717]">{t("footer.backTop")}</button>
          </div>
          {legalIds.length > 0 && <p className="text-[11.5px] text-[#8b8c93]">{legalIds.map(([k, v]) => `${k} : ${v}`).join(" · ")}</p>}
          <GuideFooterToggle />
        </div>
      </div>
    </footer>
  );
}
