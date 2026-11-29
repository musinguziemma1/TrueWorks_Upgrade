import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getCurrentUser, requireAdmin, requireAdminSilent } from "./users";
import { auditLog, performanceLog } from "./lib/audit";
import { sanitizeSearch } from "./lib/sanitize";

/** Recent completed orders scanned for "frequently bought together". */
const CO_PURCHASE_SCAN = 1000;

export const list = query({
  args: {
    paymentStatus: v.optional(v.string()),
    orderStatus: v.optional(v.string()),
    search: v.optional(v.string()),
    startDate: v.optional(v.number()),
    daysAgo: v.optional(v.number()),
    endDate: v.optional(v.number()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    if (!(await requireAdminSilent(ctx))) return [];
    const requestedLimit = args.limit ?? 100;
    const limit = Number.isFinite(requestedLimit)
      ? Math.min(500, Math.max(1, Math.floor(requestedLimit)))
      : 100;
    // Pure relative cutoff so clients never compute timestamps during render.
    const startDate = args.startDate ?? (args.daysAgo ? Date.now() - args.daysAgo * 24 * 60 * 60 * 1000 : undefined);

    // Fast path: no filters at all means "most recent N", which the createdAt
    // index serves directly without scanning the whole table. The dashboard
    // uses this for its "Recent Orders" panel.
    if (!args.paymentStatus && !args.orderStatus && !args.search && !startDate && !args.endDate) {
      return await ctx.db
        .query("orders")
        .withIndex("by_createdAt", (q) => q)
        .order("desc")
        .take(limit);
    }

    // Date-only range: serve straight from the createdAt index instead of
    // scanning then filtering in JavaScript.
    if (!args.paymentStatus && !args.orderStatus && !args.search) {
      return await ctx.db
        .query("orders")
        .withIndex("by_createdAt", (q) =>
          (args.startDate ? q.gte("createdAt", args.startDate) : q).lte(
            "createdAt",
            args.endDate ?? Number.MAX_SAFE_INTEGER
          )
        )
        .order("desc")
        .take(limit);
    }

    // A single status filter can use the composite status/date index directly.
    // This avoids collecting every historical order with that status just to
    // display the newest bounded page.
    if (!args.search && Boolean(args.paymentStatus) !== Boolean(args.orderStatus)) {
      if (args.paymentStatus) {
        return await ctx.db
          .query("orders")
          .withIndex("by_paymentStatus_createdAt", (q) =>
            (startDate
              ? q.eq("paymentStatus", args.paymentStatus as "pending" | "completed" | "failed" | "refunded")
                  .gte("createdAt", startDate)
              : q.eq("paymentStatus", args.paymentStatus as "pending" | "completed" | "failed" | "refunded")
            ).lte("createdAt", args.endDate ?? Number.MAX_SAFE_INTEGER)
          )
          .order("desc")
          .take(limit);
      }
      return await ctx.db
        .query("orders")
        .withIndex("by_status_createdAt", (q) =>
          (startDate
            ? q.eq("orderStatus", args.orderStatus as "pending" | "processing" | "completed" | "cancelled")
                .gte("createdAt", startDate)
            : q.eq("orderStatus", args.orderStatus as "pending" | "processing" | "completed" | "cancelled")
          ).lte("createdAt", args.endDate ?? Number.MAX_SAFE_INTEGER)
        )
        .order("desc")
        .take(limit);
    }

    const q = args.paymentStatus
      ? ctx.db.query("orders").withIndex("by_paymentStatus", (q) =>
          q.eq("paymentStatus", args.paymentStatus as "pending" | "completed" | "failed" | "refunded")
        )
      : args.orderStatus
      ? ctx.db.query("orders").withIndex("by_orderStatus", (q) =>
          q.eq("orderStatus", args.orderStatus as "pending" | "processing" | "completed" | "cancelled")
        )
      : ctx.db.query("orders").withIndex("by_createdAt", (q) => q);

    let results = await q.collect();
    if (args.startDate) results = results.filter((o) => o.createdAt >= args.startDate!);
    if (args.endDate) results = results.filter((o) => o.createdAt <= args.endDate!);

    if (args.search) {
      const lower = sanitizeSearch(args.search).toLowerCase();
      results = results.filter((o) =>
        o.orderNumber.toLowerCase().includes(lower) ||
        o.customerName.toLowerCase().includes(lower) ||
        o.customerEmail.toLowerCase().includes(lower)
      );
    }

    return results.sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
  },
});

export const getById = query({
  args: { id: v.id("orders") },
  handler: async (ctx, args) => {
    const me = await getCurrentUser(ctx);
    const order = await ctx.db.get(args.id);
    if (!order) return null;
    if (!me) return null;
    if (me.role === "superadmin" || me.role === "admin" || me.role === "owner" || me.role === "editor") return order;
    if (order.customerEmail === me.email) return order;
    return null;
  },
});

/**
 * Public lookup by human-readable order number (e.g. "TW-..."). Used by the
 * order confirmation page so the displayed total comes from the DB rather
 * than a user-controllable URL parameter.
 */
export const getByOrderNumber = query({
  args: { orderNumber: v.string() },
  handler: async (ctx, args) => {
    const order = await ctx.db
      .query("orders")
      .withIndex("by_orderNumber", (q) => q.eq("orderNumber", args.orderNumber))
      .first();
    if (!order) return null;
    const me = await getCurrentUser(ctx);
    // Only the order owner or an admin can read it.
    if (me && (me.role === "superadmin" || me.role === "admin" || me.role === "owner" || me.role === "editor")) {
      return order;
    }
    if (me && me.email && order.customerEmail === me.email) {
      return order;
    }
    return null;
  },
});

// Internal: called by orderEmails action — requires admin auth.
export const getByIdInternal = query({
  args: { id: v.id("orders") },
  handler: async (ctx, args) => {
    if (!(await requireAdminSilent(ctx))) return null;
    return await ctx.db.get(args.id);
  },
});

/**
 * Internal query for payment callbacks (Pesapal).
 * No auth required — called from HTTP actions that have no user context.
 */
export const getOrderForPayment = internalQuery({
  args: { id: v.id("orders") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.id);
  },
});

