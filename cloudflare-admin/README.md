# EAD কনটেন্ট অ্যাডমিন — Worker/D1 direct publish

অ্যাডমিন প্যানেলের স্থায়ী ঠিকানা **`https://ebrahim-ead.github.io/ead/admin.html`**। এই ঠিকানাটি GitHub Pages-এর static `admin.html`; এটি password-protected API calls পাঠায় বর্তমান Cloudflare Worker **`ead-content-admin`**-এ। Admin password যাচাই হয় Worker-এ। লেখা সংরক্ষণ বা প্রকাশের জন্য **GitHub token, GitHub API, Pull Request, review বা merge লাগে না**।

এই branch-এ Worker ও D1 implementation, public reader/search, প্রবন্ধ-মন্তব্য, পাঠক-প্রশ্নোত্তর, পাঠকের নিজের লেখা জমা/preview/approval workflow, ব্যক্তিগত সাইট-পরামর্শ/সমস্যা inbox, Admin activity log এবং পুরোনো D1 slug-এর alias সমর্থন প্রস্তুত। ব্যবহারকারীর দেওয়া database name `eadd1` ও ID `d63b188d-43d4-406f-9473-b0413217b2b3` দিয়ে repository root-এর `wrangler.toml`-এ `CONTENT_DB` binding ঘোষণা করা হয়েছে। **এই config এখনও deploy করা হয়নি; production D1-এ migration, secret বা setting পরিবর্তনও করা হয়নি।** বর্তমানে deployed Worker-এ binding না থাকলে content/feedback API `503` দেবে। পূর্ণ এই schema-র জন্য ছয়টি D1 migration লাগে; তবে production migration-এর কঠোর safety gate নিচে দেওয়া আছে—এটি অতিক্রম করে apply করা যাবে না।

## প্রকাশনা কীভাবে কাজ করে

1. Admin-এ ১০–২০ অক্ষরের বর্তমান admin password দিয়ে প্রবেশ করুন। যেকোনো অক্ষর/চিহ্ন গ্রহণযোগ্য; password Pages file-এ রাখা হয় না, browser tab-এর memory-তে থাকে এবং logout-এ মুছে যায়।
2. আগের মতো article/page editor-এ শিরোনাম, slug, বিভাগ, লেখা, অধ্যায় ও HTTPS তথ্যসূত্র দিন।
3. **খসড়া সংরক্ষণ** বেছে নিলে D1-এ `draft` হিসেবে থাকবে; public API এবং public site সেটি ফেরত দেয় না।
4. **এখনই প্রকাশ করুন** বেছে নিলে একই Worker সরাসরি D1-এ `published` হিসেবে লেখে। সম্পাদনা, পুনঃপ্রকাশ ও slug rename-ও একই record-এ হয়।
5. প্রকাশিত Admin article `atheism.html`-এর স্বাভাবিক **প্রকাশিত প্রবন্ধ** তালিকায় স্বয়ংক্রিয়ভাবে যুক্ত হয়—আলাদা Admin/নিজস্ব-লেখা section নয়; site-search-এও আসে। Article ও সাধারণ page দুটোই **`https://ebrahim-ead.github.io/ead/own-writing.html?slug=<slug>`**-এ পড়া যায়। `own-writing.html` তালিকায় D1-এর সাধারণ তথ্যপাতা ও অনুমোদিত পাঠক-লেখা থাকে।

Public `/api/public/content` GET endpoint শুধু `published` record দেয়, admin password চায় না, এবং browser CORS-এ configured GitHub Pages origin ছাড়া অন্য origin অনুমোদন করে না। Draft/list/write/admin API-তে আগের admin-password security বজায় থাকে।

## URL, SEO, sitemap ও offline-এর সীমা

EAD public website এখনও GitHub Pages-এর static site। GitHub-এর কোনো token ব্যবহার না করে Worker/D1-এ write করলে GitHub Pages-এ নতুন per-article `.html` file, listing source, search-index file বা sitemap file বদলানো যায় না। তাই direct-published content-এর URL হলো query-based reader route `own-writing.html?slug=...`; এটি `<slug>.html` নয়। আগের static page/URL-গুলো অপরিবর্তিত থাকে।

