import { internalQuery, mutation, query } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import {
  paginationOptsValidator,
  type Expression,
  type FilterBuilder,
  type NamedTableInfo,
  type OrderedQuery,
} from "convex/server";
import { Doc, type DataModel } from "./_generated/dataModel";
import { requireAdmin, requireAdminSilent, requireEditor } from "./users";
import { auditLog, performanceLog } from "./lib/audit";
import { sanitizeSearch, sanitizeText, pickFromWhitelist, slugify } from "./lib/sanitize";

const PRODUCT_STATUS = ["draft", "published", "archived"] as const;
const PRODUCT_SORT = [
  "newest",
  "popular",
  "price-asc",
  "price-desc",
  "name-asc",
  "name-desc",
] as const;

type ProductsInfo = NamedTableInfo<DataModel, "products">;

function createIsbn13(): string {
  // TrueWorks assigns an internal ISBN-13-shaped identifier when a book is
  // created without one. The checksum keeps it machine-valid while the
  // indexed collision check below makes it unique inside this catalogue.
  const seed = `${Date.now()}${Math.floor(Math.random() * 1_000_000)}`.slice(-9);
  const body = `978${seed}`;
  const checksum = body.split("").reduce((sum, digit, index) => {
    return sum + Number(digit) * (index % 2 === 0 ? 1 : 3);
  }, 0);
  return `${body}${(10 - (checksum % 10)) % 10}`;
}

async function reserveBookIsbn(ctx: MutationCtx, requested?: string): Promise<string> {
  if (requested?.trim()) return requested.trim();
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = createIsbn13();
    const existing = await ctx.db
      .query("products")
      .withIndex("by_bookIsbn", (q) => q.eq("bookIsbn", candidate))
      .first();
    if (!existing) return candidate;
  }
  throw new Error("Could not allocate a unique ISBN. Please try again.");
}

/**
 * SECURITY: The permanent storage URL (downloadableFile) must never reach the
 * browser for non-admin callers — it is the sellable content and would let
 * anyone download the paid file without purchasing. Public payloads expose a
 * boolean `hasDownloadableFile` instead; actual URLs are minted on demand via
 * signed, server-checked download/preview functions.
 */
type PublicProduct = Omit<Doc<"products">, "downloadableFile"> & {
  downloadableFile?: string | undefined;
  hasDownloadableFile: boolean;
};

function publicProduct(p: Doc<"products">): PublicProduct {
  const { downloadableFile, ...rest } = p;
  return { ...rest, hasDownloadableFile: !!(p.downloadableFileStorageId ?? downloadableFile) };
}

/**
 * List results feed product cards, pickers and tables — none of which render
 * the full rich-text `description`. Descriptions can be very large (images
 * pasted into the editor are stored inline as base64), and returning them made
 * the homepage download several megabytes before any card could appear. The
 * full description is still served by `getById` / `getBySlug`.
 */
function listItem<T extends { description: string }>(p: T): T {
  return { ...p, description: "" };
}

async function adjustCategoryProductCount(ctx: MutationCtx, categoryName: string, delta: number) {
  if (delta === 0) return;
  const category = await ctx.db
    .query("categories")
    .withIndex("by_name", (q) => q.eq("name", categoryName))
    .unique();
  if (!category) return;
  await ctx.db.patch(category._id, {
    productCount: Math.max(0, category.productCount + delta),
  });
}