/**
 * Internal query to resolve an order by its gateway payment id.
 * Used as a fallback when a payment row is missing for a callback.
 */
export const getOrderByPaymentId = internalQuery({
  args: { paymentId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("orders")
      .withIndex("by_paymentId", (q) => q.eq("paymentId", args.paymentId))
      .first();
  },
});

/**
 * Internal mutation to update order status from payment callbacks.
 * No auth required — called from HTTP actions.
 */
export const updateOrderFromPaymentById = internalMutation({
  args: {
    id: v.id("orders"),
    paymentStatus: v.optional(v.union(v.literal("pending"), v.literal("completed"), v.literal("failed"), v.literal("refunded"))),
    orderStatus: v.optional(v.union(v.literal("pending"), v.literal("processing"), v.literal("completed"), v.literal("cancelled"))),
    paymentId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const patch: Record<string, unknown> = { updatedAt: Date.now() };
    if (args.paymentStatus) patch.paymentStatus = args.paymentStatus;
    if (args.orderStatus) patch.orderStatus = args.orderStatus;
    if (args.paymentId) patch.paymentId = args.paymentId;
    await ctx.db.patch(args.id, patch);
    return args.id;
  },
});

const orderCreateArgs = {
  orderNumber: v.string(),
  customerId: v.optional(v.id("customers")),
  customerEmail: v.string(),
  customerName: v.string(),
  items: v.array(v.object({
    productId: v.id("products"),
    productName: v.string(),
    productType: v.optional(v.union(v.literal("template"), v.literal("book"))),
    quantity: v.number(),
    price: v.number(),
  })),
  subtotal: v.number(),
  tax: v.number(),
  discountAmount: v.optional(v.number()),
  total: v.number(),
  paymentMethod: v.string(),
  paymentStatus: v.union(v.literal("pending"), v.literal("completed"), v.literal("failed"), v.literal("refunded")),
  orderStatus: v.union(v.literal("pending"), v.literal("processing"), v.literal("completed"), v.literal("cancelled")),
  downloadLinks: v.array(v.object({
    productId: v.id("products"),
    downloadCount: v.number(),
    expiresAt: v.optional(v.number()),
    url: v.optional(v.string()),
  })),
  couponCode: v.optional(v.string()),
  ipAddress: v.optional(v.string()),
  userAgent: v.optional(v.string()),
  country: v.optional(v.string()),
  region: v.optional(v.string()),
  city: v.optional(v.string()),
  sessionId: v.optional(v.string()),
  currency: v.optional(v.string()),
  billingAddress: v.optional(v.object({
    street: v.optional(v.string()),
    city: v.optional(v.string()),
    state: v.optional(v.string()),
    country: v.optional(v.string()),
    postalCode: v.optional(v.string()),
  })),
  notes: v.optional(v.string()),
};

