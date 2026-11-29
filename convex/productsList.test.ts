/// <reference types="vite/client" />
/* eslint-disable @typescript-eslint/no-explicit-any -- test fixtures intentionally loosen Convex document types */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

// 1x1 transparent PNG.
const PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

function makeProduct(overrides: Record<string, unknown> = {}) {
  return {
    name: "Product",
    slug: `product-${Math.random().toString(36).slice(2, 8)}`,
    sku: "TW-001",
    shortDescription: "Short summary.",
    description: `<p>Long description</p><img src="${PNG_DATA_URL}">`,
    price: 100,
    category: "Healthcare",
    industry: "Hospitals",
    fileType: "XLSX",
    tags: [],
    galleryImages: [],
    thumbnail: "",
    faqs: [],
    featured: false,
    status: "published",
    totalSales: 0,
    rating: 0,
    reviewCount: 0,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...overrides,
  } as any;
}

describe("products.list", () => {
  test("never returns full descriptions in list results", async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => ctx.db.insert("products", makeProduct()));
    const res = await t.query(api.products.list, { status: "published" });
    expect(res.items).toHaveLength(1);
    expect(res.items[0].description).toBe("");
    expect(res.items[0].shortDescription).toBe("Short summary.");
  });

  test("applies the featured filter", async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert("products", makeProduct({ name: "Featured", featured: true }));
      await ctx.db.insert("products", makeProduct({ name: "Regular", featured: false }));
    });
    const res = await t.query(api.products.list, { status: "published", featured: true });
    expect(res.items.map((p: any) => p.name)).toEqual(["Featured"]);
    expect(res.total).toBe(1);
  });

  test("does not leak drafts to the public through a category filter", async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert("products", makeProduct({ name: "Live" }));
      await ctx.db.insert("products", makeProduct({ name: "Secret draft", status: "draft" }));
    });
    const byCategory = await t.query(api.products.list, { category: "Healthcare" });
    const byIndustry = await t.query(api.products.list, { industry: "Hospitals" });
    expect(byCategory.items.map((p: any) => p.name)).toEqual(["Live"]);
    expect(byIndustry.items.map((p: any) => p.name)).toEqual(["Live"]);
  });

  test("still serves the full description on the product page", async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => ctx.db.insert("products", makeProduct({ slug: "full-product" })));
    const product = await t.query(api.products.getBySlug, { slug: "full-product" });
    expect(product?.description).toContain("Long description");
  });
});

describe("inline image migration", () => {
  test("moves base64 images into storage and rewrites the description", async () => {
    const t = convexTest(schema, modules);
    const id = await t.run(async (ctx) => ctx.db.insert("products", makeProduct()));

    const dry = await t.action(internal.inlineImages.migrateProductDescriptions, { dryRun: true });
    expect(dry.productsUpdated).toBe(1);
    expect(dry.imagesMoved).toBe(1);
    const untouched = await t.run(async (ctx) => ctx.db.get(id));
    expect(untouched?.description).toContain("data:image/png;base64");

    const res = await t.action(internal.inlineImages.migrateProductDescriptions, {});
    expect(res.productsUpdated).toBe(1);
    expect(res.imagesMoved).toBe(1);

    const migrated = await t.run(async (ctx) => ctx.db.get(id));
    expect(migrated?.description).not.toContain("data:image");
    expect(migrated?.description).toContain("<p>Long description</p>");
    expect(migrated?.description).toMatch(/<img src="https?:\/\//);
  });
});
