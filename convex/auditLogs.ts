import { internalMutation, mutation, query } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { requireAdmin, requireAdminSilent } from "./users";
import { checkRateLimit } from "./rateLimit";
import { sanitizeSearch } from "./lib/sanitize";

type AuditLogLevel = "info" | "warning" | "error" | "critical";
type AuditLogSource = "mutation" | "query" | "http" | "webhook" | "action" | "scheduler";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Sort-maximum sentinel so every index range is explicitly bounded. */
const MAX_TIMESTAMP = 9007199254740991;

/**
 * Upper bound on how many audit rows a single read scans. Combined with an
 * index-range date window this keeps reads flat as the table grows.
 */
const MAX_LOG_SCAN = 5000;
/** Row cap for the filter-dropdown helpers (recent rows are representative). */
const MAX_FILTER_SCAN = 2000;
/** Maximum rows pruned per cleanup transaction. */
const CLEANUP_BATCH = 100;
/** Leave headroom for unusually large changes/metadata payloads. */
const CLEANUP_MIN_BYTES_REMAINING = 2 * 1024 * 1024;

/** Resolve a start cutoff from an explicit timestamp or a trailing-days window. */
function resolveStartDate(startDate?: number, days?: number): number | undefined {
  if (days && days > 0) return Date.now() - days * DAY_MS;
  return startDate;
}

/**
 * Log an audit event. This is the primary entry point for all audit logging.
 * Auto-resolves the actor from the auth context.
 * Internal only (HTTP actions and webhooks call it via `internal.auditLogs.log`):
 * a public mutation would let anyone on the internet forge audit entries.
 * Rate-limited to prevent log flooding from unauthenticated callers.
 */
export const log = internalMutation({
  args: {
    action: v.string(),
    entityType: v.string(),
    entityId: v.string(),
    summary: v.string(),
    changes: v.optional(v.any()),
    ipAddress: v.optional(v.string()),
    level: v.optional(v.union(
      v.literal("info"),
      v.literal("warning"),
      v.literal("error"),
      v.literal("critical"),
    )),
    source: v.optional(v.union(
      v.literal("mutation"),
      v.literal("query"),
      v.literal("http"),
      v.literal("webhook"),
      v.literal("action"),
      v.literal("scheduler"),
    )),
    latencyMs: v.optional(v.number()),
    stackTrace: v.optional(v.string()),
    metadata: v.optional(v.any()),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();

    // Rate limit unauthenticated callers to prevent log flooding
    if (!identity) {
      await checkRateLimit(ctx, "auditLog:anonymous", args.entityId, 30, 60_000);
    }

    let actorId = undefined;
    let actorEmail = "unknown";
    let actorName = undefined;

    if (identity) {
      const user = await ctx.db
        .query("users")
        .withIndex("by_tokenIdentifier", (q) =>
          q.eq("tokenIdentifier", identity.tokenIdentifier)
        )
        .first();
      actorId = user?._id;
      actorEmail = user?.email ?? identity.email ?? "unknown";
      actorName = user?.name;
    }

    return await ctx.db.insert("auditLogs", {
      actorId,
      actorEmail,
      actorName,
      action: args.action,
      entityType: args.entityType,
      entityId: args.entityId,
      summary: args.summary,
      changes: args.changes,
      ipAddress: args.ipAddress,
      createdAt: Date.now(),
      level: args.level ?? "info",
      source: args.source,
      latencyMs: args.latencyMs,
      stackTrace: args.stackTrace,
      metadata: args.metadata,
    });
  },
});

/**
 * List audit logs with filtering, search, and pagination.
 */
