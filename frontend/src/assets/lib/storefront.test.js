import { describe, expect, it } from "vitest";
import { countdownParts, discountPercent, elapsedPercent, heroWindow, indexOffers, productsInCategory, ratingsById, splitHeroCards } from "./storefront.js";

const NOW = Date.parse("2026-12-09T12:00:00Z");

describe("discountPercent", () => {
  it("calcule la remise arrondie", () => {
    expect(discountPercent(83, 100)).toBe(17);
    expect(discountPercent(43867, 47967)).toBe(9);
  });
  it("n'affiche rien sans prix de référence supérieur", () => {
    expect(discountPercent(100, null)).toBeNull();
    expect(discountPercent(100, 100)).toBeNull();
    expect(discountPercent(100, 90)).toBeNull();
    expect(discountPercent(0, 100)).toBeNull();
    expect(discountPercent(99.8, 100)).toBeNull(); // moins de 1 %
  });
  it("n'affiche rien pour un prix sur devis", () => {
    expect(discountPercent(80, 100, true)).toBeNull();
  });
});

describe("splitHeroCards", () => {
  it("range chaque carte à son emplacement, le carrousel par défaut", () => {
    const s = splitHeroCards([{ id: 1 }, { id: 2, placement: "promo" }, { id: 3, placement: "wide" }, { id: 4, placement: "side" }, { id: 5, placement: "inconnu" }, { id: 6, placement: "floating" }, { id: 7, placement: "shortcut" }]);
    expect(s.hero.map((c) => c.id)).toEqual([1, 5]);
    expect(s.promo.map((c) => c.id)).toEqual([2]);
    expect(s.side.map((c) => c.id)).toEqual([4]);
    expect(s.wide.map((c) => c.id)).toEqual([3]);
    expect(s.floating.map((c) => c.id)).toEqual([6]);
    expect(s.shortcut.map((c) => c.id)).toEqual([7]);
  });
});

describe("heroWindow", () => {
  it("affiche la carte active puis jusqu'à six vignettes, dans l'ordre", () => {
    const cards = Array.from({ length: 9 }, (_, i) => i + 1);
    expect(heroWindow(cards, 0)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(heroWindow(cards, 2)).toEqual([3, 4, 5, 6, 7, 8, 9]);
  });

  it("reboucle sur le début et ne duplique pas les cartes si elles sont moins de sept", () => {
    expect(heroWindow([1, 2, 3], 2)).toEqual([3, 1, 2]);
    expect(heroWindow([], 0)).toEqual([]);
  });
});

describe("indexOffers", () => {
  const offers = [
    { id: "a", productId: "p1", placement: "deal", endsAt: "2026-12-20T00:00:00Z", compareAtPrice: 120 },
    { id: "b", productId: "p2", placement: "week", endsAt: "2026-12-31T00:00:00Z" },
    { id: "c", productId: "p3", placement: "week", endsAt: "2026-12-09T11:59:59Z" }, // échue
    { id: "d", productId: "p4", placement: "deal", startsAt: "2026-12-10T00:00:00Z", endsAt: "2026-12-20T00:00:00Z" }, // pas commencée
    { id: "e", productId: "p1", placement: "week", endsAt: "2026-12-30T00:00:00Z" },
  ];
  it("garde les offres en cours et la première offre de la semaine", () => {
    const x = indexOffers(offers, NOW);
    expect(x.week?.id).toBe("b");
    expect(x.deals.map((o) => o.id)).toEqual(["a"]);
  });
  it("associe à chaque produit sa première offre en cours", () => {
    const x = indexOffers(offers, NOW);
    expect(x.byProduct.get("p1")?.id).toBe("a");
    expect(x.byProduct.has("p3")).toBe(false);
    expect(x.byProduct.has("p4")).toBe(false);
  });
});

describe("compte à rebours", () => {
  it("découpe le temps restant", () => {
    expect(countdownParts("2026-12-31T21:09:13Z", Date.parse("2026-12-09T12:00:00Z"))).toEqual([22, 9, 9, 13]);
  });
  it("s'arrête à zéro", () => {
    expect(countdownParts("2026-12-01T00:00:00Z", NOW)).toEqual([0, 0, 0, 0]);
  });
  it("mesure la part écoulée de l'offre", () => {
    expect(elapsedPercent({ startsAt: "2026-12-09T00:00:00Z", endsAt: "2026-12-10T00:00:00Z" }, NOW)).toBe(50);
    expect(elapsedPercent({ endsAt: "2026-12-10T00:00:00Z" }, NOW)).toBeNull();
  });
});

describe("productsInCategory", () => {
  const products = [
    { id: 1, category: "huile", categoryPath: ["filtres", "huile"] },
    { id: 2, category: "air", categoryPath: ["filtres", "air"] },
    { id: 3, category: "joints", categoryPath: ["joints"] },
  ];
  it("inclut les sous-catégories", () => {
    expect(productsInCategory(products, "filtres").map((p) => p.id)).toEqual([1, 2]);
    expect(productsInCategory(products, "air").map((p) => p.id)).toEqual([2]);
    expect(productsInCategory(products, "")).toEqual([]);
  });
});

describe("ratingsById", () => {
  it("indexe les notes par produit", () => {
    const m = ratingsById([{ productId: "p1", average: 4.3, count: 3 }]);
    expect(m.get("p1")).toEqual({ average: 4.3, count: 3 });
  });
});

describe("meilleures ventes et recommandations", () => {
  const p = (id, path, category = path[path.length - 1]) => ({ id, categoryPath: path, category, categoryName: category });
  it("regroupe par rayon dans l'ordre du classement", async () => {
    const { bestSellerTabs } = await import("./storefront.js");
    const tabs = bestSellerTabs([p("a", ["energie", "onduleurs-ups"]), p("b", ["epi", "protection-mains"]), p("c", ["energie", "solaire"])], [{ slug: "energie", name: "Énergie" }]);
    expect(tabs.map((t) => t.slug)).toEqual(["energie", "epi"]);
    expect(tabs[0].name).toBe("Énergie");
    expect(tabs[0].products.map((x) => x.id)).toEqual(["a", "c"]);
    expect(tabs[1].name).toBe("protection-mains"); // rayon absent de l'arbre : nom de la catégorie du produit
  });
  it("filtre selon les rayons préférés, tout sans préférence", async () => {
    const { preferredProducts } = await import("./storefront.js");
    const list = [p("a", ["energie", "onduleurs-ups"]), p("b", ["epi", "protection-mains"])];
    expect(preferredProducts(list, []).length).toBe(2);
    expect(preferredProducts(list, ["epi"]).map((x) => x.id)).toEqual(["b"]);
    expect(preferredProducts(list, ["onduleurs-ups"]).map((x) => x.id)).toEqual(["a"]);
  });
});
