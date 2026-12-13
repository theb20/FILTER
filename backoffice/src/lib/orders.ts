// Commandes directes : types et libellés partagés par les pages du backoffice (contrat : /admin/orders, /admin/payment-settings).
export type Money = { amount: string; currency: string };
export type OrderStatus = "placed" | "preparing" | "shipped" | "delivered" | "cancelled";
export type PayStatus = "pending" | "paid" | "partially_refunded" | "refunded" | "failed" | "voided";
export type PayKind = "mobile_money" | "card" | "bank_transfer" | "cash_on_delivery" | "deferred_invoice";

export type OrderListItem = {
  id: string; number: string; status: OrderStatus; paymentStatus: PayStatus; refundPending: boolean; paymentKind: PayKind;
  customerEmail: string; companyName: string | null; total: Money; country: string; placedAt: string;
};
export type PageInfo = { page: number; pageSize: number; total: number; totalPages: number };

export type Intent = { id: string; methodCode: string; kind: PayKind; status: string; amount: Money; createdAt: string; expiresAt?: string | null };
export type Address = { line1: string; line2?: string | null; city: string; region?: string | null; postalCode?: string | null; country: string; contactName?: string | null; phone?: string | null };
export type OrderAdmin = {
  id: string; number: string; status: OrderStatus; paymentStatus: PayStatus; refundPending: boolean; currency: string;
  lines: { productId: string; sku: string; name: string; quantity: number; unitPrice: Money; lineTotal: Money }[];
  totals: { subtotal: Money; promoDiscount: Money; shipping: Money; freeShipping: boolean; tax: Money; taxRateBp: number; totalExclTax: Money; totalInclTax: Money };
  paymentMethod: { code: string; kind: PayKind }; paymentExpiresAt?: string | null; promoCode?: string | null;
  shippingAddress: Address; billingAddress: Address; customerEmail?: string; note?: string | null; customerReference?: string | null;
  placedAt: string; paidAt?: string | null; cancelledAt?: string | null;
  history: { kind: string; from?: string | null; to: string; at: string; actor: string; note?: string | null; reason?: string | null }[];
  payments: Intent[]; notes: { at: string; staffId: string; text: string }[];
};

export const ORDER_STATUS: Record<OrderStatus, string> = { placed: "Passée", preparing: "En préparation", shipped: "Expédiée", delivered: "Livrée", cancelled: "Annulée" };
export const ORDER_TONE: Record<OrderStatus, "info" | "warn" | "ok" | "off" | "danger"> = { placed: "info", preparing: "warn", shipped: "warn", delivered: "ok", cancelled: "off" };
export const PAY_STATUS: Record<PayStatus, string> = { pending: "En attente", paid: "Payée", partially_refunded: "Partiellement remboursée", refunded: "Remboursée", failed: "Échec", voided: "Annulé sans encaissement" };
export const PAY_TONE: Record<PayStatus, "info" | "warn" | "ok" | "off" | "danger"> = { pending: "warn", paid: "ok", partially_refunded: "info", refunded: "off", failed: "danger", voided: "off" };
export const PAY_KIND: Record<PayKind, string> = { mobile_money: "Mobile Money", card: "Carte", bank_transfer: "Virement", cash_on_delivery: "Paiement à la livraison", deferred_invoice: "Facture différée" };
export const INTENT_STATUS: Record<string, string> = { requires_action: "En attente du client", processing: "En cours", succeeded: "Reçu", failed: "Échoué", cancelled: "Abandonné", expired: "Expiré", refunded: "Remboursé", partially_refunded: "Partiellement remboursé" };

// Étapes suivantes possibles (le serveur reste juge : paiement exigé avant préparation, motif exigé pour annuler).
export const NEXT: Record<OrderStatus, OrderStatus[]> = { placed: ["preparing", "cancelled"], preparing: ["shipped", "cancelled"], shipped: ["delivered", "cancelled"], delivered: [], cancelled: [] };
export const TRANSITION_LABEL: Record<OrderStatus, string> = { placed: "", preparing: "Accepter et préparer", shipped: "Marquer expédiée", delivered: "Marquer livrée", cancelled: "Annuler" };
export const REASONS: Record<string, string> = {
  customer_request: "Demande du client", payment_failed: "Paiement échoué", stock_issue: "Problème de stock", delivery_refused: "Livraison refusée",
  lost_parcel: "Colis perdu", undeliverable: "Livraison impossible", other: "Autre",
};

export const money = (m: Money | null | undefined) =>
  m ? `${m.amount.replace(/\B(?=(\d{3})+(?!\d))/g, " ")} ${m.currency === "XOF" ? "F CFA" : m.currency}` : "—";
export const fmtDate = (d?: string | null) => (d ? new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
