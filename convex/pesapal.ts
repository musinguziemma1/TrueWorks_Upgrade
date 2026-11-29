import { internalQuery, internalMutation, ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import {
  convertSettlementAmount,
  normalizeCurrencyCode,
  parseSettlementAmount,
  resolveSettlementCurrency,
  toMinorUnits,
} from "./lib/pesapalCurrency";

const PESAPAL_CONSUMER_KEY = process.env.PESAPAL_CONSUMER_KEY ?? "";
const PESAPAL_CONSUMER_SECRET = process.env.PESAPAL_CONSUMER_SECRET ?? "";
const PESAPAL_BASE_URL = process.env.PESAPAL_BASE_URL ?? "https://pay.pesapal.com/v3/api";
const PESAPAL_TOKEN_URL = process.env.PESAPAL_TOKEN_URL ?? `${PESAPAL_BASE_URL}/Auth/RequestToken`;
const PESAPAL_SUBMIT_URL = process.env.PESAPAL_SUBMIT_URL ?? `${PESAPAL_BASE_URL}/Transactions/SubmitOrderRequest`;
const PESAPAL_IPN_REGISTER_URL =
  process.env.PESAPAL_IPN_REGISTER_URL ?? `${PESAPAL_BASE_URL}/URLSetup/RegisterIPN`;
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
const CONVEX_SITE_URL = process.env.CONVEX_SITE_URL ?? process.env.NEXT_PUBLIC_CONVEX_SITE_URL ?? "";
const EMAIL_API_SECRET = process.env.EMAIL_API_SECRET ?? "";

const TOKEN_TTL = 4 * 60 * 1000; // Pesapal tokens are valid for ~5 minutes

// Pesapal's billing_address.country_code requires ISO 3166-1 alpha-2. Orders
// store the full country name (from the checkout form or geo lookup), so map
// the names we can produce back to alpha-2 codes. Unknown countries fall back
// to "UG" so initiation never fails on this field.
const COUNTRY_NAME_TO_ALPHA2: Record<string, string> = {
  Uganda: "UG", Kenya: "KE", Tanzania: "TZ", Rwanda: "RW", Burundi: "BI",
  "South Sudan": "SS", Nigeria: "NG", Ghana: "GH", "South Africa": "ZA",
  Egypt: "EG", Ethiopia: "ET", Morocco: "MA", "United States": "US",
  "United Kingdom": "GB", Canada: "CA", Australia: "AU", Germany: "DE",
  France: "FR", Netherlands: "NL", Sweden: "SE", Norway: "NO", Denmark: "DK",
  Finland: "FI", Switzerland: "CH", Belgium: "BE", Austria: "AT",
  Ireland: "IE", Portugal: "PT", Spain: "ES", Italy: "IT", Poland: "PL",
  "Czech Republic": "CZ", India: "IN", "United Arab Emirates": "AE",
  "Saudi Arabia": "SA", China: "CN", Japan: "JP", Singapore: "SG",
  Malaysia: "MY", Brazil: "BR", Mexico: "MX",
};

function toCountryCode(country: string | undefined): string {
  if (!country) return "UG";
  return COUNTRY_NAME_TO_ALPHA2[country] ?? "UG";
}

/** Access-token settings keys in the shared `settings` table. */
const SETTING_TOKEN = "pesapalToken";
const SETTING_TOKEN_EXPIRY = "pesapalTokenExpiry";
const SETTING_IPN_ID = "pesapalIpnId";

export const getSetting = internalQuery({
  args: { key: v.string() },
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("settings")
      .withIndex("by_key", (q) => q.eq("key", args.key))
      .collect();
    return rows[0]?.value ?? null;
  },
});

export const setSetting = internalMutation({
  args: { key: v.string(), value: v.any() },
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("settings")
      .withIndex("by_key", (q) => q.eq("key", args.key))
      .collect();
    const existing = rows[0];
    if (existing) {
      await ctx.db.patch(existing._id, { value: args.value, updatedAt: Date.now() });
    } else {
      await ctx.db.insert("settings", { key: args.key, value: args.value, updatedAt: Date.now() });
    }
  },
});