নতুন পাঠক-পাতাটি static `sitemap.xml`-এ থাকে। GitHub Actions-এর ছয়-ঘণ্টার public-only refresh job published D1 summaries ও approved reader-writing slugs নিয়ে query-based URL এবং record timestamp যোগ/হালনাগাদ করে; feed ব্যর্থ/অসঠিক হলে বিদ্যমান sitemap অক্ষত থাকে। Job private contact, article body বা Admin token পড়ে না। Reader page browser-এ D1 থেকে লেখা নিয়ে DOM তৈরি করে; page title, description, Open Graph/canonical metadata ও Article JSON-LD JS-এ হালনাগাদ হয়। JavaScript চালায় না এমন crawler, social-card preview এবং server-rendered SEO-র আচরণ static article-এর সমতুল্য নয়। Site search D1-এর public listing থেকে runtime-এ direct-published লেখা যোগ করে; network/API না থাকলে D1 content search বা load হবে না। D1 content নতুন query URL-এ **offline cache করা হয় না**। এই implementation পুরোনো static article URL ও query-route পছন্দ অক্ষুণ্ণ রাখে; sitemap coverage উন্নত হলেও server-rendered SEO বা offline আচরণ static article-এর সমতুল্য—এমন দাবি করে না।

## Production-এ চালুর আগে D1 migration ও deployment

### ১. Database পরিচয় নিশ্চিত করুন

এই branch-এর Wrangler config ব্যবহারকারীর দেওয়া database name `eadd1` ও ID `d63b188d-43d4-406f-9473-b0413217b2b3`-কে EAD-এর `CONTENT_DB` হিসেবে bind করে। Repository change কোনো database তৈরি করেনি। Migration চালানোর আগে Cloudflare dashboard-এ account ও database-এর পরিচয় মিলিয়ে নিন এবং database-এ অপ্রত্যাশিত existing table/data নেই তা পরীক্ষা করুন। অন্য project-এর database—যেমন DAWAH-X-এর `dawahx_comments`—EAD content database ধরে নেওয়া যাবে না।

### ২. Wrangler binding

Repository root-এর `wrangler.toml`-এ `CONTENT_DB`, `eadd1`, প্রদত্ত UUID এবং `cloudflare-admin/migrations` path আগে থেকেই ঘোষিত। Production deployment অবশ্যই এই root Wrangler config ব্যবহার করবে। এটি আলাদা `ead` Worker বা Pages-hosted API নয়। GitHub Pages admin URL, DNS/nameserver, `ADMIN_PASSWORD` secret ও `ADMIN_ALLOWED_ORIGINS` এই branch থেকে বদলানো হয়নি। Wrangler config এখনও deploy করা হয়নি; বর্তমান production Worker-এ binding আছে ধরে নেওয়া যাবে না।

### ৩. Safe backup, migration ও restore workflow

D1 migration Worker deploy-এর সঙ্গে নিজে থেকে চলে না। Schema বদলানো release-এর আগে live database-এর backup নিন; তারপর database identity যাচাই করে Wrangler migration tracker দিয়ে শুধু pending migration প্রয়োগ করুন। Production data বা credentials এই repository-তে রাখা হয় না।

#### Backup (প্রতি schema release ও নিয়মিত বিরতিতে)

1. Cloudflare Dashboard-এ **Storage & databases → D1** খুলে database name `eadd1` এবং ID `d63b188d-43d4-406f-9473-b0413217b2b3` মিলিয়ে নিন। Repository root-এর `wrangler.toml`-এ একই ID bind আছে—দুটো না মিললে থামুন।
2. Repository root থেকে `tools/backup_d1.sh` চালান। Script root Wrangler config-এ expected database ID না পেলে export করতে অস্বীকার করে; `wrangler d1 export eadd1 --remote` চালিয়ে schema/data-সহ SQL dump তৈরি করে `.private-d1-backups/`-এ রাখে। Directory/file permission restrictive (`0700`/`0600`), dump non-empty কি না পরীক্ষা হয়, এবং SHA-256 sidecar ও database identity manifest লেখা হয়।
3. Backup folder `.gitignore`-এ আছে। Export-এ পাঠকের private contact, প্রশ্ন ও অন্যান্য ব্যক্তিগত তথ্য থাকতে পারে। **Backup কেবল local-only থাকবে**—Git, email/chat/issue/PR, GitHub Actions artifact, third-party/cloud/sync storage-এ copy/upload করবেন না; কোনো off-device backup এই workflow তৈরি বা দাবি করে না। Local disk-এর access সীমিত রাখুন।
4. `tools/check_d1_backups.sh` সব SQL/checksum/manifest, database ID ও permission যাচাই করে এবং শেষ verified backup সাত দিনের বেশি পুরোনো হলে failure দেয় (পরিবর্তনযোগ্য: `EAD_D1_BACKUP_MAX_AGE_DAYS`)। `tools/verify_d1_backup.mjs <backup.sql>` checksum/identity যাচাইয়ের পর SQL-কে isolated in-memory SQLite-এ restore করে integrity, foreign keys, প্রয়োজনীয় tables/triggers পরীক্ষা করে—কোনো remote D1 বদলায় না। `tools/prune_d1_backups.sh` verified ৯০ দিনের পুরোনো set কেবল dry-run-এ দেখায়; সত্যিকারের delete-এ আলাদা `--apply` লাগে।
5. এই monitoring local checker; GitHub/Worker-এ backup metadata বা file পাঠানো হয় না। কোনো OS scheduler এই repository থেকে স্বয়ংক্রিয়ভাবে install করা হয়নি—ব্যবহারকারী local machine-এ periodic schedule না করলে checker নিজে থেকে জাগবে না। Admin health তাই backup `not_monitored` দেখায়; freshness-এর autonomous monitoring চালু আছে—এমন দাবি করা হচ্ছে না। এই session-এ real remote export চালানো হয়নি।

