import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import Markdown, { resolveImageUrl } from "./Markdown.jsx";

describe("Markdown images", () => {
  it("resolves uploaded image paths against the public API origin", () => {
    expect(resolveImageUrl("/v1/files/0123456789abcdef0123456789abcdef.webp", "https://api.example.com"))
      .toBe("https://api.example.com/v1/files/0123456789abcdef0123456789abcdef.webp");
    expect(resolveImageUrl("/assets/product.webp", "https://api.example.com")).toBe("/assets/product.webp");
  });

  it("uses the configured API origin when rendering uploaded images", () => {
    vi.stubEnv("VITE_API_URL", "https://api.example.com");
    try {
      const html = renderToStaticMarkup(<Markdown source="![Produit](/v1/files/0123456789abcdef0123456789abcdef.webp)" allowImages />);
      expect(html).toContain('src="https://api.example.com/v1/files/0123456789abcdef0123456789abcdef.webp"');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("renders safe images when explicitly enabled", () => {
    const html = renderToStaticMarkup(<Markdown source="![Produit](https://cdn.example/image.jpg)" allowImages />);
    expect(html).toContain('<img src="https://cdn.example/image.jpg" alt="Produit"');
    expect(html).toContain('class="block h-auto w-full rounded-none border-0"');
  });

  it("renders consecutive description images flush together without borders", () => {
    const html = renderToStaticMarkup(<Markdown source={"![Une](https://cdn.example/one.jpg)\n\n![Deux](https://cdn.example/two.jpg)"} allowImages />);
    expect(html).toContain('<div class="space-y-0">');
    expect(html.match(/<img /g)).toHaveLength(2);
    expect(html).not.toContain("rounded-lg");
    expect(html).not.toMatch(/\bborder(?!-0)\b/);
  });

  it("keeps image syntax inert unless images are enabled", () => {
    const html = renderToStaticMarkup(<Markdown source="![Produit](/media/image.jpg)" />);
    expect(html).not.toContain("<img");
  });

  it("does not render unsafe image URLs", () => {
    const html = renderToStaticMarkup(<Markdown source="![Produit](javascript:alert(1))" allowImages />);
    expect(html).not.toContain("<img");
    expect(html).not.toContain('src="javascript:');
  });
});
