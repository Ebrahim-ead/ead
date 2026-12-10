#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const html = read('grantho/hindu.html');
const doc = new JSDOM(html).window.document;
const main = doc.querySelector('main'), footer = doc.querySelector('footer');
assert.equal(main.querySelector('.phead > .wrap > .g-grid') !== null, true, 'Hindu card grid is in the intro wrap');
assert.equal(main.contains(footer), false, 'Footer is outside the main landmark');
assert.match(html, /<\/div><\/section>\s*<\/main>/, 'The intro wrap is explicitly closed');
const gita = JSON.parse(read('assets/grantho/data/gita/index.json'));
assert.equal(gita.total, 701); assert.equal(gita.withBn, 700);
assert.match(html, /৭০১ শ্লোক · ১৮ অধ্যায়/, 'Card reports the actual local data count');
assert.match(read('grantho/hindu/gita.html'), /৭০০টিতে বাংলা অনুবাদ/, 'Gita distinguishes total and translated verses');
assert.match(read('assets/quran/quran.js'), /class="q-ar" lang="ar" dir="rtl"/);
assert.match(read('assets/hadith/hadith.js'), /class="h-ar" lang="ar" dir="rtl"/);
for (const file of ['filistin-dharma-gurutto.html', 'jesus-bible-quran.html', 'quran-compilation-history.html', 'quran-science.html']) {
  const document = new JSDOM(read(file)).window.document;
  const walker = document.createTreeWalker(document.body, 4);
  let node;
  while ((node = walker.nextNode())) {
    if (/[\u0621-\u063a\u0641-\u064a]/.test(node.data) && !node.parentElement.closest('script,style,textarea,code,pre,svg')) {
      assert.ok(node.parentElement.closest('[lang="ar"][dir="rtl"]'), `${file}: Arabic text needs language and direction`);
    }
  }
}
for (const [file, id] of [['suggestions.html', 'suggestion-submit'], ['submit-writing.html', 'submission-submit']]) {
  const document = new JSDOM(read(file)).window.document;
  assert.equal(document.getElementById(id).disabled, true, 'Submit starts disabled until its handler loads');
  assert.ok(document.querySelector('form noscript'), 'A no-JS explanation is present');
  assert.equal(document.querySelector('form').method, 'post', 'Unenhanced form cannot put private contents in a GET URL');
}
assert.ok(new JSDOM(read('policy.html')).window.document.querySelector('#privacy'), 'Privacy disclosure exists');
console.log('Audit follow-up: markup, source counts, language labels, form safety and privacy passed.');
