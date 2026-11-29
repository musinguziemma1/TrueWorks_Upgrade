import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { brandLogo, brandContactLine } from "./emailBranding";

type AbandonedCart = {
  recovered?: boolean;
  recoveryEmailSentAt?: number;
  createdAt: number;
  items: Array<{ slug: string; name: string; quantity: number; price: number }>;
};

/** HTML-escape a value before interpolating it into email markup. */
function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Coerce to a finite, non-negative number for display. */
function safeNumber(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export const sendRecoveryEmails = internalAction({
  args: {},
  handler: async (ctx): Promise<{ sent: number; total: number }> => {
    const oneHourAgo = Date.now() - 60 * 60 * 1000;

    const carts = await ctx.runQuery(internal.abandonedCarts.listInternal, {});

    const abandoned = carts.filter(
      (cart: AbandonedCart) => !cart.recovered && !cart.recoveryEmailSentAt && cart.createdAt < oneHourAgo
    );

    let sent = 0;
    for (const cart of abandoned) {
      // Defense in depth: never email a synthetic guest address, even if one
      // slips past the query-level filter.
      if (cart.email.endsWith("@trueworks.local")) continue;
      const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://trueworksgroup.com";
      const itemsHtml = cart.items
        .map(
          (item: AbandonedCart["items"][number]) =>
            `<tr>
              <td style="padding:12px;border-bottom:1px solid #E2E7EE;">
                <a href="${escapeHtml(`${SITE_URL}/store/${encodeURIComponent(item.slug)}`)}" style="color:#0b2545;text-decoration:none;font-weight:600;">${escapeHtml(item.name)}</a>
              </td>
              <td style="padding:12px;border-bottom:1px solid #E2E7EE;text-align:center;">${safeNumber(item.quantity)}</td>
              <td style="padding:12px;border-bottom:1px solid #E2E7EE;text-align:right;">$${safeNumber(item.price).toFixed(2)}</td>
            </tr>`
        )
        .join("");

      const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body { font-family: 'Segoe UI', 'Segoe UI Variable', 'Noto Sans', Arial, sans-serif; margin: 0; padding: 0; background: #F4F6FA; }
    .container { max-width: 600px; margin: 0 auto; background: #ffffff; }
    .banner { background: linear-gradient(135deg, #0b2545 0%, #13315c 50%, #0b2545 100%); padding: 36px 32px; text-align: center; }
    .banner h1 { color: #ffffff; font-size: 24px; margin: 0; }
    .banner .accent { color: #B8860B; }
    .gold-bar { height: 3px; background: linear-gradient(90deg, #B8860B, #E8C547, #B8860B); }
    .content { padding: 32px; color: #2A3548; line-height: 1.6; }
    .content h2 { color: #0b2545; font-size: 20px; margin: 0 0 12px 0; }
    .content p { margin: 0 0 16px 0; font-size: 15px; }
    .cart-table { width: 100%; border-collapse: collapse; margin: 20px 0; }
    .cart-table th { background: #F4F6FA; padding: 10px 12px; text-align: left; font-size: 12px; text-transform: uppercase; color: #5D6B7E; border-bottom: 2px solid #E2E7EE; }
    .total-box { background: #F4F6FA; border: 1px solid #E2E7EE; border-radius: 8px; padding: 16px; margin: 20px 0; text-align: right; }
    .total-box .amount { font-size: 24px; font-weight: 700; color: #0b2545; }
    .button { display: inline-block; background: #B8860B; color: #0b2545; padding: 14px 32px; text-decoration: none; border-radius: 8px; font-weight: 700; font-size: 15px; margin: 8px 0; }
    .footer { padding: 24px 32px; background: #0b2545; text-align: center; }
    .footer p { color: rgba(255,255,255,0.6); font-size: 12px; margin: 0 0 8px 0; }
    .footer .brand { color: #ffffff; font-size: 14px; font-weight: 600; margin-bottom: 12px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="banner">
      <div style="margin-bottom: 16px;">${brandLogo("dark", 220)}</div>
      <h1>You left something in your <span class="accent">cart</span></h1>
    </div>
    <div class="gold-bar"></div>
    <div class="content">
      <h2>Still interested?</h2>
      <p>You had some great picks! Your cart is waiting for you. Complete your purchase before these items are gone.</p>
      <table class="cart-table">
        <thead><tr><th>Product</th><th style="text-align:center;">Qty</th><th style="text-align:right;">Price</th></tr></thead>
        <tbody>${itemsHtml}</tbody>
      </table>
      <div class="total-box"><div>Cart Total</div><div class="amount">$${safeNumber(cart.totalValue).toFixed(2)}</div></div>
      <div style="text-align: center; margin: 28px 0;"><a href="${SITE_URL}/cart" class="button">Complete Your Purchase →</a></div>
      <p style="font-size: 13px; color: #5D6B7E;">Need help? Reply to this email or contact us at <a href="mailto:info@trueworksgroup.com" style="color: #B8860B;">info@trueworksgroup.com</a>.</p>
    </div>
    <div class="footer">${brandContactLine()}<p>Premium Business Operating Systems</p><p>© ${new Date().getFullYear()} TrueWorks Ventures.</p></div>
  </div>
</body></html>`;

      try {
        const RESEND_API_KEY = process.env.RESEND_API_KEY ?? "";
        const EMAIL_FROM = process.env.EMAIL_FROM ?? "TrueWorks <noreply@trueworksgroup.com>";

        if (RESEND_API_KEY && RESEND_API_KEY !== "re_your_api_key_here") {
          await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${RESEND_API_KEY}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from: EMAIL_FROM,
              to: [cart.email],
              subject: "You left items in your cart — Complete your purchase",
              html,
            }),
          });
        }

        sent++;
      } catch (error) {
        console.error("Failed to send recovery email:", error);
      }

      // Mark as emailed regardless of send success/failure to avoid hammering
      // the same carts every cron tick.
      try {
        await ctx.runMutation(internal.abandonedCarts._internalUpdate, {
          id: cart._id,
          recoveryEmailSentAt: Date.now(),
        });
      } catch (error) {
        console.error("Failed to mark cart emailed:", error);
      }
    }

    return { sent, total: abandoned.length };
  },
});
