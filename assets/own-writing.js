(function () {
  'use strict';

  var API = 'https://ead-content-admin.www-mdrazu55555.workers.dev/api/public/content';
  var SUBMISSIONS_API = 'https://ead-content-admin.www-mdrazu55555.workers.dev/api/public/submissions';
  var SITE_BASE = 'https://ebrahim-ead.github.io/ead/';
  var pageList = document.getElementById('own-writing-page');
  var listStatus = document.getElementById('published-content-status');
  var articleCollection = document.getElementById('article-collection-list');
  var collectionStatus = document.getElementById('article-collection-status');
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
    if (record.readerSubmission === true) {
      return {
        slug: record.slug,
        kind: 'article',
        title: record.title,
        category: record.category,
        subtitle: '',
        excerpt: record.excerpt,
        introduction: record.body,
        sections: [],
        conclusion: '',
        references: [],
        sources: record.sources || '',
        authorName: record.authorName || ''
      };
    }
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

  async function fetchReaderSubmission(slug) {
    var response = await fetch(SUBMISSIONS_API + '?slug=' + encodeURIComponent(slug), {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    });
    var data = await response.json().catch(function () { return {}; });
    if (!response.ok || !data.submission) {
      var error = new Error(data.error || 'প্রকাশিত পাঠকের লেখাটি পাওয়া যায়নি।');
      error.status = response.status;
      throw error;
    }
    data.submission.readerSubmission = true;
    return data.submission;
  }

  async function fetchReaderSubmissions() {
    var response = await fetch(SUBMISSIONS_API, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    });
    var data = await response.json().catch(function () { return {}; });
    if (!response.ok) {
      var error = new Error(data.error || 'পাঠকের প্রকাশিত লেখা লোড করা যায়নি।');
      error.status = response.status;
      throw error;
    }
    return (Array.isArray(data.submissions) ? data.submissions : []).map(function (record) {
      return Object.assign({}, record, { readerSubmission: true });
    });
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
    var label = record.readerSubmission ? 'পাঠকের লেখা' : article.kind === 'article' ? 'প্রবন্ধ' : 'তথ্যপাতা';
    anchor.appendChild(element('span', 'article-card-kicker', label + ' · ' + article.category));
    anchor.appendChild(element('h3', '', article.title));
    if (article.subtitle) anchor.appendChild(element('p', 'article-card-subtitle', article.subtitle));
    anchor.appendChild(element('p', 'article-card-excerpt', article.excerpt));
    var author = record.readerSubmission ? article.authorName : 'Ebrahim Ead';
    var published = record.publishedAt && new Date(record.publishedAt);
    if (author || (published && Number.isFinite(published.getTime()))) {
      var meta = element('span', 'article-card-meta');
      if (author) meta.appendChild(element('span', '', 'লেখক: ' + author));
      if (published && Number.isFinite(published.getTime())) {
        var date = element('time', '', new Intl.DateTimeFormat('bn-BD', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Dhaka' }).format(published));
        date.dateTime = published.toISOString();
        meta.appendChild(date);
      }
      anchor.appendChild(meta);
    }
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
    if (!value) {
      if (meta) meta.remove();
      return;
    }
    if (!meta) {
      meta = document.createElement('meta');
      if (attribute === 'property') meta.setAttribute('property', name);
      else meta.setAttribute('name', name);
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', value);
  }

  function updateStructuredData(article, record, url) {
    var script = document.getElementById('ead-schema');
    var schema = { '@context': 'https://schema.org', '@graph': [] };
    try {
      var current = script ? JSON.parse(script.textContent) : null;
      if (current && Array.isArray(current['@graph'])) schema = current;
    } catch (error) {}
    var graph = schema['@graph'];
    var page = graph.find(function (node) { return node && node['@type'] === 'WebPage'; });
    if (!page) {
      page = { '@type': 'WebPage' };
      graph.unshift(page);
    }
    page.name = article.title + ' — Ebrahim Ead';
    page.description = article.excerpt || '';
    page.url = url;
    page.inLanguage = 'bn';
    var breadcrumb = graph.find(function (node) { return node && node['@type'] === 'BreadcrumbList'; });
    if (breadcrumb && Array.isArray(breadcrumb.itemListElement) && breadcrumb.itemListElement[1]) {
      breadcrumb.itemListElement[1].name = page.name;
      breadcrumb.itemListElement[1].item = url;
    }
    graph = graph.filter(function (node) { return !(node && node['@type'] === 'Article'); });
    if (article.kind === 'article') {
      var published = record.publishedAt && Number.isFinite(Date.parse(record.publishedAt)) ? new Date(record.publishedAt).toISOString() : '';
      var modified = record.updatedAt && Number.isFinite(Date.parse(record.updatedAt)) ? new Date(record.updatedAt).toISOString() : '';
      var authorName = record.readerSubmission ? article.authorName : 'Ebrahim Ead';
      var articleNode = {
        '@type': 'Article',
        '@id': url + '#article',
        headline: article.title,
        description: article.excerpt || '',
        articleSection: article.category || '',
        inLanguage: 'bn',
        mainEntityOfPage: { '@type': 'WebPage', '@id': url },
        author: { '@type': 'Person', name: authorName || 'পাঠক' },
      };
      if (published) articleNode.datePublished = published;
      if (modified) articleNode.dateModified = modified;
      graph.push(articleNode);
    }
    schema['@graph'] = graph;
    if (!script) {
      script = document.createElement('script');
      script.type = 'application/ld+json';
      script.id = 'ead-schema';
      document.head.appendChild(script);
    }
    script.textContent = JSON.stringify(schema).replace(/</g, '\\u003c');
  }

  function updatePageMeta(article, record, slug) {
    var title = article.title + ' — Ebrahim Ead';
    var url = articleHref(slug);
    document.title = title;
    updateMeta('meta[name="description"]', 'name', 'description', article.excerpt);
    updateMeta('meta[property="og:title"]', 'property', 'og:title', title);
    updateMeta('meta[property="og:description"]', 'property', 'og:description', article.excerpt);
    updateMeta('meta[property="og:url"]', 'property', 'og:url', url);
    updateMeta('meta[property="og:type"]', 'property', 'og:type', article.kind === 'article' ? 'article' : 'website');
    updateMeta('meta[property="article:published_time"]', 'property', 'article:published_time', article.kind === 'article' ? record.publishedAt : '');
    updateMeta('meta[property="article:modified_time"]', 'property', 'article:modified_time', article.kind === 'article' ? record.updatedAt : '');
    updateMeta('meta[name="twitter:title"]', 'name', 'twitter:title', title);
    updateMeta('meta[name="twitter:description"]', 'name', 'twitter:description', article.excerpt);
    var canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = url;
    updateStructuredData(article, record, url);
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
    updatePageMeta(article, record, record.slug);

    var hero = element('section', 'article-heading');
    var heroWrap = element('div', 'wrap');
    var isCollectionArticle = article.kind === 'article' && !record.readerSubmission;
    var back = element('a', 'article-back', isCollectionArticle ? '← প্রবন্ধ সংকলন' : '← তথ্যপাতা ও পাঠকের লেখা');
    back.href = isCollectionArticle ? 'atheism.html' : 'own-writing.html';
    heroWrap.appendChild(back);
    var kicker = element('span', 'article-kicker');
    var articleLabel = record.readerSubmission ? 'পাঠকের লেখা' : article.kind === 'article' ? 'প্রবন্ধ' : 'তথ্যপাতা';
    kicker.appendChild(document.createTextNode(articleLabel + ' '));
    kicker.appendChild(element('i', '', '·'));
    kicker.appendChild(document.createTextNode(' ' + article.category));
    heroWrap.appendChild(kicker);
    heroWrap.appendChild(element('h1', '', article.title));
    heroWrap.appendChild(element('p', 'article-subtitle', article.subtitle || article.excerpt));
    var metadata = element('div', 'article-meta');
    metadata.appendChild(element('span', '', record.readerSubmission ? 'লেখক: ' + article.authorName : 'Ebrahim Ead'));
    metadata.appendChild(element('span', '', articleLabel + ' · ' + article.category));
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
    if (article.sources) {
      var sourceSection = element('section', 'article-refs');
      sourceSection.appendChild(element('h2', 'article-refs-title', 'লেখকের দেওয়া তথ্যসূত্র'));
      appendTextBlocks(sourceSection, article.sources);
      sourceSection.appendChild(element('p', 'article-refs-note', 'তথ্যসূত্রের বক্তব্য মূল উৎসের সঙ্গে মিলিয়ে দেখুন।'));
      body.appendChild(sourceSection);
    }
    var headings = Array.prototype.slice.call(body.querySelectorAll('h2'));
    if (headings.length >= 3) {
      var toc = element('details', 'rd-inline-toc rd-inline-toc-dynamic');
      toc.appendChild(element('summary', '', 'এই লেখার সূচিপত্র'));
      var tocList = element('ol');
      headings.forEach(function (heading, index) {
        heading.id = 'reading-section-' + (index + 1);
        var item = element('li');
        var link = element('a', '', heading.textContent);
        link.href = '#' + heading.id;
        item.appendChild(link);
        tocList.appendChild(item);
      });
      toc.appendChild(tocList);
      body.insertBefore(toc, body.firstChild);
    }
    contentWrap.appendChild(body);
    contentSection.appendChild(contentWrap);

    var endSection = element('section', 'article-end-section');
    var endWrap = element('div', 'wrap');
    var end = element('div', 'article-end');
    end.appendChild(element('span', '', 'আরও লেখা পড়ুন'));
    var all = element('a', '', isCollectionArticle ? 'সব প্রবন্ধ ' : 'তথ্যপাতা ও পাঠকের লেখা ');
    all.href = isCollectionArticle ? 'atheism.html' : 'own-writing.html';
    all.appendChild(element('b', '', '→'));
    end.appendChild(all);
    endWrap.appendChild(end);
    endSection.appendChild(endWrap);

    articleRoot.classList.remove('article-list-grid');
    articleRoot.replaceChildren(hero, contentSection, endSection);
    articleRoot.dataset.contentKind = article.kind;
    articleRoot.hidden = false;
    if (article.kind === 'article') window.dispatchEvent(new window.Event('ead:reader-ready'));
  }

  function insertAdminArticles(records) {
    if (!articleCollection) return;
    var existingCards = Array.prototype.slice.call(articleCollection.querySelectorAll('[data-direct-admin-article]'));
    existingCards.forEach(function (card) { card.remove(); });
    var cards = [];
    records.forEach(function (record) {
      var article = recordArticle(record);
      if (!article || record.readerSubmission || article.kind !== 'article') return;
      var card = cardFor(record);
      if (!card) return;
      card.dataset.directAdminArticle = 'true';
      cards.push(card);
    });
    if (cards.length) {
      var fragment = document.createDocumentFragment();
      cards.forEach(function (card) { fragment.appendChild(card); });
      var firstUnscheduled = articleCollection.querySelector(':scope > .article-card:not([data-publish-at])');
      articleCollection.insertBefore(fragment, firstUnscheduled || null);
    }
    if (collectionStatus) {
      collectionStatus.textContent = '';
      collectionStatus.hidden = true;
    }
    if (!cards.length && !existingCards.length) return;
    try { if (typeof window.__reveal === 'function') window.__reveal(); } catch (error) {}
    window.dispatchEvent(new window.Event('ead:article-list-updated'));
  }

  function retryIn(target, message) {
    if (!target) return;
    target.replaceChildren(document.createTextNode(message + ' '));
    var retry = element('button', 'load-retry', 'আবার চেষ্টা করুন');
    retry.type = 'button';
    retry.addEventListener('click', function () {
      retry.disabled = true;
      target.textContent = 'লোড হচ্ছে…';
      start();
    });
    target.appendChild(retry);
  }

  async function start() {
    if (!pageList && !articleCollection && !articleRoot) return;
    var showingArticle = Boolean(articleRoot && ownWritingSlug);
    var isReaderSubmission = /^reader-[a-f0-9]{32}$/.test(ownWritingSlug);
    if (showingArticle && listingPage) listingPage.hidden = true;
    if (showingArticle && !SLUG_RE.test(ownWritingSlug)) {
      articleRoot.textContent = 'এই লেখার ঠিকানাটি সঠিক নয়।';
      articleRoot.hidden = false;
      return;
    }
    try {
      if (showingArticle) {
        var record;
        if (isReaderSubmission) {
          try {
            record = await fetchReaderSubmission(ownWritingSlug);
          } catch (error) {
            if (error.status !== 404) throw error;
            record = (await fetchContent(ownWritingSlug)).record;
          }
        } else {
          record = (await fetchContent(ownWritingSlug)).record;
        }
        if (!recordArticle(record)) throw new Error('প্রকাশিত লেখাটি পাওয়া যায়নি।');
        if (!record.readerSubmission && record.slug !== ownWritingSlug) {
          ownWritingSlug = record.slug;
          window.history.replaceState(window.history.state, '', window.location.pathname + '?slug=' + encodeURIComponent(record.slug));
        }
        buildReader(record);
        return;
      }
      var result = await fetchContent('');
      var records = Array.isArray(result.records) ? result.records : [];
      insertAdminArticles(records);
      if (pageList) {
        var submissionLoadError = null;
        var listingRecords = records.slice();
        try {
          listingRecords = listingRecords.concat(await fetchReaderSubmissions());
        } catch (error) {
          submissionLoadError = error;
        }
        var auxiliaryRecords = listingRecords.filter(function (record) {
          var article = recordArticle(record);
          return article && (record.readerSubmission === true || article.kind === 'page');
        });
        var count = renderCards(pageList, auxiliaryRecords);
        pageList.hidden = false;
        if (listStatus) {
          if (submissionLoadError) retryIn(listStatus, 'তথ্যপাতা দেখানো হয়েছে; পাঠকের লেখা এই মুহূর্তে লোড করা যাচ্ছে না।');
          else listStatus.textContent = count ? '' : 'এখনো কোনো তথ্যপাতা বা পাঠকের লেখা প্রকাশিত হয়নি।';
        }
      }
    } catch (error) {
      if (showingArticle && articleRoot) {
        var articleError = element('p', 'own-writing-error');
        articleRoot.replaceChildren(articleError);
        retryIn(articleError, error.status === 404 ? 'প্রকাশিত কনটেন্ট পাওয়া যায়নি।' : 'লেখাটি লোড করা যাচ্ছে না। ইন্টারনেট সংযোগ পরীক্ষা করুন।');
        articleRoot.hidden = false;
      }
      if (listStatus && !showingArticle) retryIn(listStatus, 'প্রকাশিত কনটেন্ট লোড করা যাচ্ছে না। ইন্টারনেট সংযোগ পরীক্ষা করুন।');
      if (collectionStatus && articleCollection) {
        retryIn(collectionStatus, 'নতুন প্রকাশিত প্রবন্ধগুলো লোড করা যাচ্ছে না। নিচের পুরোনো প্রবন্ধগুলো পড়তে পারবেন।');
        collectionStatus.hidden = false;
      }
      if (!showingArticle && pageList) pageList.hidden = false;
    }
  }

  start();
})();
