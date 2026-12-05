import { getAdminContentVersion, listAdminContentVersions } from "../../_shared/content-store.mjs";
import { errorResponse, jsonResponse, methodNotAllowed } from "../../_shared/http.mjs";

export async function onRequestGet(context) {
  if (!context.data?.adminIdentity) return errorResponse("অ্যাডমিন পরিচয় যাচাই হয়নি।", 401);
  const url = new URL(context.request.url);
  const slug = url.searchParams.get("slug") || "";
  const idValue = url.searchParams.get("id");
  try {
    if (idValue !== null) {
      if (!/^\d{1,12}$/.test(idValue)) return errorResponse("চাওয়া সংস্করণের পরিচয় সঠিক নয়।", 400);
      const version = await getAdminContentVersion(context.env, slug, Number(idValue));
      return jsonResponse({ version });
    }
    const versions = await listAdminContentVersions(context.env, slug);
    return jsonResponse({ versions });
  } catch (error) {
    return errorResponse(error.message || "কনটেন্টের সংস্করণ পড়া যায়নি।", Number.isInteger(error.status) ? error.status : 502);
  }
}

export function onRequest(context) {
  return methodNotAllowed("GET");
}
