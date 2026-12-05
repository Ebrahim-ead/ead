import { verifyAdminPasswordRequest, isAllowedAdminOrigin } from "./_shared/admin-auth.mjs";
import { errorResponse } from "./_shared/http.mjs";

const API_PREFIX = "/api/";
const ALLOWED_METHODS = "GET, POST, OPTIONS";
const ALLOWED_HEADERS = new Set(["accept", "content-type", "x-ead-admin-token"]);

function corsHeaders(request, env) {
  const headers = new Headers({ Vary: "Origin" });
  const origin = request.headers.get("Origin");
  if (origin && isAllowedAdminOrigin(request, env)) {
    headers.set("Access-Control-Allow-Origin", origin);
  }
  return headers;
}

function withCors(response, request, env) {
  const headers = new Headers(response.headers);
  const cors = corsHeaders(request, env);
  for (const [name, value] of cors) headers.set(name, value);
  const vary = (response.headers.get("Vary") || "").split(",").map((item) => item.trim()).filter(Boolean);
  if (!vary.some((item) => item.toLowerCase() === "origin")) vary.push("Origin");
  headers.set("Vary", vary.join(", "));
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function preflightResponse(request, env) {
  const origin = request.headers.get("Origin");
  const method = (request.headers.get("Access-Control-Request-Method") || "").toUpperCase();
  const requestedHeaders = (request.headers.get("Access-Control-Request-Headers") || "")
    .split(",").map((header) => header.trim().toLowerCase()).filter(Boolean);
  if (!origin || !isAllowedAdminOrigin(request, env) || !["GET", "POST"].includes(method)) {
    return withCors(errorResponse("এই উৎস থেকে অ্যাডমিন অনুরোধ অনুমোদিত নয়।", 403), request, env);
  }
  if (requestedHeaders.some((header) => !ALLOWED_HEADERS.has(header))) {
    return withCors(errorResponse("অনুরোধে অনুমোদিত নয় এমন header আছে।", 403), request, env);
  }
  return new Response(null, {
    status: 204,
    headers: {
      ...Object.fromEntries(corsHeaders(request, env)),
      "Access-Control-Allow-Methods": ALLOWED_METHODS,
      "Access-Control-Allow-Headers": "Accept, Content-Type, X-Ead-Admin-Token",
      "Access-Control-Max-Age": "600",
      Vary: "Origin, Access-Control-Request-Method, Access-Control-Request-Headers",
    },
  });
}

function statusFor(error) {
  if (Number.isInteger(error?.status)) return error.status;
  return 401;
}

export async function onRequest(context) {
  const { request, env } = context;
  const pathname = new URL(request.url).pathname;
  if (!pathname.startsWith(API_PREFIX)) return context.next();

  if (request.headers.get("Origin") && !isAllowedAdminOrigin(request, env)) {
    return errorResponse("এই উৎস থেকে অ্যাডমিন অনুরোধ অনুমোদিত নয়।", 403);
  }
  if (request.method === "OPTIONS") return preflightResponse(request, env);

  try {
    context.data ||= {};
    context.data.adminIdentity = await verifyAdminPasswordRequest(request, env);
    return withCors(await context.next(), request, env);
  } catch (error) {
    return withCors(
      errorResponse(error.message || "অ্যাডমিন পরিচয় যাচাই করা যায়নি।", statusFor(error)),
      request,
      env,
    );
  }
}