export const list = query({
  args: {
    productType: v.optional(v.union(v.literal("template"), v.literal("book"))),
    category: v.optional(v.string()),
    industry: v.optional(v.string()),
    status: v.optional(v.string()),
    search: v.optional(v.string()),
    featured: v.optional(v.boolean()),
    limit: v.optional(v.number()),
    offset: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const isAdmin = await requireAdminSilent(ctx);

    // SECURITY: Non-admins can only see published products. Admin-supplied
    // status is normalized against the whitelist so arbitrary strings are
    // rejected rather than interpreted; admins may pass "all" explicitly.
    const rawStatus = sanitizeText(args.status).toLowerCase();
    const status: (typeof PRODUCT_STATUS)[number] | undefined = isAdmin
      ? rawStatus === "all"
        ? undefined
        : pickFromWhitelist(rawStatus, PRODUCT_STATUS, "published")
      : "published";
    const category = args.category ? sanitizeText(args.category) : undefined;
    const industry = args.industry ? sanitizeText(args.industry) : undefined;

    // The index only narrows the scan. Every filter is re-applied below, so the
    // status filter (and `featured`) can never be skipped — previously a
    // category/industry filter dropped the status check (leaking drafts to the
    // public) and `featured` was never applied at all.
    const q = category
      ? ctx.db.query("products").withIndex("by_category", (q) => q.eq("category", category))
      : industry
      ? ctx.db.query("products").withIndex("by_industry", (q) => q.eq("industry", industry))
      : status
      ? ctx.db.query("products").withIndex("by_status", (q) => q.eq("status", status))
      : args.featured !== undefined
      ? ctx.db.query("products").withIndex("by_featured", (q) => q.eq("featured", args.featured!))
      : ctx.db.query("products");

    const lowerSearch = args.search ? sanitizeSearch(args.search).toLowerCase() : "";
    const matches = (p: Doc<"products">) =>
      (status === undefined || p.status === status) &&
      (category === undefined || p.category === category) &&
      (industry === undefined || p.industry === industry) &&
      (args.featured === undefined || p.featured === args.featured) &&
      (args.productType === undefined ||
        (args.productType === "book" ? p.productType === "book" : (p.productType ?? "template") === "template")) &&
      (!lowerSearch ||
        p.name.toLowerCase().includes(lowerSearch) ||
        p.sku.toLowerCase().includes(lowerSearch) ||
        p.shortDescription.toLowerCase().includes(lowerSearch));

    const all = (await q.order("desc").collect()).filter(matches);
    const total = all.length;
    const start = args.offset ?? 0;
    const end = args.limit ? start + args.limit : undefined;
    const page = all.slice(start, end);
    return {
      items: isAdmin ? page.map(listItem) : page.map((p) => listItem(publicProduct(p))),
      total,
    };
  },
});

export const getById = query({
  args: { id: v.id("products") },
  handler: async (ctx, args) => {
    const product = await ctx.db.get(args.id);
    if (!product) return null;
    const isAdmin = await requireAdminSilent(ctx);
    // SECURITY: Non-admins can only see published products
    if (product.status !== "published" && !isAdmin) return null;
    return isAdmin ? product : publicProduct(product);
  },
});

/** Internal: full product incl. sellable file metadata for payment webhooks. */
export const getByIdInternal = internalQuery({
  args: { id: v.id("products") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.id);
  },
});

export const getBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    // Normalize the incoming slug so URL variants (spaces, title case,
    // hyphens) resolve the same product. Products are stored with a
    // canonical lowercase-hyphenated slug, but some legacy records contain
    // spaces/title-case — normalize both the query and the stored value.
    const normalize = (s: string) =>
      s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

    // Fast path: exact indexed lookup.
    const exact = await ctx.db
      .query("products")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug))
      .collect();
    const normalized = normalize(args.slug);
    let product: Doc<"products"> | null = exact[0] ?? null;
    if (!product) {
      // Fallback: scan with normalized comparison for legacy/malformed slugs.
      const all = await ctx.db.query("products").withIndex("by_slug").collect();
      const fallback = all.find((p) => normalize(p.slug) === normalized) ?? null;
      product = fallback;
    }
    if (!product) return null;
    const found = product;
    const isAdmin = await requireAdminSilent(ctx);
    // SECURITY: Non-admins can only see published products
    if (found.status !== "published" && !isAdmin) return null;
    return isAdmin ? found : publicProduct(found );
  },
});

/**
 * Server-side paginated product list for the store. All filter/sort logic runs
 * inside Convex so the client only loads pages. Non-admin callers are always
 * restricted to published products and never receive the sellable file URL.
 */
