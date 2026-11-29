"use node";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { internal } from "./_generated/api";
import type { ActionCtx } from "./_generated/server";
import {
  isValidEmail,
  normalizeEmail,
  randomToken,
  toBase64Url,
  base64UrlToBytes,
  sha256Hex,
  parseUserAgent,
  checkPasswordStrength,
  anonymizeIp,
  isSuperAdminEmail,
  initialRoleForEmail,
  SESSION_COOKIE,
  LEGACY_SESSION_COOKIE,
  MFA_COOKIE,
  sessionCookie,
  clearSessionCookie,
  legacySessionCookie,
  clearLegacySessionCookie,
  mfaCookie,
  clearMfaCookie,
} from "./lib/tokens";
import {
  SESSION_ABSOLUTE_MS,
  SESSION_ABSOLUTE_REMEMBER_MS,
} from "./lib/sessions";
import {
  generateBase32Secret,
  generateRecoveryCodes,
  hashRecoveryCode,
  verifyTOTP,
} from "./lib/mfa";
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";
// NOTE: this module is imported by http.ts and therefore bundled for Convex's
// default (V8) runtime — use Web Crypto here, never `node:crypto` or `Buffer`.

type Ctx = ActionCtx;

/** MFA "remember this device" window: 30 days. */
const MFA_REMEMBER_MS = 30 * 24 * 60 * 60 * 1000;
/** WebAuthn challenge lifetime. */
const WEBAUTHN_CHALLENGE_MS = 5 * 60 * 1000;
/** Pending-MFA window after the first factor succeeds. */
const MFA_PENDING_MS = 5 * 60 * 1000;
/** Guesses allowed against one pending-MFA session before it is burned. */
const MFA_ATTEMPTS_PER_SESSION = 5;
/** Guesses allowed per account across all pending-MFA sessions. */
const MFA_ATTEMPTS_PER_USER = 10;
const MFA_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
/** Password re-verification attempts (change password, MFA changes). */
const REAUTH_ATTEMPTS = 5;
const REAUTH_WINDOW_MS = 15 * 60 * 1000;
/** A session must be this fresh to register a new passkey ("sudo mode"). */
const PASSKEY_REGISTRATION_MAX_SESSION_AGE_MS = 15 * 60 * 1000;
/** Google OAuth state + PKCE cookie lifetime. */
const OAUTH_STATE_MAX_AGE_SEC = 10 * 60;

/** Short-lived cookie carrying a pending-MFA token after Google sign-in. */
const MFA_PENDING_COOKIE = "__Host-tw_mfa_pending";
/** Binds a Google OAuth flow to the browser that started it (state + PKCE). */
const OAUTH_STATE_COOKIE = "__Host-tw_oauth";

/**
 * Pre-computed scrypt hash of a random throwaway password. Verifying against
 * it when an account does not exist keeps the response time of a failed login
 * the same whether or not the email is registered.
 */
const DUMMY_PASSWORD_HASH =
  "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$" + "A".repeat(86) + "==";

/** Constant-time string comparison (no early exit on the first mismatch). */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Uniform CSPRNG 6-digit code (rejection sampling avoids modulo bias). */
function randomSixDigitCode(): string {
  const range = 900_000;
  const limit = Math.floor(0x1_0000_0000 / range) * range;
  const buf = new Uint32Array(1);
  do {
    crypto.getRandomValues(buf);
  } while (buf[0] >= limit);
  return String(100_000 + (buf[0] % range));
}

/** PKCE S256 code challenge: base64url(SHA-256(verifier)). */
async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return toBase64Url(new Uint8Array(digest));
}

function mfaPendingCookie(value: string, maxAgeSec: number): string {
  return `${MFA_PENDING_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAgeSec}`;
}

function oauthStateCookie(value: string, maxAgeSec: number): string {
  // SameSite=Lax (not Strict): the Google callback is a cross-site top-level
  // navigation, and Strict cookies would not be sent with it.
  return `${OAUTH_STATE_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSec}`;
}

/** Count one guess against a rate-limit key; true when still allowed. */
async function consumeAttempt(ctx: Ctx, key: string, windowMs: number, maxAttempts: number): Promise<boolean> {
  const rl = await ctx.runMutation(internal.iamDb.checkRateLimit, { key, windowMs, maxAttempts });
  return rl.allowed;
}

/** True when the request carries a valid "remember this device" MFA cookie. */
async function isMfaRemembered(ctx: Ctx, rememberToken: string | undefined, normalizedEmail: string): Promise<boolean> {
  if (!rememberToken) return false;
  const tokenHash = await sha256Hex(rememberToken);
  const all = await ctx.runQuery(internal.iamDb.findVerificationTokensByHash, { tokenHash });
  return all.some(
    (t: any) =>
      t.type === "mfa_remember" &&
      !t.usedAt &&
      t.expiresAt > Date.now() &&
      normalizeEmail(t.email) === normalizedEmail
  );
}

const CLEAR_COOKIES = [clearSessionCookie(), clearLegacySessionCookie()];

/** Response that clears both session cookie names. */
function clearSessionResponse(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const cookie of CLEAR_COOKIES) headers.append("Set-Cookie", cookie);
  return new Response(response.body, { status: response.status, headers });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function badRequest(message: string) {
  return json({ error: message }, 400);
}
function unauthorized(message = "Unauthorized") {
  return json({ error: message }, 401);
}
function forbidden(message = "Forbidden") {
  return json({ error: message }, 403);
}
function serverError(message = "Internal server error") {
  return json({ error: message }, 500);
}

function parseJsonBody(request: Request): Promise<any> {
  return request.json().catch(() => null);
}

/**
 * Resolve the end user's IP for rate limiting and security logs.
 *
 * Browsers reach these endpoints through the Next.js `/api/auth` proxy, so the
 * TCP peer Convex sees is the proxy, not the user. The proxy forwards the real
 * client IP in `x-tw-client-ip`. When `IAM_PROXY_SECRET` is configured (on both
 * Convex and the Next.js server) that header is only trusted when it arrives
 * with the matching `x-tw-proxy-secret`, so direct callers cannot spoof it.
 */
function getClientIp(request: Request): string | undefined {
  const forwardedClientIp = request.headers.get("x-tw-client-ip")?.trim().slice(0, 64);
  const proxySecret = process.env.IAM_PROXY_SECRET ?? "";
  if (forwardedClientIp) {
    if (!proxySecret) return forwardedClientIp;
    const provided = request.headers.get("x-tw-proxy-secret") ?? "";
    if (safeEqual(provided, proxySecret)) return forwardedClientIp;
  }
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim().slice(0, 64);
  return request.headers.get("x-real-ip")?.trim().slice(0, 64) ?? undefined;
}

function getCookie(request: Request, name: string): string | undefined {
  const cookie = request.headers.get("cookie");
  if (!cookie) return undefined;
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : undefined;
}

/**
 * Read the session token from either cookie name. Both are written during
 * the `__Host-` transition, so either may arrive depending on which frontend
 * deployment set it.
 */
function getSessionCookie(request: Request): string | undefined {
  return getCookie(request, SESSION_COOKIE) ?? getCookie(request, LEGACY_SESSION_COOKIE);
}

function setCookieHeader(response: Response, value: string, maxAgeSec: number): Response {
  const headers = new Headers(response.headers);
  headers.append("Set-Cookie", sessionCookie(value, maxAgeSec));
  // Keep the legacy cookie in sync during the __Host- transition so frontend
  // deployments that still read the old name recognize the session too.
  headers.append("Set-Cookie", legacySessionCookie(value, maxAgeSec));
  return new Response(response.body, {
    status: response.status,
    headers,
  });
}

/** Append an extra cookie (e.g. the MFA remember-device cookie) to a response. */
function withExtraCookie(response: Response, cookie: string): Response {
  const headers = new Headers(response.headers);
  headers.append("Set-Cookie", cookie);
  return new Response(response.body, { status: response.status, headers });
}

// ======================== REGISTER ========================

