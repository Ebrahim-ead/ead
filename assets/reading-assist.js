/* Reading preferences and the last position stay in this browser only. */
(function () {
  'use strict';
  var script = document.currentScript;
  var base = script && script.src ? new URL('../', script.src) : new URL('./', location.href);
  var LAST_KEY = 'ead.reading.last.v1';
  var SIZE_KEY = 'ead.reading.size.v1';
  var SAVED_KEY = 'ead.reading.saved.v1';
  var api = 'https://ead-content-admin.www-mdrazu55555.workers.dev/api/public/content';
  function get(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function set(key, value) { try { localStorage.setItem(key, value); } catch (e) {} }
  function readLast() {
    try {
      var item = JSON.parse(get(LAST_KEY) || 'null');
      if (!item || typeof item.url !== 'string' || typeof item.title !== 'string' || !Number.isFinite(item.progress) || item.progress < 0 || item.progress > 1) return null;
      var url = new URL(item.url, base);
      if (url.origin !== base.origin || url.pathname.indexOf(base.pathname) !== 0 || !/\.html$/.test(url.pathname)) return null;
      return item;
    } catch (e) { return null; }
  }
  function sameArticle(a, b) {
    try {
      var x = new URL(a, base), y = new URL(b, base);
      return x.origin === y.origin && x.pathname === y.pathname && (x.searchParams.get('slug') || '') === (y.searchParams.get('slug') || '');
    } catch (e) { return false; }
  }
  function make(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function showHome() {
    var target = document.getElementById('continue-reading');
    if (!target) return;
    var item = readLast();
    if (!item) { target.hidden = true; return; }
    var url = new URL(item.url, base);
    url.searchParams.set('resume', '1');
    var link = make('a', 'continue-reading-link');
    link.href = url.href;
    link.appendChild(make('span', '', 'পড়া চালিয়ে যান'));
    link.appendChild(make('strong', '', item.title.slice(0, 180)));
    link.appendChild(make('small', '', 'আগের অবস্থান থেকে পড়ুন → · তথ্য শুধু এই ব্রাউজারে সংরক্ষিত'));
    var clear = make('button', 'continue-reading-clear', 'মুছে দিন');
    clear.type = 'button';
    clear.setAttribute('aria-label', 'আগের পড়ার তথ্য মুছে দিন');
    clear.addEventListener('click', function () {
      try { localStorage.removeItem(LAST_KEY); } catch (e) {}
      target.hidden = true;
    });
    target.replaceChildren(link, clear);
    target.hidden = false;
  }
  function savedItems() {
    try {
      var data = JSON.parse(get(SAVED_KEY) || '[]');
      if (!Array.isArray(data)) return [];
      return data.filter(function (item) {
        if (!item || typeof item.title !== 'string' || typeof item.url !== 'string') return false;
        try {
          var u = new URL(item.url, base);
          return u.origin === base.origin && u.pathname.indexOf(base.pathname) === 0 && /\.html$/.test(u.pathname);
        } catch (e) { return false; }
      }).slice(0, 100);
    } catch (e) { return []; }
  }
  function saveItems(items) {
    try { localStorage.setItem(SAVED_KEY, JSON.stringify(items)); return true; } catch (e) { return false; }
  }
  function renderSaved() {
    var box = document.getElementById('reading-saved');
    if (!box) return;
    var items = savedItems();
    var collection = /\/atheism\.html$/.test(location.pathname);
    box.hidden = !collection && !items.length;
    box.replaceChildren();
    if (box.hidden) return;
    box.appendChild(make('h2', '', 'পরে পড়ার তালিকা'));
    box.appendChild(make('p', '', 'এই তালিকা শুধু এই ব্রাউজারে থাকে।'));
    if (!items.length) { box.appendChild(make('p', 'reading-saved-empty', 'কোনো প্রবন্ধ সংরক্ষিত নেই। প্রবন্ধ খুলে “পরে পড়ব” চাপুন।')); return; }
    var list = make('ul');
    items.forEach(function (item) {
      var row = make('li'), link = make('a', '', item.title.slice(0, 180));
      link.href = new URL(item.url, base).href;
      var remove = make('button', '', 'সরান'); remove.type = 'button';
      remove.setAttribute('aria-label', item.title.slice(0, 180) + ' তালিকা থেকে সরান');
      remove.addEventListener('click', function () {
        var updated = savedItems().filter(function (entry) { return !sameArticle(entry.url, item.url); });
        if (!saveItems(updated)) { message.textContent = 'তালিকা পরিবর্তন করা যায়নি। ব্রাউজারের সংরক্ষণের অনুমতি দেখুন।'; return; }
        renderSaved();
        if (!box.hidden) box.querySelector('h2').focus();
      });
      row.appendChild(link); row.appendChild(remove); list.appendChild(row);
    });
    var heading = box.querySelector('h2'); heading.tabIndex = -1;
    var message = make('p', 'reading-saved-message'); message.setAttribute('role', 'status');
    box.appendChild(list); box.appendChild(message);
  }
  function initBookmark(title) {
    var heading = document.querySelector('.article-heading .wrap');
    if (!heading || heading.querySelector('.reading-save')) return;
    var url = new URL(location.href); url.hash = ''; url.searchParams.delete('resume');
    var button = make('button', 'reading-save'); button.type = 'button';
    var feedback = make('span', 'reading-save-feedback'); feedback.setAttribute('role', 'status'); feedback.setAttribute('aria-live', 'polite');
    function update() {
      var isSaved = savedItems().some(function (item) { return sameArticle(item.url, url.href); });
      button.textContent = isSaved ? 'তালিকা থেকে সরান' : 'পরে পড়ব';
      button.setAttribute('aria-pressed', isSaved ? 'true' : 'false');
    }
    button.addEventListener('click', function () {
      var items = savedItems();
      var exists = items.some(function (item) { return sameArticle(item.url, url.href); });
      if (exists) items = items.filter(function (item) { return !sameArticle(item.url, url.href); });
      else {
        if (items.length >= 100) { feedback.textContent = 'তালিকায় ১০০টি লেখা আছে; নতুনটি রাখতে আগে একটি সরান।'; return; }
        items.unshift({ url: url.href, title: title.slice(0, 180) });
      }
      if (!saveItems(items)) { feedback.textContent = 'সংরক্ষণ করা যায়নি। ব্রাউজারের সংরক্ষণের অনুমতি দেখুন।'; return; }
      update();
      feedback.textContent = exists ? 'তালিকা থেকে সরানো হয়েছে।' : 'এই ব্রাউজারের পড়ার তালিকায় রাখা হয়েছে।';
    });
    window.addEventListener('storage', function (event) { if (event.key === SAVED_KEY || event.key === null) update(); });
    heading.appendChild(button); heading.appendChild(feedback); update();
  }
  function tags(text) {
    var groups = { history: /ইতিহাস|ঐতিহাসিক/, philosophy: /দর্শন|যুক্তিবিদ্যা|যুক্তি/, science: /বিজ্ঞান|কসমোলজি|মহাকাশ/, religion: /ধর্ম|তত্ত্ব|ইসলাম|বাইবেল|কুরআন|আকীদা|আক্বীদা/ };
    return Object.keys(groups).filter(function (key) { return groups[key].test(text || ''); });
  }
  function loadCatalog(done) {
    if (window.SITE_SEARCH) { done(window.SITE_SEARCH); return; }
    var el = document.createElement('script');
    el.src = new URL('assets/search-index.js', base).href;
    el.onload = function () { done(window.SITE_SEARCH || []); };
    el.onerror = function () { done([]); };
    document.head.appendChild(el);
  }
  function related(body, category) {
    var wanted = tags(category);
    if (!wanted.length) return;
    loadCatalog(function (rows) {
      var candidates = rows.filter(function (r) { return r.c === 'article'; }).map(function (r) {
        return { url: r.u, title: r.n, category: r.cat || '', publishAt: r.p || '' };
      });
      var box = null;
      function render(extra) {
        candidates = candidates.concat(extra || []);
        var current = location.href;
        var now = Date.now();
        var matches = candidates.map(function (item) {
          var score = tags(item.category).filter(function (tag) { return wanted.indexOf(tag) !== -1; }).length;
          return { item: item, score: score };
        }).filter(function (r) {
          return r.score && r.item.title && r.item.url && !sameArticle(r.item.url, current) && (!r.item.publishAt || (Number.isFinite(Date.parse(r.item.publishAt)) && Date.parse(r.item.publishAt) <= now));
        }).sort(function (a, b) { return b.score - a.score; }).slice(0, 3);
        if (!matches.length || !body.parentNode) return;
        if (!box) {
          box = make('aside', 'related-reading');
          box.setAttribute('aria-label', 'সংশ্লিষ্ট প্রবন্ধ');
          body.parentNode.insertBefore(box, body.nextSibling);
        }
        box.replaceChildren();
        box.appendChild(make('h2', '', 'সংশ্লিষ্ট প্রবন্ধ'));
        var list = make('ul');
        matches.forEach(function (result) {
          var item = result.item, li = make('li'), a = make('a');
          a.href = new URL(item.url, base).href;
          a.appendChild(make('span', '', item.category));
          a.appendChild(make('strong', '', item.title));
          li.appendChild(a); list.appendChild(li);
        });
        box.appendChild(list);
      }
      render([]);
      if (!window.fetch || location.protocol === 'file:') return;
      fetch(api, { credentials: 'omit', cache: 'no-store', headers: { Accept: 'application/json' } })
        .then(function (response) { if (!response.ok) throw new Error('unavailable'); return response.json(); })
        .then(function (data) {
          var records = Array.isArray(data.records) ? data.records : [];
          render(records.filter(function (r) {
            var a = r && r.article && typeof r.article === 'object' ? r.article : r;
            return a && r && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(r.slug || '') && a.slug === r.slug && a.kind === 'article';
          }).map(function (r) {
            var a = r.article || r;
            return { url: 'own-writing.html?slug=' + encodeURIComponent(r.slug), title: a.title, category: a.category || '', publishAt: r.publishedAt || '' };
          }));
        }).catch(function () { /* Static recommendations remain available offline. */ });
    });
  }
  function initReader() {
    var body = document.querySelector('.article-body');
    var heading = document.querySelector('.article-heading h1');
    if (!body || !heading || body.dataset.readingAssist === 'ready') return;
    body.dataset.readingAssist = 'ready';
    var title = heading.textContent.replace(/\s+/g, ' ').trim();
    initBookmark(title);
    var kicker = document.querySelector('.article-heading .article-kicker');
    var category = kicker ? kicker.textContent.replace(/\s+/g, ' ').trim() : '';
    var controls = make('div', 'reading-controls');
    controls.setAttribute('role', 'group'); controls.setAttribute('aria-label', 'লেখার আকার');
    controls.appendChild(make('span', '', 'লেখার আকার'));
    var sizes = [0.9, 1, 1.12, 1.25];
    var savedSize = Number(get(SIZE_KEY));
    var index = sizes.indexOf(savedSize);
    if (index < 0) index = 1;
    var smaller = make('button', '', 'অ−'), reset = make('button', '', 'স্বাভাবিক'), bigger = make('button', '', 'অ+');
    smaller.type = reset.type = bigger.type = 'button';
    smaller.setAttribute('aria-label', 'লেখা ছোট করুন'); bigger.setAttribute('aria-label', 'লেখা বড় করুন');
    var note = make('span', 'reading-size-status'); note.setAttribute('role', 'status'); note.setAttribute('aria-live', 'polite');
    function apply() {
      body.style.setProperty('--read-scale', String(sizes[index]));
      smaller.disabled = index === 0; bigger.disabled = index === sizes.length - 1;
      note.textContent = Math.round(sizes[index] * 100).toLocaleString('bn-BD') + '%';
      set(SIZE_KEY, String(sizes[index]));
    }
    smaller.addEventListener('click', function () { index = Math.max(0, index - 1); apply(); });
    bigger.addEventListener('click', function () { index = Math.min(sizes.length - 1, index + 1); apply(); });
    reset.addEventListener('click', function () { index = 1; apply(); });
    controls.appendChild(smaller); controls.appendChild(reset); controls.appendChild(bigger); controls.appendChild(note);
    body.insertBefore(controls, body.firstChild); apply();
    related(body, category);

    var last = readLast();
    var current = new URL(location.href); current.searchParams.delete('resume'); current.hash = '';
    var original = new URL(location.href);
    var resumeParam = original.searchParams.get('resume') === '1';
    var requestedResume = resumeParam && !original.hash && !!last && sameArticle(last.url, current.href);
    if (resumeParam && !requestedResume) {
      original.searchParams.delete('resume');
      try { history.replaceState(history.state, '', original.pathname + original.search + original.hash); } catch (e) {}
    }
    var restored = false;
    function rememberOpened() {
      if (requestedResume || body.closest('[hidden]') || !body.offsetHeight || (last && sameArticle(last.url, current.href))) return;
      set(LAST_KEY, JSON.stringify({ url: current.href, title: title, progress: 0 }));
      last = readLast();
    }
    rememberOpened();
    window.addEventListener('resize', rememberOpened, { passive: true });
    function restore() {
      if (restored || !requestedResume || !last || !sameArticle(last.url, current.href) || body.closest('[hidden]') || !body.offsetHeight) return;
      restored = true;
      var top = body.getBoundingClientRect().top + window.scrollY;
      window.scrollTo({ top: Math.max(0, top + last.progress * body.offsetHeight - 100), behavior: 'instant' });
      try { history.replaceState(history.state, '', current.pathname + current.search); } catch (e) {}
    }
    if (requestedResume) {
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(restore);
      window.addEventListener('load', restore, { once: true });
      window.addEventListener('resize', restore, { passive: true });
      // A deferred stylesheet or a scheduled gate can still be hidden when
      // fonts resolve; retry once layout has had a chance to settle.
      setTimeout(restore, 500);
    }
    var timer = 0;
    function savePosition() {
      timer = 0;
      if (!body.isConnected || body.closest('[hidden]') || !body.offsetHeight || (requestedResume && !restored)) return;
      var top = body.getBoundingClientRect().top + window.scrollY;
      var position = window.scrollY + 100 - top;
      if (position < 0) return;
      set(LAST_KEY, JSON.stringify({ url: current.href, title: title, progress: Math.min(1, Math.max(0, position / body.offsetHeight)) }));
    }
    window.addEventListener('scroll', function () { if (!timer) timer = setTimeout(savePosition, 500); }, { passive: true });
    window.addEventListener('pagehide', function () { if (timer) { clearTimeout(timer); savePosition(); } });
  }
  showHome();
  renderSaved();
  window.addEventListener('storage', function (event) { if (event.key === SAVED_KEY || event.key === null) renderSaved(); });
  window.addEventListener('storage', function (event) { if (event.key === LAST_KEY || event.key === null) showHome(); });
  initReader();
  window.addEventListener('ead:reader-ready', initReader);
})();
