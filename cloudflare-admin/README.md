# EAD কনটেন্ট অ্যাডমিন — Worker/D1 direct publish

অ্যাডমিন প্যানেলের স্থায়ী ঠিকানা **`https://ebrahim-ead.github.io/ead/admin.html`**। এই ঠিকানাটি GitHub Pages-এর static `admin.html`; এটি password-protected API calls পাঠায় বর্তমান Cloudflare Worker **`ead-content-admin`**-এ। Admin password যাচাই হয় Worker-এ। লেখা সংরক্ষণ বা প্রকাশের জন্য **GitHub token, GitHub API, Pull Request, review বা merge লাগে না**।

এই branch-এ Worker ও D1 implementation, public reader/search, প্রবন্ধ-মন্তব্য, পাঠক-প্রশ্নোত্তর, পাঠকের নিজের লেখা জমা/preview/approval workflow এবং ব্যক্তিগত সাইট-পরামর্শ/সমস্যা inbox প্রস্তুত। ব্যবহারকারীর দেওয়া database name `eadd1` ও ID `d63b188d-43d4-406f-9473-b0413217b2b3` দিয়ে repository root-এর `wrangler.toml`-এ `CONTENT_DB` binding ঘোষণা করা হয়েছে। **এই config এখনও deploy করা হয়নি; production D1-এ migration, secret বা setting পরিবর্তনও করা হয়নি।** বর্তমানে deployed Worker-এ binding না থাকলে content/feedback API `503` দেবে। Binding deploy করার আগে পাঁচটি D1 migration প্রয়োগ করতে হবে, নইলে table অনুপস্থিত থাকবে।

## প্রকাশনা কীভাবে কাজ করে

1. Admin-এ ১০–২০ অক্ষরের বর্তমান admin password দিয়ে প্রবেশ করুন। যেকোনো অক্ষর/চিহ্ন গ্রহণযোগ্য; password Pages file-এ রাখা হয় না, browser tab-এর memory-তে থাকে এবং logout-এ মুছে যায়।
2. আগের মতো article/page editor-এ শিরোনাম, slug, বিভাগ, লেখা, অধ্যায় ও HTTPS তথ্যসূত্র দিন।
3. **খসড়া সংরক্ষণ** বেছে নিলে D1-এ `draft` হিসেবে থাকবে; public API এবং public site সেটি ফেরত দেয় না।
4. **এখনই প্রকাশ করুন** বেছে নিলে একই Worker সরাসরি D1-এ `published` হিসেবে লেখে। সম্পাদনা, পুনঃপ্রকাশ ও slug rename-ও একই record-এ হয়।
5. প্রকাশিত Admin article `atheism.html`-এর স্বাভাবিক **প্রকাশিত প্রবন্ধ** তালিকায় স্বয়ংক্রিয়ভাবে যুক্ত হয়—আলাদা Admin/নিজস্ব-লেখা section নয়; site-search-এও আসে। Article ও সাধারণ page দুটোই **`https://ebrahim-ead.github.io/ead/own-writing.html?slug=<slug>`**-এ পড়া যায়। `own-writing.html` তালিকায় D1-এর সাধারণ তথ্যপাতা ও অনুমোদিত পাঠক-লেখা থাকে।

Public `/api/public/content` GET endpoint শুধু `published` record দেয়, admin password চায় না, এবং browser CORS-এ configured GitHub Pages origin ছাড়া অন্য origin অনুমোদন করে না। Draft/list/write/admin API-তে আগের admin-password security বজায় থাকে।

## URL, SEO, sitemap ও offline-এর সীমা

EAD public website এখনও GitHub Pages-এর static site। GitHub-এর কোনো token ব্যবহার না করে Worker/D1-এ write করলে GitHub Pages-এ নতুন per-article `.html` file, listing source, search-index file বা sitemap file বদলানো যায় না। তাই direct-published content-এর URL হলো query-based reader route `own-writing.html?slug=...`; এটি `<slug>.html` নয়। আগের static page/URL-গুলো অপরিবর্তিত থাকে।

নতুন পাঠক-পাতাটি static `sitemap.xml`-এ আছে, কিন্তু প্রতিটি D1 article-এর URL sitemap-এ স্বয়ংক্রিয়ভাবে যোগ হয় না। Reader page browser-এ D1 থেকে লেখা নিয়ে DOM তৈরি করে; page title/description/canonical JS-এ হালনাগাদ হয়। JavaScript চালায় না এমন crawler, social-card preview এবং server-rendered SEO-র আচরণ static article-এর সমতুল্য নয়। Site search D1-এর public listing থেকে runtime-এ direct-published লেখা যোগ করে; network/API না থাকলে D1 content search বা load হবে না। D1 content নতুন query URL-এ **offline cache করা হয় না**। এই implementation পুরোনো static article URL, sitemap coverage, SEO বা offline আচরণ সমান রেখেছে—এমন দাবি করে না।