async function insertOrder(ctx: MutationCtx, args: {
  orderNumber: string;
  customerId?: Id<"customers">;
  customerEmail: string;
  customerName: string;
  items: { productId: Id<"products">; productName: string; productType?: "template" | "book"; quantity: number; price: number }[];
  subtotal: number;
  tax: number;
  discountAmount?: number;
  total: number;
  paymentMethod: string;
  paymentStatus: "pending" | "completed" | "failed" | "refunded";
  orderStatus: "pending" | "processing" | "completed" | "cancelled";
  downloadLinks: { productId: Id<"products">; downloadCount: number; expiresAt?: number; url?: string }[];
  couponCode?: string;
  ipAddress?: string;
  userAgent?: string;
  country?: string;
  region?: string;
  city?: string;
  sessionId?: string;
  billingAddress?: {
    street?: string;
    city?: string;
    state?: string;
    country?: string;
    postalCode?: string;
  };
  notes?: string;
}) {
  const now = Date.now();
  const orderId = await ctx.db.insert("orders", {
    ...args,
    createdAt: now,
    updatedAt: now,
  });

  return orderId;
}

// Admin-only: manual order creation from the admin dashboard
export const create = mutation({
  args: orderCreateArgs,
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const start = Date.now();
    const id = await insertOrder(ctx, args);
    const latencyMs = Date.now() - start;
    await auditLog(ctx, {
      action: "order.create",
      entityType: "order",
      entityId: id,
      summary: `Created order for ${args.customerEmail} — ${args.items.length} item(s)`,
      latencyMs,
      source: "mutation",
    });
    if (latencyMs > 1000) {
      await performanceLog(ctx, {
        action: "order.create",
        entityType: "order",
        entityId: id,
        summary: `Slow order creation: ${latencyMs}ms`,
        latencyMs,
        source: "mutation",
      });
    }
    return id;
  },
});

// Internal: called by checkout/payment HTTP actions (server-side computed totals)
export const createInternal = internalMutation({
  args: orderCreateArgs,
  handler: async (ctx, args) => {
    return await insertOrder(ctx, args);
  },
});

export const bulkUpdateStatus = mutation({
  args: {
    ids: v.array(v.id("orders")),
    paymentStatus: v.optional(v.union(v.literal("pending"), v.literal("completed"), v.literal("failed"), v.literal("refunded"))),
    orderStatus: v.optional(v.union(v.literal("pending"), v.literal("processing"), v.literal("completed"), v.literal("cancelled"))),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const { ids, paymentStatus, orderStatus } = args;
    if (ids.length === 0) return { updated: 0 };
    if (ids.length > 100) throw new Error("Too many orders selected (max 100 per bulk update)");
    if (!paymentStatus && !orderStatus) throw new Error("Nothing to update");

    const now = Date.now();
    let updated = 0;
    // A single mutation is a single transaction: either every selected order
    // is patched or none are — no partial-failure states.
    for (const id of ids) {
      const order = await ctx.db.get(id);
      if (!order) continue;
      const fields: {
        updatedAt: number;
        orderStatus?: "pending" | "processing" | "completed" | "cancelled";
        paymentStatus?: "pending" | "completed" | "failed" | "refunded";
      } = { updatedAt: now };
      if (orderStatus && order.orderStatus !== orderStatus) fields.orderStatus = orderStatus;
      if (paymentStatus && order.paymentStatus !== paymentStatus) fields.paymentStatus = paymentStatus;
      if (fields.orderStatus || fields.paymentStatus) {
        await ctx.db.patch(id, fields);
        updated++;
      }
    }

    await auditLog(ctx, {
      action: "order.bulk_update",
      entityType: "order",
      entityId: ids[0],
      summary: `Bulk updated ${updated} order(s) — orderStatus: ${orderStatus ?? "unchanged"}, paymentStatus: ${paymentStatus ?? "unchanged"}`,
      changes: { ids, orderStatus, paymentStatus },
    });

    return { updated };
  },
});

