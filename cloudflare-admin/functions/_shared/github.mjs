import { validateArticle } from "./article.mjs";

const API_ROOT = "https://api.github.com";
const OWNER = "Ebrahim-ead";
const REPO = "ead";
const CONTENT_BRANCH = "main";
const WRITE_SCOPES = new Set(["atheism.html", "sitemap.xml", "assets/search-index.js", "sw.js"]);
const MAX_FILE_BYTES = 350_000;

export const ADMIN_CONTENT_PREFIX = "content/admin-articles/";

async function githubFetch(env, path, options = {}) {
  if (!env.GITHUB_TOKEN) throw new Error("সার্ভারে GitHub token সেট করা নেই।");
  const headers = new Headers(options.headers || {});
  headers.set("Accept", "application/vnd.github+json");
  headers.set("Authorization", `Bearer ${env.GITHUB_TOKEN}`);
  headers.set("User-Agent", "Ebrahim-ead/ead-content-admin");
  headers.set("X-GitHub-Api-Version", "2022-11-28");
  if (options.body) headers.set("Content-Type", "application/json");
  const response = await fetch(`${API_ROOT}${path}`, { ...options, headers });
  const body = await response.text();
  let parsed;
  try { parsed = body ? JSON.parse(body) : {}; } catch { parsed = { message: body.slice(0, 500) }; }
  if (!response.ok) {
    const detail = typeof parsed.message === "string" ? parsed.message : "GitHub API অনুরোধ ব্যর্থ হয়েছে।";
    throw new Error(`GitHub API (${response.status}): ${detail}`);
  }
  return parsed;
}

