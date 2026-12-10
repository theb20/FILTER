// @ts-check
// Tunnel de commande : FONCTIONS PURES (testées dans checkout.test.js).
// Les objets envoyés à l'API suivent le contrat (openapi.yaml) : Address, CreateOrderRequest, CreatePaymentRequest.
// Aucune valeur commerciale n'est codée ici : moyens de paiement, zones, TVA et seuils viennent de l'API.

/**
 * @typedef {{ line1: string, line2: string, city: string, region: string, postalCode: string, country: string, contactName: string, phone: string }} AddressForm
 * @typedef {{ code: string, kind: string, displayName: string, logoUrl: string | null, countries: string[], requiresPayerPhone: boolean, minAmount: { amount: string, currency: string } | null, maxAmount: { amount: string, currency: string } | null }} PaymentMethod
 */

/** Indicatif et pays servis aujourd'hui (même convention que la création de compte, components/AccountForm.jsx). */
export const DIAL_CODE = "+225";
export const DEFAULT_COUNTRY = "CI";
export const COUNTRY_CODES = [DEFAULT_COUNTRY];

/** Étapes du tunnel, dans l'ordre. */
export const STEPS = /** @type {const} */ (["address", "delivery", "payment", "review"]);

/** @type {AddressForm} */
export const EMPTY_ADDRESS = { line1: "", line2: "", city: "", region: "", postalCode: "", country: DEFAULT_COUNTRY, contactName: "", phone: "" };

/** Longueurs maximales du contrat (schéma Address). */
const MAX = { line1: 200, line2: 200, city: 100, region: 100, postalCode: 20 };

/** Numéro local ivoirien : 8 à 10 chiffres après l'indicatif (même règle qu'à l'inscription). */
const LOCAL_PHONE = /^\d{8,10}$/;

/** @param {string} value */
const trim = (value) => (value ?? "").trim();

/** Numéro local → E.164, ou null si vide. @param {string} local @returns {string | null} */
export function toE164(local) {
  const digits = trim(local).replace(/[\s.-]/g, "");
  return digits === "" ? null : `${DIAL_CODE}${digits}`;
}

/** E.164 → numéro local saisissable (retire l'indicatif connu). @param {string | null} e164 */
export function fromE164(e164) {
  const value = trim(e164 ?? "");
  return value.startsWith(DIAL_CODE) ? value.slice(DIAL_CODE.length) : value.replace(/^\+/, "");
}

/**
 * Erreurs d'une adresse, par champ : clé de traduction. Objet vide = adresse valable.
 * @param {AddressForm} address
 * @returns {Record<string, string>}
 */
export function addressErrors(address) {
  /** @type {Record<string, string>} */
  const errors = {};
  if (trim(address.line1) === "") errors.line1 = "checkout.err.required";
  if (trim(address.city) === "") errors.city = "checkout.err.required";
  if (!/^[A-Z]{2}$/.test(trim(address.country))) errors.country = "checkout.err.required";
  for (const [field, max] of Object.entries(MAX)) {
    if (trim(address[/** @type {keyof AddressForm} */ (field)]).length > max) errors[field] = "checkout.err.tooLong";
  }
  const phone = trim(address.phone).replace(/[\s.-]/g, "");
  if (phone !== "" && !LOCAL_PHONE.test(phone)) errors.phone = "auth.err.phone";
  return errors;
}

/**
 * Adresse du formulaire → schéma `Address` du contrat (champs optionnels vides = null).
 * @param {AddressForm} address
 */
export function toApiAddress(address) {
  return {
    line1: trim(address.line1),
    line2: trim(address.line2) || null,
    city: trim(address.city),
    region: trim(address.region) || null,
    postalCode: trim(address.postalCode) || null,
    country: trim(address.country),
    contactName: trim(address.contactName) || null,
    phone: toE164(address.phone),
  };
}

/**
 * Pré-remplissage depuis le compte connecté : seulement ce que le compte contient déjà
 * (nom du contact, téléphone, pays de l'entreprise). Rien n'est deviné.
 * @param {any} user profil `Me` ou null
 * @returns {AddressForm}
 */
export function prefillAddress(user) {
  if (!user) return { ...EMPTY_ADDRESS };
  const contactName = [user.firstName, user.lastName].map(trim).filter(Boolean).join(" ");
  return {
    ...EMPTY_ADDRESS,
    contactName,
    phone: fromE164(user.phone),
    country: trim(user.company?.country) || DEFAULT_COUNTRY,
  };
}

