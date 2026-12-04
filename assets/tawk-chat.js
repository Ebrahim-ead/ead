/* tawk.to live-chat bootstrap. The widget is loaded asynchronously so it does not block the page. */
(function () {
  "use strict";

  if (window.__eadTawkWidgetStarted) return;
  window.__eadTawkWidgetStarted = true;

  window.Tawk_API = window.Tawk_API || {};
  window.Tawk_LoadStart = new Date();

  var s1 = document.createElement("script");
  var s0 = document.getElementsByTagName("script")[0];
  s1.async = true;
  s1.src = "https://embed.tawk.to/6b131585a00da33cffcaf91e/1k918o548";
  s1.charset = "UTF-8";
  s1.setAttribute("crossorigin", "*");

  if (s0 && s0.parentNode) {
    s0.parentNode.insertBefore(s1, s0);
  } else if (document.head) {
    document.head.appendChild(s1);
  }
})();