#### Migration (প্রয়োগের আগে backup ও database ID যাচাই আবশ্যক)

1. `npx wrangler d1 migrations list eadd1 --remote` দিয়ে remote migration history ও pending তালিকা দেখুন। Dashboard-এও database ID যাচাই করুন। অচেনা schema/history, missing binding বা অন্য database দেখালে থামুন।
2. Repository migrations হলো `0001_admin_content.sql`, `0002_reader_feedback.sql`, `0003_reader_submissions.sql`, `0004_private_suggestions.sql`, `0005_admin_content_versions.sql` ও `0006_admin_activity_and_slug_aliases.sql`। `0005` bounded (প্রতি slug সর্বশেষ ২০) version history রাখে; `0006` পুরোনো slug alias, private metadata-বিহীন সর্বশেষ ১,০০০ Admin activity event এবং retention trigger যোগ করে।
3. **এই release-এর বাধ্যতামূলক migration gate:** production `migrations list`-এ pending হিসেবে কেবল `0005_admin_content_versions.sql` থাকলেই এবং identity/backup/checksum সফলভাবে যাচাই হলেই শুধু `0005` apply করা অনুমোদিত। `0001–0004`, `0006` বা অন্য কোনো migration pending/অচেনা দেখা গেলে—অথবা তালিকা/ID নিশ্চিত করা না গেলে—কোনো migration apply বা Worker deploy করবেন না। Migration `0006` local branch-এ নতুন; remote list/ID/backup এখানে যাচাই করা যায়নি, তাই কোনো production migration বা deploy করা হয়নি। Local `0006` pending থাকলে strict gate পূরণ হয় না; সেটি apply করার অনুমতি এই workflow নেয় না।
4. `0005` অনুমোদিত অবস্থায় apply করলে তার আগে independent local backup checksum ও `tools/verify_d1_backup.mjs` restore rehearsal pass নিশ্চিত করুন, Database Dashboard ID মিলিয়ে নিন, Wrangler যে একমাত্র migration apply করতে যাচ্ছে সেটি পড়ে নিন; তারপর একটিমাত্র migration চালিয়ে আবার remote list যাচাই করুন। এই তালিকা যাচাই করার মতো Cloudflare access না থাকলে থামুন—CLI-র অনুমান বা local schema দেখে production migration করবেন না।
5. Apply ব্যর্থ হলে Worker deploy করবেন না। `IF NOT EXISTS` পুরোনো schema-র সমতা প্রমাণ করে না; নিজে হাতে production table drop/rewrite করবেন না। Migration প্রয়োগ সম্ভব ও অনুমোদিত না হওয়া পর্যন্ত নতুন Admin activity/alias endpoint production-ready নয়। Dashboard health-এ `needs_migration` এলে missing table/trigger দেখুন; health local-only backup দেখে না।

#### Local restore rehearsal / disaster recovery

1. Export SQL production D1-এ সরাসরি execute করবেন না: schema/rows/triggers conflict বা অনিচ্ছাকৃত data overwrite করতে পারে।
2. Local-only rehearsal-এর জন্য `node --disable-warning=ExperimentalWarning tools/verify_d1_backup.mjs <backup.sql>` ব্যবহার করুন। এটি আগে `.sha256` ও identity manifest মিলিয়ে, trusted-schema বন্ধ রাখা in-memory SQLite-এ dump চালায়, integrity/FK checks এবং 0006 schema objects পরীক্ষা করে। Network/Cloudflare D1-এ কোনো data পাঠানো হয় না।
3. এই rehearsal SQL parse/SQLite schema consistency যাচাই করে; Cloudflare D1-এ import/cutover, live data-র completeness বা production Worker compatibility প্রমাণ করে না। কোনো private backup তৃতীয় পক্ষের storage-এ পাঠানো, remote disposable D1-এ import, production restore/cutover—সবই local-only scope-এর বাইরে এবং এই কাজের অংশ নয়। বাস্তব incident-এ backup-টি local রাখুন; restore path আলাদা, explicit owner decision/authorization ছাড়া শুরু করবেন না।

