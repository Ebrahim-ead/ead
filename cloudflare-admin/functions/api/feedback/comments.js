import { listAdminComments } from "../../_shared/feedback-store.mjs";
import { errorResponse, jsonResponse, methodNotAllowed } from "../../_shared/http.mjs";

export async function onRequestGet(context) {
  if (!context.data?.adminIdentity) return errorResponse("অ্যাডমিন পরিচয় যাচাই হয়নি।", 401);
  try {
    const status = new URL(context.request.url).searchParams.get("status") || "all";
    return jsonResponse({ comments: await listAdminComments(context.env, status) });
  } catch (error) {
    const status = Number.isInteger(error.status) ? error.status : 502;
    return errorResponse(error.message || "মন্তব্যের তালিকা পড়া যায়নি।", status);
  }
}

export function onRequest(context) {
  return methodNotAllowed("GET");
}
