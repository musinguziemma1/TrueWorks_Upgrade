import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";

/**
 * One-off maintenance: move images that were pasted into product descriptions
 * as inline base64 (`<img src="data:image/...;base64,...">`) into Convex file
 * storage, and rewrite each description to reference the stored file's URL.
 *
 * Inline images made descriptions up to hundreds of KB each, which slowed every
 * page that loads a product's description.
 *
 * Run a dry run first, then the real migration (it pages through the catalogue
 * and reschedules itself until done):
 *   npx convex run inlineImages:migrateProductDescriptions '{"dryRun": true}'
 *   npx convex run inlineImages:migrateProductDescriptions '{}'
 */

const PAGE_SIZE = 10;
const INLINE_IMAGE_SRC =
  /(["'])(data:(image\/(?:png|jpe?g|gif|webp|avif|svg\+xml));base64,([A-Za-z0-9+/=\s]+))\1/gi;

export const listPage = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, args) => {
    const page = await ctx.db
      .query("products")
      .paginate({ cursor: args.cursor, numItems: PAGE_SIZE });
    return {
      products: page.page
        .filter((p) => p.description.includes("data:image/"))
        .map((p) => ({ id: p._id, description: p.description })),
      continueCursor: page.continueCursor,
      isDone: page.isDone,
    };
  },
});

/**
 * Compare-and-set: only write when the description is unchanged since it was
 * read, so a concurrent admin edit is never overwritten.
 */
export const replaceDescription = internalMutation({
  args: { id: v.id("products"), expected: v.string(), description: v.string() },
  handler: async (ctx, args) => {
    const product = await ctx.db.get(args.id);
    if (!product || product.description !== args.expected) return false;
    await ctx.db.patch(args.id, { description: args.description });
    return true;
  },
});

function decodeBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value.replace(/\s/g, ""));
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export const migrateProductDescriptions = internalAction({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    dryRun: v.optional(v.boolean()),
  },
  handler: async (ctx, args): Promise<{ productsUpdated: number; imagesMoved: number; bytesRemoved: number; done: boolean }> => {
    let productsUpdated = 0;
    let imagesMoved = 0;
    let bytesRemoved = 0;

    // Dry run: read-only report over the whole catalogue in this one action.
    if (args.dryRun) {
      let cursor: string | null = args.cursor ?? null;
      for (;;) {
        const scan: { products: { id: Id<"products">; description: string }[]; continueCursor: string; isDone: boolean } =
          await ctx.runQuery(internal.inlineImages.listPage, { cursor });
        for (const product of scan.products) {
          const matches = [...product.description.matchAll(INLINE_IMAGE_SRC)];
          if (matches.length === 0) continue;
          productsUpdated++;
          imagesMoved += matches.length;
          bytesRemoved += matches.reduce((sum, m) => sum + m[2].length, 0);
        }
        if (scan.isDone) break;
        cursor = scan.continueCursor;
      }
      return { productsUpdated, imagesMoved, bytesRemoved, done: true };
    }

    const page = await ctx.runQuery(internal.inlineImages.listPage, { cursor: args.cursor ?? null });

    for (const product of page.products) {
      const matches = [...product.description.matchAll(INLINE_IMAGE_SRC)];
      if (matches.length === 0) continue;

      // Identical images within one description are stored once.
      const urls = new Map<string, string>();
      const stored: Id<"_storage">[] = [];
      for (const match of matches) {
        const dataUrl = match[2];
        if (urls.has(dataUrl)) continue;
        const contentType = match[3].toLowerCase().replace("image/jpg", "image/jpeg");
        const bytes = decodeBase64(match[4]);
        const storageId = await ctx.storage.store(new Blob([bytes], { type: contentType }));
        stored.push(storageId);
        const url = await ctx.storage.getUrl(storageId);
        if (url) urls.set(dataUrl, url);
      }

      let description = product.description;
      for (const [dataUrl, url] of urls) description = description.split(dataUrl).join(url);

      const written = await ctx.runMutation(internal.inlineImages.replaceDescription, {
        id: product.id,
        expected: product.description,
        description,
      });
      if (written) {
        productsUpdated++;
        imagesMoved += urls.size;
        bytesRemoved += product.description.length - description.length;
      } else {
        // The product changed (or was deleted) meanwhile: discard the copies.
        for (const id of stored) await ctx.storage.delete(id);
      }
    }

    // Continue with the next page in a fresh action until the catalogue is done.
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.inlineImages.migrateProductDescriptions, {
        cursor: page.continueCursor,
      });
    }

    return { productsUpdated, imagesMoved, bytesRemoved, done: page.isDone };
  },
});
