# Ebrahim Ead কনটেন্ট অ্যাডমিন

অ্যাডমিন প্যানেলের ঠিকানা হবে **`https://ebrahim-ead.github.io/ead/admin.html`**—প্রকাশিত সাইটের একই GitHub Pages host ও একই `/ead/` path-এ। এই পাতা থেকে কনটেন্ট জমা দিলে Cloudflare Pages Functions API GitHub-এ reviewable Pull Request তৈরি করে; review ও merge-এর পর GitHub Pages-এর স্বাভাবিক publishing flow-তে লেখা প্রকাশ হয়।

GitHub Pages স্থির HTML/CSS/JavaScript দেয়, তাই গোপন GitHub token বা অ্যাডমিন পাসওয়ার্ড সেখানে রাখা হয় না। `admin.html`-এর UI Cloudflare API-তে HTTPS দিয়ে কথা বলে; API-তে রাখা server-side `ADMIN_PASSWORD` যাচাই না হলে কনটেন্ট/API বন্ধ থাকে। একই প্যানেল `ead-content-admin.pages.dev/admin/` থেকেও খোলা যায়, তবে সাইটে ব্যবহারের মূল ঠিকানা `.../ead/admin.html`। কোনো DNS পরিবর্তন বা public-site hosting migration লাগে না।

## কী করতে পারে

- প্রবন্ধ বা সাধারণ তথ্যপাতা তৈরি করা; এই প্যানেল দিয়ে তৈরি পৃষ্ঠা পরে সম্পাদনা করা।
- সাধারণ লেখাকে নিরাপদ HTML-এ রূপান্তর; জমা দেওয়া HTML/JavaScript executable markup হিসেবে প্রকাশ হয় না।
- প্রবন্ধ তালিকা, বাংলা search index, sitemap এবং service-worker shell version একই PR-এ আপডেট করা।
- প্যানেলের লাইব্রেরি থেকে pending PR দেখা, একই PR-এর draft সম্পাদনা করা এবং প্রকাশিত পৃষ্ঠা বদলানোর প্রস্তাব করা।
- কোনো database ছাড়া `content/admin-articles/<slug>.json`-এ সম্পাদনাযোগ্য মূল রেকর্ড রাখা।

সাধারণ পৃষ্ঠা standalone article-style layout-এ তৈরি হয়, sitemap ও search-এ যোগ হয়, কিন্তু সাইটের প্রধান navigation-এ নিজে থেকে যোগ হয় না। আগের hand-authored HTML—যার সঙ্গে এই JSON record নেই—overwrite করা হয় না। Delete, ছবি/ফাইল upload, scheduled publication, custom HTML/inline links বা সরাসরি merge নেই।

## Cloudflare Pages API project

Cloudflare Pages project-টি backend/API চালায়; public site-টিকে GitHub Pages-এই রাখুন.

1. Workers & Pages → Create application → **Pages → Connect to Git** থেকে `Ebrahim-ead/ead` যুক্ত করুন। Project name দিন `ead-content-admin`।
2. Root directory `cloudflare-admin`; Framework preset **None**; build command ফাঁকা; build output directory `public`; production branch `main`।
3. Project-এর production hostname হবে `https://ead-content-admin.pages.dev`। Frontend-এর API origin এই hostname-ই ব্যবহার করে।
4. এই flow-তে Cloudflare Access application ব্যবহার করা হয় না। Pages project-এ Access policy দিয়ে `pages.dev`-কে API-এর সামনে আটকে রাখবেন না; login ও server-side password check এই app-ই করে। আগের setup নির্দেশে এই hostname-এর জন্য Access application তৈরি করে থাকলে চালুর আগে সেটি সরান/disable করুন—Access challenge API request-কে Cloudflare Functions-এ পৌঁছাতে দেবে না।

## Production configuration

Pages project → Settings → **Variables and secrets** → **Production**-এ নিচের secrets দিন:

| নাম | ধরন | মান |
| --- | --- | --- |
| `GITHUB_TOKEN` | Secret | শুধু `Ebrahim-ead/ead`-এ সীমিত fine-grained token |
| `ADMIN_PASSWORD` | Secret | নতুন, অনন্য ও randomly generated অন্তত ২৪ অক্ষরের পাসওয়ার্ড; ৩২+ অক্ষর সুপারিশ |

`ADMIN_ALLOWED_ORIGINS` secret নয়। এই project-এর সাধারণ variables `cloudflare-admin/wrangler.toml` থেকে পরিচালিত হয়, তাই Dashboard-এর ওই dialog-এ এটি যোগ করা যাবে না। Repository-র Wrangler config-এ নিচের মান রাখা আছে:

```toml
[vars]
ADMIN_ALLOWED_ORIGINS = "https://ebrahim-ead.github.io"
```

Path বা trailing slash দেবেন না। এ মান বদলালে code update ও Pages deployment লাগবে।

### GitHub token

GitHub Settings → Developer settings → Personal access tokens → Fine-grained tokens থেকে token তৈরি করুন। Repository access শুধু `Ebrahim-ead/ead`-এ সীমিত রাখুন; **Contents: Read and write**, **Pull requests: Read and write** দিন (Metadata read-only default)। Token-এর মেয়াদ নির্ধারণ করুন। Token শুধু Cloudflare-এর `GITHUB_TOKEN` secret-এ থাকবে—HTML, JavaScript, Git repository, screenshot বা chat-এ নয়।

### Admin password

নতুন random password/password-manager entry তৈরি করুন; অন্য কোথাও ব্যবহৃত password পুনর্ব্যবহার করবেন না। এটি Cloudflare-এ `ADMIN_PASSWORD` Secret হিসেবে রাখুন। প্যানেল password-টি শুধু বর্তমান browser tab-এর memory-তে রাখে, request body/URL-এ রাখে না, এবং sign out করলে মুছে দেয়। Secret না থাকলে বা ২৪ অক্ষরের কম হলে API fail-closed হয়ে 503 দেয়; ভুল password-এ 401 দেয়।

`ADMIN_ALLOWED_ORIGINS`-এ শুধু browser Origin দিন: GitHub Pages-এর `/ead/` path Origin-এর অংশ নয়। Production secrets Preview environment-এ দেবেন না। Preview-এ API password/GitHub token না থাকলে protected API স্বাভাবিকভাবেই কাজ করবে না.

Variables/secrets যোগ বা বদলানোর পর Cloudflare-এ **Production redeploy** করে সর্বশেষ deployment সফল হয়েছে কি না দেখুন. GitHub Pages repo-তে `admin.html`-এর পরিবর্তন merge হলে public site-এর GitHub Pages deployment-ও স্বাভাবিকভাবে চলবে.

## যাচাই

1. `https://ebrahim-ead.github.io/ead/admin.html` খুলুন। বাংলা password gate দেখা উচিত; পাসওয়ার্ড ছাড়া record বা GitHub API request হওয়া উচিত নয়।
2. ভুল password দিলে প্যানেল খুলবে না। সঠিক password দিলে article/page editor ও content library লোড হবে।
3. ছোট একটি test draft জমা দিয়ে GitHub-এ reviewable PR তৈরি হয়েছে কি না দেখুন। HTML ও সংশ্লিষ্ট generated files review করুন। Test draft প্রকাশ করতে না চাইলে PR merge না করে বন্ধ করুন।
4. Site Tests সফল এবং পরিবর্তন যাচাই করা হলে, আসল কনটেন্টের PR-কে স্বাভাবিক review/merge নিয়মে merge করুন। Merge-ই public GitHub Pages-এ প্রকাশের trigger।

## Local checks

Repository root থেকে Node.js 22-এ চালান:

```sh
node tools/test_admin_builder.mjs
node tools/test_admin_auth.mjs
node tools/test_admin_ui.mjs
node tools/test_admin_github.mjs
```

এসব offline/mocked পরীক্ষা; এগুলো বাস্তব GitHub PR তৈরি বা Cloudflare deployment করে না। Local Pages Functions-এর জন্য `.dev.vars.example` দেখে `.dev.vars` তৈরি করুন; `.dev.vars` commit করবেন না।