export async function registerHandler(ctx: Ctx, request: Request): Promise<Response> {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const ip = getClientIp(request);
  const ua = request.headers.get("user-agent") ?? "";

  const body = await parseJsonBody(request);
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const name = typeof body?.name === "string" ? body.name.trim() : "";

  if (!isValidEmail(email)) return badRequest("Invalid email address.");
  if (!name) return badRequest("Name is required.");

  const pwCheck = checkPasswordStrength(password, email);
  if (!pwCheck.ok) return badRequest(pwCheck.reason ?? "Weak password.");

  // Breached-password screening (HIBP, k-anonymity, fails open on outage).
  const breachCount = await ctx.runAction(internal.lib.password.checkPasswordBreached, { plain: password });
  if (breachCount > 0) {
    return badRequest("This password has appeared in a known data breach. Please choose a different one.");
  }

  const normalized = normalizeEmail(email);

  const { allowed, existing } = await ctx.runMutation(internal.iamDb.beginRegister, {
    email: normalized,
    ipAddress: ip,
  });
  if (!allowed) return forbidden("Too many registration attempts. Please try again later.");

  if (existing) {
    await ctx.runMutation(internal.iamDb.recordSecurityEvent, {
      userId: existing._id,
      action: "registration_attempt",
      result: "email_exists",
      ipAddress: anonymizeIp(ip),
      userAgent: ua,
    });
    return badRequest("Invalid email address."); // enumeration prevention
  }

  const passwordHash = await ctx.runAction(internal.lib.password.hashPassword, { plain: password });

  const { verifyToken } = await ctx.runMutation(internal.iamDb.registerUser, {
    email,
    normalizedEmail: normalized,
    passwordHash,
    name,
    role: initialRoleForEmail(normalized),
    ipAddress: anonymizeIp(ip),
    userAgent: ua,
  });

  await ctx.scheduler.runAfter(0, internal.email.sendVerificationEmail, {
    to: email,
    name,
    token: verifyToken,
  });

  return json({
    ok: true,
    requiresEmailVerification: true,
  });
}

// ======================== LOGIN ========================

export async function loginHandler(ctx: Ctx, request: Request): Promise<Response> {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const ip = getClientIp(request);
  const ua = request.headers.get("user-agent") ?? "";
  const parsed = parseUserAgent(ua);

  const body = await parseJsonBody(request);
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const rememberMe = !!body?.rememberMe;

  const normalized = normalizeEmail(email);

  const { allowed, lockedMinutes, user } = await ctx.runMutation(internal.iamDb.beginLogin, {
    email: normalized,
    ipAddress: ip,
  });
  if (!allowed) {
    if (lockedMinutes > 0) {
      return json(
        { error: `Account temporarily locked after too many failed sign-in attempts. Try again in about ${lockedMinutes} minute${lockedMinutes === 1 ? "" : "s"}.` },
        423
      );
    }
    return forbidden("Too many login attempts. Please try again later.");
  }

  const ipAnon = anonymizeIp(ip);

  if (!user || !user.passwordHash) {
    // Spend the same scrypt work as a real check so response timing does not
    // reveal whether the email is registered.
    await ctx.runAction(internal.lib.password.verifyPassword, {
      hash: DUMMY_PASSWORD_HASH,
      plain: password,
    });
    await ctx.runMutation(internal.iamDb.completeLogin, {
      email: normalized,
      userId: user?._id,
      rememberMe,
      ipAddress: ipAnon,
      userAgent: ua,
      outcome: "invalid_credentials",
      metadata: { email: normalized },
    });
    return json({ error: "Invalid credentials." }, 401);
  }

  const passwordOk = await ctx.runAction(internal.lib.password.verifyPassword, {
    hash: user.passwordHash,
    plain: password,
  });
  if (!passwordOk) {
    await ctx.runMutation(internal.iamDb.completeLogin, {
      email: normalized,
      userId: user._id,
      rememberMe,
      ipAddress: ipAnon,
      userAgent: ua,
      outcome: "invalid_credentials",
    });
    return json({ error: "Invalid credentials." }, 401);
  }

  if (isSuperAdminEmail(normalized) && user.role !== "superadmin") {
    await ctx.runMutation(internal.iamDb.patchDoc, {
      id: user._id,
      fields: { role: "superadmin", updatedAt: Date.now() },
    });
    user.role = "superadmin";
  }

  if (user.status === "suspended") {
    await ctx.runMutation(internal.iamDb.completeLogin, {
      email: normalized,
      userId: user._id,
      rememberMe,
      ipAddress: ipAnon,
      userAgent: ua,
      outcome: "suspended",
    });
    return json({ error: "This account has been suspended." }, 403);
  }

  if (!user.emailVerified) {
    await ctx.runMutation(internal.iamDb.completeLogin, {
      email: normalized,
      userId: user._id,
      rememberMe,
      ipAddress: ipAnon,
      userAgent: ua,
      outcome: "email_not_verified",
    });
    return json({ error: "Email not verified.", requiresVerification: true }, 403);
  }

  if (user.mfaEnabled) {
    // "Remember this device": a valid MFA cookie skips the TOTP challenge.
    const remembered = await isMfaRemembered(ctx, getCookie(request, MFA_COOKIE), normalized);
    if (!remembered) {
      const { mfaSessionToken } = await ctx.runMutation(internal.iamDb.beginMfa, {
        email: normalized,
        userId: user._id,
        ipAddress: ipAnon,
        userAgent: ua,
      });
      return json({ mfaRequired: true, mfaSessionToken });
    }
  }

  // Verification code step: if enabled in settings, require a code sent to
  // the user's email before completing sign-in.
  const requireVerification = await ctx.runQuery(internal.settings.getInternal, { key: "requireVerificationCode" });
  if (requireVerification === true) {
    // CSPRNG-generated 6-digit code (Math.random is not cryptographically secure).
    const code = randomSixDigitCode();
    await ctx.runMutation(internal.iamDb.createLoginVerification, {
      email: normalized,
      userId: user._id,
      code,
      ipAddress: ipAnon,
      userAgent: ua,
    });
    await ctx.scheduler.runAfter(0, internal.email.sendLoginCodeEmail, {
      to: user.email,
      name: user.name ?? "User",
      code,
    });
    return json({ verificationRequired: true, email: user.email });
  }

  // complete login
  const rawToken = randomToken(32);
  await ctx.runMutation(internal.iamDb.completeLogin, {
    email: normalized,
    userId: user._id,
    rawToken,
    rememberMe,
    ipAddress: ipAnon,
    userAgent: ua,
    outcome: "success",
    metadata: { device: parsed.device, browser: parsed.browser, os: parsed.os },
  });

  await ctx.scheduler.runAfter(0, internal.email.sendSecurityNotification, {
    to: user.email,
    name: user.name ?? "User",
    event: "New login",
    detail: `${parsed.device} · ${parsed.browser} · ${parsed.os}`,
  });

  // The session token travels only in the HttpOnly cookie — never in the JSON
  // body, where page script could read it.
  return setCookieHeader(
    json({
      ok: true,
      userId: user._id,
      role: user.role,
      email: user.email,
      name: user.name,
    }),
    rawToken,
    rememberMe ? SESSION_ABSOLUTE_REMEMBER_MS / 1000 : SESSION_ABSOLUTE_MS / 1000
  );
}

// ======================== MFA CHALLENGE ========================