### ৪. তারপর Worker deploy ও যাচাই

Migration সফল এবং `CONTENT_DB` binding ঠিক database-এ আছে নিশ্চিত করার পর normal merge/Cloudflare build flow-তে Worker deploy করুন। **এই session-এ production Worker deploy, remote D1 migration, backup বা restore করা হয়নি**; `ADMIN_PASSWORD` secret-ও পরিবর্তন করা হয়নি। Deployment-এর পরে dashboard health card, library, editor, moderation এবং public reader smoke-test করুন; version history খুলে preview/restore-ও test করুন।

## API ও data contract

- `GET /api/auth` — Worker-এ admin password যাচাইয়ের পর session identity ফেরত দেয়।
- `GET /api/content/records` — auth-protected D1 library; সর্বোচ্চ ২০০ record।
- `POST /api/content/submit` — auth-protected JSON; `article`, `status` (`draft` বা `published`) এবং edit/rename-এর `originalSlug` ও edit-এর `originalUpdatedAt` (আগের record-এর exact `updatedAt`) গ্রহণ করে; mismatch বা concurrent write হলে `409` দিয়ে stale edit থামায়। Server-side `validateArticle`-ই article schema, slug, category, HTTPS references ও size সীমা যাচাই করে।
- `GET /api/content/health` — authenticated D1 schema health; `ready`/`needs_migration`, configured-vs-expected database identity, missing table/trigger এবং schema version ফেরত দেয়। Runtime D1 binding-এর প্রকৃত ID introspect করতে পারে না; local backup timestamp Worker থেকে দেখা যায় না।
- `GET /api/content/activity?limit=50` — authenticated Admin-only activity feed; action/entity type, slug বা opaque record ID, shared Admin actor label ও timestamp ফেরত দেয়; article body/contact/private suggestion text নয়। Migration 0006-এর trigger সর্বশেষ ১,০০০টি event রাখে। সফল content/feedback moderation mutation response-এ `activityLogged: false` থাকলে write সফল হলেও event সংরক্ষিত হয়নি।
- `GET /api/content/versions?slug=<slug>` এবং `GET /api/content/versions?slug=<slug>&id=<versionId>` — authenticated saved-content history ও full snapshot. Admin থেকে আগের সংস্করণ preview/restore করা যায়; restore-ও optimistic `originalUpdatedAt` check মেনে চলে।
- `POST /api/content/delete` — auth-protected JSON `{slug}`; Admin content `draft` বা `published`—দুই অবস্থাতেই স্থায়ীভাবে মুছে দেয়। Published record মুছে গেলে public listing/detail-এ আর ফেরত আসে না; অজানা slug নিরাপদে প্রত্যাখ্যান করে। এটি পাঠক-লেখা বা অন্য feedback row মুছতে পারে না।
- `GET /api/public/content` — anonymous, lightweight published listing; card metadata ও compact search text ফেরত দেয়, পূর্ণ article body নয়।
- `GET /api/public/content?slug=<slug>` — anonymous published detail; পূর্ণ article ফেরত দেয়, draft বা অজানা slug-এ 404।
- `GET /api/public/submissions` এবং `GET /api/public/submissions?slug=<slug>` — কেবল approved পাঠক-লেখার listing/detail; public response-এ private contact, moderation ID বা consent flag থাকে না।
- `POST /api/public/submissions` — site-origin-only public write; লেখক-নাম, লেখা ও প্রকাশের সম্মতি যাচাই করে আলাদা pending inbox-এ রাখে। Private contact ঐচ্ছিক।
- `GET/POST /api/public/comments` — article slug-এর approved comments পড়ে; valid write pending অবস্থায় D1-এ থাকে। Static article allowlist, scheduled release gate এবং D1-এ `kind=article` ও `published` state access নিয়ন্ত্রণ করে।
- `POST /api/public/questions` — reader questions pending Admin inbox-এ রাখে। `ask.html`-এর আগের FormSubmit email একই সঙ্গে চেষ্টা করা হয়; এক পথ ব্যর্থ হলে অন্যটি বাতিল হয় না। FormSubmit-এর `success` শুধু অনুরোধ গ্রহণের তথ্য; Gmail-এ পৌঁছানো তা প্রমাণ করে না। ফর্ম নির্দিষ্ট পাবলিক `_url` দেয়, JSON preflight এড়াতে form-encoded অনুরোধ পাঠায় এবং ১৫ সেকেন্ড পর অনিশ্চিত ফল জানায়; স্বয়ংক্রিয় পুনরায় পাঠায় না। এটি বাস্তব delivery নিশ্চিত করে না। Gmail-এ কিছু না এলে সঠিক প্রাপক, FormSubmit activation ও সেই সেবার delivery অবস্থা পরীক্ষা করুন; Admin inbox আলাদা পথ। কেবল পরীক্ষার mock দিয়ে বাস্তব ইমেইল পৌঁছেছে বলে দাবি করা যাবে না।
- `GET /api/public/answers` — শুধু approved প্রশ্ন ও non-empty Admin answer ফেরত দেয়; নাম, email/phone ও religious identity বাদ থাকে। Public route-গুলো শুধু configured site origin থেকে cross-origin browser access মঞ্জুর করে।
- `GET /api/feedback/comments`, `POST /api/feedback/comments/moderate`, `GET /api/feedback/questions`, `POST /api/feedback/questions/moderate`, `GET /api/feedback/submissions`, `POST /api/feedback/submissions/moderate`, `GET /api/feedback/suggestions`, `POST /api/feedback/suggestions/moderate` — password-authenticated Admin inbox/list ও moderation। প্রশ্ন approved করতে উত্তর আবশ্যক; পাঠক-লেখা approved না হওয়া পর্যন্ত public হয় না। Submission moderation endpoint-এ `{id, feedback}` পাঠিয়ে সর্বোচ্চ ২,০০০ অক্ষরের private reviewer feedback save করা যায়; `{id, status, feedback}` একই সঙ্গে মতামত ও moderation state বদলায়। Admin-only `reviewer_feedback`, suggestions এবং contact data public API-তে কখনো ফেরত আসে না। Suggestion moderation-এ `{id}` পাঠালে বার্তাটি `dismissed` archive-এ যায়, delete হয় না।
- `POST /api/public/suggestions` — configured site-origin-only public form; improvement/problem, সর্বোচ্চ ৫,০০০ অক্ষরের বিবরণ এবং ঐচ্ছিক নাম/যোগাযোগ নিয়ে নতুন pending row-কে D1 `site_suggestions` table-এ রাখে। Public suggestions GET/list/detail route নেই; private submissions ও suggestions শুধু Admin inbox-এ ফেরত আসে।
- D1 row-তে structured metadata, compact search field এবং সম্পাদনাযোগ্য সম্পূর্ণ article JSON থাকে। Slug primary key; rename-এ একই record update হয় ও পুরোনো public slug সরাসরি বর্তমান published record-এ resolve হয় (stale URL chain নয়)। পুরোনো alias অন্য content-এ পুনর্ব্যবহারযোগ্য নয়; target unpublished/deleted হলে alias কোনো private content প্রকাশ করে না।