export const updateStatus = mutation({
  args: {
    id: v.id("orders"),
    paymentStatus: v.optional(v.union(v.literal("pending"), v.literal("completed"), v.literal("failed"), v.literal("refunded"))),
    orderStatus: v.optional(v.union(v.literal("pending"), v.literal("processing"), v.literal("completed"), v.literal("cancelled"))),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const { id, ...updates } = args;
    const filtered = Object.fromEntries(Object.entries(updates).filter(([, v]) => v !== undefined));
    const previous = await ctx.db.get(id);
    if (!previous) throw new Error("Order not found");

    await ctx.db.patch(id, { ...filtered, updatedAt: Date.now() });

    // Notify the customer via email if status actually changed
    const statusChanged =
      (args.orderStatus && args.orderStatus !== previous.orderStatus) ||
      (args.paymentStatus && args.paymentStatus !== previous.paymentStatus);

    if (statusChanged) {
      await ctx.scheduler.runAfter(0, internal.orderEmails.sendOrderStatusEmail, {
        orderId: id,
        previousOrderStatus: previous.orderStatus,
        previousPaymentStatus: previous.paymentStatus,
      });
    }

    await auditLog(ctx, {
      action: "order.status_update",
      entityType: "order",
      entityId: id,
      summary: `Updated order "${previous.orderNumber}" — payment: ${args.paymentStatus ?? previous.paymentStatus}, order: ${args.orderStatus ?? previous.orderStatus}`,
      changes: filtered,
    });
  },
});

export const remove = mutation({
  args: { id: v.id("orders") },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const order = await ctx.db.get(args.id);
    await ctx.db.delete(args.id);
    await auditLog(ctx, {
      action: "order.delete",
      entityType: "order",
      entityId: args.id,
      summary: `Deleted order "${order?.orderNumber ?? args.id}"`,
    });
  },
});

export const updateFromPayment = internalMutation({
  args: {
    orderId: v.string(),
    paymentStatus: v.optional(v.union(v.literal("pending"), v.literal("completed"), v.literal("failed"), v.literal("refunded"))),
    orderStatus: v.optional(v.union(v.literal("pending"), v.literal("processing"), v.literal("completed"), v.literal("cancelled"))),
    paymentId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const orders = await ctx.db
      .query("orders")
      .withIndex("by_orderNumber", (q) => q.eq("orderNumber", args.orderId))
      .collect();

    const order = orders[0];
    if (!order) return null;

    const patch: Record<string, unknown> = { updatedAt: Date.now() };
    if (args.paymentStatus) patch.paymentStatus = args.paymentStatus;
    if (args.orderStatus) patch.orderStatus = args.orderStatus;
    if (args.paymentId) patch.paymentId = args.paymentId;

    await ctx.db.patch(order._id, patch);
    return order._id;
  },
});

export const stats = query({
  args: {},
  handler: async (ctx) => {
    if (!(await requireAdminSilent(ctx))) return { total: 0, totalRevenue: 0, pending: 0, completed: 0, refunded: 0, averageOrderValue: 0 };
    const all = await ctx.db.query("orders").collect();
    const totalRevenue = all.reduce((sum, o) => sum + (o.paymentStatus === "completed" ? o.total : 0), 0);
    const pending = all.filter((o) => o.paymentStatus === "pending").length;
    const completed = all.filter((o) => o.paymentStatus === "completed").length;
    return {
      total: all.length,
      totalRevenue,
      pending,
      completed,
      refunded: all.filter((o) => o.paymentStatus === "refunded").length,
      failed: all.filter((o) => o.paymentStatus === "failed").length,
    };
  },
});

/**
 * Aggregate order count by payment method (e.g. "MTN MoMo", "Card").
 * Used by the analytics page to show a real payment-method pie chart.
 */
export const paymentMethodBreakdown = query({
  args: {
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    if (!(await requireAdminSilent(ctx))) return [];
    const all = await ctx.db
      .query("orders")
      .withIndex("by_createdAt", (q) =>
        (args.startDate ? q.gte("createdAt", args.startDate) : q).lte(
          "createdAt",
          args.endDate ?? Number.MAX_SAFE_INTEGER
        )
      )
      .collect();
    const counts = new Map<string, number>();
    for (const o of all) {
      const key = o.paymentMethod || "Unknown";
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([name, value]) => ({ name, value }));
  },
});

/**
 * Group customers into lifetime value brackets for cohort analysis.
 */
export const customerLtvSegments = query({
  args: {},
  handler: async (ctx) => {
    if (!(await requireAdminSilent(ctx))) return [];
    const all = await ctx.db.query("customers").collect();
    const brackets = [
      { label: "0", min: 0, max: 0, count: 0 },
      { label: "< 50K", min: 1, max: 49_999, count: 0 },
      { label: "50K–250K", min: 50_000, max: 250_000, count: 0 },
      { label: "250K–1M", min: 250_001, max: 1_000_000, count: 0 },
      { label: "> 1M", min: 1_000_001, max: Number.MAX_SAFE_INTEGER, count: 0 },
    ];
    for (const c of all) {
      const ltv = c.lifetimeValue;
      for (const b of brackets) {
        if (ltv >= b.min && ltv <= b.max) {
          b.count++;
          break;
        }
      }
    }
    return brackets.map(({ label, count }) => ({ label, count }));
  },
});