async function getCachedToken(ctx: ActionCtx): Promise<string | null> {
  try {
    const token = await ctx.runQuery(internal.pesapal.getSetting, { key: SETTING_TOKEN });
    const expiry = await ctx.runQuery(internal.pesapal.getSetting, { key: SETTING_TOKEN_EXPIRY });
    if (typeof token === "string" && token && typeof expiry === "number" && expiry > Date.now()) {
      return token;
    }
  } catch {
    // cache read failures are non-fatal
  }
  return null;
}

async function cacheToken(ctx: ActionCtx, token: string): Promise<void> {
  try {
    await ctx.runMutation(internal.pesapal.setSetting, { key: SETTING_TOKEN, value: token });
    await ctx.runMutation(internal.pesapal.setSetting, {
      key: SETTING_TOKEN_EXPIRY,
      value: Date.now() + TOKEN_TTL,
    });
  } catch {
    // best-effort
  }
}

async function getPesapalToken(ctx: ActionCtx): Promise<string> {
  const cached = await getCachedToken(ctx);
  if (cached) return cached;

  const response = await fetch(PESAPAL_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      consumer_key: PESAPAL_CONSUMER_KEY,
      consumer_secret: PESAPAL_CONSUMER_SECRET,
    }),
  });
  if (!response.ok) {
    throw new Error("Failed to authenticate with Pesapal");
  }
  const data = await response.json();
  if (typeof data.token !== "string" || !data.token) {
    throw new Error("Invalid Pesapal token response");
  }
  await cacheToken(ctx, data.token);
  return data.token;
}

