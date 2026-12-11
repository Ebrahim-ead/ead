import { listSecurityEvents } from '../../_shared/security-log.mjs';
import { errorResponse, jsonResponse, methodNotAllowed } from '../../_shared/http.mjs';

export async function onRequestGet(context) {
  if (!context.data?.adminIdentity) return errorResponse('অ্যাডমিন পরিচয় যাচাই হয়নি।', 401);
  if (typeof context.env.SECURITY_LOG_RATE_LIMITER?.limit !== 'function') return errorResponse('নিরাপত্তা লগ limiter binding অনুপস্থিত।', 503);
  try { return jsonResponse({ events: await listSecurityEvents(context.env) }); }
  catch { return errorResponse('নিরাপত্তা লগ পাওয়া যায়নি। D1 migration 0011 এবং binding পরীক্ষা করুন।', 503); }
}
export function onRequest() { return methodNotAllowed('GET'); }