export const listPaginated = query({
  args: {
    productType: v.optional(v.union(v.literal("template"), v.literal("book"))),
    search: v.optional(v.string()),
    category: v.optional(v.string()),
    industries: v.optional(v.array(v.string())),
    fileTypes: v.optional(v.array(v.string())),
    onSale: v.optional(v.boolean()),
    featured: v.optional(v.boolean()),
    minRating: v.optional(v.number()),
    minPrice: v.optional(v.number()),
    maxPrice: v.optional(v.number()),
    sort: v.optional(v.string()),
    status: v.optional(v.string()),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    const isAdmin = await requireAdminSilent(ctx);
    const status = isAdmin
      ? pickFromWhitelist(sanitizeText(args.status), PRODUCT_STATUS, "published")
      : "published";

    const buildConds = (qb: FilterBuilder<ProductsInfo>): Expression<boolean>[] => {
      const c: Expression<boolean>[] = [];
      if (args.category) c.push(qb.eq(qb.field("category"), sanitizeText(args.category)));
      if (args.productType === "book") c.push(qb.eq(qb.field("productType"), "book"));
      if (args.productType === "template") {
        c.push(qb.or(qb.eq(qb.field("productType"), "template"), qb.eq(qb.field("productType"), undefined)));
      }
      if (args.industries?.length)
        c.push(qb.or(...args.industries.map((i) => qb.eq(qb.field("industry"), sanitizeText(i)))));
      if (args.fileTypes?.length)
        c.push(qb.or(...args.fileTypes.map((f) => qb.eq(qb.field("fileType"), sanitizeText(f)))));
      if (args.onSale)
        c.push(qb.and(qb.neq(qb.field("salePrice"), undefined), qb.lt(qb.field("salePrice"), qb.field("price"))));
      if (args.featured) c.push(qb.eq(qb.field("featured"), true));
      if (args.minRating) c.push(qb.gte(qb.field("rating"), args.minRating));
      if (args.minPrice)
        c.push(
          qb.or(
            qb.and(qb.eq(qb.field("salePrice"), undefined), qb.gte(qb.field("price"), args.minPrice)),
            qb.and(qb.neq(qb.field("salePrice"), undefined), qb.gte(qb.field("salePrice"), args.minPrice))
          )
        );
      if (args.maxPrice)
        c.push(
          qb.or(
            qb.and(qb.eq(qb.field("salePrice"), undefined), qb.lte(qb.field("price"), args.maxPrice)),
            qb.and(qb.neq(qb.field("salePrice"), undefined), qb.lte(qb.field("salePrice"), args.maxPrice))
          )
        );
      return c;
    };

    const baseQuery = () => ctx.db.query("products");

    const searchTerm = sanitizeSearch(args.search);
    const sort = pickFromWhitelist(args.sort, PRODUCT_SORT, "newest");
    const useStatusIndex = sort === "newest";
    const order = (useStatusIndex
      ? "desc"
      : sort === "price-asc" || sort === "name-asc"
      ? "asc"
      : "desc") as "asc" | "desc";

    // Ordering must be applied before the cursor is stable for pagination.
    let base: OrderedQuery<ProductsInfo>;
    if (searchTerm) {
      base = baseQuery()
        .withSearchIndex("search_products", (sq) => sq.search("name", searchTerm).eq("status", status))
        .filter((qb) => {
          const c = buildConds(qb);
          return c.length ? qb.and(...c) : true;
        });
    } else {
      const idx = (useStatusIndex
        ? "by_status"
        : sort === "popular"
        ? "by_total_sales"
        : sort === "price-asc" || sort === "price-desc"
        ? "by_price"
        : sort === "name-asc" || sort === "name-desc"
        ? "by_name"
        : "by_rating") as "by_status" | "by_total_sales" | "by_price" | "by_name" | "by_rating";
      base = baseQuery()
        .withIndex(idx)
        .order(order)
        .filter((qb) => {
          const c = buildConds(qb);
          c.push(qb.eq(qb.field("status"), status));
          return qb.and(...c);
        });
    }

    const page = await base.paginate(args.paginationOpts);
    return {
      ...page,
      page: isAdmin ? page.page : page.page.map((p) => publicProduct(p)),
    };
  },
});

