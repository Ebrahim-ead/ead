#!/usr/bin/env node
/**
 * সাইট-অডিট — প্রতিটি পাতায় JS error, ভাঙা script, SEO, base64 ছবি ও ফুটার যাচাই।
 *
 * ব্যবহার:
 *     npm i jsdom            # একবার
 *     node tools/audit_site.mjs            # ৩১টি পাতা
 *     node tools/audit_site.mjs hadith.html
 *
 * যা দেখে: inline/Ext JS চালিয়ে error, script ফাইল আছে কি না, site.css ও
 * site-extra.css, og:image, canonical, base64 ছবি (data:…;base64), ফুটারের বছর (id="yr")।
 * fetch-স্টাব লোকাল ফাইল থেকেই ডেটা দেয়, তাই নেটওয়ার্ক লাগে না।
 * শেষ লাইন: «issues: 0 / 31» — শূন্য হলেই সব ঠিক।
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOTDIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
import { JSDOM, VirtualConsole } from 'jsdom';
const arg = process.argv.slice(2);
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory()
  // assets/ বাদ (নিজস্ব HTML নয়), node_modules বাদ, cloudflare-admin/ আলাদা
  // backend, আর admin.html password-gated console—কোনোটিই public-site audit নয়।
  ? (e.name === 'assets' || e.name === 'node_modules' || e.name === 'cloudflare-admin' || e.name.startsWith('.')
      ? [] : walk(path.join(d, e.name)))
  : (e.name.endsWith('.html') && e.name !== 'admin.html' && !/^google[0-9a-f]+\.html$/i.test(e.name) ? [path.join(d, e.name)] : []));
const files = arg.length ? arg : walk(ROOTDIR).map((p) => path.relative(ROOTDIR, p));
let issues=0;
for(const f of files){
  const html=fs.readFileSync(f,'utf8');
  const errs=[];
  const vc=new VirtualConsole();
  vc.on('jsdomError',e=>errs.push('jsdomError: '+e.message));
  vc.on('error',(...a)=>errs.push('console.error: '+a.join(' ')));
  const dom=new JSDOM(html,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://ebrahim-ead.github.io/ead/'+path.relative(ROOTDIR,f),virtualConsole:vc});
  const {window}=dom, doc=window.document;
  window.requestAnimationFrame=cb=>setTimeout(()=>cb(Date.now()),0);
  window.matchMedia=window.matchMedia||(()=>({matches:false,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}}));
  window.IntersectionObserver=class{constructor(cb){this.cb=cb}observe(){}unobserve(){}disconnect(){}};

  // fetch-stub: ব্রাউজারে fetch থাকে; jsdom-এ নেই — লোকাল ফাইল থেকেই সেবা দিই
  window.fetch=(u)=>{try{
    const rel=String(u.src||u).replace(/^https?:\/\/[^/]+\/ead\//,'').replace(/^\/ead\//,'').split('?')[0].replace(/^\.\.\/\.\.\//,'');
    const fp=path.join(ROOTDIR,rel);
    if(!fs.existsSync(fp)) return Promise.resolve({ok:false,status:404,json:()=>Promise.resolve({}),text:()=>Promise.resolve('')});
    const t=fs.readFileSync(fp,'utf8');
    return Promise.resolve({ok:true,status:200,json:()=>Promise.resolve(JSON.parse(t)),text:()=>Promise.resolve(t)});
  }catch(e){return Promise.reject(e)}};
  // inline scripts (skip JSON-LD / non-JS script blocks, validate JSON-LD separately)
  for(const s of [...doc.querySelectorAll('script:not([src])')]){
    const tp=(s.getAttribute('type')||'').trim().toLowerCase();
    if(tp==='application/ld+json'){
      try{ JSON.parse(s.textContent); }catch(e){ errs.push('invalid JSON-LD: '+e.message); }
      continue;
    }
    if(tp && !/(?:java|ecma)script|module/i.test(tp)) continue;
    try{ new window.Function(s.textContent).call(window); }catch(e){ errs.push('inline JS: '+e.message); }
  }
  for(const s of [...doc.querySelectorAll('script[src]')]){
    const raw=s.getAttribute('src').split('?')[0];
    const p=raw.startsWith('http')?path.join(ROOTDIR,raw.replace(/^https?:\/\/[^/]+\/ead\//,''))
      :raw.startsWith('/')?path.join(ROOTDIR,raw.replace(/^\/ead\//,''))
      :path.resolve(path.dirname(path.resolve(f)),raw);
    if(!fs.existsSync(p)){ errs.push('missing script: '+raw); continue; }
    try{ new window.Function(fs.readFileSync(p,'utf8')).call(window); }catch(e){ errs.push('ext JS '+raw+': '+e.message); }
  }
  // structure checks
  const need=['site.css','site-extra.css'];
  for(const n of need) if(!html.includes(n)) errs.push('missing '+n);
  for(const cssLink of [...doc.querySelectorAll('link[rel="stylesheet"]')]){
    const h=cssLink.getAttribute('href')||'';
    if(/(?:^|\/)(?:site|site-extra|nav-motion)\.css(?:\?|$)/.test(h) && cssLink.getAttribute('media')==='print'){
      errs.push('blocking stylesheet should not use media="print" (causes refresh FOUC): '+h);
    }
  }
  if(!/property="og:image"/.test(html)) errs.push('no og:image');
  // 404.html আর offline.html — দুটোই সার্চে যাওয়ার যোগ্য নয়: noindex থাকবে,
  // canonical থাকবে না (canonical থাকলে সার্চ-ইঞ্জিন ওদের আলাদা পাতা ভাবতে পারে)।
  // পাশাপাশি যেকোনো গভীর URL-এ (/ead/grantho/...) রেন্ডার হতে পারে বলে এদের
  // সব লোকাল href/src অবশ্যই '/ead/' দিয়ে শুরু হওয়া দরকার।
  if(path.basename(f)==='404.html'||path.basename(f)==='offline.html'){
    if(!/name="robots"[^>]*noindex/.test(html)) errs.push(path.basename(f)+' should be noindex');
    if(/rel="canonical"/.test(html)) errs.push(path.basename(f)+' should not have canonical');
    for(const el of [...doc.querySelectorAll('[href],[src]')]){
      for(const attr of ['href','src']){
        const v=(el.getAttribute(attr)||'').trim();
        if(!v || /^(https?:|mailto:|tel:|javascript:|data:|#|\/ead\/)/.test(v)) continue;
        errs.push(path.basename(f)+' relative '+attr+' (should start with /ead/): '+v);
      }
    }
  } else if(!/rel="canonical"/.test(html)) errs.push('no canonical');
  // গ্রন্থ-পাতার পরিচয়: data-granth/data-base যেন পাতার নিজের slug-এর ডেটা-ফোল্ডার
  // দেখায়। build_pages.py টেমপ্লেট হিসেবে অন্য গ্রন্থের পাতা ব্যবহার করে, আর আগে
  // পরিচয়-বদলি হার্ডকোডেড "সামবেদ …" স্ট্রিং ধরে লেখা ছিল — ফলে টেমপ্লেট ঋগ্বেদ হলে
  // শুক্ল যজুর্বেদের পাতা ঋগ্বেদের ডেটাই লোড করত। এই চেক সেই অমিল ধরে।
  const slug = path.basename(f, '.html');
  const mG = html.match(/data-granth="([^"]*)"/);
  const mB = html.match(/data-base="([^"]*)"/);
  if (mG && mG[1] !== slug) errs.push(`data-granth "${mG[1]}" ≠ পাতার slug "${slug}"`);
  if (mB) {
    /* slug ও ডেটা-ফোল্ডারের নাম হুবহু না-ও মিলতে পারে — যেমন
       english-bible.html → assets/grantho/data/bible/english/। সমতুল্যতা
       MANUAL_SLUG এ স্পষ্ট লিখে রাখি, অনুমানে ছাড়ি না। */
    const MANUAL_SLUG = { 'english-bible': 'english' };
    const parts = mB[1].replace(/\/+$/, '').split('/');
    const baseName = parts[parts.length - 1];
    const expected = MANUAL_SLUG[slug] || slug;
    if (baseName !== expected) errs.push(`data-base "${mB[1]}" অন্য গ্রন্থের ফোল্ডার দেখাচ্ছে (slug "${slug}")`);
    const idxFp = path.resolve(path.dirname(f), mB[1], 'index.json');
    if (!fs.existsSync(idxFp)) errs.push(`data-base ফোল্ডারে index.json নেই: ${path.relative(ROOTDIR, idxFp)}`);
    // অধ্যায়-শিরোনাম ও সংখ্যা ch{n}.json থেকেই রেন্ডার হয়, তাই index.json-এর
    // সাথে মিল থাকা দরকার — নইলে পাতায় পুরোনো/ভুল শিরোনাম দেখায়
    try {
      const idx = JSON.parse(fs.readFileSync(idxFp, 'utf8'));
      /* দুই ধাঁচের ডেটা-ফোল্ডার সমর্থিত:
           ▸ চ্যাপ্টার = ch<id>.json         (গীতা/বেদ/বাংলা বাইবেল)
           ▸ পুস্তক   = ch<id>_<n>.json       (English Bible — পুস্তক>অধ্যায় স্তর)
         আগে শুধু প্রথম ধাঁচ মাপা হতো, ফলে দ্বিতীয় ধাঁচের পাতা মিথ্যা-ত্রুটি দেখাত। */
      /* পুস্তক-ধাঁচ = perChapter আছে **এবং** প্রথম পুস্তকের প্রথম অধ্যায়ের
         ফাইল ch<id>_<n>.json হিসেবে সত্যিই আছে। (বাংলা বাইবেলেও perChapter
         আছে, কিন্তু তার ফাইল ch<id>.json — তাই এই প্রমাণ ছাড়া ধাঁচ বদলাই না।) */
      /* পুস্তক-ধাঁচ = index.chapters-এর প্রতিটি এন্ট্রির ভেতরে chapters[]
         আছে, আর প্রথম পুস্তকের প্রথম অধ্যায়ের file নামটি সত্যিই विद্যমান
         (English Bible-এ file: «ch<id>_<n>.json»)।
         বাংলা বাইবেলেও perChapter আছে, কিন্তু ভেতরের chapters[] নেই — তাই
         এই প্রমাণ ছাড়া ধাঁচ বদলাই না। */
      const isBookIdx = (idx.chapters || []).some(c => Array.isArray(c.chapters)
        && c.chapters.length > 0 && c.chapters[0].file
        && fs.existsSync(path.join(path.dirname(idxFp), c.chapters[0].file)));
      for (const c of (idx.chapters || [])) {
        if (isBookIdx) {
          /* ভেতরের chapters[] (নতুন ধাঁচ) বা perChapter (পুরোনো ধাঁচ) — যেটা আছে */
          const inner = Array.isArray(c.chapters) && c.chapters.length
            ? c.chapters.map(x => x.file || `ch${c.id}_${x.n}.json`)
            : Object.keys(c.perChapter || {}).map(n => `ch${c.id}_${n}.json`);
          if (!inner.length) { errs.push(`পুস্তক ${c.id}: অধ্যায়-তালিকা নেই`); continue; }
          const miss = inner.filter(f => !fs.existsSync(path.join(path.dirname(idxFp), f)));
          if (miss.length) errs.push(`পুস্তক ${c.id}: ${miss.length}টি অধ্যায়-ফাইল নেই (যেমন ${miss[0]})`);
          continue;
        }
        const cfp = path.join(path.dirname(idxFp), `ch${c.id}.json`);
        if (!fs.existsSync(cfp)) { errs.push(`চ্যাপ্টার-ফাইল নেই: ch${c.id}.json`); continue; }
        const ch = JSON.parse(fs.readFileSync(cfp, 'utf8'));
        if (ch.bn && c.bn && ch.bn !== c.bn) errs.push(`চ্যাপ্টার ${c.id}: শিরোনাম মিলছে না («${ch.bn}» ≠ «${c.bn}»)`);
        if (ch.count !== undefined && c.count !== undefined && ch.count !== c.count) {
          errs.push(`চ্যাপ্টার ${c.id}: সংখ্যা মিলছে না (${ch.count} ≠ ${c.count})`);
        }
      }
    } catch (e) { errs.push('ডেটা-যাচাই ব্যর্থ: ' + e.message); }
  }
  if(/data:image\/[a-z+]*;base64/.test(html)) errs.push('base64 image');
  if(!/id="yr"/.test(html)) errs.push('no footer year');
  if(errs.length){issues++;console.log('✗ '+f);errs.slice(0,6).forEach(e=>console.log('    '+e));}
}
console.log(`\nissues: ${issues} / ${files.length}`);
// ব্রাউজার-অনুকরণের টাইমার ঝুলে থাকে — সোজা বেরিয়ে পড়ি (CI-তে exit code কাজে লাগে)
process.exit(issues ? 1 : 0);
