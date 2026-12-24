import Link from "next/link";
import { adminGet, can } from "@/lib/admin";
import { currentStaff } from "@/lib/staff";
import { Card, EmptyState, PageHeader, selectCls } from "@/components/ui/ui";
import TemplateEditor from "@/components/emails/template-editor";
import { LOCALE_LABEL, dateFr, type NotificationTemplate } from "@/lib/types";
import { previewTemplate } from "./actions";

export const metadata = { title: "Contenu des e-mails" };

const LOCALES = ["fr", "en", "es"] as const;
type Locale = (typeof LOCALES)[number];

/** Les clés sont groupées par leur préfixe (« account. », « order. »…) : c'est le domaine de l'e-mail. */
function groups(list: NotificationTemplate[], locale: Locale) {
  const by = new Map<string, { key: string; subject: string }[]>();
  for (const t of list) {
    if (t.locale !== locale) continue;
    const [prefix] = t.key.split(".");
    const arr = by.get(prefix) ?? [];
    arr.push({ key: t.key, subject: t.subject });
    by.set(prefix, arr);
  }
  return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([prefix, items]) => ({ prefix, items: items.sort((a, b) => a.key.localeCompare(b.key)) }));
}

export default async function TemplatesPage({ searchParams }: { searchParams: Promise<{ key?: string; locale?: string }> }) {
  const sp = await searchParams;
  const locale: Locale = LOCALES.includes(sp.locale as Locale) ? (sp.locale as Locale) : "fr";
  const [{ me }, list] = await Promise.all([
    currentStaff(),
    adminGet<NotificationTemplate[]>("/admin/notification-templates", "/emails/templates"),
  ]);
  const canWrite = can(me?.permissions ?? [], "notifications:write");

  const forLocale = list.filter((t) => t.locale === locale);
  // Sans clé choisie, on ouvre la première : une page vide n'apprend rien.
  const current = forLocale.find((t) => t.key === sp.key) ?? forLocale[0] ?? null;
  // L'aperçu d'arrivée porte sur le texte ENREGISTRÉ : on voit l'e-mail tel qu'il part aujourd'hui, et la
  // liste des marqueurs disponibles pour cette clé.
  const initial = current ? (await previewTemplate({ ...current })).preview ?? null : null;
  const href = (key: string, l: Locale) => `/emails/templates?key=${encodeURIComponent(key)}&locale=${l}`;

  return (
    <div>
      <PageHeader
        title="Contenu des e-mails"
        subtitle="Modifiez et prévisualisez les textes des e-mails transactionnels. Le service ne permet pas encore de gérer les visuels, l’activation des modèles ni l’envoi d’un e-mail de test."
        action={
          <Link href="/emails/suppressions" className="text-sm text-link hover:underline">
            Adresses bloquées
          </Link>
        }
      />

      {!current && (
        <EmptyState
          title="Aucun gabarit dans cette langue"
          hint="Le service notification n'a pas appliqué ses migrations, ou il est injoignable."
        />
      )}

      {current && (
        <>
          <form role="search" data-guide="email-template-picker" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-white p-3 shadow-card">
            <label className="text-sm font-medium text-night">
              <span className="sr-only">E-mail</span>
              <select name="key" defaultValue={current.key} className={`${selectCls} max-w-xl`}>
                {groups(list, locale).map((g) => (
                  <optgroup key={g.prefix} label={g.prefix}>
                    {g.items.map((i) => (
                      <option key={i.key} value={i.key}>
                        {i.key} — {i.subject}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <input type="hidden" name="locale" value={locale} />
            <button className="rounded-lg border border-line bg-white px-4 py-2 text-sm font-medium text-night transition hover:bg-page">
              Ouvrir
            </button>
            <nav data-guide="email-languages" aria-label="Langue" className="ml-auto flex gap-1">
              {LOCALES.map((l) => (
                <Link
                  key={l}
                  href={href(current.key, l)}
                  aria-current={l === locale ? "page" : undefined}
                  className={`rounded-lg px-3 py-1.5 text-sm ${l === locale ? "bg-night text-white" : "text-slate hover:bg-page"}`}
                >
                  {LOCALE_LABEL[l]}
                </Link>
              ))}
            </nav>
          </form>

          <Card
            guide="email-editor"
            title={current.key}
            description="La clé et la langue viennent de la table des règles du moteur : elles ne se créent ni ne se suppriment ici, seul le contenu se modifie. Une clé terminée par « # » plus une valeur est une variante (par exemple la double authentification activée ou désactivée)."
            action={
              <span className="text-xs text-slate">
                {current.updatedAt ? `Modifié le ${dateFr(current.updatedAt)}` : "Texte d'origine"}
              </span>
            }
          >
            <TemplateEditor key={`${current.key}:${locale}`} template={current} canWrite={canWrite} initial={initial} />
          </Card>
        </>
      )}
    </div>
  );
}
