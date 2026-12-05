function clone(value) {
  return value ? JSON.parse(JSON.stringify(value)) : null;
}

export class FakeD1 {
  constructor() {
    this.rows = new Map();
    this.comments = new Map();
    this.questions = new Map();
    this.submissions = new Map();
    this.suggestions = new Map();
    this.versions = new Map();
    this.aliases = new Map();
    this.activities = [];
    this.nextVersionId = 1;
    this.nextActivityId = 1;
    this.schemaTables = new Set([
      'admin_content', 'article_comments', 'reader_questions', 'reader_submissions', 'site_suggestions',
      'admin_content_versions', 'admin_content_slug_aliases', 'admin_activity_log',
    ]);
    this.schemaTriggers = new Set([
      'admin_content_versions_after_update', 'admin_content_versions_after_delete',
      'admin_activity_log_retain_latest_1000',
    ]);
  }

  prepare(sql) {
    return new FakeStatement(this, sql);
  }

  async batch(statements) {
    const snapshot = {
      rows: clone([...this.rows.entries()]),
      versions: clone([...this.versions.entries()]),
      aliases: clone([...this.aliases.entries()]),
      activities: clone(this.activities),
      nextVersionId: this.nextVersionId,
      nextActivityId: this.nextActivityId,
    };
    try {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      return results;
    } catch (error) {
      this.rows = new Map(snapshot.rows || []);
      this.versions = new Map(snapshot.versions || []);
      this.aliases = new Map(snapshot.aliases || []);
      this.activities = snapshot.activities || [];
      this.nextVersionId = snapshot.nextVersionId;
      this.nextActivityId = snapshot.nextActivityId;
      throw error;
    }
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
    if (this.sql.includes('FROM sqlite_master')) {
      const name = this.values[0];
      return this.database.schemaTables.has(name) ? { name } : null;
    }
    if (this.sql.includes('FROM admin_content_slug_aliases')) {
      if (!this.database.schemaTables.has('admin_content_slug_aliases')) throw new Error('no such table: admin_content_slug_aliases');
      const [aliasSlug] = this.values;
      return clone(this.database.aliases.get(aliasSlug) || null);
    }
    if (this.sql.includes('FROM admin_activity_log')) {
      if (!this.database.schemaTables.has('admin_activity_log')) throw new Error('no such table: admin_activity_log');
      const [id] = this.values;
      return clone(this.database.activities.find((row) => row.id === Number(id)) || null);
    }
    if (this.sql.includes('FROM admin_content_versions')) {
      const [slug, id] = this.values;
      const row = [...this.database.versions.values()].find((version) => version.slug === slug && version.id === Number(id));
      return clone(row || null);
    }
    if (this.sql.includes('FROM article_comments')) return clone(this.database.comments.get(this.values.at(-1)) || null);
    if (this.sql.includes('FROM reader_questions')) return clone(this.database.questions.get(this.values.at(-1)) || null);
    if (this.sql.includes('FROM site_suggestions')) return clone(this.database.suggestions.get(this.values.at(-1)) || null);
    if (this.sql.includes('FROM reader_submissions')) {
      if (this.sql.includes('WHERE slug = ?')) {
        const row = [...this.database.submissions.values()].find((item) => item.slug === this.values[0]);
        if (!row || row.status !== 'approved') return null;
        if (this.sql.includes('body, sources')) return clone({
          slug: row.slug, author_name: row.author_name, title: row.title, category: row.category,
          excerpt: row.excerpt, body: row.body, sources: row.sources, published_at: row.published_at,
        });
        return clone(row);
      }
      return clone(this.database.submissions.get(this.values.at(-1)) || null);
    }
    const slug = this.values[0];
    const row = this.database.rows.get(slug);
    if (!row || (this.sql.includes("status = 'published'") && row.status !== 'published')) return null;
    if (this.sql.includes('article_json')) return clone(row);
    if (this.sql.includes('created_at') && this.sql.includes('kind') && this.sql.includes('status')) return clone(row);
    if (this.sql.includes('status')) return clone({
      slug: row.slug,
      status: row.status,
      ...(this.sql.includes('updated_at') ? { updated_at: row.updated_at } : {}),
    });
    if (this.sql.includes('created_at')) return clone({
      slug: row.slug,
      kind: row.kind,
      created_at: row.created_at,
      published_at: row.published_at,
      ...(this.sql.includes('updated_at') ? { updated_at: row.updated_at } : {}),
    });
    return clone({ slug: row.slug, kind: row.kind });
  }

