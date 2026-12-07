#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium as playwright } from 'playwright-core';
process.env.AWS_EXECUTION_ENV ||= 'AWS_Lambda_nodejs22.x';
const { default: chromium } = await import('@sparticuz/chromium');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2','.webp':'image/webp'};
const server=createServer((req,res)=>{
  const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/ead\//,'/');
  const file=path.resolve(root,'.'+pathname);
  if(!file.startsWith(root+path.sep)||!existsSync(file)||!statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});createReadStream(file).pipe(res);
});
let browser;
try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${server.address().port}/ead/`;
  browser=await playwright.launch({executablePath:await chromium.executablePath(),args:chromium.args.filter(a=>a!=='--disable-web-security'),headless:true});
  for(const theme of ['dark','light']) for(const width of [320,390,520,700,760,1440]) {
    const context=await browser.newContext({viewport:{width,height:850},reducedMotion:'reduce',serviceWorkers:'block'});
    await context.addInitScript(theme=>localStorage.setItem('ebrahim-ead-theme',theme),theme);
    await context.route('https://**/*',route=>route.abort());
    const page=await context.newPage();
    for(const file of ['index.html','suggestions.html','grantho/islam.html']) {
      await page.goto(base+file,{waitUntil:'domcontentloaded'});
      await page.locator('footer .fgrid').waitFor();
      const results=await page.evaluate(()=>{
        const footer=document.querySelector('footer');
        const grid=footer.querySelector('.fgrid');
        const cards=[...grid.children].map(el=>el.getBoundingClientRect());
        const links=[...grid.querySelectorAll('li a')].map(el=>({href:el.href,r:el.getBoundingClientRect()}));
        return {overflow:document.documentElement.scrollWidth>innerWidth+1,cards:cards.map(r=>({x:r.x,y:r.y,width:r.width})),links:links.map(({href,r})=>({href,x:r.x,right:r.right,height:r.height}))};
      });
      assert.equal(results.overflow,false,`${theme} ${width} ${file}: no horizontal overflow`);
      assert.equal(results.cards.length,4,`${file}: footer groups retained`);
      if(width<=760) {
        assert.ok(results.links.every(a=>a.height>=44 && a.x>=0 && a.right<=width),`${theme} ${width} ${file}: usable, contained touch targets`);
        assert.equal(results.cards[1].y===results.cards[2].y,width>520,`${width}: footer groups use expected layout`);
      }
      assert.ok(results.links.some(a=>a.href.endsWith('/books.html'))&&results.links.some(a=>a.href.endsWith('/contact.html')));
      if(process.env.FOOTER_SCREENSHOT && file==='index.html' && (width===390||width===700)) await page.locator('footer').screenshot({path:`footer-${theme}-${width}.png`});
    }
    await context.close();
  }
  console.log('Mobile footer: responsive layout, link visibility, touch targets and both themes passed.');
} finally { if(browser)await browser.close(); await new Promise(resolve=>server.close(resolve)); }