## Production-এ চালুর আগে D1 migration ও deployment

### ১. Database পরিচয় নিশ্চিত করুন

এই branch-এর Wrangler config ব্যবহারকারীর দেওয়া database name `eadd1` ও ID `d63b188d-43d4-406f-9473-b0413217b2b3`-কে EAD-এর `CONTENT_DB` হিসেবে bind করে। Repository change কোনো database তৈরি করেনি। Migration চালানোর আগে Cloudflare dashboard-এ account ও database-এর পরিচয় মিলিয়ে নিন এবং database-এ অপ্রত্যাশিত existing table/data নেই তা পরীক্ষা করুন। অন্য project-এর database—যেমন DAWAH-X-এর `dawahx_comments`—EAD content database ধরে নেওয়া যাবে না।

### ২. Wrangler binding

Repository root-এর `wrangler.toml`-এ `CONTENT_DB`, `eadd1`, প্রদত্ত UUID এবং `cloudflare-admin/migrations` path আগে থেকেই ঘোষিত। Production deployment অবশ্যই এই root Wrangler config ব্যবহার করবে। এটি আলাদা `ead` Worker বা Pages-hosted API নয়। GitHub Pages admin URL, DNS/nameserver, `ADMIN_PASSWORD` secret ও `ADMIN_ALLOWED_ORIGINS` এই branch থেকে বদলানো হয়নি। Wrangler config এখনও deploy করা হয়নি; বর্তমান production Worker-এ binding আছে ধরে নেওয়া যাবে না।

### ৩. Safe backup, migration ও restore workflow

D1 migration Worker deploy-এর সঙ্গে নিজে থেকে চলে না। Schema বদলানো release-এর আগে live database-এর backup নিন; তারপর database identity যাচাই করে Wrangler migration tracker দিয়ে শুধু pending migration প্রয়োগ করুন। Production data বা credentials এই repository-তে রাখা হয় না।

#### Backup (প্রতি schema release ও নিয়মিত বিরতিতে)

1. Cloudflare Dashboard-এ **Storage & databases → D1** খুলে database name `eadd1` এবং ID `d63b188d-43d4-406f-9473-b0413217b2b3` মিলিয়ে নিন। Repository root-এর `wrangler.toml`-এ একই ID bind আছে—দুটো না মিললে থামুন।
2. Repository root থেকে `tools/backup_d1.sh` চালান। Script root Wrangler config-এ expected database ID না পেলে export করতে অস্বীকার করে; `wrangler d1 export eadd1 --remote` চালিয়ে schema/data-সহ SQL dump তৈরি করে `.private-d1-backups/`-এ রাখে। Directory/file permission restrictive (`0700`/`0600`), dump non-empty কি না পরীক্ষা হয় এবং SHA-256 sidecar লেখা হয়।
3. Backup folder `.gitignore`-এ আছে। তবুও `git status`-এ কোনো dump/sidecar দেখা গেলে commit করবেন না। Export-এ পাঠকের private contact, প্রশ্ন ও অন্যান্য ব্যক্তিগত তথ্য থাকতে পারে—encrypted, access-limited storage-এ রাখুন; email/chat/issue/PR-এ পাঠাবেন না। আলাদা নিরাপদ storage-এ আরেক copy রাখুন এবং retention policy অনুযায়ী পুরোনো backup মুছুন।
4. Backup-এর checksum সেই directory-তে গিয়ে `sha256sum -c <backup-basename>.sql.sha256` দিয়ে যাচাই করুন; sidecar-এ শুধু filename থাকে, তাই backup ও checksum আলাদা folder-এ সরালেও পরীক্ষা কাজ করে। এই script production export করে; এই কাজের সময় কোনো remote export চালানো হয়নি।

#### Migration (প্রয়োগের আগে backup ও database ID যাচাই আবশ্যক)