## Local checks

Repository root থেকে:

```sh
node tools/test_admin_auth.mjs
node tools/test_admin_content.mjs
node --disable-warning=ExperimentalWarning tools/test_admin_content_versions.mjs
node --disable-warning=ExperimentalWarning tools/test_admin_slug_aliases.mjs
node tools/test_admin_worker.mjs
node tools/test_admin_ui.mjs
node tools/test_feedback.mjs
node tools/test_feedback_ui.mjs
node tools/test_reader_submissions.mjs
node tools/test_suggestions.mjs
node tools/test_suggestions_ui.mjs
node tools/test_own_writing.mjs
node tools/test_own_writing_browser.mjs
node tools/test_d1_backup.mjs
python3 tools/test_d1_sitemap.py
node tools/test_search.mjs
npx wrangler deploy --dry-run
```

এসব local/offline test ও dry-run; এগুলো Cloudflare production D1 তৈরি/পরিবর্তন, migration apply, secret update বা deployment করে না।

## সাইট বন্ধকরণ (visitor notice)

অ্যাডমিনের **বন্ধকরণ** বিভাগে ডিভাইসের স্থানীয় সময় অনুযায়ী আবার চালুর তারিখ ও সময় দিন। বন্ধের সময় খালি রাখলে নিশ্চিত করার পরই সাইট বন্ধ হয়; ভবিষ্যতের বন্ধের তারিখ ও সময় দিলে সাইট ততক্ষণ চালু থাকে, পরে নির্ধারিত সময়ে বন্ধ হয়। চালুর সময় অবশ্যই বন্ধের সময়ের পরে হবে। সময়সূচি পরিবর্তন বা **সাইট এখনই চালু করুন** দিয়ে বন্ধ বাতিল করা যায়; চালু করলে ভবিষ্যতের সময়সূচিও বাতিল হয়। সংরক্ষণ করা সময় UTC-তে থাকে, দর্শক বাংলাদেশ সময়ে চালুর সময় দেখেন। Admin কখনো বন্ধ হয় না। Server-এর সময় অনুযায়ী শুরু/শেষ নির্ণয় হয়, আলাদা scheduled job প্রয়োজন নেই।

