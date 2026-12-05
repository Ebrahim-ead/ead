import { isPublicArticle } from "../../_shared/article-access.mjs";
import { createArticleComment, listPublishedComments } from "../../_shared/feedback-store.mjs";
import { validateFeedbackSlug, validatePublicComment } from "../../_shared/feedback-validation.mjs";
import { readJsonObject } from "../../_shared/request-json.mjs";
import { assertPublicWriteOrigin, errorResponse, jsonResponse, methodNotAllowed } from "../../_shared/http.mjs";

function statusFor(error) {
  if (Number.isInteger(error?.status)) return error.status;
  return 500;
}

export async function onRequestGet(context) {
  try {
    const rawSlug = new URL(context.request.url).searchParams.get("slug") || "";
    let slug;
    try { slug = validateFeedbackSlug(rawSlug); }
    catch (error) { return errorResponse(error.message, 400); }
    if (!await isPublicArticle(context.env, slug)) return errorResponse("প্রকাশিত প্রবন্ধটি পাওয়া যায়নি।", 404);
    return jsonResponse({ comments: await listPublishedComments(context.env, slug) });
  } catch (error) {
    const status = statusFor(error);
    return errorResponse(status >= 500 ? "মন্তব্য এই মুহূর্তে লোড করা যাচ্ছে না।" : error.message, status);
  }
}

export async function onRequestPost(context) {
  try {
    assertPublicWriteOrigin(context.request, context.env);
    const input = validatePublicComment(await readJsonObject(context.request, { maxBytes: 12_000, label: "মন্তব্য" }));
    if (input.spam) return jsonResponse({ ok: true }, 202);
    if (!await isPublicArticle(context.env, input.slug)) return errorResponse("প্রকাশিত প্রবন্ধটি পাওয়া যায়নি।", 404);
    await createArticleComment(context.env, input);
    return jsonResponse({
      ok: true,
      message: "ধন্যবাদ—মন্তব্যটি অ্যাডমিন অনুমোদনের পর প্রবন্ধে প্রকাশিত হবে।",
    }, 201);
  } catch (error) {
    const status = statusFor(error);
    return errorResponse(status >= 500 ? "মন্তব্য জমা দেওয়া যায়নি। পরে আবার চেষ্টা করুন।" : error.message, status);
  }
}

export function onRequest(context) {
  return methodNotAllowed("GET, POST");
}