/**
 * Aggregate counts/prices across published products for the store sidebar
 * (category/industry/file-type counts, min/max price, sale/featured counts).
 */
export const getStoreFacets = query({
  args: {
    productType: v.optional(v.union(v.literal("template"), v.literal("book"))),
  },
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("products")
      .withIndex("by_status", (q) => q.eq("status", "published"))
      .filter((q) => args.productType === undefined
        ? q.eq(q.field("status"), "published")
        : args.productType === "book"
        ? q.eq(q.field("productType"), "book")
        : q.or(q.eq(q.field("productType"), "template"), q.eq(q.field("productType"), undefined)))
      .collect();

    const categoryCounts: Record<string, number> = {};
    const industryCounts: Record<string, number> = {};
    const fileTypeCounts: Record<string, number> = {};
    let saleCount = 0;
    let featuredCount = 0;
    let minPrice = Infinity;
    let maxPrice = 0;

    for (const p of rows) {
      categoryCounts[p.category] = (categoryCounts[p.category] || 0) + 1;
      if (p.industry) industryCounts[p.industry] = (industryCounts[p.industry] || 0) + 1;
      if (p.fileType) fileTypeCounts[p.fileType] = (fileTypeCounts[p.fileType] || 0) + 1;
      if (p.salePrice) saleCount++;
      if (p.featured) featuredCount++;
      const price = p.salePrice ?? p.price;
      if (price < minPrice) minPrice = price;
      if (price > maxPrice) maxPrice = price;
    }

    return {
      total: rows.length,
      categoryCounts,
      industryCounts,
      fileTypeCounts,
      saleCount,
      featuredCount,
minPrice: minPrice === Infinity ? 0 : minPrice,
      maxPrice,
    };
  },
});

/**
 * Fetch related products by their IDs (set in the admin via
 * relatedProductIds on the source product).
 */
export const getRelatedByIds = query({
  args: { ids: v.array(v.id("products")) },
  handler: async (ctx, args) => {
    const docs = await Promise.all(
      args.ids.map((id) => ctx.db.get(id).catch(() => null))
    );
    return docs.filter((d): d is NonNullable<typeof d> => d !== null && d.status === "published");
  },
});

export const getBundleMembers = query({
  args: { ids: v.array(v.id("products")) },
  handler: async (ctx, args) => {
    const docs = await Promise.all(
      args.ids.map((id) => ctx.db.get(id).catch(() => null))
    );
    return docs.filter((d): d is NonNullable<typeof d> => d !== null && d.status === "published");
  },
});

