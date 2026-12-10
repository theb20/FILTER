import { describe, expect, it } from "vitest";
import {
  DEFAULT_COUNTRY,
  EMPTY_ADDRESS,
  addressErrors,
  amountOutOfRange,
  buildOrderRequest,
  buildPaymentRequest,
  MAX_SAVED_ADDRESSES,
  addressSignature,
  addressSummary,
  canCancelOrder,
  canReachStep,
  checkoutErrors,
  firstIncompleteStep,
  isPaymentOverdue,
  pageWindow,
  fromE164,
  orderStepIndex,
  prefillAddress,
  toApiAddress,
  toE164,
  upsertAddress,
} from "./checkout.js";

/** Adresse minimale valable. */
const filled = { ...EMPTY_ADDRESS, line1: "Zone industrielle de Yopougon, lot 12", city: "Abidjan" };

const method = (over = {}) => ({
  code: "mobile_money:orange", kind: "mobile_money", displayName: "Orange Money", logoUrl: null,
  countries: ["CI"], requiresPayerPhone: true, minAmount: null, maxAmount: null, ...over,
});

const state = (over = {}) => ({
  shipping: filled, billing: EMPTY_ADDRESS, sameBilling: true, zoneId: "abidjan",
  method: method({ requiresPayerPhone: false }), payerPhone: "", total: 100000, acceptTerms: true, ...over,
});

describe("addressErrors", () => {
  it("exige la rue, la ville et un pays ISO", () => {
    expect(addressErrors(filled)).toEqual({});
    expect(addressErrors({ ...EMPTY_ADDRESS })).toEqual({ line1: "checkout.err.required", city: "checkout.err.required" });
    expect(addressErrors({ ...filled, country: "" }).country).toBe("checkout.err.required");
  });

  it("refuse un numéro local hors 8–10 chiffres et accepte les séparateurs", () => {
    expect(addressErrors({ ...filled, phone: "0701234567" })).toEqual({});
    expect(addressErrors({ ...filled, phone: "07 01 23 45 67" })).toEqual({});
    expect(addressErrors({ ...filled, phone: "123" }).phone).toBe("auth.err.phone");
  });

  it("signale un champ plus long que le contrat", () => {
    expect(addressErrors({ ...filled, city: "a".repeat(101) }).city).toBe("checkout.err.tooLong");
  });
});

describe("téléphone", () => {
  it("passe du numéro local au format E.164 et revient", () => {
    expect(toE164("07 01 23 45 67")).toBe("+2250701234567");
    expect(toE164("  ")).toBeNull();
    expect(fromE164("+2250701234567")).toBe("0701234567");
    expect(fromE164(null)).toBe("");
  });
});

describe("toApiAddress", () => {
  it("met null (et non une chaîne vide) sur les champs optionnels", () => {
    expect(toApiAddress(filled)).toEqual({
      line1: "Zone industrielle de Yopougon, lot 12", line2: null, city: "Abidjan",
      region: null, postalCode: null, country: DEFAULT_COUNTRY, contactName: null, phone: null,
    });
  });
});

describe("prefillAddress", () => {
  it("ne reprend que ce que le compte contient", () => {
    expect(prefillAddress(null)).toEqual(EMPTY_ADDRESS);
    expect(prefillAddress({ firstName: "Kouassi", lastName: "Yao", phone: "+2250701234567", company: { country: "CI" } }))
      .toEqual({ ...EMPTY_ADDRESS, contactName: "Kouassi Yao", phone: "0701234567", country: "CI" });
    expect(prefillAddress({ firstName: null, lastName: null, phone: null }).contactName).toBe("");
  });
});

describe("amountOutOfRange", () => {
  it("compare le total aux bornes du moyen de paiement", () => {
    expect(amountOutOfRange(method(), 5000)).toBeNull();
    expect(amountOutOfRange(method({ minAmount: { amount: "10000", currency: "XOF" } }), 5000)).toEqual({ bound: "min", amount: 10000 });
    expect(amountOutOfRange(method({ maxAmount: { amount: "10000", currency: "XOF" } }), 20000)).toEqual({ bound: "max", amount: 10000 });
    expect(amountOutOfRange(null, 20000)).toBeNull();
  });
});

