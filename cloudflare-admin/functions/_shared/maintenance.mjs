function database(env) {
  if (!env.CONTENT_DB || typeof env.CONTENT_DB.prepare !== 'function') throw new Error('CONTENT_DB পাওয়া যায়নি।');
  return env.CONTENT_DB;
}

// During a staged deployment, the old table can still serve immediate maintenance.
// Only the specific missing-column error is eligible for this compatibility path.
function missingStartColumn(error) {
  return /no such column: (?:site_maintenance\.)?start_at\b/i.test(error?.message || '');
}

export async function maintenanceStatus(env) {
  const db = database(env);
  let row;
  let scheduleAvailable = true;
  try {
    row = await db.prepare('SELECT until_at, start_at FROM site_maintenance WHERE id = 1').first();
  } catch (error) {
    if (!missingStartColumn(error)) throw error;
    row = await db.prepare('SELECT until_at FROM site_maintenance WHERE id = 1').first();
    scheduleAvailable = false;
  }
  const until = row?.until_at || null;
  const startAt = row?.start_at || null;
  const now = Date.now();
  const end = until ? Date.parse(until) : NaN;
  const start = startAt ? Date.parse(startAt) : null;
  const valid = Number.isFinite(end) && (start === null || Number.isFinite(start));
  return {
    active: Boolean(valid && end > now && (start === null || start <= now)),
    scheduled: Boolean(valid && end > now && start !== null && start > now),
    startAt, until, scheduleAvailable,
  };
}

export async function setMaintenance(env, until, startAt = null) {
  const db = database(env);
  try {
    await db.prepare('INSERT INTO site_maintenance (id, until_at, start_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET until_at = excluded.until_at, start_at = excluded.start_at').bind(until, startAt).run();
  } catch (error) {
    // SQLite reports the INSERT missing-column error differently from SELECT.
    if (!/site_maintenance has no column named start_at/i.test(error?.message || '')) throw error;
    if (startAt) {
      const migrationError = new Error('নির্ধারিত সময়ে বন্ধ করতে D1 migration 0008 প্রয়োজন।');
      migrationError.status = 503;
      throw migrationError;
    }
    await db.prepare('INSERT INTO site_maintenance (id, until_at) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET until_at = excluded.until_at').bind(until).run();
  }
  return maintenanceStatus(env);
}
