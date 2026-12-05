import { verifyAdminPasswordRequest } from "../../_shared/admin-auth.mjs";
import { saveAdminContent } from "../../_shared/content-store.mjs";
import { recordAdminActivitySafely } from "../../_shared/activity-store.mjs";
import { validateArticle } from "../../_shared/article.mjs";
import { assertAdminOrigin, errorResponse, jsonResponse, methodNotAllowed } from "../../_shared/http.mjs";

const MAX_REQUEST_BYTES = 320_000;
const SITE_BASE = "https://ebrahim-ead.github.io/ead/";

function statusFor(error) {
  if (Number.isInteger(error?.status)) return error.status;
  if (/CONTENT_DB/.test(error?.message || "")) return 503;
  return 500;
}

export async function onRequestPost(context) {
  try {
    if (!context.data?.adminIdentity) await verifyAdminPasswordRequest(context.request, context.env);
    assertAdminOrigin(context.request, context.env);

    const contentType = context.request.headers.get("Content-Type") || "";
    if (contentType.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
      return errorResponse("অনুরোধের Content-Type application/json হতে হবে।", 415);
    }
    const declaredLength = Number(context.request.headers.get("Content-Length") || 0);
    if (declaredLength > MAX_REQUEST_BYTES) return errorResponse("অনুরোধটি খুব বড়; ৩২০ KB-এর মধ্যে রাখুন।", 413);

    const raw = await context.request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_REQUEST_BYTES) return errorResponse("অনুরোধটি খুব বড়; ৩২০ KB-এর মধ্যে রাখুন।", 413);
    let input;
    try { input = JSON.parse(raw); } catch { return errorResponse("অনুরোধের JSON সঠিক নয়।", 400); }
    if (!input || typeof input !== "object" || Array.isArray(input)) return errorResponse("অনুরোধের তথ্য সঠিক JSON অবজেক্ট নয়।", 400);

    let article;
    try {
      article = validateArticle(input.article);
    } catch (error) {
      return errorResponse(error.message || "প্রবন্ধের তথ্য সঠিক নয়।", 400);
    }
    const status = input.status;
    if (!['draft', 'published'].includes(status)) return errorResponse("খসড়া সংরক্ষণ অথবা প্রকাশ—একটি বেছে নিন।", 400);
    const originalSlug = input.originalSlug === undefined ? null : input.originalSlug;
    if (originalSlug !== null && typeof originalSlug !== "string") return errorResponse("আগের কনটেন্টের slug সঠিক নয়।", 400);
    const originalUpdatedAt = input.originalUpdatedAt === undefined ? null : input.originalUpdatedAt;
    if (originalUpdatedAt !== null && typeof originalUpdatedAt !== "string") return errorResponse("সম্পাদনার ভিত্তি-সংস্করণ সঠিক নয়।", 400);

    const saved = await saveAdminContent(context.env, { article, status, originalSlug, originalUpdatedAt });
    const action = saved.created
      ? status === "published" ? "content.published" : "content.created"
      : saved.previousStatus !== status
        ? status === "published" ? "content.published" : "content.unpublished"
        : "content.updated";
    const activityLogged = await recordAdminActivitySafely(context.env, {
      action,
      entityType: "content",
      entityKey: article.slug,
    });
    const contentUrl = `${SITE_BASE}own-writing.html?slug=${encodeURIComponent(article.slug)}`;
    const message = status === "published"
      ? article.kind === "article"
        ? "প্রকাশিত হয়েছে—প্রবন্ধটি প্রবন্ধ সংকলনের নিয়মিত তালিকায় যুক্ত হয়েছে।"
        : "প্রকাশিত হয়েছে—সাধারণ তথ্যপাতাটি এখন পাঠকের জন্য উপলভ্য।"
      : "খসড়া সংরক্ষিত হয়েছে—প্রকাশ না করা পর্যন্ত এটি পাঠকেরা দেখতে পারবেন না।";
    return jsonResponse({
      ok: true,
      record: saved.record,
      activityLogged,
      ...(status === "published" ? { contentUrl } : {}),
      message,
    }, saved.created ? 201 : 200);
  } catch (error) {
    return errorResponse(error.message || "কনটেন্ট সংরক্ষণ করা যায়নি।", statusFor(error));
  }
}

export function onRequest(context) {
  return methodNotAllowed("POST");
}
