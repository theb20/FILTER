import { adminGet, can } from "@/lib/admin";
import { currentStaff } from "@/lib/staff";
import { Badge, Card, Notice, PageHeader, Table } from "@/components/ui/ui";
import { ActionButton } from "@/components/ui/client";
import { SUPPRESSION_LABEL, SUPPRESSION_TONE, dateFr, type Suppression } from "@/lib/types";
import { unblockAddress } from "./actions";

export const metadata = { title: "Adresses bloquées" };

export default async function SuppressionsPage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const { ok } = await searchParams;
  const [{ me }, list] = await Promise.all([
    currentStaff(),
    adminGet<Suppression[]>("/admin/suppressions", "/emails/suppressions"),
  ]);
  const canWrite = can(me?.permissions ?? [], "notifications:write");

  return (
    <div>
      <PageHeader
        title="Adresses bloquées"
        subtitle="Aucun e-mail ne part vers ces adresses, pas même une alerte de sécurité."
      />
      {ok === "unblocked" && <Notice kind="ok">Adresse débloquée : elle peut de nouveau recevoir nos e-mails.</Notice>}
      {ok === "absent" && <Notice kind="ok">Cette adresse n'était pas bloquée ; rien n'a changé.</Notice>}
      <Card
        guide="suppression-info"
        title="Pourquoi une adresse se bloque"
        description="Le fournisseur d'envoi nous signale les rebonds et les plaintes. Un rebond PERMANENT (la boîte n'existe pas) et une plainte pour pourriel bloquent l'adresse ; un rebond passager, comme une boîte pleine, ne bloque rien. Continuer d'écrire à des adresses mortes abîme la réputation du domaine, donc la distribution des e-mails de tous les autres clients."
      >
        <p className="text-sm text-slate">
          Ne débloquez une adresse que si elle est réellement valide — par exemple après une erreur du
          fournisseur, ou une boîte recréée. Tant qu'elle figure ici, la personne ne peut pas recevoir de code
          de vérification et reste donc coupée de la récupération de son compte.
        </p>
      </Card>
      <div className="mt-6">
        <Table
          head={["Adresse", "Motif", "Diagnostic du fournisseur", "Bloquée depuis", ""]}
          empty="Aucune adresse bloquée."
          emptyHint="C'est le bon état : rien ne rebondit et personne ne nous a signalés."
        >
          {list.map((s) => (
            <tr key={s.email} className="hover:bg-page">
              <td className="px-4 py-3 font-medium text-night">{s.email}</td>
              <td className="px-4 py-3">
                <Badge tone={SUPPRESSION_TONE[s.reason]}>{SUPPRESSION_LABEL[s.reason]}</Badge>
              </td>
              <td className="max-w-md px-4 py-3 text-sm text-slate">{s.detail || "—"}</td>
              <td className="px-4 py-3 text-sm text-slate">{dateFr(s.createdAt)}</td>
              <td className="px-4 py-3 text-right">
                {canWrite && (
                  <ActionButton
                    action={unblockAddress.bind(null, s.email)}
                    label="Débloquer"
                    variant="ghost"
                    confirm={`Rendre ${s.email} joignable ? À ne faire que si l'adresse est réellement valide : sinon les rebonds reprennent et abîment la réputation du domaine d'envoi.`}
                  />
                )}
              </td>
            </tr>
          ))}
        </Table>
      </div>
    </div>
  );
}
