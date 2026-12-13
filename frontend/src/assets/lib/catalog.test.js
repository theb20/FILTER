import { describe, expect, it } from "vitest";
import { adaptSummary } from "./catalog.js";

describe("adaptSummary availability", () => {
  const summary = (availability) => adaptSummary({
    id: "product-1",
    name: "Product",
    sku: "REF-1",
    availability,
    price: { mode: "fixed", unitPrice: { amount: "100" } },
  });

  it("preserves low-stock quantity for the cart and stock badge", () => {
    expect(summary({ status: "low_stock", quantity: 3 })).toMatchObject({
      availability: "low_stock",
      availabilityQuantity: 3,
      inStock: true,
    });
  });

  it("marks zero-stock products as unavailable", () => {
    expect(summary({ status: "out_of_stock", quantity: null })).toMatchObject({
      availability: "out_of_stock",
      availabilityQuantity: null,
      inStock: false,
    });
  });
});