export const geoBreakdown = query({
  args: {
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    if (!(await requireAdminSilent(ctx))) return [];
    const all = await ctx.db
      .query("orders")
      .withIndex("by_createdAt", (q) =>
        (args.startDate ? q.gte("createdAt", args.startDate) : q).lte(
          "createdAt",
          args.endDate ?? Number.MAX_SAFE_INTEGER
        )
      )
      .collect();
    const countryData = new Map<string, { orders: number; revenue: number; regions: Map<string, number>; cities: Map<string, number> }>();
    for (const o of all) {
      const country = o.country || "Unknown";
      const existing = countryData.get(country) ?? { orders: 0, revenue: 0, regions: new Map(), cities: new Map() };
      existing.orders++;
      if (o.paymentStatus === "completed") existing.revenue += o.total;
      if (o.region) {
        existing.regions.set(o.region, (existing.regions.get(o.region) ?? 0) + 1);
      }
      if (o.city) {
        existing.cities.set(o.city, (existing.cities.get(o.city) ?? 0) + 1);
      }
      countryData.set(country, existing);
    }
    return Array.from(countryData.entries())
      .map(([country, data]) => ({
        country,
        orders: data.orders,
        revenue: data.revenue,
        regions: Array.from(data.regions.entries())
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count),
        cities: Array.from(data.cities.entries())
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count),
      }))
      .sort((a, b) => b.orders - a.orders);
  },
});

export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const me = await getCurrentUser(ctx);
    if (!me) return [];
    return await ctx.db
      .query("orders")
      .withIndex("by_customerEmail", (q) => q.eq("customerEmail", me.email))
      .order("desc")
      .take(50);
  },
});

/** Admin: most recent orders for a given customer email (detail panel). */
export const listByCustomerEmail = query({
  args: { email: v.string(), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    if (!(await requireAdminSilent(ctx))) return [];
    return await ctx.db
      .query("orders")
      .withIndex("by_customerEmail", (q) => q.eq("customerEmail", args.email))
      .order("desc")
      .take(args.limit ?? 5);
  },
});

/**
 * "Frequently bought together" recommendations. Given a target product, count
 * how many completed orders bundled it together with each other product, and
 * return the most-commonly co-purchased products (published only).
 */
export const getCoPurchased = query({
  args: {
    productId: v.id("products"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const take = Math.min(Math.max(args.limit ?? 3, 1), 12);
    // Public, reactive query: bound the scan to the most recent completed
    // orders so its cost cannot grow with the whole order history.
    const orders = await ctx.db
      .query("orders")
      .withIndex("by_paymentStatus", (q) => q.eq("paymentStatus", "completed"))
      .order("desc")
      .take(CO_PURCHASE_SCAN);

    const scores = new Map<string, { count: number; name?: string }>();
    for (const order of orders) {
      const present = new Set(order.items.map((it) => it.productId));
      if (!present.has(args.productId)) continue;
      for (const item of order.items) {
        if (item.productId === args.productId) continue;
        const cur = scores.get(item.productId) ?? { count: 0 };
        cur.count += item.quantity ?? 1;
        cur.name = cur.name ?? item.productName;
        scores.set(item.productId, cur);
      }
    }

    const ranked = Array.from(scores.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, take);

    const out: Array<Record<string, unknown> & { _id: Id<"products"> }> = [];
    for (const [id] of ranked) {
      const p = await ctx.db.get(id as Id<"products">);
      if (p && p.status === "published") {
        out.push({
          _id: p._id,
          name: p.name,
          slug: p.slug,
          shortDescription: p.shortDescription,
          price: p.salePrice ?? p.price,
          salePrice: p.salePrice,
          category: p.category,
          thumbnail: p.thumbnail ?? "",
          galleryImages: p.galleryImages ?? [],
          rating: p.rating,
          reviewCount: p.reviewCount,
          featured: p.featured,
          fileType: p.fileType,
          tags: p.tags ?? [],
          downloadLimit: p.downloadLimit,
          hasDownloadableFile: !!(p.downloadableFileStorageId ?? p.downloadableFile),
          totalSales: p.totalSales,
          coPurchases: scores.get(id)?.count ?? 0,
          createdAt: p.createdAt,
          updatedAt: p.updatedAt,
        });
      }
    }
    return out;
  },
});