export async function mfaChallengeHandler(ctx: Ctx, request: Request): Promise<Response> {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const body = await parseJsonBody(request);
  // The pending token comes from the password-login response body, or — for
  // Google sign-in — from a short-lived HttpOnly cookie set by the callback.
  const bodyToken = typeof body?.mfaSessionToken === "string" ? body.mfaSessionToken : "";
  const mfaSessionToken = bodyToken || getCookie(request, MFA_PENDING_COOKIE) || "";
  const code = typeof body?.code === "string" ? body.code.trim().slice(0, 32) : "";

  if (!mfaSessionToken || !code) return badRequest("Missing fields.");

  const ip = getClientIp(request);
  const ua = request.headers.get("user-agent") ?? "";

  const mfaHash = await sha256Hex(mfaSessionToken);
  const all = await ctx.runQuery(internal.iamDb.findVerificationTokensByHash, { tokenHash: mfaHash });

  const pending = all.find((t: any) => t.type === "mfa_pending" && !t.usedAt && t.expiresAt > Date.now());
  if (!pending) return unauthorized("Invalid or expired MFA session.");

  const normalized = normalizeEmail(pending.email);
  const userRow = await ctx.runQuery(internal.iamDb.findUserByEmail, { email: normalized });

  if (!userRow) return unauthorized("Invalid MFA session.");
  if (userRow.status === "suspended") return forbidden("This account has been suspended.");

  // SECURITY: bound guessing. Each pending session allows a handful of tries
  // (then it is burned and the user must sign in again), and the account as a
  // whole has its own budget so restarting the login cannot reset it.
  const sessionOk = await consumeAttempt(ctx, `mfa:session:${pending._id}`, MFA_PENDING_MS, MFA_ATTEMPTS_PER_SESSION);
  const userOk = await consumeAttempt(ctx, `mfa:user:${userRow._id}`, MFA_ATTEMPT_WINDOW_MS, MFA_ATTEMPTS_PER_USER);
  if (!sessionOk || !userOk) {
    await ctx.runMutation(internal.iamDb.patchDoc, { id: pending._id, fields: { usedAt: Date.now() } });
    await ctx.runMutation(internal.iamDb.recordSecurityEvent, {
      userId: userRow._id,
      action: "mfa_challenge",
      result: "rate_limited",
      ipAddress: anonymizeIp(ip),
      userAgent: ua,
    });
    return json({ error: "Too many verification attempts. Please sign in again later." }, 429);
  }

  const factor = await ctx.runQuery(internal.iamDb.findMfaFactorByUser, { userId: userRow._id });

  if (!factor?.verified) return unauthorized("MFA not set up.");

  // Try TOTP first
  let ok = await verifyTOTP(factor.secret, code);

  // Then recovery codes
  let usedRecovery = false;
  if (!ok) {
    const codeHash = await sha256Hex(code.toUpperCase());
    const rc = await ctx.runQuery(internal.iamDb.findRecoveryCodeByHash, { codeHash });
    if (rc && rc.userId === userRow._id && !rc.used) {
      ok = true;
      usedRecovery = true;
      await ctx.runMutation(internal.iamDb.patchDoc, { id: rc._id, fields: { used: true, usedAt: Date.now() } });
    }
  }

  if (!ok) {
    await ctx.runMutation(internal.iamDb.recordSecurityEvent, {
      userId: userRow._id,
      action: "mfa_challenge",
      result: "failed",
      ipAddress: anonymizeIp(ip),
      userAgent: ua,
    });
    return json({ error: "Invalid MFA code." }, 401);
  }

  await ctx.runMutation(internal.iamDb.patchDoc, { id: pending._id, fields: { usedAt: Date.now() } });

  const rawToken = randomToken(32);
  await ctx.runMutation(internal.iamDb.createSession, {
    userId: userRow._id,
    rawToken,
    rememberMe: false,
    ipAddress: anonymizeIp(ip),
    userAgent: ua,
  });

  await ctx.runMutation(internal.iamDb.patchDoc, {
    id: userRow._id,
    fields: {
      lastLoginAt: Date.now(),
      loginCount: (userRow.loginCount ?? 0) + 1,
      updatedAt: Date.now(),
    },
  });

  await ctx.runMutation(internal.iamDb.recordSecurityEvent, {
    userId: userRow._id,
    action: "mfa_challenge",
    result: usedRecovery ? "recovery_code_used" : "success",
    ipAddress: anonymizeIp(ip),
    userAgent: ua,
  });

  if (usedRecovery) {
    await ctx.scheduler.runAfter(0, internal.email.sendSecurityNotification, {
      to: userRow.email,
      name: userRow.name ?? "User",
      event: "Recovery code used",
      detail: "Consider regenerating your recovery codes.",
    });
  }

  const rememberDevice = !!body?.rememberDevice;
  let response = setCookieHeader(
    json({
      ok: true,
      userId: userRow._id,
      role: userRow.role,
      email: userRow.email,
      name: userRow.name,
    }),
    rawToken,
    SESSION_ABSOLUTE_MS / 1000
  );
  // The pending-MFA cookie (Google flow) is single-use.
  response = withExtraCookie(response, mfaPendingCookie("", 0));

  if (rememberDevice) {
    // Issue a "remember this device" token: future logins skip the TOTP
    // prompt for 30 days on this browser. The cookie is random; only its
    // hash is stored, and disabling MFA revokes every remember token.
    const rememberToken = randomToken(32);
    await ctx.runMutation(internal.iamDb.createMfaRememberToken, {
      email: normalized,
      rawToken: rememberToken,
      expiresInMs: MFA_REMEMBER_MS,
    });
    response = withExtraCookie(response, mfaCookie(rememberToken, MFA_REMEMBER_MS / 1000));
  }

  return response;
}

// ======================== LOGOUT ========================

export async function logoutHandler(ctx: Ctx, request: Request): Promise<Response> {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const rawToken = getSessionCookie(request);
  if (rawToken) {
    const tokenHash = await sha256Hex(rawToken);
    const session = await ctx.runQuery(internal.iamDb.findSessionByTokenHash, { tokenHash });
    if (session) {
      // SECURITY: signing out must always revoke the session. (A former
      // "verification code at sign-out" gate refused to revoke the session
      // while the client still showed the user as signed out, and no endpoint
      // ever issued the code — leaving sessions alive after "logout".)
      await ctx.runMutation(internal.iamDb.revokeSession, { id: session._id });
      await ctx.runMutation(internal.iamDb.recordSecurityEvent, {
        userId: session.userId,
        action: "logout",
        result: "success",
        ipAddress: anonymizeIp(getClientIp(request)),
        userAgent: request.headers.get("user-agent") ?? undefined,
      });
    }
  }
  return clearSessionResponse(
    new Response(null, {
      status: 204,
    })
  );
}

export async function verifyLoginCodeHandler(ctx: Ctx, request: Request): Promise<Response> {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const body = await parseJsonBody(request);
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  const rememberMe = !!body?.rememberMe;
  if (!email || !code) return json({ error: "Email and code are required." }, 400);

  const ip = anonymizeIp(getClientIp(request));
  const ua = request.headers.get("user-agent") ?? "";

  const result = await ctx.runMutation(internal.iamDb.verifyLoginCode, {
    email,
    code,
    rememberMe,
    ipAddress: ip,
    userAgent: ua,
  });

  if (!result.ok) {
    return json({ error: result.error }, 401);
  }

  await ctx.scheduler.runAfter(0, internal.email.sendSecurityNotification, {
    to: result.email,
    name: result.name ?? "User",
    event: "New login",
    detail: "Completed with verification code",
  });

  return setCookieHeader(
    json({
      ok: true,
      userId: result.userId,
      role: result.role,
      email: result.email,
      name: result.name,
    }),
    result.sessionToken,
    rememberMe ? SESSION_ABSOLUTE_REMEMBER_MS / 1000 : SESSION_ABSOLUTE_MS / 1000
  );
}

// ======================== VERIFY EMAIL ========================

export async function verifyEmailHandler(ctx: Ctx, request: Request): Promise<Response> {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const body = await parseJsonBody(request);
  const token = typeof body?.token === "string" ? body.token.trim() : "";

  const consumed = await ctx.runMutation(internal.iamDb.consumeVerificationToken, { token, type: "email_verify" });
  if (!consumed) return badRequest("Invalid or expired verification token.");

  const user = await ctx.runQuery(internal.iamDb.findUserByEmail, { email: normalizeEmail(consumed.email) });

  if (!user) return badRequest("User not found.");
  if (user.emailVerified) return json({ ok: true, alreadyVerified: true });

  await ctx.runMutation(internal.iamDb.patchDoc, { id: user._id, fields: { emailVerified: true, updatedAt: Date.now() } });

  await ctx.runMutation(internal.iamDb.recordSecurityEvent, {
    userId: user._id,
    action: "email_verified",
    result: "success",
  });

  await ctx.scheduler.runAfter(0, internal.email.sendIamWelcomeEmail, {
    to: user.email,
    name: user.name ?? "User",
  });

  return json({ ok: true });
}

