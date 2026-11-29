import { internalAction, action, ActionCtx } from "./_generated/server";
import { v } from "convex/values";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { brandLogo, brandContactLine, CONTACT_EMAIL } from "./emailBranding";

const RESEND_API_KEY = process.env.RESEND_API_KEY ?? "";
const EMAIL_FROM = process.env.EMAIL_FROM ?? "TrueWorks <noreply@trueworksgroup.com>";
const REPLY_TO = process.env.EMAIL_REPLY_TO ?? CONTACT_EMAIL;
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://trueworksgroup.com";
const EMAIL_API_SECRET = process.env.EMAIL_API_SECRET ?? "";

/**
 * Constant-time string comparison to prevent timing attacks.
 */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * All /email/* endpoints are server-to-server only. Callers must send the
 * shared secret in the x-email-secret header. Without this, anyone on the
 * internet could send branded email through our Resend account.
 */
function requireEmailAuth(request: Request): Response | null {
  if (!EMAIL_API_SECRET) {
    // Fail closed: if no secret is configured, nobody can send email
    return new Response(JSON.stringify({ error: "Email service not configured" }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }
  const provided = request.headers.get("x-email-secret") ?? "";
  if (!timingSafeEqual(provided, EMAIL_API_SECRET)) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }
  return null;
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeUrl(url: unknown): string {
  const raw = String(url ?? "");
  // Only allow http(s) and relative URLs in links
  if (/^https?:\/\//i.test(raw) || raw.startsWith("/")) {
    return raw.replace(/"/g, "&quot;");
  }
  return "#";
}

interface EmailPayload {
  to: string;
  subject: string;
  html: string;
}

async function sendEmail(payload: EmailPayload): Promise<boolean> {
  if (!RESEND_API_KEY || RESEND_API_KEY === "re_your_api_key_here") {
    console.log("Email skipped (no API key):", payload.subject);
    return false;
  }
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: EMAIL_FROM,
        reply_to: REPLY_TO,
        to: [payload.to],
        subject: payload.subject,
        html: payload.html,
      }),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      console.error(
        `Resend send failed (${response.status}) for "${payload.subject}" to ${payload.to}:`,
        text.slice(0, 500),
      );
      return false;
    }
    return true;
  } catch (error) {
    console.error("Email send failed:", error);
    return false;
  }
}

