import { verifyAdminPasswordRequest, isAllowedAdminOrigin } from "./_shared/admin-auth.mjs";
import { recordSecurityEvent } from "./_shared/security-log.mjs";
import { errorResponse } from "./_shared/http.mjs";

const API_PREFIX = "/api/";
const ADMIN_METHODS = "GET, POST, OPTIONS";
const ADMIN_HEADERS = new Set(["accept", "content-type", "x-ead-admin-token"]);
const PUBLIC_HEADERS = new Set(["accept", "content-type"]);

function corsHeaders(request, env, { publicRead = false, publicMethods = [] } = {}) {
  const headers = new Headers({ Vary: "Origin" });
  const origin = request.headers.get("Origin");
  if (origin && isAllowedAdminOrigin(request, env)) {
    headers.set("Access-Control-Allow-Origin", origin);
    if (publicRead) {
      headers.set("Access-Control-Allow-Methods", [...publicMethods, "OPTIONS"].join(", "));
      headers.set("Access-Control-Allow-Headers", "Accept, Content-Type");
      headers.set("Access-Control-Max-Age", "86400");
    }
  }
  return headers;
}

function withCors(response, request, env, options = {}) {
  const headers = new Headers(response.headers);
  const cors = corsHeaders(request, env, options);
  for (const [name, value] of cors) headers.set(name, value);
  const vary = (response.headers.get("Vary") || "").split(",").map((item) => item.trim()).filter(Boolean);
  if (!vary.some((item) => item.toLowerCase() === "origin")) vary.push("Origin");
  headers.set("Vary", vary.join(", "));
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function requestedHeaders(request) {
  return (request.headers.get("Access-Control-Request-Headers") || "")
    .split(",").map((header) => header.trim().toLowerCase()).filter(Boolean);
}

function preflightResponse(request, env, { publicRead = false, publicMethods = [] } = {}) {
  const origin = request.headers.get("Origin");
  const method = (request.headers.get("Access-Control-Request-Method") || "").toUpperCase();
  const allowedMethods = publicRead ? publicMethods : ["GET", "POST"];
  const allowedHeaders = publicRead ? PUBLIC_HEADERS : ADMIN_HEADERS;
  if (!origin || !isAllowedAdminOrigin(request, env) || !allowedMethods.includes(method)) {
    return withCors(errorResponse("এই উৎস থেকে API অনুরোধ অনুমোদিত নয়।", 403), request, env, { publicRead, publicMethods });
  }
  if (requestedHeaders(request).some((header) => !allowedHeaders.has(header))) {
    return withCors(errorResponse("অনুরোধে অনুমোদিত নয় এমন header আছে।", 403), request, env, { publicRead, publicMethods });
  }

  const headers = corsHeaders(request, env, { publicRead, publicMethods });
  headers.set("Access-Control-Allow-Methods", publicRead
    ? [...publicMethods, "OPTIONS"].join(", ")
    : ADMIN_METHODS);
  headers.set("Access-Control-Allow-Headers", publicRead
    ? "Accept, Content-Type"
    : "Accept, Content-Type, X-Ead-Admin-Token");
  headers.set("Access-Control-Max-Age", publicRead ? "86400" : "600");
  headers.set("Vary", "Origin, Access-Control-Request-Method, Access-Control-Request-Headers");
  return new Response(null, { status: 204, headers });
}

function allowedPublicMethods(pathname) {
  let path = pathname;
  while (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  if (path === "/api/public/maintenance" || path === "/api/public/content" || path === "/api/public/answers") return ["GET"];
  if (path === "/api/public/comments") return ["GET", "POST"];
  if (path === "/api/public/questions") return ["POST"];
  if (path === "/api/public/submissions") return ["GET", "POST"];
  if (path === "/api/public/suggestions") return ["POST"];
  return [];
}

function statusFor(error) {
  if (Number.isInteger(error?.status)) return error.status;
  return 401;
}

function queueSecurityEvent(context, type) {
  // A separate budget protects D1 against unauthenticated write amplification.
  // If this binding fails, skip logging rather than losing auth availability.
  if (type === "rate_limited" && Math.random() >= 1 / 32) return;
  const work = (async () => {
    const limiter = context.env.SECURITY_LOG_RATE_LIMITER;
    if (typeof limiter?.limit !== "function") return;
    const ip = context.request.headers.get("CF-Connecting-IP");
    const key = ip && ip.length <= 128 ? `security:${ip}` : "security:unknown";
    if (!(await limiter.limit({ key }))?.success) return;
    await recordSecurityEvent(context.env, context.request, type);
  })().catch(() => {});
  if (typeof context.waitUntil === "function") { context.waitUntil(work); return; }
  return work;
}

export async function onRequest(context) {
  const { request, env } = context;
  const pathname = new URL(request.url).pathname;
  if (!pathname.startsWith(API_PREFIX)) return context.next();

  if (request.headers.get("Origin") && !isAllowedAdminOrigin(request, env)) {
    return errorResponse("এই উৎস থেকে API অনুরোধ অনুমোদিত নয়।", 403);
  }

  const publicRead = pathname.startsWith("/api/public/");
  if (publicRead) {
    const publicMethods = allowedPublicMethods(pathname);
    if (request.method === "OPTIONS") return preflightResponse(request, env, { publicRead: true, publicMethods });
    return withCors(await context.next(), request, env, { publicRead: true, publicMethods });
  }

  if (request.method === "OPTIONS") return preflightResponse(request, env);

  // Apply a single per-IP budget to every protected route, not just /api/auth.
  // The Cloudflare binding is approximate and per location. An unavailable
  // binding/IP must not lock the owner out; password verification still applies.
  const clientIp = request.headers.get("CF-Connecting-IP");
  if (clientIp && clientIp.length <= 128 && typeof env.ADMIN_RATE_LIMITER?.limit === "function") {
    let limited = false;
    try {
      const decision = await env.ADMIN_RATE_LIMITER.limit({ key: `admin:${clientIp}` });
      limited = decision?.success === false;
    } catch (error) {
      console.warn("Admin rate limiter unavailable; password verification remains active.");
    }
    if (limited) {
      if (pathname.replace(/\/+$/, "") === "/api/auth") await queueSecurityEvent(context, "rate_limited");
      const response = errorResponse("অনেক অনুরোধ এসেছে। এক মিনিট অপেক্ষা করে আবার চেষ্টা করুন।", 429);
      response.headers.set("Retry-After", "60");
      return withCors(response, request, env);
    }
  }
  try {
    context.data ||= {};
    context.data.adminIdentity = await verifyAdminPasswordRequest(request, env);
  } catch (error) {
    if (statusFor(error) === 401 && request.headers.has("X-Ead-Admin-Token")) {
      await queueSecurityEvent(context, "invalid_password");
    }
    return withCors(errorResponse(error.message || "অ্যাডমিন পরিচয় যাচাই করা যায়নি।", statusFor(error)), request, env);
  }
  try {
    return withCors(await context.next(), request, env);
  } catch (error) {
    return withCors(errorResponse(error.message || "অ্যাডমিন অনুরোধ সম্পন্ন করা যায়নি।", statusFor(error)), request, env);
  }
}