দৃশ্যমান পৃষ্ঠা প্রতি ২ সেকেন্ড অন্তর অবস্থা পরীক্ষা করে। একই origin-এর অ্যাডমিন ট্যাব থেকে পরিবর্তন করলে BroadcastChannel-সমর্থিত অন্য দৃশ্যমান ট্যাব দ্রুত পুনরায় পরীক্ষা করে; অন্য ডিভাইস ২ সেকেন্ডের polling-এর ওপর নির্ভরশীল। Background ট্যাব দৃশ্যমান হলে সঙ্গে সঙ্গে পরীক্ষা করে। নেটওয়ার্ক, API latency, offline বা browser সীমাবদ্ধতায় সময় আরও বেশি হতে পারে—সব ডিভাইসে তাৎক্ষণিক পরিবর্তনের নিশ্চয়তা নেই। প্রথম অনুরোধে সর্বোচ্চ ৩ সেকেন্ড অপেক্ষার পর API অনুপলব্ধ হলে সাইট খোলে; আগে বন্ধের অবস্থা জানা থাকলে সংযোগ ফিরে না আসা পর্যন্ত সেই বার্তা থাকে। প্রতি দৃশ্যমান ট্যাবে ২ সেকেন্ডে প্রায় ১,৮০০টি Worker request/ঘণ্টা ও D1 read হতে পারে; আগের ৫ সেকেন্ডের তুলনায় খরচ ও quota ব্যবহারের ঝুঁকি বেড়েছে।

এটি GitHub Pages-এর client-side notice, server-side access control নয়: JavaScript বন্ধ, পুরোনো/offline cache, Worker-এ যোগাযোগ না হলে (প্রথম পরীক্ষায় fail-open), সরাসরি ফাইল/PDF/API অথবা পুরোনো browser-এ বিষয়বস্তু দেখা সম্ভব। সত্যিকারের সব request-এর জন্য HTTP 503 ও নির্ভরযোগ্য ব্লক চাইলে site traffic এমন server/Cloudflare Worker-এর পেছনে স্থানান্তর করা প্রয়োজন যা সব request নিয়ন্ত্রণ করে।

### Migration এবং deployment

নতুন সময়সূচির জন্য `0008_maintenance_start.sql` দিয়ে বিদ্যমান `site_maintenance` table-এ nullable `start_at` যোগ করতে হবে; আগে থেকে চালু বন্ধের `until_at` অক্ষত থাকে এবং `start_at` NULL হলে তা আগের মতোই তৎক্ষণাৎ বন্ধ বোঝায়। নতুন Worker ও GitHub Pages প্রকাশও প্রয়োজন। **এই branch থেকে কোনো remote migration বা deployment করা হয়নি।**

Production-এ কিছু করার আগে D1-এর আসল identity, বর্তমান schema, migration history এবং verified local-only backup পরীক্ষা করুন। `0007` dashboard-এর SQL console থেকে হাতে চালানো হয়ে থাকলে migration tracker-এ তা নথিভুক্ত নাও থাকতে পারে। `0008`-এর `ALTER TABLE` পুনরায় চালালে duplicate-column error হবে; আগে `PRAGMA table_info(site_maintenance)` দিয়ে `start_at` আছে কি না ও Wrangler migration list দেখুন, অনুমান করে dashboard SQL ও migration tracker দুইভাবে apply করবেন না। উপরের কঠোর production migration gate পূর্বের মতো প্রযোজ্য: pending list/backup/identity ও owner-approved plan যাচাই না করে migration বা deploy করবেন না।

Migration আগে না থাকলে নতুন Worker পুরোনো তাৎক্ষণিক বন্ধ/চালু সমর্থন করে, কিন্তু নির্ধারিত ভবিষ্যৎ শুরু গ্রহণ না করে migration-এর ত্রুটি দেখায়। পুরোনো Worker থাকলে নতুন UI ভবিষ্যৎ সময়সূচি পাঠাতে অস্বীকার করে, যেন ভুল করে সাইট তখনই বন্ধ না হয়।

