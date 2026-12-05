(function () {
  "use strict";

  var form = document.getElementById("suggestion-form");
  var button = document.getElementById("suggestion-submit");
  var status = document.getElementById("suggestion-status");
  if (!form || !button || !status) return;

  var API = "https://ead-content-admin.www-mdrazu55555.workers.dev/api/public/suggestions";
  var busy = false;

  function setStatus(message, tone) {
    status.textContent = message || "";
    if (tone) status.dataset.tone = tone;
    else delete status.dataset.tone;
  }

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (busy) return;
    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }

    var payload = {
      kind: form.elements.namedItem("kind").value,
      name: form.elements.namedItem("name").value.trim(),
      contact: form.elements.namedItem("contact").value.trim(),
      body: form.elements.namedItem("body").value.trim(),
      honeypot: form.elements.namedItem("honeypot").value,
    };
    var originalLabel = button.textContent;
    busy = true;
    button.disabled = true;
    button.textContent = "পাঠানো হচ্ছে…";
    setStatus("আপনার বার্তাটি ব্যক্তিগত ইনবক্সে পাঠানো হচ্ছে…", "info");

    try {
      var response = await window.fetch(API, {
        method: "POST",
        mode: "cors",
        credentials: "omit",
        cache: "no-store",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify(payload),
      });
      var data = await response.json().catch(function () { return {}; });
      if (!response.ok || !data || data.ok !== true) {
        throw new Error(data && data.error ? data.error : "বার্তাটি জমা হয়নি। পরে আবার চেষ্টা করুন।");
      }
      form.reset();
      setStatus("ধন্যবাদ—আপনার বার্তাটি ব্যক্তিগত Admin ইনবক্সে জমা হয়েছে। এটি public সাইটে প্রকাশ হবে না।", "success");
    } catch (error) {
      setStatus(error && error.message && error.message !== "Failed to fetch"
        ? error.message
        : "সংযোগ করা যায়নি। ইন্টারনেট পরীক্ষা করে আবার চেষ্টা করুন। আপনার লেখা এই পাতায় থাকবে।", "error");
    } finally {
      busy = false;
      button.disabled = false;
      button.textContent = originalLabel;
    }
  });
})();