1. `npx wrangler d1 migrations list eadd1 --remote` দিয়ে remote migration history ও pending তালিকা দেখুন। Dashboard-এও database ID যাচাই করুন। অচেনা schema/history, missing binding বা অন্য database দেখালে থামুন।
2. Migrations repository-তে `cloudflare-admin/migrations/`-এ ক্রমানুসারে আছে: `0001_admin_content.sql`, `0002_reader_feedback.sql`, `0003_reader_submissions.sql`, `0004_private_suggestions.sql`, `0005_admin_content_versions.sql`। নতুন `0005` `admin_content_versions` table/index এবং update/delete triggers তৈরি করে; content পরিবর্তন বা publish-state বদলালে আগের পূর্ণ article JSON, title, status ও timestamp সংরক্ষণ করে, প্রতি slug-এ সর্বশেষ ২০টি সংস্করণ রাখে। Slug rename-এ history নতুন slug-এ স্থানান্তর হয়; record স্থায়ীভাবে delete করলে তার history-ও মুছে যায়।
3. History ঠিক থাকলে এবং backup যাচাইয়ের পরেই `npx wrangler d1 migrations apply eadd1 --remote` চালান। Wrangler যে database/migration দেখায় তা পড়ে নিশ্চিত করুন; অচেনা pending SQL বা ভুল ID হলে prompt-এ এগোবেন না। Migration একবারে প্রয়োগ করুন, output সফল কি না দেখুন, তারপর আবার `migrations list` চালিয়ে pending শূন্য নিশ্চিত করুন।
4. Apply ব্যর্থ হলে Worker deploy করবেন না। Migration-এর idempotent `IF NOT EXISTS` clauses পুরোনো table/column-এর schema-সমতা প্রমাণ করে না; নিজে হাতে schema rewrite বা production table drop করবেন না। Error ও backup ID নিয়ে schema যাচাই করে আলাদা repair plan করুন।
5. Worker deploy/merge-এর পরে Admin dashboard-এর **Worker ও D1 সংযোগ** card-এ schema `ready` দেখুন। `needs_migration` হলে card অনুপস্থিত table/trigger-এর নাম ও migration 0005-এর নির্দেশ দেখায়। Health endpoint backup-কে monitor করে না; backup timestamp দেখানো হয় না।

#### Restore / disaster recovery

1. Live D1-এ dump সরাসরি execute করে restore করবেন না: export SQL-এ existing rows, schema ও triggers থাকতে পারে; production database-এ চালালে conflict বা অনিচ্ছাকৃত data overwrite/duplicate হতে পারে। আগে writes বন্ধ/নিয়ন্ত্রিত করার plan, database ID double-check এবং incident backup ছাড়া live restore নয়।
2. Recovery rehearsal-এ Cloudflare-এ **আলাদা disposable D1 database** তৈরি করুন; root `wrangler.toml`-এর production ID বদলাবেন না। Restore target-এর নিজস্ব ID-সহ temporary Wrangler config ব্যবহার করুন এবং সেটি production branch/config-এ commit করবেন না।
3. Temporary config-এর database target Dashboard-এ যাচাই করে dump-টি isolated D1-এ import করুন (Wrangler D1 `execute --remote --file <backup.sql>`). Output, table/trigger counts, `admin_content_versions` history, feedback/submission/suggestion row counts এবং representative public/admin reads যাচাই করুন; private contact data নিরাপদ রাখুন। `sha256sum -c` pass না করলে import করবেন না।
4. Rehearsal সফল হলে actual incident-এ নতুন isolated database-কে staging Worker-এ bind করে smoke-test করুন। Production cutover বা in-place import কেবল owner-এর অনুমোদন, write freeze, fresh pre-restore backup এবং যাচাই করা cutover/rollback plan নিয়ে করুন। GitHub Pages/Worker code merge নিজে D1 backup, migration বা restore চালায় না।

### ৪. তারপর Worker deploy ও যাচাই

Migration সফল এবং `CONTENT_DB` binding ঠিক database-এ আছে নিশ্চিত করার পর normal merge/Cloudflare build flow-তে Worker deploy করুন। **এই session-এ production Worker deploy, remote D1 migration, backup বা restore করা হয়নি**; `ADMIN_PASSWORD` secret-ও পরিবর্তন করা হয়নি। Deployment-এর পরে dashboard health card, library, editor, moderation এবং public reader smoke-test করুন; version history খুলে preview/restore-ও test করুন।

## API ও data contract

