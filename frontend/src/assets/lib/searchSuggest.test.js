import { describe, expect, it } from "vitest";
import { editDistance, fold, ghostCompletion, highlight, near, refKey, scoreLabel, scoreProduct, suggest, words } from "./searchSuggest.js";

const p = (id, name, reference, brand, categoryName, extra = {}) => ({
  id, slug: `s-${id}`, name, reference, brand, categoryName, image: null, inStock: true, crossRefs: [], compat: [], ...extra,
});

const PRODUCTS = [
  p("1", "Filtre à huile moteur", "SH 63029", "Mann", "Filtres à huile", { crossRefs: ["Donaldson P550425"] }),
  p("2", "Filtre à air primaire", "AF25550", "Donaldson", "Filtres à air", { inStock: false }),
  p("3", "Filtre à carburant séparateur", "FS19624", "Fleetguard", "Filtres à carburant"),
  p("4", "Joint de culasse", "JC-100", "Mann", "Joints"),
];
const BRANDS = [{ slug: "mann", name: "Mann", logoUrl: null }, { slug: "donaldson", name: "Donaldson", logoUrl: null }];
const CATEGORIES = [{ slug: "huile", name: "Filtres à huile" }, { slug: "air", name: "Filtres à air" }];
const INDEX = { products: PRODUCTS, brands: BRANDS, categories: CATEGORIES };

describe("normalisation", () => {
  it("replie accents et casse", () => expect(fold("Filtre à HUILE")).toBe("filtre a huile"));
  it("réduit une référence à ses lettres et chiffres", () => {
    expect(refKey("SH 63029")).toBe("sh63029");
    expect(refKey("sh-63029")).toBe("sh63029");
  });
  it("découpe en mots", () => expect(words("Filtre à air, 10 µm")).toEqual(["filtre", "a", "air", "10", "m"]));
});

describe("editDistance", () => {
  it("compte les corrections", () => {
    expect(editDistance("filtre", "filtre")).toBe(0);
    expect(editDistance("filtre", "filter")).toBe(2);
    expect(editDistance("huile", "huile")).toBe(0);
    expect(editDistance("huile", "huille")).toBe(1);
  });
  it("abandonne au-delà de la borne", () => expect(editDistance("filtre", "joint", 2)).toBe(3));
});

describe("near", () => {
  it("tolère une faute", () => expect(near("huile", "huille")).toBe(true));
  it("accepte une saisie incomplète fautive", () => expect(near("filtration", "filtr")).toBe(true));
  it("refuse les termes trop courts", () => expect(near("filtre", "fi")).toBe(false));
  it("refuse deux mots différents", () => expect(near("joint", "filtre")).toBe(false));
});

describe("scoreProduct", () => {
  it("place la référence exacte au-dessus de tout", () => {
    const refScore = scoreProduct(PRODUCTS[0], "sh63029");
    expect(refScore).toBeGreaterThan(scoreProduct(PRODUCTS[0], "filtre"));
    expect(scoreProduct(PRODUCTS[0], "SH 63029")).toBe(refScore); // espaces et tirets ignorés
  });
  it("reconnaît une référence croisée", () => expect(scoreProduct(PRODUCTS[0], "P550425")).toBeGreaterThan(500));
  it("reconnaît un début de référence", () => expect(scoreProduct(PRODUCTS[1], "af255")).toBeGreaterThan(500));
  it("exige que tous les mots saisis soient retrouvés", () => {
    expect(scoreProduct(PRODUCTS[0], "filtre huile")).toBeGreaterThan(0);
    expect(scoreProduct(PRODUCTS[0], "filtre carburant")).toBe(0);
  });
  it("cherche aussi dans la marque et la catégorie", () => {
    expect(scoreProduct(PRODUCTS[0], "mann")).toBeGreaterThan(0);
    expect(scoreProduct(PRODUCTS[1], "donaldson air")).toBeGreaterThan(0);
  });
  it("pardonne une faute de frappe, mais moins bien qu'une saisie juste", () => {
    expect(scoreProduct(PRODUCTS[0], "huille")).toBeGreaterThan(0);
    expect(scoreProduct(PRODUCTS[0], "huille")).toBeLessThan(scoreProduct(PRODUCTS[0], "huile"));
  });
  it("ignore une saisie sans rapport", () => expect(scoreProduct(PRODUCTS[0], "pneu")).toBe(0));
  it("renvoie 0 sur une saisie vide", () => expect(scoreProduct(PRODUCTS[0], "   ")).toBe(0));
  it("favorise le produit disponible à correspondance égale", () => {
    const a = p("a", "Filtre à air primaire", "X1", "Mann", "Filtres à air");
    const b = p("b", "Filtre à air primaire", "X2", "Mann", "Filtres à air", { inStock: false });
    expect(scoreProduct(a, "filtre air")).toBeGreaterThan(scoreProduct(b, "filtre air"));
  });
});

