/* eslint-disable react/no-unescaped-entities -- textes français avec apostrophes */
import { redirect } from "next/navigation";
import { adminGet, adminGetOpt, can } from "@/lib/admin";
import { currentStaff } from "@/lib/staff";
import { Badge, Card, inputCls, PageHeader } from "@/components/ui/ui";
import { ActionForm } from "@/components/ui/client";
import type { FinAccountPage, FinCategory, FinJournal } from "@/lib/types";
import { putPaymentSettings } from "./actions";

export const metadata = { title: "Paiement des devis" };

type Settings = {
  mobileMoneyEnabled: boolean; providerConfigured: boolean; providerSandbox: boolean;
  bankName: string; accountHolder: string; iban: string; bic: string; accountNumber: string; bankInstructions: string;
  depositCategoryId: string | null; totalCategoryId: string | null; mobileMoneyAccountId: string | null; bankTransferAccountId: string | null; journalId: string | null;
  accountingReady: boolean; updatedAt: string | null;
};
const here = "/finance/payments";
const help = "mt-1 block text-xs font-normal text-slate";

function Select({ name, label, value, options, hint }: { name: string; label: string; value: string | null; options: { id: string; label: string }[]; hint?: string }) {
  return (
    <label className="block text-sm font-medium text-night">{label}
      <select name={name} defaultValue={value ?? ""} className={inputCls}>
        <option value="">— Non défini —</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
      {hint && <span className={help}>{hint}</span>}
    </label>
  );
}

