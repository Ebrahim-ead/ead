import { onRequest as adminMiddleware } from "./functions/_middleware.js";
import { onRequestGet as authGet, onRequest as authFallback } from "./functions/api/auth.js";
import { onRequestGet as recordsGet, onRequest as recordsFallback } from "./functions/api/content/records.js";
import { onRequestPost as submitPost, onRequest as submitFallback } from "./functions/api/content/submit.js";
import { errorResponse } from "./functions/_shared/http.mjs";

const ROUTES = new Map([
  ["/api/auth", { GET: authGet, fallback: authFallback }],
  ["/api/content/records", { GET: recordsGet, fallback: recordsFallback }],
  ["/api/content/submit", { POST: submitPost, fallback: submitFallback }],
]);

async function dispatch(context) {
  const pathname = new URL(context.request.url).pathname;
  const route = ROUTES.get(pathname);
  if (!route) return errorResponse("API endpoint পাওয়া যায়নি।", 404);
  const handler = route[context.request.method] || route.fallback;
  return handler(context);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) {
      if (url.pathname === "/") return Response.redirect(new URL("/admin/", url), 302);
      if (!env.ASSETS) return new Response("Static assets binding is not configured.", { status: 500 });
      return env.ASSETS.fetch(request);
    }

    const context = {
      request,
      env,
      data: {},
      next() {
        return dispatch(context);
      },
    };
    return adminMiddleware(context);
  },
};