// ======================== RESEND VERIFICATION ========================

export async function resendVerificationHandler(ctx: Ctx, request: Request): Promise<Response> {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const ip = getClientIp(request);

  const rl = await ctx.runMutation(internal.iamDb.checkRateLimit, {
    key: `resend:${ip ?? "unknown"}`,
    windowMs: 60 * 60 * 1000,
    maxAttempts: 10,
  });
  if (!rl.allowed) return forbidden("Too many requests. Please try again later.");

  const body = await parseJsonBody(request);
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  if (!isValidEmail(email)) return badRequest("Invalid email.");

  const normalized = normalizeEmail(email);

  // Per-inbox cap so one address cannot be flooded from many IPs. The
  // response stays identical so it does not reveal whether the account exists.
  if (!(await consumeAttempt(ctx, `resend:email:${normalized}`, 60 * 60 * 1000, 3))) {
    return json({ ok: true });
  }

  const user = await ctx.runQuery(internal.iamDb.findUserByEmail, { email: normalized });

  if (!user || user.emailVerified) return json({ ok: true }); // don't reveal

  const { rawToken } = await ctx.runMutation(internal.iamDb.createVerificationToken, {
    email: normalized,
    type: "email_verify",
    expiresInMs: 24 * 60 * 60 * 1000,
  });
  await ctx.scheduler.runAfter(0, internal.email.sendVerificationEmail, {
    to: normalized,
    name: user.name ?? "User",
    token: rawToken,
  });

  return json({ ok: true });
}

// ======================== FORGOT PASSWORD ========================

export async function forgotPasswordHandler(ctx: Ctx, request: Request): Promise<Response> {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const ip = getClientIp(request);

  const rl = await ctx.runMutation(internal.iamDb.checkRateLimit, {
    key: `forgot:${ip ?? "unknown"}`,
    windowMs: 60 * 60 * 1000,
    maxAttempts: 10,
  });
  if (!rl.allowed) return forbidden("Too many requests.");

  const body = await parseJsonBody(request);
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  if (!isValidEmail(email)) return json({ ok: true });
  const normalized = normalizeEmail(email);

  // Per-inbox cap (silent, to avoid account enumeration).
  if (!(await consumeAttempt(ctx, `forgot:email:${normalized}`, 60 * 60 * 1000, 3))) {
    return json({ ok: true });
  }

  const user = await ctx.runQuery(internal.iamDb.findUserByEmail, { email: normalized });

  if (user && !user.emailVerified) {
    // don't send if unverified
    return json({ ok: true });
  }

  if (user) {
    const { rawToken } = await ctx.runMutation(internal.iamDb.createVerificationToken, {
      email: normalized,
      type: "password_reset",
      expiresInMs: 60 * 60 * 1000,
    });
    await ctx.scheduler.runAfter(0, internal.email.sendPasswordResetEmail, {
      to: normalized,
      name: user.name ?? "User",
      token: rawToken,
    });
  }

  // Always return 200 to prevent enumeration
  return json({ ok: true });
}

// ======================== RESET PASSWORD ========================

export async function resetPasswordHandler(ctx: Ctx, request: Request): Promise<Response> {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const body = await parseJsonBody(request);
  const token = typeof body?.token === "string" ? body.token.trim() : "";
  const newPassword = typeof body?.password === "string" ? body.password : "";

  if (!token || !newPassword) return badRequest("Missing fields.");

  const pwCheck = checkPasswordStrength(newPassword);
  if (!pwCheck.ok) return badRequest(pwCheck.reason ?? "Weak password.");

  const breachCount = await ctx.runAction(internal.lib.password.checkPasswordBreached, { plain: newPassword });
  if (breachCount > 0) {
    return badRequest("This password has appeared in a known data breach. Please choose a different one.");
  }

  const consumed = await ctx.runMutation(internal.iamDb.consumeVerificationToken, { token, type: "password_reset" });
  if (!consumed) return badRequest("Invalid or expired reset token.");

  const normalized = normalizeEmail(consumed.email);
  const user = await ctx.runQuery(internal.iamDb.findUserByEmail, { email: normalized });

  if (!user) return badRequest("User not found.");

  const passwordHash = await ctx.runAction(internal.lib.password.hashPassword, { plain: newPassword });
  const now = Date.now();
  const newSecurityVersion = (user.securityVersion ?? 0) + 1;

  await ctx.runMutation(internal.iamDb.patchDoc, {
    id: user._id,
    fields: {
      passwordHash,
      updatedAt: now,
      lastPasswordChangeAt: now,
      securityVersion: newSecurityVersion,
    },
  });

  await ctx.runMutation(internal.iamDb.revokeAllSessions, { userId: user._id });
  // A reset may follow a compromise: forget every "remember this device" MFA
  // grant so the next sign-in on any device asks for the second factor again.
  await ctx.runMutation(internal.iamDb.clearMfaRememberTokens, { email: user.email });

  await ctx.runMutation(internal.iamDb.recordSecurityEvent, {
    userId: user._id,
    action: "password_reset",
    result: "success",
    metadata: { newSecurityVersion },
  });

  await ctx.scheduler.runAfter(0, internal.email.sendSecurityNotification, {
    to: user.email,
    name: user.name ?? "User",
    event: "Password changed",
    detail: "Your password was reset. If you did not do this, please contact support.",
  });

  return json({ ok: true });
}

// ======================== CHANGE PASSWORD ========================

export async function changePasswordHandler(ctx: Ctx, request: Request): Promise<Response> {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const rawToken = getSessionCookie(request);
  if (!rawToken) return unauthorized();

  const body = await parseJsonBody(request);
  const currentPassword = typeof body?.currentPassword === "string" ? body.currentPassword : "";
  const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";

  if (!currentPassword || !newPassword) return badRequest("Missing fields.");

  const pwCheck = checkPasswordStrength(newPassword);
  if (!pwCheck.ok) return badRequest(pwCheck.reason ?? "Weak password.");

  const breachCount = await ctx.runAction(internal.lib.password.checkPasswordBreached, { plain: newPassword });
  if (breachCount > 0) {
    return badRequest("This password has appeared in a known data breach. Please choose a different one.");
  }

  const session = await ctx.runMutation(internal.iamDb.validateSession, { rawToken });
  if (!session.valid || !session.user) return unauthorized();

  // A stolen session must not be usable as a password-guessing oracle.
  if (!(await consumeAttempt(ctx, `reauth:${session.user._id}`, REAUTH_WINDOW_MS, REAUTH_ATTEMPTS))) {
    return json({ error: "Too many attempts. Please try again later." }, 429);
  }

  const ok = await ctx.runAction(internal.lib.password.verifyPassword, {
    hash: session.user.passwordHash ?? "",
    plain: currentPassword,
  });
  if (!ok) return badRequest("Current password is incorrect.");

  const passwordHash = await ctx.runAction(internal.lib.password.hashPassword, { plain: newPassword });
  const now = Date.now();
  const newSecurityVersion = (session.user.securityVersion ?? 0) + 1;

  await ctx.runMutation(internal.iamDb.patchDoc, {
    id: session.user._id,
    fields: {
      passwordHash,
      updatedAt: now,
      lastPasswordChangeAt: now,
      securityVersion: newSecurityVersion,
    },
  });

  await ctx.runMutation(internal.iamDb.revokeAllSessions, {
    userId: session.user._id,
    exceptSessionId: session.session._id,
  });

  await ctx.runMutation(internal.iamDb.recordSecurityEvent, {
    userId: session.user._id,
    action: "password_changed",
    result: "success",
    ipAddress: anonymizeIp(getClientIp(request)),
    userAgent: request.headers.get("user-agent") ?? undefined,
  });

  await ctx.scheduler.runAfter(0, internal.email.sendSecurityNotification, {
    to: session.user.email,
    name: session.user.name ?? "User",
    event: "Password changed",
    detail: "Your password was updated.",
  });

  return json({ ok: true });
}

