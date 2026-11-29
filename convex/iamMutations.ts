import { internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { createSession, recordSecurityEvent } from "./lib/sessions";
import { normalizeEmail, isSuperAdminEmail, initialRoleForEmail, sha256Hex } from "./lib/tokens";

/** Pending-MFA window for Google sign-ins (matches password login). */
const MFA_PENDING_MS = 5 * 60 * 1000;

export const finalizeGoogleLogin = internalMutation({
  args: {
    email: v.string(),
    name: v.string(),
    avatar: v.optional(v.string()),
    rawToken: v.string(),
    /** Pre-generated token used only when the account requires MFA. */
    mfaSessionToken: v.string(),
    /** True when the browser holds a valid "remember this device" MFA grant. */
    mfaRemembered: v.boolean(),
    ipAddress: v.optional(v.string()),
    userAgent: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{ status: "session" | "mfa_required" | "suspended" }> => {
    const email = normalizeEmail(args.email);
    const now = Date.now();
    const existing = await ctx.db
      .query("users")
      .withIndex("by_normalizedEmail", (q) => q.eq("normalizedEmail", email))
      .first();

    let userId;
    let isNewUser = false;
    if (existing) {
      userId = existing._id;

      // SECURITY: a suspended account cannot sign in through any provider.
      if (existing.status === "suspended") {
        await recordSecurityEvent(ctx, {
          userId,
          action: "login",
          result: "suspended",
          ipAddress: args.ipAddress,
          userAgent: args.userAgent,
          metadata: { provider: "google" },
        });
        return { status: "suspended" };
      }

      // SECURITY (account pre-hijacking): if this account was registered with a
      // password but its email was never verified, that password was set by
      // someone who never proved they own the inbox. Google has now proven
      // ownership, so discard the unverified password — the real owner can set
      // one later with "forgot password".
      const discardUnverifiedPassword = !existing.emailVerified && !!existing.passwordHash;

      await ctx.db.patch(existing._id, {
        emailVerified: true,
        name: existing.name ?? args.name,
        avatar: existing.avatar ?? args.avatar,
        role: isSuperAdminEmail(email) ? "superadmin" : existing.role,
        updatedAt: now,
        ...(discardUnverifiedPassword ? { passwordHash: undefined } : {}),
      });

      if (discardUnverifiedPassword) {
        await recordSecurityEvent(ctx, {
          userId,
          action: "unverified_password_discarded",
          result: "success",
          ipAddress: args.ipAddress,
          userAgent: args.userAgent,
          metadata: { provider: "google" },
        });
      }

      // SECURITY: Google is only the first factor. Accounts with MFA enabled
      // must still complete the TOTP challenge unless this device is remembered.
      if (existing.mfaEnabled && !args.mfaRemembered) {
        await ctx.db.insert("verificationTokens", {
          email,
          tokenHash: await sha256Hex(args.mfaSessionToken),
          type: "mfa_pending",
          expiresAt: now + MFA_PENDING_MS,
          createdAt: now,
        });
        await recordSecurityEvent(ctx, {
          userId,
          action: "login",
          result: "mfa_required",
          ipAddress: args.ipAddress,
          userAgent: args.userAgent,
          metadata: { provider: "google" },
        });
        return { status: "mfa_required" };
      }

      await ctx.db.patch(existing._id, {
        lastLoginAt: now,
        loginCount: (existing.loginCount ?? 0) + 1,
        failedLoginCount: 0,
        lockedUntil: undefined,
      });
    } else {
      isNewUser = true;
      const clerkId = `tw_${crypto.randomUUID()}`;
      userId = await ctx.db.insert("users", {
        clerkId,
        tokenIdentifier: `${process.env.CONVEX_AUTH_ISSUER ?? "https://trueworksgroup.com"}|${clerkId}`,
        email,
        normalizedEmail: email,
        emailVerified: true,
        name: args.name,
        avatar: args.avatar,
        role: initialRoleForEmail(email),
        status: "active",
        createdAt: now,
        updatedAt: now,
        securityVersion: 0,
        loginCount: 1,
        lastLoginAt: now,
      });
    }

    await createSession(ctx, {
      userId,
      rawToken: args.rawToken,
      rememberMe: false,
      ipAddress: args.ipAddress,
      userAgent: args.userAgent,
    });

    await recordSecurityEvent(ctx, {
      userId,
      action: "login",
      result: "success",
      ipAddress: args.ipAddress,
      userAgent: args.userAgent,
      metadata: { provider: "google", newUser: isNewUser },
    });

    if (isNewUser) {
      await ctx.scheduler.runAfter(0, internal.email.sendIamWelcomeEmail, {
        to: email,
        name: args.name,
      });
    }

    return { status: "session" };
  },
});
