import { moderateArticleComment } from "../../../_shared/feedback-store.mjs";
import { recordAdminActivitySafely } from "../../../_shared/activity-store.mjs";
import { validateModerationInput } from "../../../_shared/feedback-validation.mjs";
import { readJsonObject } from "../../../_shared/request-json.mjs";
import { assertAdminOrigin, errorResponse, jsonResponse, methodNotAllowed } from "../../../_shared/http.mjs";

export async function onRequestPost(context) {
  if (!context.data?.adminIdentity) return errorResponse("অ্যাডমিন পরিচয় যাচাই হয়নি।", 401);
  try {
    assertAdminOrigin(context.request, context.env);
    const input = validateModerationInput(await readJsonObject(context.request, { maxBytes: 2_000, label: "Moderation অনুরোধ" }));
    const result = await moderateArticleComment(context.env, input);
    const activityLogged = await recordAdminActivitySafely(context.env, {
      action: `comment.${result.status}`,
      entityType: "comment",
      entityKey: result.id,
    });
    return jsonResponse({ ok: true, comment: result, activityLogged });
  } catch (error) {
    const status = Number.isInteger(error.status) ? error.status : 502;
    return errorResponse(error.message || "মন্তব্যের অবস্থা বদলানো যায়নি।", status);
  }
}

export function onRequest(context) {
  return methodNotAllowed("POST");
}