  async all() {
    if (!this.sql.startsWith('SELECT')) throw new Error(`Unexpected all() query: ${this.sql}`);
    if (this.sql.includes('FROM sqlite_master')) {
      const tables = [...this.database.schemaTables].map((name) => ({ type: 'table', name }));
      const triggers = [...this.database.schemaTriggers].map((name) => ({ type: 'trigger', name }));
      return { results: [...tables, ...triggers] };
    }
    if (this.sql.includes('FROM admin_activity_log')) {
      if (!this.database.schemaTables.has('admin_activity_log')) throw new Error('no such table: admin_activity_log');
      const limit = Number(this.values[0]) || 50;
      return { results: [...this.database.activities]
        .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
        .slice(0, limit)
        .map(clone) };
    }
    if (this.sql.includes('FROM admin_content_slug_aliases')) {
      if (!this.database.schemaTables.has('admin_content_slug_aliases')) throw new Error('no such table: admin_content_slug_aliases');
      return { results: [...this.database.aliases.values()].map(clone) };
    }
    if (this.sql.includes('FROM admin_content_versions')) return this.allVersions();
    if (this.sql.includes('FROM article_comments')) return this.allFeedback(this.database.comments, 'article_comments');
    if (this.sql.includes('FROM reader_questions')) return this.allFeedback(this.database.questions, 'reader_questions');
    if (this.sql.includes('FROM site_suggestions')) return this.allSuggestions();
    if (this.sql.includes('FROM reader_submissions')) return this.allSubmissions();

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

  allVersions() {
    const slug = this.values[0];
    const limit = Number(this.values[1]) || 20;
    const rows = [...this.database.versions.values()]
      .filter((row) => row.slug === slug)
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
      .slice(0, limit)
      .map(clone);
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

  allSuggestions() {
    const hasStatusFilter = this.sql.includes('WHERE status = ?');
    const status = hasStatusFilter ? this.values[0] : 'all';
    const limit = Number(this.values[hasStatusFilter ? 1 : 0]) || 500;
    const rows = [...this.database.suggestions.values()]
      .filter((row) => status === 'all' || row.status === status)
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id))
      .slice(0, limit)
      .map(clone);
    return { results: rows };
  }

  allSubmissions() {
    const hasStatusFilter = this.sql.includes('WHERE status = ?');
    const approvedOnly = this.sql.includes("status = 'approved'");
    const status = approvedOnly ? 'approved' : hasStatusFilter ? this.values[0] : 'all';
    const limit = Number(this.values[hasStatusFilter ? 1 : 0]) || 500;
    const byPublishedDate = this.sql.includes('ORDER BY published_at DESC');
    const rows = [...this.database.submissions.values()]
      .filter((row) => status === 'all' || row.status === status)
      .sort((a, b) => {
        const left = byPublishedDate ? (a.published_at || '') : a.created_at;
        const right = byPublishedDate ? (b.published_at || '') : b.created_at;
        return right.localeCompare(left) || b.id.localeCompare(a.id);
      })
      .slice(0, limit)
      .map((row) => this.sql.includes('body, sources') ? clone(row) : clone({
        slug: row.slug,
        author_name: row.author_name,
        title: row.title,
        category: row.category,
        excerpt: row.excerpt,
        published_at: row.published_at,
      }));
    return { results: rows };
  }

  addVersion(row) {
    const id = this.database.nextVersionId++;
    this.database.versions.set(id, { id, ...row });
  }

