/* ============================================================
   test_search.mjs — সাইট-সার্চের স্বয়ংক্রিয় পরীক্ষা
   ------------------------------------------------------------
   চালাতে:  node tools/test_search.mjs
   যা যাচাই করে:
     · সূচি লোড হয় ও आकार ঠিক
     · প্রতিটি পাতায় বোতাম ও স্ক্রিপ্ট আছে
     · সার্চ-ফল প্রাসঙ্গিক (সূরা, হাদিস, বই, প্রবন্ধ)
     · কোনো ইনজেকশন ঝুঁকি নেই (innerHTML-এ ব্যবহারকারীর লেখা যায় না)
     · লিংক-লক্ষ্য বৈধ hash/পাতা
   ============================================================ */
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(new URL('.', import.meta.url).pathname, '..');
let pass = 0, fail = 0;
const ok = (m) => { pass++; console.log(`  ✓ ${m}`); };
const bad = (m) => { fail++; console.log(`  ✗ ${m}`); };

/* ── ১. সূচি ── */
console.log('\nসূচি');
const idxSrc = fs.readFileSync(path.join(ROOT, 'assets/search-index.js'), 'utf8');
const dom0 = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' });
dom0.window.eval(idxSrc);
const DATA = dom0.window.SITE_SEARCH;
if (Array.isArray(DATA) && DATA.length > 100) ok(`সূচি লোড — ${DATA.length} এন্ট্রি`);
else bad(`সূচি লোড হয়নি (${DATA && DATA.length})`);

const bytes = fs.statSync(path.join(ROOT, 'assets/search-index.js')).size;
if (bytes < 300 * 1024) ok(`আকার ${(bytes / 1024).toFixed(0)} KB (< 300 KB)`);
else bad(`আকার বেশি — ${(bytes / 1024).toFixed(0)} KB`);

const types = {};
DATA.forEach((r) => { types[r.t] = (types[r.t] || 0) + 1; });
console.log(`     ${Object.entries(types).map(([k, v]) => `${k}:${v}`).join(' · ')}`);
const need = ['page', 'quran', 'hadith', 'grantho'];
need.every((t) => types[t]) ? ok('সব ধরন আছে') : bad('কোনো ধরন অনুপস্থিত');

/* প্রতিটি এন্ট্রির বাধ্যতামূলক ক্ষেত্র */
const malformed = DATA.filter((r) => !r.n || !r.u || !r.t);
malformed.length === 0 ? ok('সব এন্ট্রিতে নাম ও URL আছে') : bad(`${malformed.length}টি ভাঙা এন্ট্রি`);
const answerPage = DATA.find((r) => r.u === 'answers.html');
answerPage && answerPage.n.includes('প্রশ্নোত্তর') ? ok('পাবলিক প্রশ্নোত্তর-পাতা সার্চ সূচিতে আছে') : bad('প্রশ্নোত্তর-পাতা সার্চ সূচিতে নেই');
const suggestionsPage = DATA.find((r) => r.u === 'suggestions.html');
suggestionsPage && suggestionsPage.n.includes('পরামর্শ') ? ok('সাইট-পরামর্শ পাতাটি সার্চ সূচিতে আছে') : bad('সাইট-পরামর্শ পাতা সার্চ সূচিতে নেই');
const articleUiLeak = DATA.filter((r) => r.t === 'page' && /মন্তব্য জমা দিন|অনুমোদনের অপেক্ষায়/.test(r.k || ''));
articleUiLeak.length === 0 ? ok('মন্তব্য ফর্মের UI copy প্রবন্ধ-সার্চে ঢোকেনি') : bad(`মন্তব্য UI-এর copy ${articleUiLeak.length}টি প্রবন্ধ-এন্ট্রিতে ঢুকেছে`);

