#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { JSDOM } from 'jsdom';

const ROOT = process.cwd();
const SKIP = new Set(['.git', '.github', 'node_modules', 'cloudflare-admin', 'assets']);

function walk(directory, files = []) {
  for (const name of readdirSync(directory)) {
    if (SKIP.has(name) || name.startsWith('.')) continue;
    const path = join(directory, name);
    const stat = statSync(path);
    if (stat.isDirectory()) walk(path, files);
    else if (name.endsWith('.html') && name !== 'admin.html' && !/^google[0-9a-f]+\.html$/i.test(name)) files.push(path);
  }
  return files;
}

const files = walk(ROOT).sort();
let checks = 0;
function check(value, message) {
  assert.ok(value, message);
  checks++;
}

for (const file of files) {
  const page = relative(ROOT, file).replaceAll('\\', '/');
  const html = readFileSync(file, 'utf8');
  const url = new URL(`/ead/${page}`, 'https://ebrahim-ead.github.io');
  const { window } = new JSDOM(html, { url });
  const nav = window.document.querySelector('nav#site-nav');
  const footer = window.document.querySelector('footer');
  check(nav, `${page}: shared site navigation exists`);
  check(footer, `${page}: footer exists`);

  const headerPaths = [...nav.querySelectorAll('a[href]')].map((anchor) => new URL(anchor.href, url).pathname);
  check(!headerPaths.some((path) => path.endsWith('/topics.html')), `${page}: topics link is not in the header`);
  check(!headerPaths.some((path) => path.endsWith('/submit-writing.html')), `${page}: reader-submission link is not in the header`);
  const nonFooterPaths = [...window.document.querySelectorAll('a[href]')]
    .filter((anchor) => {
      const href = (anchor.getAttribute('href') || '').trim();
      return !footer.contains(anchor) && href && !/^[#?]/.test(href);
    })
    .map((anchor) => new URL(anchor.href, url).pathname);
  check(!nonFooterPaths.some((path) => path.endsWith('/topics.html')), `${page}: topics link appears only in the footer`);
  check(!nonFooterPaths.some((path) => path.endsWith('/submit-writing.html')), `${page}: reader-submission link appears only in the footer`);

  for (const [target, label] of [
    ['/ead/topics.html', 'বিষয়সমূহ'],
    ['/ead/submit-writing.html', 'নিজের লেখা যুক্তকরণ'],
  ]) {
    const matches = [...footer.querySelectorAll('a[href]')].filter((anchor) => new URL(anchor.href, url).pathname === target);
    check(matches.length === 1, `${page}: footer contains exactly one working link to ${target}`);
    check(matches[0].textContent.trim() === label, `${page}: footer label for ${target} is “${label}”`);
  }
  window.close();
}

const sharedShell = readFileSync(join(ROOT, 'assets/site-shell.js'), 'utf8');
check(!/submit-writing\.html/.test(sharedShell), 'The shared shell no longer injects the submission link into headers');
console.log(`Navigation/footer placement: ${checks} checks passed across ${files.length} public pages.`);
