import { listAdminContent } from "../../_shared/content-store.mjs";
import { errorResponse, jsonResponse, methodNotAllowed } from "../../_shared/http.mjs";

export async function onRequestGet(context) {
  if (!context.data?.adminIdentity) return errorResponse("অ্যাডমিন পরিচয় যাচাই হয়নি।", 401);
  try {
    const records = await listAdminContent(context.env);
    return jsonResponse({ records });
  } catch (error) {
    const status = Number.isInteger(error.status) ? error.status : 502;
    return errorResponse(error.message || "কনটেন্ট তালিকা পড়া যায়নি।", status);
  }
}

export function onRequest(context) {
  return methodNotAllowed("GET");
}
