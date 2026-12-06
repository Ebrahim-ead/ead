const REQUIRED = new Set([
  'table:site_maintenance_history', 'view:site_maintenance_periods',
  'trigger:site_maintenance_history_insert', 'trigger:site_maintenance_history_update',
  'trigger:site_maintenance_history_delete',
]);
export async function maintenanceHistoryReady(env) {
  if (!env.CONTENT_DB || typeof env.CONTENT_DB.prepare !== 'function') throw new Error('CONTENT_DB পাওয়া যায়নি।');
  const result = await env.CONTENT_DB.prepare(`SELECT type, name, tbl_name FROM sqlite_master
    WHERE name IN ('site_maintenance_history', 'site_maintenance_periods', 'site_maintenance_history_insert',
      'site_maintenance_history_update', 'site_maintenance_history_delete')`).all();
  const present = new Set((result.results || []).filter(row => row.type !== 'trigger' || row.tbl_name === 'site_maintenance').map(row => `${row.type}:${row.name}`));
  return [...REQUIRED].every(name => present.has(name));
}
