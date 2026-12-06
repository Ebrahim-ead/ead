import { maintenanceStatus, setMaintenance } from '../../_shared/maintenance.mjs';
import { maintenanceHistoryReady } from '../../_shared/maintenance-history.mjs';
import { assertAdminOrigin, errorResponse, jsonResponse, methodNotAllowed } from '../../_shared/http.mjs';
import { readJsonObject } from '../../_shared/request-json.mjs';
import { verifyAdminPasswordRequest } from '../../_shared/admin-auth.mjs';

async function authorize(context) {
  if (!context.data?.adminIdentity) await verifyAdminPasswordRequest(context.request, context.env);
  assertAdminOrigin(context.request, context.env);
}
function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}
export async function onRequestGet(context) {
  try { await authorize(context); return jsonResponse({ ...await maintenanceStatus(context.env), historyAvailable: await maintenanceHistoryReady(context.env) }); }
  catch (error) { return errorResponse(error.message || 'অবস্থা জানা যায়নি।', error.status || 503); }
}
export async function onRequestPost(context) {
  try {
    await authorize(context);
    const input = await readJsonObject(context.request, { maxBytes: 512 });
    const startAt = input.startAt === undefined ? null : input.startAt;
    const now = Date.now();
    if (!Object.hasOwn(input, 'until') || (input.until !== null && (!validDate(input.until) || Date.parse(input.until) <= now))
      || (startAt !== null && (!validDate(startAt) || Date.parse(startAt) <= now || input.until === null || Date.parse(startAt) >= Date.parse(input.until)))) {
      return errorResponse('ভবিষ্যতের সঠিক সময় নির্বাচন করুন; বন্ধের সময় চালুর সময়ের আগে হতে হবে।', 400);
    }
    const historyAvailable = await maintenanceHistoryReady(context.env);
    if (input.until !== null && !historyAvailable) {
      return errorResponse('বন্ধকরণের ইতিহাস সংরক্ষণের জন্য D1 migration 0009 আগে প্রয়োজন।', 503);
    }
    // Emergency release remains possible even if the history schema is unavailable.
    return jsonResponse({ ...await setMaintenance(context.env, input.until, startAt), historyAvailable });
  } catch (error) { return errorResponse(error.message || 'অবস্থা সংরক্ষণ করা যায়নি।', error.status || 503); }
}
export function onRequest() { return methodNotAllowed('GET, POST'); }
