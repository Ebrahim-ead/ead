import { isAllowedAdminOrigin } from "./admin-auth.mjs";

export function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, private",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}

export function errorResponse(message, status = 400) {
  return jsonResponse({ error: message }, status);
}

export function assertAdminOrigin(request, env) {
  if (!isAllowedAdminOrigin(request, env)) {
    const error = new Error("এই উৎস থেকে অ্যাডমিন অনুরোধ অনুমোদিত নয়।");
    error.status = 403;
    throw error;
  }
}

export function assertPublicWriteOrigin(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin || !isAllowedAdminOrigin(request, env)) {
    const error = new Error("এই সাইট থেকে প্রকাশ্য জমা অনুমোদিত নয়।");
    error.status = 403;
    throw error;
  }
}

export function methodNotAllowed(allow) {
  return new Response("Method Not Allowed", { status: 405, headers: { Allow: allow } });
}
