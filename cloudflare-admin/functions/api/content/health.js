import { errorResponse, jsonResponse, methodNotAllowed } from "../../_shared/http.mjs";

const REQUIRED_TABLES = [
  "admin_content",
  "article_comments",
  "reader_questions",
  "reader_submissions",
  "site_suggestions",
  "admin_content_versions",
  "admin_content_slug_aliases",
  "admin_activity_log",
];
const REQUIRED_TRIGGERS = [
  "admin_content_versions_after_update",
  "admin_content_versions_after_delete",
  "admin_activity_log_retain_latest_1000",
];
const EXPECTED_DATABASE_NAME = "eadd1";
const EXPECTED_DATABASE_ID = "d63b188d-43d4-406f-9473-b0413217b2b3";

export async function onRequestGet(context) {
  if (!context.data?.adminIdentity) return errorResponse("অ্যাডমিন পরিচয় যাচাই হয়নি।", 401);
  const db = context.env.CONTENT_DB;
  if (!db || typeof db.prepare !== "function") {
    return errorResponse("Cloudflare Worker-এ CONTENT_DB D1 binding সেট করা নেই।", 503);
  }
  try {
    const placeholders = (items) => items.map(() => "?").join(", ");
    const result = await db.prepare(`SELECT type, name FROM sqlite_master
      WHERE (type = 'table' AND name IN (${placeholders(REQUIRED_TABLES)}))
        OR (type = 'trigger' AND name IN (${placeholders(REQUIRED_TRIGGERS)}))`)
      .bind(...REQUIRED_TABLES, ...REQUIRED_TRIGGERS)
      .all();
    const foundTables = new Set((result.results || []).filter((row) => row.type === "table").map((row) => row.name));
    const foundTriggers = new Set((result.results || []).filter((row) => row.type === "trigger").map((row) => row.name));
    const missingTables = REQUIRED_TABLES.filter((name) => !foundTables.has(name));
    const missingTriggers = REQUIRED_TRIGGERS.filter((name) => !foundTriggers.has(name));
    const configuredName = typeof context.env.CONTENT_DB_EXPECTED_NAME === "string" ? context.env.CONTENT_DB_EXPECTED_NAME : "";
    const configuredId = typeof context.env.CONTENT_DB_EXPECTED_ID === "string" ? context.env.CONTENT_DB_EXPECTED_ID : "";
    const identityStatus = !configuredName || !configuredId
      ? "unverified"
      : configuredName === EXPECTED_DATABASE_NAME && configuredId === EXPECTED_DATABASE_ID
        ? "configured"
        : "mismatch";
    const schemaReady = missingTables.length === 0 && missingTriggers.length === 0;
    const ready = schemaReady && identityStatus === "configured";
    const status = identityStatus === "mismatch"
      ? "database_config_mismatch"
      : !schemaReady
        ? "needs_migration"
        : ready
          ? "ready"
          : "database_config_unverified";
    return jsonResponse({
      status,
      schemaVersion: "0006",
      expectedTableCount: REQUIRED_TABLES.length,
      presentTableCount: foundTables.size,
      missingTables,
      missingTriggers,
      database: {
        binding: "CONTENT_DB",
        expectedName: EXPECTED_DATABASE_NAME,
        expectedId: EXPECTED_DATABASE_ID,
        configuredName: configuredName || null,
        configuredId: configuredId || null,
        identityStatus,
        note: "Worker binding-এর প্রকৃত D1 ID runtime-এ introspect করা যায় না; Wrangler config ও Cloudflare Dashboard মিলিয়ে নিশ্চিত করুন।",
      },
      backup: {
        status: "not_monitored",
        detail: "Local backup Worker থেকে দেখা যায় না; backup manifest ও SHA-256 যাচাই করতে tools/check_d1_backups.sh চালান।",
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