// ======================== SESSIONS ========================

export async function sessionsHandler(ctx: Ctx, request: Request): Promise<Response> {
  const rawToken = getSessionCookie(request);
  if (!rawToken) return unauthorized();

  const session = await ctx.runMutation(internal.iamDb.validateSession, { rawToken });
  if (!session.valid || !session.user) return unauthorized();

  const url = new URL(request.url);
  const action = url.searchParams.get("action");

  // SECURITY: state-changing actions are POST-only (and go through the origin
  // check in http.ts). GET only ever lists sessions.
  if (action && request.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  if (action === "revoke") {
    const id = url.searchParams.get("id");
    if (!id) return badRequest("Missing id.");
    const target = (await ctx.runQuery(internal.iamDb.getDoc, { id })) as any;
    if (!target || target.userId !== session.user._id) return json({ error: "Not found" }, 404);
    await ctx.runMutation(internal.iamDb.revokeSession, { id });
    await ctx.runMutation(internal.iamDb.recordSecurityEvent, {
      userId: session.user._id,
      action: "session_revoked",
      result: "success",
      ipAddress: anonymizeIp(getClientIp(request)),
    });
    return json({ ok: true });
  }

  if (action === "revoke-others") {
    const count = await ctx.runMutation(internal.iamDb.revokeAllSessions, {
      userId: session.user._id,
      exceptSessionId: session.session._id,
    });
    await ctx.runMutation(internal.iamDb.recordSecurityEvent, {
      userId: session.user._id,
      action: "all_sessions_revoked",
      result: "success",
      ipAddress: anonymizeIp(getClientIp(request)),
      metadata: { count },
    });
    return json({ ok: true, count });
  }

  if (action === "revoke-all") {
    const count = await ctx.runMutation(internal.iamDb.revokeAllSessions, { userId: session.user._id });
    await ctx.runMutation(internal.iamDb.recordSecurityEvent, {
      userId: session.user._id,
      action: "all_sessions_revoked",
      result: "success",
      ipAddress: anonymizeIp(getClientIp(request)),
      metadata: { count },
    });
    return json({ ok: true, count });
  }

  if (action) return badRequest("Unknown action.");

  const all = await ctx.runQuery(internal.iamDb.listSessionsForUser, { userId: session.user._id });
  return json({ sessions: all.map((s: any) => ({ ...s, _id: s._id })) });
}

// ======================== MFA SETUP ========================

export async function mfaSetupHandler(ctx: Ctx, request: Request): Promise<Response> {
  const rawToken = getSessionCookie(request);
  if (!rawToken) return unauthorized();

  const session = await ctx.runMutation(internal.iamDb.validateSession, { rawToken });
  if (!session.valid || !session.user) return unauthorized();
  if (session.user.mfaEnabled) return badRequest("MFA is already enabled.");

  const secret = generateBase32Secret();
  await ctx.runMutation(internal.iamDb.insertMfaFactor, { userId: session.user._id, secret });

  const otpauth = `otpauth://totp/TrueWorks:${session.user.email}?secret=${secret}&issuer=TrueWorks&period=30&digits=6`;
  return json({ secret, otpauth });
}

export async function mfaEnableHandler(ctx: Ctx, request: Request): Promise<Response> {
  const rawToken = getSessionCookie(request);
  if (!rawToken) return unauthorized();

  const body = await parseJsonBody(request);
  const code = typeof body?.code === "string" ? body.code.trim() : "";

  const session = await ctx.runMutation(internal.iamDb.validateSession, { rawToken });
  if (!session.valid || !session.user) return unauthorized();

  const factor = await ctx.runQuery(internal.iamDb.findMfaFactorByUser, { userId: session.user._id });

  if (!factor || factor.verified) return badRequest("MFA already enabled or not started.");

  const ok = await verifyTOTP(factor.secret, code);
  if (!ok) {
    await ctx.runMutation(internal.iamDb.recordSecurityEvent, {
      userId: session.user._id,
      action: "mfa_enable",
      result: "failed",
    });
    return json({ error: "Invalid code." }, 401);
  }

  const codes = generateRecoveryCodes(10);
  const codeHashes: string[] = [];
  for (const c of codes) codeHashes.push(await hashRecoveryCode(c));

  await ctx.runMutation(internal.iamDb.insertRecoveryCodes, { userId: session.user._id, codeHashes });
  await ctx.runMutation(internal.iamDb.patchDoc, { id: factor._id, fields: { verified: true, updatedAt: Date.now() } });
  await ctx.runMutation(internal.iamDb.patchDoc, { id: session.user._id, fields: { mfaEnabled: true, updatedAt: Date.now() } });

  await ctx.runMutation(internal.iamDb.recordSecurityEvent, {
    userId: session.user._id,
    action: "mfa_enabled",
    result: "success",
  });

  await ctx.scheduler.runAfter(0, internal.email.sendSecurityNotification, {
    to: session.user.email,
    name: session.user.name ?? "User",
    event: "MFA enabled",
    detail: "Multi-factor authentication is now active on your account.",
  });

  return json({ ok: true, recoveryCodes: codes });
}

export async function mfaDisableHandler(ctx: Ctx, request: Request): Promise<Response> {
  const rawToken = getSessionCookie(request);
  if (!rawToken) return unauthorized();

  const body = await parseJsonBody(request);
  const password = typeof body?.password === "string" ? body.password : "";
  const code = typeof body?.code === "string" ? body.code.trim() : "";

  const session = await ctx.runMutation(internal.iamDb.validateSession, { rawToken });
  if (!session.valid || !session.user) return unauthorized();

  if (!(await consumeAttempt(ctx, `reauth:${session.user._id}`, REAUTH_WINDOW_MS, REAUTH_ATTEMPTS))) {
    return json({ error: "Too many attempts. Please try again later." }, 429);
  }

  const ok = await ctx.runAction(internal.lib.password.verifyPassword, {
    hash: session.user.passwordHash ?? "",
    plain: password,
  });
  if (!ok) return badRequest("Password is incorrect.");

  const factor = await ctx.runQuery(internal.iamDb.findMfaFactorByUser, { userId: session.user._id });

  if (!factor?.verified) return badRequest("MFA is not enabled.");

  const codeOk = await verifyTOTP(factor.secret, code);
  if (!codeOk) return json({ error: "Invalid MFA code." }, 401);

  await ctx.runMutation(internal.iamDb.deleteMfaFactorsForUser, { userId: session.user._id });
  await ctx.runMutation(internal.iamDb.deleteRecoveryCodesForUser, { userId: session.user._id });
  // Revoke every "remember this device" token and its cookie.
  await ctx.runMutation(internal.iamDb.clearMfaRememberTokens, { email: session.user.email });

  await ctx.runMutation(internal.iamDb.patchDoc, { id: session.user._id, fields: { mfaEnabled: false, updatedAt: Date.now() } });

  await ctx.runMutation(internal.iamDb.recordSecurityEvent, {
    userId: session.user._id,
    action: "mfa_disabled",
    result: "success",
  });

  await ctx.scheduler.runAfter(0, internal.email.sendSecurityNotification, {
    to: session.user.email,
    name: session.user.name ?? "User",
    event: "MFA disabled",
    detail: "Multi-factor authentication was removed from your account.",
  });

  return withExtraCookie(json({ ok: true }), clearMfaCookie());
}

export async function mfaRegenerateRecoveryHandler(ctx: Ctx, request: Request): Promise<Response> {
  const rawToken = getSessionCookie(request);
  if (!rawToken) return unauthorized();

  const body = await parseJsonBody(request);
  const password = typeof body?.password === "string" ? body.password : "";
  const code = typeof body?.code === "string" ? body.code.trim() : "";

  const session = await ctx.runMutation(internal.iamDb.validateSession, { rawToken });
  if (!session.valid || !session.user) return unauthorized();

  if (!(await consumeAttempt(ctx, `reauth:${session.user._id}`, REAUTH_WINDOW_MS, REAUTH_ATTEMPTS))) {
    return json({ error: "Too many attempts. Please try again later." }, 429);
  }

  const ok = await ctx.runAction(internal.lib.password.verifyPassword, {
    hash: session.user.passwordHash ?? "",
    plain: password,
  });
  if (!ok) return badRequest("Password is incorrect.");

  const factor = await ctx.runQuery(internal.iamDb.findMfaFactorByUser, { userId: session.user._id });

  if (!factor?.verified) return badRequest("MFA is not enabled.");

  const codeOk = await verifyTOTP(factor.secret, code);
  if (!codeOk) return json({ error: "Invalid MFA code." }, 401);

  const codes = generateRecoveryCodes(10);
  const codeHashes: string[] = [];
  for (const c of codes) codeHashes.push(await hashRecoveryCode(c));

  await ctx.runMutation(internal.iamDb.deleteRecoveryCodesForUser, { userId: session.user._id });
  await ctx.runMutation(internal.iamDb.insertRecoveryCodes, { userId: session.user._id, codeHashes });

  await ctx.runMutation(internal.iamDb.recordSecurityEvent, {
    userId: session.user._id,
    action: "recovery_codes_regenerated",
    result: "success",
  });

  return json({ ok: true, recoveryCodes: codes });
}

// ======================== GOOGLE OAUTH ========================
// "Continue with Google" for sign-up/sign-in. Flow:
//   GET  /iam/oauth/google          → 302 to Google authorize URL
//   GET  /iam/oauth/google/callback →  exchange code, find/create user,
//                                     create a session, set tw_session cookie,
//                                     redirect to /account or ?redirect=

const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_ENDPOINT = "https://www.googleapis.com/oauth2/v2/userinfo";

function getGoogleClient(): { id: string; secret: string } | null {
  const id = process.env.GOOGLE_CLIENT_ID ?? "";
  const secret = process.env.GOOGLE_CLIENT_SECRET ?? "";
  if (!id || !secret) return null;
  return { id, secret };
}

function getSiteOrigin(): string {
  // Trust the forwarded origin for proxied deployments; fall back to a
  // configured site URL. Never build redirect URLs from open-ended input.
  return process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ?? "https://trueworksgroup.com";
}

function encodeOauthState(value: string): string {
  return toBase64Url(new TextEncoder().encode(value));
}

function decodeOauthState(value: string): string {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  return new TextDecoder().decode(Uint8Array.from(atob(padded), (character) => character.charCodeAt(0)));
}

function invalidOauthResponse(message: string, status: 400 | 401 | 500): Response {
  return json({ error: message }, status);
}

export async function googleOauthStartHandler(ctx: Ctx, request: Request): Promise<Response> {
  const client = getGoogleClient();
  if (!client) return serverError("Google OAuth is not configured");

  const url = new URL(request.url);
  const redirectParam = url.searchParams.get("redirect") ?? "/account";
  // Only allow internal redirect targets to avoid open redirects.
  const safeRedirect = redirectParam.startsWith("/") && !redirectParam.startsWith("//") ? redirectParam : "/account";

  const callbackUrl = `${getSiteOrigin()}/api/auth/google/callback`;

  // SECURITY (login CSRF + code interception): a random nonce travels in the
  // OAuth `state` AND in an HttpOnly cookie bound to this browser, and a PKCE
  // verifier stays server-side in that cookie. The callback only completes
  // when the returned state matches the cookie, so an attacker cannot log a
  // victim into the attacker's account with a pre-obtained authorization code.
  const nonce = randomToken(32);
  const codeVerifier = randomToken(48);
  const codeChallenge = await pkceChallenge(codeVerifier);
  const state = encodeOauthState(JSON.stringify({ n: nonce, redirect: safeRedirect }));

  const authUrl = new URL(GOOGLE_AUTH_ENDPOINT);
  authUrl.searchParams.set("client_id", client.id);
  authUrl.searchParams.set("redirect_uri", callbackUrl);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("access_type", "online");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("code_challenge", codeChallenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("prompt", "select_account");

  return new Response(null, {
    status: 302,
    headers: {
      Location: authUrl.toString(),
      "Set-Cookie": oauthStateCookie(`${nonce}.${codeVerifier}`, OAUTH_STATE_MAX_AGE_SEC),
    },
  });
}

export async function googleOauthCallbackHandler(ctx: Ctx, request: Request): Promise<Response> {
  const client = getGoogleClient();
  if (!client) return invalidOauthResponse("Google OAuth is not configured", 500);

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  // The state cookie is single-use: clear it on every outcome.
  const clearState = (response: Response) => withExtraCookie(response, oauthStateCookie("", 0));

  if (error) {
    return clearState(invalidOauthResponse("Google sign-in was cancelled or denied.", 400));
  }
  if (!code || !state) {
    return clearState(invalidOauthResponse("Google sign-in response was incomplete.", 400));
  }

  // Bind the callback to the browser that started the flow.
  const stateCookie = getCookie(request, OAUTH_STATE_COOKIE) ?? "";
  const [cookieNonce = "", codeVerifier = ""] = stateCookie.split(".");

  let safeRedirect: string;
  try {
    const decoded = JSON.parse(decodeOauthState(state));
    if (!decoded?.redirect || typeof decoded.redirect !== "string" || !decoded.redirect.startsWith("/") || decoded.redirect.startsWith("//")) {
      throw new Error("invalid redirect state");
    }
    if (typeof decoded.n !== "string" || !cookieNonce || !codeVerifier || !safeEqual(decoded.n, cookieNonce)) {
      throw new Error("state mismatch");
    }
    safeRedirect = decoded.redirect;
  } catch {
    return clearState(invalidOauthResponse("Google sign-in session expired. Please try again.", 400));
  }

  const ip = getClientIp(request);
  const ua = request.headers.get("user-agent") ?? "";
  let phase = "token_exchange";

  try {
    // Exchange authorization code for tokens.
    const tokenRes = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: client.id,
        client_secret: client.secret,
        redirect_uri: `${getSiteOrigin()}/api/auth/google/callback`,
        grant_type: "authorization_code",
        code_verifier: codeVerifier,
      }).toString(),
    });
    if (!tokenRes.ok) {
      await ctx.runMutation(internal.iamDb.recordFailedLoginAttempt, { ipAddress: anonymizeIp(ip), userAgent: ua });
      console.error(`Google OAuth ${phase} failed with status ${tokenRes.status}`);
      return clearState(invalidOauthResponse("Google sign-in could not be completed. Please try again.", 401));
    }
    const token = await tokenRes.json();
    if (typeof token.access_token !== "string") {
      console.error("Google OAuth token response did not contain an access token");
      return clearState(invalidOauthResponse("Google sign-in could not be completed. Please try again.", 401));
    }

    // Fetch the user's Google profile with the access token.
    phase = "profile_fetch";
    const userRes = await fetch(GOOGLE_USERINFO_ENDPOINT, {
      headers: { Authorization: `Bearer ${token.access_token}` },
    });
    if (!userRes.ok) {
      console.error(`Google OAuth ${phase} failed with status ${userRes.status}`);
      return clearState(invalidOauthResponse("Google profile could not be loaded. Please try again.", 401));
    }
    const profile = await userRes.json();

    const email = normalizeEmail(typeof profile.email === "string" ? profile.email : "");
    // SECURITY: the v2 userinfo endpoint reports `verified_email` (OIDC uses
    // `email_verified`). Require an explicit `true` — an absent flag must not
    // be treated as verified, because the email links to existing accounts.
    const emailVerified = profile.verified_email === true || profile.email_verified === true;
    if (!isValidEmail(email) || !emailVerified) {
      return clearState(invalidOauthResponse("This Google account does not have a verified email address.", 400));
    }
    const name =
      [profile.given_name, profile.family_name].filter((v) => typeof v === "string" && v).join(" ") ||
      (typeof profile.name === "string" ? profile.name : "") ||
      email.split("@")[0];
    const avatar = typeof profile.picture === "string" ? profile.picture : undefined;

    const rawToken = randomToken(32);
    const mfaSessionToken = randomToken(32);
    const mfaRemembered = await isMfaRemembered(ctx, getCookie(request, MFA_COOKIE), email);
    phase = "finalize_login";
    const outcome = await ctx.runMutation(internal.iamMutations.finalizeGoogleLogin, {
      email,
      name,
      avatar,
      rawToken,
      mfaSessionToken,
      mfaRemembered,
      ipAddress: anonymizeIp(ip),
      userAgent: ua,
    });

    if (outcome.status === "suspended") {
      return clearState(json({ error: "This account has been suspended." }, 403));
    }

    if (outcome.status === "mfa_required") {
      // SECURITY: Google proves the first factor only. Accounts with MFA must
      // still pass the TOTP challenge; the pending token rides in a short-lived
      // HttpOnly cookie (never in the URL) and the sign-in page asks for the code.
      return clearState(
        withExtraCookie(
          new Response(null, {
            status: 302,
            headers: { Location: new URL("/sign-in?mfa=1", getSiteOrigin()).toString() },
          }),
          mfaPendingCookie(mfaSessionToken, MFA_PENDING_MS / 1000)
        )
      );
    }

    const redirectUrl = new URL(safeRedirect, getSiteOrigin());
    return clearState(
      setCookieHeader(
        new Response(null, {
          status: 302,
          headers: { Location: redirectUrl.toString() },
        }),
        rawToken,
        SESSION_ABSOLUTE_MS / 1000
      )
    );
  } catch (error) {
    console.error(`Google OAuth ${phase} exception`, error instanceof Error ? error.message : String(error));
    return clearState(invalidOauthResponse("Google sign-in failed. Please try again.", 500));
  }
}