/** Ensure the IPN URL is registered and return its notification_id. */
async function ensureIpnId(ctx: ActionCtx, token: string): Promise<string | null> {
  const cached = await ctx.runQuery(internal.pesapal.getSetting, { key: SETTING_IPN_ID });
  if (typeof cached === "string" && cached) return cached;

  const ipnUrl = process.env.PESAPAL_IPN_URL ?? `${CONVEX_SITE_URL}/pesapal/ipn`;
  if (!ipnUrl) return null;

  try {
    const response = await fetch(PESAPAL_IPN_REGISTER_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        url: ipnUrl,
        ipn_notification_type: "POST",
      }),
    });
    const data = await response.json();
    const ipnId: string | null = data.ipn_id ?? data.ipnId ?? null;
    if (typeof ipnId === "string" && ipnId) {
      await ctx.runMutation(internal.pesapal.setSetting, { key: SETTING_IPN_ID, value: ipnId });
      return ipnId;
    }
  } catch {
    // fall through
  }
  return null;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export const initiatePayment = async (ctx: ActionCtx, request: Request): Promise<Response> => {
  // Rate limit: max 5 payment initiation attempts per IP per 10 minutes
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";
  try {
    await ctx.runMutation(internal.rateLimit.check, {
      action: "payment:initiate",
      identifier: ip,
      limit: 5,
      windowMs: 600_000,
    });
  } catch {
    return json({ error: "Too many attempts. Please try again later." }, 429);
  }

  const body = await request.json().catch(() => null);
  const { orderId, method, phone, description } =
    typeof body === "object" && body ? body : {};

  if (!orderId) {
    return json({ error: "Missing required fields" }, 400);
  }

  try {
    // SECURITY: The customer must be signed in and the order must belong to them.
    let identity = null;
    try {
      identity = await ctx.auth.getUserIdentity();
    } catch {
      identity = null;
    }
    if (!identity || !identity.email) {
      return json({ error: "You must be signed in to pay" }, 401);
    }

    const token = await getPesapalToken(ctx);
    const order = await ctx.runQuery(internal.orders.getOrderForPayment, {
      id: orderId as Id<"orders">,
    });
    if (!order) {
      return json({ error: "Order not found" }, 404);
    }
    if (order.customerEmail.toLowerCase() !== identity.email.toLowerCase()) {
      return json({ error: "This order does not belong to your account" }, 403);
    }
    if (order.paymentStatus === "completed") {
      return json({ error: "Order already paid" }, 400);
    }

    const customerEmail = order.customerEmail;
    const customerName = order.customerName;

    // SECURITY: server-side total — ignore client-supplied amount
    const serverAmount = order.total;
    const orderCurrency = normalizeCurrencyCode(order.currency ?? "USD");
    if (!orderCurrency) {
      console.error(`[pesapal] Invalid order currency for ${order.orderNumber}`);
      return json({ error: "Order currency is not configured correctly" }, 500);
    }

    const callbackUrl = `${CONVEX_SITE_URL}/pesapal-callback`;
    const cancelUrl = `${SITE_URL}/order-confirmation?order=${order.orderNumber}&status=pending`;

    // API 3.0 requires a registered IPN (notification_id). Register lazily.
    const ipnId = await ensureIpnId(ctx, token);
    if (!ipnId) {
      return json({ error: "Payment service not fully configured" }, 500);
    }

    const pesapalRequest: Record<string, unknown> = {
      id: order.orderNumber,
      currency: orderCurrency,
      amount: serverAmount,
      description: description || `TrueWorks Order ${order.orderNumber}`,
      callback_url: callbackUrl,
      notification_id: ipnId,
      redirect_mode: "TOP_WINDOW",
      cancellation_url: cancelUrl,
      billing_address: {
        email_address: customerEmail,
        phone_number: (phone as string) || "",
        first_name: (customerName as string)?.split(" ")[0] || "",
        last_name: (customerName as string)?.split(" ").slice(1).join(" ") || "",
        line_1: "",
        city: "",
        state: "",
        postal_code: "",
        country_code: toCountryCode(order.country),
      },
    };

    const response = await fetch(PESAPAL_SUBMIT_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(pesapalRequest),
    });

    const data = await response.json();

    if (data.order_tracking_id) {
      await ctx.runMutation(internal.payments.create, {
        orderId: orderId as Id<"orders">,
        paymentId: data.order_tracking_id,
        provider: "pesapal",
        method: (method as string) || "card",
        amount: serverAmount,
        currency: orderCurrency,
        status: "pending",
        customerEmail,
        customerName: customerName || "",
      });

      return json(
        {
          success: true,
          redirectUrl: data.redirect_url,
          orderTrackingId: data.order_tracking_id,
        },
        200
      );
    }

    // SECURITY: Don't leak Pesapal API details to client, but log them for diagnosis
    const pesapalError = data?.error;
    const pesapalMessage =
      pesapalError && typeof pesapalError === "object" && "message" in pesapalError
        ? String((pesapalError as { message?: unknown }).message)
        : typeof pesapalError === "string" && pesapalError
          ? pesapalError
          : String(data?.message ?? "Pesapal did not return an order tracking ID");
    console.error(`[pesapal] SubmitOrderRequest rejected for ${order.orderNumber}: ${pesapalMessage}`);
    try {
      await ctx.runMutation(internal.auditLogs.log, {
        action: "pesapal.initiate.rejected",
        entityType: "payment",
        entityId: order.orderNumber,
        summary: `Pesapal rejected order ${order.orderNumber}: ${pesapalMessage}`,
        level: "error",
        source: "action",
        metadata: {
          orderId,
          orderNumber: order.orderNumber,
          amount: serverAmount,
          currency: orderCurrency,
          pesapalError: data?.error ?? null,
        },
      });
    } catch {
      // Audit logging failure must not change the response
    }

    return json({ error: "Failed to initiate payment" }, 500);
  } catch (err) {
    // SECURITY: Don't leak internal error details, but log them for diagnosis
    const detail = err instanceof Error ? err.message : String(err);
    console.error(`[pesapal] initiatePayment error for order ${orderId}: ${detail}`);
    try {
      await ctx.runMutation(internal.auditLogs.log, {
        action: "pesapal.initiate.error",
        entityType: "payment",
        entityId: String(orderId ?? "unknown"),
        summary: `Pesapal initiation error for order ${orderId}: ${detail}`,
        level: "error",
        source: "action",
        metadata: { orderId, detail },
      });
    } catch {
      // Audit logging failure must not change the response
    }

    return json({ error: "Payment initiation failed" }, 500);
  }
};

interface PaymentOrder {
  _id: Id<"orders">;
  orderNumber: string;
  customerEmail: string;
  customerName: string;
  total: number;
  currency?: string;
  createdAt: number;
  items: { productId: Id<"products">; productName: string; quantity: number; price: number }[];
}

