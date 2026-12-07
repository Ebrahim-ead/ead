import { sendQuestionEmail } from "../../_shared/question-email.mjs";
import { createReaderQuestion } from "../../_shared/feedback-store.mjs";
import { validateReaderQuestion } from "../../_shared/feedback-validation.mjs";
import { readJsonObject } from "../../_shared/request-json.mjs";
import { assertPublicWriteOrigin, errorResponse, jsonResponse, methodNotAllowed } from "../../_shared/http.mjs";

function statusFor(error) {
  if (Number.isInteger(error?.status)) return error.status;
  return 500;
}

export async function onRequestPost(context) {
  try {
    assertPublicWriteOrigin(context.request, context.env);
    const input = validateReaderQuestion(await readJsonObject(context.request, { maxBytes: 16_000, label: "প্রশ্ন" }));
    if (input.spam) return jsonResponse({ ok: true, email: "suppressed" }, 202);
    await createReaderQuestion(context.env, input);
    const email = await sendQuestionEmail(context.env, input);
    return jsonResponse({
      email,
      ok: true,
      message: "প্রশ্নটি অ্যাডমিন ইনবক্সে জমা হয়েছে।",
    }, 201);
  } catch (error) {
    const status = statusFor(error);
    return errorResponse(status >= 500 ? "প্রশ্ন Admin inbox-এ জমা দেওয়া যায়নি। পরে আবার চেষ্টা করুন।" : error.message, status);
  }
}

export function onRequest(context) {
  return methodNotAllowed("POST");
}
