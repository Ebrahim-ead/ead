# Ebrahim Ead কনটেন্ট অ্যাডমিন

অ্যাডমিন UI-এর মূল ঠিকানা **`https://ebrahim-ead.github.io/ead/admin.html`**—প্রকাশিত সাইটের একই GitHub Pages host ও একই `/ead/` path-এ। এই স্থির পাতাটি Cloudflare Worker API-তে HTTPS অনুরোধ পাঠায়; API server-side `ADMIN_PASSWORD` যাচাই করে, আর কনটেন্ট জমা দিলে GitHub-এ reviewable Pull Request তৈরি করে। Review ও merge-এর পর GitHub Pages-এর স্বাভাবিক publishing flow-তে লেখা প্রকাশ হয়। কোনো DNS পরিবর্তন বা public-site hosting migration লাগে না।

GitHub Pages-এ গোপন GitHub token বা admin password রাখা হয় না। Worker-এর `ADMIN_PASSWORD` secret ছাড়া API fail-closed থাকে। একই Worker `/admin/`-এ admin UI-র asset-ও পরিবেশন করতে পারে; সাইটে ব্যবহারের মূল ঠিকানা তবু `.../ead/admin.html`।

## কী করতে পারে

- Login-এর পর overview dashboard-এ প্রবন্ধ/পৃষ্ঠা গণনা, review-এ থাকা PR, Worker/GitHub সংযোগের অবস্থা ও আবার যাচাই করার বোতাম দেখা; কনটেন্ট লাইব্রেরিতে ধরন ও review status দিয়ে filter করা।
- প্রবন্ধ বা সাধারণ তথ্যপাতা তৈরি করা; এই প্যানেল দিয়ে তৈরি পৃষ্ঠা পরে সম্পাদনা করা।
- সাধারণ লেখাকে নিরাপদ HTML-এ রূপান্তর; জমা দেওয়া HTML/JavaScript executable markup হিসেবে প্রকাশ হয় না।
- প্রবন্ধ তালিকা, বাংলা search index, sitemap এবং service-worker shell version একই PR-এ আপডেট করা।
- প্যানেলের লাইব্রেরি থেকে pending PR দেখা, একই PR-এর draft সম্পাদনা করা এবং প্রকাশিত পৃষ্ঠা বদলানোর প্রস্তাব করা।
- কোনো database ছাড়া `content/admin-articles/<slug>.json`-এ সম্পাদনাযোগ্য মূল রেকর্ড রাখা।

সাধারণ পৃষ্ঠা standalone article-style layout-এ তৈরি হয়, sitemap ও search-এ যোগ হয়, কিন্তু সাইটের প্রধান navigation-এ নিজে থেকে যোগ হয় না। আগের hand-authored HTML—যার সঙ্গে এই JSON record নেই—overwrite করা হয় না। Delete, ছবি/ফাইল upload, scheduled publication, custom HTML/inline links বা সরাসরি merge নেই।

## Cloudflare Worker setup

Repository root-এর `wrangler.toml` Cloudflare Worker build form-এর জন্য তৈরি। **Workers & Pages → Create application → From Git repository → GitHub** থেকে `Ebrahim-ead/ead` নির্বাচন করলে Worker-এর build settings হবে:

| Setting | মান |
|---|---|
| Worker name | `ead-content-admin` |
| Production branch | `main` |
| Root directory / Path | `/` |
| Build command | ফাঁকা / None |
| Deploy command | `npx wrangler deploy` |

`wrangler.toml` Worker entry point `cloudflare-admin/worker.mjs` এবং static assets `cloudflare-admin/public`-এ নির্দেশ করে। Worker API-র জন্য `/api/*` অনুরোধে Worker code আগে চলে। Production URL পেতে Worker-এর **Domains** অংশে `workers.dev` সক্রিয় থাকতে হবে। GitHub Pages-এর `admin.html`-এ `data-api-origin`-এর মানটি সেই Worker-এর সঠিক `workers.dev` URL হতে হবে; hostname নির্দিষ্ট হলে repository-তে সেটি মিলিয়ে deploy করুন।

`ead-content-admin` Worker যাচাই না হওয়া পর্যন্ত আগের Pages project মুছবেন না। `ead` নামে আলাদা ভুল Worker/build তৈরি হয়ে থাকলে সেটির build সংযোগ আলাদাভাবে পরীক্ষা করুন—এটি `ead-content-admin` Worker-এর সঙ্গে এক নয়। কোনো Cloudflare Access application `workers.dev` API host-কে সামনে থেকে আটকে রাখলে password-auth API-তে browser request পৌঁছাবে না; শুধু এই Worker host-এর Access setting যাচাই করুন।