// ======================== ME / CURRENT USER ========================

export async function meHandler(ctx: Ctx, request: Request): Promise<Response> {
  const rawToken = getSessionCookie(request);
  if (!rawToken) return unauthorized();

  const session = await ctx.runMutation(internal.iamDb.validateSession, { rawToken });
  if (!session.valid || !session.user) return unauthorized();

  const user = { ...session.user };
  delete user.passwordHash;
  return json({ user });
}

// ======================== SECURITY EVENTS ========================

export async function securityEventsHandler(ctx: Ctx, request: Request): Promise<Response> {
  const rawToken = getSessionCookie(request);
  if (!rawToken) return unauthorized();

  const session = await ctx.runMutation(internal.iamDb.validateSession, { rawToken });
  if (!session.valid || !session.user) return unauthorized();

  const events = await ctx.runQuery(internal.iamDb.listSecurityEventsForUser, { userId: session.user._id });

  return json({ events });
}

// ======================== CONVEX JWT TOKEN ========================
// Mint a short-lived RS256 JWT for the Convex client from the validated
// session. The public key is exposed via /.well-known/jwks.json and Convex
// validates the token against the customJwt issuer from auth.config.ts.

export async function tokenHandler(ctx: Ctx, request: Request): Promise<Response> {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const rawToken = getSessionCookie(request);
  if (!rawToken) return unauthorized();

  const session = await ctx.runMutation(internal.iamDb.validateSession, { rawToken });
  if (!session.valid || !session.user) return unauthorized();

  const privateKey = process.env.IAM_JWT_PRIVATE_KEY;
  if (!privateKey) return serverError("JWT signing key not configured");

  const issuer = process.env.CONVEX_AUTH_ISSUER ?? "https://trueworksgroup.com";
  const user = session.user;
  const { generateJwt } = await import("./lib/tokens");

  const jwt = await generateJwt(
    {
      sub: String(user._id),
      iss: issuer,
      aud: "trueworks",
      email: user.email,
      name: user.name ?? user.email,
      role: user.role,
    },
    privateKey,
    5 * 60
  );

  return json({ token: jwt });
}

