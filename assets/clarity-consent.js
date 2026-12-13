/* Clarity on public pages. Respect existing opt-outs and never invent consent. */
(function () {
  'use strict';
  if (window.__eadClarityConsentReady) return;
  window.__eadClarityConsentReady = true;
  var KEY = 'ead.clarity.consent.v1';
  var path = location.pathname.toLowerCase();
  var privatePage = /(?:^|\/)(?:admin(?:\.html|\/|$)|cloudflare-admin(?:\/|$)|ask\.html|suggestions\.html|submit-writing\.html|answers\.html|contact\.html|own-writing\.html)/.test(path);
  if (/(?:^|\/)(?:admin(?:\.html|\/|$)|cloudflare-admin(?:\/|$))/.test(path)) return;
  var eligible = !privatePage && !location.search && !location.hash;
  var started = false;
  function choice() {
    // If storage is unavailable, do not start analytics: a prior opt-out
    // cannot be read or reliably saved.
    try { return localStorage.getItem(KEY) || ''; } catch (_) { return 'deny'; }
  }
  function clearCookies() {
    ['_clck', '_clsk'].forEach(function (name) {
      ['/', '/ead', '/ead/'].forEach(function (path) {
        var cookie = name + '=; Max-Age=0; Path=' + path + '; SameSite=Lax';
        try { document.cookie = cookie; document.cookie = cookie + '; Domain=' + location.hostname; } catch (_) {}
      });
    });
  }
  function start() {
    if (!eligible || started || choice() === 'deny') return;
    started = true;
    window.clarity = window.clarity || function () { (window.clarity.q = window.clarity.q || []).push(arguments); };
    // No granted consent signal is sent on behalf of a visitor. Clarity's
    // regional and project-level consent settings still apply.
    var script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.clarity.ms/tag/zsi0uqi5s6';
    (document.head || document.documentElement).appendChild(script);
  }
  function init() {
    var footer = document.querySelector('footer .fgrid ul') || document.querySelector('footer');
    if (footer) {
      var holder = footer.tagName === 'UL' ? document.createElement('li') : document.createElement('div');
      var button = document.createElement('button');
      button.type = 'button'; button.className = 'ead-analytics-settings';
      button.style.cssText = 'cursor:pointer;font:inherit;padding:4px 0;border:0;background:transparent;color:inherit;text-decoration:underline;text-align:left';
      button.textContent = choice() === 'deny' ? 'সাইট বিশ্লেষণ চালু করুন' : 'সাইট বিশ্লেষণ বন্ধ করুন';
      var status = document.createElement('span'); status.setAttribute('role', 'status');
      button.addEventListener('click', function () {
        var next = choice() === 'deny' ? 'allow' : 'deny';
        try {
          localStorage.setItem(KEY, next);
          if (localStorage.getItem(KEY) !== next) throw new Error('storage');
        } catch (_) { status.textContent = ' পছন্দ সংরক্ষণ করা যায়নি।'; return; }
        if (next === 'deny') {
          clearCookies();
          if (started && typeof window.clarity === 'function') window.clarity('consentv2', { analytics_Storage: 'denied', ad_Storage: 'denied' });
        }
        // The active tag must be unloaded after an opt-out.
        location.reload();
      });
      holder.append(button, status); footer.appendChild(holder);
    }
    start();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
