import { maintenanceStatus } from '../../_shared/maintenance.mjs';
import { errorResponse, jsonResponse, methodNotAllowed } from '../../_shared/http.mjs';
export async function onRequestGet(context) {
  try { const status = await maintenanceStatus(context.env); return jsonResponse({ ...status, reason: status.active ? status.reason : '' }); }
  catch { return errorResponse('সাইটের অবস্থা জানা যায়নি।', 503); }
}
export function onRequest() { return methodNotAllowed('GET'); }
