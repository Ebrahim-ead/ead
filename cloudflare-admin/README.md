# EAD কনটেন্ট অ্যাডমিন — Worker/D1 direct publish

অ্যাডমিন প্যানেলের স্থায়ী ঠিকানা **`https://ebrahim-ead.github.io/ead/admin.html`**। এই ঠিকানাটি GitHub Pages-এর static `admin.html`; এটি password-protected API calls পাঠায় বর্তমান Cloudflare Worker **`ead-content-admin`**-এ। Admin password যাচাই হয় Worker-এ। লেখা সংরক্ষণ বা প্রকাশের জন্য **GitHub token, GitHub API, Pull Request, review বা merge লাগে না**।

এই branch-এ Worker ও D1 implementation, migration, public reader, article listing, site-search integration, প্রবন্ধ-মন্তব্য এবং পাঠক-প্রশ্ন/উত্তর moderation প্রস্তুত। ব্যবহারকারীর দেওয়া database name `eadd1` ও ID `d63b188d-43d4-406f-9473-b0413217b2b3` দিয়ে repository root-এর `wrangler.toml`-এ `CONTENT_DB` binding ঘোষণা করা হয়েছে। **এই config এখনও deploy করা হয়নি; production D1-এ migration, secret বা setting পরিবর্তনও করা হয়নি।** বর্তমানে deployed Worker-এ binding না থাকলে content/feedback API `503` দেবে। Binding deploy করার আগে দুইটি D1 migration প্রয়োগ করতে হবে, নইলে table অনুপস্থিত থাকবে।

## প্রকাশনা কীভাবে কাজ করে

1. Admin-এ ১০–২০ অক্ষরের বর্তমান admin password দিয়ে প্রবেশ করুন। যেকোনো অক্ষর/চিহ্ন গ্রহণযোগ্য; password Pages file-এ রাখা হয় না, browser tab-এর memory-তে থাকে এবং logout-এ মুছে যায়।
2. আগের মতো article/page editor-এ শিরোনাম, slug, বিভাগ, লেখা, অধ্যায় ও HTTPS তথ্যসূত্র দিন।
3. **খসড়া সংরক্ষণ** বেছে নিলে D1-এ `draft` হিসেবে থাকবে; public API এবং public site সেটি ফেরত দেয় না।
4. **এখনই প্রকাশ করুন** বেছে নিলে একই Worker সরাসরি D1-এ `published` হিসেবে লেখে। সম্পাদনা, পুনঃপ্রকাশ ও slug rename-ও একই record-এ হয়।
5. প্রকাশিত article `atheism.html`-এর dynamic section-এ এবং সাইট-সার্চে আসে। Article ও সাধারণ page দুটোই **`https://ebrahim-ead.github.io/ead/own-writing.html?slug=<slug>`**-এ পড়া যায়। `own-writing.html` থেকে প্রকাশিত সব লেখা/পাতার তালিকা পাওয়া যায়।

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

`cloudflare-admin/migrations/0001_admin_content.sql`-এ `admin_content` table; `0002_reader_feedback.sql`-এ `article_comments` ও `reader_questions` tables, moderation-state checks এবং query indexes আছে। `reader_questions.contact` ও `religious_identity` শুধু Admin inbox-এ ফেরত আসে; public answers API এই দুটো field নির্বাচন করে না। Database/account মিলিয়ে নিন, তারপর `eadd1`-এ migrations প্রয়োগ করুন:

```sh
npx wrangler d1 migrations apply eadd1 --remote
```

এটি remote database-এ schema পরিবর্তন করে; **এই session-এ কোনো remote migration চালানো হয়নি**। Migration-এর আগে existing table/data যাচাই করুন। `IF NOT EXISTS` থাকলেও তা আগে থেকে থাকা schema/data যাচাইয়ের বিকল্প নয়।

### ৪. তারপর Worker deploy ও যাচাই

Migration সফল এবং `CONTENT_DB` binding সঠিক database-এ আছে নিশ্চিত করার পর বর্তমান `ead-content-admin` Worker-এ এই branch-এর config/code deploy করুন। **এই session-এ production Worker deploy করা হয়নি**, এবং `ADMIN_PASSWORD` secret পরিবর্তন করা হয়নি। Deploy-এর আগে Cloudflare-এর বর্তমান Worker, production binding ও secret মিলিয়ে নিন।

