#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync, createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { chromium as playwright } from 'playwright-core';

const root = process.cwd();
const document = new JSDOM(readFileSync('grantho/jewish.html', 'utf8')).window.document;
const sourceBooks = JSON.parse(readFileSync('assets/grantho/data/bible/index.json', 'utf8')).chapters.slice(0, 39);
const codes = 'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL'.split(' ');
const cards = [...document.querySelectorAll('.jewish-book')];
assert.equal(cards.length, 39);
assert.equal(document.querySelectorAll('.jewish-group').length, 3);
const links = [...document.querySelectorAll('.jewish-chapters a')];
assert.equal(links.length, 929);
const targets = new Set(links.map(a => a.href));
assert.equal(targets.size, links.length);
for (const [i, book] of sourceBooks.entries()) {
  for (let n = 1; n <= book.suktaCount; n++) {
    assert.ok(targets.has(`https://live.bible.is/bible/BENBBS/${codes[i]}/${n}`), `${codes[i]} ${n} missing`);
  }
}
assert.match(document.querySelector('main > section > div > p:not(.g-crumb)').textContent, /Bible\.is/);
assert.ok(new JSDOM(readFileSync('grantho.html', 'utf8')).window.document.querySelector('a[href="grantho/jewish.html"]'));
assert.match(readFileSync('assets/search-index.js','utf8'), /grantho\/jewish\.html/);
assert.match(readFileSync('sitemap.xml','utf8'), /\/grantho\/jewish\.html/);

process.env.AWS_EXECUTION_ENV ||= 'AWS_Lambda_nodejs22.x';
const { default: chromium } = await import('@sparticuz/chromium');
const server = createServer((req,res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).replace(/^\/ead\//, '/');
  const file = path.resolve(root, '.' + pathname);
  if (!file.startsWith(root + path.sep) || !existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end();
  const type = { '.html':'text/html; charset=utf-8', '.css':'text/css', '.js':'text/javascript', '.woff2':'font/woff2' }[path.extname(file)] || 'application/octet-stream';
  res.writeHead(200, {'Content-Type':type}); createReadStream(file).pipe(res);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await playwright.launch({ executablePath: await chromium.executablePath(), headless:true, args:chromium.args });
  for (const width of [320, 390, 1440]) {
    for (const theme of ['light', 'dark']) {
      const context = await browser.newContext({ viewport:{width,height:800}, javaScriptEnabled:false });
      const page = await context.newPage();
      await page.goto(`http://127.0.0.1:${server.address().port}/grantho/jewish.html`);
      await page.evaluate(theme => document.documentElement.setAttribute('data-theme',theme), theme);
      await page.locator('.jewish-book summary').first().click();
      assert.ok(await page.locator('.jewish-book').first().evaluate(el=>el.open));
      assert.ok(await page.locator('a[href="https://live.bible.is/bible/BENBBS/GEN/1"]').isVisible());
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px ${theme} overflow`);
      await context.close();
    }
  }
  console.log('Jewish book directory: 39 books, 929 source links, no-JS, responsive themes OK.');
} finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }
