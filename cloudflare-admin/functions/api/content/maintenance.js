import { maintenanceStatus, setMaintenance } from '../../_shared/maintenance.mjs';
import { assertAdminOrigin, errorResponse, jsonResponse, methodNotAllowed } from '../../_shared/http.mjs';
import { readJsonObject } from '../../_shared/request-json.mjs';
import { verifyAdminPasswordRequest } from '../../_shared/admin-auth.mjs';

async function authorize(context) {
  if (!context.data?.adminIdentity) await verifyAdminPasswordRequest(context.request, context.env);
  assertAdminOrigin(context.request, context.env);
}
export async function onRequestGet(context) {
  try { await authorize(context); return jsonResponse(await maintenanceStatus(context.env)); }
  catch (error) { return errorResponse(error.message || 'অবস্থা জানা যায়নি।', error.status || 503); }
}
export async function onRequestPost(context) {
  try {
    await authorize(context);
    const input = await readJsonObject(context.request, { maxBytes: 512 });
    if (!Object.hasOwn(input, 'until') || (input.until !== null && (typeof input.until !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(input.until) || !Number.isFinite(Date.parse(input.until)) || new Date(input.until).toISOString() !== input.until || Date.parse(input.until) <= Date.now()))) {
      return errorResponse('ভবিষ্যতের একটি সঠিক সময় নির্বাচন করুন।', 400);
    }
    return jsonResponse(await setMaintenance(context.env, input.until));
  } catch (error) { return errorResponse(error.message || 'অবস্থা সংরক্ষণ করা যায়নি।', error.status || 503); }
}
export function onRequest() { return methodNotAllowed('GET, POST'); }