describe("checkoutErrors", () => {
  it("ne bloque rien quand tout est renseigné", () => {
    expect(firstIncompleteStep(checkoutErrors(state()))).toBeNull();
  });

  it("préfixe les erreurs d'adresse et ignore la facturation quand elle est identique", () => {
    const errors = checkoutErrors(state({ shipping: EMPTY_ADDRESS }));
    expect(errors.address["shipping.line1"]).toBe("checkout.err.required");
    expect(Object.keys(errors.address).some((k) => k.startsWith("billing."))).toBe(false);
  });

  it("valide la facturation distincte quand la case est décochée", () => {
    const errors = checkoutErrors(state({ sameBilling: false }));
    expect(errors.address["billing.line1"]).toBe("checkout.err.required");
  });

  it("exige le numéro du payeur quand le moyen le demande", () => {
    expect(checkoutErrors(state({ method: method() })).payment.payerPhone).toBe("checkout.err.required");
    expect(checkoutErrors(state({ method: method(), payerPhone: "0701234567" })).payment).toEqual({});
  });

  it("exige un moyen, une zone et les CGV", () => {
    expect(checkoutErrors(state({ method: null })).payment.method).toBe("checkout.err.method");
    expect(checkoutErrors(state({ zoneId: "" })).delivery.zone).toBe("checkout.err.zone");
    expect(checkoutErrors(state({ acceptTerms: false })).review.acceptTerms).toBe("checkout.err.terms");
  });

  it("renvoie la première étape incomplète dans l'ordre du tunnel", () => {
    expect(firstIncompleteStep(checkoutErrors(state({ shipping: EMPTY_ADDRESS, method: null })))).toBe("address");
    expect(firstIncompleteStep(checkoutErrors(state({ method: null })))).toBe("payment");
    expect(firstIncompleteStep(checkoutErrors(state({ acceptTerms: false })))).toBe("review");
  });

  it("n'autorise une étape que si les précédentes sont complètes", () => {
    const errors = checkoutErrors(state({ shipping: EMPTY_ADDRESS }));
    expect(canReachStep("address", errors)).toBe(true);
    expect(canReachStep("payment", errors)).toBe(false);
    expect(canReachStep("review", checkoutErrors(state({ acceptTerms: false })))).toBe(true);
  });
});

describe("corps envoyés à l'API", () => {
  it("construit CreateOrderRequest sans lignes ni montants", () => {
    const body = buildOrderRequest({
      shipping: filled, billing: EMPTY_ADDRESS, sameBilling: true,
      methodCode: "mobile_money:orange", customerReference: " BC-2026-014 ", note: "",
    });
    expect(body).toEqual({
      shippingAddress: toApiAddress(filled),
      billingAddress: toApiAddress(filled),
      paymentMethodCode: "mobile_money:orange",
      customerReference: "BC-2026-014",
      note: null,
      acceptTerms: true,
    });
  });

  it("utilise l'adresse de facturation distincte quand elle est saisie", () => {
    const billing = { ...filled, line1: "Siège, Plateau", city: "Abidjan" };
    const body = buildOrderRequest({ shipping: filled, billing, sameBilling: false, methodCode: "card:x", customerReference: "", note: "Livrer le matin" });
    expect(body.billingAddress.line1).toBe("Siège, Plateau");
    expect(body.note).toBe("Livrer le matin");
  });

  it("construit CreatePaymentRequest avec les adresses de retour du site", () => {
    expect(buildPaymentRequest({ orderId: "abc", methodCode: "mobile_money:orange", payerPhone: "0701234567", origin: "https://exemple.test" })).toEqual({
      orderId: "abc",
      methodCode: "mobile_money:orange",
      returnUrl: "https://exemple.test/commande/abc",
      cancelUrl: "https://exemple.test/commande/abc?paiement=annule",
      payerPhone: "+2250701234567",
    });
  });
});