async function sendPaymentEmail(order: PaymentOrder) {
  if (!EMAIL_API_SECRET || !CONVEX_SITE_URL) return;
  try {
    const productNames = order.items.map((i) => i.productName || "Product").join(", ");
    await fetch(`${CONVEX_SITE_URL}/email/download-ready`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-email-secret": EMAIL_API_SECRET,
      },
      body: JSON.stringify({
        customerEmail: order.customerEmail,
        customerName: order.customerName || "Customer",
        orderNumber: order.orderNumber,
        productName: productNames,
        downloadUrl: `${SITE_URL}/account/downloads`,
      }),
    });
  } catch (e) {
    console.error("Failed to send payment email:", e);
  }
}

async function sendRefundEmail(order: PaymentOrder) {
  if (!EMAIL_API_SECRET || !CONVEX_SITE_URL) return;
  try {
    await fetch(`${CONVEX_SITE_URL}/email/refund`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-email-secret": EMAIL_API_SECRET,
      },
      body: JSON.stringify({
        customerEmail: order.customerEmail,
        customerName: order.customerName || "Customer",
        orderNumber: order.orderNumber,
        amount: order.total,
      }),
    });
  } catch (e) {
    console.error("Failed to send refund email:", e);
  }
}

type MappedStatus = "pending" | "completed" | "failed" | "refunded";

function mapPesapalStatus(statusCode: unknown, statusDesc: unknown): MappedStatus {
  const code = Number(statusCode);
  const desc = String(statusDesc ?? "").toUpperCase();
  if (code === 1 || desc === "COMPLETED") return "completed";
  if (code === 2 || desc === "FAILED") return "failed";
  if (code === 3 || desc === "REVERSED") return "refunded";
  if (code === 0 || desc === "INVALID") return "failed";
  return "pending";
}

interface PesapalTransaction {
  status_code?: unknown;
  payment_status_description?: unknown;
  amount?: unknown;
  currency?: unknown;
  currency_code?: unknown;
  payment_method?: unknown;
  [key: string]: unknown;
}

interface ProcessOutcome {
  status: MappedStatus;
  retry: boolean;
}

async function queryTransactionStatus(
  ctx: ActionCtx,
  trackingId: string
): Promise<PesapalTransaction | null> {
  const token = await getPesapalToken(ctx);
  const response = await fetch(
    `${PESAPAL_BASE_URL}/Transactions/GetTransactionStatus?orderTrackingId=${encodeURIComponent(trackingId)}`,
    { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } }
  );
  if (!response.ok) return null;
  const data: unknown = await response.json();
  return data && typeof data === "object" ? data as PesapalTransaction : null;
}

function makePaymentMetadata(
  data: PesapalTransaction,
  verification: string,
  details: Record<string, string | number | null> = {},
): Record<string, unknown> {
  const resolvedCurrency = resolveSettlementCurrency(
    data.currency ?? data.currency_code,
    data.payment_method,
  );
  const statusCode =
    typeof data.status_code === "number" && Number.isFinite(data.status_code)
      ? data.status_code
      : typeof data.status_code === "string"
        ? data.status_code.slice(0, 20)
        : null;
  return {
    gatewayStatusCode: statusCode,
    gatewayStatusDescription:
      typeof data.payment_status_description === "string"
        ? data.payment_status_description.replace(/[^a-zA-Z0-9 _-]/g, "").slice(0, 100)
        : null,
    settlementAmount: parseSettlementAmount(data.amount),
    settlementCurrency: resolvedCurrency.currency,
    settlementCurrencySource: resolvedCurrency.source,
    verification,
    ...details,
  };
}