- `https://ebrahim-ead.github.io/ead/admin.html`-এ password login করুন।
- Dashboard-এ Worker/D1 connection, content library, draft/published filters, editor এবং মন্তব্য/প্রশ্ন inbox পরীক্ষা করুন।
- একটি draft save করে নিশ্চিত করুন public listing ও slug lookup সেটি ফেরত দেয় না।
- সেটিকে publish করে `own-writing.html?slug=...`, `atheism.html` এবং site search পরীক্ষা করুন।
- `ask.html` থেকে একটি test প্রশ্ন পাঠিয়ে FormSubmit email এবং Admin inbox—দুই পথেই জমা হয়েছে কি না যাচাই করুন। Admin-এ উত্তর লিখে অনুমোদন না করা পর্যন্ত public উত্তর পাতায় প্রশ্নটি থাকবে না; অনুমোদনের পরে `answers.html`-এ প্রশ্ন/উত্তর দেখাবে, contact বা ধর্মীয় পরিচয় নয়।
- একটি article-এ test comment দিন; pending অবস্থায় পাঠকের কাছে গোপন এবং Admin inbox-এ দৃশ্যমান থাকবে, approval-এর পর শুধু সেই article-এ দেখাবে।
- দ্বিতীয় tab/window-এ public reader/answers খুলে দেখুন; password/API token লাগবে না।
- Published record-কে draft করলে public listing/detail-এ আর থাকা উচিত নয়।

Admin password ১০–২০ অক্ষরের inclusive সীমায় থাকে। Production `ADMIN_PASSWORD` secret সেটি ইতিমধ্যেই মেনে না চললে আলাদা, অনুমোদিত password update দরকার হবে; এই migration সেই secret পড়ে বা বদলায়নি।

## API ও data contract

- `GET /api/auth` — Worker-এ admin password যাচাইয়ের পর session identity ফেরত দেয়।
- `GET /api/content/records` — auth-protected D1 library; সর্বোচ্চ ২০০ record।
- `POST /api/content/submit` — auth-protected JSON; `article`, `status` (`draft` বা `published`) এবং edit/rename-এর `originalSlug` গ্রহণ করে। Server-side `validateArticle`-ই article schema, slug, category, HTTPS references ও size সীমা যাচাই করে।
- `GET /api/public/content` — anonymous, lightweight published listing; card metadata ও compact search text ফেরত দেয়, পূর্ণ article body নয়।
- `GET /api/public/content?slug=<slug>` — anonymous published detail; পূর্ণ article ফেরত দেয়, draft বা অজানা slug-এ 404।
- `GET/POST /api/public/comments` — article slug-এর approved comments পড়ে; valid write pending অবস্থায় D1-এ থাকে। Static article allowlist, scheduled release gate এবং D1-এ `kind=article` ও `published` state access নিয়ন্ত্রণ করে।
- `POST /api/public/questions` — reader questions pending Admin inbox-এ রাখে। `ask.html`-এর আগের FormSubmit email একই সঙ্গে চেষ্টা করা হয়; এক পথ ব্যর্থ হলে অন্যটি বাতিল হয় না।
- `GET /api/public/answers` — শুধু approved প্রশ্ন ও non-empty Admin answer ফেরত দেয়; নাম, email/phone ও religious identity বাদ থাকে। Public route-গুলো শুধু configured site origin থেকে cross-origin browser access মঞ্জুর করে।
- `GET /api/feedback/comments`, `POST /api/feedback/comments/moderate`, `GET /api/feedback/questions`, `POST /api/feedback/questions/moderate` — password-authenticated Admin inbox/list ও moderation। প্রশ্ন approved করতে উত্তর আবশ্যক; pending-এ answer draft রেখে public করা যায় না।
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
node tools/test_own_writing.mjs
node tools/test_search.mjs
npx wrangler deploy --dry-run
```

এসব local/offline test ও dry-run; এগুলো Cloudflare production D1 তৈরি/পরিবর্তন, migration apply, secret update বা deployment করে না।
