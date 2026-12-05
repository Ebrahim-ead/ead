import { verifyAdminPasswordRequest } from "../../_shared/admin-auth.mjs";
import { deleteAdminContent } from "../../_shared/content-store.mjs";
import { recordAdminActivitySafely } from "../../_shared/activity-store.mjs";
import { assertAdminOrigin, errorResponse, jsonResponse, methodNotAllowed } from "../../_shared/http.mjs";

const MAX_REQUEST_BYTES = 2048;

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
    if (declaredLength > MAX_REQUEST_BYTES) return errorResponse("মুছতে চাওয়া অনুরোধটি সঠিক নয়।", 413);

    const raw = await context.request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_REQUEST_BYTES) return errorResponse("মুছতে চাওয়া অনুরোধটি সঠিক নয়।", 413);
    let input;
    try { input = JSON.parse(raw); } catch { return errorResponse("অনুরোধের JSON সঠিক নয়।", 400); }
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return errorResponse("মুছতে চাওয়া খসড়ার তথ্য সঠিক নয়।", 400);
    }

    const result = await deleteAdminContent(context.env, input.slug);
    const activityLogged = await recordAdminActivitySafely(context.env, {
      action: "content.deleted",
      entityType: "content",
      entityKey: result.slug,
    });
    const message = result.status === "published"
      ? "প্রকাশিত কনটেন্টটি সাইট থেকে সরিয়ে স্থায়ীভাবে মুছে ফেলা হয়েছে।"
      : "খসড়াটি স্থায়ীভাবে মুছে ফেলা হয়েছে।";
    return jsonResponse({
      ok: true,
      slug: result.slug,
      status: result.status,
      activityLogged,
      message,
    });
  } catch (error) {
    return errorResponse(error.message || "কনটেন্টটি মুছে ফেলা যায়নি।", statusFor(error));
  }
}

export function onRequest(context) {
  return methodNotAllowed("POST");
}
