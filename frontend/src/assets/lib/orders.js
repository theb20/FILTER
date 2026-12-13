// @ts-check
// Commandes et paiements : appels au gateway selon le contrat (/orders, /payments, /payment-methods).
// Si le service de commande est absent (réponse 404/501), l'erreur « unavailable » est affichée clairement par le
// tunnel. AUCUNE commande n'est simulée.
import { request } from "./api.js";
import { useAuth } from "../store/authStore.js";

const call = (/** @type {string} */ path, /** @type {any} */ opts) => useAuth.getState().call(path, opts);

/** @typedef {"auth" | "unavailable" | "unreachable" | "conflict" | "outOfStock" | "rejected" | "throttle"} OrderError */

/**
 * Traduit un échec HTTP en cause lisible par la page.
 * @param {{ status: number, code?: string, fields?: Array<{ code: string, field?: string }> }} r
 * @returns {{ ok: false, error: OrderError, fields: Array<{ code: string, field?: string }>, code?: string }}
 */
function failure(r) {
  const fields = r.fields ?? [];
  if (r.status === 0) return { ok: false, error: "unreachable", fields };
  if (r.status === 401) return { ok: false, error: "auth", fields };
  if (r.status === 404 || r.status === 405 || r.status === 501) return { ok: false, error: "unavailable", fields };
  if (r.status === 409) return { ok: false, error: r.code === "OUT_OF_STOCK" ? "outOfStock" : "conflict", fields, code: r.code };
  if (r.status === 429) return { ok: false, error: "throttle", fields };
  if (r.status === 400 || r.status === 403 || r.status === 422) return { ok: false, error: "rejected", fields, code: r.code };
  return { ok: false, error: "unavailable", fields };
}

