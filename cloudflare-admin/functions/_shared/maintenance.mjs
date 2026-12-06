export async function maintenanceStatus(env) {
  if (!env.CONTENT_DB || typeof env.CONTENT_DB.prepare !== 'function') throw new Error('CONTENT_DB পাওয়া যায়নি।');
  const row = await env.CONTENT_DB.prepare('SELECT until_at FROM site_maintenance WHERE id = 1').first();
  const until = row?.until_at || null;
  return { active: Boolean(until && Date.parse(until) > Date.now()), until };
}

export async function setMaintenance(env, until) {
  if (!env.CONTENT_DB || typeof env.CONTENT_DB.prepare !== 'function') throw new Error('CONTENT_DB পাওয়া যায়নি।');
  await env.CONTENT_DB.prepare('INSERT INTO site_maintenance (id, until_at) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET until_at = excluded.until_at').bind(until).run();
  return maintenanceStatus(env);
}