export const create = mutation({
  args: {
    productType: v.optional(v.union(v.literal("template"), v.literal("book"))),
    name: v.string(),
    slug: v.string(),
    sku: v.string(),
    shortDescription: v.string(),
    description: v.string(),
    price: v.number(),
    salePrice: v.optional(v.number()),
    pricingTiers: v.optional(v.array(
      v.object({
        name: v.string(),
        price: v.number(),
        salePrice: v.optional(v.number()),
        quantity: v.optional(v.number()),
      })
    )),
    category: v.string(),
    industry: v.string(),
    fileType: v.string(),
    tags: v.array(v.string()),
    galleryImages: v.array(v.string()),
    thumbnail: v.string(),
    downloadableFile: v.optional(v.string()),
    downloadableFileStorageId: v.optional(v.id("_storage")),
    documentationFile: v.optional(v.string()),
    documentationFileStorageId: v.optional(v.id("_storage")),
    bookAuthor: v.optional(v.string()),
    bookIsbn: v.optional(v.string()),
    bookPublisher: v.optional(v.string()),
    bookPageCount: v.optional(v.number()),
    bookLanguage: v.optional(v.string()),
    bookEdition: v.optional(v.string()),
    bookPreviewStorageId: v.optional(v.id("_storage")),
    fileSize: v.optional(v.string()),
    version: v.optional(v.string()),
    changelog: v.optional(v.string()),
    downloadLimit: v.optional(v.number()),
    downloadExpiry: v.optional(v.number()),
    requiresLicense: v.optional(v.boolean()),
    licenseKeyCount: v.optional(v.number()),
    activationLimit: v.optional(v.number()),
    seoTitle: v.optional(v.string()),
    seoDescription: v.optional(v.string()),
    faqs: v.array(v.object({ question: v.string(), answer: v.string() })),
    demoVideo: v.optional(v.string()),
    featured: v.boolean(),
    status: v.union(v.literal("draft"), v.literal("published"), v.literal("archived")),
    bundleProductIds: v.optional(v.array(v.id("products"))),
  },
  handler: async (ctx, args) => {
    await requireEditor(ctx);
    const baseSlug = slugify(args.slug) || slugify(args.name);
    let slug = baseSlug;
    let suffix = 1;
    while (await ctx.db.query("products").withIndex("by_slug", (q) => q.eq("slug", slug)).first()) {
      suffix += 1;
      slug = `${baseSlug}-${suffix}`;
    }
    const productType = args.productType ?? "template";
    const bookIsbn = productType === "book" ? await reserveBookIsbn(ctx, args.bookIsbn) : args.bookIsbn;
    const now = Date.now();
    const id = await ctx.db.insert("products", {
      ...args,
      productType,
      bookIsbn,
      slug,
      totalSales: 0,
      rating: 0,
      reviewCount: 0,
      createdAt: now,
      updatedAt: now,
    });
    await adjustCategoryProductCount(ctx, args.category, 1);
    const identity = await ctx.auth.getUserIdentity();
    const actor = identity ? await ctx.db.query("users").withIndex("by_tokenIdentifier", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier)).first() : null;
    await ctx.db.insert("auditLogs", {
      actorId: actor?._id,
      actorEmail: actor?.email ?? identity?.email ?? "system",
      actorName: actor?.name,
      action: "product.create",
      entityType: "product",
      entityId: id,
      summary: `Created product "${args.name}" (${args.sku})`,
      createdAt: now,
    });
    return id;
  },
});

export const update = mutation({
  args: {
    id: v.id("products"),
    productType: v.optional(v.union(v.literal("template"), v.literal("book"))),
    name: v.optional(v.string()),
    slug: v.optional(v.string()),
    sku: v.optional(v.string()),
    shortDescription: v.optional(v.string()),
    description: v.optional(v.string()),
    price: v.optional(v.number()),
    salePrice: v.optional(v.number()),
    pricingTiers: v.optional(v.array(
      v.object({
        name: v.string(),
        price: v.number(),
        salePrice: v.optional(v.number()),
        quantity: v.optional(v.number()),
      })
    )),
    category: v.optional(v.string()),
    industry: v.optional(v.string()),
    fileType: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
    galleryImages: v.optional(v.array(v.string())),
    thumbnail: v.optional(v.string()),
    downloadableFile: v.optional(v.string()),
    downloadableFileStorageId: v.optional(v.id("_storage")),
    documentationFile: v.optional(v.string()),
    documentationFileStorageId: v.optional(v.id("_storage")),
    bookAuthor: v.optional(v.string()),
    bookIsbn: v.optional(v.string()),
    bookPublisher: v.optional(v.string()),
    bookPageCount: v.optional(v.number()),
    bookLanguage: v.optional(v.string()),
    bookEdition: v.optional(v.string()),
    bookPreviewStorageId: v.optional(v.id("_storage")),
    fileSize: v.optional(v.string()),
    version: v.optional(v.string()),
    changelog: v.optional(v.string()),
    downloadLimit: v.optional(v.number()),
    downloadExpiry: v.optional(v.number()),
    requiresLicense: v.optional(v.boolean()),
    licenseKeyCount: v.optional(v.number()),
    activationLimit: v.optional(v.number()),
    seoTitle: v.optional(v.string()),
    seoDescription: v.optional(v.string()),
    faqs: v.optional(v.array(v.object({ question: v.string(), answer: v.string() }))),
    demoVideo: v.optional(v.string()),
    featured: v.optional(v.boolean()),
    status: v.optional(v.union(v.literal("draft"), v.literal("published"), v.literal("archived"))),
    bundleProductIds: v.optional(v.array(v.id("products"))),
  },
  handler: async (ctx, args) => {
    await requireEditor(ctx);
    const { id, ...updates } = args;
    const oldProduct = await ctx.db.get(id);
    const nextProductType = updates.productType ?? oldProduct?.productType ?? "template";
    if (nextProductType === "book" && !oldProduct?.bookIsbn && !updates.bookIsbn) {
      updates.bookIsbn = await reserveBookIsbn(ctx);
    }
    // Normalize slug so legacy spacey/title-case slugs are corrected on edit.
    if (updates.slug !== undefined) updates.slug = slugify(updates.slug) || slugify(updates.name ?? "");
    const filtered = Object.fromEntries(Object.entries(updates).filter(([, v]) => v !== undefined));
    await ctx.db.patch(id, { ...filtered, updatedAt: Date.now() });
    if (updates.category && oldProduct && updates.category !== oldProduct.category) {
      await adjustCategoryProductCount(ctx, oldProduct.category, -1);
      await adjustCategoryProductCount(ctx, updates.category, 1);
    }
    const identity = await ctx.auth.getUserIdentity();
    const actor = identity ? await ctx.db.query("users").withIndex("by_tokenIdentifier", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier)).first() : null;
    await ctx.db.insert("auditLogs", {
      actorId: actor?._id,
      actorEmail: actor?.email ?? identity?.email ?? "system",
      actorName: actor?.name,
      action: "product.update",
      entityType: "product",
      entityId: id,
      summary: `Updated product "${oldProduct?.name ?? id}"`,
      changes: filtered,
      createdAt: Date.now(),
    });
  },
});

