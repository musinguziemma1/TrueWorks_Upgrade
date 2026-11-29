import { NextRequest, NextResponse } from "next/server";

function getConvexSiteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_CONVEX_SITE_URL?.replace(/\/$/, "");
  if (configured) return configured;

  return (process.env.NEXT_PUBLIC_CONVEX_URL ?? "")
    .replace(/\.convex\.cloud\/?$/, ".convex.site")
    .replace(/\/$/, "");
}

function getIamBase(): string {
  const siteUrl = getConvexSiteUrl();
  if (!siteUrl) throw new Error("Convex site URL is not configured");
  return `${siteUrl}/iam`;
}

/**
 * The end user's IP as seen by this server. On Vercel, `x-real-ip` and
 * `x-forwarded-for` are set by the platform edge, not by the client.
 */
function clientIp(req: NextRequest): string | undefined {
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded ? forwarded.slice(0, 64) : undefined;
}

/**
 * Headers forwarded to the Convex IAM endpoints. Besides the cookie and the
 * Origin (used for CSRF checks), the real client IP is forwarded so per-IP rate
 * limits apply per user instead of to every request from this server. When
 * IAM_PROXY_SECRET is configured, the secret proves the IP header came from us.
 */
function forwardedHeaders(req: NextRequest, includeJson = false): Record<string, string> {
  const headers: Record<string, string> = {
    cookie: req.headers.get("cookie") ?? "",
  };
  const origin = req.headers.get("origin");
  if (origin) headers.origin = origin;
  const userAgent = req.headers.get("user-agent");
  if (userAgent) headers["user-agent"] = userAgent;
  const ip = clientIp(req);
  if (ip) {
    headers["x-tw-client-ip"] = ip;
    const proxySecret = process.env.IAM_PROXY_SECRET;
    if (proxySecret) headers["x-tw-proxy-secret"] = proxySecret;
  }
  if (includeJson) headers["Content-Type"] = "application/json";
  return headers;
}

/**
 * Forward every Set-Cookie header from the IAM response individually.
 *
 * `headers.get("set-cookie")` joins multiple cookies into ONE comma-separated
 * value, which browsers fail to parse (the comma lands inside a Max-Age
 * attribute and invalidates the whole cookie). getSetCookie() returns them
 * as a proper array; each is appended separately below.
 */
function forwardSetCookies(target: NextResponse, res: Response): void {
  const cookies: string[] =
    typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie()
      : res.headers.get("set-cookie")
        ? [res.headers.get("set-cookie")!]
        : [];
  for (const cookie of cookies) {
    target.headers.append("set-cookie", cookie);
  }
}

/** Parse an upstream response body defensively — never throw on empty/invalid JSON. */
async function safeUpstreamJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return { error: `Empty authentication response (${res.status})` };
  try {
    return JSON.parse(text);
  } catch {
    return { error: `Authentication request failed (${res.status})` };
  }
}

