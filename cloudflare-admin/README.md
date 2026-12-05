# EAD কনটেন্ট অ্যাডমিন — Worker/D1 direct publish

অ্যাডমিন প্যানেলের স্থায়ী ঠিকানা **`https://ebrahim-ead.github.io/ead/admin.html`**। এই ঠিকানাটি GitHub Pages-এর static `admin.html`; এটি password-protected API calls পাঠায় বর্তমান Cloudflare Worker **`ead-content-admin`**-এ। Admin password যাচাই হয় Worker-এ। লেখা সংরক্ষণ বা প্রকাশের জন্য **GitHub token, GitHub API, Pull Request, review বা merge লাগে না**।

এই branch-এ Worker ও D1 implementation, public reader/search, প্রবন্ধ-মন্তব্য, পাঠক-প্রশ্নোত্তর, পাঠকের নিজের লেখা জমা/preview/approval workflow এবং ব্যক্তিগত সাইট-পরামর্শ/সমস্যা inbox প্রস্তুত। ব্যবহারকারীর দেওয়া database name `eadd1` ও ID `d63b188d-43d4-406f-9473-b0413217b2b3` দিয়ে repository root-এর `wrangler.toml`-এ `CONTENT_DB` binding ঘোষণা করা হয়েছে। **এই config এখনও deploy করা হয়নি; production D1-এ migration, secret বা setting পরিবর্তনও করা হয়নি।** বর্তমানে deployed Worker-এ binding না থাকলে content/feedback API `503` দেবে। Binding deploy করার আগে চারটি D1 migration প্রয়োগ করতে হবে, নইলে table অনুপস্থিত থাকবে।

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

### ৩. Schema migration একবার প্রয়োগ করুন

`cloudflare-admin/migrations/0001_admin_content.sql`-এ `admin_content` table; `0002_reader_feedback.sql`-এ `article_comments` ও `reader_questions`; `0003_reader_submissions.sql`-এ `reader_submissions`; এবং `0004_private_suggestions.sql`-এ আলাদা `site_suggestions` private inbox আছে। নতুন লেখা ও পরামর্শ `pending` থাকে; পাঠক-লেখা approved না হওয়া পর্যন্ত public API-তে আসে না, আর suggestions কখনো public API-তে ফেরত যায় না—Admin শুধু review বা dismiss করতে পারেন। `reader_submissions.contact` এবং `site_suggestions.name`/`contact` শুধু authenticated Admin তালিকায় ফেরত আসে; public listing/detail API-তে private submissions বা suggestions-এর কোনো read route নেই। Suggestion dismiss করলে row মুছে যায় না—`dismissed` archive-এ থাকে। Database/account মিলিয়ে নিন। টার্মিনাল ছাড়াই Cloudflare Dashboard-এ migration চালাতে:

1. Cloudflare Dashboard → **Storage & databases → D1 SQL Database** খুলুন।
2. তালিকা থেকে নাম `eadd1` এবং ID `d63b188d-43d4-406f-9473-b0413217b2b3` মিলিয়ে নিন; অন্য database-এ SQL চালাবেন না।
3. **Console / SQL** খুলে target table-গুলো এবং migration history পরীক্ষা করুন:
   `SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('admin_content', 'article_comments', 'reader_questions', 'reader_submissions', 'site_suggestions', 'd1_migrations');`
4. Database সম্পূর্ণ fresh এবং এতে এই project-এর table/data নেই নিশ্চিত হলে GitHub code থেকে প্রতিটি migration file খুলে সম্পূর্ণ SQL কপি করে Console-এ **Run / Execute** করুন—ক্রমে `0001_admin_content.sql`, `0002_reader_feedback.sql`, `0003_reader_submissions.sql`, তারপর `0004_private_suggestions.sql`। একবারে একটি migration চালিয়ে সফল হওয়া নিশ্চিত করুন।
5. `d1_migrations` history বা যাচাই করা schema থেকে কোনো migration আগে থেকেই প্রয়োগ হয়েছে বুঝলে সেটি আবার চালাবেন না; শুধু অনুপস্থিত পরের migration চালান। অচেনা/ভিন্ন schema বা data থাকলে থামুন—`IF NOT EXISTS` পুরোনো table-এর column/check/index যাচাই করে না।
6. শেষে target table-গুলো যাচাই করুন; `PRAGMA table_info(reader_submissions);` চালিয়ে `reviewer_feedback` column এবং `PRAGMA table_info(site_suggestions);` চালিয়ে private suggestions schema মিলিয়ে নিন।

