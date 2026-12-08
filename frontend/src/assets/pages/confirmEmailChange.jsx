import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useSearchParams } from "react-router-dom";
import { request } from "../lib/api.js";
import { useI18n } from "../i18n/i18nContext.js";
import { usePrivatePage } from "../lib/seo.js";

// Lien reçu à la NOUVELLE adresse après une demande de changement d'e-mail. Tant qu'il n'est pas ouvert,
// l'adresse du compte ne change pas.
//
// La confirmation révoque toutes les sessions, y compris celle de cet appareil : la page ne renvoie donc pas
// vers le compte mais vers la connexion, et le dit avant que la personne se demande pourquoi elle est sortie.
export default function ConfirmEmailChange() {
  const { t } = useI18n();
  const [sp] = useSearchParams();
  const token = sp.get("token") ?? "";
  const [state, setState] = useState(token ? "pending" : "invalid"); // pending | ok | invalid | unavailable
  const done = useRef(false);

  usePrivatePage(t("meta.sign")); // page utilitaire : non indexée
  useEffect(() => {
    if (!token || done.current) return;
    done.current = true;
    // Le jeton ne reste pas dans la barre d'adresse : il y serait repris par l'historique et les favoris.
    window.history.replaceState(null, "", "/confirm-email-change");
    request("/me/email/confirm", { method: "POST", body: { token } }).then((r) =>
      setState(r.ok ? "ok" : r.status === 0 || r.status >= 500 ? "unavailable" : "invalid"),
    );
  }, [token]);

  return (
    <div className="mx-2.5 mt-2.5 flex justify-center py-16">
      <section className="w-full max-w-md rounded-[4px] bg-white p-8 text-center shadow-card" aria-live="polite">
        <h1 className="text-[28px] font-bold">{t(`emailChange.${state}.title`)}</h1>
        <p className="mt-3 text-gray-700">{t(`emailChange.${state}.text`)}</p>
        {state !== "pending" && (
          <Link to="/sign" className="mt-6 inline-flex rounded-[3px] bg-action px-5 py-2.5 font-bold hover:bg-action-dark">
            {t("reset.backSign")}
          </Link>
        )}
      </section>
    </div>
  );
}