export const remove = mutation({
  args: { id: v.id("products") },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const product = await ctx.db.get(args.id);
    await ctx.db.delete(args.id);
    if (product) {
      await adjustCategoryProductCount(ctx, product.category, -1);
    }
    const identity = await ctx.auth.getUserIdentity();
    const actor = identity ? await ctx.db.query("users").withIndex("by_tokenIdentifier", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier)).first() : null;
    await ctx.db.insert("auditLogs", {
      actorId: actor?._id,
      actorEmail: actor?.email ?? identity?.email ?? "system",
      actorName: actor?.name,
      action: "product.delete",
      entityType: "product",
      entityId: args.id,
      summary: `Deleted product "${product?.name ?? args.id}"`,
      createdAt: Date.now(),
    });
  },
});

/** Set the status of many products at once (admin bulk action). */
export const bulkSetStatus = mutation({
  args: {
    ids: v.array(v.id("products")),
    status: v.union(v.literal("draft"), v.literal("published"), v.literal("archived")),
  },
  handler: async (ctx, args) => {
    await requireEditor(ctx);
    const now = Date.now();
    let changed = 0;
    for (const id of args.ids) {
      const product = await ctx.db.get(id);
      if (!product || product.status === args.status) continue;
      await ctx.db.patch(id, { status: args.status, updatedAt: now });
      changed++;
    }
    const identity = await ctx.auth.getUserIdentity();
    const actor = identity ? await ctx.db.query("users").withIndex("by_tokenIdentifier", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier)).first() : null;
    await ctx.db.insert("auditLogs", {
      actorId: actor?._id,
      actorEmail: actor?.email ?? identity?.email ?? "system",
      actorName: actor?.name,
      action: "product.bulkStatus",
      entityType: "product",
      entityId: args.ids[0],
      summary: `Bulk set ${changed}/${args.ids.length} products to "${args.status}"`,
      createdAt: now,
    });
    return changed;
  },
});

