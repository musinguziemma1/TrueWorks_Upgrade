/// <reference types="vite/client" />
/* eslint-disable @typescript-eslint/no-explicit-any -- test fixtures intentionally loosen Convex document types */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { normalizeEmail, sha256Hex } from "./lib/tokens";
import { sanitizeCss } from "./settings";
import { listActive } from "./subscribers";
import { log as auditLog } from "./auditLogs";

const modules = import.meta.glob("./**/*.ts");

async function insertUser(
  t: ReturnType<typeof convexTest>,
  email: string,
  overrides: Record<string, unknown> = {}
) {
  const now = Date.now();
  return await t.run(async (ctx) =>
    ctx.db.insert("users", {
      clerkId: `tw_${email}`,
      tokenIdentifier: `https://trueworksgroup.com|tw_${email}`,
      email,
      normalizedEmail: normalizeEmail(email),
      emailVerified: true,
      name: "Test User",
      role: "viewer",
      status: "active",
      createdAt: now,
      updatedAt: now,
      securityVersion: 0,
      loginCount: 0,
      ...overrides,
    } as any)
  );
}

async function insertSession(t: ReturnType<typeof convexTest>, userId: any, rawToken: string) {
  const now = Date.now();
  const tokenHash = await sha256Hex(rawToken);
  return await t.run(async (ctx) =>
    ctx.db.insert("sessions", {
      tokenHash,
      userId,
      createdAt: now,
      lastActiveAt: now,
      idleExpiresAt: now + 30 * 60 * 1000,
      absoluteExpiresAt: now + 7 * 24 * 60 * 60 * 1000,
      revoked: false,
    })
  );
}