function utf8FromBase64(value) {
  const binary = atob(value.replace(/\s/g, ""));
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export async function getMainSnapshot(env) {
  const ref = await githubFetch(env, `/repos/${OWNER}/${REPO}/git/ref/heads/${CONTENT_BRANCH}`);
  const commit = await githubFetch(env, `/repos/${OWNER}/${REPO}/git/commits/${ref.object.sha}`);
  const tree = await githubFetch(env, `/repos/${OWNER}/${REPO}/git/trees/${commit.tree.sha}?recursive=1`);
  if (tree.truncated) throw new Error("GitHub-এর repository tree অসম্পূর্ণ এসেছে; নিরাপদে সম্পাদনা করা যাচ্ছে না।");
  return { commitSha: ref.object.sha, treeSha: commit.tree.sha, tree: tree.tree };
}

export async function readSnapshotFiles(env, snapshot, paths) {
  const byPath = new Map(snapshot.tree.map((item) => [item.path, item]));
  const missing = paths.filter((path) => !byPath.has(path));
  if (missing.length) throw new Error(`GitHub-এ প্রয়োজনীয় ফাইল পাওয়া যায়নি: ${missing.join(", ")}`);
  const entries = await Promise.all(paths.map(async (path) => {
    const blob = await githubFetch(env, `/repos/${OWNER}/${REPO}/git/blobs/${byPath.get(path).sha}`);
    if (blob.encoding !== "base64" || typeof blob.content !== "string") throw new Error(`${path} ফাইলটি পড়া যায়নি।`);
    return [path, utf8FromBase64(blob.content)];
  }));
  return Object.fromEntries(entries);
}

function validateChanges(changes, slug) {
  if (!changes || typeof changes !== "object" || Array.isArray(changes)) throw new Error("GitHub-এ পাঠানোর ফাইলের তালিকা সঠিক নয়।");
  const entries = Object.entries(changes);
  if (entries.length < 1 || entries.length > 12) throw new Error("পরিবর্তিত ফাইলের সংখ্যা সঠিক সীমার মধ্যে নয়।");
  for (const [path, content] of entries) {
    if (typeof content !== "string" || new TextEncoder().encode(content).byteLength > MAX_FILE_BYTES) {
      throw new Error(`${path} ফাইলটি অনুমোদিত আকারের চেয়ে বড়।`);
    }
    const isRootPage = /^([a-z0-9]+(?:-[a-z0-9]+)*)\.html$/.test(path);
    const isAdminData = /^content\/admin-articles\/[a-z0-9]+(?:-[a-z0-9]+)*\.json$/.test(path);
    if (!isRootPage && !isAdminData && !WRITE_SCOPES.has(path)) throw new Error(`অনুমোদিত নয় এমন GitHub path: ${path}`);
  }
  if (!Object.hasOwn(changes, `${slug}.html`) || !Object.hasOwn(changes, `${ADMIN_CONTENT_PREFIX}${slug}.json`)) {
    throw new Error("প্রবন্ধ/পৃষ্ঠা ও তার সম্পাদনাযোগ্য রেকর্ড দুটিই থাকতে হবে।");
  }
  for (const path of ["atheism.html", "sitemap.xml", "assets/search-index.js", "sw.js"]) {
    if (!Object.hasOwn(changes, path)) throw new Error(`প্রয়োজনীয় আপডেট অনুপস্থিত: ${path}`);
  }
  return entries;
}

async function openPullRequest(env, branch) {
  const matches = await githubFetch(env,
    `/repos/${OWNER}/${REPO}/pulls?state=open&head=${encodeURIComponent(`${OWNER}:${branch}`)}&base=${CONTENT_BRANCH}&per_page=10`);
  return matches[0] || null;
}

async function writeBranch(env, snapshot, branch, entries, message) {
  const branchRef = await githubFetch(env, `/repos/${OWNER}/${REPO}/git/ref/heads/${branch}`).catch((error) => {
    if (error.message.includes("(404)")) return null;
    throw error;
  });
  if (branchRef) {
    await githubFetch(env, `/repos/${OWNER}/${REPO}/git/refs/heads/${branch}`, {
      method: "PATCH",
      body: JSON.stringify({ sha: snapshot.commitSha, force: true }),
    });
  } else {
    await githubFetch(env, `/repos/${OWNER}/${REPO}/git/refs`, {
      method: "POST",
      body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: snapshot.commitSha }),
    });
  }

  const blobs = await Promise.all(entries.map(async ([path, content]) => ({
    path,
    mode: "100644",
    type: "blob",
    sha: (await githubFetch(env, `/repos/${OWNER}/${REPO}/git/blobs`, {
      method: "POST",
      body: JSON.stringify({ content, encoding: "utf-8" }),
    })).sha,
  })));
  const tree = await githubFetch(env, `/repos/${OWNER}/${REPO}/git/trees`, {
    method: "POST",
    body: JSON.stringify({ base_tree: snapshot.treeSha, tree: blobs }),
  });
  const commit = await githubFetch(env, `/repos/${OWNER}/${REPO}/git/commits`, {
    method: "POST",
    body: JSON.stringify({ message, tree: tree.sha, parents: [snapshot.commitSha] }),
  });
  await githubFetch(env, `/repos/${OWNER}/${REPO}/git/refs/heads/${branch}`, {
    method: "PATCH",
    body: JSON.stringify({ sha: commit.sha, force: true }),
  });
}

function pullRequestBody(article) {
  return [
    "## অ্যাডমিন প্যানেল থেকে প্রস্তাবিত কনটেন্ট",
    "",
    `- ধরন: ${article.kind === "article" ? "প্রবন্ধ" : "সাধারণ পৃষ্ঠা"}`,
    `- Slug: \`${article.slug}\``,
    "- পৃষ্ঠা, প্রবন্ধ তালিকা, সার্চ সূচি, sitemap ও service-worker shell version হালনাগাদ করা হয়েছে।",
    "- GitHub Actions-এর site validation সফল হলে পর্যালোচনা করে merge করুন।",
    "",
    "> প্রকাশের আগে তথ্যসূত্র, উদ্ধৃতি, বানান, তারিখ ও generated HTML যাচাই করুন।",
  ].join("\n");
}

