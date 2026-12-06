import { errorResponse, jsonResponse, methodNotAllowed } from '../../_shared/http.mjs';
import { maintenanceHistoryReady } from '../../_shared/maintenance-history.mjs';
import { verifyAdminPasswordRequest } from '../../_shared/admin-auth.mjs';

export async function onRequestGet(context) {
  try {
    if (!context.data?.adminIdentity) await verifyAdminPasswordRequest(context.request, context.env);
    if (!await maintenanceHistoryReady(context.env)) throw new Error('ইতিহাস সংরক্ষণের schema অসম্পূর্ণ।');
    let result;
    try {
      result = await context.env.CONTENT_DB.prepare(`SELECT h.id, h.action, h.recorded_at, h.start_at, h.until_at,
        h.previous_start_at, h.previous_until_at, r.reason FROM site_maintenance_history h
        LEFT JOIN site_maintenance_history_reasons r ON h.id = r.history_id ORDER BY h.id DESC LIMIT 100`).all();
    } catch (error) {
      if (!/no such table: (?:main\.)?site_maintenance_history_reasons/i.test(error?.message || '')) throw error;
      result = await context.env.CONTENT_DB.prepare(`SELECT id, action, recorded_at, start_at, until_at,
        previous_start_at, previous_until_at FROM site_maintenance_history ORDER BY id DESC LIMIT 100`).all();
    }
    const periods = await context.env.CONTENT_DB.prepare(`SELECT id, effective_start_at, effective_end_at, state
      FROM site_maintenance_periods ORDER BY id DESC LIMIT 100`).all();
    const byId = new Map((periods.results || []).map(item => [item.id, item]));
    return jsonResponse({ events: (result.results || []).map(row => {
      const period = byId.get(row.id);
      return { id: row.id, action: row.action, recordedAt: row.recorded_at, startAt: row.start_at,
        until: row.until_at, reason: row.reason || '', previousStartAt: row.previous_start_at, previousUntil: row.previous_until_at,
        period: period ? { startAt: period.effective_start_at, endAt: period.effective_end_at, state: period.state } : null };
    }) });
  } catch (error) {
    if (error.status) return errorResponse(error.message, error.status);
    return errorResponse('বন্ধকরণের ইতিহাস লোড করা যায়নি। D1 migration 0009 এবং সংযোগ পরীক্ষা করুন।', 503);
  }
}
export function onRequest() { return methodNotAllowed('GET'); }