export default async function PaymentSettingsPage() {
  const { me } = await currentStaff();
  const perms = me?.permissions ?? [];
  if (!can(perms, "payments:read")) redirect("/denied");
  const edit = can(perms, "payments:settings");
  const [s, cats, accounts, journals] = await Promise.all([
    adminGet<Settings>("/admin/finance/payment-settings", here),
    // Listes de choix : facultatives (le droit « finance — lecture » peut manquer), le formulaire reste utilisable sans.
    adminGetOpt<{ items: FinCategory[] }>("/admin/finance/operation-categories", here, { query: { kind: "income", active: "true" } }),
    adminGetOpt<FinAccountPage>("/admin/finance/accounts", here, { query: { pageSize: 100, active: "true", kind: "asset" } }),
    adminGetOpt<{ items: FinJournal[] }>("/admin/finance/journals", here, { query: { active: "true" } }),
  ]);
  const catOpts = (cats?.items ?? []).map((c) => ({ id: c.id, label: `${c.label} (${c.accountCode})` }));
  const accOpts = (accounts?.items ?? []).filter((a) => a.kind === "asset").map((a) => ({ id: a.id, label: `${a.code} — ${a.label}` }));
  const jrnOpts = (journals?.items ?? []).map((j) => ({ id: j.id, label: `${j.code} — ${j.label}` }));
  const bankReady = !!(s.accountHolder && (s.iban || s.accountNumber));

  return (
    <div className="max-w-3xl space-y-5">
      <PageHeader title="Paiement des devis" subtitle="Ce que le client voit pour régler un devis envoyé, et où chaque paiement est inscrit en comptabilité." breadcrumb={[{ label: "Finance", href: "/finance" }, { label: "Paiement des devis" }]} />
      <Card title="État">
        <ul className="space-y-2 text-sm">
          <li className="flex items-center justify-between gap-3"><span className="text-slate">Mobile Money (CinetPay)</span>
            {!s.providerConfigured ? <Badge tone="danger">Clés absentes du serveur</Badge> : !s.mobileMoneyEnabled ? <Badge tone="off">Désactivé</Badge> : s.providerSandbox ? <Badge tone="warn">Actif — mode test</Badge> : <Badge tone="ok">Actif</Badge>}</li>
          <li className="flex items-center justify-between gap-3"><span className="text-slate">Virement bancaire</span>{bankReady ? <Badge tone="ok">Coordonnées renseignées</Badge> : <Badge tone="warn">Coordonnées manquantes</Badge>}</li>
          <li className="flex items-center justify-between gap-3"><span className="text-slate">Inscription en comptabilité</span>{s.accountingReady ? <Badge tone="ok">Automatique</Badge> : <Badge tone="warn">À configurer</Badge>}</li>
        </ul>
        {!s.providerConfigured && <p className="mt-3 text-xs text-slate">Les clés CinetPay (CINETPAY_API_KEY, CINETPAY_API_PASSWORD) se posent dans le coffre de secrets du serveur, jamais ici. Une clé « sk_test_ » active le mode test.</p>}
        <p className="mt-3 text-xs text-slate">Plafond Mobile Money : 2 500 000 F CFA par transaction. Au-delà, seul le virement est proposé au client.</p>
      </Card>
      {edit ? (
        <ActionForm action={putPaymentSettings} submit="Enregistrer">
          <Card title="Mobile Money">
            <label className="flex items-start gap-2 text-sm text-night"><input type="checkbox" name="mobileMoneyEnabled" defaultChecked={s.mobileMoneyEnabled} className="mt-1" />
              <span><span className="font-medium">Proposer le paiement Mobile Money</span><span className={help}>Interrupteur général : décoché, aucun devis ne le propose, même si le devis l'autorise.</span></span></label>
          </Card>
          <Card title="Coordonnées bancaires" description="Affichées au client qui choisit le virement, avec le numéro du devis comme référence.">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium text-night">Titulaire du compte<input name="accountHolder" maxLength={120} defaultValue={s.accountHolder} className={inputCls} /></label>
              <label className="block text-sm font-medium text-night">Banque<input name="bankName" maxLength={120} defaultValue={s.bankName} className={inputCls} /></label>
              <label className="block text-sm font-medium text-night">IBAN<input name="iban" maxLength={40} defaultValue={s.iban} className={`${inputCls} font-mono`} /></label>
              <label className="block text-sm font-medium text-night">BIC / SWIFT<input name="bic" maxLength={11} defaultValue={s.bic} className={`${inputCls} font-mono`} /></label>
              <label className="block text-sm font-medium text-night sm:col-span-2">Numéro de compte (RIB)<input name="accountNumber" maxLength={40} defaultValue={s.accountNumber} className={`${inputCls} font-mono`} /><span className={help}>IBAN ou numéro de compte : au moins l'un des deux.</span></label>
              <label className="block text-sm font-medium text-night sm:col-span-2">Instructions pour le client<textarea name="bankInstructions" rows={3} maxLength={1000} defaultValue={s.bankInstructions} className={inputCls} placeholder="ex. Indiquez le numéro du devis en libellé. Délai de traitement : 48 h ouvrées." /></label>
            </div>
          </Card>
          <Card title="Comptabilité" description="Chaque paiement confirmé crée un revenu réglé et son écriture en brouillon, à valider comme les autres. Tant qu'un réglage manque, l'inscription se fait à la main depuis la page du devis.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Select name="depositCategoryId" label="Catégorie — acomptes" value={s.depositCategoryId} options={catOpts} hint="Catégorie de revenu." />
              <Select name="totalCategoryId" label="Catégorie — paiements du total" value={s.totalCategoryId} options={catOpts} hint="Catégorie de revenu." />
              <Select name="mobileMoneyAccountId" label="Compte encaissant Mobile Money" value={s.mobileMoneyAccountId} options={accOpts} hint="Compte d'actif (ex. compte CinetPay)." />
              <Select name="bankTransferAccountId" label="Compte encaissant virements" value={s.bankTransferAccountId} options={accOpts} hint="Compte d'actif (banque)." />
              <Select name="journalId" label="Journal" value={s.journalId} options={jrnOpts} />
            </div>
            {catOpts.length === 0 && <p className="mt-3 text-xs text-slate">Aucune catégorie de revenu active n'est lisible : créez-en une dans Finance → Catégories.</p>}
          </Card>
        </ActionForm>
      ) : (
        <p className="text-sm text-slate">Lecture seule : la modification demande la permission « Gérer les réglages — paiements ».</p>
      )}
      {s.updatedAt && <p className="text-xs text-slate">Dernière modification le {new Date(s.updatedAt).toLocaleString("fr-FR")}. Toute modification est inscrite au journal d'audit.</p>}
    </div>
  );
}
