import { useState } from "react";
import { useNotify } from "../configurations/notificationContext.js";
import { useI18n } from "../i18n/i18nContext.js";
import { sendForm } from "../lib/forms.js";

export default function Newsletter() {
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
    <section
      className="relative mx-2.5 mt-2.5 overflow-hidden rounded-[10px] bg-night bg-[url('/img/background/bg_newsletter.webp')] bg-cover bg-center bg-no-repeat px-4 py-12 text-center"
      aria-labelledby="newsletter-title"
    >
      {/* Voile nuit du logo : l'image reste lisible derrière, le texte garde son contraste */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-br from-abyss/90 via-night/80 to-navy/75 backdrop-blur-[3px]" />
      {/* Reflet du chevron, en haut à gauche */}
      <div aria-hidden="true" className="pointer-events-none absolute -left-24 -top-24 h-64 w-64 rounded-full bg-action/20 blur-3xl" />

      <h2 id="newsletter-title" className="relative text-[28px] font-bold text-white">{t("newsletter.title")}</h2>
      <p className="relative mt-2 text-[15px] text-action-soft">{t("newsletter.subtitle")}</p>

      <form onSubmit={submit} className="relative mx-auto mt-6 flex max-w-md">
        <label htmlFor="newsletter-email" className="sr-only">{t("newsletter.email")}</label>
        <input
          id="newsletter-email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={t("newsletter.email")}
          className="min-w-0 flex-1 rounded-l-[8px] bg-white px-4 py-3 text-night outline-none focus:ring-2 focus:ring-action"
        />
        <button
          type="submit"
          disabled={sending}
          className="brand-gradient rounded-r-[8px] px-6 font-bold text-night transition-[filter] hover:brightness-95 disabled:opacity-60"
        >
          {t("newsletter.subscribe")}
        </button>
      </form>
    </section>
  );
}