async function proxyIamResponse(res: Response): Promise<NextResponse> {
  if (res.status === 204) {
    const response = new NextResponse(null, { status: 204 });
    forwardSetCookies(response, res);
    return response;
  }

  const rawBody = await res.text();
  let data: unknown;
  try {
    data = rawBody ? JSON.parse(rawBody) : { error: "Empty authentication response" };
  } catch {
    data = { error: rawBody || `Authentication request failed (${res.status})` };
  }
  const response = NextResponse.json(data, { status: res.status });
  forwardSetCookies(response, res);
  return response;
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const pathname = url.pathname.replace(/\/api\/auth/, "");
  
  if (pathname === "/me") {
    const res = await fetch(`${getIamBase()}/me`, {
      method: "GET",
      headers: { cookie: req.headers.get("cookie") ?? "" },
    });
    return NextResponse.json(await safeUpstreamJson(res), { status: res.status });
  }

  if (pathname === "/security-events") {
    const res = await fetch(`${getIamBase()}/security-events`, {
      method: "GET",
      headers: { cookie: req.headers.get("cookie") ?? "" },
    });
    return NextResponse.json(await safeUpstreamJson(res), { status: res.status });
  }

  if (pathname === "/token") {
    const res = await fetch(`${getIamBase()}/token`, {
      method: "POST",
      headers: forwardedHeaders(req),
    });
    return proxyIamResponse(res);
  }

  if (pathname === "/sessions") {
    const res = await fetch(`${getIamBase()}/sessions`, {
      method: "GET",
      headers: { cookie: req.headers.get("cookie") ?? "" },
    });
    return NextResponse.json(await safeUpstreamJson(res), { status: res.status });
  }

  if (pathname === "/passkeys") {
    const res = await fetch(`${getIamBase()}/passkeys`, {
      method: "GET",
      headers: { cookie: req.headers.get("cookie") ?? "" },
    });
    return NextResponse.json(await safeUpstreamJson(res), { status: res.status });
  }

  if (pathname === "/google") {
    const startParams = new URLSearchParams();
    const redirectParam = url.searchParams.get("redirect");
    if (redirectParam) startParams.set("redirect", redirectParam);
    const res = await fetch(`${getIamBase()}/oauth/google?${startParams.toString()}`, {
      method: "GET",
      redirect: "manual",
      headers: forwardedHeaders(req),
    });
    const location = res.headers.get("location");
    if (location) {
      // Carry the OAuth state/PKCE cookie that binds this flow to the browser.
      const response = NextResponse.redirect(location, { status: 302 });
      forwardSetCookies(response, res);
      return response;
    }
    return NextResponse.json(await res.json().catch(() => ({ ok: false })), { status: res.status });
  }

  if (pathname === "/google/callback") {
    const res = await fetch(`${getIamBase()}/oauth/google/callback?${url.searchParams.toString()}`, {
      method: "GET",
      redirect: "manual",
      // The OAuth state cookie (and any MFA remember-device cookie) must reach
      // the IAM backend so it can verify the flow belongs to this browser.
      headers: forwardedHeaders(req),
    });
    if (res.status === 302 && res.headers.has("location") && res.headers.has("set-cookie")) {
      // Accounts with MFA are sent to the sign-in page for the TOTP step;
      // everyone else finishes at the role-aware completion route. Targets are
      // fixed strings — never echoed from the upstream Location header.
      let target = "/api/auth/google/complete";
      try {
        const upstream = new URL(res.headers.get("location") ?? "");
        if (upstream.pathname === "/sign-in" && upstream.searchParams.get("mfa") === "1") {
          target = "/sign-in?mfa=1";
        }
      } catch {
        // Unparseable upstream location — use the default completion route.
      }
      // Commit a same-origin document before navigating so the next request
      // includes the Strict session cookies after the cross-site Google callback.
      const response = new NextResponse(
        `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="refresh" content="0; url=${target}">
  <title>Continue to TrueWorks</title>
</head>
<body><a href="${target}">Continue to TrueWorks</a></body>
</html>`,
        {
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer",
          },
        },
      );
      forwardSetCookies(response, res);
      return response;
    }
    if (res.status === 302) {
      return NextResponse.json({ error: "Google sign-in did not create a session." }, { status: 502 });
    }
    return proxyIamResponse(res);
  }

  return NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function POST(req: NextRequest) {
  const url = new URL(req.url);
  const pathname = url.pathname.replace(/\/api\/auth/, "");

  const body = await req.json().catch(() => null);

  if (pathname === "/token") {
    const res = await fetch(`${getIamBase()}/token`, {
      method: "POST",
      headers: forwardedHeaders(req, true),
      body: JSON.stringify(body ?? {}),
    });
    return proxyIamResponse(res);
  }

  if (pathname === "/login") {
    const res = await fetch(`${getIamBase()}/login`, {
      method: "POST",
      headers: forwardedHeaders(req, true),
      body: JSON.stringify(body),
    });
    return proxyIamResponse(res);
  }

  if (pathname === "/register") {
    const res = await fetch(`${getIamBase()}/register`, {
      method: "POST",
      headers: forwardedHeaders(req, true),
      body: JSON.stringify(body),
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  }

  if (pathname === "/logout") {
    const res = await fetch(`${getIamBase()}/logout`, {
      method: "POST",
      headers: forwardedHeaders(req, true),
    });
    return proxyIamResponse(res);
  }

  if (pathname === "/mfa/challenge") {
    const res = await fetch(`${getIamBase()}/mfa/challenge`, {
      method: "POST",
      headers: forwardedHeaders(req, true),
      body: JSON.stringify(body ?? {}),
    });
    return proxyIamResponse(res);
  }

  if (pathname === "/login/verify-code") {
    const res = await fetch(`${getIamBase()}/login/verify-code`, {
      method: "POST",
      headers: forwardedHeaders(req, true),
      body: JSON.stringify(body ?? {}),
    });
    return proxyIamResponse(res);
  }

  if (pathname === "/verify-email") {
    const res = await fetch(`${getIamBase()}/verify-email`, {
      method: "POST",
      headers: forwardedHeaders(req, true),
      body: JSON.stringify(body),
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  }

  if (pathname === "/resend-verification") {
    const res = await fetch(`${getIamBase()}/resend-verification`, {
      method: "POST",
      headers: forwardedHeaders(req, true),
      body: JSON.stringify(body),
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  }

  if (pathname === "/forgot-password") {
    const res = await fetch(`${getIamBase()}/forgot-password`, {
      method: "POST",
      headers: forwardedHeaders(req, true),
      body: JSON.stringify(body),
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  }

  if (pathname === "/reset-password") {
    const res = await fetch(`${getIamBase()}/reset-password`, {
      method: "POST",
      headers: forwardedHeaders(req, true),
      body: JSON.stringify(body),
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  }

  if (pathname === "/change-password") {
    const res = await fetch(`${getIamBase()}/change-password`, {
      method: "POST",
      headers: forwardedHeaders(req, true),
      body: JSON.stringify(body),
    });
    return proxyIamResponse(res);
  }

  if (pathname === "/sessions/revoke") {
    const res = await fetch(`${getIamBase()}/sessions?action=revoke&id=${encodeURIComponent(body?.id ?? "")}`, {
      method: "POST",
      headers: forwardedHeaders(req),
    });
    return proxyIamResponse(res);
  }

  if (pathname === "/sessions/revoke-others") {
    const res = await fetch(`${getIamBase()}/sessions?action=revoke-others`, {
      method: "POST",
      headers: forwardedHeaders(req),
    });
    return proxyIamResponse(res);
  }

  if (pathname === "/sessions/revoke-all") {
    const res = await fetch(`${getIamBase()}/sessions?action=revoke-all`, {
      method: "POST",
      headers: forwardedHeaders(req),
    });
    return proxyIamResponse(res);
  }

  // Passkeys (WebAuthn) — generic same-shape forwarding.
  const PASSKEY_POST_PATHS = new Set([
    "/passkeys/register/options",
    "/passkeys/register/verify",
    "/passkeys/auth/options",
    "/passkeys/auth/verify",
    "/passkeys/delete",
  ]);
  if (PASSKEY_POST_PATHS.has(pathname)) {
    const res = await fetch(`${getIamBase()}${pathname}`, {
      method: "POST",
      headers: forwardedHeaders(req, true),
      body: JSON.stringify(body ?? {}),
    });
    return proxyIamResponse(res);
  }

  if (pathname === "/mfa/setup") {
    const res = await fetch(`${getIamBase()}/mfa/setup`, {
      method: "POST",
      headers: forwardedHeaders(req),
    });
    return proxyIamResponse(res);
  }

  if (pathname === "/mfa/enable") {
    const res = await fetch(`${getIamBase()}/mfa/enable`, {
      method: "POST",
      headers: forwardedHeaders(req, true),
      body: JSON.stringify(body),
    });
    return proxyIamResponse(res);
  }

  if (pathname === "/mfa/disable") {
    const res = await fetch(`${getIamBase()}/mfa/disable`, {
      method: "POST",
      headers: forwardedHeaders(req, true),
      body: JSON.stringify(body),
    });
    return proxyIamResponse(res);
  }

  if (pathname === "/mfa/regenerate-recovery") {
    const res = await fetch(`${getIamBase()}/mfa/regenerate-recovery`, {
      method: "POST",
      headers: forwardedHeaders(req, true),
      body: JSON.stringify(body),
    });
    return proxyIamResponse(res);
  }

  return NextResponse.json({ error: "Not found" }, { status: 404 });
}
