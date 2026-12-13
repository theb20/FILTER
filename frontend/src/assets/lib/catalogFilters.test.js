import { describe, expect, it } from "vitest";
import { facetCounts, filterProducts, inStockCount, isSort, matches, pageWindow, paginate, sortProducts } from "./catalogFilters.js";

const p = (id, name, brand, categoryPath, price, onQuote, inStock) => ({ id, name, brand, reference: `REF-${id}`, categoryPath, price, onQuote, inStock });

const PRODUCTS = [
  p("1", "Filtre à huile moteur", "Mann", ["filtres", "huile"], 12000, false, true),
  p("2", "Filtre à air", "Bosch", ["filtres", "air"], 7500, false, false),
  p("3", "Joint de culasse", "Mann", ["joints"], 0, true, true),
  p("4", "Filtre à carburant", "Donaldson", ["filtres", "carburant"], 30000, false, true),
];

describe("matches", () => {
  it("cherche dans le nom, la référence et la marque", () => {
    expect(matches(PRODUCTS[0], { q: "huile" })).toBe(true);
    expect(matches(PRODUCTS[0], { q: "ref-1" })).toBe(true);
    expect(matches(PRODUCTS[0], { q: "mann" })).toBe(true);
    expect(matches(PRODUCTS[0], { q: "bosch" })).toBe(false);
  });
  it("accepte une catégorie à n'importe quel niveau du chemin", () => {
    expect(matches(PRODUCTS[0], { cats: ["filtres"] })).toBe(true);
    expect(matches(PRODUCTS[0], { cats: ["huile"] })).toBe(true);
    expect(matches(PRODUCTS[2], { cats: ["filtres"] })).toBe(false);
  });
  it("combine plusieurs catégories en union", () => {
    expect(matches(PRODUCTS[2], { cats: ["huile", "joints"] })).toBe(true);
  });
  it("filtre par marque, par secteur et par stock", () => {
    expect(matches(PRODUCTS[1], { brands: ["Mann"] })).toBe(false);
    expect(matches(PRODUCTS[1], { sectorIds: new Set(["2"]) })).toBe(true);
    expect(matches(PRODUCTS[1], { sectorIds: new Set(["1"]) })).toBe(false);
    expect(matches(PRODUCTS[1], { inStockOnly: true })).toBe(false);
  });
  it("filtre par plage de prix, note publiée et offre active", () => {
    const filters = {
      minPrice: 7000,
      maxPrice: 15000,
      minRating: 4,
      ratings: new Map([["1", { average: 4.5 }], ["2", { average: 3.9 }]]),
      promotedOnly: true,
      promotedIds: new Set(["1", "2"]),
    };
    expect(matches(PRODUCTS[0], filters)).toBe(true);
    expect(matches(PRODUCTS[1], filters)).toBe(false);
    expect(matches(PRODUCTS[3], filters)).toBe(false);
    expect(matches(PRODUCTS[0], filters, "price")).toBe(true);
    expect(matches(PRODUCTS[0], filters, "rating")).toBe(true);
    expect(matches(PRODUCTS[0], filters, "promo")).toBe(true);
  });
  it("neutralise la facette demandée", () => {
    expect(matches(PRODUCTS[1], { brands: ["Mann"] }, "brands")).toBe(true);
    expect(matches(PRODUCTS[1], { inStockOnly: true }, "stock")).toBe(true);
  });
  it("sans filtre, tout passe", () => expect(filterProducts(PRODUCTS, {}).length).toBe(4));
});

describe("facetCounts", () => {
  it("compte les marques en gardant les autres filtres", () => {
    expect(facetCounts(PRODUCTS, { cats: ["filtres"] }, "brands")).toEqual({ Mann: 1, Bosch: 1, Donaldson: 1 });
  });
  it("ignore la facette comptée", () => {
    expect(facetCounts(PRODUCTS, { brands: ["Mann"] }, "brands")).toEqual({ Mann: 2, Bosch: 1, Donaldson: 1 });
  });
  it("compte chaque niveau de catégorie", () => {
    expect(facetCounts(PRODUCTS, {}, "cats")).toEqual({ filtres: 3, huile: 1, air: 1, carburant: 1, joints: 1 });
  });
  it("compte les produits en stock hors filtre de stock", () => {
    expect(inStockCount(PRODUCTS, { inStockOnly: true })).toBe(3);
    expect(inStockCount(PRODUCTS, { brands: ["Bosch"] })).toBe(0);
  });
});

describe("sortProducts", () => {
  it("ne modifie pas la liste reçue", () => {
    const copy = [...PRODUCTS];
    sortProducts(PRODUCTS, "nameAsc");
    expect(PRODUCTS).toEqual(copy);
  });
  it("trie par prix croissant et rejette les produits sur devis en fin", () => {
    expect(sortProducts(PRODUCTS, "priceAsc").map((x) => x.id)).toEqual(["2", "1", "4", "3"]);
  });
  it("trie par prix décroissant, devis toujours en fin", () => {
    expect(sortProducts(PRODUCTS, "priceDesc").map((x) => x.id)).toEqual(["4", "1", "2", "3"]);
  });
  it("trie par nom dans les deux sens, accents compris", () => {
    expect(sortProducts(PRODUCTS, "nameAsc").map((x) => x.id)).toEqual(["2", "4", "1", "3"]);
    expect(sortProducts(PRODUCTS, "nameDesc").map((x) => x.id)).toEqual(["3", "1", "4", "2"]);
  });
  it("par pertinence, remonte les produits disponibles", () => {
    expect(sortProducts(PRODUCTS, "relevance").every((x, i, a) => i === 0 || a[i - 1].inStock >= x.inStock)).toBe(true);
  });
  it("reconnaît les tris valides", () => {
    expect(isSort("priceAsc")).toBe(true);
    expect(isSort("nimportequoi")).toBe(false);
  });
});

describe("paginate", () => {
  it("découpe la liste", () => {
    const r = paginate(PRODUCTS, 2, 3);
    expect(r.items.map((x) => x.id)).toEqual(["4"]);
    expect(r).toMatchObject({ page: 2, pages: 2, from: 3, to: 4, total: 4 });
  });
  it("ramène la page dans les bornes", () => {
    expect(paginate(PRODUCTS, 99, 3).page).toBe(2);
    expect(paginate(PRODUCTS, 0, 3).page).toBe(1);
  });
  it("reste à une page quand la liste est vide", () => {
    expect(paginate([], 1, 24)).toMatchObject({ pages: 1, total: 0, items: [] });
  });
});

describe("pageWindow", () => {
  it("liste toutes les pages quand elles sont peu nombreuses", () => {
    expect(pageWindow(1, 5)).toEqual([1, 2, 3, 4, 5]);
  });
  it("coupe autour de la page courante au-delà de sept pages", () => {
    expect(pageWindow(6, 12)).toEqual([1, 0, 5, 6, 7, 0, 12]);
    expect(pageWindow(1, 12)).toEqual([1, 2, 0, 12]);
    expect(pageWindow(12, 12)).toEqual([1, 0, 11, 12]);
  });
});
