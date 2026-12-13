import { describe, expect, it } from "vitest";
import { resolveMediaUrls } from "./api.js";

describe("resolveMediaUrls", () => {
  it("uses the API origin for nested file URLs while preserving other values", () => {
    expect(resolveMediaUrls({
      imageUrl: "/v1/files/logo.png",
      media: [{ url: "/v1/files/product.webp" }],
      local: "/assets/fallback.png",
      external: "https://cdn.example.com/image.png",
    }, "https://api.example.com")).toEqual({
      imageUrl: "https://api.example.com/v1/files/logo.png",
      media: [{ url: "https://api.example.com/v1/files/product.webp" }],
      local: "/assets/fallback.png",
      external: "https://cdn.example.com/image.png",
    });
  });

  it("keeps relative file URLs when development uses the same-origin proxy", () => {
    expect(resolveMediaUrls("/v1/files/product.webp", "")).toBe("/v1/files/product.webp");
  });
});