- `GET /api/auth` — Worker-এ admin password যাচাইয়ের পর session identity ফেরত দেয়।
- `GET /api/content/records` — auth-protected D1 library; সর্বোচ্চ ২০০ record।
- `POST /api/content/submit` — auth-protected JSON; `article`, `status` (`draft` বা `published`) এবং edit/rename-এর `originalSlug` ও edit-এর `originalUpdatedAt` (আগের record-এর exact `updatedAt`) গ্রহণ করে; mismatch বা concurrent write হলে `409` দিয়ে stale edit থামায়। Server-side `validateArticle`-ই article schema, slug, category, HTTPS references ও size সীমা যাচাই করে।
- `GET /api/content/health` — authenticated D1 schema health; `ready`/`needs_migration`, missing table/trigger এবং schema version ফেরত দেয়। Backup timestamp monitor করে না।
- `GET /api/content/versions?slug=<slug>` এবং `GET /api/content/versions?slug=<slug>&id=<versionId>` — authenticated saved-content history ও full snapshot. Admin থেকে আগের সংস্করণ preview/restore করা যায়; restore-ও optimistic `originalUpdatedAt` check মেনে চলে।
- `POST /api/content/delete` — auth-protected JSON `{slug}`; Admin content `draft` বা `published`—দুই অবস্থাতেই স্থায়ীভাবে মুছে দেয়। Published record মুছে গেলে public listing/detail-এ আর ফেরত আসে না; অজানা slug নিরাপদে প্রত্যাখ্যান করে। এটি পাঠক-লেখা বা অন্য feedback row মুছতে পারে না।
- `GET /api/public/content` — anonymous, lightweight published listing; card metadata ও compact search text ফেরত দেয়, পূর্ণ article body নয়।
- `GET /api/public/content?slug=<slug>` — anonymous published detail; পূর্ণ article ফেরত দেয়, draft বা অজানা slug-এ 404।
- `GET /api/public/submissions` এবং `GET /api/public/submissions?slug=<slug>` — কেবল approved পাঠক-লেখার listing/detail; public response-এ private contact, moderation ID বা consent flag থাকে না।
- `POST /api/public/submissions` — site-origin-only public write; লেখক-নাম, লেখা ও প্রকাশের সম্মতি যাচাই করে আলাদা pending inbox-এ রাখে। Private contact ঐচ্ছিক।
- `GET/POST /api/public/comments` — article slug-এর approved comments পড়ে; valid write pending অবস্থায় D1-এ থাকে। Static article allowlist, scheduled release gate এবং D1-এ `kind=article` ও `published` state access নিয়ন্ত্রণ করে।
- `POST /api/public/questions` — reader questions pending Admin inbox-এ রাখে। `ask.html`-এর আগের FormSubmit email একই সঙ্গে চেষ্টা করা হয়; এক পথ ব্যর্থ হলে অন্যটি বাতিল হয় না।
- `GET /api/public/answers` — শুধু approved প্রশ্ন ও non-empty Admin answer ফেরত দেয়; নাম, email/phone ও religious identity বাদ থাকে। Public route-গুলো শুধু configured site origin থেকে cross-origin browser access মঞ্জুর করে।
- `GET /api/feedback/comments`, `POST /api/feedback/comments/moderate`, `GET /api/feedback/questions`, `POST /api/feedback/questions/moderate`, `GET /api/feedback/submissions`, `POST /api/feedback/submissions/moderate`, `GET /api/feedback/suggestions`, `POST /api/feedback/suggestions/moderate` — password-authenticated Admin inbox/list ও moderation। প্রশ্ন approved করতে উত্তর আবশ্যক; পাঠক-লেখা approved না হওয়া পর্যন্ত public হয় না। Submission moderation endpoint-এ `{id, feedback}` পাঠিয়ে সর্বোচ্চ ২,০০০ অক্ষরের private reviewer feedback save করা যায়; `{id, status, feedback}` একই সঙ্গে মতামত ও moderation state বদলায়। Admin-only `reviewer_feedback`, suggestions এবং contact data public API-তে কখনো ফেরত আসে না। Suggestion moderation-এ `{id}` পাঠালে বার্তাটি `dismissed` archive-এ যায়, delete হয় না।
- `POST /api/public/suggestions` — configured site-origin-only public form; improvement/problem, সর্বোচ্চ ৫,০০০ অক্ষরের বিবরণ এবং ঐচ্ছিক নাম/যোগাযোগ নিয়ে নতুন pending row-কে D1 `site_suggestions` table-এ রাখে। Public suggestions GET/list/detail route নেই; private submissions ও suggestions শুধু Admin inbox-এ ফেরত আসে।
- D1 row-তে structured metadata, compact search field এবং সম্পাদনাযোগ্য সম্পূর্ণ article JSON থাকে। Slug primary key; rename-এ একই record update হয়, নতুন record-এর slug collision হলে 409 দেয়।

## Local checks

Repository root থেকে:

```sh
node tools/test_admin_auth.mjs
node tools/test_admin_content.mjs
node --disable-warning=ExperimentalWarning tools/test_admin_content_versions.mjs
node tools/test_admin_worker.mjs
node tools/test_admin_ui.mjs
node tools/test_feedback.mjs
node tools/test_feedback_ui.mjs
node tools/test_reader_submissions.mjs
node tools/test_suggestions.mjs
node tools/test_suggestions_ui.mjs
node tools/test_own_writing.mjs
node tools/test_search.mjs
npx wrangler deploy --dry-run
```

এসব local/offline test ও dry-run; এগুলো Cloudflare production D1 তৈরি/পরিবর্তন, migration apply, secret update বা deployment করে না।