async function processTransaction(ctx: ActionCtx, trackingId: string): Promise<ProcessOutcome> {
  let payment = await ctx.runQuery(internal.payments.getByPaymentId, {
    paymentId: trackingId,
  });
  let order = payment
    ? await ctx.runQuery(internal.orders.getOrderForPayment, { id: payment.orderId })
    : null;

  // Fallback: the payment row may be missing — resolve the order by its stored
  // payment id and recreate the row so the record stays in sync.
  if (!order) {
    order = await ctx.runQuery(internal.orders.getOrderByPaymentId, { paymentId: trackingId });
    if (order) {
      await ctx.runMutation(internal.payments.upsertFromOrder, {
        orderId: order._id,
        paymentId: trackingId,
        provider: "pesapal",
        status: "pending",
        amount: order.total,
        currency: order.currency ?? "USD",
        customerEmail: order.customerEmail,
        customerName: order.customerName,
        method: order.paymentMethod,
      });
      payment = await ctx.runQuery(internal.payments.getByPaymentId, {
        paymentId: trackingId,
      });
    }
  }

  if (!order) return { status: "pending", retry: false };

  const claim = await ctx.runMutation(internal.webhooks.claimEventProcessing, {
    provider: "pesapal",
    eventId: trackingId,
  });
  if (claim === "processed") {
    return {
      status: order.paymentStatus,
      retry: false,
    };
  }
  if (claim === "busy") return { status: "pending", retry: true };

  const setPaymentStatus = async (
    status: MappedStatus,
    metadata: Record<string, unknown>,
  ) => {
    if (payment) {
      await ctx.runMutation(internal.payments.updateStatus, {
        id: payment._id,
        status,
        metadata,
      });
    }
  };
  const keepPending = async (
    metadata: Record<string, unknown>,
    retry: boolean,
    release = true,
  ): Promise<ProcessOutcome> => {
    await setPaymentStatus("pending", metadata);
    if (order.paymentStatus !== "completed") {
      await ctx.runMutation(internal.orders.updateOrderFromPaymentById, {
        id: order._id,
        paymentStatus: "pending",
        orderStatus: "pending",
      });
    }
    if (release) {
      await ctx.runMutation(internal.webhooks.releaseEventProcessing, {
        provider: "pesapal",
        eventId: trackingId,
      });
    }
    return { status: "pending", retry };
  };

  const data = await queryTransactionStatus(ctx, trackingId);
  if (!data) {
    return await keepPending(makePaymentMetadata({}, "status_unavailable"), true);
  }
  const mapped = mapPesapalStatus(data.status_code, data.payment_status_description);

  if (mapped === "refunded") {
    await setPaymentStatus("refunded", makePaymentMetadata(data, "reversed"));
    if (order.paymentStatus === "completed") {
      // Reverse fulfillment and settled stats only if this order was completed.
      await ctx.runMutation(internal.fulfillment.adjustSales, {
        items: order.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
        delta: -1,
      });
      await ctx.runMutation(internal.fulfillment.adjustCustomerStats, {
        email: order.customerEmail,
        amount: order.total,
        delta: -1,
      });
      if (order.couponCode) {
        await ctx.runMutation(internal.fulfillment.adjustCouponUsage, {
          code: order.couponCode,
          delta: -1,
        });
      }
      await ctx.runMutation(internal.fulfillment.revokeFulfillment, { orderId: order._id });
    }
    await ctx.runMutation(internal.orders.updateOrderFromPaymentById, {
      id: order._id,
      paymentStatus: "refunded",
      orderStatus: "pending",
    });
    await sendRefundEmail(order);
    await ctx.runMutation(internal.webhooks.markProcessed, {
      provider: "pesapal",
      eventId: trackingId,
    });
    return { status: "refunded", retry: false };
  }

  if (mapped === "failed") {
    await setPaymentStatus("failed", makePaymentMetadata(data, "gateway_failed"));
    await ctx.runMutation(internal.orders.updateOrderFromPaymentById, {
      id: order._id,
      paymentStatus: "failed",
      orderStatus: "pending",
    });
    await ctx.runMutation(internal.webhooks.markProcessed, {
      provider: "pesapal",
      eventId: trackingId,
    });
    return { status: "failed", retry: false };
  }

  if (mapped === "pending") {
    return await keepPending(makePaymentMetadata(data, "gateway_pending"), false);
  }

  const resolvedSettlementCurrency = resolveSettlementCurrency(
    data.currency ?? data.currency_code,
    data.payment_method,
  );
  const settlementCurrency = resolvedSettlementCurrency.currency;
  const settlementAmount = parseSettlementAmount(data.amount);
  const orderCurrency = normalizeCurrencyCode(order.currency ?? "USD");
  if (!settlementCurrency || settlementAmount === null || !orderCurrency) {
    console.error(`[pesapal] Settlement details incomplete for order ${order.orderNumber}`);
    return await keepPending(
      makePaymentMetadata(data, "settlement_details_incomplete", {
        settlementCurrency,
        settlementCurrencySource: resolvedSettlementCurrency.source,
      }),
      true,
    );
  }

  let exchangeRate = 1;
  if (settlementCurrency !== orderCurrency) {
    try {
      const rates = await ctx.runAction(internal.currency.getExchangeRatesInternal, {
        base: settlementCurrency,
      });
      const rate = rates.rates[orderCurrency];
      if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) {
        console.error(`[pesapal] Exchange rate unavailable for ${settlementCurrency}/${orderCurrency}`);
        return await keepPending(
          makePaymentMetadata(data, "exchange_rate_unavailable", { orderCurrency }),
          true,
        );
      }
      exchangeRate = rate;
    } catch {
      console.error(`[pesapal] Currency conversion unavailable for order ${order.orderNumber}`);
      return await keepPending(
        makePaymentMetadata(data, "exchange_rate_unavailable", { orderCurrency }),
        true,
      );
    }
  }

  const converted = convertSettlementAmount(
    settlementAmount,
    settlementCurrency,
    orderCurrency,
    exchangeRate,
  );
  const expectedMinor = toMinorUnits(order.total, orderCurrency);
  const paidMinor = converted ? toMinorUnits(converted.amount, orderCurrency) : null;
  if (!converted || expectedMinor === null || paidMinor === null || expectedMinor !== paidMinor) {
    const alreadyFlaggedForReview =
      payment?.metadata?.verification === "amount_currency_mismatch";
    await keepPending(
      makePaymentMetadata(data, "amount_currency_mismatch", {
        orderCurrency,
        exchangeRate,
        convertedAmount: converted?.amount ?? null,
      }),
      false,
    );
    if (!alreadyFlaggedForReview) {
      await ctx.runMutation(internal.notifications.createPublic, {
        type: "order",
        title: "Pesapal Payment Requires Review",
        message: `A successful Pesapal payment for order ${order.orderNumber} could not be matched to the order total and currency. The order remains pending.`,
        link: "/admin/orders",
      });
    }
    return { status: "pending", retry: false };
  }

  const verifiedMetadata = makePaymentMetadata(data, "verified", {
    settlementCurrency,
    settlementCurrencySource: resolvedSettlementCurrency.source,
    orderCurrency,
    exchangeRate,
    convertedAmount: converted.amount,
  });
  await setPaymentStatus("completed", verifiedMetadata);

  if (order.paymentStatus === "completed") {
    await ctx.runMutation(internal.webhooks.markProcessed, {
      provider: "pesapal",
      eventId: trackingId,
    });
    return { status: "completed", retry: false };
  }

  await ctx.runMutation(internal.orders.updateOrderFromPaymentById, {
    id: order._id,
    paymentStatus: "completed",
    orderStatus: "processing",
    paymentId: trackingId,
  });

  for (const item of order.items) {
    const product = await ctx.runQuery(internal.products.getByIdInternal, { id: item.productId });
    if (product?.downloadableFile || product?.downloadableFileStorageId) {
      const expiresAt = Date.now() + (product.downloadExpiry ?? 30) * 24 * 60 * 60 * 1000;
      await ctx.runMutation(internal.downloads.create, {
        productId: item.productId,
        orderId: order._id,
        email: order.customerEmail,
        downloadCount: 0,
        remainingDownloads: product.downloadLimit ?? 10,
        expiresAt,
        storageId: product.downloadableFileStorageId,
        status: "active",
      });
    }
    if (product?.requiresLicense) {
      const count = product.licenseKeyCount ?? 1;
      for (let i = 0; i < count; i++) {
        await ctx.runMutation(internal.licenses.issue, {
          productId: item.productId,
          productName: product.name,
          email: order.customerEmail,
          orderId: order._id,
          maxActivations: product.activationLimit ?? 1,
        });
      }
    }
  }

  await ctx.runMutation(internal.orders.updateOrderFromPaymentById, {
    id: order._id,
    orderStatus: "completed",
  });

  // Settled payment — now count the sale, customer lifetime stats and coupon use.
  await ctx.runMutation(internal.fulfillment.adjustSales, {
    items: order.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
    delta: 1,
  });
  await ctx.runMutation(internal.fulfillment.adjustCustomerStats, {
    email: order.customerEmail,
    amount: order.total,
    delta: 1,
  });
  if (order.couponCode) {
    await ctx.runMutation(internal.fulfillment.adjustCouponUsage, {
      code: order.couponCode,
      delta: 1,
    });
  }

  await ctx.runMutation(internal.analytics.recordRevenue, {
    timestamp: order.createdAt,
    revenue: order.total ?? 0,
  });
  await ctx.runMutation(internal.analyticsEvents.recordPurchase, {
    orderId: order._id,
    sessionId: order.sessionId,
    items: order.items.map((item) => ({
      productId: item.productId,
      productName: item.productName,
      value: item.price * item.quantity,
    })),
  });

  await ctx.runMutation(internal.notifications.createPublic, {
    type: "order",
    title: "Payment Received",
    message: `Pesapal payment of ${order.total} completed for order ${order.orderNumber}`,
    link: "/admin/orders",
  });

  await sendPaymentEmail(order);

  await ctx.runMutation(internal.webhooks.markProcessed, {
    provider: "pesapal",
    eventId: trackingId,
  });

  return { status: "completed", retry: false };
}

