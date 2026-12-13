(function () {
  'use strict';

  var API = 'https://ead-content-admin.www-mdrazu55555.workers.dev/api/public';
  var SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

  function element(tag, className, value) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined && value !== null) node.textContent = String(value);
    return node;
  }

  function dateLabel(value) {
    if (!value) return '';
    var date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('bn-BD', { dateStyle: 'medium' }).format(date);
  }

  function makeSection(slug) {
    var section = element('section', 'article-feedback-section');
    section.setAttribute('data-clarity-mask', 'true');
    section.dataset.articleFeedback = '1';
    section.dataset.articleSlug = slug;
    var wrap = element('div', 'wrap');
    var panel = element('div', 'article-feedback-shell');
    var heading = element('header', 'article-feedback-heading');
    heading.appendChild(element('span', 'article-feedback-kicker', 'পাঠকের অংশগ্রহণ'));
    heading.appendChild(element('h2', '', 'মন্তব্য ও আলোচনা'));
    heading.appendChild(element('p', '', 'শুধু অনুমোদিত মন্তব্যই এই প্রবন্ধে প্রকাশিত হবে। অনুগ্রহ করে প্রাসঙ্গিক ও শালীন আলোচনা লিখুন।'));

    var list = element('div', 'article-comment-list');
    list.dataset.commentList = '1';
    var listStatus = element('p', 'article-comment-status', 'অনুমোদিত মন্তব্য লোড হচ্ছে…');
    listStatus.dataset.commentListStatus = '1';

    var form = element('form', 'article-comment-form');
    form.dataset.commentForm = '1';
    form.noValidate = true;
    form.appendChild(element('h3', '', 'আপনার মন্তব্য লিখুন'));
    form.appendChild(element('p', '', 'নাম ও মন্তব্য Admin অনুমোদনের জন্য জমা হবে; অনুমোদনের আগে তা public নয়।'));

    var nameLabel = element('label', '', 'নাম');
    nameLabel.htmlFor = 'article-comment-name-' + slug;
    var name = element('input');
    name.id = nameLabel.htmlFor;
    name.name = 'name';
    name.type = 'text';
    name.required = true;
    name.maxLength = 80;
    name.autocomplete = 'name';
    name.placeholder = 'নাম বা ছদ্মনাম';
    name.dataset.commentName = '1';
    nameLabel.appendChild(name);

    var bodyLabel = element('label', '', 'মন্তব্য');
    bodyLabel.htmlFor = 'article-comment-body-' + slug;
    var body = element('textarea');
    body.id = bodyLabel.htmlFor;
    body.name = 'comment';
    body.required = true;
    body.maxLength = 2000;
    body.rows = 5;
    body.placeholder = 'প্রবন্ধটি নিয়ে আপনার মতামত লিখুন…';
    body.dataset.commentBody = '1';
    bodyLabel.appendChild(body);

    var trap = element('input', 'article-feedback-honeypot');
    trap.type = 'text';
    trap.name = 'website';
    trap.tabIndex = -1;
    trap.autocomplete = 'off';
    trap.setAttribute('aria-hidden', 'true');
    trap.dataset.commentHoneypot = '1';

    var submit = element('button', 'article-comment-submit', 'মন্তব্য জমা দিন');
    submit.type = 'submit';
    var submitStatus = element('p', 'article-comment-submit-status');
    submitStatus.dataset.commentSubmitStatus = '1';
    submitStatus.setAttribute('role', 'status');
    submitStatus.setAttribute('aria-live', 'polite');

    form.append(nameLabel, bodyLabel, trap, submit, submitStatus);
    panel.append(heading, list, listStatus, form);
    wrap.appendChild(panel);
    section.appendChild(wrap);
    section._feedbackParts = { list: list, listStatus: listStatus, form: form, name: name, body: body, trap: trap, submit: submit, submitStatus: submitStatus };
    return section;
  }

  async function fetchComments(slug, parts) {
    parts.listStatus.textContent = 'অনুমোদিত মন্তব্য লোড হচ্ছে…';
    try {
      var response = await fetch(API + '/comments?slug=' + encodeURIComponent(slug), {
        method: 'GET', mode: 'cors', credentials: 'omit', cache: 'no-store',
        headers: { Accept: 'application/json' }
      });
      var data = await response.json().catch(function () { return {}; });
      if (!response.ok) throw new Error(data.error || 'মন্তব্য লোড করা যায়নি।');
      var comments = Array.isArray(data.comments) ? data.comments : [];
      parts.list.replaceChildren();
      if (!comments.length) {
        parts.listStatus.textContent = 'এখনো কোনো অনুমোদিত মন্তব্য নেই। প্রথম মন্তব্যটি আপনি করতে পারেন।';
        return;
      }
      parts.listStatus.textContent = '';
      comments.forEach(function (comment) {
        var card = element('article', 'article-comment');
        var header = element('div', 'article-comment-head');
        header.appendChild(element('span', '', comment.name || 'পাঠক'));
        var date = dateLabel(comment.createdAt);
        if (date) header.appendChild(element('time', 'article-comment-date', date));
        card.append(header, element('p', 'article-comment-body', comment.body || ''));
        parts.list.appendChild(card);
      });
    } catch (error) {
      parts.list.replaceChildren();
      parts.listStatus.textContent = error.message || 'মন্তব্য এই মুহূর্তে লোড করা যাচ্ছে না।';
    }
  }

  function hydrate(section, slug) {
    if (section.dataset.feedbackHydrated === 'true') return;
    section.dataset.feedbackHydrated = 'true';
    var content = makeSection(slug);
    var parts = content._feedbackParts;
    section.replaceChildren.apply(section, Array.from(content.childNodes));
    section.setAttribute('data-clarity-mask', 'true');
    section.dataset.articleFeedback = '1';
    section.dataset.articleSlug = slug;
    fetchComments(slug, parts);

    parts.form.addEventListener('submit', async function (event) {
      event.preventDefault();
      parts.submitStatus.textContent = '';
      if (!parts.name.value.trim()) {
        parts.submitStatus.textContent = 'অনুগ্রহ করে নাম বা ছদ্মনাম লিখুন।';
        parts.name.focus();
        return;
      }
      if (parts.body.value.trim().length < 2) {
        parts.submitStatus.textContent = 'অনুগ্রহ করে অন্তত দুই অক্ষরের মন্তব্য লিখুন।';
        parts.body.focus();
        return;
      }
      parts.submit.disabled = true;
      parts.submit.textContent = 'জমা হচ্ছে…';
      try {
        var response = await fetch(API + '/comments', {
          method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({
            slug: slug,
            name: parts.name.value.trim(),
            body: parts.body.value.trim(),
            honeypot: parts.trap.value
          })
        });
        var data = await response.json().catch(function () { return {}; });
        if (!response.ok || !(data && data.ok)) throw new Error(data.error || 'মন্তব্য জমা দেওয়া যায়নি।');
        parts.submitStatus.textContent = data.message || 'ধন্যবাদ—অনুমোদনের পর মন্তব্য প্রকাশিত হবে।';
        parts.body.value = '';
        parts.trap.value = '';
        await fetchComments(slug, parts);
      } catch (error) {
        parts.submitStatus.textContent = error.message || 'মন্তব্য জমা দেওয়া যায়নি; পরে আবার চেষ্টা করুন।';
      } finally {
        parts.submit.disabled = false;
        parts.submit.textContent = 'মন্তব্য জমা দিন';
      }
    });
  }

  function staticSection(slug) {
    var found = document.querySelector('[data-article-feedback][data-article-slug="' + slug + '"]');
    if (found) return found;
    var main = document.querySelector('main#main-content');
    if (!main) return null;
    var section = makeSection(slug);
    var body = main.querySelector('.article-content-section');
    if (body && body.parentNode) body.parentNode.insertBefore(section, body.nextSibling);
    else main.appendChild(section);
    return section;
  }

  function canShowScheduledArticle() {
    var meta = document.querySelector('meta[name="ead:publish-at"]');
    return !meta || document.documentElement.classList.contains('is-published');
  }

  function mountStatic() {
    var pathname = window.location.pathname.split('/').pop() || '';
    var slug = pathname.replace(/\.html$/i, '').toLowerCase();
    if (!SLUG_RE.test(slug) || !document.querySelector('main#main-content .article-content-section')) return;
    var section = staticSection(slug);
    if (!section) return;
    if (!canShowScheduledArticle()) {
      section.hidden = true;
      return;
    }
    section.hidden = false;
    hydrate(section, slug);
  }

  function mountDynamic() {
    var root = document.getElementById('own-writing-article');
    if (!root || root.dataset.contentKind !== 'article') return;
    var slug = new URLSearchParams(window.location.search).get('slug') || '';
    if (!SLUG_RE.test(slug)) return;
    var section = root.querySelector('[data-article-feedback]');
    if (!section) {
      section = makeSection(slug);
      var end = root.querySelector('.article-end-section');
      if (end) root.insertBefore(section, end);
      else root.appendChild(section);
    }
    hydrate(section, slug);
  }

  function start() {
    mountStatic();
    var htmlObserver = new MutationObserver(function () {
      if (canShowScheduledArticle()) {
        mountStatic();
        htmlObserver.disconnect();
      }
    });
    var publishMeta = document.querySelector('meta[name="ead:publish-at"]');
    if (publishMeta && !canShowScheduledArticle()) htmlObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    var root = document.getElementById('own-writing-article');
    if (root) {
      var articleObserver = new MutationObserver(mountDynamic);
      articleObserver.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-content-kind'] });
      mountDynamic();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
