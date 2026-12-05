# Ebrahim Ead কনটেন্ট অ্যাডমিন

এটি সাইটের বাইরে আলাদা Cloudflare Pages অ্যাপ। এখানে প্রবন্ধ বা সাধারণ পৃষ্ঠা লিখে **GitHub Pull Request** তৈরি করা হয়; review ও merge হওয়ার পর আগের GitHub Pages publishing flow সাইটে পরিবর্তন প্রকাশ করে। এই অ্যাপ GitHub Pages, DNS, registrar, বা বর্তমান public hosting বদলায় না। কোনো Cloudflare account/deployment/DNS পরিবর্তন এই repository থেকে করা হয়নি।

## কী সমর্থন করে

- নতুন article এবং সাধারণ তথ্যপাতা তৈরি করা, এবং এই প্যানেল দিয়ে তৈরি/সংরক্ষিত পৃষ্ঠা পরে সম্পাদনা করা।
- সাধারণ লেখাকে নিরাপদ HTML-এ রূপান্তর; HTML/JavaScript paste করলেও তা executable markup হিসেবে প্রকাশ হয় না।
- প্রবন্ধ তালিকা, বাংলা search index, sitemap এবং service-worker shell version-এর প্রয়োজনীয় আপডেট একই PR-এ পাঠানো।
- GitHub review/Actions-এর পরে merge করলেই GitHub Pages-এ প্রকাশ। Pending PR থাকলে লাইব্রেরি থেকে একই PR-এর draft পুনরায় খোলা ও সম্পাদনা করা যায়।
- কোনো database নেই। সম্পাদনাযোগ্য মূল রেকর্ড থাকবে `content/admin-articles/<slug>.json`-এ।

সাধারণ পৃষ্ঠা standalone article-style layout-এ তৈরি হয়, sitemap ও search-এ যোগ হয়, কিন্তু সাইটের প্রধান navigation-এ নিজে থেকে যোগ হয় না। আগের hand-authored HTML (যার সঙ্গে এই JSON record নেই) overwrite করা হয় না। Delete, ছবি/ফাইল upload, scheduled publication, custom HTML/inline links বা সরাসরি merge এই সংস্করণে নেই।

## Cloudflare-এ স্থাপন (ব্যবহারকারীর Cloudflare account প্রয়োজন)

### 1. আলাদা Pages project তৈরি করুন

1. Cloudflare Dashboard-এ Pages project তৈরি করে GitHub repository `Ebrahim-ead/ead` যুক্ত করুন। এটি public site-এর Pages project নয়—এই project শুধুমাত্র admin app চালাবে।
2. Project-এর root directory দিন `cloudflare-admin`। Framework preset: **None**; build command ফাঁকা; build output directory `public`। `cloudflare-admin/wrangler.toml`-এ Pages output path-ও নির্দিষ্ট আছে।
3. Production branch `main` রাখুন। Preview deployment ব্যবহার করলে সেগুলোকেও admin হিসেবে public করবেন না।

### 2. GitHub token-টি secret হিসেবে যোগ করুন

1. GitHub-এ **fine-grained personal access token** তৈরি করুন; repository access কেবল `Ebrahim-ead/ead`-এ সীমিত রাখুন।
2. ন্যূনতম permission: **Contents: Read and write**, **Pull requests: Read and write** (Metadata read-only default)। Token-এর মেয়াদ নির্ধারণ করুন এবং প্রয়োজন না হলে revoke/rotate করুন।
3. Cloudflare Pages → Settings → Variables and Secrets-এ production-এর জন্য `GITHUB_TOKEN` নামে **secret** হিসেবে রাখুন। Preview-এর জন্য আলাদা Access application/policy দিয়ে প্রতিটি preview hostname সুরক্ষিত না করা পর্যন্ত token দেবেন না। Token browser code-এ, Git repository-তে, build output-এ বা chat-এ দেবেন না।

### 3. Cloudflare Access বাধ্যতামূলক করুন

**DNS না বদলে দ্রুততম পথ:** Pages project-এর production address (`<project>.pages.dev`) ব্যবহার করুন। প্রথম deployment-এর পরে Workers & Pages → project → **Settings → General → Enable access policy** চালু করুন। খেয়াল রাখুন: এই toggle সাধারণত preview deployment সুরক্ষিত করে; production `pages.dev` address-ও সুরক্ষিত করতে আলাদা ধাপ লাগে।