// ======================== PASSKEYS (WebAuthn) ========================
// Phishing-resistant sign-in using platform authenticators (Touch ID, Windows
// Hello, security keys). Flow:
//   POST /iam/passkeys/register/options → registration challenge (authed)
//   POST /iam/passkeys/register/verify  → verify + store credential (authed)
//   POST /iam/passkeys/auth/options     → authentication challenge (public)
//   POST /iam/passkeys/auth/verify      → verify + create session (public)
// Challenges are stored server-side (hash only) and consumed exactly once.

function webauthnRp(): { rpId: string; origin: string } {
  const origin = getSiteOrigin();
  return { rpId: new URL(origin).hostname, origin };
}

async function storeWebauthnChallenge(
  ctx: Ctx,
  challenge: string,
  type: "passkey_reg" | "passkey_auth",
  email: string | undefined,
  userId: string | undefined
): Promise<void> {
  await ctx.runMutation(internal.iamDb.insertWebauthnChallenge, {
    challengeHash: await sha256Hex(challenge),
    type,
    email,
    userId,
    expiresInMs: WEBAUTHN_CHALLENGE_MS,
  });
}

export async function passkeyRegisterOptionsHandler(ctx: Ctx, request: Request): Promise<Response> {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const rawToken = getSessionCookie(request);
  if (!rawToken) return unauthorized();

  const session = await ctx.runMutation(internal.iamDb.validateSession, { rawToken });
  if (!session.valid || !session.user) return unauthorized();

  // SECURITY ("sudo mode"): a passkey is a long-lived credential that survives
  // password resets, so only a freshly signed-in session may add one. This
  // stops a stolen, older session cookie from planting a persistent backdoor.
  if (Date.now() - session.session.createdAt > PASSKEY_REGISTRATION_MAX_SESSION_AGE_MS) {
    return json(
      { error: "For your security, please sign out and sign in again before adding a passkey.", reauthRequired: true },
      403
    );
  }

  const { rpId } = webauthnRp();
  const existing = (await ctx.runQuery(internal.iamDb.listPasskeysForUser, { userId: session.user._id })) as any[];

  const options = await generateRegistrationOptions({
    rpName: "TrueWorks",
    rpID: rpId,
    userID: new TextEncoder().encode(session.user._id),
    userName: session.user.email,
    userDisplayName: session.user.name ?? session.user.email,
    attestationType: "none",
    excludeCredentials: existing.map((cred) => ({
      id: cred.credentialId,
      transports: cred.transports ?? undefined,
    })),
    authenticatorSelection: {
      residentKey: "preferred",
      userVerification: "preferred",
    },
  });

  await storeWebauthnChallenge(ctx, options.challenge, "passkey_reg", session.user.email, session.user._id);

  return json({ options });
}

