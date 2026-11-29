"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { Fingerprint } from "lucide-react";
import { GoogleIcon } from "@/components/brand/google-icon";
import { AuthLayout } from "@/components/auth/auth-layout";
import { useAuth } from "@/lib/auth/provider";
import { signInWithPasskey } from "@/lib/auth/passkeys";

export default function SignInPage() {
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  // `?mfa=1` is set after a Google sign-in on an account with two-factor
  // authentication: the pending token is held in an HttpOnly cookie, so the
  // challenge request below sends an empty token and the server reads the cookie.
  const [mfaRequired, setMfaRequired] = useState(() => searchParams.get("mfa") === "1");
  const [mfaToken, setMfaToken] = useState("");
  const router = useRouter();
  const { login, refresh } = useAuth();
  const redirect = searchParams.get("redirect") || "/account";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    const result = await login(email, password, rememberMe);
    if (result.ok) {
      router.push(redirect);
    } else if (result.mfaRequired) {
      setMfaToken(result.mfaSessionToken ?? "");
      setMfaRequired(true);
    } else if (result.requiresVerification) {
      router.push(`/verify-email?email=${encodeURIComponent(email)}`);
    } else {
      setError(result.error || "Invalid credentials");
    }
    setLoading(false);
  };

  const handlePasskey = async () => {
    setError("");
    setPasskeyLoading(true);
    const result = await signInWithPasskey(email || undefined);
    if (result.ok) {
      await refresh();
      router.push(redirect);
    } else {
      setError(result.error || "Passkey sign-in failed");
    }
    setPasskeyLoading(false);
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    const res = await fetch("/api/auth/mfa/challenge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mfaSessionToken: mfaToken, code: (e.target as HTMLFormElement).code.value, rememberDevice }),
      credentials: "include",
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      await refresh();
      if (searchParams.get("redirect")) {
        router.push(redirect);
      } else {
        // Role-aware landing (staff → /admin, customers → /account). The admin
        // layout re-checks the role server-side, so this is only a convenience.
        const staffRoles = ["superadmin", "owner", "admin", "editor"];
        router.push(staffRoles.includes(data.role) ? "/admin" : "/account");
      }
    } else {
      setError(data.error || "Invalid MFA code");
    }
    setLoading(false);
  };

  if (mfaRequired) {
    return (
      <AuthLayout mode="signin">
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="w-full">
          <div className="mb-8">
            <h1 className="text-2xl font-bold text-primary-dark">Two-Factor Authentication</h1>
            <p className="mt-2 text-sm text-muted-foreground">Enter the code from your authenticator app.</p>
          </div>
          <form onSubmit={handleMfaSubmit} className="space-y-4">
            <div>
              <label htmlFor="code" className="mb-1.5 block text-sm font-medium">Verification code</label>
              <input
                id="code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                className="h-11 w-full rounded-lg border border-border bg-white px-3 text-sm outline-none transition-colors focus:border-primary focus:ring-1 focus:ring-primary"
                placeholder="123456"
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={rememberDevice}
                onChange={(e) => setRememberDevice(e.target.checked)}
                className="h-4 w-4 rounded border-border text-primary focus:ring-primary"
              />
              Remember this device for 30 days
            </label>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="h-11 w-full rounded-lg bg-primary text-white font-semibold transition-colors hover:bg-primary-dark disabled:opacity-50"
            >
              {loading ? "Verifying..." : "Verify"}
            </button>
          </form>
        </motion.div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout mode="signin">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="w-full">
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-primary-dark">Welcome back</h1>
          <p className="mt-2 text-sm text-muted-foreground">Sign in to your TrueWorks account.</p>
        </div>
        <div className="mb-4">
          {/* Google sign-in must be a full document navigation: /api/auth/google
              responds with a 302 to Google, which the client router cannot follow. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a
            href="/api/auth/google"
            className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-border bg-white text-sm font-medium text-foreground transition-colors hover:bg-surface"
          >
            <GoogleIcon className="h-5 w-5" />
            Continue with Google
          </a>
          <button
            type="button"
            onClick={handlePasskey}
            disabled={passkeyLoading}
            className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-border bg-white text-sm font-medium text-foreground transition-colors hover:bg-surface disabled:opacity-50"
          >
            <Fingerprint className="h-5 w-5" />
            {passkeyLoading ? "Waiting for authenticator…" : "Sign in with a passkey"}
          </button>
          <div className="my-4 flex items-center gap-3">
            <span className="h-px flex-1 bg-border" />
            <span className="text-xs text-muted-foreground">or</span>
            <span className="h-px flex-1 bg-border" />
          </div>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm font-medium">Email</label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-11 w-full rounded-lg border border-border bg-white px-3 text-sm outline-none transition-colors focus:border-primary focus:ring-1 focus:ring-primary"
              placeholder="you@example.com"
            />
          </div>
          <div>
            <label htmlFor="password" className="mb-1.5 block text-sm font-medium">Password</label>
            <input
              id="password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-11 w-full rounded-lg border border-border bg-white px-3 text-sm outline-none transition-colors focus:border-primary focus:ring-1 focus:ring-primary"
              placeholder="••••••••"
            />
          </div>
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded border-border text-primary focus:ring-primary"
              />
              Remember me
            </label>
            <Link href="/forgot-password" className="text-sm font-medium text-primary hover:underline">
              Forgot password?
            </Link>
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="h-11 w-full rounded-lg bg-primary text-white font-semibold transition-colors hover:bg-primary-dark disabled:opacity-50"
          >
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>
        <p className="mt-6 text-center text-sm text-muted-foreground">
          Don&apos;t have an account?{" "}
          <Link href="/sign-up" className="font-medium text-primary hover:underline">
            Create one
          </Link>
        </p>
      </motion.div>
    </AuthLayout>
  );
}
