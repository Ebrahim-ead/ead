(function () {
  'use strict';
  var API = 'https://ead-content-admin.www-mdrazu55555.workers.dev/api/public/answers';
  var list = document.getElementById('answers-list');
  var status = document.getElementById('answers-status');
  var empty = document.getElementById('answers-empty');
  if (!list || !status || !empty) return;

  function element(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function dateLabel(value) {
    if (!value) return '';
    var date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('bn-BD', { dateStyle: 'medium' }).format(date);
  }

  async function load() {
    status.textContent = 'উত্তর লোড হচ্ছে…';
    try {
      var response = await fetch(API, {
        method: 'GET', mode: 'cors', credentials: 'omit', cache: 'no-store',
        headers: { Accept: 'application/json' }
      });
      var data = await response.json().catch(function () { return {}; });
      if (!response.ok) throw new Error(data.error || 'প্রকাশিত উত্তর লোড করা যায়নি।');
      var answers = Array.isArray(data.answers) ? data.answers : [];
      list.replaceChildren();
      answers.forEach(function (item) {
        if (!item || typeof item.question !== 'string' || typeof item.answer !== 'string' || !item.answer.trim()) return;
        var card = element('article', 'answer-card');
        if (item.topic) card.appendChild(element('span', 'answer-card-topic', item.topic));
        card.appendChild(element('h2', '', 'প্রশ্ন: ' + item.question));
        card.appendChild(element('div', 'answer-card-answer', item.answer));
        var date = dateLabel(item.publishedAt);
        if (date) card.appendChild(element('p', 'answer-card-date', 'প্রকাশিত: ' + date));
        list.appendChild(card);
      });
      empty.hidden = list.childElementCount !== 0;
      status.textContent = list.childElementCount ? `${list.childElementCount.toLocaleString('bn-BD')}টি অনুমোদিত উত্তর` : '';
    } catch (error) {
      list.replaceChildren();
      empty.hidden = true;
      status.textContent = 'উত্তর লোড করা যাচ্ছে না। ইন্টারনেট সংযোগ পরীক্ষা করুন। ';
      var retry = element('button', 'load-retry', 'আবার চেষ্টা করুন');
      retry.type = 'button';
      retry.addEventListener('click', function () { retry.disabled = true; load(); });
      status.appendChild(retry);
    }
  }

  load();
})();
