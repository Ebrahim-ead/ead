import { dismissSiteSuggestion } from "../../../_shared/feedback-store.mjs";
import { recordAdminActivitySafely } from "../../../_shared/activity-store.mjs";
import { validateSuggestionDismissal } from "../../../_shared/feedback-validation.mjs";
import { readJsonObject } from "../../../_shared/request-json.mjs";
import { assertAdminOrigin, errorResponse, jsonResponse, methodNotAllowed } from "../../../_shared/http.mjs";

export async function onRequestPost(context) {
  if (!context.data?.adminIdentity) return errorResponse("অ্যাডমিন পরিচয় যাচাই হয়নি।", 401);
  try {
    assertAdminOrigin(context.request, context.env);
    const input = validateSuggestionDismissal(await readJsonObject(context.request, {
      maxBytes: 2_000,
      label: "পরামর্শ বাতিলের অনুরোধ",
    }));
    const suggestion = await dismissSiteSuggestion(context.env, input);
    const activityLogged = await recordAdminActivitySafely(context.env, {
      action: "suggestion.dismissed",
      entityType: "suggestion",
      entityKey: suggestion.id,
    });
    return jsonResponse({ ok: true, suggestion, activityLogged });
  } catch (error) {
    const status = Number.isInteger(error.status) ? error.status : 502;
    return errorResponse(error.message || "পরামর্শটি বাতিল করা যায়নি।", status);
  }
}

export function onRequest(context) {
  return methodNotAllowed("POST");
}
