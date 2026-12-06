import { maintenanceStatus } from '../../_shared/maintenance.mjs';
import { errorResponse, jsonResponse, methodNotAllowed } from '../../_shared/http.mjs';
export async function onRequestGet(context) {
  try { return jsonResponse(await maintenanceStatus(context.env)); }
  catch { return errorResponse('সাইটের অবস্থা জানা যায়নি।', 503); }
}
export function onRequest() { return methodNotAllowed('GET'); }
