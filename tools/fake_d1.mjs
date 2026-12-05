function clone(value) {
  return value ? JSON.parse(JSON.stringify(value)) : null;
}

export class FakeD1 {
  constructor() {
    this.rows = new Map();
    this.comments = new Map();
    this.questions = new Map();
  }

  prepare(sql) {
    return new FakeStatement(this, sql);
  }
}

class FakeStatement {
  constructor(database, sql) {
    this.database = database;
    this.sql = sql.replace(/\s+/g, ' ').trim();
    this.values = [];
  }

  bind(...values) {
    this.values = values;
    return this;
  }

  async first() {
    if (!this.sql.startsWith('SELECT')) throw new Error(`Unexpected first() query: ${this.sql}`);
    if (this.sql.includes('FROM article_comments')) return clone(this.database.comments.get(this.values.at(-1)) || null);
    if (this.sql.includes('FROM reader_questions')) return clone(this.database.questions.get(this.values.at(-1)) || null);
    const slug = this.values[0];
    const row = this.database.rows.get(slug);
    if (!row || (this.sql.includes("status = 'published'") && row.status !== 'published')) return null;
    if (this.sql.includes('article_json')) return clone(row);
    if (this.sql.includes('created_at')) return clone({
      slug: row.slug,
      kind: row.kind,
      created_at: row.created_at,
      published_at: row.published_at,
    });
    return clone({ slug: row.slug, kind: row.kind });
  }

  async all() {
    if (!this.sql.startsWith('SELECT')) throw new Error(`Unexpected all() query: ${this.sql}`);
    if (this.sql.includes('FROM article_comments')) return this.allFeedback(this.database.comments, 'article_comments');
    if (this.sql.includes('FROM reader_questions')) return this.allFeedback(this.database.questions, 'reader_questions');

    const limit = Number(this.values[0]) || 200;
    const byPublishedDate = this.sql.includes('ORDER BY published_at DESC');
    const rows = [...this.database.rows.values()]
      .filter((row) => !this.sql.includes("WHERE status = 'published'") || row.status === 'published')
      .sort((a, b) => (byPublishedDate
        ? b.published_at.localeCompare(a.published_at)
        : b.updated_at.localeCompare(a.updated_at)) || a.slug.localeCompare(b.slug))
      .slice(0, limit)
      .map((row) => this.sql.includes('article_json') ? clone(row) : clone({
        slug: row.slug,
        kind: row.kind,
        title: row.title,
        category: row.category,
        subtitle: row.subtitle,
        excerpt: row.excerpt,
        search_text: row.search_text,
        status: row.status,
        updated_at: row.updated_at,
        published_at: row.published_at,
      }));
    return { results: rows };
  }

  allFeedback(store, table) {
    const bySlug = table === 'article_comments' && this.sql.includes('article_slug = ?');
    const hasStatusFilter = this.sql.includes('WHERE status = ?');
    const approvedOnly = this.sql.includes("status = 'approved'");
    const slug = bySlug ? this.values[0] : null;
    const status = bySlug || approvedOnly ? 'approved' : hasStatusFilter ? this.values[0] : 'all';
    const limit = Number(this.values[bySlug || hasStatusFilter ? 1 : 0]) || 500;
    const ascending = this.sql.includes('ORDER BY created_at ASC');
    const rows = [...store.values()]
      .filter((row) => (!slug || row.article_slug === slug)
        && (status === 'all' || row.status === status)
        && (!this.sql.includes('length(answer) > 0') || Boolean(row.answer && row.answer.trim())))
      .sort((a, b) => {
        const compared = a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);
        return ascending ? compared : -compared;
      })
      .slice(0, limit)
      .map(clone);
    return { results: rows };
  }

  async run() {
    if (this.sql.startsWith('INSERT INTO admin_content')) {
      const [slug, kind, title, category, subtitle, excerpt, search_text, article_json, status, created_at, updated_at, published_at] = this.values;
      if (this.database.rows.has(slug)) throw new Error('UNIQUE constraint failed: admin_content.slug');
      this.database.rows.set(slug, { slug, kind, title, category, subtitle, excerpt, search_text, article_json, status, created_at, updated_at, published_at });
      return { success: true, meta: { changes: 1 } };
    }
    if (this.sql.startsWith('UPDATE admin_content SET')) {
      const [slug, kind, title, category, subtitle, excerpt, search_text, article_json, status, created_at, updated_at, published_at, originalSlug] = this.values;
      const existing = this.database.rows.get(originalSlug);
      if (!existing) return { success: true, meta: { changes: 0 } };
      if (slug !== originalSlug && this.database.rows.has(slug)) throw new Error('UNIQUE constraint failed: admin_content.slug');
      this.database.rows.delete(originalSlug);
      this.database.rows.set(slug, { slug, kind, title, category, subtitle, excerpt, search_text, article_json, status, created_at, updated_at, published_at });
      return { success: true, meta: { changes: 1 } };
    }
    if (this.sql.startsWith('INSERT INTO article_comments')) {
      const [id, article_slug, name, body, created_at] = this.values;
      if (this.database.comments.has(id)) throw new Error('UNIQUE constraint failed: article_comments.id');
      this.database.comments.set(id, { id, article_slug, name, body, status: 'pending', created_at, moderated_at: null });
      return { success: true, meta: { changes: 1 } };
    }
    if (this.sql.startsWith('UPDATE article_comments SET')) {
      const [status, moderated_at, id] = this.values;
      const row = this.database.comments.get(id);
      if (!row) return { success: true, meta: { changes: 0 } };
      this.database.comments.set(id, { ...row, status, moderated_at });
      return { success: true, meta: { changes: 1 } };
    }
    if (this.sql.startsWith('INSERT INTO reader_questions')) {
      const [id, name, contact, topic, religious_identity, body, created_at, updated_at] = this.values;
      if (this.database.questions.has(id)) throw new Error('UNIQUE constraint failed: reader_questions.id');
      this.database.questions.set(id, {
        id, name, contact, topic, religious_identity, body, answer: '', status: 'pending',
        created_at, updated_at, published_at: null,
      });
      return { success: true, meta: { changes: 1 } };
    }
    if (this.sql.startsWith('UPDATE reader_questions SET')) {
      const [answer, status, updated_at, published_at, id] = this.values;
      const row = this.database.questions.get(id);
      if (!row) return { success: true, meta: { changes: 0 } };
      this.database.questions.set(id, { ...row, answer, status, updated_at, published_at });
      return { success: true, meta: { changes: 1 } };
    }
    throw new Error(`Unexpected run() query: ${this.sql}`);
  }
}
