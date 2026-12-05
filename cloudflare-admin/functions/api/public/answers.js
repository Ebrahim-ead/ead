import { listPublishedAnswers } from "../../_shared/feedback-store.mjs";
import { errorResponse, jsonResponse, methodNotAllowed } from "../../_shared/http.mjs";

export async function onRequestGet(context) {
  try {
    return jsonResponse({ answers: await listPublishedAnswers(context.env) });
  } catch {
    return errorResponse("প্রকাশিত উত্তর এই মুহূর্তে লোড করা যাচ্ছে না।", 503);
  }
}

export function onRequest(context) {
  return methodNotAllowed("GET");
}