### বন্ধ ও চালুর ইতিহাস

`0009_maintenance_history.sql` তিনটি trigger দিয়ে একই database statement-এর অংশ হিসেবে `site_maintenance_history`-তে প্রতিটি set/release/delete সংরক্ষণ করে। রেকর্ডে পরিবর্তনের UTC সময়, নতুন ও পুরোনো start/end থাকে; IP, password বা ব্যক্তিগত তথ্য থাকে না। ইতিহাস মুছে ফেলার স্বয়ংক্রিয় retention নেই, তাই database/backup-এর আকার সময়ের সঙ্গে বাড়তে পারে। অ্যাডমিনের বন্ধকরণ বিভাগ সর্বশেষ ১০০টি দেখায়; authenticated `GET /api/content/maintenance-history` একই সর্বশেষ ১০০ ফেরত দেয়।

`site_maintenance_periods` view প্রতিটি সময়সূচি ও তার পরের পরিবর্তন থেকে শুরুর এবং শেষের **হিসাবকৃত** সময়/অবস্থা বের করে। নির্ধারিত সময় পেরোনোর মুহূর্তে আলাদা event লেখা বা cron চালানো হয় না। সাইটটি client-side notice হওয়ায় এটি কোনো নির্দিষ্ট দর্শক আসলেই বন্ধ/খোলা পাতা দেখেছেন, বা network outage ছিল না, তার প্রমাণ নয়। শুরুর আগে বাতিল হলে তা cancelled; আগেভাগে খোলা বা নতুন সময়সূচি দিলে আগের period সেই পরিবর্তনের সময়ে শেষ ধরা হয়। Migration চালানোর আগের কোনো বন্ধের ইতিহাস বানিয়ে লেখা হয় না। Shared admin password থাকায় কোন ব্যক্তি পরিবর্তনটি করেছেন তা আলাদাভাবে শনাক্ত করা হয় না।

Migration 0009 চালানোর আগে 0008-এর `start_at` নিশ্চিত করুন। রেকর্ড সংরক্ষণের table, view বা তিনটি trigger না থাকলে নতুন Worker নতুন বন্ধের সময়সূচি নিতে অস্বীকার করবে; জরুরি অবস্থায় সাইট চালু করা যাবে, তবে ওই পরিবর্তনের ইতিহাস নাও থাকতে পারে এবং Admin-এ সতর্কতা দেখায়। পুরোনো Worker deploy থাকাকালে অথবা trigger তৈরির আগে করা পরিবর্তন রেকর্ড হওয়ার নিশ্চয়তা নেই। Production database identity ও verified backup নিশ্চিত না করে migration চালাবেন না; console থেকে SQL চালালে Wrangler tracker স্বয়ংক্রিয়ভাবে হালনাগাদ হয় না। `CREATE IF NOT EXISTS` বিদ্যমান ভিন্ন schema বা ভাঙা trigger ঠিক করে না; schema ও migration history পর্যালোচনা করে প্রয়োগ করতে হবে।

### ঐচ্ছিক প্রকাশ্য কারণ (migration 0010)

বন্ধের কারণ সর্বোচ্চ ২০০ অক্ষরের এক লাইনের লেখা, সক্রিয় বন্ধের সময় সর্বজনীন notice-এ দেখায় এবং নতুন history event-এর সঙ্গে `site_maintenance_history_reasons` table-এ সংরক্ষিত হয়। ব্যক্তিগত বা সংবেদনশীল তথ্য সেখানে লিখবেন না। `0010_maintenance_reason.sql` আগের `site_maintenance` ও history অক্ষত রেখে নতুন `reason` column, কারণ-ইতিহাস table এবং trigger যোগ করে। Worker ও Pages deploy-এর পাশাপাশি এই migration প্রয়োজন; **এখানে কোনো production migration বা deployment করা হয়নি**।

Database identity, backup, schema ও migration history যাচাই করে 0008 ও 0009 উপস্থিত থাকলে 0010 কেবল একবার প্রয়োগ করুন। পূর্বে dashboard SQL থেকে 0007–0009 চালানো থাকলে Wrangler migration tracker সেগুলো না-ও জানতে পারে। `ALTER TABLE ... ADD COLUMN` পুনরায় চালালে duplicate-column error হবে: আগে `PRAGMA table_info(site_maintenance)` পরীক্ষা করুন। Console-এ আলাদাভাবে SQL চালালে tracker স্বয়ংক্রিয়ভাবে আপডেট হয় না; SQL console ও Wrangler migrations দুটো পথে অনুমান করে একই migration চালাবেন না। কারণের column, table বা trigger অনুপস্থিত হলে ফাঁকা কারণ দিয়ে আগের মতো বন্ধ/চালু করা যায়, কিন্তু কারণ লিখলে পরিষ্কার ত্রুটি দেখায়—কারণটি নীরবে হারায় না। জরুরি release সবসময় অনুমোদিত থাকে।


