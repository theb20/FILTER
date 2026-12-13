import { useState } from "react";
import { useI18n } from "../../i18n/i18nContext.js";
import { useNotify } from "../../configurations/notificationContext.js";
import { useAuth } from "../../store/authStore.js";

// Réponse du client à un devis envoyé : accepter (le paiement s'ouvre), négocier ou refuser (message obligatoire),
// reconduire un devis expiré. Le serveur reste juge (POST /me/quote-requests/{id}/decision).
export default function QuoteDecision({ request, onChanged }) {
  const { t } = useI18n();
  const notify = useNotify();
  const call = useAuth((s) => s.call);
  const [mode, setMode] = useState(null); // decline | negotiate
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const validUntil = request.quote?.validUntil ? new Date(request.quote.validUntil) : null;
  const expired = Boolean(validUntil && validUntil.getTime() < Date.now());

  const send = async (decision) => {
    if ((decision === "decline" || decision === "negotiate") && note.trim().length < 5) {
      notify(t("quote.decide.noteRequired"), "error");
      return;
    }
    setBusy(true);
    const r = await call(`/me/quote-requests/${encodeURIComponent(request.id)}/decision`, { method: "POST", body: { decision, note: note.trim() || null } });
    setBusy(false);
    if (!r.ok) {
      notify(r.data?.errors?.[0]?.message || r.data?.detail || t("quote.decide.error"), "error", 9000);
      return;
    }
    notify(t(`quote.decide.done.${decision}`), "success", 8000);
    setMode(null);
    setNote("");
    onChanged();
  };

  const btn = "rounded-[6px] px-4 py-2 text-sm font-medium disabled:opacity-60";
  return (
    <div className="mt-4 rounded-[8px] border border-gray-200 bg-white p-4">
      <p className="text-sm font-semibold text-night">{t(expired ? "quote.decide.expired" : "quote.decide.title")}</p>
      {expired ? (
        <button type="button" disabled={busy} onClick={() => send("renew")} className={`${btn} mt-3 bg-night text-white hover:opacity-90`}>{t("quote.decide.renew")}</button>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => send("accept")} className={`${btn} bg-green-700 text-white hover:bg-green-800`}>{t("quote.decide.accept")}</button>
          <button type="button" disabled={busy} onClick={() => setMode(mode === "negotiate" ? null : "negotiate")} className={`${btn} border border-gray-300 bg-white hover:bg-gray-50`}>{t("quote.decide.negotiate")}</button>
          <button type="button" disabled={busy} onClick={() => setMode(mode === "decline" ? null : "decline")} className={`${btn} border border-red-300 bg-white text-red-700 hover:bg-red-50`}>{t("quote.decide.decline")}</button>
        </div>
      )}
      {mode && !expired && (
        <div className="mt-3">
          <label className="block text-sm text-gray-700" htmlFor={`note-${request.id}`}>{t(`quote.decide.note.${mode}`)}</label>
          <textarea id={`note-${request.id}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={3} required
            className="mt-1.5 w-full rounded-[6px] border border-gray-300 p-2 text-sm" />
          <button type="button" disabled={busy} onClick={() => send(mode)} className={`${btn} mt-2 ${mode === "decline" ? "bg-red-700" : "bg-night"} text-white hover:opacity-90`}>
            {t(`quote.decide.send.${mode}`)}
          </button>
        </div>
      )}
    </div>
  );
}
