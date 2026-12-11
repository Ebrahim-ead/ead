import { onRequest as adminMiddleware } from "./functions/_middleware.js";
import { isAllowedAdminOrigin } from "./functions/_shared/admin-auth.mjs";
import { onRequestGet as authGet, onRequest as authFallback } from "./functions/api/auth.js";
import { onRequestGet as recordsGet, onRequest as recordsFallback } from "./functions/api/content/records.js";
import { onRequestPost as deleteContentPost, onRequest as deleteContentFallback } from "./functions/api/content/delete.js";
import { onRequestPost as submitPost, onRequest as submitFallback } from "./functions/api/content/submit.js";
import { onRequestGet as contentHealthGet, onRequest as contentHealthFallback } from "./functions/api/content/health.js";
import { onRequestGet as contentActivityGet, onRequest as contentActivityFallback } from "./functions/api/content/activity.js";
import { onRequestGet as contentVersionsGet, onRequest as contentVersionsFallback } from "./functions/api/content/versions.js";
import { onRequestGet as publicContentGet, onRequest as publicContentFallback } from "./functions/api/public/content.js";
import { onRequestGet as publicCommentsGet, onRequestPost as publicCommentsPost, onRequest as publicCommentsFallback } from "./functions/api/public/comments.js";
import { onRequestPost as publicQuestionPost, onRequest as publicQuestionFallback } from "./functions/api/public/questions.js";
import { onRequestGet as publicAnswersGet, onRequest as publicAnswersFallback } from "./functions/api/public/answers.js";
import { onRequestGet as publicSubmissionsGet, onRequestPost as publicSubmissionsPost, onRequest as publicSubmissionsFallback } from "./functions/api/public/submissions.js";
import { onRequestPost as publicSuggestionsPost, onRequest as publicSuggestionsFallback } from "./functions/api/public/suggestions.js";
import { onRequestGet as feedbackSuggestionsGet, onRequest as feedbackSuggestionsFallback } from "./functions/api/feedback/suggestions.js";
import { onRequestPost as feedbackSuggestionsModerate, onRequest as feedbackSuggestionsModerateFallback } from "./functions/api/feedback/suggestions/moderate.js";
import { onRequestGet as feedbackSubmissionsGet, onRequest as feedbackSubmissionsFallback } from "./functions/api/feedback/submissions.js";
import { onRequestPost as feedbackSubmissionsModerate, onRequest as feedbackSubmissionsModerateFallback } from "./functions/api/feedback/submissions/moderate.js";
import { onRequestGet as feedbackCommentsGet, onRequest as feedbackCommentsFallback } from "./functions/api/feedback/comments.js";
import { onRequestPost as feedbackCommentsModerate, onRequest as feedbackCommentsModerateFallback } from "./functions/api/feedback/comments/moderate.js";
import { onRequestGet as feedbackQuestionsGet, onRequest as feedbackQuestionsFallback } from "./functions/api/feedback/questions.js";
import { onRequestPost as feedbackQuestionsModerate, onRequest as feedbackQuestionsModerateFallback } from "./functions/api/feedback/questions/moderate.js";
import { onRequestGet as maintenanceGet, onRequestPost as maintenancePost, onRequest as maintenanceFallback } from "./functions/api/content/maintenance.js";
import { onRequestGet as publicMaintenanceGet, onRequest as publicMaintenanceFallback } from "./functions/api/public/maintenance.js";
import { onRequestGet as maintenanceHistoryGet, onRequest as maintenanceHistoryFallback } from "./functions/api/content/maintenance-history.js";
import { errorResponse } from "./functions/_shared/http.mjs";
import { pruneSecurityEvents } from "./functions/_shared/security-log.mjs";
import { onRequestGet as securityGet, onRequest as securityFallback } from "./functions/api/content/security-log.js";

const ROUTES = new Map([
  ["/api/auth", { GET: authGet, fallback: authFallback }],
  ["/api/content/maintenance-history", { GET: maintenanceHistoryGet, fallback: maintenanceHistoryFallback }],
  ["/api/content/maintenance", { GET: maintenanceGet, POST: maintenancePost, fallback: maintenanceFallback }],
  ["/api/content/records", { GET: recordsGet, fallback: recordsFallback }],
  ["/api/content/delete", { POST: deleteContentPost, fallback: deleteContentFallback }],
  ["/api/content/submit", { POST: submitPost, fallback: submitFallback }],
  ["/api/content/health", { GET: contentHealthGet, fallback: contentHealthFallback }],
  ["/api/content/security-log", { GET: securityGet, fallback: securityFallback }],
  ["/api/content/activity", { GET: contentActivityGet, fallback: contentActivityFallback }],
  ["/api/content/versions", { GET: contentVersionsGet, fallback: contentVersionsFallback }],
  ["/api/feedback/comments", { GET: feedbackCommentsGet, fallback: feedbackCommentsFallback }],
  ["/api/feedback/comments/moderate", { POST: feedbackCommentsModerate, fallback: feedbackCommentsModerateFallback }],
  ["/api/feedback/questions", { GET: feedbackQuestionsGet, fallback: feedbackQuestionsFallback }],
  ["/api/feedback/questions/moderate", { POST: feedbackQuestionsModerate, fallback: feedbackQuestionsModerateFallback }],
  ["/api/feedback/submissions", { GET: feedbackSubmissionsGet, fallback: feedbackSubmissionsFallback }],
  ["/api/feedback/submissions/moderate", { POST: feedbackSubmissionsModerate, fallback: feedbackSubmissionsModerateFallback }],
  ["/api/feedback/suggestions", { GET: feedbackSuggestionsGet, fallback: feedbackSuggestionsFallback }],
  ["/api/feedback/suggestions/moderate", { POST: feedbackSuggestionsModerate, fallback: feedbackSuggestionsModerateFallback }],
]);