1. Pages project-এর **Settings → Access policy → Manage** থেকে Access application খুলুন। Zero Trust → Access → Applications-এ ওই application **Configure** করুন।
2. **Public hostname**-এ production project-এর `<project>.pages.dev` address রাখুন—`*` wildcard subdomain মুছে দিন, যাতে production hostname-টি নিজে Access-এর পেছনে থাকে। Application name বদলাতে বললে আলাদা নাম দিন। Access policy-তে শুধু আপনার নির্দিষ্ট email address-গুলো allow করুন।
3. Pages project settings-এ ফিরে preview deployment protection-ও চালু রাখুন; production hostname এবং preview host—দুটোর Access application আলাদা করে যাচাই করুন। Login ছাড়া `/admin/` ও `/api/` বন্ধ থাকা উচিত।

Cloudflare Pages-এর `pages.dev` production host-এ Access প্রয়োগের এই ধাপগুলো Cloudflare-এর বর্তমান Pages known-issues guide-এ আছে। শুধু preview protection চালু থাকলেই production `pages.dev` বা custom domain সুরক্ষিত হয় না। [Pages known issues](https://developers.cloudflare.com/pages/platform/known-issues/) · [Preview deployments](https://developers.cloudflare.com/pages/configuration/preview-deployments/)

নিজের custom admin hostname ব্যবহার করতে চাইলে সেটি Pages project-এর **Custom domains**-এ যোগ করে ওই hostname-এর জন্য আলাদা **Self-hosted Access application** তৈরি করুন। DNS/CNAME বা nameserver পরিবর্তনের দরকার হতে পারে; DNS provider ও records না জেনে সেগুলো বদলাবেন না। এই ধাপগুলোতে কোনো DNS পরিবর্তন করা হয়নি।

Access application তৈরি করার পরে Pages project-এর production Variables-এ দিন:

- `CF_ACCESS_TEAM_DOMAIN` — Access team domain, যেমন `your-team.cloudflareaccess.com` (protocol দেওয়া থাকলেও চলে)।
- `CF_ACCESS_AUD` — ওই Access application-এর Audience (AUD) tag।
- `ADMIN_EMAILS` — অনুমোদিত exact email address-গুলোর comma-separated allowlist; যেমন `name@example.com`।

Access নিজে hostname-এ login করায়; app-ও `Cf-Access-Jwt-Assertion`-এর RSA signature, issuer, audience, expiry/not-before এবং email allowlist যাচাই করে। Missing/ভুল configuration হলে protected app/API বন্ধ থাকে। Pages-এর preview protection-কে production host-এর Access protection ধরে নেবেন না; deployment-এর প্রত্যেক hostname পরীক্ষা করুন।

### 4. Deploy ও যাচাই

1. Production deployment সফল হলে Access login পেরিয়ে `/admin/` খুলুন। `/api/auth`-এ অনুমোদিত email দেখা এবং `/api/content/records`-এ JSON response আসা উচিত। Login ছাড়া `/admin/` ও `/api/` প্রত্যাখ্যাত হওয়া উচিত।
2. ছোট test draft তৈরি করে PR পরীক্ষা করুন। PR-এ নতুন `<slug>.html`, `content/admin-articles/<slug>.json`, `atheism.html`, `assets/search-index.js`, `sitemap.xml` এবং `sw.js` থাকার কথা।
3. GitHub Actions-এর Site Tests সফল হওয়া, generated HTML ও links পর্যালোচনা করা, তারপর আপনার স্বাভাবিক review/merge নিয়মে merge করুন। Merge হলো public-site publish trigger; admin আলাদা Cloudflare Pages project-এই থাকবে।
4. Admin PR-এ ভুল বা সংবেদনশীল তথ্য গেলে merge করবেন না; PR বন্ধ করে branch/token/config পর্যালোচনা করুন।

## Configuration reference

| নাম | কোথায় | উদ্দেশ্য |
| --- | --- | --- |
| `GITHUB_TOKEN` | Cloudflare secret | নির্দিষ্ট repository-তে file/branch/PR তৈরি ও পড়া |
| `CF_ACCESS_TEAM_DOMAIN` | Cloudflare Pages variable | JWT issuer ও Access JWKS endpoint |
| `CF_ACCESS_AUD` | Cloudflare Pages variable | JWT audience binding |
| `ADMIN_EMAILS` | Cloudflare Pages variable | server-side exact email allowlist |

`cloudflare-admin/.dev.vars.example` শুধু local reference; এতে কার্যকর secret নেই। বাস্তব local values থাকলে file-টির নাম `.dev.vars` রাখুন—এটি `.gitignore`-এ বাদ। Production-এ Dashboard secrets/variables ব্যবহার করুন।

## Local checks

Node.js 22 দিয়ে repository root থেকে চালান:

```sh
node tools/test_admin_builder.mjs
```

Builder ও input validation-এর offline পরীক্ষা হয়; এতে GitHub-এ কিছু লেখা বা Cloudflare deployment হয় না। Live GitHub PR তৈরি করার test এই suite করে না।
