#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateArticle } from '../cloudflare-admin/functions/_shared/article.mjs';
import { buildSiteChanges } from '../cloudflare-admin/functions/_shared/site-builder.mjs';
import { submitContentPullRequest } from '../cloudflare-admin/functions/_shared/github.mjs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const article = validateArticle({
  kind: 'article',
  slug: 'github-flow-test',
  title: 'GitHub প্রবাহ পরীক্ষা',
  category: 'দর্শন',
  excerpt: 'একটি যাচাইকৃত test draft.',
  introduction: 'ভূমিকা।',
  sections: [{ heading: 'পরীক্ষা', body: 'লেখা।' }],
});
const files = buildSiteChanges({
  template: read('contingency-argument.html'),
  atheism: read('atheism.html'),
  sitemap: read('sitemap.xml'),
  searchIndex: read('assets/search-index.js'),
  sw: read('sw.js'),
}, article);
const snapshot = { commitSha: 'main-commit-sha', treeSha: 'main-tree-sha', tree: [] };
const calls = [];
let blobCount = 0;
globalThis.fetch = async (input, options = {}) => {
  const url = new URL(input);
  const method = options.method || 'GET';
  const body = options.body ? JSON.parse(options.body) : null;
  calls.push({ url, method, body, headers: new Headers(options.headers) });
  let status = 200;
  let result = {};
  if (url.pathname.endsWith('/pulls') && url.searchParams.get('state') === 'open') {
    result = [];
  } else if (url.pathname.endsWith('/git/ref/heads/admin-content-github-flow-test') && method === 'GET') {
    status = 404;
    result = { message: 'Not Found' };
  } else if (url.pathname.endsWith('/git/refs') && method === 'POST') {
    result = { ref: body.ref, object: { sha: body.sha } };
  } else if (url.pathname.endsWith('/git/blobs') && method === 'POST') {
    blobCount++;
    result = { sha: `blob-${blobCount}` };
  } else if (url.pathname.endsWith('/git/trees') && method === 'POST') {
    result = { sha: 'content-tree-sha' };
  } else if (url.pathname.endsWith('/git/commits') && method === 'POST') {
    result = { sha: 'content-commit-sha' };
  } else if (url.pathname.endsWith('/git/refs/heads/admin-content-github-flow-test') && method === 'PATCH') {
    result = { ref: 'refs/heads/admin-content-github-flow-test', object: { sha: body.sha } };
  } else if (url.pathname.endsWith('/pulls') && method === 'POST') {
    result = { number: 73, html_url: 'https://github.com/Ebrahim-ead/ead/pull/73' };
  } else {
    assert.fail(`Unexpected GitHub API request: ${method} ${url}`);
  }
  return new Response(JSON.stringify(result), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
};

const created = await submitContentPullRequest({ GITHUB_TOKEN: 'test-secret' }, { article, files, snapshot });
assert.equal(created.number, 73);
assert.equal(created.existing, false);
assert.equal(created.branch, 'admin-content-github-flow-test');
assert.equal(blobCount, 6, 'the page and all five supporting files are committed');
assert.equal(calls.filter((call) => call.method === 'POST' && call.url.pathname.endsWith('/pulls')).length, 1);
const commitCall = calls.find((call) => call.method === 'POST' && call.url.pathname.endsWith('/git/commits'));
assert.deepEqual(commitCall.body.parents, [snapshot.commitSha]);
assert.equal(commitCall.body.message, `কনটেন্ট প্রস্তাব: ${article.title}`);
const treeCall = calls.find((call) => call.method === 'POST' && call.url.pathname.endsWith('/git/trees'));
assert.equal(treeCall.body.base_tree, snapshot.treeSha);
assert.deepEqual(new Set(treeCall.body.tree.map((item) => item.path)), new Set(Object.keys(files)));
assert.ok(calls.every((call) => call.headers.get('Authorization') === 'Bearer test-secret'));
assert.ok(calls.every((call) => call.headers.get('User-Agent') === 'Ebrahim-ead/ead-content-admin'), 'Every GitHub REST API request identifies the Worker with a User-Agent');
const prCall = calls.find((call) => call.method === 'POST' && call.url.pathname.endsWith('/pulls'));
assert.equal(prCall.body.base, 'main');
assert.equal(prCall.body.head, 'admin-content-github-flow-test');
assert.match(prCall.body.body, /GitHub Actions/);

const beforeUnsafe = calls.length;
await assert.rejects(
  submitContentPullRequest({ GITHUB_TOKEN: 'test-secret' }, {
    article,
    files: { ...files, 'README.md': 'must never be written' },
    snapshot,
  }),
  /অনুমোদিত নয়/,
);
assert.equal(calls.length, beforeUnsafe, 'a disallowed path is rejected before any GitHub request');

const collisionArticle = validateArticle({ ...article, slug: 'already-owned' });
const collisionFiles = buildSiteChanges({
  template: read('contingency-argument.html'),
  atheism: read('atheism.html'),
  sitemap: read('sitemap.xml'),
  searchIndex: read('assets/search-index.js'),
  sw: read('sw.js'),
}, collisionArticle);
const beforeCollision = calls.length;
await assert.rejects(
  submitContentPullRequest({ GITHUB_TOKEN: 'test-secret' }, {
    article: collisionArticle,
    files: collisionFiles,
    snapshot: { ...snapshot, tree: [{ path: 'already-owned.html', type: 'blob' }] },
  }),
  /ওভাররাইট করা যাবে না/,
);
assert.equal(calls.length, beforeCollision, 'an unmanaged existing page is never overwritten');
console.log('Admin GitHub flow: 18 checks passed.');
