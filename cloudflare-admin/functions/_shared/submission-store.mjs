const MAX_ADMIN_SUBMISSIONS = 500;
const MAX_PUBLIC_SUBMISSIONS = 100;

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

function mapPublicSummary(row) {
  return {
    slug: row.slug,
    authorName: row.author_name,
    title: row.title,
    category: row.category,
    excerpt: row.excerpt,
    publishedAt: row.published_at,
  };
}

function mapPublicArticle(row) {
  return {
    ...mapPublicSummary(row),
    body: row.body,
    sources: row.sources,
  };
}

function mapAdminSubmission(row) {
  return {
    id: row.id,
    slug: row.slug,
    authorName: row.author_name,
    contact: row.contact,
    title: row.title,
    category: row.category,
    excerpt: row.excerpt,
    body: row.body,
    sources: row.sources,
    reviewerFeedback: row.reviewer_feedback || "",
    publicationConsent: Boolean(row.publication_consent),
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    moderatedAt: row.moderated_at,
    publishedAt: row.published_at,
  };
}

export async function createReaderSubmission(env, {
  authorName, contact, title, category, excerpt, body, sources,
}) {
  const db = database(env);
  const id = crypto.randomUUID();
  const slug = `reader-${id.replace(/-/g, "")}`;
  const now = new Date().toISOString();
  await db.prepare(`INSERT INTO reader_submissions
      (id, slug, author_name, contact, title, category, excerpt, body, sources,
       publication_consent, status, created_at, updated_at, moderated_at, published_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending', ?, ?, NULL, NULL)`)
    .bind(id, slug, authorName, contact, title, category, excerpt, body, sources, now, now)
    .run();
  return { ok: true, status: "pending" };
}

export async function listPublishedSubmissions(env) {
  const result = await database(env)
    .prepare(`SELECT slug, author_name, title, category, excerpt, published_at
      FROM reader_submissions WHERE status = 'approved'
      ORDER BY published_at DESC, id DESC LIMIT ?`)
    .bind(MAX_PUBLIC_SUBMISSIONS)
    .all();
  return (result.results || []).map(mapPublicSummary);
}

export async function getPublishedSubmission(env, slug) {
  const row = await database(env)
    .prepare(`SELECT slug, author_name, title, category, excerpt, body, sources, published_at
      FROM reader_submissions WHERE slug = ? AND status = 'approved' LIMIT 1`)
    .bind(slug)
    .first();
  return row ? mapPublicArticle(row) : null;
}

export async function listAdminSubmissions(env, status = "all") {
  const db = database(env);
  const filter = statusFilter(status);
  const statement = filter === "all"
    ? db.prepare(`SELECT id, slug, author_name, contact, title, category, excerpt, body, sources, reviewer_feedback,
        publication_consent, status, created_at, updated_at, moderated_at, published_at
        FROM reader_submissions ORDER BY created_at DESC, id DESC LIMIT ?`).bind(MAX_ADMIN_SUBMISSIONS)
    : db.prepare(`SELECT id, slug, author_name, contact, title, category, excerpt, body, sources, reviewer_feedback,
        publication_consent, status, created_at, updated_at, moderated_at, published_at
        FROM reader_submissions WHERE status = ? ORDER BY created_at DESC, id DESC LIMIT ?`).bind(filter, MAX_ADMIN_SUBMISSIONS);
  const result = await statement.all();
  return (result.results || []).map(mapAdminSubmission);
}

export async function moderateReaderSubmission(env, { id, status, feedback }) {
  const db = database(env);
  const existing = await db.prepare("SELECT id, status, published_at, reviewer_feedback FROM reader_submissions WHERE id = ? LIMIT 1")
    .bind(id)
    .first();
  if (!existing) {
    const error = new Error("লেখাটি পাওয়া যায়নি; তালিকা আবার হালনাগাদ করুন।");
    error.status = 404;
    throw error;
  }
  const now = new Date().toISOString();
  const reviewerFeedback = feedback === undefined ? (existing.reviewer_feedback || "") : feedback;
  if (status === undefined) {
    await db.prepare(`UPDATE reader_submissions
        SET reviewer_feedback = ?, updated_at = ?
        WHERE id = ?`)
      .bind(reviewerFeedback, now, id)
      .run();
    return { id, status: existing.status, updatedAt: now, reviewerFeedback };
  }
  const publishedAt = status === "approved" ? (existing.published_at || now) : null;
  await db.prepare(`UPDATE reader_submissions
      SET status = ?, reviewer_feedback = ?, updated_at = ?, moderated_at = ?, published_at = ?
      WHERE id = ?`)
    .bind(status, reviewerFeedback, now, now, publishedAt, id)
    .run();
  return { id, status, updatedAt: now, moderatedAt: now, publishedAt, reviewerFeedback };
}