## Production secrets ও variables

Worker project → **Settings → Variables and secrets → Production**-এ নিচের দুটোকে **Secret** হিসেবে যোগ করুন:

| নাম | ধরন | মান |
|---|---|---|
| `ADMIN_PASSWORD` | Secret | নতুন, অনন্য ও randomly generated ১০–২০ অক্ষরের পাসওয়ার্ড; ২০ অক্ষর সুপারিশ |
| `GITHUB_TOKEN` | Secret | শুধু `Ebrahim-ead/ead`-এ সীমিত fine-grained token |

`ADMIN_ALLOWED_ORIGINS` secret নয়। এটি repository root-এর `wrangler.toml`-এ রাখা আছে:

```toml
[vars]
ADMIN_ALLOWED_ORIGINS = "https://ebrahim-ead.github.io"

[previews.vars]
ADMIN_ALLOWED_ORIGINS = "https://preview.ead.invalid"
```

Project-এর Dashboard যদি বলে সাধারণ variables `wrangler.toml` থেকে পরিচালিত হচ্ছে, `ADMIN_ALLOWED_ORIGINS` সেখানে যোগ করার দরকার নেই। Origin-এ `/ead/` path বা trailing slash দেবেন না।

### GitHub token

GitHub Settings → Developer settings → Personal access tokens → Fine-grained tokens থেকে token তৈরি করুন। Repository access শুধু `Ebrahim-ead/ead`-এ সীমিত রাখুন; **Contents: Read and write**, **Pull requests: Read and write** দিন (Metadata read-only default)। Token-এর মেয়াদ নির্ধারণ করুন। Token শুধু Worker-এর `GITHUB_TOKEN` secret-এ থাকবে—HTML, JavaScript, Git repository, screenshot বা chat-এ নয়। Cloudflare Build-এর API token আলাদা; সেটি GitHub token-এর জায়গায় ব্যবহার করবেন না।

### Admin password

নতুন random password/password-manager entry তৈরি করুন; অন্য কোথাও ব্যবহৃত password পুনর্ব্যবহার করবেন না। এটি Worker-এর `ADMIN_PASSWORD` Secret হিসেবে রাখুন। প্যানেল password-টি শুধু বর্তমান browser tab-এর memory-তে রাখে, request body/URL-এ রাখে না, এবং sign out করলে মুছে দেয়। Secret না থাকলে বা ১০–২০ অক্ষরের সীমার বাইরে হলে API fail-closed হয়ে 503 দেয়; ভুল password-এ 401 দেয়। আগের secret ২০ অক্ষরের বেশি হলে এই policy deploy করার পর সেটিকে নতুন ১০–২০ অক্ষরের Secret দিয়ে প্রতিস্থাপন করতে হবে। Production secrets Preview environment-এ দেবেন না।

Variables/secrets যোগ বা বদলানোর পর Worker-এর production deployment সফল হয়েছে কি না দেখুন। GitHub Pages repo-তে `admin.html`-এর পরিবর্তন `main`-এ merge হলে public site-এর GitHub Pages deployment-ও স্বাভাবিকভাবে চলবে।

## যাচাই

1. Worker-এর production deployment সফল এবং `workers.dev` URL চালু—এটি নিশ্চিত করুন।
2. `https://ebrahim-ead.github.io/ead/admin.html` খুলে admin password দিয়ে লগইন করুন। ভুল password-এ প্যানেল খোলা উচিত নয়।
3. editor ও content library লোড হচ্ছে কি না দেখুন।
4. ছোট একটি test draft জমা দিয়ে GitHub-এ reviewable PR তৈরি হয়েছে কি না দেখুন। Test draft প্রকাশ করতে না চাইলে PR merge না করে বন্ধ করুন।
5. আসল কনটেন্টের PR স্বাভাবিক review/merge নিয়মে merge করুন। Merge-ই public GitHub Pages-এ প্রকাশের trigger।

## Local checks

Repository root থেকে Node.js 22-এ চালান:

```sh
node tools/test_admin_builder.mjs
node tools/test_admin_auth.mjs
node tools/test_admin_worker.mjs
node tools/test_admin_ui.mjs
node tools/test_admin_github.mjs
npx wrangler deploy --dry-run
```

এসব local/offline বা dry-run পরীক্ষা; এগুলো বাস্তব GitHub PR তৈরি বা Cloudflare production deployment করে না। Local Pages Functions-এর জন্য `.dev.vars.example` দেখে `.dev.vars` তৈরি করুন; `.dev.vars` commit করবেন না.