/** Delete many products in a single transaction (admin bulk action). */
export const bulkRemove = mutation({
  args: { ids: v.array(v.id("products")) },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const now = Date.now();
    let deleted = 0;
    const deletedByCategory = new Map<string, number>();
    const deletedNames: string[] = [];
    for (const id of args.ids) {
      const product = await ctx.db.get(id);
      if (!product) continue;
      await ctx.db.delete(id);
      deleted++;
      deletedByCategory.set(product.category, (deletedByCategory.get(product.category) ?? 0) + 1);
      deletedNames.push(product.name);
    }
    for (const [category, count] of deletedByCategory) {
      await adjustCategoryProductCount(ctx, category, -count);
    }
    if (deleted > 0 && args.ids[0] !== undefined) {
      const identity = await ctx.auth.getUserIdentity();
      const actor = identity
        ? await ctx.db
            .query("users")
            .withIndex("by_tokenIdentifier", (q) =>
              q.eq("tokenIdentifier", identity.tokenIdentifier)
            )
            .first()
        : null;
      await ctx.db.insert("auditLogs", {
        actorId: actor?._id,
        actorEmail: actor?.email ?? identity?.email ?? "system",
        actorName: actor?.name,
        action: "product.bulkDelete",
        entityType: "product",
        entityId: args.ids[0],
        summary: `Bulk deleted ${deleted}/${args.ids.length} products${
          deletedNames.length ? `: ${deletedNames.slice(0, 5).join(", ")}${deletedNames.length > 5 ? "…" : ""}` : ""
        }`,
        createdAt: now,
      });
    }
    return deleted;
  },
});

export const stats = query({
  args: {},
  handler: async (ctx) => {
    if (!(await requireAdminSilent(ctx))) return { total: 0, published: 0, draft: 0, archived: 0, totalRevenue: 0 };
    const all = await ctx.db.query("products").collect();
    const published = all.filter((p) => p.status === "published").length;
    const draft = all.filter((p) => p.status === "draft").length;
    const archived = all.filter((p) => p.status === "archived").length;
    const totalRevenue = all.reduce((sum, p) => sum + p.totalSales * (p.salePrice ?? p.price), 0);
    return { total: all.length, published, draft, archived, totalRevenue };
  },
});

export const bulkImport = mutation({
  args: {
    products: v.array(v.object({
      productType: v.optional(v.union(v.literal("template"), v.literal("book"))),
      name: v.string(),
      slug: v.string(),
      sku: v.string(),
      shortDescription: v.string(),
      description: v.string(),
      price: v.number(),
      salePrice: v.optional(v.number()),
      category: v.string(),
      industry: v.string(),
      fileType: v.string(),
      tags: v.array(v.string()),
      galleryImages: v.array(v.string()),
      thumbnail: v.string(),
      downloadableFile: v.optional(v.string()),
      fileSize: v.optional(v.string()),
      version: v.optional(v.string()),
      featured: v.boolean(),
      status: v.union(v.literal("draft"), v.literal("published"), v.literal("archived")),
    })),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const start = Date.now();
    const now = Date.now();
    const results: { slug: string; success: boolean; error?: string }[] = [];

    for (const p of args.products) {
      try {
        const slug = slugify(p.slug) || slugify(p.name);
        const normalized = { ...p, productType: p.productType ?? "template", slug };
        const existing = await ctx.db
          .query("products")
          .withIndex("by_slug", (q) => q.eq("slug", slug))
          .collect();

        if (existing.length > 0) {
          await ctx.db.patch(existing[0]._id, { ...normalized, updatedAt: now });
          results.push({ slug, success: true });
        } else {
          await ctx.db.insert("products", {
            ...normalized,
            faqs: [],
            totalSales: 0,
            rating: 0,
            reviewCount: 0,
            createdAt: now,
            updatedAt: now,
          });
          results.push({ slug, success: true });
        }
      } catch (e) {
        results.push({ slug: p.slug, success: false, error: String(e) });
      }
    }

    const latencyMs = Date.now() - start;
    await auditLog(ctx, {
      action: "product.bulk_import",
      entityType: "product",
      entityId: "bulk",
      summary: `Bulk imported ${args.products.length} products (${results.filter(r => r.success).length} succeeded)`,
      latencyMs,
      source: "mutation",
    });
    if (latencyMs > 3000) {
      await performanceLog(ctx, {
        action: "product.bulk_import",
        entityType: "product",
        entityId: "bulk",
        summary: `Slow bulk import: ${args.products.length} products in ${latencyMs}ms`,
        latencyMs,
        source: "mutation",
      });
    }

    return results;
  },
});