export const list = query({
  args: {
    entityType: v.optional(v.string()),
    action: v.optional(v.string()),
    actorEmail: v.optional(v.string()),
    search: v.optional(v.string()),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
    days: v.optional(v.number()),
    level: v.optional(v.string()),
    levels: v.optional(v.array(v.string())),
    source: v.optional(v.string()),
    limit: v.optional(v.number()),
    offset: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    if (!(await requireAdminSilent(ctx))) return { logs: [], total: 0 };

    const startDate = resolveStartDate(args.startDate, args.days);

    // The date window goes into the index and the row count is capped, so a
    // wide window (or a large table) can't become an unbounded scan.
    let q = ctx.db.query("auditLogs").withIndex("by_createdAt", (range) =>
      range
        .gte("createdAt", startDate ?? 0)
        .lte("createdAt", args.endDate ?? MAX_TIMESTAMP)
    );

    if (args.entityType) {
      q = q.filter((q) => q.eq(q.field("entityType"), args.entityType!));
    }
    if (args.action) {
      q = q.filter((q) => q.eq(q.field("action"), args.action!));
    }
    if (args.actorEmail) {
      q = q.filter((q) =>
        q.eq(q.field("actorEmail"), args.actorEmail!)
      );
    }
    if (args.level) {
      q = q.filter((q) => q.eq(q.field("level"), args.level as AuditLogLevel));
    }
    if (args.source) {
      q = q.filter((q) => q.eq(q.field("source"), args.source as AuditLogSource));
    }

    const all = await q.order("desc").take(MAX_LOG_SCAN);

    let filtered = all;
    if (args.levels?.length) {
      filtered = filtered.filter((l) => args.levels!.includes(l.level ?? "info"));
    }
    if (args.search) {
      const s = sanitizeSearch(args.search).toLowerCase();
      filtered = filtered.filter(
        (log) =>
          log.summary.toLowerCase().includes(s) ||
          log.actorEmail.toLowerCase().includes(s) ||
          log.entityType.toLowerCase().includes(s) ||
          log.entityId.toLowerCase().includes(s) ||
          log.action.toLowerCase().includes(s)
      );
    }

    const total = filtered.length;
    const offset = args.offset ?? 0;
    const limit = args.limit ?? 50;
    const logs = filtered.slice(offset, offset + limit);

    return { logs, total };
  },
});

/**
 * Get audit log statistics — includes performance and error breakdowns,
 * daily activity trend, and slow-operation highlights.
 */
export const stats = query({
  args: {
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
    days: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    if (!(await requireAdminSilent(ctx))) {
      return {
        total: 0, byAction: {}, byEntity: {}, byActor: {}, recentActivity: [],
        byLevel: {}, bySource: {}, errorCount: 0, warningCount: 0,
        avgLatencyMs: 0, p50LatencyMs: 0, p95LatencyMs: 0, p99LatencyMs: 0,
        slowOpsCount: 0, slowOps: [], trend: [],
      };
    }

    // Default to a trailing 30-day window so an unparameterized call can never
    // scan the whole table; the row cap bounds larger windows.
    const startDate = resolveStartDate(args.startDate, args.days) ?? Date.now() - 30 * DAY_MS;

    const logs = await ctx.db
      .query("auditLogs")
      .withIndex("by_createdAt", (range) =>
        range.gte("createdAt", startDate).lte("createdAt", args.endDate ?? MAX_TIMESTAMP)
      )
      .order("desc")
      .take(MAX_LOG_SCAN);

    const byAction: Record<string, number> = {};
    const byEntity: Record<string, number> = {};
    const byActor: Record<string, number> = {};
    const byLevel: Record<string, number> = {};
    const bySource: Record<string, number> = {};

    let errorCount = 0;
    let warningCount = 0;
    let totalLatency = 0;
    let latencyCount = 0;
    const latencies: number[] = [];
    let slowOpsCount = 0;

    // Daily activity buckets (UTC day start → count) for the trend chart.
    const dayMs = 24 * 60 * 60 * 1000;
    const trendMap = new Map<number, number>();

    for (const log of logs) {
      byAction[log.action] = (byAction[log.action] || 0) + 1;
      byEntity[log.entityType] = (byEntity[log.entityType] || 0) + 1;
      byActor[log.actorEmail] = (byActor[log.actorEmail] || 0) + 1;

      const level = log.level ?? "info";
      byLevel[level] = (byLevel[level] || 0) + 1;
      if (level === "error" || level === "critical") errorCount++;
      if (level === "warning") warningCount++;

      if (log.source) {
        bySource[log.source] = (bySource[log.source] || 0) + 1;
      }

      if (log.latencyMs != null) {
        totalLatency += log.latencyMs;
        latencyCount++;
        latencies.push(log.latencyMs);
        if (log.latencyMs > 2000) slowOpsCount++;
      }

      const dayStart = Math.floor(log.createdAt / dayMs) * dayMs;
      trendMap.set(dayStart, (trendMap.get(dayStart) ?? 0) + 1);
    }

    // Calculate percentiles
    latencies.sort((a, b) => a - b);
    const percentile = (p: number) =>
      latencies.length > 0
        ? latencies[Math.min(Math.floor(latencies.length * p), latencies.length - 1)]
        : 0;
    const p50LatencyMs = percentile(0.5);
    const p95LatencyMs = percentile(0.95);
    const p99LatencyMs = percentile(0.99);
    const avgLatencyMs = latencyCount > 0 ? Math.round(totalLatency / latencyCount) : 0;

    const recentActivity = logs.slice(0, 20);

    // Top slow operations by latency, capped at 20.
    const slowOps = logs
      .filter((l) => l.latencyMs != null)
      .sort((a, b) => (b.latencyMs ?? 0) - (a.latencyMs ?? 0))
      .slice(0, 20)
      .map((l) => ({
        _id: l._id,
        action: l.action,
        entityType: l.entityType,
        entityId: l.entityId,
        summary: l.summary,
        latencyMs: l.latencyMs,
        level: l.level,
        source: l.source,
        createdAt: l.createdAt,
        actorEmail: l.actorEmail,
        actorName: l.actorName,
        actorId: l.actorId,
        changes: l.changes,
        metadata: l.metadata,
        stackTrace: l.stackTrace,
        ipAddress: l.ipAddress,
      }));

    const trend = [...trendMap.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([timestamp, count]) => ({ timestamp, count }));

    return {
      total: logs.length,
      byAction,
      byEntity,
      byActor,
      recentActivity,
      byLevel,
      bySource,
      errorCount,
      warningCount,
      avgLatencyMs,
      p50LatencyMs,
      p95LatencyMs,
      p99LatencyMs,
      slowOpsCount,
      slowOps,
      trend,
    };
  },
});

