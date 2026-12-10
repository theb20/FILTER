// @ts-check
// Commandes et paiements : appels au gateway selon le contrat (/orders, /payments, /payment-methods).
// Ces routes ne sont pas encore servies par le gateway (périmètre ogen) : une réponse 404/501 est
// rendue comme l'erreur « unavailable » et le tunnel l'affiche clairement. AUCUNE commande n'est simulée.
import { request } from "./api.js";
import { useAuth } from "../store/authStore.js";

const call = (/** @type {string} */ path, /** @type {any} */ opts) => useAuth.getState().call(path, opts);

/** @typedef {"auth" | "unavailable" | "unreachable" | "conflict" | "rejected" | "throttle"} OrderError */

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
  if (r.status === 409) return { ok: false, error: "conflict", fields, code: r.code };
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