/** Browser redirect callback (GET). Redirects the customer to the storefront. */
export const handleCallback = async (ctx: ActionCtx, request: Request): Promise<Response> => {
  const url = new URL(request.url);
  const trackingId =
    url.searchParams.get("OrderTrackingId") || url.searchParams.get("order_tracking_id") || "";
  const merchantReference =
    url.searchParams.get("OrderMerchantReference") || url.searchParams.get("merchant_reference") || "";

  if (!trackingId || !merchantReference) {
    return json({ error: "Missing parameters" }, 400);
  }

  let outcome: ProcessOutcome = { status: "pending", retry: true };
  try {
    outcome = await processTransaction(ctx, trackingId);
  } catch {
    console.error("[pesapal] Callback processing failed");
  }

  const status = outcome.status === "completed" || outcome.status === "refunded" || outcome.status === "failed"
    ? outcome.status
    : "pending";
  return new Response(null, {
    status: 302,
    headers: {
      Location: `${SITE_URL}/order-confirmation?order=${encodeURIComponent(merchantReference)}&status=${status}`,
    },
  });
};

/** IPN endpoint (server-to-server). Acknowledges in the JSON shape Pesapal expects. */
export const handleIpn = async (ctx: ActionCtx, request: Request): Promise<Response> => {
  const url = new URL(request.url);
  const params: Record<string, string> = {};
  for (const [k, val] of url.searchParams) params[k] = val;

  if (request.method === "POST") {
    try {
      const body = await request.json();
      if (body && typeof body === "object") {
        const b = body as Record<string, unknown>;
        for (const [k, val] of Object.entries(b)) params[k] = String(val);
      }
    } catch {
      // non-JSON IPN postings — query params are the fallback
    }
  }

  const trackingId = params.OrderTrackingId || params.order_tracking_id || "";
  const merchantReference = params.OrderMerchantReference || params.merchant_reference || "";

  if (!trackingId) {
    return json(
      {
        orderNotificationType: "IPNCHANGE",
        orderTrackingId: "",
        orderMerchantReference: merchantReference,
        status: 400,
      },
      400,
    );
  }

  try {
    const outcome = await processTransaction(ctx, trackingId);
    if (outcome.retry) {
      return json(
        {
          orderNotificationType: "IPNCHANGE",
          orderTrackingId: trackingId,
          orderMerchantReference: merchantReference,
          status: 500,
        },
        500,
      );
    }
    // Pesapal requires this exact JSON contract to stop retrying.
    return json(
      {
        orderNotificationType: "IPNCHANGE",
        orderTrackingId: trackingId,
        orderMerchantReference: merchantReference,
        status: 200,
      },
      200
    );
  } catch {
    console.error("[pesapal] IPN processing failed");
    return json(
      {
        orderNotificationType: "IPNCHANGE",
        orderTrackingId: trackingId,
        orderMerchantReference: merchantReference,
        status: 500,
      },
      500
    );
  }
};
