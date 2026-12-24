import { useState } from "react";
import { Mail } from "lucide-react";
import { useNotify } from "../configurations/notificationContext.js";
import { useI18n } from "../i18n/i18nContext.js";
import { sendForm } from "../lib/forms.js";

// Bloc d'inscription à la newsletter, intégré au pied de page (carte claire).
export default function Newsletter({ className = "" }) {
  const notify = useNotify();
  const { t, lang } = useI18n();
  const [sending, setSending] = useState(false);
  const [email, setEmail] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setSending(true);
    const r = await sendForm("/newsletter/subscribe", { email, locale: lang });
    setSending(false);
    if (!r.ok) return notify(t(`form.err.${r.error}`), "error");
    notify(t("newsletter.thanks"), "success");
    setEmail("");
  };

  return (
    <section aria-labelledby="newsletter-title" className={`flex flex-col gap-5 rounded-[12px] bg-white p-6 sm:flex-row sm:items-center ${className}`}>
      <div aria-hidden="true" className="relative flex h-24 w-24 shrink-0 items-center justify-center self-center rounded-full bg-[#eef1f5]">
        <img src="/img/logo/lt.png" alt="" width="56" height="56" className="h-14 w-14 object-contain" loading="lazy" />
        <span className="absolute -right-1 -top-1 flex h-9 w-9 items-center justify-center rounded-full bg-night text-white shadow"><Mail size={17} /></span>
      </div>
      <div className="min-w-0 flex-1">
        <h2 id="newsletter-title" className="text-[20px] font-bold text-night">{t("newsletter.title")}</h2>
        <p className="mt-1 text-[14px] text-night/65">{t("newsletter.subtitle")}</p>
        <form onSubmit={submit} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          <label htmlFor="newsletter-email" className="sr-only">{t("newsletter.email")}</label>
          <input
            id="newsletter-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t("newsletter.email")}
            className="min-w-0 flex-1 rounded-full border border-night/15 bg-white px-5 py-3 text-[14px] text-night outline-none focus:border-night/40 focus:ring-2 focus:ring-action/40"
          />
          <button
            type="submit"
            disabled={sending}
            className="rounded-full bg-night px-7 py-3 text-[14px] font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {t("newsletter.subscribe")}
          </button>
        </form>
      </div>
    </section>
  );
}