// Deep links should open a real search, including while the index is still loading.
const deep = new JSDOM('<!doctype html><title>Search</title><button data-search-open>Search</button>', { runScripts: 'outside-only', url: 'https://ebrahim-ead.github.io/ead/?q=%E0%A6%95%E0%A7%81%E0%A6%B0%E0%A6%86%E0%A6%A8' });
deep.window.SITE_SEARCH = DATA;
deep.window.eval(fs.readFileSync(path.join(ROOT, 'assets/site-search.js'), 'utf8'));
if (!deep.window.document.querySelector('.ss').hidden && deep.window.document.querySelector('.ss-input').value === 'কুরআন') ok('শেয়ার করা সার্চ URL খোলে');
else bad('শেয়ার করা সার্চ URL কাজ করে না');
deep.window.close();

/* ── ২. প্রতিটি পাতায় তারের সংযোগ ── */
console.log('\nপাতা-সংযোগ');
const pages = fs.readdirSync(ROOT).filter((f) => f.endsWith('.html') && f !== 'atheism-2.html' && f !== 'admin.html' && !/^google[0-9a-f]+\.html$/i.test(f));
const missingBtn = [], missingScript = [];
for (const f of pages) {
  const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
  if (!s.includes('data-search-open')) missingBtn.push(f);
  if (!s.includes('assets/site-search.js')) missingScript.push(f);
}
missingBtn.length === 0 ? ok(`${pages.length}টি পাতায় বোতাম`) : bad(`বোতাম নেই: ${missingBtn.join(', ')}`);
missingScript.length === 0 ? ok(`${pages.length}টি পাতায় স্ক্রিপ্ট`) : bad(`স্ক্রিপ্ট নেই: ${missingScript.join(', ')}`);

/* ── ৩. সার্চ-লজিক (ব্রাউজারে চালিয়ে) ── */
console.log('\nসার্চ-ফল');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const dom = new JSDOM(page, { runScripts: 'dangerously', url: 'https://ebrahim-ead.github.io/ead/' });
const w = dom.window;
const d = w.document;

// সার্চ এখন সূচি চাহিদা-মতো লোড করে (document.currentScript → null in jsdom),
// তাই পাথটা হাতে বলে দিই; jsdom fetch করতে পারে না বলে সূচিটাও হাতে ইনজেক্ট করি।
w.__SEARCH_INDEX_PATH = 'assets/search-index.js';
w.SITE_SEARCH = undefined;
for (const src of ['assets/search-index.js', 'assets/site-search.js']) {
  const el = d.createElement('script');
  el.textContent = fs.readFileSync(path.join(ROOT, src), 'utf8');
  d.body.appendChild(el);
}

const modal = d.querySelector('.ss');
modal ? ok('মোডাল তৈরি হয়েছে') : bad('মোডাল নেই');
const btn = d.querySelector('[data-search-open]');
btn ? ok('সার্চ-বোতাম পাওয়া গেছে') : bad('সার্চ-বোতাম নেই');

// Modal opening must trap focus immediately, even before its deferred focus
// animation, and a close must not let that timer steal focus back afterward.
btn.focus();
btn.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
const earlyTab = new w.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
d.dispatchEvent(earlyTab);
if (earlyTab.defaultPrevented && d.activeElement === d.querySelector('.ss-input')) ok('মোডাল খোলার পর প্রথম Tab ফোকাসকে সার্চ ইনপুটে ধরে');
else bad('মোডাল খোলার পর প্রথম Tab ফোকাসকে সার্চ ইনপুটে ধরে না');
d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
await new Promise((resolve) => setTimeout(resolve, 30));
if (modal.hidden && d.activeElement === btn) ok('Esc চাপার পর দেরিতে আসা ফোকাস-টাইমার মোডাল বন্ধ করে আবার ফোকাস নেয় না');
else bad('Esc-এর পর দেরিতে আসা ফোকাস-টাইমার বন্ধ মোডালে ফোকাস সরিয়েছে');
const ctrlK = new w.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true });
d.dispatchEvent(ctrlK);
if (ctrlK.defaultPrevented && !modal.hidden) ok('Ctrl+K সার্চ খোলে এবং ব্রাউজারের ডিফল্ট শর্টকাট থামায়');
else bad('Ctrl+K সার্চ খোলেনি');
d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
const slash = new w.KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true });
d.dispatchEvent(slash);
if (slash.defaultPrevented && !modal.hidden) ok('/ শর্টকাট সার্চ খোলে');
else bad('/ শর্টকাট সার্চ খোলেনি');
d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
await new Promise((resolve) => setTimeout(resolve, 25));