function makeProduct(overrides: Record<string, unknown> = {}) {
  return {
    name: "Hospital Finance Kit",
    slug: "hospital-finance-kit",
    sku: "TW-HFK-001",
    shortDescription: "A complete hospital finance operating system.",
    description: "<p>Everything a hospital finance team needs.</p>",
    price: 120,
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

describe("IAM rate limiter", () => {
  test("keeps limiting after an expired window and collapses duplicate rows", async () => {
    const t = convexTest(schema, modules);
    const key = "forgot:203.0.113.7";
    // Simulate the rows the old insert-per-window bug left behind.
    await t.run(async (ctx) => {
      for (let i = 0; i < 3; i++) {
        await ctx.db.insert("rateLimits", { key, windowStart: Date.now() - 2 * 60 * 60 * 1000, count: 99 });
      }
    });

    const args = { key, windowMs: 60 * 60 * 1000, maxAttempts: 2 };
    const first = await t.mutation(internal.iamDb.checkRateLimit, args);
    const second = await t.mutation(internal.iamDb.checkRateLimit, args);
    const third = await t.mutation(internal.iamDb.checkRateLimit, args);

    expect(first.allowed).toBe(true);
    expect(second.allowed).toBe(true);
    // The old implementation allowed every call once the first window expired.
    expect(third.allowed).toBe(false);

    const rows = await t.run(async (ctx) =>
      ctx.db.query("rateLimits").withIndex("by_key", (q) => q.eq("key", key)).collect()
    );
    expect(rows).toHaveLength(1);
  });

  test("email login codes cannot be brute-forced", async () => {
    const t = convexTest(schema, modules);
    await insertUser(t, "code@test.com");
    for (let i = 0; i < 5; i++) {
      const res = await t.mutation(internal.iamDb.verifyLoginCode, {
        email: "code@test.com",
        code: String(100000 + i),
        rememberMe: false,
      });
      expect(res.ok).toBe(false);
    }
    const blocked = await t.mutation(internal.iamDb.verifyLoginCode, {
      email: "code@test.com",
      code: "999999",
      rememberMe: false,
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error).toMatch(/too many attempts/i);
  });
});

describe("Suspension", () => {
  test("a suspended user's existing session is rejected and revoked", async () => {
    const t = convexTest(schema, modules);
    const userId = await insertUser(t, "suspended@test.com");
    const sessionId = await insertSession(t, userId, "raw-session-token");
    await t.run(async (ctx) => ctx.db.patch(userId, { status: "suspended" } as any));

    const result = await t.mutation(internal.iamDb.validateSession, { rawToken: "raw-session-token" });
    expect(result.valid).toBe(false);

    const session = await t.run(async (ctx) => ctx.db.get(sessionId));
    expect(session?.revoked).toBe(true);
  });

  test("suspendUser revokes every active session", async () => {
    const t = convexTest(schema, modules);
    await insertUser(t, "root@test.com", { role: "superadmin", tokenIdentifier: "test|root" });
    const target = await insertUser(t, "target@test.com");
    const s1 = await insertSession(t, target, "t1");
    const s2 = await insertSession(t, target, "t2");

    await t.withIdentity({ tokenIdentifier: "test|root", email: "root@test.com" })
      .mutation(api.users.suspendUser, { userId: target });

    const sessions = await t.run(async (ctx) => Promise.all([ctx.db.get(s1), ctx.db.get(s2)]));
    expect(sessions.every((s) => s?.revoked)).toBe(true);
  });
});

describe("Google sign-in hardening", () => {
  const base = {
    name: "Google User",
    rawToken: "google-session-token",
    mfaSessionToken: "google-mfa-token",
    mfaRemembered: false,
  };

  test("refuses suspended accounts", async () => {
    const t = convexTest(schema, modules);
    await insertUser(t, "blocked@test.com", { status: "suspended" });
    const res = await t.mutation(internal.iamMutations.finalizeGoogleLogin, { ...base, email: "blocked@test.com" });
    expect(res.status).toBe("suspended");
    const sessions = await t.run(async (ctx) => ctx.db.query("sessions").collect());
    expect(sessions).toHaveLength(0);
  });

  test("requires the TOTP step for MFA-enabled accounts", async () => {
    const t = convexTest(schema, modules);
    await insertUser(t, "mfa@test.com", { mfaEnabled: true });
    const res = await t.mutation(internal.iamMutations.finalizeGoogleLogin, { ...base, email: "mfa@test.com" });
    expect(res.status).toBe("mfa_required");

    const sessions = await t.run(async (ctx) => ctx.db.query("sessions").collect());
    expect(sessions).toHaveLength(0);
    const pending = await t.query(internal.iamDb.findVerificationTokensByHash, {
      tokenHash: await sha256Hex(base.mfaSessionToken),
    });
    expect(pending.some((p: any) => p.type === "mfa_pending")).toBe(true);
  });

  test("discards a password set on a never-verified account (pre-hijack)", async () => {
    const t = convexTest(schema, modules);
    const userId = await insertUser(t, "victim@test.com", {
      emailVerified: false,
      passwordHash: "scrypt$16384$8$1$attacker$attacker",
    });
    const res = await t.mutation(internal.iamMutations.finalizeGoogleLogin, { ...base, email: "victim@test.com" });
    expect(res.status).toBe("session");
    const user = await t.run(async (ctx) => ctx.db.get(userId));
    expect(user?.emailVerified).toBe(true);
    expect(user?.passwordHash).toBeUndefined();
  });
});

describe("Public API surface", () => {
  // convex-test lets tests call internal functions, so assert the registration
  // itself: Convex only exposes functions flagged `isPublic` to clients.
  test("the subscriber list is registered as internal", () => {
    const fn = listActive as unknown as { isPublic?: boolean; isInternal?: boolean };
    expect(fn.isInternal).toBe(true);
    expect(fn.isPublic).toBeFalsy();
  });

  test("audit log writes are registered as internal", () => {
    const fn = auditLog as unknown as { isPublic?: boolean; isInternal?: boolean };
    expect(fn.isInternal).toBe(true);
    expect(fn.isPublic).toBeFalsy();
  });
});

describe("Abandoned-cart tracking", () => {
  const forgedItem = {
    id: "x",
    name: '<a href="https://evil.example">Claim your refund</a>',
    price: 0.01,
    quantity: 1,
    image: "https://evil.example/pixel.gif",
    slug: "hospital-finance-kit",
  };

  test("anonymous callers cannot target a real inbox", async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => ctx.db.insert("products", makeProduct()));
    await expect(
      t.mutation(api.abandonedCarts.track, { email: "victim@example.com", items: [forgedItem] })
    ).rejects.toThrow(/unauthorized/i);
  });

  test("stores catalog data, never client-supplied names or prices", async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => ctx.db.insert("products", makeProduct()));
    const guest = "guest-abc123@trueworks.local";
    await t.mutation(api.abandonedCarts.track, { email: guest, items: [forgedItem] });

    const carts = await t.run(async (ctx) => ctx.db.query("abandonedCarts").collect());
    expect(carts).toHaveLength(1);
    expect(carts[0].items[0].name).toBe("Hospital Finance Kit");
    expect(carts[0].items[0].price).toBe(120);
    expect(carts[0].items[0].image).toBe("");
  });
});

describe("customCss sanitizer", () => {
  test("blocks nested </style> breakouts", () => {
    const out = sanitizeCss("a{}<</style/style><script>alert(1)</script>");
    expect(out).not.toContain("<");
    expect(out.toLowerCase()).not.toContain("</style");
  });

  test("removes nested javascript: payloads", () => {
    expect(sanitizeCss("javajavascript:script:alert(1)").toLowerCase()).not.toContain("javascript:");
  });
});
