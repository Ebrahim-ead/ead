#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium as playwright } from 'playwright-core';
process.env.AWS_EXECUTION_ENV ||= 'AWS_Lambda_nodejs22.x';
const { default: chromium } = await import('@sparticuz/chromium');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const types = { '.html':'text/html; charset=utf-8', '.css':'text/css', '.js':'text/javascript', '.woff2':'font/woff2', '.webp':'image/webp' };
const server = createServer((req,res) => {
  const pathname = decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/ead\//,'/');
  const file = path.resolve(root, '.'+pathname);
  if (!file.startsWith(root+path.sep)||!existsSync(file)||!statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'}); createReadStream(file).pipe(res);
});
let browser;
try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${server.address().port}/ead/`;
  browser=await playwright.launch({executablePath:await chromium.executablePath(),args:chromium.args.filter(a=>a!=='--disable-web-security'),headless:true});
  const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
  let failAnswers=true, failContent=true;
  const article={slug:'test-science',kind:'article',title:'পরীক্ষার প্রবন্ধ',category:'বিজ্ঞান',excerpt:'পরীক্ষা',introduction:'ভূমিকা',sections:[{heading:'প্রথম',body:'লেখা'}],references:[]};
  const record={...article,article,status:'published',publishedAt:'2026-01-01T00:00:00Z'};
  await ctx.route('https://**/*', async route=>{
    const u=new URL(route.request().url());
    if (!u.hostname.includes('ead-content-admin')) return route.abort();
    if ((u.pathname.endsWith('/answers')&&failAnswers)||(u.pathname.endsWith('/content')&&failContent)) return route.abort();
    let data={ok:true};
    if(u.pathname.endsWith('/content')) data=u.searchParams.has('slug')?{record}:{records:[record]};
    if(u.pathname.endsWith('/answers')) data={answers:[]};
    if(u.pathname.endsWith('/submissions')&&route.request().method()==='GET') data={submissions:[]};
    return route.fulfill({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(data)});
  });
  const page=await ctx.newPage();
  await page.goto(base+'logic.html');
  const save=page.locator('.reading-save'); await save.click(); assert.equal(await save.getAttribute('aria-pressed'),'true');
  await page.goto(base+'quran-science.html'); await page.locator('.reading-save').click();
  await page.goto(base+'index.html'); assert.equal(await page.locator('#reading-saved li').count(),2);
  await page.locator('#reading-saved button').first().click(); assert.equal(await page.locator('#reading-saved li').count(),1);
  await page.goto(base+'atheism.html'); await page.locator('#article-collection-status .load-retry').waitFor(); failContent=false;
  await page.locator('#article-collection-status .load-retry').click(); await page.locator('[data-direct-admin-article]').waitFor();
  await page.goto(base+'own-writing.html?slug=test-science'); await page.locator('.reading-save').click();
  await page.goto(base+'index.html'); assert.equal(await page.locator('#reading-saved li').count(),2);
  await page.evaluate(()=>localStorage.setItem('ead.reading.saved.v1',JSON.stringify([{url:'https://evil.example/x.html',title:'unsafe'},{url:'/outside.html',title:'outside'}])));
  await page.reload(); assert.equal(await page.locator('#reading-saved').isVisible(),false);
  await page.goto(base+'answers.html'); await page.locator('#answers-status .load-retry').waitFor(); failAnswers=false; await page.locator('#answers-status .load-retry').click(); await page.locator('#answers-empty:visible').waitFor();
  await page.goto(base+'submit-writing.html'); await page.locator('#submission-submit').click(); assert.equal(await page.locator('#submission-author').getAttribute('aria-invalid'),'true'); assert.ok(await page.locator('#submission-author-error').isVisible());
  await page.locator('#submission-author').fill('পরীক্ষা'); assert.equal(await page.locator('#submission-author').getAttribute('aria-invalid'),null);
  await page.goto(base+'suggestions.html'); await page.locator('#suggestion-submit').click(); assert.equal(await page.locator('#suggestion-body').getAttribute('aria-invalid'),'true');
  await page.locator('#suggestion-body').fill('এটি একটি পরীক্ষামূলক পরামর্শ'); await page.locator('#suggestion-submit').click(); await page.locator('#suggestion-status[data-tone="success"]').waitFor();
  await page.goto(base+'ask.html'); await page.locator('#askbtn').click(); assert.equal(await page.locator('#an').getAttribute('aria-invalid'),'true'); assert.equal(await page.locator('#an').evaluate(el=>el===document.activeElement),true);
  for(const theme of ['light','dark']) for(const width of [320,1440]) {
    await page.setViewportSize({width,height:900}); await page.evaluate(theme=>localStorage.setItem('ebrahim-ead-theme',theme),theme);
    for(const file of ['books.html','grantho.html','index.html','suggestions.html']) {
      await page.goto(base+file); assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${theme} ${width} ${file} overflow`);
      assert.equal(await page.locator('footer .footer-heading').count(),3);
    }
  }
  const blocked=await ctx.newPage(); await blocked.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new Error('blocked')}}));
  await blocked.goto(base+'logic.html'); await blocked.locator('.reading-save').click(); assert.match(await blocked.locator('.reading-save-feedback').textContent(),/সংরক্ষণ করা যায়নি/);
  console.log('Improvements: bookmarks, safe storage, loading retries, forms, themes and responsive footers passed.');
} finally { if(browser) await browser.close(); await new Promise(resolve=>server.close(resolve)); }
