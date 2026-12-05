import { validateArticle } from "./article.mjs";

const TABLE = "admin_content";
const MAX_RECORDS = 200;

function database(env) {
  if (!env.CONTENT_DB || typeof env.CONTENT_DB.prepare !== "function") {
    const error = new Error("Cloudflare Worker-এ CONTENT_DB D1 binding সেট করা নেই। EAD-এর D1 database bind করে migration চালান।");
    error.status = 503;
    throw error;
  }
  return env.CONTENT_DB;
}

function parseRecord(row) {
  let article;
  try {
    article = validateArticle(JSON.parse(row.article_json));
  } catch {
    throw new Error(`সংরক্ষিত কনটেন্ট রেকর্ডটি পড়া যায়নি: ${row.slug}`);
  }
  if (article.slug !== row.slug || article.kind !== row.kind) {
    throw new Error(`সংরক্ষিত কনটেন্ট রেকর্ডের পরিচিতি মেলেনি: ${row.slug}`);
  }
  return {
    slug: row.slug,
    kind: row.kind,
    title: article.title,
    category: article.category,
    subtitle: article.subtitle,
    excerpt: article.excerpt,
    status: row.status,
    updatedAt: row.updated_at,
    publishedAt: row.published_at,
    article,
  };
}

function parsePublishedSummary(row) {
  if (!row || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.slug || '')
    || !['article', 'page'].includes(row.kind) || row.status !== 'published') return null;
  return {
    slug: row.slug,
    kind: row.kind,
    title: row.title,
    category: row.category,
    subtitle: row.subtitle,
    excerpt: row.excerpt,
    searchText: row.search_text,
    status: row.status,
    updatedAt: row.updated_at,
    publishedAt: row.published_at,
  };
}

export async function listAdminContent(env) {
  const result = await database(env)
    .prepare(`SELECT slug, kind, title, category, excerpt, status, article_json, updated_at, published_at
      FROM ${TABLE} ORDER BY updated_at DESC, slug ASC LIMIT ?`)
    .bind(MAX_RECORDS)
    .all();
  return (result.results || []).map(parseRecord);
}

export async function listPublishedContent(env) {
  const result = await database(env)
    .prepare(`SELECT slug, kind, title, category, subtitle, excerpt, search_text, status, updated_at, published_at
      FROM ${TABLE} WHERE status = 'published' ORDER BY published_at DESC, slug ASC LIMIT ?`)
    .bind(MAX_RECORDS)
    .all();
  return (result.results || []).map(parsePublishedSummary).filter(Boolean);
}

export async function getPublishedContent(env, slug) {
  const row = await database(env)
    .prepare(`SELECT slug, kind, title, category, excerpt, status, article_json, updated_at, published_at
      FROM ${TABLE} WHERE slug = ? AND status = 'published' LIMIT 1`)
    .bind(slug)
    .first();
  return row ? parseRecord(row) : null;
}

