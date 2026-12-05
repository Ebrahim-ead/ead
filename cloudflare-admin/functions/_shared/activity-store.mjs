const ACTIONS = new Set([
  "content.created", "content.published", "content.updated", "content.unpublished", "content.deleted",
  "comment.pending", "comment.approved", "comment.rejected",
  "question.pending", "question.approved", "question.rejected",
  "submission.reviewed", "submission.pending", "submission.approved", "submission.rejected",
  "suggestion.dismissed",
]);
const ENTITY_TYPES = new Set(["content", "comment", "question", "submission", "suggestion"]);
const MAX_ACTIVITY_ROWS = 50;

function database(env) {
  if (!env.CONTENT_DB || typeof env.CONTENT_DB.prepare !== "function") {
    const error = new Error("Cloudflare Worker-এ CONTENT_DB D1 binding সেট করা নেই।");
    error.status = 503;
    throw error;
  }
  return env.CONTENT_DB;
}

export async function recordAdminActivity(env, { action, entityType, entityKey }) {
  if (!ACTIONS.has(action) || !ENTITY_TYPES.has(entityType)
    || typeof entityKey !== "string" || !entityKey.trim() || entityKey.length > 128) {
    const error = new Error("অ্যাডমিন কার্যকলাপের তথ্য সঠিক নয়।");
    error.status = 400;
    throw error;
  }
  await database(env).prepare(`INSERT INTO admin_activity_log
      (action, entity_type, entity_key, actor, created_at)
      VALUES (?, ?, ?, 'admin', ?)`)
    .bind(action, entityType, entityKey, new Date().toISOString())
    .run();
  return true;
}

export async function recordAdminActivitySafely(env, event) {
  try {
    await recordAdminActivity(env, event);
    return true;
  } catch {
    // A missing migration must not turn a completed content write into a 500.
    // Health reports the missing table, and the API/UI tell the admin the event was not retained.
    return false;
  }
}

export async function listAdminActivity(env, requestedLimit = MAX_ACTIVITY_ROWS) {
  const parsed = Number(requestedLimit);
  const limit = Number.isInteger(parsed) ? Math.max(1, Math.min(100, parsed)) : MAX_ACTIVITY_ROWS;
  const result = await database(env).prepare(`SELECT id, action, entity_type, entity_key, actor, created_at
      FROM admin_activity_log ORDER BY created_at DESC, id DESC LIMIT ?`)
    .bind(limit)
    .all();
  return (result.results || []).map((row) => ({
    id: Number(row.id),
    action: row.action,
    entityType: row.entity_type,
    entityKey: row.entity_key,
    actor: row.actor,
    createdAt: row.created_at,
  }));
}