function baseTemplate(content: string): string {
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body { font-family: 'Segoe UI', 'Segoe UI Variable', 'Noto Sans', Arial, sans-serif; margin: 0; padding: 0; background: #F4F6FA; }
    .container { max-width: 600px; margin: 0 auto; background: #ffffff; }
    .header { background: #0b2545; padding: 32px; text-align: center; }
    .header h1 { color: #ffffff; font-size: 24px; margin: 0; }
    .content { padding: 32px; color: #2A3548; line-height: 1.6; }
    .button { display: inline-block; background: #B8860B; color: #0b2545; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: 600; margin: 16px 0; }
    .footer { padding: 24px 32px; background: #EEF1F6; text-align: center; font-size: 12px; color: #5D6B7E; }
    .order-box { background: #F4F6FA; border: 1px solid #E2E7EE; border-radius: 8px; padding: 16px; margin: 16px 0; }
    .item-row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #E2E7EE; }
    .item-row:last-child { border-bottom: none; }
    .total { font-weight: 700; font-size: 18px; color: #0b2545; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      ${brandLogo("dark", 200)}
    </div>
    <div class="content">
      ${content}
    </div>
    <div class="footer">
      ${brandContactLine("#0b2545")}
      <p>© ${new Date().getFullYear()} TrueWorks. All rights reserved.</p>
    </div>
  </div>
</body>
</html>`;
}

export const sendOrderConfirmation = async (ctx: ActionCtx, request: Request): Promise<Response> => {
  const authError = requireEmailAuth(request);
  if (authError) return authError;

  const body = await request.json();
  const { orderNumber, customerEmail, customerName, items, total } = body;

  const itemsHtml = (items as { name: string; quantity: number; price: number }[]).map((item) =>
    `<div class="item-row"><span>${escapeHtml(item.name)} × ${escapeHtml(item.quantity)}</span><span>$${Number(item.price).toFixed(2)}</span></div>`
  ).join("");

  const html = baseTemplate(`
    <h2>Order Confirmed!</h2>
    <p>Hi ${escapeHtml(customerName)},</p>
    <p>Thank you for your purchase. Your order has been received and is being processed.</p>
    <div class="order-box">
      <p><strong>Order Number:</strong> ${escapeHtml(orderNumber)}</p>
      ${itemsHtml}
      <div class="item-row total"><span>Total</span><span>$${Number(total).toFixed(2)}</span></div>
    </div>
    <p>Your download links will be available in your account once payment is confirmed.</p>
    <a href="${SITE_URL}/account/orders" class="button">View Your Orders</a>
    <p>If you have any questions, reply to this email or contact us at info@trueworksgroup.com</p>
  `);

  const sent = await sendEmail({
    to: customerEmail,
    subject: `Order Confirmation - ${String(orderNumber).slice(0, 64)}`,
    html,
  });

  return new Response(JSON.stringify({ sent }), { status: 200 });
};

export const sendDownloadReady = async (ctx: ActionCtx, request: Request): Promise<Response> => {
  const authError = requireEmailAuth(request);
  if (authError) return authError;

  const body = await request.json();
  const { customerEmail, customerName, orderNumber, downloadUrl, productName } = body;

  const html = baseTemplate(`
    <h2>Payment Approved — Your Download is Ready!</h2>
    <p>Hi ${escapeHtml(customerName)},</p>
    <p>Great news! Your payment has been approved and your purchase is ready to download.</p>

    <div class="order-box">
      <h3 style="margin: 0 0 12px 0; color: #0b2545;">Invoice</h3>
      <p style="margin: 0 0 4px 0;"><strong>Order:</strong> ${escapeHtml(orderNumber)}</p>
      <p style="margin: 0 0 4px 0;"><strong>Date:</strong> ${new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" })}</p>
      <p style="margin: 0 0 12px 0;"><strong>Status:</strong> <span style="color: #16a34a; font-weight: 600;">Paid</span></p>
      <div style="border-top: 1px solid #E2E7EE; padding-top: 12px;">
        <p style="margin: 0;"><strong>Product(s):</strong> ${escapeHtml(productName)}</p>
      </div>
    </div>

    <a href="${escapeUrl(downloadUrl)}" class="button">Download Your File</a>

    <p><strong>Note:</strong> This download link will expire in 7 days. Please save the file to your computer after downloading.</p>
    <p>You can also access your downloads anytime from your account:</p>
    <a href="${SITE_URL}/account/downloads" class="button">View All Downloads</a>

    <p style="font-size: 13px; color: #5D6B7E; margin-top: 20px;">
      Please keep this email for your records. If you have any questions about your order, reply to this email or contact us at <a href="mailto:info@trueworksgroup.com">info@trueworksgroup.com</a>.
    </p>
  `);

  const sent = await sendEmail({
    to: customerEmail,
    subject: `Payment Approved — Download Ready (${String(orderNumber).slice(0, 64)})`,
    html,
  });

  return new Response(JSON.stringify({ sent }), { status: 200 });
};

export const sendPaymentFailed = async (ctx: ActionCtx, request: Request): Promise<Response> => {
  const authError = requireEmailAuth(request);
  if (authError) return authError;

  const body = await request.json();
  const { customerEmail, customerName, orderNumber, amount } = body;

  const html = baseTemplate(`
    <h2>Payment Failed</h2>
    <p>Hi ${escapeHtml(customerName)},</p>
    <p>We were unable to process your payment of <strong>$${Number(amount).toFixed(2)}</strong> for order <strong>${escapeHtml(orderNumber)}</strong>.</p>
    <p>This can happen if:</p>
    <ul>
      <li>You cancelled the payment prompt</li>
      <li>Insufficient funds</li>
      <li>Network timeout</li>
    </ul>
    <p>No worries — you can try again:</p>
    <a href="${SITE_URL}/store" class="button">Try Again</a>
    <p>If you continue to experience issues, please contact us at info@trueworksgroup.com</p>
  `);

  const sent = await sendEmail({
    to: customerEmail,
    subject: `Payment Failed - ${String(orderNumber).slice(0, 64)}`,
    html,
  });

  return new Response(JSON.stringify({ sent }), { status: 200 });
};

export const sendRefundConfirmation = async (ctx: ActionCtx, request: Request): Promise<Response> => {
  const authError = requireEmailAuth(request);
  if (authError) return authError;

  const body = await request.json();
  const { customerEmail, customerName, orderNumber, amount, reason } = body;

  const html = baseTemplate(`
    <h2>Refund Processed</h2>
    <p>Hi ${escapeHtml(customerName)},</p>
    <p>Your refund of <strong>$${Number(amount).toFixed(2)}</strong> for order <strong>${escapeHtml(orderNumber)}</strong> has been processed.</p>
    ${reason ? `<p><strong>Reason:</strong> ${escapeHtml(reason)}</p>` : ""}
    <p>The refund will appear on your statement within 5-10 business days.</p>
    <p>If you have any questions, please contact us at info@trueworksgroup.com</p>
  `);

  const sent = await sendEmail({
    to: customerEmail,
    subject: `Refund Processed - ${String(orderNumber).slice(0, 64)}`,
    html,
  });

  return new Response(JSON.stringify({ sent }), { status: 200 });
};

/**
 * Send a branded reply to a customer who submitted the contact form. The
 * reply quotes the original message and is sent from the same Resend
 * account as the rest of TrueWorks transactional email so the customer's
 * mail client threads the conversation correctly.
 */
export const sendSupportReply = async (ctx: ActionCtx, request: Request): Promise<Response> => {
  const authError = requireEmailAuth(request);
  if (authError) return authError;

  const body = await request.json();
  const {
    customerEmail,
    customerName,
    originalMessage,
    originalSubject,
    originalCreatedAt,
    replySubject,
    replyBody,
    agentName,
  } = body ?? {};

  if (!customerEmail || !replyBody || typeof customerEmail !== "string" || typeof replyBody !== "string") {
    return new Response(
      JSON.stringify({ error: "customerEmail and replyBody are required" }),
      { status: 400, headers: { "Content-Type": "application/json" } },
    );
  }

  const name = escapeHtml(customerName ?? "");
  const email = String(customerEmail).trim().slice(0, 200);
  const subject = String(replySubject ?? originalSubject ?? "Re: Your message to TrueWorks")
    .trim()
    .slice(0, 200);
  const safeSubject = /^re:/i.test(subject) ? subject : `Re: ${subject}`;
  const originalDate = originalCreatedAt
    ? new Date(Number(originalCreatedAt)).toLocaleString("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : null;

  const replyHtml = escapeHtml(replyBody)
    .replace(/\n{2,}/g, "</p><p>")
    .replace(/\n/g, "<br/>");
  const originalQuote = escapeHtml(originalMessage ?? "").replace(/\n/g, "<br/>");

  const agent = escapeHtml(agentName ?? "The TrueWorks Team");

  const html = baseTemplate(`
    <p style="margin:0 0 16px 0;font-size:15px;">Hi ${name || "there"},</p>
    <p style="margin:0 0 16px 0;font-size:15px;">${agent} here from TrueWorks. Thanks for reaching out — here's our response to your message.</p>
    <div class="order-box" style="border-left:3px solid #B8860B;background:#FAFBFD;">
      <p style="margin:0 0 8px 0;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#5D6B7E;font-weight:600;">Our reply</p>
      <div style="font-size:15px;line-height:1.7;color:#1F2937;">${replyHtml}</div>
    </div>
    ${
      originalMessage
        ? `
    <div style="margin:24px 0 8px 0;padding:16px;border-radius:8px;background:#F4F6FA;border:1px solid #E2E7EE;">
      <p style="margin:0 0 8px 0;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#5D6B7E;font-weight:600;">Your original message${originalDate ? ` · ${escapeHtml(originalDate)}` : ""}</p>
      ${originalSubject ? `<p style="margin:0 0 6px 0;font-size:13px;font-weight:600;color:#0b2545;">${escapeHtml(String(originalSubject))}</p>` : ""}
      <div style="font-size:14px;line-height:1.6;color:#2A3548;white-space:normal;">${originalQuote}</div>
    </div>
    `
        : ""
    }
    <p style="margin:24px 0 0 0;font-size:14px;">If you have anything else to add, simply <strong>reply to this email</strong> and it'll come straight back to our team.</p>
    <a href="${SITE_URL}/contact" class="button">Visit our Help Center</a>
  `);

  const sent = await sendEmail({
    to: email,
    subject: safeSubject,
    html,
  });

  return new Response(JSON.stringify({ sent, subject: safeSubject }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
};

/**
 * Public action used by the admin Support page: send a branded reply to a
 * customer who submitted the contact form. Returns whether the send
 * succeeded and the final subject line used (so the UI can show it).
 *
 * The reply template quotes the customer's original message and uses the
 * same navy/gold branding as every other TrueWorks transactional email.
 */
export const sendSupportReplyAction = action({
  args: {
    contactMessageId: v.id("contactMessages"),
    customerEmail: v.string(),
    customerName: v.optional(v.string()),
    originalMessage: v.optional(v.string()),
    originalSubject: v.optional(v.string()),
    originalCreatedAt: v.optional(v.number()),
    replySubject: v.optional(v.string()),
    replyBody: v.string(),
    agentName: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await ctx.runQuery(api.users.current, {});
    if (!user || !["superadmin", "owner", "admin"].includes(user.role)) {
      throw new Error("Forbidden");
    }
    const email = String(args.customerEmail).trim();
    if (!email) {
      return { sent: false, error: "Recipient email is required" };
    }
    const body = String(args.replyBody ?? "").trim();
    if (!body) {
      return { sent: false, error: "Reply body cannot be empty" };
    }
    if (!RESEND_API_KEY || RESEND_API_KEY === "re_your_api_key_here") {
      return {
        sent: false,
        error: "Resend is not configured. Set RESEND_API_KEY to enable support replies.",
      };
    }

    const name = escapeHtml(args.customerName ?? "");
    const subject = String(
      args.replySubject ?? args.originalSubject ?? "Re: Your message to TrueWorks",
    )
      .trim()
      .slice(0, 200);
    const safeSubject = /^re:/i.test(subject) ? subject : `Re: ${subject}`;
    const originalDate = args.originalCreatedAt
      ? new Date(args.originalCreatedAt).toLocaleString("en-US", {
          dateStyle: "medium",
          timeStyle: "short",
        })
      : null;

    const replyHtml = escapeHtml(body).replace(/\n{2,}/g, "</p><p>").replace(/\n/g, "<br/>");
    const originalQuote = escapeHtml(args.originalMessage ?? "").replace(/\n/g, "<br/>");
    const agent = escapeHtml(args.agentName ?? "The TrueWorks Team");

    const html = baseTemplate(`
      <p style="margin:0 0 16px 0;font-size:15px;">Hi ${name || "there"},</p>
      <p style="margin:0 0 16px 0;font-size:15px;">${agent} here from TrueWorks. Thanks for reaching out — here's our response to your message.</p>
      <div class="order-box" style="border-left:3px solid #B8860B;background:#FAFBFD;">
        <p style="margin:0 0 8px 0;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#5D6B7E;font-weight:600;">Our reply</p>
        <div style="font-size:15px;line-height:1.7;color:#1F2937;">${replyHtml}</div>
      </div>
      ${
        args.originalMessage
          ? `
      <div style="margin:24px 0 8px 0;padding:16px;border-radius:8px;background:#F4F6FA;border:1px solid #E2E7EE;">
        <p style="margin:0 0 8px 0;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#5D6B7E;font-weight:600;">Your original message${originalDate ? ` · ${escapeHtml(originalDate)}` : ""}</p>
        ${args.originalSubject ? `<p style="margin:0 0 6px 0;font-size:13px;font-weight:600;color:#0b2545;">${escapeHtml(String(args.originalSubject))}</p>` : ""}
        <div style="font-size:14px;line-height:1.6;color:#2A3548;white-space:normal;">${originalQuote}</div>
      </div>
      `
          : ""
      }
      <p style="margin:24px 0 0 0;font-size:14px;">If you have anything else to add, simply <strong>reply to this email</strong> and it'll come straight back to our team.</p>
      <a href="${SITE_URL}/contact" class="button">Visit our Help Center</a>
    `);

    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: EMAIL_FROM,
          reply_to: REPLY_TO,
          to: [email],
          subject: safeSubject,
          html,
        }),
      });
      if (!response.ok) {
        const text = await response.text().catch(() => "");
        return {
          sent: false,
          error: `Resend returned ${response.status}: ${text.slice(0, 300)}`,
          subject: safeSubject,
        };
      }
      return { sent: true, subject: safeSubject };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      return { sent: false, error: `Failed to send: ${msg}`, subject: safeSubject };
    }
  },
});

export const handleWelcomeEmailHttp = async (ctx: ActionCtx, request: Request): Promise<Response> => {
  const authError = requireEmailAuth(request);
  if (authError) return authError;

  const body = await request.json();
  const { customerEmail, customerName } = body;

  const html = baseTemplate(`
    <h2>Welcome to TrueWorks!</h2>
    <p>Hi ${escapeHtml(customerName)},</p>
    <p>Welcome to TrueWorks — your trusted source for premium business templates and systems built for Global organizations.</p>
    <p>Here's what you can do:</p>
    <ul>
      <li>Browse our collection of Excel templates, dashboards, and financial models</li>
      <li>Purchase and download instantly</li>
      <li>Access your downloads anytime from your account</li>
    </ul>
    <a href="${SITE_URL}/store" class="button">Explore the Store</a>
    <p>Need help? Reply to this email or visit our <a href="${SITE_URL}/faq">FAQ</a>.</p>
  `);

  const sent = await sendEmail({
    to: customerEmail,
    subject: "Welcome to TrueWorks!",
    html,
  });

  return new Response(JSON.stringify({ sent }), { status: 200 });
};

export const handleVerificationEmailHttp = async (ctx: ActionCtx, request: Request): Promise<Response> => {
  const authError = requireEmailAuth(request);
  if (authError) return authError;

  const body = await request.json();
  const { to, name, token } = body;

  const verifyUrl = `${SITE_URL}/verify-email?token=${encodeURIComponent(token)}`;
  const html = baseTemplate(`
    <h2>Verify Your Email</h2>
    <p>Hi ${escapeHtml(name ?? "")},</p>
    <p>Thanks for signing up for TrueWorks! Please verify your email address to activate your account.</p>
    <a href="${escapeUrl(verifyUrl)}" class="button">Verify Email</a>
    <p style="font-size: 13px; color: #5D6B7E; margin-top: 20px;">
      This link expires in 24 hours. If you did not create an account, you can safely ignore this email.
    </p>
  `);

  const sent = await sendEmail({
    to,
    subject: "Verify your TrueWorks account",
    html,
  });

  return new Response(JSON.stringify({ sent }), { status: 200 });
};

export const handlePasswordResetEmailHttp = async (ctx: ActionCtx, request: Request): Promise<Response> => {
  const authError = requireEmailAuth(request);
  if (authError) return authError;

  const body = await request.json();
  const { to, name, token } = body;

  const resetUrl = `${SITE_URL}/reset-password?token=${encodeURIComponent(token)}`;
  const html = baseTemplate(`
    <h2>Reset Your Password</h2>
    <p>Hi ${escapeHtml(name ?? "")},</p>
    <p>We received a request to reset your TrueWorks password. Click the button below to choose a new one.</p>
    <a href="${escapeUrl(resetUrl)}" class="button">Reset Password</a>
    <p style="font-size: 13px; color: #5D6B7E; margin-top: 20px;">
      This link expires in 1 hour. If you did not request a reset, you can safely ignore this email.
    </p>
  `);

  const sent = await sendEmail({
    to,
    subject: "Reset your TrueWorks password",
    html,
  });

  return new Response(JSON.stringify({ sent }), { status: 200 });
};

export const handleSecurityNotificationHttp = async (ctx: ActionCtx, request: Request): Promise<Response> => {
  const authError = requireEmailAuth(request);
  if (authError) return authError;

  const body = await request.json();
  const { to, name, event, detail } = body;

  const html = baseTemplate(`
    <h2>${escapeHtml(event)}</h2>
    <p>Hi ${escapeHtml(name ?? "")},</p>
    <p>${escapeHtml(detail ?? "A security event occurred on your account.")}</p>
    <p>If this was you, no further action is needed. If you did not perform this action, please reset your password immediately and contact support at info@trueworksgroup.com.</p>
  `);

  const sent = await sendEmail({
    to,
    subject: `${event} — TrueWorks`,
    html,
  });

  return new Response(JSON.stringify({ sent }), { status: 200 });
};

export const sendSubscriberWelcome = internalAction({
  args: {
    subscriberEmail: v.string(),
    subscriberName: v.optional(v.string()),
  },
  handler: async (_ctx, args) => {
    const greeting = args.subscriberName
      ? `Hi ${escapeHtml(args.subscriberName)},`
      : "Hi there,";

    const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body { font-family: 'Segoe UI', 'Segoe UI Variable', 'Noto Sans', Arial, sans-serif; margin: 0; padding: 0; background: #F4F6FA; }
    .container { max-width: 600px; margin: 0 auto; background: #ffffff; }
    .banner { background: linear-gradient(135deg, #0b2545 0%, #13315c 50%, #0b2545 100%); padding: 40px 32px; text-align: center; position: relative; overflow: hidden; }
    .banner::before { content: ''; position: absolute; top: -50%; left: -50%; width: 200%; height: 200%; background: radial-gradient(circle, rgba(201,162,39,0.08) 0%, transparent 60%); }
    .banner h1 { color: #ffffff; font-size: 28px; margin: 0 0 4px 0; font-weight: 700; letter-spacing: -0.5px; }
    .banner .accent { color: #B8860B; }
    .banner p { color: rgba(255,255,255,0.7); font-size: 14px; margin: 0; }
    .gold-bar { height: 3px; background: linear-gradient(90deg, #B8860B, #E8C547, #B8860B); }
    .content { padding: 36px 32px; color: #2A3548; line-height: 1.7; }
    .content h2 { color: #0b2545; font-size: 22px; margin: 0 0 16px 0; }
    .content p { margin: 0 0 16px 0; font-size: 15px; }
    .benefits { background: #F4F6FA; border: 1px solid #E2E7EE; border-radius: 12px; padding: 24px; margin: 24px 0; }
    .benefits h3 { color: #0b2545; font-size: 16px; margin: 0 0 16px 0; }
    .benefit-item { display: flex; align-items: flex-start; gap: 12px; margin-bottom: 14px; }
    .benefit-icon { width: 32px; height: 32px; background: linear-gradient(135deg, #B8860B, #E8C547); border-radius: 8px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .benefit-icon span { color: #0b2545; font-size: 16px; }
    .benefit-text { font-size: 14px; color: #2A3548; }
    .benefit-text strong { color: #0b2545; }
    .button { display: inline-block; background: #B8860B; color: #0b2545; padding: 14px 32px; text-decoration: none; border-radius: 8px; font-weight: 700; font-size: 15px; margin: 8px 0; letter-spacing: 0.3px; }
    .button:hover { background: #A07508; }
    .divider { height: 1px; background: #E2E7EE; margin: 24px 0; }
    .footer { padding: 28px 32px; background: #0b2545; text-align: center; }
    .footer p { color: rgba(255,255,255,0.6); font-size: 12px; margin: 0 0 8px 0; }
    .footer a { color: #B8860B; text-decoration: none; }
    .footer .brand { color: #ffffff; font-size: 14px; font-weight: 600; margin-bottom: 12px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="banner">
      <div style="margin-bottom: 16px;">${brandLogo("dark", 220)}</div>
      <h1>Welcome to <span class="accent">TrueWorks</span></h1>
      <p>You're now part of our newsletter community</p>
    </div>
    <div class="gold-bar"></div>
    <div class="content">
      <h2>You're In! 🎉</h2>
      <p>${greeting}</p>
      <p>Thank you for subscribing to the TrueWorks newsletter. You've just unlocked access to exclusive insights, industry trends, and premium resources designed to help your organization operate smarter and grow faster.</p>

      <div class="benefits">
        <h3>Here's What You'll Receive:</h3>
        <div class="benefit-item">
          <div class="benefit-icon"><span>📊</span></div>
          <div class="benefit-text"><strong>Industry Insights</strong> — Deep dives into operational excellence, financial modeling, and business intelligence trends.</div>
        </div>
        <div class="benefit-item">
          <div class="benefit-icon"><span>🎁</span></div>
          <div class="benefit-text"><strong>Exclusive Resources</strong> — Free templates, dashboards, and guides before they hit the store.</div>
        </div>
        <div class="benefit-item">
          <div class="benefit-icon"><span>💡</span></div>
          <div class="benefit-text"><strong>Expert Tips</strong> — Practical advice from our team on optimizing your business operations.</div>
        </div>
        <div class="benefit-item">
          <div class="benefit-icon"><span>🏷️</span></div>
          <div class="benefit-text"><strong>Subscriber-Only Deals</strong> — Special discounts and early access to new product launches.</div>
        </div>
      </div>

      <p>In the meantime, why not explore what we have to offer?</p>

      <div style="text-align: center; margin: 28px 0;">
        <a href="${SITE_URL}/store" class="button">Browse the Store →</a>
      </div>

      <div class="divider"></div>

      <p style="font-size: 13px; color: #5D6B7E; margin: 0;">
         We respect your inbox. You'll receive newsletters no more than twice a month. If you ever want to unsubscribe, click the link at the bottom of any newsletter email or email us at <a href="mailto:info@trueworksgroup.com" style="color: #B8860B;">info@trueworksgroup.com</a>.
      </p>
    </div>
    <div class="footer">
      ${brandContactLine()}
      <p>Premium Business Operating Systems</p>
      <p>Kampala, Uganda · <a href="${SITE_URL}">trueworksgroup.com</a></p>
      <p>© ${new Date().getFullYear()} TrueWorks Ventures. All rights reserved.</p>
    </div>
  </div>
</body>
</html>`;

    const sent = await sendEmail({
      to: args.subscriberEmail,
      subject: "Welcome to TrueWorks — You're In! 🎉",
      html,
    });

    return { sent };
  },
});

export const sendRefundEmail = internalAction({
  args: {
    to: v.string(),
    customerName: v.string(),
    orderNumber: v.string(),
    amount: v.number(),
    reason: v.optional(v.string()),
    type: v.union(v.literal("processed"), v.literal("rejected")),
  },
  handler: async (_ctx, args) => {
    if (args.type === "rejected") {
      const html = baseTemplate(`
        <h2>Refund Request Declined</h2>
        <p>Hi ${escapeHtml(args.customerName)},</p>
        <p>We're sorry, but your refund request for order <strong>${escapeHtml(args.orderNumber)}</strong> was not approved.</p>
        ${args.reason ? `<p><strong>Reason provided:</strong> ${escapeHtml(args.reason)}</p>` : ""}
        <p>If you have any questions about this decision, please contact us at info@trueworksgroup.com and we'd be happy to help.</p>
      `);
      const sent = await sendEmail({
        to: args.to,
        subject: `Refund Request Update - ${String(args.orderNumber).slice(0, 64)}`,
        html,
      });
      return { sent };
    }

    const html = baseTemplate(`
      <h2>Refund Processed</h2>
      <p>Hi ${escapeHtml(args.customerName)},</p>
      <p>Your refund of <strong>$${Number(args.amount).toFixed(2)}</strong> for order <strong>${escapeHtml(args.orderNumber)}</strong> has been processed.</p>
      ${args.reason ? `<p><strong>Reason:</strong> ${escapeHtml(args.reason)}</p>` : ""}
      <p>The refund will appear on your statement within 5-10 business days.</p>
      <p>If you have any questions, please contact us at info@trueworksgroup.com</p>
    `);

    const sent = await sendEmail({
      to: args.to,
      subject: `Refund Processed - ${String(args.orderNumber).slice(0, 64)}`,
      html,
    });
    return { sent };
  },
});

interface ActiveSubscriber {
  _id: Id<"subscribers">;
  email: string;
  name?: string;
}

interface CampaignDoc {
  _id: Id<"campaigns">;
  content?: string;
  subject?: string;
  status?: string;
  sentCount?: number;
}

/**
 * Build per-recipient campaign HTML: injects a tracking pixel, rewrites anchor
 * links through the click-tracking redirect, and substitutes subscriber vars.
 * Returns a plain HTML fragment wrapped in the shared base template.
 */
function buildCampaignHtml(
  campaign: CampaignDoc,
  subscriber: ActiveSubscriber,
  trackingBase: string
): string {
  let content = String(campaign.content ?? "");

  // Personalization for newsletter recipients.
  const subscriberName = escapeHtml(subscriber.name ?? "");
  content = content
    .replace(/\{\{subscriberName\}\}/g, subscriberName)
    .replace(/\{\{name\}\}/g, subscriberName);

  if (trackingBase) {
    const c = encodeURIComponent(campaign._id as unknown as string);
    const s = encodeURIComponent(subscriber._id as unknown as string);
    // Redirect links through the click tracker (double or single-quoted hrefs).
    content = content.replace(
      /<a([^>]*?)\s+href=(["'])(https?:\/\/[^"']+)\2/gi,
      (_match: string, attrs: string, _q: string, href: string) =>
        `<a${attrs} href="${trackingBase}/email/track-click?c=${c}&s=${s}&u=${encodeURIComponent(href)}"`
    );
    // Invisible tracking pixel for open rate.
    content += `<img src="${trackingBase}/email/track-open?c=${c}&s=${s}" alt="" width="1" height="1" style="display:none" />`;
  }

  return baseTemplate(content);
}

export const sendCampaignEmails = internalAction({
  args: {
    campaignId: v.id("campaigns"),
  },
  handler: async (ctx, args) => {
    const campaign = await ctx.runQuery(internal.campaigns.getInternal, { id: args.campaignId });
    if (!campaign) return { sent: 0, failed: 0 };

    const active = await ctx.runQuery(internal.subscribers.listActive, {});
    if (active.length === 0) {
      await ctx.runMutation(internal.campaigns.markSentInternal, {
        id: args.campaignId,
        sentCount: 0,
      });
      return { sent: 0, failed: 0 };
    }

    // Tracking endpoints are served from the Convex HTTP site URL.
    const trackingBase = (
      process.env.CONVEX_SITE_URL ??
      process.env.NEXT_PUBLIC_CONVEX_SITE_URL ??
      ""
    ).replace(/\/$/, "");

    let sent = 0;
    let failed = 0;

    // Send in batches of 50 to avoid Resend rate limits.
    for (let i = 0; i < active.length; i += 50) {
      const batch = active.slice(i, i + 50);
      const results = await Promise.allSettled(
        batch.map((sub: ActiveSubscriber) =>
          sendEmail({
            to: sub.email,
            subject: String(campaign.subject ?? "").slice(0, 128),
            html: buildCampaignHtml(campaign, sub, trackingBase),
          })
        )
      );
      for (const r of results) {
        if (r.status === "fulfilled" && r.value) sent++;
        else failed++;
      }
    }

    // Update campaign record
    await ctx.runMutation(internal.campaigns.markSentInternal, {
      id: args.campaignId,
      sentCount: sent,
    });

    return { sent, failed };
  },
});

/** Minimal base64 decode for the tracking pixel (no Buffer dependency). */
function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const TRANSPARENT_GIF = base64ToBytes(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
);

/**
 * HTTP: 1x1 transparent pixel that records a campaign open (deduped per
 * subscriber) and always answers with a valid GIF so tracking is invisible.
 */
export const trackOpen = async (ctx: ActionCtx, request: Request): Promise<Response> => {
  const url = new URL(request.url);
  const campaignId = url.searchParams.get("c") ?? "";
  const subscriberId = url.searchParams.get("s") ?? "";
  if (campaignId && subscriberId) {
    try {
      await ctx.runMutation(internal.campaigns.recordOpen, {
        campaignId: campaignId as Id<"campaigns">,
        subscriberId: subscriberId as Id<"subscribers">,
      });
    } catch {
      // Tracking must never break the email render or request.
    }
  }
  return new Response(new Uint8Array(TRANSPARENT_GIF), {
    status: 200,
    headers: {
      "Content-Type": "image/gif",
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
};

/**
 * HTTP: records a campaign click (deduped per subscriber) and redirects the
 * user to the original destination link.
 */
export const trackClick = async (ctx: ActionCtx, request: Request): Promise<Response> => {
  const url = new URL(request.url);
  const campaignId = url.searchParams.get("c") ?? "";
  const subscriberId = url.searchParams.get("s") ?? "";
  const target = url.searchParams.get("u") ?? "";
  if (campaignId && subscriberId) {
    try {
      await ctx.runMutation(internal.campaigns.recordClick, {
        campaignId: campaignId as Id<"campaigns">,
        subscriberId: subscriberId as Id<"subscribers">,
      });
    } catch {
      // Tracking must never break the redirect.
    }
  }
  // SECURITY: never act as an open redirect. Only follow a target that is on
  // our own site, or that appears verbatim as a link in the admin-authored
  // content of the campaign being tracked. Anything else lands on the homepage.
  const location = await resolveTrackedClickTarget(ctx, campaignId, target);
  return new Response(null, { status: 302, headers: { Location: location } });
};

async function resolveTrackedClickTarget(
  ctx: ActionCtx,
  campaignId: string,
  target: string
): Promise<string> {
  const fallback = SITE_URL;
  if (!/^https?:\/\//i.test(target)) return fallback;

  let parsed: URL;
  try {
    parsed = new URL(target);
  } catch {
    return fallback;
  }
  try {
    if (parsed.origin === new URL(SITE_URL).origin) return parsed.toString();
  } catch {
    // Misconfigured SITE_URL — fall through to the campaign check.
  }

  if (!campaignId) return fallback;
  try {
    const campaign = await ctx.runQuery(internal.campaigns.getInternal, {
      id: campaignId as Id<"campaigns">,
    });
    if (campaign && String(campaign.content ?? "").includes(target)) return target;
  } catch {
    // Invalid campaign id — treat as untrusted.
  }
  return fallback;
}

export const sendNewsletter = async (ctx: ActionCtx, request: Request): Promise<Response> => {
  const authError = requireEmailAuth(request);
  if (authError) return authError;

  const body = await request.json();
  const { subscriberEmail, subject, content } = body;

  // content is admin-authored HTML (sent only from the admin dashboard
  // via an authenticated internal call) — do not escape it.
  const html = baseTemplate(String(content ?? ""));

  const sent = await sendEmail({
    to: subscriberEmail,
    subject: String(subject ?? "").slice(0, 128),
    html,
  });

  return new Response(JSON.stringify({ sent }), { status: 200 });
};

const ROLE_LABELS: Record<string, string> = {
  admin: "Administrator",
  editor: "Editor",
  viewer: "Viewer",
};

export const sendTeamInvitation = internalAction({
  args: {
    to: v.string(),
    role: v.union(v.literal("admin"), v.literal("editor"), v.literal("viewer")),
    invitedBy: v.string(),
    invitationId: v.string(),
  },
  handler: async (_ctx, args) => {
    const signupUrl = `${SITE_URL}/sign-up`;
    const expiryDate = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });

    const html = baseTemplate(`
      <h2>You've Been Invited to the TrueWorks Team</h2>
      <p>Hi there,</p>
      <p><strong>${escapeHtml(args.invitedBy)}</strong> has invited you to join the TrueWorks admin team as an <strong>${escapeHtml(ROLE_LABELS[args.role] ?? args.role)}</strong>.</p>

      <div style="background: #F4F6FA; border: 1px solid #E2E7EE; border-radius: 8px; padding: 20px; margin: 20px 0;">
        <p style="margin: 0 0 8px 0;"><strong>Your Role:</strong> ${escapeHtml(ROLE_LABELS[args.role] ?? args.role)}</p>
        <p style="margin: 0 0 8px 0;"><strong>Invited By:</strong> ${escapeHtml(args.invitedBy)}</p>
        <p style="margin: 0;"><strong>Expires:</strong> ${expiryDate}</p>
      </div>

      <p>As an <strong>${escapeHtml(ROLE_LABELS[args.role] ?? args.role)}</strong>, you will be able to:</p>
      <ul>
        ${args.role === "admin"
          ? "<li>Manage products, orders, customers, and content</li><li>View analytics and reports</li><li>Manage team members and settings</li>"
          : args.role === "editor"
          ? "<li>Create and edit products, content, and resources</li><li>Manage orders and customer communications</li><li>View analytics and reports</li>"
          : "<li>View the admin dashboard and analytics</li><li>View products, orders, and customer data</li>"}
      </ul>

      <p>To accept this invitation and create your account, click the button below:</p>

      <a href="${escapeUrl(signupUrl)}" class="button">Accept Invitation & Sign Up</a>

      <p style="font-size: 13px; color: #5D6B7E; margin-top: 20px;">
        This invitation expires on <strong>${expiryDate}</strong>. If you did not expect this invitation, you can safely ignore this email.
      </p>

      <p>If you have any questions, reply to this email or contact us at <a href="mailto:info@trueworksgroup.com">info@trueworksgroup.com</a>.</p>
    `);

    const sent = await sendEmail({
      to: args.to,
      subject: `You've Been Invited to Join TrueWorks as ${ROLE_LABELS[args.role] ?? args.role}`,
      html,
    });

    return { sent };
  },
});

// ======================== IAM internal email actions ========================
// Called via ctx.scheduler.runAfter(0, internal.email.sendVerificationEmail, …)
// from convex/iam.ts. These bypass the HTTP /email/* secret gate because they
// run inside the trusted Convex runtime.

export const sendVerificationEmail = internalAction({
  args: { to: v.string(), name: v.optional(v.string()), token: v.string() },
  handler: async (_ctx, args) => {
    const verifyUrl = `${SITE_URL}/verify-email?token=${encodeURIComponent(args.token)}`;
    const html = baseTemplate(`
      <h2>Verify Your Email</h2>
      <p>Hi ${escapeHtml(args.name ?? "")},</p>
      <p>Thanks for signing up for TrueWorks! Please verify your email address to activate your account.</p>
      <a href="${escapeUrl(verifyUrl)}" class="button">Verify Email</a>
      <p style="font-size: 13px; color: #5D6B7E; margin-top: 20px;">
        This link expires in 24 hours. If you did not create an account, you can safely ignore this email.
      </p>
    `);
    const sent = await sendEmail({ to: args.to, subject: "Verify your TrueWorks account", html });
    return { sent };
  },
});

export const sendPasswordResetEmail = internalAction({
  args: { to: v.string(), name: v.optional(v.string()), token: v.string() },
  handler: async (_ctx, args) => {
    const resetUrl = `${SITE_URL}/reset-password?token=${encodeURIComponent(args.token)}`;
    const html = baseTemplate(`
      <h2>Reset Your Password</h2>
      <p>Hi ${escapeHtml(args.name ?? "")},</p>
      <p>We received a request to reset your TrueWorks password. Click the button below to choose a new one.</p>
      <a href="${escapeUrl(resetUrl)}" class="button">Reset Password</a>
      <p style="font-size: 13px; color: #5D6B7E; margin-top: 20px;">
        This link expires in 1 hour. If you did not request a reset, you can safely ignore this email.
      </p>
    `);
    const sent = await sendEmail({ to: args.to, subject: "Reset your TrueWorks password", html });
    return { sent };
  },
});

export const sendSecurityNotification = internalAction({
  args: { to: v.string(), name: v.optional(v.string()), event: v.string(), detail: v.optional(v.string()) },
  handler: async (_ctx, args) => {
    const html = baseTemplate(`
      <h2>${escapeHtml(args.event)}</h2>
      <p>Hi ${escapeHtml(args.name ?? "")},</p>
      <p>${escapeHtml(args.detail ?? "A security event occurred on your account.")}</p>
      <p>If this was you, no further action is needed. If you did not perform this action, please reset your password immediately and contact support at info@trueworksgroup.com.</p>
    `);
    const sent = await sendEmail({ to: args.to, subject: `${args.event} — TrueWorks`, html });
    return { sent };
  },
});

export const sendIamWelcomeEmail = internalAction({
  args: { to: v.string(), name: v.optional(v.string()) },
  handler: async (_ctx, args) => {
    const html = baseTemplate(`
      <h2>Welcome to TrueWorks!</h2>
      <p>Hi ${escapeHtml(args.name ?? "")},</p>
      <p>Welcome to TrueWorks — your trusted source for premium business templates and systems built for Global organizations.</p>
      <a href="${SITE_URL}/store" class="button">Explore the Store</a>
    `);
    const sent = await sendEmail({ to: args.to, subject: "Welcome to TrueWorks!", html });
    return { sent };
  },
});

export const sendLoginCodeEmail = internalAction({
  args: { to: v.string(), name: v.optional(v.string()), code: v.string() },
  handler: async (_ctx, args) => {
    const html = baseTemplate(`
      <h2>Your Sign-In Verification Code</h2>
      <p>Hi ${escapeHtml(args.name ?? "")},</p>
      <p>Enter the following 6-digit code to complete your sign-in to TrueWorks:</p>
      <div style="text-align: center; margin: 28px 0;">
        <div style="display: inline-block; font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #0B2545; background: #FAFBFC; padding: 16px 32px; border-radius: 8px; border: 2px solid #B8860B;">${escapeHtml(args.code)}</div>
      </div>
      <p style="font-size: 13px; color: #5D6B7E;">This code expires in 10 minutes. If you did not request this code, please secure your account immediately.</p>
    `);
    const sent = await sendEmail({ to: args.to, subject: "Your TrueWorks sign-in code", html });
    return { sent };
  },
});