/** Nombre d'adresses gardées dans le navigateur (les plus récentes). */
export const MAX_SAVED_ADDRESSES = 5;

/** Empreinte d'une adresse, pour reconnaître deux fois la même. @param {AddressForm} address */
export function addressSignature(address) {
  return [address.line1, address.line2, address.city, address.region, address.postalCode, address.country]
    .map((v) => trim(v).toLocaleLowerCase())
    .join("|");
}

/** Étiquette courte d'une adresse enregistrée. @param {AddressForm} address */
export function addressSummary(address) {
  return [trim(address.line1), trim(address.city)].filter(Boolean).join(", ");
}

/**
 * Ajoute (ou remonte) une adresse dans la liste gardée : la plus récente en tête, sans doublon,
 * et au plus MAX_SAVED_ADDRESSES. Fonction pure : elle ne modifie pas la liste reçue.
 * @param {AddressForm[]} list @param {AddressForm} address
 */
export function upsertAddress(list, address) {
  const signature = addressSignature(address);
  const rest = list.filter((a) => addressSignature(a) !== signature);
  return [{ ...address }, ...rest].slice(0, MAX_SAVED_ADDRESSES);
}

/** Adresse de facturation retenue : celle de livraison si la case « identique » est cochée.
 * @param {AddressForm} shipping @param {AddressForm} billing @param {boolean} sameAsShipping */
export const effectiveBilling = (shipping, billing, sameAsShipping) => (sameAsShipping ? shipping : billing);

/** @param {{ amount: string, currency: string } | null | undefined} money @returns {number | null} */
export function moneyToNumber(money) {
  if (!money) return null;
  const n = Number(money.amount);
  return Number.isFinite(n) ? n : null;
}

/**
 * Le montant de la commande entre-t-il dans les bornes du moyen de paiement ?
 * @param {PaymentMethod | null} method
 * @param {number} total montant à payer (unités mineures, même devise que les bornes)
 * @returns {null | { bound: "min" | "max", amount: number }}
 */
export function amountOutOfRange(method, total) {
  if (!method) return null;
  const min = moneyToNumber(method.minAmount);
  const max = moneyToNumber(method.maxAmount);
  if (min !== null && total < min) return { bound: "min", amount: min };
  if (max !== null && total > max) return { bound: "max", amount: max };
  return null;
}

/** Le moyen choisi exige-t-il le numéro du payeur ? @param {PaymentMethod | null} method */
export const needsPayerPhone = (method) => Boolean(method?.requiresPayerPhone);

/**
 * Ce qui bloque chaque étape : un objet vide par étape = étape complète.
 * @param {{
 *   shipping: AddressForm, billing: AddressForm, sameBilling: boolean,
 *   zoneId: string, method: PaymentMethod | null, payerPhone: string,
 *   total: number, acceptTerms: boolean,
 * }} state
 * @returns {Record<typeof STEPS[number], Record<string, string>>}
 */
export function checkoutErrors(state) {
  const { shipping, billing, sameBilling, zoneId, method, payerPhone, total, acceptTerms } = state;
  /** @type {Record<string, string>} */
  const address = {};
  for (const [field, key] of Object.entries(addressErrors(shipping))) address[`shipping.${field}`] = key;
  if (!sameBilling) {
    for (const [field, key] of Object.entries(addressErrors(billing))) address[`billing.${field}`] = key;
  }

  /** @type {Record<string, string>} */
  const delivery = {};
  if (trim(zoneId) === "") delivery.zone = "checkout.err.zone";

  /** @type {Record<string, string>} */
  const payment = {};
  if (!method) payment.method = "checkout.err.method";
  else {
    const phone = trim(payerPhone).replace(/[\s.-]/g, "");
    if (needsPayerPhone(method) && phone === "") payment.payerPhone = "checkout.err.required";
    else if (phone !== "" && !LOCAL_PHONE.test(phone)) payment.payerPhone = "auth.err.phone";
    const range = amountOutOfRange(method, total);
    if (range) payment.method = range.bound === "min" ? "checkout.err.amountMin" : "checkout.err.amountMax";
  }

  /** @type {Record<string, string>} */
  const review = {};
  if (!acceptTerms) review.acceptTerms = "checkout.err.terms";

  return { address, delivery, payment, review };
}