describe("orderStepIndex", () => {
  it("place la commande sur son étape logistique", () => {
    expect(orderStepIndex("placed")).toBe(0);
    expect(orderStepIndex("shipped")).toBe(2);
    expect(orderStepIndex("delivered")).toBe(3);
    expect(orderStepIndex("cancelled")).toBe(0);
  });
});

describe("adresses enregistrées", () => {
  it("reconnaît deux fois la même adresse, casse et espaces mis à part", () => {
    expect(addressSignature(filled)).toBe(addressSignature({ ...filled, line1: "  ZONE INDUSTRIELLE DE YOPOUGON, LOT 12 " }));
    expect(addressSignature(filled)).not.toBe(addressSignature({ ...filled, city: "Bouaké" }));
  });

  it("ignore le destinataire et le téléphone dans l'empreinte", () => {
    expect(addressSignature({ ...filled, contactName: "Kouassi", phone: "0701234567" })).toBe(addressSignature(filled));
  });

  it("met la plus récente en tête, sans doublon", () => {
    const autre = { ...filled, line1: "Siège, Plateau" };
    const list = upsertAddress(upsertAddress([], filled), autre);
    expect(list.map((a) => a.line1)).toEqual(["Siège, Plateau", "Zone industrielle de Yopougon, lot 12"]);
    expect(upsertAddress(list, filled).map((a) => a.line1)).toEqual(["Zone industrielle de Yopougon, lot 12", "Siège, Plateau"]);
  });

  it("ne garde que les plus récentes et laisse la liste reçue intacte", () => {
    let list = [];
    for (let i = 0; i < MAX_SAVED_ADDRESSES + 3; i += 1) list = upsertAddress(list, { ...filled, line1: `Rue ${i}` });
    expect(list).toHaveLength(MAX_SAVED_ADDRESSES);
    expect(list[0].line1).toBe(`Rue ${MAX_SAVED_ADDRESSES + 2}`);
    const before = [...list];
    upsertAddress(list, { ...filled, line1: "Rue neuve" });
    expect(list).toEqual(before);
  });

  it("résume une adresse par sa rue et sa ville", () => {
    expect(addressSummary(filled)).toBe("Zone industrielle de Yopougon, lot 12, Abidjan");
  });
});

describe("vue « mes commandes »", () => {
  const now = new Date("2026-12-08T10:00:00Z");

  it("n'autorise l'annulation que sur une commande enregistrée", () => {
    expect(canCancelOrder({ status: "placed" })).toBe(true);
    expect(canCancelOrder({ status: "shipped" })).toBe(false);
    expect(canCancelOrder({ status: "cancelled" })).toBe(false);
  });

  it("calcule le retard de paiement au lieu d'en faire un statut", () => {
    expect(isPaymentOverdue({ paymentStatus: "pending", dueAt: "2026-12-01T00:00:00Z" }, now)).toBe(true);
    expect(isPaymentOverdue({ paymentStatus: "pending", dueAt: "2026-12-31T00:00:00Z" }, now)).toBe(false);
    expect(isPaymentOverdue({ paymentStatus: "paid", dueAt: "2026-12-01T00:00:00Z" }, now)).toBe(false);
    expect(isPaymentOverdue({ paymentStatus: "pending", dueAt: null }, now)).toBe(false);
  });

  it("propose une fenêtre de pages qui reste dans les bornes", () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(1, 3)).toEqual([1, 2, 3]);
    expect(pageWindow(1, 10)).toEqual([1, 2, 3, 4, 5]);
    expect(pageWindow(7, 10)).toEqual([5, 6, 7, 8, 9]);
    expect(pageWindow(10, 10)).toEqual([6, 7, 8, 9, 10]);
    expect(pageWindow(1, 0)).toEqual([]);
  });
});