/**
 * Get performance metrics — latency breakdown, slow operations, percentiles.
 */
export const performance = query({
  args: {
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    if (!(await requireAdminSilent(ctx))) {
      return { slowOps: [], avgLatencyMs: 0, p50: 0, p95: 0, p99: 0, total: 0 };
    }

    // Bound the window (default 30 days) and cap rows.
    const startDate = args.startDate ?? Date.now() - 30 * DAY_MS;

    const logs = await ctx.db
      .query("auditLogs")
      .withIndex("by_createdAt", (range) =>
        range.gte("createdAt", startDate).lte("createdAt", args.endDate ?? MAX_TIMESTAMP)
      )
      .order("desc")
      .take(MAX_LOG_SCAN);
    const withLatency = logs.filter((l) => l.latencyMs != null);
    const latencies = withLatency.map((l) => l.latencyMs!).sort((a, b) => a - b);

    // Slow ops (sorted by latency desc)
    const slowOps = withLatency
      .sort((a, b) => (b.latencyMs ?? 0) - (a.latencyMs ?? 0))
      .slice(0, args.limit ?? 20)
      .map((l) => ({
        _id: l._id,
        action: l.action,
        entityType: l.entityType,
        entityId: l.entityId,
        summary: l.summary,
        latencyMs: l.latencyMs,
        level: l.level,
        source: l.source,
        createdAt: l.createdAt,
        actorEmail: l.actorEmail,
      }));

    const percentile = (arr: number[], p: number) => {
      if (arr.length === 0) return 0;
      const idx = Math.floor(arr.length * p);
      return arr[Math.min(idx, arr.length - 1)];
    };

    return {
      slowOps,
      avgLatencyMs: latencies.length > 0
        ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
        : 0,
      p50: percentile(latencies, 0.5),
      p95: percentile(latencies, 0.95),
      p99: percentile(latencies, 0.99),
      total: withLatency.length,
    };
  },
});

/**
 * Get error log entries — recent errors with stack traces.
 */