/**
 * Première étape incomplète (celle sur laquelle ouvrir le tunnel), ou null si tout est prêt.
 * @param {Record<typeof STEPS[number], Record<string, string>>} errors
 */
export function firstIncompleteStep(errors) {
  for (const step of STEPS) {
    if (Object.keys(errors[step]).length > 0) return step;
  }
  return null;
}

/** Peut-on accéder à cette étape ? Oui si toutes celles qui précèdent sont complètes.
 * @param {typeof STEPS[number]} step
 * @param {Record<typeof STEPS[number], Record<string, string>>} errors */
export function canReachStep(step, errors) {
  for (const previous of STEPS) {
    if (previous === step) return true;
    if (Object.keys(errors[previous]).length > 0) return false;
  }
  return true;
}

/**
 * Corps de `POST /orders` (schéma CreateOrderRequest). Le panier, les prix et les totaux
 * sont pris côté serveur : on n'envoie ni lignes ni montants.
 * @param {{ shipping: AddressForm, billing: AddressForm, sameBilling: boolean, methodCode: string, customerReference: string, note: string }} state
 */
export function buildOrderRequest({ shipping, billing, sameBilling, methodCode, customerReference, note }) {
  return {
    shippingAddress: toApiAddress(shipping),
    billingAddress: toApiAddress(effectiveBilling(shipping, billing, sameBilling)),
    paymentMethodCode: methodCode,
    customerReference: trim(customerReference).slice(0, 100) || null,
    note: trim(note).slice(0, 500) || null,
    acceptTerms: true,
  };
}

/**
 * Corps de `POST /payments` (schéma CreatePaymentRequest).
 * @param {{ orderId: string, methodCode: string, payerPhone: string, origin: string }} state
 */
export function buildPaymentRequest({ orderId, methodCode, payerPhone, origin }) {
  return {
    orderId,
    methodCode,
    returnUrl: `${origin}/commande/${orderId}`,
    cancelUrl: `${origin}/commande/${orderId}?paiement=annule`,
    payerPhone: toE164(payerPhone),
  };
}

/** Étapes du suivi logistique d'une commande (schéma OrderStatus), dans l'ordre. */
export const ORDER_FLOW = /** @type {const} */ (["placed", "preparing", "shipped", "delivered"]);

/** Index de l'étape courante dans ORDER_FLOW ; une commande annulée reste sur sa première étape.
 * @param {string} status */
export function orderStepIndex(status) {
  const index = ORDER_FLOW.indexOf(/** @type {any} */ (status));
  return index === -1 ? 0 : index;
}

/** Statuts dans lesquels le client peut demander l'annulation (défaut du contrat : `placed`).
 * Le serveur reste juge : un refus revient en 409/422 et le message est affiché tel quel. */
export const CANCELLABLE_STATUSES = /** @type {const} */ (["placed"]);

/** @param {{ status: string }} order */
export const canCancelOrder = (order) => CANCELLABLE_STATUSES.includes(/** @type {any} */ (order.status));

/**
 * « En retard » n'est pas un statut : il se calcule (paiement en attente et échéance dépassée).
 * @param {{ paymentStatus: string, dueAt?: string | null }} order @param {Date} now
 */
export function isPaymentOverdue(order, now) {
  if (order.paymentStatus !== "pending" || !order.dueAt) return false;
  const due = new Date(order.dueAt).getTime();
  return Number.isFinite(due) && due < now.getTime();
}

/** Couleur de la pastille d'état logistique. @param {string} status */
export function orderTone(status) {
  if (status === "delivered") return "success";
  if (status === "cancelled") return "warning";
  if (status === "shipped") return "info";
  return "neutral";
}

/** Couleur de la pastille de paiement. @param {string} paymentStatus */
export function paymentTone(paymentStatus) {
  if (paymentStatus === "paid") return "success";
  if (paymentStatus === "failed") return "danger";
  if (paymentStatus === "pending") return "neutral";
  return "info";
}

/** Pages à proposer autour de la page courante (pagination compacte, jamais hors bornes).
 * @param {number} page @param {number} totalPages @param {number} span */
export function pageWindow(page, totalPages, span = 2) {
  if (totalPages <= 0) return [];
  const first = Math.max(1, Math.min(page - span, totalPages - span * 2));
  const last = Math.min(totalPages, Math.max(page + span, span * 2 + 1));
  const pages = [];
  for (let p = first; p <= last; p += 1) pages.push(p);
  return pages;
}
