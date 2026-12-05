import { errorResponse, jsonResponse, methodNotAllowed } from "../_shared/http.mjs";

export async function onRequestGet(context) {
  const identity = context.data?.adminIdentity;
  if (!identity) return errorResponse("অ্যাডমিন পরিচয় যাচাই হয়নি।", 401);
  return jsonResponse({
    email: identity.email,
    repository: "Ebrahim-ead/ead",
    publishFlow: "GitHub pull request → review and merge → GitHub Pages",
  });
}

export function onRequest(context) {
  return methodNotAllowed("GET");
}
