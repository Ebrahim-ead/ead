import { errorResponse, jsonResponse, methodNotAllowed } from "../../_shared/http.mjs";

const REQUIRED_TABLES = [
  "admin_content",
  "article_comments",
  "reader_questions",
  "reader_submissions",
  "site_suggestions",
  "admin_content_versions",
];
const REQUIRED_TRIGGERS = [
  "admin_content_versions_after_update",
  "admin_content_versions_after_delete",
];

export async function onRequestGet(context) {
  if (!context.data?.adminIdentity) return errorResponse("অ্যাডমিন পরিচয় যাচাই হয়নি।", 401);
  const db = context.env.CONTENT_DB;
  if (!db || typeof db.prepare !== "function") {
    return errorResponse("Cloudflare Worker-এ CONTENT_DB D1 binding সেট করা নেই।", 503);
  }
  try {
    const result = await db.prepare(`SELECT type, name FROM sqlite_master
      WHERE (type = 'table' AND name IN (?, ?, ?, ?, ?, ?))
        OR (type = 'trigger' AND name IN (?, ?))`)
      .bind(...REQUIRED_TABLES, ...REQUIRED_TRIGGERS)
      .all();
    const foundTables = new Set((result.results || []).filter((row) => row.type === "table").map((row) => row.name));
    const foundTriggers = new Set((result.results || []).filter((row) => row.type === "trigger").map((row) => row.name));
    const missingTables = REQUIRED_TABLES.filter((name) => !foundTables.has(name));
    const missingTriggers = REQUIRED_TRIGGERS.filter((name) => !foundTriggers.has(name));
    const ready = missingTables.length === 0 && missingTriggers.length === 0;
    return jsonResponse({
      status: ready ? "ready" : "needs_migration",
      schemaVersion: "0005",
      expectedTableCount: REQUIRED_TABLES.length,
      presentTableCount: foundTables.size,
      missingTables,
      missingTriggers,
      backup: {
        status: "not_monitored",
        detail: "D1 backup-এর শেষ সময় এই Worker পরীক্ষা করে না; repository README-র নিরাপদ export পদ্ধতি অনুসরণ করুন।",
      },
      checkedAt: new Date().toISOString(),
    });
  } catch (error) {
    return errorResponse(error.message || "D1 schema health পরীক্ষা করা যায়নি।", Number.isInteger(error.status) ? error.status : 503);
  }
}

export function onRequest(context) {
  return methodNotAllowed("GET");
}