function run(query) {
  const input = d.querySelector('.ss-input');
  const root = d.querySelector('.ss');
  // মোডাল খুলি — এখন সূচি চাহিদা-মতো নামে, open() ডাকলেই তা হয়
  const btn = d.querySelector('[data-search-open]');
  if (root.hidden) btn.dispatchEvent(new w.Event('click', { bubbles: true }));
  root.hidden = false;
  input.value = query;
  input.dispatchEvent(new w.Event('input'));
  // debounce ৯০ms — opoড়া
  const t0 = Date.now();
  while (Date.now() - t0 < 0) { /* noop */ }
  return new Promise((res) => setTimeout(() => res(collect()), 140));
}
function collect() {
  return [...d.querySelectorAll('.ss-result')].map((li) => ({
    name: li.querySelector('.ss-name')?.textContent || '',
    href: li.dataset.href,
    tag: li.querySelector('.ss-tag')?.textContent
  }));
}

const cases = [
  ['ইয়াসিন', (r) => r.some((x) => x.name.includes('ইয়াস') && x.name.includes('ন'))],
  ['বুখারী', (r) => r.some((x) => x.name.includes('বুখারী'))],
  ['ফিলিস্তিন', (r) => r.some((x) => x.name.includes('ফিলিস্তিন'))],
  ['বাইবেল', (r) => r.some((x) => x.name.includes('বাইবেল'))],
  ['গীতা', (r) => r.some((x) => x.name.includes('গীতা'))],
  ['zxqwv', (r) => r.length === 0],
];

for (const [q, test] of cases) {
  const r = await run(q);
  test(r) ? ok(`«${q}» → ${r.length} ফল`) : bad(`«${q}» → অপ্রাসঙ্গিক ${r.length} ফল: ${r.slice(0, 3).map((x) => x.name).join(' | ')}`);
}

/* ── ৩ক. গ্রন্থ (বাইবেল) ── */
console.log('\nগ্রন্থ-সার্চ');
const grantho = DATA.filter((r) => r.t === 'grantho');
grantho.length >= 100 ? ok(`${grantho.length}টি গ্রন্থ-এন্ট্রি`) : bad(`গ্রন্থ-এন্ট্রি কম: ${grantho.length}`);
const bibl = grantho.filter((r) => r.u.startsWith('grantho/christian/bible.html'));
bibl.length >= 40 ? ok(`বাইবেলের ${bibl.length}টি বই সূচিতে`) : bad(`বাইবেল-এন্ট্রি কম: ${bibl.length}`);
const noEmpty = grantho.every((r) => /[1-9]\d*টি শ্লোক/.test(r.d || ''));
noEmpty ? ok('ফাঁকা (0 শ্লোক) এন্ট্রি নেই') : bad('ফাঁকা এন্ট্রি আছে (count=0)');
for (const q of ['মথি', 'আদিপুস্তক', 'যোহন']) {
  const r = await run(q);
  const hit = r.some((x) => x.href && x.href.startsWith('grantho/christian/bible.html'));
  hit ? ok(`«${q}» → বাইবেলের বই মিলেছে`) : bad(`«${q}» → বাইবেলের বই মেলেনি`);
}
const enBooks = grantho.filter((r) => r.u.startsWith('grantho/christian/english-bible.html'));
enBooks.length === 73 ? ok(`English Bible-এর ৭৩টি বই সূচিতে`) : bad(`English Bible বই কম/ভুল: ${enBooks.length}`);
const hubCheck = ['grantho/islam.html', 'grantho/hindu.html', 'grantho/christian.html', 'grantho/hindu/veda.html'];
hubCheck.every((u) => DATA.some((r) => r.u === u)) ? ok('সব ধর্মগ্রন্থ হাব-পাতা সূচিতে') : bad('কোনো হাব-পাতা সূচিতে নেই');

