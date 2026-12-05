(function () {
  'use strict';

  var API = 'https://ead-content-admin.www-mdrazu55555.workers.dev/api/public/content';
  var SITE_BASE = 'https://ebrahim-ead.github.io/ead/';
  var list = document.getElementById('published-content-list');
  var pageList = document.getElementById('own-writing-page');
  var listStatus = document.getElementById('published-content-status');
  var articleRoot = document.getElementById('own-writing-article');
  var listingPage = document.getElementById('own-writing-listing');
  var ownWritingSlug = new URLSearchParams(window.location.search).get('slug') || '';
  var SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

  function element(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function recordArticle(record) {
    if (!record || typeof record !== 'object' || !SLUG_RE.test(record.slug || '')) return null;
    var article = record.article && typeof record.article === 'object' ? record.article : record;
    if (article.slug !== record.slug || !['article', 'page'].includes(article.kind)) return null;
    return article;
  }

  async function fetchContent(slug) {
    var url = API;
    if (slug) url += '?slug=' + encodeURIComponent(slug);
    var response = await fetch(url, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    });
    var data = await response.json().catch(function () { return {}; });
    if (!response.ok) {
      var error = new Error(data.error || 'প্রকাশিত কনটেন্ট লোড করা যায়নি।');
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function articleHref(slug) {
    return SITE_BASE + 'own-writing.html?slug=' + encodeURIComponent(slug);
  }

  function cardFor(record) {
    var article = recordArticle(record);
    if (!article) return null;
    var card = element('article', 'article-card rv');
    var anchor = element('a', 'article-card-link');
    anchor.href = 'own-writing.html?slug=' + encodeURIComponent(record.slug);
    var label = article.kind === 'article' ? 'নিজস্ব প্রবন্ধ' : 'নিজস্ব তথ্যপাতা';
    anchor.appendChild(element('span', 'article-card-kicker', label + ' · ' + article.category));
    anchor.appendChild(element('h3', '', article.title));
    if (article.subtitle) anchor.appendChild(element('p', 'article-card-subtitle', article.subtitle));
    anchor.appendChild(element('p', 'article-card-excerpt', article.excerpt));
    var more = element('span', 'article-card-more');
    more.appendChild(document.createTextNode('সম্পূর্ণ লেখা পড়ুন '));
    more.appendChild(element('b', '', '→'));
    anchor.appendChild(more);
    card.appendChild(anchor);
    return card;
  }

  function renderCards(target, records, { articlesOnly = false } = {}) {
    var cards = [];
    records.forEach(function (record) {
      var article = recordArticle(record);
      if (!article || (articlesOnly && article.kind !== 'article')) return;
      var card = cardFor(record);
      if (card) cards.push(card);
    });
    target.replaceChildren.apply(target, cards);
    return cards.length;
  }

  function updateMeta(selector, attribute, name, value) {
    var meta = document.querySelector(selector);
    if (!meta) {
      meta = document.createElement('meta');
      if (attribute === 'property') meta.setAttribute('property', name);
      else meta.setAttribute('name', name);
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', value);
  }

  function updatePageMeta(article, slug) {
    var title = article.title + ' — Ebrahim Ead';
    var url = articleHref(slug);
    document.title = title;
    updateMeta('meta[name="description"]', 'name', 'description', article.excerpt);
    updateMeta('meta[property="og:title"]', 'property', 'og:title', title);
    updateMeta('meta[property="og:description"]', 'property', 'og:description', article.excerpt);
    updateMeta('meta[property="og:url"]', 'property', 'og:url', url);
    updateMeta('meta[property="og:type"]', 'property', 'og:type', article.kind === 'article' ? 'article' : 'website');
    updateMeta('meta[name="twitter:title"]', 'name', 'twitter:title', title);
    updateMeta('meta[name="twitter:description"]', 'name', 'twitter:description', article.excerpt);
    var canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = url;
  }

  function appendTextBlocks(target, value) {
    String(value || '').trim().split(/\n\s*\n/).map(function (block) { return block.trim(); }).filter(Boolean).forEach(function (block) {
      var lines = block.split('\n').map(function (line) { return line.trim(); }).filter(Boolean);
      var isUnordered = lines.length && lines.every(function (line) { return /^(?:[-*•])\s+/.test(line); });
      var isOrdered = lines.length && lines.every(function (line) { return /^\d+[.)]\s+/.test(line); });
      if (isUnordered || isOrdered) {
        var listNode = element(isUnordered ? 'ul' : 'ol');
        lines.forEach(function (line) {
          var cleaned = line.replace(isUnordered ? /^(?:[-*•])\s+/ : /^\d+[.)]\s+/, '');
          listNode.appendChild(element('li', '', cleaned));
        });
        target.appendChild(listNode);
        return;
      }
      var paragraph = element('p');
      lines.forEach(function (line, index) {
        if (index) paragraph.appendChild(document.createElement('br'));
        paragraph.appendChild(document.createTextNode(line));
      });
      target.appendChild(paragraph);
    });
  }

  function buildReader(record) {
    var article = recordArticle(record);
    if (!article) throw new Error('প্রকাশিত লেখার তথ্য সঠিক নয়।');
    updatePageMeta(article, record.slug);

    var hero = element('section', 'article-heading');
    var heroWrap = element('div', 'wrap');
    var back = element('a', 'article-back', '← সব নিজস্ব লেখা');
    back.href = 'own-writing.html';
    heroWrap.appendChild(back);
    var kicker = element('span', 'article-kicker');
    kicker.appendChild(document.createTextNode((article.kind === 'article' ? 'নিজস্ব প্রবন্ধ' : 'তথ্যপাতা') + ' '));
    kicker.appendChild(element('i', '', '·'));
    kicker.appendChild(document.createTextNode(' ' + article.category));
    heroWrap.appendChild(kicker);
    heroWrap.appendChild(element('h1', '', article.title));
    heroWrap.appendChild(element('p', 'article-subtitle', article.subtitle || article.excerpt));
    var metadata = element('div', 'article-meta');
    metadata.appendChild(element('span', '', 'Ebrahim Ead'));
    metadata.appendChild(element('span', '', (article.kind === 'article' ? 'নিজস্ব প্রবন্ধ' : 'তথ্যপাতা') + ' · ' + article.category));
    metadata.appendChild(element('span', '', 'প্রকাশিত: ' + (record.publishedAt || record.updatedAt || '')));
    heroWrap.appendChild(metadata);
    hero.appendChild(heroWrap);

    var contentSection = element('section', 'article-content-section');
    var contentWrap = element('div', 'wrap');
    var body = element('article', 'prose article-body');
    body.lang = 'bn';
    appendTextBlocks(body, article.introduction);
    (Array.isArray(article.sections) ? article.sections : []).forEach(function (section) {
      body.appendChild(element('h2', '', section.heading));
      appendTextBlocks(body, section.body);
    });
    if (article.conclusion) {
      var conclusion = element('div', 'article-conclusion');
      appendTextBlocks(conclusion, article.conclusion);
      body.appendChild(conclusion);
    }
    if (Array.isArray(article.references) && article.references.length) {
      var references = element('section', 'article-refs');
      references.appendChild(element('h2', 'article-refs-title', 'তথ্যসূত্র ও আরও পড়ুন'));
      var ordered = element('ol', 'article-refs-list');
      article.references.forEach(function (reference) {
        var item = element('li');
        var link = element('a', '', reference.title);
        try {
          var url = new URL(reference.url);
          if (url.protocol !== 'https:' || url.username || url.password) return;
          link.href = url.href;
        } catch (error) { return; }
        link.target = '_blank';
        link.rel = 'noopener noreferrer nofollow';
        item.appendChild(link);
        ordered.appendChild(item);
      });
      references.appendChild(ordered);
      references.appendChild(element('p', 'article-refs-note', 'প্রতিটি উৎসের বক্তব্য মূল প্রকাশনা বা নির্ভরযোগ্য সংস্করণের সঙ্গে মিলিয়ে দেখুন।'));
      body.appendChild(references);
    }
    contentWrap.appendChild(body);
    contentSection.appendChild(contentWrap);

    var endSection = element('section', 'article-end-section');
    var endWrap = element('div', 'wrap');
    var end = element('div', 'article-end');
    end.appendChild(element('span', '', 'আরও লেখা পড়ুন'));
    var all = element('a', '', 'সব নিজস্ব লেখা ');
    all.href = 'own-writing.html';
    all.appendChild(element('b', '', '→'));
    end.appendChild(all);
    endWrap.appendChild(end);
    endSection.appendChild(endWrap);

    articleRoot.classList.remove('article-list-grid');
    articleRoot.replaceChildren(hero, contentSection, endSection);
    articleRoot.dataset.contentKind = article.kind;
    articleRoot.hidden = false;
  }

  async function start() {
    if (!list && !pageList && !articleRoot) return;
    var showingArticle = Boolean(articleRoot && ownWritingSlug);
    if (showingArticle && listingPage) listingPage.hidden = true;
    if (showingArticle && !SLUG_RE.test(ownWritingSlug)) {
      articleRoot.textContent = 'এই লেখার ঠিকানাটি সঠিক নয়।';
      articleRoot.hidden = false;
      return;
    }
    try {
      if (showingArticle) {
        var one = await fetchContent(ownWritingSlug);
        var record = one.record;
        if (!recordArticle(record)) throw new Error('প্রকাশিত লেখাটি পাওয়া যায়নি।');
        buildReader(record);
        return;
      }
      var result = await fetchContent('');
      var records = Array.isArray(result.records) ? result.records : [];
      if (list) {
        var articleCount = renderCards(list, records, { articlesOnly: true });
        var section = document.getElementById('published-content-section');
        if (section) section.hidden = articleCount === 0;
        if (listStatus) listStatus.textContent = articleCount ? '' : 'এখনো অ্যাডমিন প্যানেল থেকে কোনো প্রবন্ধ প্রকাশিত হয়নি।';
      }
      if (pageList) {
        var count = renderCards(pageList, records);
        pageList.hidden = false;
        if (listStatus) listStatus.textContent = count ? '' : 'এখনো অ্যাডমিন প্যানেল থেকে কোনো কনটেন্ট প্রকাশিত হয়নি।';
      }
    } catch (error) {
      if (showingArticle && articleRoot) {
        articleRoot.replaceChildren(element('p', 'own-writing-error', error.message || 'প্রকাশিত কনটেন্ট এই মুহূর্তে লোড করা যাচ্ছে না।'));
        articleRoot.hidden = false;
      }
      if (listStatus) {
        listStatus.textContent = error.message || 'প্রকাশিত কনটেন্ট এই মুহূর্তে লোড করা যাচ্ছে না।';
        var section = document.getElementById('published-content-section');
        if (section) section.hidden = Boolean(list);
      }
      if (!showingArticle && pageList) pageList.hidden = false;
    }
  }

  start();
})();