/** Clé d'idempotence d'une tentative (en-tête `Idempotency-Key`, exigé par le contrat). */
export function newIdempotencyKey() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `ff-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Moyens de paiement réellement activés pour un pays (et pour le client, s'il est connecté).
 * @param {string} country code ISO 3166-1 alpha-2
 * @returns {Promise<{ ok: true, methods: import("./checkout.js").PaymentMethod[] } | { ok: false, error: OrderError }>}
 */
export async function fetchPaymentMethods(country) {
  const path = `/payment-methods?country=${encodeURIComponent(country)}`;
  const authenticated = useAuth.getState().status === "authenticated";
  const r = authenticated ? await call(path) : await request(path);
  if (!r.ok) return { ok: false, error: failure(r).error };
  return { ok: true, methods: Array.isArray(r.data) ? r.data : [] };
}

/**
 * Aligne le panier SERVEUR sur le panier de ce navigateur, juste avant de commander : la commande est passée
 * depuis le panier serveur (prix relus au catalogue, stock vérifié), et le navigateur reste la source de ce que
 * la personne a choisi. Lignes ajoutées, quantités corrigées, lignes en trop retirées ; puis zone et code promo.
 * Les articles « mis de côté » ne sont pas touchés. Aucun prix n'est envoyé : le serveur fait foi.
 * @param {{ items: Array<{ id: string, quantity: number }>, zone: string, promoCode: string | null }} local
 * @returns {Promise<{ ok: true, cart: any } | ReturnType<typeof failure>>}
 */
export async function syncServerCart({ items, zone, promoCode }) {
  let r = await call("/cart");
  if (!r.ok) return failure(r);
  let cart = r.data;
  const step = async (/** @type {string} */ path, /** @type {any} */ opts) => {
    r = await call(path, opts);
    if (r.ok) cart = r.data;
    return r.ok;
  };
  const wanted = new Map(items.map((i) => [i.id, i.quantity]));
  for (const line of cart.items ?? []) {
    if (!wanted.has(line.productId) && !(await step(`/cart/items/${encodeURIComponent(line.productId)}`, { method: "DELETE" }))) return failure(r);
  }
  const current = new Map((cart.items ?? []).map((/** @type {any} */ l) => [l.productId, l.quantity]));
  for (const [productId, quantity] of wanted) {
    const have = current.get(productId);
    const ok =
      have === undefined
        ? await step("/cart/items", { method: "POST", body: { productId, quantity } })
        : have === quantity || (await step(`/cart/items/${encodeURIComponent(productId)}`, { method: "PATCH", body: { quantity } }));
    if (!ok) return failure(r);
  }
  if (zone && cart.zoneCode !== zone && !(await step("/cart/zone", { method: "PUT", body: { zoneCode: zone } }))) return failure(r);
  const code = promoCode ? promoCode.trim().toUpperCase() : "";
  if (code && cart.promoCode !== code && !(await step("/cart/promo", { method: "POST", body: { code } }))) return failure(r);
  if (!code && cart.promoCode && !(await step("/cart/promo", { method: "DELETE" }))) return failure(r);
  return { ok: true, cart };
}

/**
 * Passe la commande depuis le panier serveur. Le serveur fige prix, taxes et taux de change.
 * @param {ReturnType<typeof import("./checkout.js").buildOrderRequest>} body
 * @param {string} idempotencyKey la même clé rejouée renvoie la même commande
 * @returns {Promise<{ ok: true, order: any } | ReturnType<typeof failure>>}
 */
export async function placeOrder(body, idempotencyKey) {
  const r = await call("/orders", { method: "POST", body, headers: { "Idempotency-Key": idempotencyKey } });
  return r.ok ? { ok: true, order: r.data } : failure(r);
}

/**
 * Initie le paiement d'une commande (redirection, invite mobile money ou instructions de virement).
 * @param {ReturnType<typeof import("./checkout.js").buildPaymentRequest>} body
 * @param {string} idempotencyKey
 * @returns {Promise<{ ok: true, intent: any } | ReturnType<typeof failure>>}
 */
export async function startPayment(body, idempotencyKey) {
  const r = await call("/payments", { method: "POST", body, headers: { "Idempotency-Key": idempotencyKey } });
  return r.ok ? { ok: true, intent: r.data } : failure(r);
}

// Paiement en cours d'une commande, gardé le temps de l'onglet : au retour du prestataire (Mobile Money), la page de
// la commande le relit pour constater le paiement sans attendre. Aucune donnée sensible : un identifiant opaque.
const paymentSlot = (/** @type {string} */ orderId) => `ff-payment:${orderId}`;

/** @param {string} orderId @param {string} paymentId */
export function rememberPayment(orderId, paymentId) {
  try { sessionStorage.setItem(paymentSlot(orderId), paymentId); } catch { /* stockage indisponible : simple confort perdu */ }
}

/** @param {string} orderId @returns {string | null} */
export function rememberedPayment(orderId) {
  try { return sessionStorage.getItem(paymentSlot(orderId)); } catch { return null; }
}

/** Détail d'une commande. @param {string} id */
export async function fetchOrder(id) {
  const r = await call(`/orders/${encodeURIComponent(id)}`);
  return r.ok ? { ok: true, order: r.data } : failure(r);
}

/** Suivi d'un paiement. @param {string} id */
export async function fetchPayment(id) {
  const r = await call(`/payments/${encodeURIComponent(id)}`);
  return r.ok ? { ok: true, intent: r.data } : failure(r);
}

/**
 * Mes commandes, page par page (`GET /orders`).
 * @param {{ page?: number, pageSize?: number, status?: string }} [query]
 */
export async function fetchMyOrders(query = {}) {
  const params = new URLSearchParams();
  params.set("page", String(query.page ?? 1));
  params.set("pageSize", String(query.pageSize ?? 10));
  if (query.status) params.set("status", query.status);
  const r = await call(`/orders?${params.toString()}`);
  return r.ok ? { ok: true, items: r.data.items ?? [], page: r.data.page } : failure(r);
}

/** Demande l'annulation d'une commande ; le serveur reste juge (409/422 si ce n'est plus possible). @param {string} id */
export async function cancelOrder(id) {
  const r = await call(`/orders/${encodeURIComponent(id)}/cancel`, { method: "POST" });
  return r.ok ? { ok: true, order: r.data } : failure(r);
}
