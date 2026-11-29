"use node";

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { sha256Hex, parseUserAgent } from "./tokens";

// Session helpers shared by IAM mutations. Rate limiting, token issuing and
// session validation live in `convex/iamDb.ts`; keep a single implementation
// of each so security fixes cannot drift between copies.

export type SessionDoc = Doc<"sessions">;
export type UserDoc = Doc<"users">;
export type SessionId = Id<"sessions">;

export const SESSION_IDLE_MS = 30 * 60 * 1000; // 30 min
export const SESSION_ABSOLUTE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const SESSION_ABSOLUTE_REMEMBER_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

export async function createSession(
  ctx: MutationCtx,
  args: {
    userId: Id<"users">;
    rawToken: string;
    rememberMe?: boolean;
    ipAddress?: string;
    userAgent?: string;
  }
): Promise<{ sessionId: string; rawToken: string }> {
  const tokenHash = await sha256Hex(args.rawToken);
  const now = Date.now();
  const absoluteMs = args.rememberMe
    ? SESSION_ABSOLUTE_REMEMBER_MS
    : SESSION_ABSOLUTE_MS;

  const sessionId = await ctx.db.insert("sessions", {
    tokenHash,
    userId: args.userId,
    createdAt: now,
    lastActiveAt: now,
    idleExpiresAt: now + SESSION_IDLE_MS,
    absoluteExpiresAt: now + absoluteMs,
    ipAddress: args.ipAddress,
    userAgent: args.userAgent,
    revoked: false,
  });

  return { sessionId: sessionId as string, rawToken: args.rawToken };
}

export async function revokeSession(
  ctx: MutationCtx,
  sessionId: string
): Promise<void> {
  const now = Date.now();
  await ctx.db.patch(sessionId as SessionId, {
    revoked: true,
    revokedAt: now,
  });
}

/** Revoke every active session for a user (e.g. on suspension). */
export async function revokeAllUserSessions(
  ctx: MutationCtx,
  userId: Id<"users">
): Promise<number> {
  const now = Date.now();
  const active = await ctx.db
    .query("sessions")
    .withIndex("by_userId_revoked", (q) => q.eq("userId", userId).eq("revoked", false))
    .collect();
  for (const s of active) {
    await ctx.db.patch(s._id, { revoked: true, revokedAt: now });
  }
  return active.length;
}

export async function recordSecurityEvent(
  ctx: MutationCtx,
  args: {
    userId: Id<"users">;
    action: string;
    result: string;
    actorId?: Id<"users">;
    ipAddress?: string;
    userAgent?: string;
    metadata?: unknown;
  }
): Promise<void> {
  const parsed = typeof args.userAgent === "string" ? parseUserAgent(args.userAgent) : { device: "Unknown", browser: "Unknown", os: "Unknown" };
  await ctx.db.insert("securityEvents", {
    userId: args.userId,
    actorId: args.actorId,
    action: args.action,
    result: args.result,
    ipAddress: args.ipAddress,
    userAgent: args.userAgent,
    metadata: {
      ...((args.metadata as Record<string, unknown> | undefined) ?? {}),
      device: parsed.device,
      browser: parsed.browser,
      os: parsed.os,
    },
    createdAt: Date.now(),
  });
}