describe("scoreLabel", () => {
  it("classe exact, début, puis mot", () => {
    expect(scoreLabel("Mann", "mann")).toBeGreaterThan(scoreLabel("Mann", "man"));
    expect(scoreLabel("Filtres à huile", "huile")).toBeGreaterThan(0);
    expect(scoreLabel("Mann", "bosch")).toBe(0);
  });
});

describe("suggest", () => {
  it("ne propose rien sous deux caractères", () => expect(suggest("f", INDEX)).toEqual([]));
  it("met le produit visé en tête sur une référence", () => {
    const hints = suggest("sh63029", INDEX);
    expect(hints[0]).toMatchObject({ kind: "product", label: "Filtre à huile moteur", to: "/produit/s-1" });
  });
  it("mélange produits, marques et catégories", () => {
    const kinds = new Set(suggest("filtre a huile", INDEX).map((h) => h.kind));
    expect(kinds.has("product")).toBe(true);
    expect(kinds.has("category")).toBe(true);
  });
  it("remonte une marque nommée exactement avant les produits", () => {
    expect(suggest("donaldson", INDEX)[0]).toMatchObject({ kind: "brand", label: "Donaldson" });
  });
  it("limite le nombre de suggestions", () => {
    expect(suggest("filtre", INDEX, { products: 2, brands: 0, categories: 0 })).toHaveLength(2);
  });
  it("renvoie une liste vide sur une saisie sans rapport", () => expect(suggest("zzzzz", INDEX)).toEqual([]));
  it("fonctionne sans marques ni catégories", () => {
    expect(suggest("sh63029", { products: PRODUCTS })).toHaveLength(1);
  });
  it("retombe sur /card quand le produit n'a pas de slug", () => {
    const hints = suggest("ZZ4210", { products: [p("9", "Filtre spécial", "ZZ4210", "Mann", "Filtres", { slug: "" })] });
    expect(hints[0].to).toBe("/card?id=9");
  });
});

describe("ghostCompletion", () => {
  it("complète la meilleure suggestion", () => {
    const hints = suggest("joint", INDEX);
    expect(ghostCompletion("joint", hints)).toBe(" de culasse");
  });
  it("ne complète pas quand le libellé ne commence pas par la saisie", () => {
    expect(ghostCompletion("huile", suggest("huile", INDEX))).toBe("");
  });
  it("ne complète rien sans suggestion", () => expect(ghostCompletion("abc", [])).toBe(""));
});

describe("highlight", () => {
  it("marque les morceaux saisis", () => {
    expect(highlight("Filtre à huile", "huile")).toEqual([
      { text: "Filtre à ", hit: false },
      { text: "huile", hit: true },
    ]);
  });
  it("ignore les accents", () => expect(highlight("Séparateur", "separ")[0]).toEqual({ text: "Sépar", hit: true }));
  it("laisse le texte intact sans saisie utile", () => expect(highlight("Filtre", "")).toEqual([{ text: "Filtre", hit: false }]));
});
