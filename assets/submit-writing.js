(function () {
  'use strict';

  var API = 'https://ead-content-admin.www-mdrazu55555.workers.dev/api/public/submissions';
  var form = document.getElementById('reader-submission-form');
  if (!form) return;
  var button = document.getElementById('submission-submit');
  var status = document.getElementById('submission-status');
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

  var bn = new Intl.NumberFormat('bn-BD');

  function setStatus(message, tone) {
    status.textContent = message || '';
    if (tone) status.dataset.tone = tone;
    else delete status.dataset.tone;
  }

  function updateCounts() {
    ['excerpt', 'body'].forEach(function (name) {
      var field = form.elements.namedItem(name);
      var counter = document.querySelector('[data-count-for="' + name + '"]');
      if (field && counter) counter.textContent = bn.format(field.value.length) + ' / ' + bn.format(field.maxLength);
    });
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setStatus('', '');
    if (!validateFields()) return;

    var data = new FormData(form);
    var payload = {
      authorName: String(data.get('authorName') || '').trim(),
      contact: String(data.get('contact') || '').trim(),
      title: String(data.get('title') || '').trim(),
      category: String(data.get('category') || '').trim(),
      excerpt: String(data.get('excerpt') || '').trim(),
      body: String(data.get('body') || '').trim(),
      sources: String(data.get('sources') || '').trim(),
      publicationConsent: form.elements.namedItem('publicationConsent').checked,
      honeypot: String(data.get('honeypot') || '').trim()
    };

    busy = true;
    button.disabled = true;
    button.textContent = 'জমা দেওয়া হচ্ছে…';
    setStatus('নিরাপদ সংযোগে Admin inbox-এ পাঠানো হচ্ছে…', 'info');
    try {
      var response = await fetch(API, {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      var result = await response.json().catch(function () { return {}; });
      if (!response.ok) throw new Error(result.error || 'লেখাটি জমা দেওয়া যায়নি। পরে আবার চেষ্টা করুন।');
      form.reset();
      updateCounts();
      setStatus(result.message || 'লেখাটি Admin-এর পর্যালোচনার জন্য জমা হয়েছে। অনুমোদনের আগে এটি প্রকাশিত হবে না।', 'success');
    } catch (error) {
      setStatus(error && error.message && error.message !== 'Failed to fetch' ? error.message : 'সংযোগে সমস্যা হয়েছে। ইন্টারনেট পরীক্ষা করে আবার চেষ্টা করুন। আপনার লেখা এই পাতায় থাকবে।', 'error');
    } finally {
      busy = false;
      button.disabled = false;
      button.textContent = 'পর্যালোচনার জন্য জমা দিন';
    }
  }

  form.addEventListener('submit', submit);
  form.addEventListener('input', updateCounts);
  updateCounts();
  button.disabled = false;
})();