const PUBLIC_ROUTES = new Map([
  ["/api/public/maintenance", { GET: publicMaintenanceGet, fallback: publicMaintenanceFallback }],
  ["/api/public/content", { GET: publicContentGet, fallback: publicContentFallback }],
  ["/api/public/comments", { GET: publicCommentsGet, POST: publicCommentsPost, fallback: publicCommentsFallback }],
  ["/api/public/questions", { POST: publicQuestionPost, fallback: publicQuestionFallback }],
  ["/api/public/answers", { GET: publicAnswersGet, fallback: publicAnswersFallback }],
  ["/api/public/submissions", { GET: publicSubmissionsGet, POST: publicSubmissionsPost, fallback: publicSubmissionsFallback }],
  ["/api/public/suggestions", { POST: publicSuggestionsPost, fallback: publicSuggestionsFallback }],
]);

function canonicalPath(pathname) {
  let path = pathname;
  while (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path || "/";
}

async function dispatch(context) {
  const pathname = canonicalPath(new URL(context.request.url).pathname);
  const route = ROUTES.get(pathname);
  if (!route) return errorResponse("API endpoint পাওয়া যায়নি।", 404);
  const handler = route[context.request.method] || route.fallback;
  return handler(context);
}

function publicMethods(route) {
  return Object.keys(route || {}).filter((method) => ["GET", "POST"].includes(method));
}

function publicCorsHeaders(request, env, methods = []) {
  const headers = new Headers({ Vary: "Origin" });
  const origin = request.headers.get("Origin");
  if (origin && isAllowedAdminOrigin(request, env)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", [...methods, "OPTIONS"].join(", "));
    headers.set("Access-Control-Allow-Headers", "Accept, Content-Type");
    headers.set("Access-Control-Max-Age", "86400");
  }
  return headers;
}

function withPublicCors(response, request, env, methods = []) {
  const headers = new Headers(response.headers);
  for (const [name, value] of publicCorsHeaders(request, env, methods)) headers.set(name, value);
  const vary = (response.headers.get("Vary") || "").split(",").map((value) => value.trim()).filter(Boolean);
  if (!vary.some((value) => value.toLowerCase() === "origin")) vary.push("Origin");
  headers.set("Vary", vary.join(", "));
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function publicPreflight(request, env, methods) {
  const origin = request.headers.get("Origin");
  const method = (request.headers.get("Access-Control-Request-Method") || "").toUpperCase();
  const requestedHeaders = (request.headers.get("Access-Control-Request-Headers") || "")
    .split(",").map((header) => header.trim().toLowerCase()).filter(Boolean);
  const allowedHeaders = new Set(["accept", "content-type"]);
  if (!origin || !isAllowedAdminOrigin(request, env) || !methods.includes(method)
    || requestedHeaders.some((header) => !allowedHeaders.has(header))) {
    return withPublicCors(errorResponse("এই উৎস থেকে public API অনুরোধ অনুমোদিত নয়।", 403), request, env, methods);
  }
  const headers = publicCorsHeaders(request, env, methods);
  headers.set("Vary", "Origin, Access-Control-Request-Method, Access-Control-Request-Headers");
  return new Response(null, { status: 204, headers });
}

export default {
  async scheduled(_event, env, context) {
    context.waitUntil(pruneSecurityEvents(env).catch(() => {}));
  },
  async fetch(request, env, executionContext) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) {
      if (url.pathname === "/") return Response.redirect(new URL("/admin/", url), 302);
      if (!env.ASSETS) return new Response("Static assets binding is not configured.", { status: 500 });
      return env.ASSETS.fetch(request);
    }

    if (url.pathname.startsWith("/api/public/")) {
      if (request.headers.get("Origin") && !isAllowedAdminOrigin(request, env)) {
        return errorResponse("এই উৎস থেকে public API অনুরোধ অনুমোদিত নয়।", 403);
      }
      const route = PUBLIC_ROUTES.get(canonicalPath(url.pathname));
      const methods = publicMethods(route);
      if (request.method === "OPTIONS") return publicPreflight(request, env, methods);
      if (!route) return withPublicCors(errorResponse("Public API endpoint পাওয়া যায়নি।", 404), request, env, methods);
      const context = { request, env, params: {}, data: {} };
      const handler = route[request.method] || route.fallback;
      return withPublicCors(await handler(context), request, env, methods);
    }

    const context = {
      request,
      env,
      waitUntil: executionContext?.waitUntil?.bind(executionContext),
      data: {},
      next() {
        return dispatch(context);
      },
    };
    return adminMiddleware(context);
  },
};