export async function saveAdminContent(env, { article, status, originalSlug = null }) {
  if (!["draft", "published"].includes(status)) {
    const error = new Error("কনটেন্টের অবস্থা draft অথবা published হতে হবে।");
    error.status = 400;
    throw error;
  }
  if (originalSlug !== null && (typeof originalSlug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(originalSlug))) {
    const error = new Error("আগের কনটেন্টের slug সঠিক নয়।");
    error.status = 400;
    throw error;
  }

  const db = database(env);
  const existing = originalSlug === null ? null : await db
    .prepare(`SELECT slug, kind, created_at, published_at FROM ${TABLE} WHERE slug = ? LIMIT 1`)
    .bind(originalSlug)
    .first();
  const target = await db
    .prepare(`SELECT slug, kind FROM ${TABLE} WHERE slug = ? LIMIT 1`)
    .bind(article.slug)
    .first();

  if (originalSlug !== null && !existing) {
    const error = new Error("সম্পাদনার জন্য আগের কনটেন্টটি পাওয়া যায়নি; লাইব্রেরি রিফ্রেশ করে আবার চেষ্টা করুন।");
    error.status = 404;
    throw error;
  }
  if (target && target.slug !== originalSlug) {
    const error = new Error("এই slug-এ অন্য কনটেন্ট আছে; আলাদা slug বেছে নিন।");
    error.status = 409;
    throw error;
  }
  if (existing && existing.kind !== article.kind) {
    const error = new Error("একই কনটেন্ট সম্পাদনা করার সময় তার ধরন বদলানো যাবে না।");
    error.status = 409;
    throw error;
  }

  const now = new Date().toISOString();
  const publishedAt = status === "published" ? existing?.published_at || now : null;
  const searchText = [article.title, article.category, article.subtitle, article.excerpt, article.introduction]
    .filter(Boolean).join(" ").slice(0, 480);
  const values = [
    article.slug,
    article.kind,
    article.title,
    article.category,
    article.subtitle,
    article.excerpt,
    searchText,
    JSON.stringify(article),
    status,
    existing?.created_at || now,
    now,
    publishedAt,
  ];

  try {
    if (existing) {
      await db.prepare(`UPDATE ${TABLE} SET
        slug = ?, kind = ?, title = ?, category = ?, subtitle = ?, excerpt = ?, search_text = ?,
        article_json = ?, status = ?, created_at = ?, updated_at = ?, published_at = ?
        WHERE slug = ?`)
        .bind(...values, originalSlug)
        .run();
    } else {
      await db.prepare(`INSERT INTO ${TABLE}
        (slug, kind, title, category, subtitle, excerpt, search_text, article_json, status, created_at, updated_at, published_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(...values)
        .run();
    }
  } catch (error) {
    if (/unique|constraint/i.test(error?.message || "")) {
      const conflict = new Error("এই slug-এ অন্য কনটেন্ট আছে; আলাদা slug বেছে নিন।");
      conflict.status = 409;
      throw conflict;
    }
    throw error;
  }

  return {
    created: !existing,
    record: {
      slug: article.slug,
      kind: article.kind,
      title: article.title,
      category: article.category,
      subtitle: article.subtitle,
      excerpt: article.excerpt,
      status,
      updatedAt: now,
      publishedAt,
      article,
    },
  };
}

export async function deleteAdminContent(env, slug) {
  if (typeof slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 64) {
    const error = new Error("মুছতে চাওয়া কনটেন্টের slug সঠিক নয়।");
    error.status = 400;
    throw error;
  }

  const db = database(env);
  const existing = await db
    .prepare(`SELECT slug, status, updated_at FROM ${TABLE} WHERE slug = ? LIMIT 1`)
    .bind(slug)
    .first();
  if (!existing) {
    const error = new Error("কনটেন্টটি পাওয়া যায়নি; লাইব্রেরি হালনাগাদ করে আবার চেষ্টা করুন।");
    error.status = 404;
    throw error;
  }
  if (!["draft", "published"].includes(existing.status)) {
    const error = new Error("কনটেন্টটির অবস্থা মুছে ফেলার জন্য গ্রহণযোগ্য নয়; লাইব্রেরি হালনাগাদ করুন।");
    error.status = 409;
    throw error;
  }

  // Match both the version and status observed above. A concurrent edit,
  // unpublish, or publish cannot be deleted from a stale Admin screen.
  const result = await db
    .prepare(`DELETE FROM ${TABLE} WHERE slug = ? AND status = ? AND updated_at = ?`)
    .bind(slug, existing.status, existing.updated_at)
    .run();
  const changes = Number(result?.meta?.changes ?? result?.changes ?? 0);
  if (changes !== 1) {
    const error = new Error("কনটেন্টটির অবস্থা বা সংস্করণ বদলে গেছে; লাইব্রেরি হালনাগাদ করে আবার চেষ্টা করুন।");
    error.status = 409;
    throw error;
  }

  return { slug, status: existing.status };
}