এতে remote database-এ schema পরিবর্তন হবে; **এই session-এ কোনো remote migration চালানো হয়নি**। Migration-এর আগে database নাম/ID ও existing table/data যাচাই করুন।

### ৪. তারপর Worker deploy ও যাচাই

Migration সফল এবং `CONTENT_DB` binding সঠিক database-এ আছে নিশ্চিত করার পর বর্তমান `ead-content-admin` Worker-এ এই branch-এর config/code deploy করুন। **এই session-এ production Worker deploy করা হয়নি**, এবং `ADMIN_PASSWORD` secret পরিবর্তন করা হয়নি। Deploy-এর আগে Cloudflare-এর বর্তমান Worker, production binding ও secret মিলিয়ে নিন।

- `https://ebrahim-ead.github.io/ead/admin.html`-এ password login করুন।
- Dashboard-এ Worker/D1 connection, content library, draft/published filters, editor, মন্তব্য/প্রশ্নোত্তর inbox এবং পাঠকের লেখা inbox পরীক্ষা করুন।
- একটি draft save করে নিশ্চিত করুন public listing ও slug lookup সেটি ফেরত দেয় না।
- সেটিকে publish করে `own-writing.html?slug=...`, `atheism.html` এবং site search পরীক্ষা করুন।
- `ask.html` থেকে একটি test প্রশ্ন পাঠিয়ে FormSubmit email এবং Admin inbox—দুই পথেই জমা হয়েছে কি না যাচাই করুন। Admin-এ উত্তর লিখে অনুমোদন না করা পর্যন্ত public প্রশ্নোত্তর পাতায় প্রশ্নটি থাকবে না; অনুমোদনের পরে `answers.html`-এ প্রশ্ন/উত্তর দেখাবে, contact বা ধর্মীয় পরিচয় নয়।
- একটি article-এ test comment দিন; pending অবস্থায় পাঠকের কাছে গোপন এবং Admin inbox-এ দৃশ্যমান থাকবে, approval-এর পর শুধু সেই article-এ দেখাবে।
- `submit-writing.html` থেকে test লেখা জমা দিন—ব্যক্তিগত যোগাযোগ ফাঁকা রেখেও জমা হয় কি না দেখুন। Pending লেখা public feed-এ থাকবে না; Admin preview-তে যোগাযোগের তথ্য থাকলে তা কেবল protected inbox-এ দেখাবে। Admin লেখকের জন্য সর্বোচ্চ ২,০০০ অক্ষরের private মতামত সংরক্ষণ করতে পারেন। এটি নিজে থেকে পাঠানো বা public করা হয় না; যোগাযোগ email হলে সংরক্ষিত মতামত থেকে pre-filled email draft খোলা যায়।
- Public footer-এর **পরামর্শ** পাতায় উন্নয়নের প্রস্তাব বা সমস্যা জমা দিন; নাম/যোগাযোগ ফাঁকা রেখেও জমা হওয়া, Admin-এর protected **পরামর্শ ইনবক্সে** দেখা এবং dismiss করলে `বাতিল করা` archive-এ থাকা যাচাই করুন। Public suggestions listing/read endpoint নেই এবং dismissed row মুছে যায় না।
- লেখা অনুমোদন করলে `own-writing.html` ও search-এ লেখকের দেওয়া নামসহ প্রকাশিত হবে; public API-তে contact থাকবে না। প্রত্যাখ্যান করলে public listing ও detail থেকে সরবে।
- দ্বিতীয় tab/window-এ public reader/প্রশ্নোত্তর খুলে দেখুন; password/API token লাগবে না।
- Published record-কে draft করলে public listing/detail-এ আর থাকা উচিত নয়।

Admin password ১০–২০ অক্ষরের inclusive সীমায় থাকে। Production `ADMIN_PASSWORD` secret সেটি ইতিমধ্যেই মেনে না চললে আলাদা, অনুমোদিত password update দরকার হবে; এই migration সেই secret পড়ে বা বদলায়নি।

## API ও data contract

- `GET /api/auth` — Worker-এ admin password যাচাইয়ের পর session identity ফেরত দেয়।
- `GET /api/content/records` — auth-protected D1 library; সর্বোচ্চ ২০০ record।
- `POST /api/content/submit` — auth-protected JSON; `article`, `status` (`draft` বা `published`) এবং edit/rename-এর `originalSlug` গ্রহণ করে। Server-side `validateArticle`-ই article schema, slug, category, HTTPS references ও size সীমা যাচাই করে।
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
