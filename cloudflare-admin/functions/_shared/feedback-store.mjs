const MAX_ADMIN_ROWS = 500;
const MAX_PUBLIC_COMMENTS = 100;
const MAX_PUBLIC_ANSWERS = 200;

function database(env) {
  if (!env.CONTENT_DB || typeof env.CONTENT_DB.prepare !== "function") {
    const error = new Error("Cloudflare Worker-এ CONTENT_DB D1 binding সেট করা নেই।");
    error.status = 503;
    throw error;
  }
  return env.CONTENT_DB;
}

function statusFilter(status) {
  return ["pending", "approved", "rejected"].includes(status) ? status : "all";
}

export async function createArticleComment(env, { slug, name, body }) {
  const db = database(env);
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  await db.prepare(`INSERT INTO article_comments
      (id, article_slug, name, body, status, created_at, moderated_at)
      VALUES (?, ?, ?, ?, 'pending', ?, NULL)`)
    .bind(id, slug, name, body, createdAt)
    .run();
  return { id, slug, name, body, status: "pending", createdAt };
}

export async function listPublishedComments(env, slug) {
  const result = await database(env)
    .prepare(`SELECT id, article_slug, name, body, created_at
      FROM article_comments WHERE article_slug = ? AND status = 'approved'
      ORDER BY created_at ASC, id ASC LIMIT ?`)
    .bind(slug, MAX_PUBLIC_COMMENTS)
    .all();
  return (result.results || []).map((row) => ({
    id: row.id,
    slug: row.article_slug,
    name: row.name,
    body: row.body,
    createdAt: row.created_at,
  }));
}

export async function listAdminComments(env, status = "all") {
  const db = database(env);
  const filter = statusFilter(status);
  const statement = filter === "all"
    ? db.prepare(`SELECT id, article_slug, name, body, status, created_at, moderated_at
        FROM article_comments ORDER BY created_at DESC, id DESC LIMIT ?`).bind(MAX_ADMIN_ROWS)
    : db.prepare(`SELECT id, article_slug, name, body, status, created_at, moderated_at
        FROM article_comments WHERE status = ? ORDER BY created_at DESC, id DESC LIMIT ?`).bind(filter, MAX_ADMIN_ROWS);
  const result = await statement.all();
  return (result.results || []).map((row) => ({
    id: row.id,
    slug: row.article_slug,
    name: row.name,
    body: row.body,
    status: row.status,
    createdAt: row.created_at,
    moderatedAt: row.moderated_at,
  }));
}

export async function moderateArticleComment(env, { id, status }) {
  const db = database(env);
  const existing = await db.prepare("SELECT id FROM article_comments WHERE id = ? LIMIT 1").bind(id).first();
  if (!existing) {
    const error = new Error("মন্তব্যটি পাওয়া যায়নি; তালিকা আবার হালনাগাদ করুন।");
    error.status = 404;
    throw error;
  }
  const moderatedAt = new Date().toISOString();
  await db.prepare("UPDATE article_comments SET status = ?, moderated_at = ? WHERE id = ?")
    .bind(status, moderatedAt, id)
    .run();
  return { id, status, moderatedAt };
}

export async function createReaderQuestion(env, { name, contact, topic, religiousIdentity, body }) {
  const db = database(env);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await db.prepare(`INSERT INTO reader_questions
      (id, name, contact, topic, religious_identity, body, answer, status, created_at, updated_at, published_at)
      VALUES (?, ?, ?, ?, ?, ?, '', 'pending', ?, ?, NULL)`)
    .bind(id, name, contact, topic, religiousIdentity, body, now, now)
    .run();
  return { id, status: "pending", createdAt: now };
}

export async function listPublishedAnswers(env) {
  const result = await database(env)
    .prepare(`SELECT id, topic, body, answer, published_at
      FROM reader_questions WHERE status = 'approved' AND length(answer) > 0
      ORDER BY published_at DESC, id DESC LIMIT ?`)
    .bind(MAX_PUBLIC_ANSWERS)
    .all();
  return (result.results || []).map((row) => ({
    id: row.id,
    topic: row.topic,
    question: row.body,
    answer: row.answer,
    publishedAt: row.published_at,
  }));
}

