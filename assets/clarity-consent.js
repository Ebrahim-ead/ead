/* Microsoft Clarity: load only after an explicit analytics choice. */
(function () {
  'use strict';
  if (window.__eadClarityConsentReady) return;
  window.__eadClarityConsentReady = true;
  var KEY = 'ead.clarity.consent.v1';
  var PROJECT = 'zsi0uqi5s6';
  var path = location.pathname.toLowerCase();
  var privatePage = /(?:^|\/)(?:admin(?:\.html|\/|$)|cloudflare-admin(?:\/|$)|ask\.html|suggestions\.html|submit-writing\.html|answers\.html|contact\.html|own-writing\.html)/.test(path);
  // Avoid sending a potentially sensitive entry URL to a third party.
  var eligible = !privatePage && !location.search && !location.hash;
  if (/(?:^|\/)(?:admin(?:\.html|\/|$)|cloudflare-admin(?:\/|$))/.test(path)) return;
  var started = false;
  var banner;
  function getChoice() {
    try { var v = localStorage.getItem(KEY); return v === 'allow' || v === 'deny' ? v : ''; }
    catch (_) { return ''; }
  }
  function setChoice(value) {
    try { localStorage.setItem(KEY, value); return localStorage.getItem(KEY) === value; }
    catch (_) { return false; }
  }
  function clearAnalyticsCookies() {
    // These first-party cookies can exist from an earlier consent on another
    // page, including when the current page deliberately excludes Clarity.
    ['_clck', '_clsk'].forEach(function (name) {
      ['/', '/ead', '/ead/'].forEach(function (path) {
        var expired = name + '=; Max-Age=0; Path=' + path + '; SameSite=Lax';
        try {
          document.cookie = expired;
          document.cookie = expired + '; Domain=' + location.hostname;
        } catch (_) { /* Some browsers block cookie access. */ }
      });
    });
  }
  function start() {
    if (!eligible || started || getChoice() !== 'allow') return;
    started = true;
    // Strictly mask visible DOM content, including dynamically added forms and comments.
    // Clarity can still receive page URLs and interaction metadata.
    document.body.setAttribute('data-clarity-mask', 'true');
    window.clarity = window.clarity || function () { (window.clarity.q = window.clarity.q || []).push(arguments); };
    window.clarity('consentv2', { analytics_Storage: 'granted', ad_Storage: 'denied' });
    var script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.clarity.ms/tag/' + PROJECT;
    (document.head || document.documentElement).appendChild(script);
  }
  function styles() {
    if (document.getElementById('ead-analytics-style')) return;
    var style = document.createElement('style');
    style.id = 'ead-analytics-style';
    style.textContent = '.ead-analytics{position:relative;z-index:30;padding:12px 16px;background:#10252b;color:#fff;border-bottom:1px solid #bc9b55;font:15px/1.6 system-ui,sans-serif}.ead-analytics-inner{max-width:1150px;margin:auto;display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}.ead-analytics p{margin:0;flex:1 1 320px}.ead-analytics a{color:#ffe7a6;text-decoration:underline}.ead-analytics-actions{display:flex;gap:8px;flex-wrap:wrap}.ead-analytics button,.ead-analytics-settings{cursor:pointer;font:inherit}.ead-analytics button{min-height:44px;padding:8px 16px;border:1px solid #f3cf7b;border-radius:8px;background:transparent;color:#fff}.ead-analytics button[data-choice="allow"]{background:#ffe2a0;color:#122329;font-weight:700}.ead-analytics-settings{padding:4px 0;border:0;background:transparent;color:inherit;text-decoration:underline;text-align:left}.ead-analytics-error{flex-basis:100%;color:#ffe2a0}';
    document.head.appendChild(style);
  }
  function showBanner() {
    if (banner) { banner.hidden = false; return; }
    styles();
    banner = document.createElement('section');
    banner.className = 'ead-analytics';
    banner.setAttribute('aria-label', 'বিশ্লেষণ সংক্রান্ত পছন্দ');
    var inner = document.createElement('div'); inner.className = 'ead-analytics-inner';
    var text = document.createElement('p');
    text.appendChild(document.createTextNode('সাইট উন্নয়নে Microsoft Clarity পৃষ্ঠা ও ব্যবহার-সংক্রান্ত তথ্য সংগ্রহ করতে পারে। আপনি কি বিশ্লেষণের কুকি অনুমতি দেবেন? '));
    var policy = document.createElement('a'); policy.href = '/ead/policy.html#privacy'; policy.textContent = 'বিস্তারিত'; text.appendChild(policy);
    var actions = document.createElement('div'); actions.className = 'ead-analytics-actions';
    var deny = document.createElement('button'); deny.type = 'button'; deny.dataset.choice = 'deny'; deny.textContent = 'না, ধন্যবাদ';
    var allow = document.createElement('button'); allow.type = 'button'; allow.dataset.choice = 'allow'; allow.textContent = 'অনুমতি দিন';
    var error = document.createElement('div'); error.className = 'ead-analytics-error'; error.setAttribute('role', 'status');
    function choose(value) {
      if (!setChoice(value)) { error.textContent = 'আপনার পছন্দ সংরক্ষণ করা যায়নি। ব্রাউজার স্টোরেজ চালু করে আবার চেষ্টা করুন।'; return; }
      banner.hidden = true;
      if (value === 'allow') start();
      else {
        clearAnalyticsCookies();
        if (started && typeof window.clarity === 'function') {
          window.clarity('consentv2', { analytics_Storage: 'denied', ad_Storage: 'denied' });
          // Stop the active script as well as signalling withdrawal; the saved
          // denial prevents loading it again on the reloaded page.
          location.reload();
        }
      }
    }
    deny.addEventListener('click', function () { choose('deny'); });
    allow.addEventListener('click', function () { choose('allow'); });
    actions.append(deny, allow); inner.append(text, actions, error); banner.appendChild(inner);
    document.body.insertBefore(banner, document.body.firstChild);
  }
  function init() {
    styles();
    var footer = document.querySelector('footer .fgrid ul') || document.querySelector('footer');
    if (footer) {
      var holder = footer.tagName === 'UL' ? document.createElement('li') : document.createElement('div');
      var button = document.createElement('button'); button.type = 'button'; button.className = 'ead-analytics-settings';
      button.textContent = 'বিশ্লেষণ কুকি পছন্দ';
      button.addEventListener('click', function () {
        showBanner();
        if (typeof banner.scrollIntoView === 'function') banner.scrollIntoView({ block: 'start' });
        var first = banner.querySelector('button');
        if (first) first.focus();
      });
      holder.appendChild(button); footer.appendChild(holder);
    }
    if (getChoice() === 'allow') start();
    else if (eligible && getChoice() !== 'deny') showBanner();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
