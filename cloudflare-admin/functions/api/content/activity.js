import { listAdminActivity } from "../../_shared/activity-store.mjs";
import { errorResponse, jsonResponse, methodNotAllowed } from "../../_shared/http.mjs";

export async function onRequestGet(context) {
  if (!context.data?.adminIdentity) return errorResponse("অ্যাডমিন পরিচয় যাচাই হয়নি।", 401);
  const url = new URL(context.request.url);
  const requested = url.searchParams.get("limit");
  if (requested !== null && !/^\d{1,3}$/.test(requested)) {
    return errorResponse("কার্যকলাপের তালিকা-সীমা সঠিক নয়।", 400);
  }
  try {
    return jsonResponse({ events: await listAdminActivity(context.env, requested === null ? 50 : Number(requested)) });
  } catch (error) {
    return errorResponse(error.message || "অ্যাডমিন কার্যকলাপ লোড করা যায়নি।", Number.isInteger(error.status) ? error.status : 503);
  }
}

export function onRequest(context) {
  return methodNotAllowed("GET");
}