export async function passkeyRegisterVerifyHandler(ctx: Ctx, request: Request): Promise<Response> {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const rawToken = getSessionCookie(request);
  if (!rawToken) return unauthorized();

  const session = await ctx.runMutation(internal.iamDb.validateSession, { rawToken });
  if (!session.valid || !session.user) return unauthorized();
  if (Date.now() - session.session.createdAt > PASSKEY_REGISTRATION_MAX_SESSION_AGE_MS) {
    return json(
      { error: "For your security, please sign out and sign in again before adding a passkey.", reauthRequired: true },
      403
    );
  }

  const body = await parseJsonBody(request);
  const regResponse = body?.response;
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 64) : "";
  if (!regResponse?.challenge || !regResponse?.id) return badRequest("Missing passkey response.");

  // Consume the challenge first: single-use, bound to this user.
  const challengeHash = await sha256Hex(String(regResponse.challenge));
  const challenge = await ctx.runMutation(internal.iamDb.consumeWebauthnChallenge, {
    challengeHash,
    type: "passkey_reg",
  });
  if (!challenge || challenge.userId !== session.user._id) {
    return badRequest("Invalid or expired passkey registration session.");
  }

  const { rpId, origin } = webauthnRp();
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response: regResponse,
      expectedChallenge: String(regResponse.challenge),
      expectedOrigin: origin,
      expectedRPID: rpId,
      requireUserVerification: false,
    });
  } catch (error) {
    console.error("Passkey registration verification failed:", error instanceof Error ? error.message : error);
    return badRequest("Passkey verification failed.");
  }

  if (!verification.verified || !verification.registrationInfo) {
    return badRequest("Passkey verification failed.");
  }

  const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
  await ctx.runMutation(internal.iamDb.insertPasskeyCredential, {
    userId: session.user._id,
    credentialId: credential.id,
    publicKey: toBase64Url(credential.publicKey),
    counter: credential.counter,
    transports: credential.transports as string[] | undefined,
    deviceType: credentialDeviceType,
    backedUp: credentialBackedUp,
    name: name || `${parseUserAgent(request.headers.get("user-agent") ?? "").browser} passkey`,
  });

  await ctx.runMutation(internal.iamDb.recordSecurityEvent, {
    userId: session.user._id,
    action: "passkey_registered",
    result: "success",
    ipAddress: anonymizeIp(getClientIp(request)),
    userAgent: request.headers.get("user-agent") ?? undefined,
  });

  // Tell the account owner, so an unexpected passkey is noticed and removed.
  await ctx.scheduler.runAfter(0, internal.email.sendSecurityNotification, {
    to: session.user.email,
    name: session.user.name ?? "User",
    event: "Passkey added",
    detail: "A new passkey was added to your account. If this wasn't you, remove it under Account → Security and change your password.",
  });

  return json({ ok: true });
}

export async function passkeyAuthOptionsHandler(ctx: Ctx, request: Request): Promise<Response> {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const ip = getClientIp(request);

  const rl = await ctx.runMutation(internal.iamDb.checkRateLimit, {
    key: `passkey_options:${ip ?? "unknown"}`,
    windowMs: 15 * 60 * 1000,
    maxAttempts: 30,
  });
  if (!rl.allowed) return forbidden("Too many requests. Please try again later.");

  const body = await parseJsonBody(request);
  const email = typeof body?.email === "string" ? body.email.trim() : "";

  // If an email is provided, scope the challenge to that account's passkeys;
  // otherwise allow any discoverable credential (username-less sign-in).
  let allowCredentials: { id: string; transports?: string[] }[] = [];
  let challengeEmail: string | undefined;
  if (email) {
    const normalized = normalizeEmail(email);
    const user = await ctx.runQuery(internal.iamDb.findUserByEmail, { email: normalized });
    if (user) {
      const creds = (await ctx.runQuery(internal.iamDb.listPasskeysForUser, { userId: user._id })) as any[];
      allowCredentials = creds.map((cred) => ({ id: cred.credentialId, transports: cred.transports ?? undefined }));
      if (creds.length > 0) challengeEmail = normalized;
    }
    // No user / no passkeys → fall through with a generic challenge so the
    // response shape does not reveal whether the account exists.
  }

  const { rpId } = webauthnRp();
  const options = await generateAuthenticationOptions({
    rpID: rpId,
    allowCredentials: allowCredentials as any,
    userVerification: "preferred",
  });

  await storeWebauthnChallenge(ctx, options.challenge, "passkey_auth", challengeEmail, undefined);

  return json({ options });
}

export async function passkeyAuthVerifyHandler(ctx: Ctx, request: Request): Promise<Response> {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const ip = getClientIp(request);
  const ua = request.headers.get("user-agent") ?? "";
  const parsed = parseUserAgent(ua);

  const body = await parseJsonBody(request);
  const authResponse = body?.response;
  if (!authResponse?.challenge || !authResponse?.id) return badRequest("Missing passkey response.");

  // Resolve the credential BEFORE consuming the challenge so we can bind the
  // challenge to the credential's account.
  const credentialRow = (await ctx.runQuery(internal.iamDb.findPasskeyByCredentialId, {
    credentialId: String(authResponse.id),
  })) as any;
  if (!credentialRow) return unauthorized("Passkey not recognized.");

  const challengeHash = await sha256Hex(String(authResponse.challenge));
  const challenge = await ctx.runMutation(internal.iamDb.consumeWebauthnChallenge, {
    challengeHash,
    type: "passkey_auth",
  });
  if (!challenge) return unauthorized("Invalid or expired passkey session.");

  const user = (await ctx.runQuery(internal.iamDb.getDoc, { id: credentialRow.userId })) as any;
  if (!user || user.status === "suspended") return unauthorized("This account cannot be accessed.");

  // The challenge must belong to the account that owns the credential.
  if (challenge.email && normalizeEmail(challenge.email) !== normalizeEmail(user.email)) {
    return unauthorized("Invalid passkey session.");
  }

  const { rpId, origin } = webauthnRp();
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response: authResponse,
      expectedChallenge: String(authResponse.challenge),
      expectedOrigin: origin,
      expectedRPID: rpId,
      requireUserVerification: false,
      credential: {
        id: credentialRow.credentialId,
        publicKey: base64UrlToBytes(credentialRow.publicKey),
        counter: credentialRow.counter,
        transports: credentialRow.transports as any,
      },
    });
  } catch (error) {
    console.error("Passkey authentication verification failed:", error instanceof Error ? error.message : error);
    return unauthorized("Passkey verification failed.");
  }

  if (!verification.verified) return unauthorized("Passkey verification failed.");

  await ctx.runMutation(internal.iamDb.updatePasskeyCounter, {
    id: credentialRow._id,
    counter: verification.authenticationInfo.newCounter,
    lastUsedAt: Date.now(),
  });

  const rawToken = randomToken(32);
  await ctx.runMutation(internal.iamDb.completeLogin, {
    email: user.email,
    userId: user._id,
    rawToken,
    rememberMe: false,
    ipAddress: anonymizeIp(ip),
    userAgent: ua,
    outcome: "success",
    metadata: { method: "passkey", device: parsed.device, browser: parsed.browser, os: parsed.os },
  });

  return setCookieHeader(
    json({
      ok: true,
      userId: user._id,
      role: user.role,
      email: user.email,
      name: user.name,
    }),
    rawToken,
    SESSION_ABSOLUTE_MS / 1000
  );
}

export async function passkeysListHandler(ctx: Ctx, request: Request): Promise<Response> {
  const rawToken = getSessionCookie(request);
  if (!rawToken) return unauthorized();

  const session = await ctx.runMutation(internal.iamDb.validateSession, { rawToken });
  if (!session.valid || !session.user) return unauthorized();

  const creds = (await ctx.runQuery(internal.iamDb.listPasskeysForUser, { userId: session.user._id })) as any[];
  return json({
    passkeys: creds.map((cred) => ({
      id: cred._id,
      name: cred.name,
      deviceType: cred.deviceType,
      backedUp: cred.backedUp,
      lastUsedAt: cred.lastUsedAt,
      createdAt: cred.createdAt,
    })),
  });
}

export async function passkeyDeleteHandler(ctx: Ctx, request: Request): Promise<Response> {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const rawToken = getSessionCookie(request);
  if (!rawToken) return unauthorized();

  const session = await ctx.runMutation(internal.iamDb.validateSession, { rawToken });
  if (!session.valid || !session.user) return unauthorized();

  const body = await parseJsonBody(request);
  const id = typeof body?.id === "string" ? body.id : "";
  if (!id) return badRequest("Missing passkey id.");

  try {
    await ctx.runMutation(internal.iamDb.deletePasskey, { id, userId: session.user._id });
  } catch {
    return json({ error: "Passkey not found." }, 404);
  }

  await ctx.runMutation(internal.iamDb.recordSecurityEvent, {
    userId: session.user._id,
    action: "passkey_deleted",
    result: "success",
    ipAddress: anonymizeIp(getClientIp(request)),
  });

  return json({ ok: true });
}