  async run() {
    if (this.sql.startsWith('UPDATE admin_content_slug_aliases SET target_slug = ?')) {
      if (!this.database.schemaTables.has('admin_content_slug_aliases')) throw new Error('no such table: admin_content_slug_aliases');
      const [targetSlug, oldTargetSlug, guardSlug, expectedUpdatedAt] = this.values;
      const guardedRecord = this.database.rows.get(guardSlug);
      if (!guardedRecord || guardedRecord.updated_at !== expectedUpdatedAt) return { success: true, meta: { changes: 0 } };
      let changes = 0;
      for (const [aliasSlug, alias] of this.database.aliases) {
        if (alias.target_slug === oldTargetSlug) {
          this.database.aliases.set(aliasSlug, { ...alias, target_slug: targetSlug });
          changes++;
        }
      }
      return { success: true, meta: { changes } };
    }
    if (this.sql.startsWith('INSERT INTO admin_content_slug_aliases')) {
      if (!this.database.schemaTables.has('admin_content_slug_aliases')) throw new Error('no such table: admin_content_slug_aliases');
      const [aliasSlug, targetSlug, createdAt, guardSlug, expectedUpdatedAt] = this.values;
      const guardedRecord = this.database.rows.get(guardSlug);
      if (!guardedRecord || guardedRecord.updated_at !== expectedUpdatedAt) return { success: true, meta: { changes: 0 } };
      if (this.database.aliases.has(aliasSlug)) throw new Error('UNIQUE constraint failed: admin_content_slug_aliases.alias_slug');
      this.database.aliases.set(aliasSlug, { alias_slug: aliasSlug, target_slug: targetSlug, created_at: createdAt });
      return { success: true, meta: { changes: 1 } };
    }
    if (this.sql.startsWith('DELETE FROM admin_content_slug_aliases')) {
      if (!this.database.schemaTables.has('admin_content_slug_aliases')) throw new Error('no such table: admin_content_slug_aliases');
      const [slug, aliasSlug, guardSlug, expectedStatus, expectedUpdatedAt] = this.values;
      const guardedRecord = this.database.rows.get(guardSlug);
      if (!guardedRecord || guardedRecord.status !== expectedStatus || guardedRecord.updated_at !== expectedUpdatedAt) {
        return { success: true, meta: { changes: 0 } };
      }
      let changes = 0;
      for (const [key, alias] of this.database.aliases) {
        if (alias.target_slug === slug || key === aliasSlug) {
          this.database.aliases.delete(key);
          changes++;
        }
      }
      return { success: true, meta: { changes } };
    }
    if (this.sql.startsWith('INSERT INTO admin_activity_log')) {
      if (!this.database.schemaTables.has('admin_activity_log')) throw new Error('no such table: admin_activity_log');
      const [action, entity_type, entity_key, created_at] = this.values;
      const id = this.database.nextActivityId++;
      this.database.activities.push({ id, action, entity_type, entity_key, actor: 'admin', created_at });
      this.database.activities.sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);
      this.database.activities = this.database.activities.slice(0, 1000);
      return { success: true, meta: { changes: 1 } };
    }
    if (this.sql.startsWith('INSERT INTO admin_content')) {
      const [slug, kind, title, category, subtitle, excerpt, search_text, article_json, status, created_at, updated_at, published_at] = this.values;
      if (this.database.rows.has(slug)) throw new Error('UNIQUE constraint failed: admin_content.slug');
      this.database.rows.set(slug, { slug, kind, title, category, subtitle, excerpt, search_text, article_json, status, created_at, updated_at, published_at });
      return { success: true, meta: { changes: 1 } };
    }
    if (this.sql.startsWith('UPDATE admin_content SET')) {
      const [slug, kind, title, category, subtitle, excerpt, search_text, article_json, status, created_at, updated_at, published_at, originalSlug, expectedUpdatedAt] = this.values;
      const existing = this.database.rows.get(originalSlug);
      if (!existing || (this.sql.includes('AND updated_at = ?') && existing.updated_at !== expectedUpdatedAt)) {
        return { success: true, meta: { changes: 0 } };
      }
      if (slug !== originalSlug && this.database.rows.has(slug)) throw new Error('UNIQUE constraint failed: admin_content.slug');
      const changed = slug !== originalSlug || article_json !== existing.article_json || status !== existing.status;
      if (slug !== originalSlug) {
        for (const version of [...this.database.versions.values()].filter((item) => item.slug === originalSlug)) {
          const { id: ignoredId, ...copy } = version;
          this.addVersion({ ...copy, slug });
        }
        for (const [id, version] of this.database.versions) {
          if (version.slug === originalSlug) this.database.versions.delete(id);
        }
      }
      if (changed) this.addVersion({
        slug,
        kind: existing.kind,
        title: existing.title,
        status: existing.status,
        article_json: existing.article_json,
        created_at: existing.updated_at,
        published_at: existing.published_at,
      });
      this.database.rows.delete(originalSlug);
      this.database.rows.set(slug, { slug, kind, title, category, subtitle, excerpt, search_text, article_json, status, created_at, updated_at, published_at });
      const retained = [...this.database.versions.values()]
        .filter((version) => version.slug === slug)
        .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);
      retained.slice(20).forEach((version) => this.database.versions.delete(version.id));
      return { success: true, meta: { changes: 1 } };
    }
    if (this.sql.startsWith('DELETE FROM admin_content')) {
      const [slug, status, updatedAt] = this.values;
      const existing = this.database.rows.get(slug);
      if (!existing
        || (this.sql.includes('status = ?') && existing.status !== status)
        || (this.sql.includes('updated_at = ?') && existing.updated_at !== updatedAt)) {
        return { success: true, meta: { changes: 0 } };
      }
      this.database.rows.delete(slug);
      for (const [id, version] of this.database.versions) {
        if (version.slug === slug) this.database.versions.delete(id);
      }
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
    if (this.sql.startsWith('INSERT INTO site_suggestions')) {
      const [id, kind, name, contact, body, created_at] = this.values;
      if (this.database.suggestions.has(id)) throw new Error('UNIQUE constraint failed: site_suggestions.id');
      this.database.suggestions.set(id, { id, kind, name, contact, body, status: 'pending', created_at, dismissed_at: null });
      return { success: true, meta: { changes: 1 } };
    }
    if (this.sql.startsWith("UPDATE site_suggestions SET status = 'dismissed'")) {
      const [dismissed_at, id] = this.values;
      const row = this.database.suggestions.get(id);
      if (!row) return { success: true, meta: { changes: 0 } };
      this.database.suggestions.set(id, { ...row, status: 'dismissed', dismissed_at });
      return { success: true, meta: { changes: 1 } };
    }
    if (this.sql.startsWith('INSERT INTO reader_submissions')) {
      const [id, slug, author_name, contact, title, category, excerpt, body, sources, created_at, updated_at] = this.values;
      if (this.database.submissions.has(id)) throw new Error('UNIQUE constraint failed: reader_submissions.id');
      this.database.submissions.set(id, {
        id, slug, author_name, contact, title, category, excerpt, body, sources,
        reviewer_feedback: '', publication_consent: 1, status: 'pending', created_at, updated_at, moderated_at: null, published_at: null,
      });
      return { success: true, meta: { changes: 1 } };
    }
    if (this.sql.startsWith('UPDATE reader_submissions SET reviewer_feedback')) {
      const [reviewer_feedback, updated_at, id] = this.values;
      const row = this.database.submissions.get(id);
      if (!row) return { success: true, meta: { changes: 0 } };
      this.database.submissions.set(id, { ...row, reviewer_feedback, updated_at });
      return { success: true, meta: { changes: 1 } };
    }
    if (this.sql.startsWith('UPDATE reader_submissions SET status')) {
      const [status, reviewer_feedback, updated_at, moderated_at, published_at, id] = this.values;
      const row = this.database.submissions.get(id);
      if (!row) return { success: true, meta: { changes: 0 } };
      this.database.submissions.set(id, { ...row, status, reviewer_feedback, updated_at, moderated_at, published_at });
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