export async function submitContentPullRequest(env, { article, files, snapshot: suppliedSnapshot = null }) {
  const entries = validateChanges(files, article.slug);
  const snapshot = suppliedSnapshot || await getMainSnapshot(env);
  const filePaths = new Set(snapshot.tree.filter((item) => item.type === "blob").map((item) => item.path));
  const pagePath = `${article.slug}.html`;
  const dataPath = `${ADMIN_CONTENT_PREFIX}${article.slug}.json`;
  const managedRecordExists = filePaths.has(dataPath);
  const existingPage = filePaths.has(pagePath);
  if (existingPage && !managedRecordExists) {
    throw new Error("Այս slug-এ আগে থেকেই সাধারণ সাইট-পৃষ্ঠা আছে; নিরাপত্তার জন্য সেটি ওভাররাইট করা যাবে না।");
  }
  if (managedRecordExists && !existingPage) throw new Error("সম্পাদনাযোগ্য কনটেন্ট রেকর্ড আছে, কিন্তু HTML পৃষ্ঠা নেই।");

  const branch = `admin-content-${article.slug}`;
  const existingPr = await openPullRequest(env, branch);
  await writeBranch(env, snapshot, branch, entries, `কনটেন্ট প্রস্তাব: ${article.title}`);

  if (existingPr) {
    const updated = await githubFetch(env, `/repos/${OWNER}/${REPO}/pulls/${existingPr.number}`, {
      method: "PATCH",
      body: JSON.stringify({ title: `প্রস্তাব: ${article.title}`, body: pullRequestBody(article) }),
    });
    return { number: updated.number, url: updated.html_url, branch, existing: true };
  }

  const created = await githubFetch(env, `/repos/${OWNER}/${REPO}/pulls`, {
    method: "POST",
    body: JSON.stringify({
      title: `প্রস্তাব: ${article.title}`,
      head: branch,
      base: CONTENT_BRANCH,
      body: pullRequestBody(article),
      draft: false,
    }),
  });
  return { number: created.number, url: created.html_url, branch, existing: false };
}

export async function listManagedContent(env) {
  const snapshot = await getMainSnapshot(env);
  const recordPaths = snapshot.tree
    .filter((item) => item.type === "blob" && item.path.startsWith(ADMIN_CONTENT_PREFIX) && item.path.endsWith(".json"))
    .map((item) => item.path)
    .sort((a, b) => b.localeCompare(a))
    .slice(0, 80);
  const records = new Map();
  await Promise.all(recordPaths.map(async (path) => {
    const item = snapshot.tree.find((entry) => entry.path === path);
    const blob = await githubFetch(env, `/repos/${OWNER}/${REPO}/git/blobs/${item.sha}`);
    try {
      const article = validateArticle(JSON.parse(utf8FromBase64(blob.content)));
      const expectedSlug = path.slice(ADMIN_CONTENT_PREFIX.length, -".json".length);
      if (article.slug === expectedSlug) records.set(article.slug, article);
    } catch {
      // Ignore malformed or legacy files rather than exposing unvalidated paths/content in the admin UI.
    }
  }));

  const pulls = await githubFetch(env, `/repos/${OWNER}/${REPO}/pulls?state=open&base=${CONTENT_BRANCH}&per_page=100`);
  const pendingPulls = pulls
    .filter((pull) => pull.head.repo?.full_name === `${OWNER}/${REPO}`
      && /^admin-content-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(pull.head.ref))
    .slice(0, 30);
  await Promise.all(pendingPulls.map(async (pull) => {
    const slug = pull.head.ref.slice("admin-content-".length);
    const path = `${ADMIN_CONTENT_PREFIX}${slug}.json`;
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    let file;
    try {
      file = await githubFetch(env, `/repos/${OWNER}/${REPO}/contents/${encodedPath}?ref=${encodeURIComponent(pull.head.ref)}`);
    } catch (error) {
      if (error.message.includes("(404)")) return;
      throw error;
    }
    if (file.encoding !== "base64" || typeof file.content !== "string") return;
    try {
      const article = validateArticle(JSON.parse(utf8FromBase64(file.content)));
      if (article.slug !== slug) return;
      records.set(slug, { ...article, pending: { number: pull.number, url: pull.html_url } });
    } catch {
      // A non-admin or malformed branch is not an editable draft.
    }
  }));

  return [...records.values()]
    .sort((a, b) => String(b.slug).localeCompare(String(a.slug)))
    .map((article) => ({
      slug: article.slug,
      kind: article.kind,
      title: article.title,
      category: article.category,
      excerpt: article.excerpt,
      article,
      pending: article.pending || null,
    }));
}
