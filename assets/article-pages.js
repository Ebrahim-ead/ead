/* ============================================================
   article-pages.js — প্রবন্ধ-তালিকার পৃষ্ঠা-বিভাজন
   ------------------------------------------------------------
   প্রতিটি পৃষ্ঠায় ৮টি কার্ড; বাকিগুলো ?page=N-এ।
   · নতুন কার্ড যোগ করলেই পৃষ্ঠা-সংখ্যা নিজে থেকে বাড়ে — হাতে
     পেজার বানাতে হয় না, আলাদা HTML ফাইলও লাগে না।
   · JS না চললে সব কার্ড একসঙ্গেই দেখা যায় (কিছু হারায় না)।
   · ?page=N শেয়ারযোগ্য; ব্রাউজারের Back/Forward কাজ করে।
   ============================================================ */
(function () {
  'use strict';

  var PER_PAGE = 8;
  var grid = document.getElementById('article-collection-list') || document.querySelector('.article-list-grid');
  if (!grid) return;

  var cards = [];
  var visibleCards = [];
  var topics = { all: 'সব বিষয়', history: 'ইতিহাস', philosophy: 'দর্শন ও যুক্তিবিদ্যা', science: 'বিজ্ঞান', religion: 'ধর্ম ও ধর্মতত্ত্ব', other: 'অন্যান্য' };
  var select = document.createElement('select');
  select.id = 'article-topic';
  Object.keys(topics).forEach(function (key) {
    var option = document.createElement('option');
    option.value = key; option.textContent = topics[key]; select.appendChild(option);
  });
  var filters = document.createElement('div');
  filters.className = 'article-filters';
  var label = document.createElement('label'); label.htmlFor = select.id; label.textContent = 'বিষয় অনুযায়ী দেখুন';
  var status = document.createElement('p'); status.className = 'article-filter-status'; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  filters.appendChild(label); filters.appendChild(select); filters.appendChild(status);
  grid.parentNode.insertBefore(filters, grid);
  function selectedTopic() {
    var key = new URLSearchParams(location.search).get('topic') || 'all';
    return Object.prototype.hasOwnProperty.call(topics, key) ? key : 'all';
  }
  function matchesTopic(card, topic) {
    if (topic === 'all') return true;
    var kicker = card.querySelector('.article-card-kicker');
    var text = kicker ? kicker.textContent : '';
    var groups = { history: /ইতিহাস|ঐতিহাসিক/, philosophy: /দর্শন|যুক্তিবিদ্যা|যুক্তি/, science: /বিজ্ঞান|কসমোলজি|মহাকাশ/, religion: /ধর্ম|তত্ত্ব|ইসলাম|বাইবেল|কুরআন|আকীদা|আক্বীদা/ };
    if (topic === 'other') return !Object.keys(groups).some(function (key) { return groups[key].test(text); });
    return groups[topic].test(text);
  }
  function pageUrl(page, topic) {
    var url = new URL(location.href);
    if (page > 1) url.searchParams.set('page', String(page)); else url.searchParams.delete('page');
    if (topic !== 'all') url.searchParams.set('topic', topic); else url.searchParams.delete('topic');
    return url.pathname + url.search + url.hash;
  }
  select.value = selectedTopic();
  select.addEventListener('change', function () {
    history.pushState({ page: 1 }, '', pageUrl(1, select.value));
    render(1, true);
  });
  var scheduled = [];
  var tickTimer = 0;
  var pager = document.querySelector('.pager');
  var current = 0;
  var BN = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

  function bn(n, pad2) {
    var s = String(n);
    if (pad2 && s.length < 2) s = '0' + s;
    return s.replace(/\d/g, function (d) { return BN[+d]; });
  }

  function pubTime(el) {
    var value = el.getAttribute('data-publish-at');
    if (!value) return 0;
    var time = Date.parse(value);
    return isFinite(time) ? time : 0;
  }

  function formatLeft(ms) {
    var totalSec = Math.max(0, Math.ceil(ms / 1000));
    var days = Math.floor(totalSec / 86400);
    var hours = Math.floor((totalSec % 86400) / 3600);
    var mins = Math.floor((totalSec % 3600) / 60);
    var secs = totalSec % 60;
    var parts = [];
    if (days > 0) parts.push(bn(days, false) + ' দিন');
    parts.push(bn(hours, true) + ' ঘ.');
    parts.push(bn(mins, true) + ' মি.');
    parts.push(bn(secs, true) + ' সে.');
    return 'বাকি: ' + parts.join(' ');
  }

  function totalPages() {
    return Math.max(1, Math.ceil(visibleCards.length / PER_PAGE));
  }

  function pageFromUrl() {
    visibleCards = cards.filter(function (card) { return matchesTopic(card, selectedTopic()); });
    var match = /[?&]page=(\d+)/.exec(location.search);
    var page = match ? parseInt(match[1], 10) : 1;
    if (!isFinite(page) || page < 1) page = 1;
    return Math.min(page, totalPages());
  }

  function syncCardTimers() {
    if (!scheduled.length) {
      if (tickTimer) { clearInterval(tickTimer); tickTimer = 0; }
      return;
    }
    var now = Date.now();
    var anyLocked = false;
    scheduled.forEach(function (item) {
      var card = item.card;
      var link = card.querySelector('.article-card-link');
      var bar = card.querySelector('[data-card-timer]');
      var clock = card.querySelector('[data-timer-clock]');
      var note = card.querySelector('[data-timer-note]');
      var lockedMore = card.querySelector('.card-more-locked');
      var openMore = card.querySelector('.card-more-open');
      var diff = item.time - now;

      if (diff <= 0) {
        card.classList.remove('is-scheduled-locked');
        card.classList.add('is-card-unlocked');
        if (link) link.removeAttribute('aria-disabled');
        if (bar) bar.hidden = true;
        if (note) note.hidden = true;
        if (lockedMore) lockedMore.hidden = true;
        if (openMore) openMore.hidden = false;
      } else {
        anyLocked = true;
        card.classList.add('is-scheduled-locked');
        card.classList.remove('is-card-unlocked');
        if (link) link.setAttribute('aria-disabled', 'true');
        if (bar) bar.hidden = false;
        if (clock) clock.textContent = formatLeft(diff);
        if (lockedMore) lockedMore.hidden = false;
        if (openMore) openMore.hidden = true;
      }
    });

    if (!anyLocked) {
      if (tickTimer) { clearInterval(tickTimer); tickTimer = 0; }
    } else if (!tickTimer) {
      tickTimer = setInterval(syncCardTimers, 1000);
    }
  }

  function collectCards() {
    cards = Array.prototype.slice.call(grid.querySelectorAll(':scope > .article-card'));
    scheduled = [];
    cards.forEach(function (card) {
      card.dataset.topic = ['history', 'philosophy', 'science', 'religion'].find(function (key) { return matchesTopic(card, key); }) || 'other';
      var time = pubTime(card);
      if (!time) return;
      scheduled.push({ card: card, time: time });
      var link = card.querySelector('.article-card-link');
      if (link && !link._schedBound) {
        link._schedBound = true;
        link.addEventListener('click', function (event) {
          if (Date.now() < time) {
            event.preventDefault();
            var bar = card.querySelector('[data-card-timer]');
            var note = card.querySelector('[data-timer-note]');
            if (note) note.hidden = false;
            if (bar) {
              bar.classList.remove('is-nudged');
              setTimeout(function () { bar.classList.add('is-nudged'); }, 15);
            }
          }
        });
      }
    });
    syncCardTimers();
  }

  function render(page, force) {
    var topic = selectedTopic();
    select.value = topic;
    visibleCards = cards.filter(function (card) { return matchesTopic(card, topic); });
    var total = totalPages();
    page = Math.min(Math.max(1, Number(page) || 1), total);
    if (!force && page === current) return;
    current = page;

    cards.forEach(function (card) { card.hidden = true; });
    visibleCards.forEach(function (card, index) { card.hidden = !(index >= (page - 1) * PER_PAGE && index < page * PER_PAGE); });
    status.textContent = visibleCards.length ? bn(visibleCards.length) + 'টি প্রবন্ধ পাওয়া গেছে' : 'এই বিষয়ে এখন কোনো প্রবন্ধ পাওয়া যায়নি।';
    if (visibleCards.length <= PER_PAGE) {
      if (pager) pager.hidden = true;
      return;
    }

    if (!pager) {
      pager = document.createElement('nav');
      pager.className = 'pager';
      pager.setAttribute('aria-label', 'প্রবন্ধের পৃষ্ঠা');
      grid.parentNode.insertBefore(pager, grid.nextSibling);
    }
    pager.hidden = false;
    pager.replaceChildren();
    for (var n = 1; n <= total; n++) {
      if (n > 1) {
        var separator = document.createElement('span');
        separator.className = 'pager-sep';
        separator.setAttribute('aria-hidden', 'true');
        separator.textContent = '|';
        pager.appendChild(separator);
      }
      var anchor = document.createElement('a');
      anchor.className = 'pager-num';
      anchor.href = pageUrl(n, topic);
      anchor.textContent = bn(n);
      anchor.setAttribute('aria-label', 'পৃষ্ঠা ' + bn(n));
      anchor.setAttribute('data-p', n);
      if (n === page) anchor.setAttribute('aria-current', 'page');
      anchor.addEventListener('click', function (event) {
        var requestedPage = +this.getAttribute('data-p');
        if (!requestedPage || event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        go(requestedPage);
      });
      pager.appendChild(anchor);
    }

    var live = document.getElementById('ap-live');
    if (!live) {
      live = document.createElement('p');
      live.id = 'ap-live';
      live.className = 'sr-only';
      live.setAttribute('role', 'status');
      live.setAttribute('aria-live', 'polite');
      pager.parentNode.insertBefore(live, pager);
    }
    var count = page === total ? visibleCards.length - (total - 1) * PER_PAGE : PER_PAGE;
    live.textContent = 'পৃষ্ঠা ' + bn(page) + ' / ' + bn(total) + ' — ' + bn(count) + 'টি প্রবন্ধ';
  }

  function go(page) {
    render(page, true);
    try {
      var url = pageUrl(page, selectedTopic());
      history.pushState({ page: page }, '', url);
    } catch (error) {}
    if (grid.scrollIntoView) grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function refreshAfterInsert() {
    collectCards();
    current = 0;
    render(pageFromUrl(), true);
  }

  window.addEventListener('popstate', function () { render(pageFromUrl(), true); });
  window.addEventListener('ead:article-list-updated', refreshAfterInsert);
  collectCards();
  render(pageFromUrl(), true);
})();
