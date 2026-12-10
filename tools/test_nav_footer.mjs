#!/usr/bin/env node
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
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
const sharedShell = readFileSync(join(ROOT, 'assets/site-shell.js'), 'utf8');
let checks = 0;
function check(value, message) {
  assert.ok(value, message);
  checks++;
}

function localPageExists(href, pageUrl) {
  let target;
  try {
    target = new URL(href, pageUrl);
  } catch {
    return false;
  }
  if (target.origin !== pageUrl.origin) {
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(target.protocol);
  }
  if (!target.pathname.startsWith('/ead/')) return /^(?:https?:)?\/\//i.test(href);

  let relativePath;
  try {
    relativePath = decodeURIComponent(target.pathname.slice('/ead/'.length));
  } catch {
    return false;
  }
  if (!relativePath || target.pathname.endsWith('/')) relativePath = join(relativePath, 'index.html');
  const path = join(ROOT, relativePath);
  if (existsSync(path)) return true;
  if (!extname(path)) return existsSync(`${path}.html`) || existsSync(join(path, 'index.html'));
  return false;
}

for (const file of files) {
  const page = relative(ROOT, file).replaceAll('\\', '/');
  const html = readFileSync(file, 'utf8');
  const url = new URL(`/ead/${page}`, 'https://ebrahim-ead.github.io');
  const { window } = new JSDOM(html, { url, runScripts: 'outside-only', pretendToBeVisual: true });
  window.localStorage.setItem('ebrahim-ead-theme', 'light');
  const scriptSources = [...html.matchAll(/<script\b[^>]*src=["']([^"']+)["'][^>]*>/gi)].map((match) => match[1]);
  const hasSharedShell = scriptSources.some((src) => /(?:^|\/)assets\/site-shell\.js(?:[?#]|$)/.test(src));
  if (hasSharedShell) window.eval(sharedShell);
  else {
    const inlineTheme = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
      .map((match) => match[1])
      .find((script) => script.includes('themeToggle') && script.includes('ebrahim-ead-theme'));
    if (inlineTheme) window.eval(inlineTheme);
  }
  await new Promise((resolve) => {
    if (window.document.readyState === 'loading') {
      window.document.addEventListener('DOMContentLoaded', resolve, { once: true });
    } else resolve();
  });

  const nav = window.document.querySelector('nav#site-nav');
  const footer = window.document.querySelector('footer');
  check(nav, `${page}: shared site navigation exists`);
  check(footer, `${page}: footer exists`);
  check([...footer.querySelectorAll('a[href]')].some((link) => { const target = new URL(link.href, url); return target.pathname === '/ead/policy.html' && target.hash === '#privacy'; }), `${page}: footer links to the privacy notice`);
  const bookSection = [...footer.querySelectorAll('.footer-heading')].find((heading) => heading.textContent.trim() === 'বই ও ধর্মীয় গ্রন্থ');
  const bookLinks = bookSection ? [...bookSection.parentElement.querySelectorAll('ul a')].map((anchor) => new URL(anchor.href, url).pathname) : [];
  check(bookLinks.join('|') === ['/ead/quran.html', '/ead/hadith.html', '/ead/atheism.html', '/ead/books.html', '/ead/grantho.html'].join('|'), `${page}: Quran and Hadith lead the books footer links`);

  const document = window.document;
  const searchButtons = [...document.querySelectorAll('[data-search-open]')];
  const themeToggles = [...document.querySelectorAll('[data-theme-toggle]')];
  const burgers = [...document.querySelectorAll('.burger')];
  const redirectOnly = page === 'atheism-2.html';
  check(searchButtons.length === (redirectOnly ? 0 : 1), `${page}: search trigger is present exactly once unless this is the immediate redirect`);
  check((scriptSources.filter((src) => /site-search\.js(?:[?#]|$)/.test(src)).length === 0) === redirectOnly, `${page}: search script matches the page's search control`);
  check(themeToggles.length === 1, `${page}: theme toggle exists exactly once`);
  check(burgers.length === 1 && burgers[0].getAttribute('aria-controls') === 'site-nav' && burgers[0].getAttribute('aria-expanded') === 'false', `${page}: mobile menu button has the correct initial controls and state`);
  check(document.documentElement.getAttribute('data-theme') === 'light' && themeToggles[0].getAttribute('aria-label') === 'ডার্ক থিমে যান' && themeToggles[0].querySelector('.theme-toggle-icon')?.textContent === '☾', `${page}: saved light theme is reflected in the accessible toggle`);
  themeToggles[0].click();
  check(document.documentElement.getAttribute('data-theme') === 'dark' && window.localStorage.getItem('ebrahim-ead-theme') === 'dark' && themeToggles[0].getAttribute('aria-label') === 'লাইট থিমে যান', `${page}: theme toggle changes and persists the theme`);

  const currentElements = [...nav.querySelectorAll('[aria-current]')];
  check(currentElements.every((element) => element.matches('a[href]')), `${page}: current-page state is applied to a navigation link, not its wrapper`);
  const currentLinks = currentElements.filter((element) => ['page', 'location'].includes(element.getAttribute('aria-current')));
  const noCurrentPage = new Set(['404.html', 'offline.html', 'policy.html', 'topics.html', 'suggestions.html']);
  check(currentLinks.length === (noCurrentPage.has(page) ? 0 : 1), `${page}: current-page indication is present exactly when this header has a matching section`);
  if (page === 'submit-writing.html') {
    check(currentLinks[0]?.getAttribute('aria-current') === 'location' && new URL(currentLinks[0].href, url).pathname === '/ead/own-writing.html', `${page}: submission page indicates its own-writing section without linking to the form`);
  }

  const headerLinks = [...nav.querySelectorAll('a[href]')];
  const headerPaths = headerLinks.map((anchor) => new URL(anchor.href, url).pathname);
  const submenuToggles = [...nav.querySelectorAll('.nav-sub-toggle')];
  const submenuPanels = [...nav.querySelectorAll('.nav-sub')];
  check(submenuToggles.length === submenuPanels.length && submenuToggles.length <= 1, `${page}: religious submenu toggle and panel are paired`);
  if (submenuToggles.length === 1) {
    const toggle = submenuToggles[0];
    const panel = submenuPanels[0];
    check(toggle.getAttribute('aria-controls') === panel.id && toggle.getAttribute('aria-expanded') === 'false', `${page}: religious submenu has a valid, initially closed control`);
    check(panel.getAttribute('role') === 'group' && panel.getAttribute('aria-label') === 'ধর্ম বেছে নিন', `${page}: religious submenu is accessibly labelled`);
    for (const [religion, label] of [['islam', 'ইসলাম'], ['hindu', 'হিন্দু'], ['christian', 'খ্রিস্টান'], ['buddhist', 'বৌদ্ধ']]) {
      const matches = [...panel.querySelectorAll('.nav-sub-item[href]')]
        .filter((anchor) => new URL(anchor.href, url).pathname === `/ead/grantho/${religion}.html`);
      check(matches.length === 1 && matches[0].querySelector('.nav-sub-name')?.textContent.trim() === label, `${page}: ${label} submenu link has its expected destination`);
    }
    check([...panel.querySelectorAll('.nav-sub-all[href]')].filter((anchor) => new URL(anchor.href, url).pathname === '/ead/grantho.html').length === 1, `${page}: religious submenu includes one valid all-texts destination`);
  }

  const directHeaderLinks = headerLinks.filter((anchor) => !anchor.closest('.nav-sub'));
  const directPaths = directHeaderLinks.map((anchor) => new URL(anchor.href, url).pathname);
  const askIndex = directPaths.indexOf('/ead/ask.html');
  const answersIndex = directPaths.indexOf('/ead/answers.html');
  check(askIndex >= 0 && answersIndex === askIndex + 1, `${page}: Ask and Answers appear together in a consistent order`);
  if (submenuToggles.length === 1) {
    for (const target of ['/ead/atheism.html', '/ead/books.html', '/ead/grantho.html', '/ead/about.html', '/ead/contact.html']) {
      check(directPaths.filter((path) => path === target).length === 1, `${page}: primary navigation includes exactly one link to ${target}`);
    }
    check(directPaths.filter((path) => path === '/ead/' || path === '/ead/index.html').length === 1, `${page}: primary navigation includes one Home link`);
  }
  check(!headerPaths.some((path) => path.endsWith('/topics.html')), `${page}: topics link is not in the header`);
  check(!headerPaths.some((path) => path.endsWith('/submit-writing.html')), `${page}: reader-submission link is not in the header`);
  check(headerLinks.every((anchor) => localPageExists(anchor.getAttribute('href'), url)), `${page}: every header link resolves to an existing page`);
  const answerLinks = headerLinks.filter((anchor) => new URL(anchor.href, url).pathname === '/ead/answers.html');
  check(answerLinks.length === 1, `${page}: header has exactly one working link to the answers page`);
  const answersLabel = answerLinks[0].querySelector('.nav-label')?.textContent.trim() || answerLinks[0].textContent.replace('›', '').trim();
  check(answersLabel === 'প্রশ্নোত্তর', `${page}: answers link has a consistent label`);
  if (page === 'answers.html') {
    check(answerLinks[0].classList.contains('on') && answerLinks[0].getAttribute('aria-current') === 'page', `${page}: Answers is the active header link`);
    check(answerLinks[0].querySelector('.nav-symbol') && answerLinks[0].querySelector('.nav-label') && answerLinks[0].querySelector('.nav-chevron'), `${page}: Answers uses the shared header icon, label, and chevron structure`);
  }
  const nonFooterPaths = [...document.querySelectorAll('a[href]')]
    .filter((anchor) => {
      const href = (anchor.getAttribute('href') || '').trim();
      return !footer.contains(anchor) && href && !/^[#?]/.test(href);
    })
    .map((anchor) => new URL(anchor.href, url).pathname);
  check(!nonFooterPaths.some((path) => path.endsWith('/topics.html')), `${page}: topics link appears only in the footer`);
  check(!nonFooterPaths.some((path) => path.endsWith('/submit-writing.html')), `${page}: reader-submission link appears only in the footer`);

  const footerLinks = [...footer.querySelectorAll('a[href]')];
  check(footerLinks.every((anchor) => localPageExists(anchor.getAttribute('href'), url)), `${page}: every footer link resolves to an existing page`);
  for (const [target, label] of [
    ['/ead/answers.html', 'প্রশ্নোত্তর'],
    ['/ead/topics.html', 'বিষয়সমূহ'],
    ['/ead/submit-writing.html', 'নিজের লেখা যুক্তকরণ'],
    ['/ead/suggestions.html', 'পরামর্শ'],
  ]) {
    const matches = footerLinks.filter((anchor) => new URL(anchor.href, url).pathname === target);
    check(matches.length === 1, `${page}: footer contains exactly one working link to ${target}`);
    check(matches[0].textContent.trim() === label, `${page}: footer label for ${target} is “${label}”`);
  }
  if (page === 'answers.html') {
    for (const [target, label] of [
      ['/ead/about.html', 'পরিচিতি'],
      ['/ead/contact.html', 'যোগাযোগ'],
      ['/ead/atheism.html', 'প্রবন্ধ'],
      ['/ead/books.html', 'বই'],
      ['/ead/grantho.html', 'ধর্মীয় গ্রন্থ'],
      ['/ead/hadith.html', 'হাদিস'],
      ['/ead/quran.html', 'কুরআন'],
    ]) {
      const matches = footerLinks.filter((anchor) => new URL(anchor.href, url).pathname === target);
      check(matches.length === 1 && matches[0].textContent.trim() === label, `${page}: shared footer includes one correctly labelled ${label} link`);
    }
    check(footer.querySelector('.footer-contact a[href^="tel:"]') && footer.querySelector('.footer-contact a[href^="https://wa.me/"]'), `${page}: shared footer includes phone and WhatsApp contacts`);
    check(footer.querySelectorAll('.fgrid > div').length === 4 && [...footer.querySelectorAll('.footer-heading')].map((heading) => heading.textContent.trim()).join('|') === 'গুরুত্বপূর্ণ লিংক|বই ও ধর্মীয় গ্রন্থ|যোগাযোগ ও অংশগ্রহণ', `${page}: shared footer has categorized links`);
  }
  window.close();
}

check(!/submit-writing\.html/.test(sharedShell), 'The shared shell no longer injects the submission link into headers');
console.log(`Navigation/footer placement: ${checks} checks passed across ${files.length} public pages.`);
