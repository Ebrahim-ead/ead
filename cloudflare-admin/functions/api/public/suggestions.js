import { createSiteSuggestion } from "../../_shared/feedback-store.mjs";
import { validateSiteSuggestion } from "../../_shared/feedback-validation.mjs";
import { readJsonObject } from "../../_shared/request-json.mjs";
import { assertPublicWriteOrigin, errorResponse, jsonResponse, methodNotAllowed } from "../../_shared/http.mjs";

function statusFor(error) {
  if (Number.isInteger(error?.status)) return error.status;
  return 500;
}

export async function onRequestPost(context) {
  try {
    assertPublicWriteOrigin(context.request, context.env);
    const input = validateSiteSuggestion(await readJsonObject(context.request, {
      maxBytes: 24_000,
      label: "পরামর্শ",
    }));
    if (input.spam) return jsonResponse({ ok: true }, 202);
    await createSiteSuggestion(context.env, input);
    return jsonResponse({
      ok: true,
      message: "ধন্যবাদ—আপনার বার্তাটি ব্যক্তিগত Admin ইনবক্সে জমা হয়েছে; এটি public সাইটে প্রকাশ হবে না।",
    }, 201);
  } catch (error) {
    const status = statusFor(error);
    return errorResponse(status >= 500
      ? "পরামর্শটি জমা দেওয়া যায়নি। সংযোগ পরীক্ষা করে পরে আবার চেষ্টা করুন।"
      : error.message, status);
  }
}

export function onRequest(context) {
  return methodNotAllowed("POST");
}
