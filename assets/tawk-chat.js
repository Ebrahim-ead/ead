/* Load tawk.to's own default widget automatically, without a custom launcher. */
(function () {
  "use strict";
  if (window.__eadTawkWidgetStarted) return;
  window.__eadTawkWidgetStarted = true;
  window.Tawk_API = window.Tawk_API || {};
  window.Tawk_LoadStart = new Date();

  // Preserve meaningful page titles when the widget displays its unread-message title.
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

  var s1 = document.createElement("script");
  var s0 = document.getElementsByTagName("script")[0];
  s1.async = true;
  s1.src = "https://embed.tawk.to/6b131585a00da33cffcaf91e/1k918o548";
  s1.charset = "UTF-8";
  s1.setAttribute("crossorigin", "*");
  if (s0 && s0.parentNode) s0.parentNode.insertBefore(s1, s0);
  else if (document.head) document.head.appendChild(s1);
})();