## অ্যাডমিন নিরাপত্তা লগ (migration 0011)

`0011_admin_security_log.sql` নতুন আলাদা table ও index তৈরি করে; বিদ্যমান content বা maintenance table বদলায় না। অনুমোদিত password যাচাই ছাড়া endpoint দেখা যায় না। ভুল password-এর Worker-এ পৌঁছানো 401 এবং `/api/auth`-এর rate-limited request-এর নমুনা আলাদাভাবে রাখা হয়; 429 মানেই ভুল password নয়। Password, token, raw User-Agent, query, URL বা request body কখনো লেখা হয় না। কেবল Cloudflare IP, তার সরবরাহ করা দেশ/অঞ্চল ও ASN, অনুমিত ব্রাউজার/OS-এর সাধারণ শ্রেণি, সময় ও আনুমানিক গণনা থাকে। একই IP বহু ব্যক্তি ব্যবহার করতে পারেন; UA ও অবস্থান নির্ভুল পরিচয় নয়।

`SECURITY_LOG_RATE_LIMITER` আলাদা, প্রতি IP/location-এ আনুমানিক ১০ লগ লেখা/৬০ সেকেন্ড; 429-এর ১/৩২ নমুনা নেওয়া হয়। এই সীমা D1 write abuse কমায় কিন্তু গণনা সম্পূর্ণ করে না। দুর্বল নেটওয়ার্ক, অননুমোদিত Origin, browser-side validation, Cloudflare WAF, limiter failure, missing IP/binding/schema বা logging error-এ ঘটনা বাদ পড়তে পারে। Auth সবসময় চালু থাকে; logging failure-এ authentication bypass বা admin lockout হয় না। শেয়ার করা IP/অজানা IP-র ক্ষেত্রে সীমা একসঙ্গে প্রযোজ্য হতে পারে। এ তথ্য intrusion detection-এর সম্পূর্ণ audit trail নয়।

গত ৩০ দিনের সর্বশেষ ২০০টি hourly group UI-তে দেখায়; Worker-এর দৈনিক cron মূল D1 থেকে ৩০ দিনের পুরোনো event এবং অতিরিক্ত হলে সর্বশেষ ৫,০০০ দলের বাইরের event মুছে দেয়। Cron বন্ধ বা ব্যর্থ থাকলে মুছে যাওয়া বিলম্বিত হতে পারে, তবে endpoint পুরোনো event ফিরিয়ে দেয় না। Backup-এ আলাদা retention প্রযোজ্য। D1/limiter unavailable হলে প্যানেল ত্রুটি জানায়; logging outcome পৃথকভাবে নিশ্চিত করা যায় না।

**Production readiness:** প্রথমে database identity, current schema, migration tracker, এবং verified local-only backup/restore rehearsal পরীক্ষা করুন; আগের migration console থেকে চালানো থাকলে tracker অপরিচিত থাকতে পারে। শুধু অনুমান করে pending সব migration চালাবেন না। `0011` এবং নতুন Worker দুইটি limiter binding ও দৈনিক cron ছাড়া এই সুবিধা কাজ করবে না। Owner approval ও account access নিয়ে নিরাপদ পরিকল্পনা অনুযায়ী migration apply, তারপর Worker + Pages deploy ও কার্যকারিতা পরীক্ষা করতে হবে। এই branch-এর tests/dry-run বাস্তব D1, পুরোনো লগ বা production deployment যাচাই করে না।

## Microsoft Clarity ও অ্যাডমিন তথ্য

মালিকের নির্দেশে public site ও উভয় admin পৃষ্ঠায় Clarity চালু থাকে। Admin CSP-তে Microsoft Clarity-এর script ও সংগ্রহ endpoints অনুমোদিত: এতে Microsoft-এর script admin পৃষ্ঠায় কার্যত পূর্ণ browser access পায় এবং দৃশ্যমান ইনবক্স, অপ্রকাশিত লেখা, নিরাপত্তা লগ বা URL-এর ব্যক্তিগত তথ্য তৃতীয় পক্ষের কাছে পৌঁছাতে পারে। Provider-এর input masking, privacy ও আঞ্চলিক consent settings স্বাধীনভাবে যাচাই করতে হবে; password নিরাপদ রাখার জন্য analytics-এর উপর নির্ভর করবেন না।
