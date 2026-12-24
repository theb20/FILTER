import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Accessibility,
  ChevronRight,
  FileText,
  LockKeyhole,
  Menu,
  Scale,
  ShieldCheck,
  X,
} from "lucide-react";
import { useI18n } from "../i18n/i18nContext.js";
import { useAsync } from "../lib/catalog.js";
import { fetchPage } from "../lib/content.js";
import { textExcerpt, useSeo } from "../lib/seo.js";
import Markdown from "../components/Markdown.jsx";

const documents = [
  { id: "confidentialite", slug: "privacy", label: "Politique de confidentialité", icon: LockKeyhole },
  { id: "cookies", slug: "cookies", label: "Politique relative aux cookies", icon: ShieldCheck },
  { id: "cgv", slug: "terms", label: "Conditions générales de vente", icon: FileText },
  { id: "accessibilite", slug: "accessibility", label: "Déclaration d'accessibilité", icon: Accessibility },
  { id: "services", slug: "services", label: "Règlement sur les services", icon: Scale },
];

export default function PrivacyPolicyPage() {
  const { t, lang, locale } = useI18n();
  const [active, setActive] = useState("confidentialite");
  const [mobileMenu, setMobileMenu] = useState(false);
  const document = documents.find((item) => item.id === active) ?? documents[0];
  const page = useAsync(() => fetchPage(document.slug), [document.slug, lang]);

  useSeo(page.data
    ? { title: t("meta.page", { title: page.data.title }), description: textExcerpt(page.data.body), path: "/privacy" }
    : { title: t("meta.privacy"), description: t("meta.privacyDesc"), path: "/privacy", noindex: !page.data });

  const updatedAt = page.data?.updatedAt ? new Date(page.data.updatedAt) : null;
  const updatedAtLabel = updatedAt && !Number.isNaN(updatedAt.getTime())
    ? new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(updatedAt)
    : null;

  return (
    <main className="min-h-screen bg-[#f4f5f8] text-[#171717]">
      <div className="mx-auto max-w-[1120px] px-4 py-5 sm:px-6 sm:py-7">
        <nav aria-label={t("prod.breadcrumb")} className="mb-4">
          <ol className="flex items-center gap-1.5 text-[12px] text-gray-500">
            <li><Link to="/" className="hover:text-link hover:underline">{t("nav.home")}</Link></li>
            <li aria-hidden="true"><ChevronRight size={13} /></li>
            <li className="font-medium text-gray-700" aria-current="page">Centre juridique</li>
          </ol>
        </nav>

        <button
          type="button"
          aria-expanded={mobileMenu}
          onClick={() => setMobileMenu((open) => !open)}
          className="mb-3 flex w-full items-center justify-between rounded-[5px] border border-gray-200 bg-white px-4 py-3 text-left text-sm font-semibold lg:hidden"
        >
          <span className="flex items-center gap-2"><Menu size={17} />Documents juridiques</span>
          {mobileMenu ? <X size={17} /> : <ChevronRight size={17} />}
        </button>

        <div className="grid items-start gap-3 lg:grid-cols-[170px_minmax(0,1fr)]">
          <aside className={`${mobileMenu ? "block" : "hidden"} lg:sticky lg:top-4 lg:block`}>
            <nav aria-label="Documents juridiques" className="rounded-[5px] bg-white p-2 shadow-sm">
              {documents.map((item) => {
                const Icon = item.icon;
                const selected = active === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={selected ? "page" : undefined}
                    onClick={() => {
                      setActive(item.id);
                      setMobileMenu(false);
                    }}
                    className={`flex min-h-[42px] w-full items-center gap-2 border-b border-gray-100 px-2.5 py-2 text-left text-[12px] leading-snug last:border-0 ${
                      selected ? "bg-[#f3f4f7] font-semibold text-[#e0261c]" : "text-gray-800 hover:bg-gray-50"
                    }`}
                  >
                    <Icon size={15} className="shrink-0" aria-hidden="true" />
                    <span className="line-clamp-2">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>

          <article className="min-h-[460px] min-w-0 rounded-[5px] bg-white px-5 py-5 shadow-sm sm:px-7 sm:py-6">
            <header className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 pb-4">
              <div>
                <h1 className="text-[22px] font-bold leading-tight sm:text-[25px]">
                  {page.data?.title || document.label}
                </h1>
                {updatedAtLabel && (
                  <p className="mt-2 text-[12px] text-gray-500">
                    Dernière mise à jour : {updatedAtLabel}
                  </p>
                )}
              </div>
              <FileText size={17} className="mt-1 shrink-0 text-gray-500" aria-hidden="true" />
            </header>

            {page.status === "loading" && (
              <p role="status" className="py-8 text-sm text-gray-500">{t("data.loading")}</p>
            )}
            {page.status === "error" && (
              <p role="alert" className="py-8 text-sm text-red-700">{t("data.error")}</p>
            )}
            {page.status === "ready" && page.data && (
              <div className="legal-document mt-5 [&_p]:text-[14px] [&_h2]:text-[20px] [&_h3]:text-[16px]">
                <Markdown source={page.data.body} />
              </div>
            )}
            {page.status === "ready" && !page.data && (
              <p role="status" className="py-8 text-sm leading-6 text-gray-600">
                Ce document n'est pas encore publié dans le backoffice.
              </p>
            )}
          </article>
        </div>
      </div>
    </main>
  );
}