/* ── ৩ক১. গীতা/ধম্মপদ শ্লোক ও সংরক্ষিত পাঠ ── */
const gvSrc = fs.readFileSync(path.join(ROOT, 'assets/search-grantho.js'), 'utf8');
const gvEl = d.createElement('script');
gvEl.textContent = gvSrc;
d.body.appendChild(gvEl);
w.localStorage.setItem('grantho.bm.v1.gita', JSON.stringify([{ id: '2:47', ref: '২:৪৭', label: 'গীতা ২:৪৭', url: 'grantho/hindu/gita.html#ch2:47' }]));
const inp0 = d.querySelector('.ss-input');
inp0.value = '';
inp0.dispatchEvent(new w.Event('input'));
await new Promise((r) => setTimeout(r, 140));
d.querySelector('.ss-saved-item') ? ok('খালি সার্চে সংরক্ষিত পাঠ প্রিভিউ দেখায়') : bad('সংরক্ষিত পাঠ প্রিভিউ নেই');
const rgv = await run('অর্জুন');
rgv.some((x) => x.href && x.href.startsWith('grantho/hindu/gita.html#ch'))
  ? ok('গীতার শ্লোক সরাসরি সার্চে মেলে')
  : bad('গীতার শ্লোক সার্চে মেলেনি');

/* ── ৩খ. হাইলাইট ── */
console.log('\nহাইলাইট');
await run('সূরা');
const marks = d.querySelectorAll('.ss-results mark');
marks.length > 0 ? ok(`${marks.length}টি মিল-অংশ <mark>-এ`) : bad('হাইলাইট নেই');
const markText = marks[0]?.textContent || '';
markText.includes('সূরা') ? ok(`হাইলাইট-লেখা সঠিক «${markText}»`) : bad(`ভুল হাইলাইট «${markText}»`);

w.SITE_SEARCH.push({ t: 'page', u: 'test.html', n: 'র\u200cয়\u09bcাল সূরা ইয়াসিন', d: 'পরীক্ষা' });
const rShift = await run('ইয়াসিন');
const shiftMark = [...d.querySelectorAll('.ss-results .ss-name mark')].map((m) => m.textContent).find((t) => /ইয়াসিন/.test(t));
w.SITE_SEARCH.pop();
shiftMark === 'ইয়াসিন'
  ? ok(`নুকতা/ZWNJ-যুক্ত লেখায় হাইলাইট সরে যায় না («${shiftMark}»)`)
  : bad(`নুকতা/ZWNJ-যুক্ত লেখায় হাইলাইট সরে গেছে («${shiftMark}»)`);

/* ── ৪. নিরাপত্তা: ব্যবহারকারীর লেখা HTML হিসেবে ঢোকে না ── */
console.log('\nনিরাপত্তা');
const xs = await run('<img src=x onerror=alert(1)>');
const injected = d.querySelector('.ss-results img');
!injected ? ok('HTML-ইনজেকশন ঠেকানো হয়েছে') : bad('XSS ঝুঁকি — <img> ঢুকে গেছে');

/* ── ৫. URL-লক্ষ্য বৈধ ── */
console.log('\nলিংক-লক্ষ্য');
const badUrls = DATA.filter((r) => {
  const base = r.u.split('#')[0].split('?')[0];
  return base && !fs.existsSync(path.join(ROOT, base));
});
badUrls.length === 0 ? ok('সব URL বিদ্যমান ফাইলে যায়') : bad(`${badUrls.length}টি ভাঙা: ${badUrls.slice(0, 3).map((r) => r.u).join(', ')}`);

/* ── ফলাফল ── */
console.log(`\n${fail === 0 ? '✓' : '✗'} পাশ ${pass} · ফেল ${fail}\n`);
process.exit(fail === 0 ? 0 : 1);
