import { maintenanceStatus, setMaintenance } from '../../_shared/maintenance.mjs';
import { maintenanceHistoryReady, maintenanceReasonHistoryReady } from '../../_shared/maintenance-history.mjs';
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
  try {
    await authorize(context);
    const status = await maintenanceStatus(context.env);
    return jsonResponse({ ...status, reasonAvailable: status.reasonAvailable && await maintenanceReasonHistoryReady(context.env), historyAvailable: await maintenanceHistoryReady(context.env) });
  }
  catch (error) { return errorResponse(error.message || 'অবস্থা জানা যায়নি।', error.status || 503); }
}
export async function onRequestPost(context) {
  try {
    await authorize(context);
    const input = await readJsonObject(context.request, { maxBytes: 2048 });
    const startAt = input.startAt === undefined ? null : input.startAt;
    const reason = input.reason === undefined ? '' : input.reason;
    if (typeof reason !== 'string' || reason.length > 200 || /[\u0000-\u001f\u007f]/.test(reason)) {
      return errorResponse('কারণ সর্বোচ্চ ২০০ অক্ষরের এক লাইনের লেখা হতে হবে।', 400);
    }
    const now = Date.now();
    if (!Object.hasOwn(input, 'until') || (input.until !== null && (!validDate(input.until) || Date.parse(input.until) <= now))
      || (startAt !== null && (!validDate(startAt) || Date.parse(startAt) <= now || input.until === null || Date.parse(startAt) >= Date.parse(input.until)))) {
      return errorResponse('ভবিষ্যতের সঠিক সময় নির্বাচন করুন; বন্ধের সময় চালুর সময়ের আগে হতে হবে।', 400);
    }
    const historyAvailable = await maintenanceHistoryReady(context.env);
    if (input.until !== null && !historyAvailable) {
      return errorResponse('বন্ধকরণের ইতিহাস সংরক্ষণের জন্য D1 migration 0009 আগে প্রয়োজন।', 503);
    }
    const reasonHistoryAvailable = await maintenanceReasonHistoryReady(context.env);
    if (input.until !== null && reason.trim() && !reasonHistoryAvailable) {
      return errorResponse('কারণ ও তার ইতিহাস সংরক্ষণের জন্য D1 migration 0010 প্রয়োজন।', 503);
    }
    // Emergency release remains possible even if the history schema is unavailable.
    const status = await setMaintenance(context.env, input.until, startAt, input.until === null ? '' : reason.trim());
    return jsonResponse({ ...status, reasonAvailable: status.reasonAvailable && reasonHistoryAvailable, historyAvailable });
  } catch (error) { return errorResponse(error.message || 'অবস্থা সংরক্ষণ করা যায়নি।', error.status || 503); }
}
export function onRequest() { return methodNotAllowed('GET, POST'); }
