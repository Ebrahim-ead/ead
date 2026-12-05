import { getPublishedSubmission, listPublishedSubmissions, createReaderSubmission } from "../../_shared/submission-store.mjs";
import { validateReaderSubmission, validateReaderSubmissionSlug } from "../../_shared/feedback-validation.mjs";
import { readJsonObject } from "../../_shared/request-json.mjs";
import { assertPublicWriteOrigin, errorResponse, jsonResponse, methodNotAllowed } from "../../_shared/http.mjs";

function statusFor(error) {
  if (Number.isInteger(error?.status)) return error.status;
  return 500;
}

export async function onRequestGet(context) {
  try {
    const params = new URL(context.request.url).searchParams;
    const requestedSlug = params.get("slug");
    if (requestedSlug) {
      const slug = validateReaderSubmissionSlug(requestedSlug);
      const submission = await getPublishedSubmission(context.env, slug);
      return submission
        ? jsonResponse({ submission })
        : errorResponse("প্রকাশিত লেখাটি পাওয়া যায়নি।", 404);
    }
    return jsonResponse({ submissions: await listPublishedSubmissions(context.env) });
  } catch (error) {
    const status = statusFor(error);
    return errorResponse(status >= 500 ? "প্রকাশিত পাঠক-লেখা লোড করা যায়নি।" : error.message, status);
  }
}

export async function onRequestPost(context) {
  try {
    assertPublicWriteOrigin(context.request, context.env);
    const input = validateReaderSubmission(await readJsonObject(context.request, {
      maxBytes: 100_000,
      label: "জমা দেওয়া লেখা",
    }));
    if (input.spam) return jsonResponse({ ok: true }, 202);
    const result = await createReaderSubmission(context.env, input);
    return jsonResponse({
      ok: true,
      message: "লেখাটি Admin-এর কাছে পর্যালোচনার জন্য জমা হয়েছে। অনুমোদন না হওয়া পর্যন্ত এটি প্রকাশিত হবে না।",
      status: result.status,
    }, 201);
  } catch (error) {
    const status = statusFor(error);
    return errorResponse(status >= 500 ? "লেখাটি Admin-এর কাছে জমা দেওয়া যায়নি। পরে আবার চেষ্টা করুন।" : error.message, status);
  }
}

export function onRequest(context) {
  return methodNotAllowed("GET, POST");
}