export async function listAdminQuestions(env, status = "all") {
  const db = database(env);
  const filter = statusFilter(status);
  const statement = filter === "all"
    ? db.prepare(`SELECT id, name, contact, topic, religious_identity, body, answer, status, created_at, updated_at, published_at
        FROM reader_questions ORDER BY created_at DESC, id DESC LIMIT ?`).bind(MAX_ADMIN_ROWS)
    : db.prepare(`SELECT id, name, contact, topic, religious_identity, body, answer, status, created_at, updated_at, published_at
        FROM reader_questions WHERE status = ? ORDER BY created_at DESC, id DESC LIMIT ?`).bind(filter, MAX_ADMIN_ROWS);
  const result = await statement.all();
  return (result.results || []).map((row) => ({
    id: row.id,
    name: row.name,
    contact: row.contact,
    topic: row.topic,
    religiousIdentity: row.religious_identity,
    question: row.body,
    answer: row.answer,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    publishedAt: row.published_at,
  }));
}

export async function moderateReaderQuestion(env, { id, status, answer }) {
  const db = database(env);
  const existing = await db.prepare("SELECT id, published_at FROM reader_questions WHERE id = ? LIMIT 1").bind(id).first();
  if (!existing) {
    const error = new Error("প্রশ্নটি পাওয়া যায়নি; তালিকা আবার হালনাগাদ করুন।");
    error.status = 404;
    throw error;
  }
  if (status === "approved" && !answer.trim()) {
    const error = new Error("প্রশ্ন প্রকাশের আগে উত্তর লিখুন।");
    error.status = 400;
    throw error;
  }
  const now = new Date().toISOString();
  const publishedAt = status === "approved" ? (existing.published_at || now) : null;
  await db.prepare(`UPDATE reader_questions SET answer = ?, status = ?, updated_at = ?, published_at = ? WHERE id = ?`)
    .bind(answer, status, now, publishedAt, id)
    .run();
  return { id, status, updatedAt: now, publishedAt };
}

function suggestionStatusFilter(status) {
  return ["pending", "dismissed"].includes(status) ? status : "all";
}

export async function createSiteSuggestion(env, { kind, name, contact, body }) {
  const db = database(env);
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  await db.prepare(`INSERT INTO site_suggestions
      (id, kind, name, contact, body, status, created_at, dismissed_at)
      VALUES (?, ?, ?, ?, ?, 'pending', ?, NULL)`)
    .bind(id, kind, name, contact, body, createdAt)
    .run();
  return { id, status: "pending", createdAt };
}

export async function listAdminSuggestions(env, status = "all") {
  const db = database(env);
  const filter = suggestionStatusFilter(status);
  const statement = filter === "all"
    ? db.prepare(`SELECT id, kind, name, contact, body, status, created_at, dismissed_at
        FROM site_suggestions ORDER BY created_at DESC, id DESC LIMIT ?`).bind(MAX_ADMIN_ROWS)
    : db.prepare(`SELECT id, kind, name, contact, body, status, created_at, dismissed_at
        FROM site_suggestions WHERE status = ? ORDER BY created_at DESC, id DESC LIMIT ?`).bind(filter, MAX_ADMIN_ROWS);
  const result = await statement.all();
  return (result.results || []).map((row) => ({
    id: row.id,
    kind: row.kind,
    name: row.name,
    contact: row.contact,
    body: row.body,
    status: row.status,
    createdAt: row.created_at,
    dismissedAt: row.dismissed_at,
  }));
}

export async function dismissSiteSuggestion(env, { id }) {
  const db = database(env);
  const existing = await db.prepare("SELECT id, status, dismissed_at FROM site_suggestions WHERE id = ? LIMIT 1")
    .bind(id)
    .first();
  if (!existing) {
    const error = new Error("পরামর্শটি পাওয়া যায়নি; তালিকা আবার হালনাগাদ করুন।");
    error.status = 404;
    throw error;
  }
  if (existing.status === "dismissed") {
    return { id, status: "dismissed", dismissedAt: existing.dismissed_at };
  }
  const dismissedAt = new Date().toISOString();
  await db.prepare("UPDATE site_suggestions SET status = 'dismissed', dismissed_at = ? WHERE id = ?")
    .bind(dismissedAt, id)
    .run();
  return { id, status: "dismissed", dismissedAt };
}
