import { mutation, query, internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { getCurrentUser, requireAdminSilent } from "./users";
import { checkRateLimit } from "./rateLimit";

/** Unrecovered carts read per hourly recovery pass. */
const RECOVERY_SCAN = 200;
/** Carts summarized per stats read (most recent first). */
const STATS_SCAN = 2000;
/** Upper bound on lines accepted per tracked cart. */
const MAX_TRACKED_ITEMS = 50;

type TrackedItem = {
  id: string;
  name: string;
  price: number;
  quantity: number;
  image: string;
  slug: string;
};

/**
 * Guest carts are tracked with a synthetic `guest-<session>@trueworks.local`
 * address (see `cart-sync.tsx`) so anonymous carts still show up in analytics.
 * Those addresses can't receive mail, so they must never enter the recovery
 * pipeline — and the retention job prunes them.
 */
export function isGuestEmail(email: string): boolean {
  return email.startsWith("guest-") && email.endsWith("@trueworks.local");
}

export const track = mutation({
  args: {
    email: v.string(),
    items: v.array(v.object({
      id: v.string(),
      name: v.string(),
      price: v.number(),
      quantity: v.number(),
      image: v.string(),
      slug: v.string(),
    })),
  },
  handler: async (ctx, args) => {
    if (args.items.length === 0) return;
    if (args.items.length > MAX_TRACKED_ITEMS) throw new Error("Too many cart items");

    const email = args.email.toLowerCase().trim();
    const guest = isGuestEmail(email);

    // SECURITY: a real (mailable) address may only be tracked by its signed-in
    // owner. Anonymous callers can only use synthetic guest addresses, which the
    // recovery cron never emails — so this mutation can no longer be used to make
    // TrueWorks send recovery emails to arbitrary inboxes.
    if (!guest) {
      const me = await getCurrentUser(ctx);
      if (!me || me.email.toLowerCase().trim() !== email) {
        throw new Error("Unauthorized: cart email must match your signed-in account");
      }
    }

    // Rate limit: max 10 abandoned-cart track calls per email per 10 minutes.
    await checkRateLimit(ctx, "abandoned-cart-track", email, 10, 600_000);

    // SECURITY: never store client-supplied names, prices or image URLs — they
    // end up in emails and admin views. Rebuild each line from the catalog and
    // drop anything that is not a published product.
    const items: TrackedItem[] = [];
    for (const item of args.items) {
      const product = await ctx.db
        .query("products")
        .withIndex("by_slug", (q) => q.eq("slug", item.slug))
        .first();
      if (!product || product.status !== "published") continue;
      const quantity = Number.isInteger(item.quantity)
        ? Math.min(Math.max(item.quantity, 1), 100)
        : 1;
      items.push({
        id: product._id,
        name: product.name,
        price: product.salePrice ?? product.price,
        quantity,
        image: product.thumbnail ?? "",
        slug: product.slug,
      });
    }
    if (items.length === 0) return;

    const totalValue = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

    // Check if there's an existing unrecovered cart for this email
    const existing = await ctx.db
      .query("abandonedCarts")
      .withIndex("by_email", (q) => q.eq("email", email))
      .filter((q) => q.eq(q.field("recovered"), false))
      .order("desc")
      .first();

    if (existing) {
      // Update existing cart
      await ctx.db.patch(existing._id, {
        items,
        totalValue,
        updatedAt: Date.now(),
      });
    } else {
      // Create new abandoned cart record
      await ctx.db.insert("abandonedCarts", {
        email,
        items,
        totalValue,
        recovered: false,
        // Flagged so retention can prune these with an exact index range.
        isGuest: guest || undefined,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    }
  },
});

export const markRecovered = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    const email = args.email.toLowerCase().trim();
    const carts = await ctx.db
      .query("abandonedCarts")
      .withIndex("by_email", (q) => q.eq("email", email))
      .filter((q) => q.eq(q.field("recovered"), false))
      .collect();

    for (const cart of carts) {
      await ctx.db.patch(cart._id, { recovered: true, updatedAt: Date.now() });
    }
  },
});

export const list = query({
  args: {
    recoveredOnly: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    // SECURITY: abandoned-cart data contains customer emails + cart contents.
    // Only admins may enumerate it.
    if (!(await requireAdminSilent(ctx))) return [];
    const all = await ctx.db
      .query("abandonedCarts")
      .order("desc")
      .take(100);

    if (args.recoveredOnly) {
      return all.filter((c) => c.recovered);
    }
    return all;
  },
});

/** Internal: enumerate abandoned carts for the recovery cron. */
export const listInternal = internalQuery({
  args: {},
  handler: async (ctx) => {
    const oneHourAgo = Date.now() - 60 * 60 * 1000;

    // Only read stale, unrecovered carts. The `by_recovered_createdAt` index
    // keeps the cron scan bounded to the subset that is actually eligible.
    const carts = await ctx.db
      .query("abandonedCarts")
      .withIndex("by_recovered_createdAt", (q) =>
        q.eq("recovered", false).lte("createdAt", oneHourAgo)
      )
      .order("desc")
      .take(RECOVERY_SCAN);

    // Guest carts carry a synthetic `guest-*@trueworks.local` address that can
    // never receive mail, so they are never recovery candidates.
    return carts.filter((cart) => !isGuestEmail(cart.email));
  },
});

export const stats = query({
  args: {},
  handler: async (ctx) => {
    if (!(await requireAdminSilent(ctx))) return {
      total: 0, recovered: 0, pending: 0, totalValue: 0, recoveredValue: 0, recoveryRate: 0, emailsSent: 0,
    };
    // Bounded read: the dashboard widget summarizes the most recent carts
    // instead of scanning the whole table on every page load.
    const all = await ctx.db
      .query("abandonedCarts")
      .withIndex("by_createdAt")
      .order("desc")
      .take(STATS_SCAN);
    const recovered = all.filter((c) => c.recovered);
    const totalValue = all.reduce((sum, c) => sum + c.totalValue, 0);
    const recoveredValue = recovered.reduce((sum, c) => sum + c.totalValue, 0);
    const emailsSent = all.filter((c) => c.recoveryEmailSentAt).length;

    return {
      total: all.length,
      recovered: recovered.length,
      pending: all.length - recovered.length,
      totalValue,
      recoveredValue,
      recoveryRate: all.length > 0 ? Math.round((recovered.length / all.length) * 100) : 0,
      emailsSent,
    };
  },
});

export const _internalUpdate = internalMutation({
  args: {
    id: v.id("abandonedCarts"),
    recoveryEmailSentAt: v.optional(v.number()),
    recovered: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { id, ...updates } = args;
    await ctx.db.patch(id, updates);
  },
});
