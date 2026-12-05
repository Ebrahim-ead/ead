import { listAdminSubmissions } from "../../_shared/submission-store.mjs";
import { errorResponse, jsonResponse, methodNotAllowed } from "../../_shared/http.mjs";

export async function onRequestGet(context) {
  if (!context.data?.adminIdentity) return errorResponse("অ্যাডমিন পরিচয় যাচাই হয়নি।", 401);
  try {
    const status = new URL(context.request.url).searchParams.get("status") || "all";
    return jsonResponse({ submissions: await listAdminSubmissions(context.env, status) });
  } catch (error) {
    const status = Number.isInteger(error.status) ? error.status : 502;
    return errorResponse(error.message || "জমা দেওয়া লেখার তালিকা পড়া যায়নি।", status);
  }
}

export function onRequest(context) {
  return methodNotAllowed("GET");
}
