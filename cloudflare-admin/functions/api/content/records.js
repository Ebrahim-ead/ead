import { listManagedContent } from "../../_shared/github.mjs";
import { errorResponse, jsonResponse, methodNotAllowed } from "../../_shared/http.mjs";

export async function onRequestGet(context) {
  if (!context.data?.adminIdentity) return errorResponse("অ্যাডমিন পরিচয় যাচাই হয়নি।", 401);
  try {
    const records = await listManagedContent(context.env);
    return jsonResponse({ records });
  } catch (error) {
    return errorResponse(error.message || "কনটেন্ট তালিকা পড়া যায়নি।", 502);
  }
}

export function onRequest(context) {
  return methodNotAllowed("GET");
}
