import { verifyAdminPasswordRequest } from "../../_shared/admin-auth.mjs";
import { buildSiteChanges } from "../../_shared/site-builder.mjs";
import { validateArticle } from "../../_shared/article.mjs";
import { assertAdminOrigin, errorResponse, jsonResponse, methodNotAllowed } from "../../_shared/http.mjs";
import { ADMIN_CONTENT_PREFIX, getMainSnapshot, readSnapshotFiles, submitContentPullRequest } from "../../_shared/github.mjs";

const MAX_REQUEST_BYTES = 320_000;
const SITE_INPUT_PATHS = [
  "contingency-argument.html",
  "atheism.html",
  "sitemap.xml",
  "assets/search-index.js",
  "sw.js",
];

function statusFor(error) {
  const message = error.message || "কনটেন্ট জমা দেওয়া যায়নি।";
  if (Number.isInteger(error.status)) return error.status;
  if (message.includes("পরিবেশ-ভেরিয়েবল") || message.includes("token সেট করা নেই")) return 503;
  if (message.startsWith("GitHub API (401)") || message.startsWith("GitHub API (403)")) return 502;
  if (message.startsWith("GitHub API (")) return 502;
  return 400;
}

export async function onRequestPost(context) {
  try {
    let identity = context.data?.adminIdentity;
    if (!identity) identity = await verifyAdminPasswordRequest(context.request, context.env);
    assertAdminOrigin(context.request, context.env);

    const contentType = context.request.headers.get("Content-Type") || "";
    if (contentType.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
      return errorResponse("অনুরোধের Content-Type application/json হতে হবে।", 415);
    }
    const declaredLength = Number(context.request.headers.get("Content-Length") || 0);
    if (declaredLength > MAX_REQUEST_BYTES) return errorResponse("অনুরোধটি খুব বড়; ৩২০ KB-এর মধ্যে রাখুন।", 413);

    const raw = await context.request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_REQUEST_BYTES) return errorResponse("অনুরোধটি খুব বড়; ৩২০ KB-এর মধ্যে রাখুন।", 413);
    let input;
    try { input = JSON.parse(raw); } catch { return errorResponse("অনুরোধের JSON সঠিক নয়।", 400); }
    const article = validateArticle(input);

    const snapshot = await getMainSnapshot(context.env);
    const paths = new Set(snapshot.tree.filter((item) => item.type === "blob").map((item) => item.path));
    const pagePath = `${article.slug}.html`;
    const recordPath = `${ADMIN_CONTENT_PREFIX}${article.slug}.json`;
    const pageExists = paths.has(pagePath);
    const recordExists = paths.has(recordPath);
    if (pageExists && !recordExists) {
      return errorResponse("এই slug-এ আগে থেকেই সাধারণ সাইট-পৃষ্ঠা আছে। সেটি নিরাপদে সম্পাদনার জন্য আলাদা import প্রয়োজন।", 409);
    }
    if (recordExists && !pageExists) return errorResponse("এই slug-এর সম্পাদনাযোগ্য রেকর্ড আছে, কিন্তু HTML পৃষ্ঠা নেই।", 409);

    if (recordExists) {
      const [storedRecord] = await readSnapshotFiles(context.env, snapshot, [recordPath]);
      let saved;
      try { saved = JSON.parse(storedRecord[recordPath]); } catch { throw new Error("আগের কনটেন্ট রেকর্ডটি পড়া যায়নি।"); }
      if (saved.slug !== article.slug || saved.kind !== article.kind) {
        return errorResponse("Slug বা কনটেন্টের ধরন আগের রেকর্ডের সঙ্গে মেলে না।", 409);
      }
    }

    const files = await readSnapshotFiles(context.env, snapshot, SITE_INPUT_PATHS);
    const changes = buildSiteChanges({
      template: files["contingency-argument.html"],
      atheism: files["atheism.html"],
      sitemap: files["sitemap.xml"],
      searchIndex: files["assets/search-index.js"],
      sw: files["sw.js"],
    }, article);
    const pullRequest = await submitContentPullRequest(context.env, { article, files: changes, snapshot });
    return jsonResponse({
      ok: true,
      pullRequest,
      pageUrl: `https://ebrahim-ead.github.io/ead/${article.slug}.html`,
      message: pullRequest.existing
        ? "আগের open pull request-টি নতুন কনটেন্ট দিয়ে হালনাগাদ হয়েছে।"
        : "পর্যালোচনার জন্য pull request তৈরি হয়েছে। merge না হওয়া পর্যন্ত সাইটে প্রকাশ হবে না।",
    }, 201);
  } catch (error) {
    const message = error.message || "কনটেন্ট জমা দেওয়া যায়নি।";
    return errorResponse(message, statusFor(error));
  }
}

export function onRequest(context) {
  return methodNotAllowed("POST");
}
