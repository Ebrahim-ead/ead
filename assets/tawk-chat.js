/* Load chat only on request: the floating widget must not cover page controls. */
(function () {
  "use strict";
  if (window.__eadTawkWidgetStarted) return;
  window.__eadTawkWidgetStarted = true;

  function installLauncher() {
    var footer = document.querySelector('footer .footer-contact') || document.querySelector('footer .fgrid > div:first-child');
    if (!footer) return;
    var wrap = document.createElement('div');
    wrap.className = 'chat-launcher';
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'chat-launcher-button';
    button.textContent = 'লাইভ চ্যাট খুলুন';
    var status = document.createElement('span');
    status.className = 'chat-launcher-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    wrap.appendChild(button); wrap.appendChild(status); footer.appendChild(wrap);

    var loading = false, loaded = false, timer;
    window.Tawk_API = window.Tawk_API || {};
    var api = window.Tawk_API;
    var originalTitle = document.title;
    var titleNode = document.querySelector('title');
    if (titleNode && window.MutationObserver) {
      new MutationObserver(function () {
        var next = document.title;
        if (/^\(?\d+\)?\s+(?:new\s+)?messages?$/i.test(next.trim())) {
          if (next !== originalTitle) document.title = originalTitle;
        } else originalTitle = next;
      }).observe(titleNode, { childList: true, subtree: true, characterData: true });
    }
    function showChat() {
      status.textContent = '';
      try { api.showWidget(); api.maximize(); }
      catch (e) { status.textContent = 'চ্যাট খোলা যায়নি। যোগাযোগ পাতার অন্য মাধ্যম ব্যবহার করুন।'; }
    }
    api.onLoad = function () {
      clearTimeout(timer); loading = false; loaded = true; button.disabled = false;
      button.textContent = 'লাইভ চ্যাট খুলুন'; showChat();
    };
    api.onChatMinimized = function () { if (typeof api.hideWidget === 'function') api.hideWidget(); };
    button.addEventListener('click', function () {
      if (loaded) { showChat(); return; }
      if (loading) return;
      loading = true; button.disabled = true; button.textContent = 'চ্যাট খুলছে…';
      status.textContent = '';
      window.Tawk_LoadStart = new Date();
      var s1 = document.createElement("script");
      var s0 = document.getElementsByTagName("script")[0];
      s1.async = true;
      s1.src = "https://embed.tawk.to/6b131585a00da33cffcaf91e/1k918o548";
      s1.charset = "UTF-8";
      s1.setAttribute("crossorigin", "*");
      s1.onerror = function () {
        clearTimeout(timer); loading = false; button.disabled = false; button.textContent = 'আবার চ্যাট খুলুন';
        status.textContent = 'চ্যাট লোড হয়নি। আবার চেষ্টা করুন বা যোগাযোগ পাতার অন্য মাধ্যম ব্যবহার করুন।';
        s1.remove();
      };
      timer = setTimeout(function () {
        if (!loaded) { button.disabled = false; button.textContent = 'চ্যাট খুলছে…'; status.textContent = 'চ্যাট খুলতে দেরি হচ্ছে। চাইলে যোগাযোগ পাতার অন্য মাধ্যম ব্যবহার করুন।'; }
      }, 12000);
      if (s0 && s0.parentNode) s0.parentNode.insertBefore(s1, s0);
      else if (document.head) document.head.appendChild(s1);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installLauncher, { once: true });
  else installLauncher();
})();
