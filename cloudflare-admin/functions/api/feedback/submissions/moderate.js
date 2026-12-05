import { moderateReaderSubmission } from "../../../_shared/submission-store.mjs";
import { recordAdminActivitySafely } from "../../../_shared/activity-store.mjs";
import { validateModerationInput } from "../../../_shared/feedback-validation.mjs";
import { readJsonObject } from "../../../_shared/request-json.mjs";
import { assertAdminOrigin, errorResponse, jsonResponse, methodNotAllowed } from "../../../_shared/http.mjs";

export async function onRequestPost(context) {
  if (!context.data?.adminIdentity) return errorResponse("অ্যাডমিন পরিচয় যাচাই হয়নি।", 401);
  try {
    assertAdminOrigin(context.request, context.env);
    const input = validateModerationInput(await readJsonObject(context.request, {
      maxBytes: 12_000,
      label: "লেখা moderation অনুরোধ",
    }), { submission: true });
    const result = await moderateReaderSubmission(context.env, input);
    const activityLogged = await recordAdminActivitySafely(context.env, {
      action: input.status === undefined ? "submission.reviewed" : `submission.${result.status}`,
      entityType: "submission",
      entityKey: result.id,
    });
    return jsonResponse({ ok: true, submission: result, activityLogged });
  } catch (error) {
    const status = Number.isInteger(error.status) ? error.status : 502;
    return errorResponse(error.message || "লেখাটির অবস্থা বদলানো যায়নি।", status);
  }
}

export function onRequest(context) {
  return methodNotAllowed("POST");
}
