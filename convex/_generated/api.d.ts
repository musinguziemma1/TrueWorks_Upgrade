/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as abandonedCarts from "../abandonedCarts.js";
import type * as analytics from "../analytics.js";
import type * as analyticsEvents from "../analyticsEvents.js";
import type * as auditLogExport from "../auditLogExport.js";
import type * as auditLogs from "../auditLogs.js";
import type * as authAdmin from "../authAdmin.js";
import type * as campaignExport from "../campaignExport.js";
import type * as campaignScheduler from "../campaignScheduler.js";
import type * as campaigns from "../campaigns.js";
import type * as cartRecovery from "../cartRecovery.js";
import type * as carts from "../carts.js";
import type * as categories from "../categories.js";
import type * as checkout from "../checkout.js";
import type * as contact from "../contact.js";
import type * as coupons from "../coupons.js";
import type * as crons from "../crons.js";
import type * as currency from "../currency.js";
import type * as customers from "../customers.js";
import type * as dashboard from "../dashboard.js";
import type * as downloads from "../downloads.js";
import type * as email from "../email.js";
import type * as emailBranding from "../emailBranding.js";
import type * as emailTemplates from "../emailTemplates.js";
import type * as fulfillment from "../fulfillment.js";
import type * as gdpr from "../gdpr.js";
import type * as http from "../http.js";
import type * as iam from "../iam.js";
import type * as iamDb from "../iamDb.js";
import type * as iamMutations from "../iamMutations.js";
import type * as inlineImages from "../inlineImages.js";
import type * as invitations from "../invitations.js";
import type * as lib_audit from "../lib/audit.js";
import type * as lib_mfa from "../lib/mfa.js";
import type * as lib_password from "../lib/password.js";
import type * as lib_pesapalCurrency from "../lib/pesapalCurrency.js";
import type * as lib_sanitize from "../lib/sanitize.js";
import type * as lib_sessions from "../lib/sessions.js";
import type * as lib_tokens from "../lib/tokens.js";
import type * as licenses from "../licenses.js";
import type * as mediaFiles from "../mediaFiles.js";
import type * as notifications from "../notifications.js";
import type * as orderEmails from "../orderEmails.js";
import type * as orders from "../orders.js";
import type * as pages from "../pages.js";
import type * as payments from "../payments.js";
import type * as paymentsExport from "../paymentsExport.js";
import type * as pesapal from "../pesapal.js";
import type * as products from "../products.js";
import type * as rateLimit from "../rateLimit.js";
import type * as refunds from "../refunds.js";
import type * as resources from "../resources.js";
import type * as retention from "../retention.js";
import type * as returns from "../returns.js";
import type * as returnsInternal from "../returnsInternal.js";
import type * as reviews from "../reviews.js";
import type * as seed from "../seed.js";
import type * as settings from "../settings.js";
import type * as settingsSchema from "../settingsSchema.js";
import type * as storage from "../storage.js";
import type * as subscriberExport from "../subscriberExport.js";
import type * as subscribers from "../subscribers.js";
import type * as testSmtp from "../testSmtp.js";
import type * as users from "../users.js";
import type * as webhooks from "../webhooks.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  abandonedCarts: typeof abandonedCarts;
  analytics: typeof analytics;
  analyticsEvents: typeof analyticsEvents;
  auditLogExport: typeof auditLogExport;
  auditLogs: typeof auditLogs;
  authAdmin: typeof authAdmin;
  campaignExport: typeof campaignExport;
  campaignScheduler: typeof campaignScheduler;
  campaigns: typeof campaigns;
  cartRecovery: typeof cartRecovery;
  carts: typeof carts;
  categories: typeof categories;
  checkout: typeof checkout;
  contact: typeof contact;
  coupons: typeof coupons;
  crons: typeof crons;
  currency: typeof currency;
  customers: typeof customers;
  dashboard: typeof dashboard;
  downloads: typeof downloads;
  email: typeof email;
  emailBranding: typeof emailBranding;
  emailTemplates: typeof emailTemplates;
  fulfillment: typeof fulfillment;
  gdpr: typeof gdpr;
  http: typeof http;
  iam: typeof iam;
  iamDb: typeof iamDb;
  iamMutations: typeof iamMutations;
  inlineImages: typeof inlineImages;
  invitations: typeof invitations;
  "lib/audit": typeof lib_audit;
  "lib/mfa": typeof lib_mfa;
  "lib/password": typeof lib_password;
  "lib/pesapalCurrency": typeof lib_pesapalCurrency;
  "lib/sanitize": typeof lib_sanitize;
  "lib/sessions": typeof lib_sessions;
  "lib/tokens": typeof lib_tokens;
  licenses: typeof licenses;
  mediaFiles: typeof mediaFiles;
  notifications: typeof notifications;
  orderEmails: typeof orderEmails;
  orders: typeof orders;
  pages: typeof pages;
  payments: typeof payments;
  paymentsExport: typeof paymentsExport;
  pesapal: typeof pesapal;
  products: typeof products;
  rateLimit: typeof rateLimit;
  refunds: typeof refunds;
  resources: typeof resources;
  retention: typeof retention;
  returns: typeof returns;
  returnsInternal: typeof returnsInternal;
  reviews: typeof reviews;
  seed: typeof seed;
  settings: typeof settings;
  settingsSchema: typeof settingsSchema;
  storage: typeof storage;
  subscriberExport: typeof subscriberExport;
  subscribers: typeof subscribers;
  testSmtp: typeof testSmtp;
  users: typeof users;
  webhooks: typeof webhooks;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
