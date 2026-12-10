#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium as playwright } from 'playwright-core';
process.env.AWS_EXECUTION_ENV ||= 'AWS_Lambda_nodejs22.x';
const { default: chromium } = await import('@sparticuz/chromium');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2','.webp':'image/webp'};
const server=createServer((req,res)=>{
  const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/ead\//,'/');
  const file=path.resolve(root,'.'+pathname);
  if(!file.startsWith(root+path.sep)||!existsSync(file)||!statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});createReadStream(file).pipe(res);
});
// Every versioned shared asset in the tested pages must be precached under the same URL.
const worker = readFileSync(path.join(root,'sw.js'),'utf8');
for (const file of ['index.html','ask.html','grantho/islam.html']) {
  const html = readFileSync(path.join(root,file),'utf8');
  for (const name of ['site.css','site-extra.css','nav-motion.css','nav-motion.js','site-shell.js','site-search.js']) {
    const escaped = name.replace('.', '\\.');
    const match = html.match(new RegExp(`assets/${escaped}\\?v=(\\d+)`));
    assert.ok(match, `${file}: ${name} versioned`);
    assert.ok(worker.includes(`/ead/assets/${name}?v=${match[1]}`), `${name}: same URL precached`);
  }
}
let browser;
try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${server.address().port}/ead/`;
  browser=await playwright.launch({executablePath:await chromium.executablePath(),args:chromium.args.filter(a=>a!=='--disable-web-security'),headless:true});
  const context=await browser.newContext({viewport:{width:1280,height:800},reducedMotion:'reduce',serviceWorkers:'block'});
  let chatRequests=0, formRequests=[], largeIndexRequests=[];
  context.on('request', req => { if (/search-(ayahs|grantho)\.js/.test(req.url())) largeIndexRequests.push(req.url()); });
  await context.route('https://**/*',route=>{
    const url=route.request().url();
    if(url.startsWith('https://embed.tawk.to/')) {
      chatRequests++;
      return route.fulfill({status:200,contentType:'application/javascript',body:`window.__tawkMockLoaded = true;`});
    }
    if(url.includes('/api/public/questions')||url.includes('formsubmit.co/ajax/')) {
      formRequests.push(url);
      return route.fulfill({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(url.includes('formsubmit.co')?{success:'true'}:{ok:true})});
    }
    return route.abort();
  });
  const page=await context.newPage();
  await page.goto(base+'index.html');
  const button=page.locator('.nav-sub-toggle'), panel=page.locator('#nav-sub-grantho');
  assert.equal(await panel.locator('a').count(),5,'desktop menu links exist before interaction');
  await button.hover(); await panel.locator('a').first().waitFor({state:'visible'});
  await button.click(); assert.equal(await button.getAttribute('aria-expanded'),'true','first click keeps hover-open panel open');
  await button.click(); assert.equal(await button.getAttribute('aria-expanded'),'false','second click closes the panel');
  await button.focus(); await page.keyboard.press('Enter'); assert.equal(await button.getAttribute('aria-expanded'),'true');
  await page.keyboard.press('Escape'); assert.equal(await button.getAttribute('aria-expanded'),'false'); assert.equal(await button.evaluate(el=>el===document.activeElement),true);
  await page.locator('[data-search-open]').click();
  await page.waitForTimeout(400);
  assert.equal(largeIndexRequests.length,0,'large verse indices are not downloaded just by opening search');
  await page.locator('.ss-input').fill('কুরআন');
  await page.waitForTimeout(300);
  assert.equal(largeIndexRequests.length,2,'verse indices load when a qualifying query is entered');
  const quranResult=page.locator('.ss-result a[href$="quran.html"] .ss-desc').first();
  await quranResult.waitFor(); assert.match(await quranResult.textContent(),/…$/,'truncated search description ends with ellipsis');
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>window.__tawkMockLoaded === true);
  assert.equal(chatRequests,1,'default tawk embed loads automatically once');
  assert.equal(await page.locator('.chat-launcher, .chat-launcher-button').count(),0,'custom chat button is absent');
  assert.equal(await page.evaluate(()=>typeof window.Tawk_API.onChatMinimized),'undefined','default minimize behavior is not overridden');
  assert.equal(await page.evaluate(()=>typeof window.Tawk_API.onLoad),'undefined','widget is not automatically maximized or hidden');
  await page.evaluate(()=>{document.title='পরিবর্তিত শিরোনাম';}); await page.waitForTimeout(10); await page.evaluate(()=>{document.title='1 new message';}); await page.waitForFunction(()=>document.title==='পরিবর্তিত শিরোনাম');
  await page.goto(base+'index.html?q='+encodeURIComponent('কুরআন'));
  await page.locator('.ss:not([hidden])').waitFor();
  assert.equal(await page.locator('.ss-input').inputValue(),'কুরআন','shared search opens the requested query');
  await page.locator('.ss-result a[href$="quran.html"]').first().waitFor();
  await page.keyboard.press('Escape');
  await page.goto(base+'ask.html'); assert.equal(await page.locator('#ask-form input,#ask-form select,#ask-form textarea').count(),6);
  await page.locator('#an').fill('পরীক্ষার পাঠক'); await page.locator('#ac').fill('reader@example.org'); await page.locator('#ar').selectOption('বলতে চাই না'); await page.locator('#aq').fill('এটি একটি পরীক্ষামূলক বিস্তারিত প্রশ্ন।');
  await page.locator('#an').press('Enter'); await page.locator('#askm .ask-ok').waitFor(); assert.equal(formRequests.length,2,'Enter attempts both delivery channels');
  await page.setViewportSize({width:375,height:812});
  await page.goto(base+'index.html');
  await page.waitForFunction(()=>window.__tawkMockLoaded === true);
  assert.equal(await page.locator('.chat-launcher-button').count(),0,'no custom launcher on mobile');
  await page.locator('.burger').click();
  await page.locator('#site-nav').waitFor({state:'visible'});
  assert.equal(await page.locator('#site-nav').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(8, 23, 32)');
  await page.locator('.burger').click();
  await page.evaluate(()=>localStorage.setItem('ebrahim-ead-theme','light')); await page.reload();
  assert.equal(await page.locator('html').evaluate(el=>getComputedStyle(el).colorScheme),'light');
  assert.equal(await page.locator('meta[name="theme-color"]').first().getAttribute('content'),'#f6fafc');
  for (const selector of ['.article-card-more','.article-card-kicker','.scrollhint']) {
    assert.equal(await page.locator(selector).first().evaluate(el=>getComputedStyle(el).color),'rgb(112, 73, 0)', `${selector}: dark light-theme text`);
  }
  await page.locator('.burger').click();
  assert.equal(await page.locator('#site-nav').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(248, 251, 253)');
  await page.locator('.burger').click();
  await page.goto(base+'hadith.html'); assert.equal(await page.locator('#h-search').getAttribute('placeholder'),'হাদিস খুঁজুন — যেমন ১:৫');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  await page.waitForFunction(()=>window.__tawkMockLoaded === true);
  assert.equal(await page.locator('.chat-launcher-button').count(),0,'no custom launcher on directly embedded pages');
  const noJs=await browser.newContext({javaScriptEnabled:false,viewport:{width:375,height:812}});
  const plain=await noJs.newPage(); await plain.goto(base+'ask.html');
  assert.equal(await plain.locator('#askbtn').isDisabled(),true);
  await plain.locator('#an').fill('test'); await plain.locator('#an').press('Enter');
  assert.ok(plain.url().endsWith('/ask.html'),'disabled JavaScript must not submit personal fields in the URL');
  for (const [pathName, form, field] of [['suggestions.html','#suggestion-submit','#suggestion-name'], ['submit-writing.html','#submission-submit','#submission-author']]) {
    await plain.goto(base+pathName);
    assert.equal(await plain.locator(form).isDisabled(),true, `${pathName}: submit is disabled without JS`);
    assert.equal(await plain.locator('noscript').count() > 0,true, `${pathName}: explains JS requirement`);
    const input = plain.locator(field);
    if (await input.count()) { await input.fill('private test'); await input.press('Enter'); assert.ok(plain.url().endsWith('/'+pathName), 'no-JS Enter cannot send form data in URL'); }
  }
  await noJs.close();
  console.log('Reported issues: desktop submenu, default chat bootstrap, title, Enter submit, mobile drawer and themes passed.');
} finally {if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
