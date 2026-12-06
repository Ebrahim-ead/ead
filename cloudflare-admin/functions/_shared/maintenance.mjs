function database(env) {
  if (!env.CONTENT_DB || typeof env.CONTENT_DB.prepare !== 'function') throw new Error('CONTENT_DB পাওয়া যায়নি।');
  return env.CONTENT_DB;
}

function missingColumn(error, name) {
  return new RegExp(`no such column: (?:site_maintenance\\.)?${name}\\b`, 'i').test(error?.message || '');
}

export async function maintenanceStatus(env) {
  const db = database(env);
  let row;
  let scheduleAvailable = true;
  let reasonAvailable = true;
  try {
    row = await db.prepare('SELECT until_at, start_at, reason FROM site_maintenance WHERE id = 1').first();
  } catch (error) {
    if (missingColumn(error, 'reason')) {
      reasonAvailable = false;
      try { row = await db.prepare('SELECT until_at, start_at FROM site_maintenance WHERE id = 1').first(); }
      catch (startError) {
        if (!missingColumn(startError, 'start_at')) throw startError;
        row = await db.prepare('SELECT until_at FROM site_maintenance WHERE id = 1').first();
        scheduleAvailable = false;
      }
    } else if (missingColumn(error, 'start_at')) {
      row = await db.prepare('SELECT until_at FROM site_maintenance WHERE id = 1').first();
      scheduleAvailable = false;
      reasonAvailable = false;
    } else throw error;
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
    startAt, until, scheduleAvailable, reasonAvailable, reason: row?.reason || '',
  };
}

export async function setMaintenance(env, until, startAt = null, reason = '') {
  const db = database(env);
  try {
    await db.prepare('INSERT INTO site_maintenance (id, until_at, start_at, reason) VALUES (1, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET until_at = excluded.until_at, start_at = excluded.start_at, reason = excluded.reason').bind(until, startAt, reason).run();
  } catch (error) {
    if (!/site_maintenance has no column named (?:reason|start_at)/i.test(error?.message || '')) throw error;
    if (reason) {
      const migrationError = new Error('কারণ সংরক্ষণ করতে D1 migration 0010 প্রয়োজন।');
      migrationError.status = 503;
      throw migrationError;
    }
    try {
      await db.prepare('INSERT INTO site_maintenance (id, until_at, start_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET until_at = excluded.until_at, start_at = excluded.start_at').bind(until, startAt).run();
    } catch (startError) {
      if (!/site_maintenance has no column named start_at/i.test(startError?.message || '')) throw startError;
      if (startAt) {
        const migrationError = new Error('নির্ধারিত সময়ে বন্ধ করতে D1 migration 0008 প্রয়োজন।');
        migrationError.status = 503;
        throw migrationError;
      }
      await db.prepare('INSERT INTO site_maintenance (id, until_at) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET until_at = excluded.until_at').bind(until).run();
    }
  }
  return maintenanceStatus(env);
}