export const errors = query({
  args: {
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
    source: v.optional(v.string()),
    limit: v.optional(v.number()),
    offset: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    if (!(await requireAdminSilent(ctx))) return { errors: [], total: 0 };

    // Bound the window (default 30 days) and cap rows.
    const startDate = args.startDate ?? Date.now() - 30 * DAY_MS;

    const all = await ctx.db
      .query("auditLogs")
      .withIndex("by_createdAt", (range) =>
        range.gte("createdAt", startDate).lte("createdAt", args.endDate ?? MAX_TIMESTAMP)
      )
      .order("desc")
      .take(MAX_LOG_SCAN);

    // Filter to errors and criticals only
    let filtered = all.filter((l) => l.level === "error" || l.level === "critical");

    if (args.source) {
      filtered = filtered.filter((l) => l.source === args.source);
    }

    const total = filtered.length;
    const offset = args.offset ?? 0;
    const limit = args.limit ?? 50;
    const errors = filtered.slice(offset, offset + limit);

    return { errors, total };
  },
});

/**
 * Get unique error actions/types for filtering.
 */
export const uniqueErrorActions = query({
  args: {
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    if (!(await requireAdminSilent(ctx))) return [];

    // Bound the window (default 30 days) and cap rows.
    const startDate = args.startDate ?? Date.now() - 30 * DAY_MS;

    const logs = await ctx.db
      .query("auditLogs")
      .withIndex("by_createdAt", (range) =>
        range.gte("createdAt", startDate).lte("createdAt", args.endDate ?? MAX_TIMESTAMP)
      )
      .take(MAX_LOG_SCAN);
    const errorLogs = logs.filter((l) => l.level === "error" || l.level === "critical");
    const actions = [...new Set(errorLogs.map((l) => l.action))];
    return actions.sort();
  },
});

/**
 * Get a single audit log by ID.
 */
export const getById = query({
  args: { id: v.id("auditLogs") },
  handler: async (ctx, args) => {
    if (!(await requireAdminSilent(ctx))) return null;
    return await ctx.db.get(args.id);
  },
});

/**
 * Delete old audit logs (cleanup).
 */
export const cleanup = mutation({
  args: { olderThan: v.number() },
  returns: v.number(),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const cutoff = Date.now() - args.olderThan;
    const result = await deleteAuditLogBatch(ctx, cutoff);
    if (result.hasMore) {
      await ctx.scheduler.runAfter(0, internal.auditLogs.cleanupBatch, { cutoff });
    }
    return result.deleted;
  },
});

/** Delete one byte-bounded batch, then continue in a fresh transaction. */
export const cleanupBatch = internalMutation({
  args: { cutoff: v.number() },
  returns: v.number(),
  handler: async (ctx, args) => {
    const result = await deleteAuditLogBatch(ctx, args.cutoff);
    if (result.hasMore) {
      await ctx.scheduler.runAfter(0, internal.auditLogs.cleanupBatch, args);
    }
    return result.deleted;
  },
});

async function deleteAuditLogBatch(ctx: MutationCtx, cutoff: number) {
  let deleted = 0;
  let hasMore = false;
  const old = ctx.db
    .query("auditLogs")
    .withIndex("by_createdAt", (q) => q.lt("createdAt", cutoff));

  for await (const log of old) {
    await ctx.db.delete(log._id);
    deleted += 1;

    const metrics = await ctx.meta.getTransactionMetrics();
    if (
      deleted >= CLEANUP_BATCH ||
      metrics.bytesRead.remaining < CLEANUP_MIN_BYTES_REMAINING ||
      metrics.bytesWritten.remaining < CLEANUP_MIN_BYTES_REMAINING
    ) {
      hasMore = true;
      break;
    }
  }

  return { deleted, hasMore };
}

/**
 * Get unique actor emails for filter dropdown.
 */
export const uniqueActors = query({
  handler: async (ctx) => {
    if (!(await requireAdminSilent(ctx))) return [];
    const logs = await ctx.db
      .query("auditLogs")
      .withIndex("by_createdAt")
      .order("desc")
      .take(MAX_FILTER_SCAN);
    const emails = [...new Set(logs.map((l) => l.actorEmail))];
    return emails.sort();
  },
});

/**
 * Get unique entity types for filter dropdown.
 */
export const uniqueEntityTypes = query({
  handler: async (ctx) => {
    if (!(await requireAdminSilent(ctx))) return [];
    const logs = await ctx.db
      .query("auditLogs")
      .withIndex("by_createdAt")
      .order("desc")
      .take(MAX_FILTER_SCAN);
    const types = [...new Set(logs.map((l) => l.entityType))];
    return types.sort();
  },
});
