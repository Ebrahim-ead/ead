(function () {
  "use strict";

  var form = document.getElementById("suggestion-form");
  var button = document.getElementById("suggestion-submit");
  var status = document.getElementById("suggestion-status");
  if (!form || !button || !status) return;

  var API = "https://ead-content-admin.www-mdrazu55555.workers.dev/api/public/suggestions";
  var busy = false;

  function validateFields() {
    var first = null;
    Array.prototype.forEach.call(form.querySelectorAll('[required]'), function (field) {
      var msg = '';
      var value = field.value.trim();
      if (field.type === 'checkbox' ? !field.checked : !value) msg = field.type === 'checkbox' ? 'সম্মতি দিন।' : 'এই ঘরটি পূরণ করুন।';
      else if (field.minLength > 0 && value.length < field.minLength) msg = 'অন্তত ' + new Intl.NumberFormat('bn-BD').format(field.minLength) + ' অক্ষর লিখুন।';
      else if (!field.validity.valid) msg = 'এই ঘরের তথ্য পরীক্ষা করুন।';
      var id = field.id + '-error';
      var error = document.getElementById(id);
      if (msg) {
        if (!error) {
          error = document.createElement('span'); error.id = id; error.className = 'field-error';
          (field.type === 'checkbox' ? field.parentNode : field).insertAdjacentElement('afterend', error);
        }
        error.textContent = msg;
        field.setAttribute('aria-invalid', 'true');
        var descriptions = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
        if (descriptions.indexOf(id) < 0) descriptions.push(id);
        field.setAttribute('aria-describedby', descriptions.join(' '));
        if (!first) first = field;
      } else {
        if (error) error.remove();
        field.removeAttribute('aria-invalid');
        var ids = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(function (entry) { return entry && entry !== id; });
        if (ids.length) field.setAttribute('aria-describedby', ids.join(' ')); else field.removeAttribute('aria-describedby');
      }
    });
    if (first) { setStatus('চিহ্নিত ঘরগুলো ঠিক করুন।', 'error'); first.focus(); return false; }
    return true;
  }
  form.addEventListener('input', function (event) {
    var field = event.target;
    if (!field.hasAttribute('aria-invalid')) return;
    var error = document.getElementById(field.id + '-error');
    if (error) error.remove();
    field.removeAttribute('aria-invalid');
    var ids = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(function (id) { return id && id !== field.id + '-error'; });
    if (ids.length) field.setAttribute('aria-describedby', ids.join(' ')); else field.removeAttribute('aria-describedby');
  });


  function setStatus(message, tone) {
    status.textContent = message || "";
    if (tone) status.dataset.tone = tone;
    else delete status.dataset.tone;
  }

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (busy) return;
    if (!validateFields()) return;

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
  button.disabled = false;
})();
