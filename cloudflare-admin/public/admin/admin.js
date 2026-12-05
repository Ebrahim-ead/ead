(() => {
  const API_ORIGIN = (document.documentElement.dataset.apiOrigin || "").replace(/\/+$/, "");
  const API = {
    auth: `${API_ORIGIN}/api/auth`,
    records: `${API_ORIGIN}/api/content/records`,
    deleteContent: `${API_ORIGIN}/api/content/delete`,
    submit: `${API_ORIGIN}/api/content/submit`,
    comments: `${API_ORIGIN}/api/feedback/comments`,
    moderateComment: `${API_ORIGIN}/api/feedback/comments/moderate`,
    questions: `${API_ORIGIN}/api/feedback/questions`,
    moderateQuestion: `${API_ORIGIN}/api/feedback/questions/moderate`,
    submissions: `${API_ORIGIN}/api/feedback/submissions`,
    moderateSubmission: `${API_ORIGIN}/api/feedback/submissions/moderate`,
    suggestions: `${API_ORIGIN}/api/feedback/suggestions`,
    dismissSuggestion: `${API_ORIGIN}/api/feedback/suggestions/moderate`,
  };
  const loginScreen = document.querySelector("#login-screen");
  const loginForm = document.querySelector("#login-form");
  const loginPassword = document.querySelector("#login-password");
  const loginButton = document.querySelector("#login-submit");
  const loginStatus = document.querySelector("#login-status");
  const adminApp = document.querySelector("#admin-app");
  const sidebar = document.querySelector(".sidebar");
  const navToggle = document.querySelector("#nav-toggle");
  let adminPassword = "";
  let authSession = 0;
  const SITE_ROOT = "https://ebrahim-ead.github.io/ead/";
  const form = document.querySelector("#content-form");
  const formMessage = document.querySelector("#form-message");
  const submitButton = document.querySelector("#submit-button");
  const draftButton = document.querySelector("#save-draft-button");
  const sectionsList = document.querySelector("#sections-list");
  const referencesList = document.querySelector("#references-list");
  const recordsList = document.querySelector("#records-list");
  const recordsEmpty = document.querySelector("#records-empty");
  const searchInput = document.querySelector("#record-search");
  const recordFilter = document.querySelector("#record-filter");
  const submissionSearch = document.querySelector("#submission-search");
  const submissionFilter = document.querySelector("#submission-filter");
  const suggestionFilter = document.querySelector("#suggestion-filter");
  let activeKind = "article";
  let records = [];
  let editingSlug = null;
  let activeView = "overview";
  let recordsUpdatedAt = null;
  let recordsLoading = false;
  let feedbackLoadPromise = null;
  let feedbackLoaded = false;
  let suggestionsLoadPromise = null;
  let suggestionsLoaded = false;
  const deletingRecords = new Set();
  const dismissingSuggestions = new Set();
  let comments = [];
  let questions = [];
  let submissions = [];
  let suggestions = [];
  let busy = false;

  const bn = new Intl.NumberFormat("bn-BD");
  const STATIC_ARTICLE_SLUGS = new Set([
    "universe-infinite", "ithna-ashari-shia-aqeedah", "abu-tahir-al-jannabi", "bible-alcohol",
    "jesus-bible-quran", "bible-science-analysis", "muslim-inventions", "islam-spread-history",
    "quran-compilation-history", "four-pillars-logic", "logic", "quran-science",
    "contingency-argument", "filistin-tarihi", "filistin-dharma-gurutto", "makkah-1979",
  ]);
  const MIN_PASSWORD_LENGTH = 10;
  const MAX_PASSWORD_LENGTH = 20;
  const field = (name) => form.elements.namedItem(name);

  function setMessage(message, type = "info", link = null) {
    formMessage.replaceChildren();
    formMessage.className = `toast is-${type}`;
    const text = document.createElement("span");
    text.textContent = message;
    formMessage.append(text);
    if (link?.url && link?.label) {
      const anchor = document.createElement("a");
      anchor.href = link.url;
      anchor.textContent = link.label;
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      formMessage.append(anchor);
    }
    formMessage.hidden = false;
  }

  function clearMessage() {
    formMessage.hidden = true;
    formMessage.replaceChildren();
  }

  function setEditorHeading(prefix, accent) {
    const heading = document.querySelector("#editor-title");
    const highlight = document.createElement("span");
    highlight.textContent = accent;
    heading.replaceChildren(document.createTextNode(`${prefix} `), highlight);
  }

  function scrollToTop() {
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    window.scrollTo({ top: 0, behavior });
  }

  function setMobileNavigationOpen(open) {
    const expanded = Boolean(open);
    sidebar.classList.toggle("is-nav-open", expanded);
    navToggle.setAttribute("aria-expanded", String(expanded));
    navToggle.setAttribute("aria-label", expanded ? "অ্যাডমিন নেভিগেশন বন্ধ করুন" : "অ্যাডমিন নেভিগেশন খুলুন");
  }

  async function requestJson(url, options = {}) {
    const session = authSession;
    const headers = new Headers(options.headers || {});
    headers.set("Accept", "application/json");
    if (options.body) headers.set("Content-Type", "application/json");
    if (adminPassword) headers.set("X-Ead-Admin-Token", encodeURIComponent(adminPassword));
    const response = await fetch(url, {
      credentials: "omit",
      mode: API_ORIGIN && new URL(API_ORIGIN, window.location.href).origin !== window.location.origin ? "cors" : "same-origin",
      cache: "no-store",
      ...options,
      headers,
    });
    if (session !== authSession) {
      const error = new Error("অ্যাডমিন সেশন শেষ হয়েছে।");
      error.name = "AbortError";
      throw error;
    }
    const type = response.headers.get("Content-Type") || "";
    if (!type.includes("application/json")) {
      const error = new Error(response.status === 404
        ? "API endpoint পাওয়া যায়নি (404)। ead-content-admin-এ Worker runtime deploy আছে কি না দেখুন—শুধু static assets থাকলে লগইন চলবে না।"
        : response.ok
          ? "Worker থেকে API JSON উত্তর আসেনি। Worker runtime ও API URL পরীক্ষা করুন।"
          : `সার্ভার অনুরোধটি গ্রহণ করেনি (${response.status})।`);
      error.status = response.status;
      throw error;
    }
    const data = await response.json();
    if (session !== authSession) {
      const error = new Error("অ্যাডমিন সেশন শেষ হয়েছে।");
      error.name = "AbortError";
      throw error;
    }
    if (!response.ok) {
      const error = new Error(data.error || `অনুরোধ ব্যর্থ হয়েছে (${response.status})।`);
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function friendlyBackendError(error) {
    return typeof error === "string"
      ? error
      : error?.message || "সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।";
  }

  function setConnectionState(state, error = null) {
    const card = document.querySelector("#connection-card");
    if (!card) return;
    card.dataset.state = state;
    const title = document.querySelector("#connection-title");
    const detail = document.querySelector("#connection-detail");
    const updated = document.querySelector("#connection-updated");
    if (state === "connected") {
      title.textContent = "Worker ও D1 সংযোগ ঠিক আছে";
      detail.textContent = "কনটেন্ট লাইব্রেরি Cloudflare D1 থেকে হালনাগাদ হয়েছে। প্রকাশিত লেখা সরাসরি পাঠকের সাইটে দেখায়।";
      const formatter = new Intl.DateTimeFormat("bn-BD", { dateStyle: "medium", timeStyle: "short" });
      updated.textContent = recordsUpdatedAt ? `সর্বশেষ যাচাই: ${formatter.format(recordsUpdatedAt)}` : "সংযোগ সক্রিয়";
      return;
    }
    if (state === "checking") {
      title.textContent = "Worker ও D1 সংযোগ যাচাই হচ্ছে";
      detail.textContent = "কনটেন্ট তালিকা লোড হলে সংযোগের অবস্থা এখানে দেখাবে।";
      updated.textContent = recordsUpdatedAt ? "আবার যাচাই হচ্ছে…" : "এখনো যাচাই হয়নি";
      return;
    }
    title.textContent = "Worker বা D1 সংযোগে সমস্যা হয়েছে";
    detail.textContent = friendlyBackendError(error);
    updated.textContent = recordsUpdatedAt ? "আগের সফল যাচাই দেখানো হচ্ছে" : "সংযোগ সফল হয়নি";
  }

  function showAccessError(error) {
    setConnectionState("error", error);
  }

  function setLoginStatus(message, tone = "") {
    loginStatus.textContent = message || "";
    if (tone) loginStatus.dataset.tone = tone;
    else delete loginStatus.dataset.tone;
  }

  async function signIn(event) {
    event.preventDefault();
    const candidate = loginPassword.value;
    if (!candidate) {
      setLoginStatus("অ্যাডমিন পাসওয়ার্ড লিখুন।", "error");
      loginPassword.focus();
      return;
    }
    if (candidate.length < MIN_PASSWORD_LENGTH || candidate.length > MAX_PASSWORD_LENGTH) {
      setLoginStatus("অ্যাডমিন পাসওয়ার্ড ১০–২০ অক্ষরের হতে হবে।", "error");
      loginPassword.focus();
      return;
    }
    const session = ++authSession;
    adminPassword = candidate;
    loginButton.disabled = true;
    loginForm.classList.remove("is-error");
    setLoginStatus("পরিচয় যাচাই হচ্ছে…", "info");
    try {
      const user = await requestJson(API.auth);
      if (session !== authSession) return;
      const email = user.email || "অ্যাডমিন";
      document.querySelector("#account-email").textContent = email;
      document.querySelector("#account-avatar").textContent = email.charAt(0).toLocaleUpperCase("en-US");
      loginPassword.value = "";
      loginScreen.hidden = true;
      adminApp.hidden = false;
      setLoginStatus("");
      setView("overview");
      try {
        await loadRecords();
      } catch (error) {
        if (session !== authSession) return;
        showAccessError(error);
      }
      if (session !== authSession) return;
      try {
        await loadFeedback();
      } catch (error) {
        if (session !== authSession) return;
        setFeedbackStatus("comments", friendlyBackendError(error), "error");
        setFeedbackStatus("questions", friendlyBackendError(error), "error");
        setFeedbackStatus("submissions", friendlyBackendError(error), "error");
      }
      if (session !== authSession) return;
      try {
        await loadSuggestions();
      } catch (error) {
        if (session !== authSession) return;
        setSuggestionStatus(friendlyBackendError(error), "error");
      }
    } catch (error) {
      if (session !== authSession) return;
      adminPassword = "";
      loginPassword.value = "";
      loginForm.classList.add("is-error");
      const message = error.status === 401
        ? "পাসওয়ার্ড সঠিক নয়। আবার চেষ্টা করুন।"
        : error.status === 403
          ? "এই ওয়েবসাইট থেকে অ্যাডমিন সংযোগ অনুমোদিত নয়।"
          : error.status === 503
            ? "Cloudflare-এ ADMIN_PASSWORD Secret নেই বা সেটি ১০–২০ অক্ষরের নয়।"
            : error.status === 404 || (error.status >= 200 && error.status < 300)
              ? error.message
              : "Worker-এ সংযোগ করা যায়নি—ইন্টারনেট, Worker URL ও Access restriction পরীক্ষা করুন।";
      setLoginStatus(message, "error");
      loginPassword.focus();
    } finally {
      if (session === authSession) loginButton.disabled = false;
    }
  }

  function signOut() {
    authSession++;
    adminPassword = "";
    records = [];
    comments = [];
    questions = [];
    submissions = [];
    suggestions = [];
    feedbackLoaded = false;
    feedbackLoadPromise = null;
    suggestionsLoaded = false;
    suggestionsLoadPromise = null;
    dismissingSuggestions.clear();
    recordsLoading = false;
    editingSlug = null;
    recordsUpdatedAt = null;
    recordsList.replaceChildren();
    document.querySelector("#comments-list").replaceChildren();
    document.querySelector("#questions-list").replaceChildren();
    document.querySelector("#submissions-list").replaceChildren();
    document.querySelector("#suggestions-list").replaceChildren();
    document.querySelector("#comment-pending-count").textContent = "০";
    document.querySelector("#question-pending-count").textContent = "০";
    document.querySelector("#submission-pending-count").textContent = "০";
    document.querySelector("#suggestion-pending-count").textContent = "০";
    document.querySelector("#overview-submission-count").textContent = "০";
    document.querySelector("#comments-status").textContent = "";
    document.querySelector("#questions-status").textContent = "";
    document.querySelector("#submissions-status").textContent = "";
    document.querySelector("#suggestions-status").textContent = "";
    setReviewQueueStatus("লগইন করলে পাঠক-প্রতিক্রিয়ার সারি দেখা যাবে।", "info");
    renderReviewQueue();
    document.querySelector("#overview-records").replaceChildren();
    document.querySelector("#overview-drafts").replaceChildren();
    document.querySelector("#overview-total").textContent = "০";
    document.querySelector("#overview-articles").textContent = "০";
    document.querySelector("#overview-pages").textContent = "০";
    document.querySelector("#overview-draft-count").textContent = "০";
    document.querySelector("#overview-draft-badge").textContent = "০";
    document.querySelector("#records-status").hidden = true;
    document.querySelector("#overview-record-status").hidden = true;
    document.querySelector("#record-count").textContent = "০";
    document.querySelector("#account-email").textContent = "যাচাই হচ্ছে…";
    document.querySelector("#account-avatar").textContent = "E";
    adminApp.hidden = true;
    loginScreen.hidden = false;
    loginButton.disabled = false;
    setEditorHeading("নতুন কনটেন্ট", "তৈরি করুন");
    setForm();
    clearMessage();
    setConnectionState("checking");
    setView("overview");
    loginForm.reset();
    loginForm.classList.remove("is-error");
    setLoginStatus("লগ আউট হয়েছে। আবার প্রবেশ করতে পাসওয়ার্ড দিন।", "info");
    loginPassword.focus();
  }

  function updateKind(kind) {
    activeKind = kind === "page" ? "page" : "article";
    document.querySelectorAll("[data-kind]").forEach((button) => {
      const selected = button.dataset.kind === activeKind;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    document.querySelector("#kind-hint").textContent = activeKind === "article"
      ? "প্রবন্ধটি প্রবন্ধ সংকলনের নিয়মিত তালিকায় যুক্ত হবে।"
      : "সাধারণ পৃষ্ঠা তৈরি হবে; সাইটের প্রধান নেভিগেশনে স্বয়ংক্রিয়ভাবে যোগ হবে না।";
    document.querySelector("#preview-type").textContent = activeKind === "article" ? "প্রবন্ধ" : "সাধারণ পৃষ্ঠা";
    document.querySelector("#submit-button span:last-child").textContent = activeKind === "article"
      ? "এখনই প্রকাশ করুন"
      : "পৃষ্ঠা প্রকাশ করুন";
    updatePreview();
  }

  function renumber(list, selector, prefix) {
    [...list.querySelectorAll(selector)].forEach((card, index) => {
      const number = card.querySelector(".repeat-number");
      if (number) number.textContent = `${prefix} ${bn.format(index + 1)}`;
    });
  }

  function addSection(value = { heading: "", body: "" }) {
    if (sectionsList.children.length >= 16) {
      setMessage("সর্বোচ্চ ১৬টি অধ্যায় যোগ করা যাবে।", "warning");
      return;
    }
    const card = document.querySelector("#section-template").content.firstElementChild.cloneNode(true);
    card.querySelector('[data-field="heading"]').value = value.heading || "";
    card.querySelector('[data-field="body"]').value = value.body || "";
    card.querySelector("[data-remove]").addEventListener("click", () => {
      if (sectionsList.children.length <= 1) {
        setMessage("কমপক্ষে একটি অধ্যায় রাখতে হবে।", "warning");
        return;
      }
      card.remove();
      renumber(sectionsList, ".section-card", "অধ্যায়");
      updatePreview();
    });
    card.addEventListener("input", updatePreview);
    sectionsList.append(card);
    renumber(sectionsList, ".section-card", "অধ্যায়");
    updatePreview();
  }

  function addReference(value = { title: "", url: "" }) {
    if (referencesList.children.length >= 24) {
      setMessage("সর্বোচ্চ ২৪টি তথ্যসূত্র যোগ করা যাবে।", "warning");
      return;
    }
    const card = document.querySelector("#reference-template").content.firstElementChild.cloneNode(true);
    card.querySelector('[data-field="title"]').value = value.title || "";
    card.querySelector('[data-field="url"]').value = value.url || "";
    card.querySelector("[data-remove]").addEventListener("click", () => {
      card.remove();
      renumber(referencesList, ".reference-card", "উৎস");
    });
    referencesList.append(card);
    renumber(referencesList, ".reference-card", "উৎস");
  }

  function getFormData() {
    return {
      kind: activeKind,
      slug: field("slug").value.trim(),
      title: field("title").value.trim(),
      category: field("category").value,
      subtitle: field("subtitle").value.trim(),
      excerpt: field("excerpt").value.trim(),
      introduction: field("introduction").value,
      sections: [...sectionsList.querySelectorAll(".section-card")].map((card) => ({
        heading: card.querySelector('[data-field="heading"]').value.trim(),
        body: card.querySelector('[data-field="body"]').value,
      })),
      conclusion: field("conclusion").value,
      references: [...referencesList.querySelectorAll(".reference-card")].map((card) => ({
        title: card.querySelector('[data-field="title"]').value.trim(),
        url: card.querySelector('[data-field="url"]').value.trim(),
      })),
    };
  }

  function updatePreview() {
    const data = getFormData();
    document.querySelector("#preview-title").textContent = data.title || "আপনার শিরোনাম এখানে";
    document.querySelector("#preview-subtitle").textContent = data.subtitle || "উপশিরোনাম যোগ করলে এখানে দেখা যাবে।";
    document.querySelector("#preview-excerpt").textContent = data.excerpt || "সংক্ষিপ্ত পরিচিতি যোগ করলে এখানে দেখাবে।";
    document.querySelector("#preview-category").textContent = data.category || "বিভাগ";
    const count = data.sections.length;
    document.querySelector("#preview-sections").textContent = `${bn.format(count)}টি অধ্যায়`;
    document.querySelector('[data-count-for="excerpt"]').textContent = `${bn.format(data.excerpt.length)} / ২৮০`;
  }

  function setForm(data = null) {
    clearMessage();
    form.reset();
    const initial = data || {
      kind: activeKind,
      title: "",
      slug: "",
      category: "দর্শন",
      subtitle: "",
      excerpt: "",
      introduction: "",
      sections: [{ heading: "", body: "" }],
      conclusion: "",
      references: [],
    };
    updateKind(initial.kind || "article");
    field("title").value = initial.title || "";
    field("slug").value = initial.slug || "";
    field("category").value = initial.category || "দর্শন";
    field("subtitle").value = initial.subtitle || "";
    field("excerpt").value = initial.excerpt || "";
    field("introduction").value = initial.introduction || "";
    field("conclusion").value = initial.conclusion || "";
    sectionsList.replaceChildren();
    referencesList.replaceChildren();
    (Array.isArray(initial.sections) && initial.sections.length ? initial.sections : [{ heading: "", body: "" }]).forEach(addSection);
    (Array.isArray(initial.references) ? initial.references : []).forEach(addReference);
    updatePreview();
  }

  function setView(view, filter = "all") {
    setMobileNavigationOpen(false);
    activeView = ["overview", "records", "comments", "questions", "submissions", "suggestions"].includes(view) ? view : "editor";
    document.querySelector("#overview-view").hidden = activeView !== "overview";
    document.querySelector("#editor-view").hidden = activeView !== "editor";
    document.querySelector("#records-view").hidden = activeView !== "records";
    document.querySelector("#comments-view").hidden = activeView !== "comments";
    document.querySelector("#questions-view").hidden = activeView !== "questions";
    document.querySelector("#submissions-view").hidden = activeView !== "submissions";
    document.querySelector("#suggestions-view").hidden = activeView !== "suggestions";
    document.querySelectorAll(".nav-link").forEach((button) => {
      const selected = button.dataset.view === activeView;
      button.classList.toggle("is-active", selected);
      if (selected) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    if (activeView === "records") {
      recordFilter.value = ["draft", "published", "article", "page"].includes(filter) ? filter : "all";
      renderRecords();
    }
    if (activeView === "comments") {
      document.querySelector("#comment-filter").value = ["pending", "approved", "rejected", "all"].includes(filter) ? filter : "pending";
      if (feedbackLoaded) renderComments();
      else loadFeedback().catch((error) => setFeedbackStatus("comments", friendlyBackendError(error), "error"));
    }
    if (activeView === "questions") {
      document.querySelector("#question-filter").value = ["pending", "approved", "rejected", "all"].includes(filter) ? filter : "pending";
      if (feedbackLoaded) renderQuestions();
      else loadFeedback().catch((error) => setFeedbackStatus("questions", friendlyBackendError(error), "error"));
    }
    if (activeView === "submissions") {
      submissionFilter.value = ["pending", "approved", "rejected", "all"].includes(filter) ? filter : "pending";
      if (feedbackLoaded) renderSubmissions();
      else loadFeedback().catch((error) => setFeedbackStatus("submissions", friendlyBackendError(error), "error"));
    }
    if (activeView === "suggestions") {
      suggestionFilter.value = ["pending", "dismissed", "all"].includes(filter) ? filter : "pending";
      if (suggestionsLoaded) renderSuggestions();
      else loadSuggestions().catch((error) => setSuggestionStatus(friendlyBackendError(error), "error"));
    }
    if (activeView === "overview") renderOverview();
    scrollToTop();
  }

  function makeBadge(text, className) {
    const badge = document.createElement("span");
    badge.className = `record-badge ${className}`;
    badge.textContent = text;
    return badge;
  }

  function openRecordEditor(record) {
    editingSlug = record.slug;
    setEditorHeading("কনটেন্ট", "সম্পাদনা");
    setForm(record.article);
    setView("editor");
    setMessage(record.status === "draft"
      ? "এটি একটি খসড়া। প্রকাশ না করা পর্যন্ত পাঠকেরা দেখতে পারবেন না।"
      : "এটি প্রকাশিত কনটেন্ট। খসড়া হিসেবে সংরক্ষণ করলে জনসাধারণের পাতায় আর দেখাবে না।", "info");
  }

  function makeOverviewRecord(record) {
    const item = document.createElement("article");
    item.className = "overview-record";
    const main = document.createElement("div");
    main.className = "overview-record-main";
    const title = document.createElement("strong");
    title.className = "overview-record-title";
    title.textContent = record.title || "শিরোনাম নেই";
    const meta = document.createElement("div");
    meta.className = "overview-record-meta";
    meta.append(makeBadge(record.kind === "page" ? "সাধারণ পৃষ্ঠা" : "প্রবন্ধ", "badge-type"));
    const isDraft = record.status === "draft";
    meta.append(makeBadge(isDraft ? "খসড়া" : "প্রকাশিত", isDraft ? "badge-draft" : "badge-live"));
    const slug = document.createElement("code");
    slug.textContent = record.slug;
    meta.append(slug);
    main.append(title, meta);
    const open = document.createElement("button");
    open.className = "button button-outline button-small overview-record-action";
    open.type = "button";
    open.textContent = "লাইব্রেরিতে দেখুন";
    open.addEventListener("click", () => {
      searchInput.value = record.title || record.slug || "";
      setView("records", "all");
    });
    item.append(main, open);
    return item;
  }

  function makeOverviewDraft(record) {
    const item = document.createElement("div");
    item.className = "overview-draft-item";
    item.dataset.recordSlug = record.slug;
    const details = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = record.title || "শিরোনাম নেই";
    const meta = document.createElement("small");
    meta.textContent = `${record.kind === "page" ? "সাধারণ পৃষ্ঠা" : "প্রবন্ধ"} · ${record.slug}`;
    details.append(title, meta);
    const edit = document.createElement("button");
    edit.type = "button";
    edit.textContent = "সম্পাদনা";
    edit.addEventListener("click", () => openRecordEditor(record));
    const actions = document.createElement("div");
    actions.className = "overview-draft-actions";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "মুছুন";
    remove.setAttribute("aria-label", `“${record.title || record.slug}” খসড়া মুছুন`);
    remove.addEventListener("click", () => deleteAdminRecord(record, remove));
    actions.append(edit, remove);
    item.append(details, actions);
    return item;
  }

  function renderOverview() {
    const total = records.length;
    const articleCount = records.filter((record) => record.kind === "article").length;
    const pageCount = records.filter((record) => record.kind === "page").length;
    const drafts = records.filter((record) => record.status === "draft");
    document.querySelector("#overview-total").textContent = bn.format(total);
    document.querySelector("#overview-articles").textContent = bn.format(articleCount);
    document.querySelector("#overview-pages").textContent = bn.format(pageCount);
    document.querySelector("#overview-draft-count").textContent = bn.format(drafts.length);
    document.querySelector("#overview-draft-badge").textContent = bn.format(drafts.length);

    const library = document.querySelector("#overview-records");
    const sample = records.slice(0, 5);
    library.replaceChildren(...sample.map(makeOverviewRecord));
    document.querySelector("#overview-empty").hidden = total !== 0;
    library.hidden = total === 0;

    const queue = document.querySelector("#overview-drafts");
    queue.replaceChildren(...drafts.slice(0, 4).map(makeOverviewDraft));
    if (!drafts.length) {
      const empty = document.createElement("p");
      empty.className = "dashboard-empty-note";
      empty.textContent = "এখন কোনো খসড়া নেই।";
      queue.append(empty);
    }
    renderReviewQueue();
  }

  function setReviewQueueStatus(message, tone = "info") {
    const status = document.querySelector("#review-queue-status");
    if (!status) return;
    status.textContent = message || "";
    status.dataset.tone = tone;
  }

  function renderReviewQueue() {
    const totalNode = document.querySelector("#review-queue-total");
    if (!totalNode) return;
    const countNodes = {
      comments: document.querySelector("#overview-pending-comments"),
      questions: document.querySelector("#overview-pending-questions"),
      submissions: document.querySelector("#overview-pending-submissions"),
    };
    if (!feedbackLoaded) {
      Object.values(countNodes).forEach((node) => { if (node) node.textContent = "—"; });
      totalNode.textContent = "ইনবক্স লোড হচ্ছে…";
      totalNode.dataset.tone = "loading";
      return;
    }
    const pending = {
      comments: comments.filter((item) => item.status === "pending").length,
      questions: questions.filter((item) => item.status === "pending").length,
      submissions: submissions.filter((item) => item.status === "pending").length,
    };
    Object.entries(pending).forEach(([kind, count]) => {
      if (countNodes[kind]) countNodes[kind].textContent = bn.format(count);
      const button = document.querySelector(`[data-review-view="${kind}"]`);
      if (button) button.dataset.pending = count ? "true" : "false";
    });
    const total = Object.values(pending).reduce((sum, count) => sum + count, 0);
    totalNode.textContent = total ? `${bn.format(total)}টি অপেক্ষমাণ` : "কোনো অপেক্ষমাণ কাজ নেই";
    totalNode.dataset.tone = total ? "attention" : "clear";
    setReviewQueueStatus(total
      ? `${bn.format(total)}টি পাঠক-প্রতিক্রিয়া পর্যালোচনার অপেক্ষায় আছে।`
      : "সব ইনবক্স পর্যালোচিত—নতুন জমা এলে এখানে দেখাবে।", total ? "attention" : "success");
  }

  function makeRecordCard(record) {
    const card = document.createElement("article");
    card.className = "record-card";
    card.dataset.recordSlug = record.slug;
    const details = document.createElement("div");
    details.className = "record-details";
    const eyebrow = document.createElement("div");
    eyebrow.className = "record-eyebrow";
    eyebrow.append(makeBadge(record.kind === "page" ? "সাধারণ পৃষ্ঠা" : "প্রবন্ধ", "badge-type"));
    const isDraft = record.status === "draft";
    eyebrow.append(makeBadge(isDraft ? "খসড়া" : "প্রকাশিত", isDraft ? "badge-draft" : "badge-live"));
    const title = document.createElement("h2");
    title.textContent = record.title || "শিরোনাম নেই";
    const excerpt = document.createElement("p");
    excerpt.className = "record-excerpt";
    excerpt.textContent = record.excerpt || "";
    const slug = document.createElement("code");
    slug.className = "record-slug";
    slug.textContent = record.slug;
    details.append(eyebrow, title, excerpt, slug);

    const actions = document.createElement("div");
    actions.className = "record-actions";
    if (!isDraft) {
      const pageLink = document.createElement("a");
      pageLink.className = "text-link";
      pageLink.href = new URL(`own-writing.html?slug=${encodeURIComponent(record.slug)}`, SITE_ROOT).href;
      pageLink.target = "_blank";
      pageLink.rel = "noopener noreferrer";
      pageLink.textContent = "প্রকাশিত পাতা দেখুন ↗";
      actions.append(pageLink);
    }
    const edit = document.createElement("button");
    edit.className = "button button-primary button-small";
    edit.type = "button";
    edit.textContent = "সম্পাদনা";
    edit.addEventListener("click", () => openRecordEditor(record));
    actions.append(edit);
    const remove = document.createElement("button");
    remove.className = "button button-danger button-small record-delete";
    remove.type = "button";
    remove.textContent = isDraft ? "খসড়া মুছুন" : "মুছুন";
    const recordLabel = isDraft ? "খসড়া" : "প্রকাশিত কনটেন্ট";
    remove.setAttribute("aria-label", `“${record.title || record.slug}” ${recordLabel} স্থায়ীভাবে মুছুন`);
    remove.addEventListener("click", () => deleteAdminRecord(record, remove));
    actions.append(remove);
    card.append(details, actions);
    return card;
  }

  function renderRecords() {
    const query = (searchInput.value || "").trim().toLocaleLowerCase("bn-BD");
    const filter = recordFilter.value;
    const filtered = records.filter((record) => {
      const matchesQuery = `${record.title} ${record.slug} ${record.category}`.toLocaleLowerCase("bn-BD").includes(query);
      const matchesFilter = filter === "draft" ? record.status === "draft"
        : filter === "published" ? record.status === "published"
          : filter === "article" ? record.kind === "article"
            : filter === "page" ? record.kind === "page" : true;
      return matchesQuery && matchesFilter;
    });
    recordsList.replaceChildren(...filtered.map(makeRecordCard));
    document.querySelector("#library-total").textContent = `${bn.format(filtered.length)}টি কনটেন্ট`;
    recordsEmpty.hidden = filtered.length !== 0;
    recordsList.hidden = filtered.length === 0;
    const emptyTitle = recordsEmpty.querySelector("h2");
    const emptyDescription = recordsEmpty.querySelector("p");
    const emptyAction = recordsEmpty.querySelector("button");
    const noRecords = records.length === 0;
    emptyTitle.textContent = noRecords ? "এখনো কনটেন্ট নেই" : "মিল পাওয়া যায়নি";
    emptyDescription.textContent = noRecords
      ? "প্রথম প্রবন্ধ বা সাধারণ পৃষ্ঠা তৈরি করলে এখানে দেখা যাবে।"
      : filter === "draft" ? "খসড়া হিসেবে সংরক্ষিত কোনো কনটেন্ট নেই।"
        : filter === "published" ? "প্রকাশিত কনটেন্ট পাওয়া যায়নি।"
          : filter === "article" ? "প্রবন্ধ পাওয়া যায়নি।"
            : filter === "page" ? "সাধারণ পৃষ্ঠা পাওয়া যায়নি।"
              : "অন্য শিরোনাম বা slug দিয়ে খুঁজে দেখুন।";
    emptyAction.hidden = !noRecords;
  }

  function setRecordActionStatus(message, tone = "info") {
    ["#records-status", "#overview-record-status"].forEach((selector) => {
      const target = document.querySelector(selector);
      if (!target) return;
      target.textContent = message || "";
      target.hidden = !message;
      if (tone) target.dataset.tone = tone;
      else delete target.dataset.tone;
    });
  }

  async function deleteAdminRecord(record, button) {
    if (!["draft", "published"].includes(record.status) || deletingRecords.has(record.slug)) return;
    const title = record.title || record.slug;
    const published = record.status === "published";
    const label = published ? "প্রকাশিত কনটেন্টটি" : "খসড়াটি";
    const impact = published ? " এটি প্রকাশিত তালিকা ও পাঠকের পাতায় আর দেখা যাবে না।" : "";
    if (!window.confirm(`“${title}” ${label} স্থায়ীভাবে মুছে ফেলবেন?${impact} এই কাজ ফেরানো যাবে না।`)) return;

    deletingRecords.add(record.slug);
    button.disabled = true;
    const originalLabel = button.textContent;
    button.textContent = "মুছছি…";
    setRecordActionStatus(published ? "প্রকাশিত কনটেন্ট মুছে ফেলা হচ্ছে…" : "খসড়া মুছে ফেলা হচ্ছে…", "info");
    try {
      const result = await requestJson(API.deleteContent, {
        method: "POST",
        body: JSON.stringify({ slug: record.slug }),
      });
      records = records.filter((item) => item.slug !== record.slug);
      recordsUpdatedAt = new Date();
      document.querySelector("#record-count").textContent = bn.format(records.length);
      renderRecords();
      renderOverview();
      setConnectionState("connected");
      setRecordActionStatus(result.message || "কনটেন্টটি স্থায়ীভাবে মুছে ফেলা হয়েছে।", "success");
    } catch (error) {
      setRecordActionStatus(friendlyBackendError(error), "error");
    } finally {
      deletingRecords.delete(record.slug);
      button.disabled = false;
      button.textContent = originalLabel;
    }
  }

  async function loadRecords() {
    if (recordsLoading) return records;
    const session = authSession;
    recordsLoading = true;
    setConnectionState("checking");
    try {
      const result = await requestJson(API.records);
      if (session !== authSession) return records;
      records = Array.isArray(result.records) ? result.records : [];
      recordsUpdatedAt = new Date();
      document.querySelector("#record-count").textContent = bn.format(records.length);
      renderRecords();
      renderOverview();
      setConnectionState("connected");
      return records;
    } catch (error) {
      if (session !== authSession) return records;
      setConnectionState("error", error);
      throw error;
    } finally {
      if (session === authSession) recordsLoading = false;
    }
  }

  function setFeedbackStatus(kind, message, tone = "") {
    const target = document.querySelector(kind === "submissions" ? "#submissions-status" : kind === "questions" ? "#questions-status" : "#comments-status");
    if (!target) return;
    target.textContent = message || "";
    if (tone) target.dataset.tone = tone;
    else delete target.dataset.tone;
  }

  function setSuggestionStatus(message, tone = "") {
    const target = document.querySelector("#suggestions-status");
    if (!target) return;
    target.textContent = message || "";
    if (tone) target.dataset.tone = tone;
    else delete target.dataset.tone;
  }

  function feedbackDate(value) {
    if (!value) return "তারিখ নেই";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "তারিখ নেই";
    return new Intl.DateTimeFormat("bn-BD", { dateStyle: "medium", timeStyle: "short" }).format(date);
  }

  function feedbackStatusLabel(status) {
    return status === "approved" ? "অনুমোদিত" : status === "rejected" ? "প্রত্যাখ্যাত" : "অপেক্ষায়";
  }

  function feedbackArticleUrl(slug) {
    const path = STATIC_ARTICLE_SLUGS.has(slug)
      ? `${slug}.html`
      : `own-writing.html?slug=${encodeURIComponent(slug)}`;
    return new URL(path, SITE_ROOT).href;
  }

  function makeFeedbackAction(label, className, onClick) {
    const button = document.createElement("button");
    button.className = `button button-small ${className}`;
    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", () => onClick(button));
    return button;
  }

  function makeCommentCard(comment) {
    const card = document.createElement("article");
    card.className = "feedback-card comment-review-card";
    const heading = document.createElement("div");
    heading.className = "feedback-card-heading";
    const identity = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = comment.name || "নামহীন পাঠক";
    const meta = document.createElement("p");
    meta.className = "feedback-meta";
    meta.textContent = `জমা: ${feedbackDate(comment.createdAt)}`;
    identity.append(name, meta);
    heading.append(identity, makeBadge(feedbackStatusLabel(comment.status), `badge-${comment.status === "approved" ? "live" : comment.status === "rejected" ? "draft" : "type"}`));

    const articleLink = document.createElement("a");
    articleLink.className = "feedback-article-link";
    articleLink.href = feedbackArticleUrl(comment.slug);
    articleLink.target = "_blank";
    articleLink.rel = "noopener noreferrer";
    articleLink.textContent = `প্রবন্ধ খুলুন: ${comment.slug} ↗`;

    const body = document.createElement("p");
    body.className = "feedback-message";
    body.textContent = comment.body || "";
    const actions = document.createElement("div");
    actions.className = "feedback-actions";
    if (comment.status !== "approved") {
      actions.append(makeFeedbackAction("অনুমোদন করে প্রকাশ", "button-primary", (button) => moderateComment(comment.id, "approved", button)));
    }
    if (comment.status !== "rejected") {
      actions.append(makeFeedbackAction("প্রত্যাখ্যান", "button-danger", (button) => moderateComment(comment.id, "rejected", button)));
    }
    card.append(heading, articleLink, body, actions);
    return card;
  }

  function renderComments() {
    const list = document.querySelector("#comments-list");
    const selectedStatus = document.querySelector("#comment-filter").value;
    const filtered = comments.filter((comment) => selectedStatus === "all" || comment.status === selectedStatus);
    list.replaceChildren(...filtered.map(makeCommentCard));
    list.hidden = filtered.length === 0;
    document.querySelector("#comments-empty").hidden = filtered.length !== 0;
    document.querySelector("#comments-total").textContent = `${bn.format(filtered.length)}টি মন্তব্য`;
    document.querySelector("#comment-pending-count").textContent = bn.format(comments.filter((comment) => comment.status === "pending").length);
    renderReviewQueue();
  }

  function makeQuestionCard(question) {
    const card = document.createElement("article");
    card.className = "feedback-card question-review-card";
    const heading = document.createElement("div");
    heading.className = "feedback-card-heading";
    const identity = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = question.name || "নাম নেই";
    const meta = document.createElement("p");
    meta.className = "feedback-meta";
    meta.textContent = `${question.topic || "বিষয় উল্লেখ নেই"} · জমা: ${feedbackDate(question.createdAt)}`;
    identity.append(name, meta);
    heading.append(identity, makeBadge(feedbackStatusLabel(question.status), `badge-${question.status === "approved" ? "live" : question.status === "rejected" ? "draft" : "type"}`));

    const privateDetails = document.createElement("p");
    privateDetails.className = "feedback-private-meta";
    privateDetails.textContent = `ব্যক্তিগত যোগাযোগ: ${question.contact || "—"} · ধর্মীয় পরিচয়: ${question.religiousIdentity || "—"}`;
    const body = document.createElement("p");
    body.className = "feedback-message";
    body.textContent = question.question || "";
    const answerLabel = document.createElement("label");
    answerLabel.className = "feedback-answer-label";
    answerLabel.textContent = "উত্তর লিখুন";
    const answer = document.createElement("textarea");
    answer.className = "feedback-answer";
    answer.value = question.answer || "";
    answer.maxLength = 10000;
    answer.rows = 5;
    answer.setAttribute("aria-label", `উত্তর লিখুন: ${question.topic || "পাঠকের প্রশ্ন"}`);
    answerLabel.appendChild(answer);
    const privacy = document.createElement("p");
    privacy.className = "feedback-privacy-note";
    privacy.textContent = "ইমেইল/ফোন ও ধর্মীয় পরিচয় শুধু Admin-এ থাকে; public উত্তরে এগুলো প্রকাশ হয় না।";
    const actions = document.createElement("div");
    actions.className = "feedback-actions";
    actions.append(
      makeFeedbackAction("উত্তর খসড়া রাখুন", "button-outline", (button) => moderateQuestion(question.id, "pending", answer.value, button)),
      makeFeedbackAction(question.status === "approved" ? "উত্তর হালনাগাদ ও প্রকাশ" : "উত্তর অনুমোদন ও প্রকাশ", "button-primary", (button) => moderateQuestion(question.id, "approved", answer.value, button)),
    );
    if (question.status !== "rejected") {
      actions.append(makeFeedbackAction("প্রত্যাখ্যান", "button-danger", (button) => moderateQuestion(question.id, "rejected", answer.value, button)));
    }
    card.append(heading, privateDetails, body, answerLabel, privacy, actions);
    return card;
  }

  function renderQuestions() {
    const list = document.querySelector("#questions-list");
    const selectedStatus = document.querySelector("#question-filter").value;
    const filtered = questions.filter((question) => selectedStatus === "all" || question.status === selectedStatus);
    list.replaceChildren(...filtered.map(makeQuestionCard));
    list.hidden = filtered.length === 0;
    document.querySelector("#questions-empty").hidden = filtered.length !== 0;
    document.querySelector("#questions-total").textContent = `${bn.format(filtered.length)}টি প্রশ্ন`;
    document.querySelector("#question-pending-count").textContent = bn.format(questions.filter((question) => question.status === "pending").length);
    renderReviewQueue();
  }

  function makeSubmissionCard(submission) {
    const card = document.createElement("article");
    card.className = "feedback-card submission-review-card";
    const heading = document.createElement("div");
    heading.className = "feedback-card-heading";
    const identity = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = submission.title || "শিরোনাম নেই";
    const meta = document.createElement("p");
    meta.className = "feedback-meta";
    meta.textContent = `${submission.authorName || "নামহীন লেখক"} · ${submission.category || "বিষয় উল্লেখ নেই"} · জমা: ${feedbackDate(submission.createdAt)}`;
    identity.append(title, meta);
    const statusClass = submission.status === "approved" ? "badge-live" : submission.status === "rejected" ? "badge-draft" : "badge-type";
    heading.append(identity, makeBadge(feedbackStatusLabel(submission.status), statusClass));

    const excerpt = document.createElement("p");
    excerpt.className = "feedback-message submission-excerpt";
    excerpt.textContent = submission.excerpt || "";

    const preview = document.createElement("details");
    preview.className = "submission-preview";
    const summary = document.createElement("summary");
    summary.textContent = "সম্পূর্ণ লেখা preview";
    const body = document.createElement("p");
    body.className = "submission-body";
    body.textContent = submission.body || "";
    preview.append(summary, body);
    if (submission.sources) {
      const sourceLabel = document.createElement("strong");
      sourceLabel.className = "submission-source-label";
      sourceLabel.textContent = "লেখকের দেওয়া তথ্যসূত্র";
      const sources = document.createElement("p");
      sources.className = "submission-body submission-sources";
      sources.textContent = submission.sources;
      preview.append(sourceLabel, sources);
    }

    const privacy = document.createElement("p");
    privacy.className = "feedback-private-meta";
    privacy.textContent = submission.contact
      ? `ব্যক্তিগত যোগাযোগ (শুধু Admin): ${submission.contact}`
      : "ব্যক্তিগত যোগাযোগ দেওয়া হয়নি।";
    const privacyNote = document.createElement("p");
    privacyNote.className = "feedback-privacy-note";
    privacyNote.textContent = "যোগাযোগের তথ্য কখনো public API বা প্রকাশিত লেখায় পাঠানো হয় না। অনুমোদনের সময় শুধু লেখকের দেওয়া নাম প্রকাশ হবে।";

    const reviewerFeedbackLabel = document.createElement("label");
    reviewerFeedbackLabel.className = "feedback-answer-label";
    reviewerFeedbackLabel.textContent = "লেখকের জন্য ব্যক্তিগত মতামত";
    const reviewerFeedbackInput = document.createElement("textarea");
    reviewerFeedbackInput.className = "feedback-answer submission-reviewer-feedback";
    reviewerFeedbackInput.value = submission.reviewerFeedback || "";
    reviewerFeedbackInput.maxLength = 2000;
    reviewerFeedbackInput.rows = 4;
    reviewerFeedbackInput.setAttribute("aria-label", `লেখকের জন্য ব্যক্তিগত মতামত: ${submission.title || "পাঠকের লেখা"}`);
    reviewerFeedbackLabel.appendChild(reviewerFeedbackInput);
    const reviewerFeedbackNote = document.createElement("p");
    reviewerFeedbackNote.className = "feedback-privacy-note";
    reviewerFeedbackNote.textContent = "মতামত Admin-এ private নোট হিসেবে থাকবে; এটি স্বয়ংক্রিয়ভাবে পাঠানো বা public করা হবে না।";

    const actions = document.createElement("div");
    actions.className = "feedback-actions";
    actions.append(makeFeedbackAction("মতামত সংরক্ষণ", "button-outline", (button) => saveSubmissionFeedback(submission.id, reviewerFeedbackInput, button)));
    const feedbackEmail = String(submission.contact || "").trim();
    const emailParts = feedbackEmail.split("@");
    if (submission.reviewerFeedback && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(feedbackEmail) && emailParts.length === 2) {
      const emailLink = document.createElement("a");
      emailLink.className = "text-link";
      emailLink.href = `mailto:${emailParts.map(encodeURIComponent).join("@")}?subject=${encodeURIComponent("আপনার জমা লেখার বিষয়ে")}&body=${encodeURIComponent(submission.reviewerFeedback)}`;
      emailLink.textContent = "ইমেইলে মতামত পাঠান ↗";
      actions.append(emailLink);
    }
    if (submission.status === "approved") {
      const publicLink = document.createElement("a");
      publicLink.className = "text-link submission-public-link";
      publicLink.href = feedbackArticleUrl(submission.slug);
      publicLink.target = "_blank";
      publicLink.rel = "noopener noreferrer";
      publicLink.textContent = "প্রকাশিত লেখা দেখুন ↗";
      actions.append(publicLink);
    } else {
      actions.append(makeFeedbackAction("অনুমোদন করে প্রকাশ", "button-primary", (button) => moderateSubmission(submission.id, "approved", button, reviewerFeedbackInput.value)));
    }
    if (submission.status !== "rejected") {
      actions.append(makeFeedbackAction(submission.status === "approved" ? "প্রকাশ থেকে সরান" : "প্রত্যাখ্যান", "button-danger", (button) => moderateSubmission(submission.id, "rejected", button, reviewerFeedbackInput.value)));
    }
    card.append(heading, excerpt, preview, privacy, privacyNote, reviewerFeedbackLabel, reviewerFeedbackNote, actions);
    return card;
  }

  function renderSubmissions() {
    const list = document.querySelector("#submissions-list");
    const selectedStatus = submissionFilter.value;
    const query = (submissionSearch.value || "").trim().toLocaleLowerCase("bn-BD");
    const filtered = submissions.filter((submission) => {
      const matchesStatus = selectedStatus === "all" || submission.status === selectedStatus;
      const searchable = `${submission.title || ""} ${submission.authorName || ""} ${submission.category || ""} ${submission.excerpt || ""} ${submission.body || ""} ${submission.slug || ""}`.toLocaleLowerCase("bn-BD");
      return matchesStatus && searchable.includes(query);
    });
    list.replaceChildren(...filtered.map(makeSubmissionCard));
    list.hidden = filtered.length === 0;
    document.querySelector("#submissions-empty").hidden = filtered.length !== 0;
    document.querySelector("#submissions-total").textContent = `${bn.format(filtered.length)}টি লেখা`;
    const pending = submissions.filter((submission) => submission.status === "pending").length;
    document.querySelector("#submission-pending-count").textContent = bn.format(pending);
    document.querySelector("#overview-submission-count").textContent = bn.format(pending);
    renderReviewQueue();
  }

  function makeSuggestionCard(suggestion) {
    const card = document.createElement("article");
    card.className = "feedback-card suggestion-review-card";
    const heading = document.createElement("div");
    heading.className = "feedback-card-heading";
    const identity = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = suggestion.kind === "problem" ? "সমস্যা বা ত্রুটি" : "সাইট উন্নয়নের পরামর্শ";
    const meta = document.createElement("p");
    meta.className = "feedback-meta";
    meta.textContent = `জমা: ${feedbackDate(suggestion.createdAt)}`;
    identity.append(title, meta);
    const dismissed = suggestion.status === "dismissed";
    heading.append(identity, makeBadge(dismissed ? "বাতিল / আর্কাইভ" : "নতুন", dismissed ? "badge-draft" : "badge-type"));

    const privateDetails = document.createElement("p");
    privateDetails.className = "feedback-private-meta";
    const details = [];
    if (suggestion.name) details.push(`নাম: ${suggestion.name}`);
    if (suggestion.contact) details.push(`যোগাযোগ: ${suggestion.contact}`);
    privateDetails.textContent = details.length
      ? `ব্যক্তিগত তথ্য (শুধু Admin): ${details.join(" · ")}`
      : "নাম বা যোগাযোগ দেওয়া হয়নি—বার্তাটি নাম ছাড়াই জমা হয়েছে।";

    const body = document.createElement("p");
    body.className = "feedback-message";
    body.textContent = suggestion.body || "";
    const privacy = document.createElement("p");
    privacy.className = "feedback-privacy-note";
    privacy.textContent = "এই পরামর্শ public পাতা, সার্চ বা public API-তে প্রকাশিত হয় না।";

    const actions = document.createElement("div");
    actions.className = "feedback-actions";
    if (!dismissed) {
      actions.append(makeFeedbackAction("বাতিল / আর্কাইভ করুন", "button-danger", (button) => dismissSuggestion(suggestion.id, button)));
    }
    card.append(heading, privateDetails, body, privacy, actions);
    return card;
  }

  function renderSuggestions() {
    const list = document.querySelector("#suggestions-list");
    const selectedStatus = suggestionFilter.value;
    const filtered = suggestions.filter((suggestion) => selectedStatus === "all" || suggestion.status === selectedStatus);
    list.replaceChildren(...filtered.map(makeSuggestionCard));
    list.hidden = filtered.length === 0;
    document.querySelector("#suggestions-empty").hidden = filtered.length !== 0;
    document.querySelector("#suggestions-total").textContent = `${bn.format(filtered.length)}টি বার্তা`;
    const pending = suggestions.filter((suggestion) => suggestion.status === "pending").length;
    document.querySelector("#suggestion-pending-count").textContent = bn.format(pending);
  }

  async function loadSuggestions({ force = false } = {}) {
    if (suggestionsLoaded && !force) return suggestions;
    if (suggestionsLoadPromise) return suggestionsLoadPromise;
    const session = authSession;
    const pending = (async () => {
      setSuggestionStatus("ব্যক্তিগত পরামর্শের তালিকা লোড হচ্ছে…", "info");
      try {
        const result = await requestJson(`${API.suggestions}?status=all`);
        if (session !== authSession) return [];
        suggestions = Array.isArray(result.suggestions) ? result.suggestions : [];
        suggestionsLoaded = true;
        setSuggestionStatus("");
        renderSuggestions();
        return suggestions;
      } catch (error) {
        if (session !== authSession) return [];
        setSuggestionStatus(friendlyBackendError(error), "error");
        throw error;
      }
    })();
    suggestionsLoadPromise = pending;
    try { return await pending; }
    finally { if (suggestionsLoadPromise === pending) suggestionsLoadPromise = null; }
  }

  async function loadFeedback() {
    if (feedbackLoaded) return { comments, questions, submissions };
    if (feedbackLoadPromise) return feedbackLoadPromise;
    const session = authSession;
    const pending = (async () => {
      setFeedbackStatus("comments", "পাঠক-প্রতিক্রিয়ার তালিকা লোড হচ্ছে…", "info");
      setFeedbackStatus("questions", "পাঠক-প্রতিক্রিয়ার তালিকা লোড হচ্ছে…", "info");
      setFeedbackStatus("submissions", "পাঠক-প্রতিক্রিয়ার তালিকা লোড হচ্ছে…", "info");
      setReviewQueueStatus("পাঠকের ইনবক্স হালনাগাদ হচ্ছে…", "info");
      renderReviewQueue();
      try {
        const [commentResult, questionResult, submissionResult] = await Promise.all([
          requestJson(`${API.comments}?status=all`),
          requestJson(`${API.questions}?status=all`),
          requestJson(`${API.submissions}?status=all`),
        ]);
        if (session !== authSession) return { comments: [], questions: [], submissions: [] };
        comments = Array.isArray(commentResult.comments) ? commentResult.comments : [];
        questions = Array.isArray(questionResult.questions) ? questionResult.questions : [];
        submissions = Array.isArray(submissionResult.submissions) ? submissionResult.submissions : [];
        feedbackLoaded = true;
        setFeedbackStatus("comments", "");
        setFeedbackStatus("questions", "");
        setFeedbackStatus("submissions", "");
        renderComments();
        renderQuestions();
        renderSubmissions();
        return { comments, questions, submissions };
      } catch (error) {
        if (session !== authSession) return { comments: [], questions: [], submissions: [] };
        setFeedbackStatus("comments", friendlyBackendError(error), "error");
        setFeedbackStatus("questions", friendlyBackendError(error), "error");
        setFeedbackStatus("submissions", friendlyBackendError(error), "error");
        setReviewQueueStatus("পাঠকের ইনবক্স লোড হয়নি—আবার হালনাগাদ করে চেষ্টা করুন।", "error");
        renderReviewQueue();
        throw error;
      }
    })();
    feedbackLoadPromise = pending;
    try { return await pending; }
    finally { if (feedbackLoadPromise === pending) feedbackLoadPromise = null; }
  }

  async function moderateComment(id, status, button) {
    button.disabled = true;
    setFeedbackStatus("comments", "মন্তব্যের অবস্থা সংরক্ষণ হচ্ছে…", "info");
    try {
      const result = await requestJson(API.moderateComment, {
        method: "POST",
        body: JSON.stringify({ id, status }),
      });
      comments = comments.map((comment) => comment.id === id
        ? { ...comment, status: result.comment?.status || status, moderatedAt: result.comment?.moderatedAt || "" }
        : comment);
      setFeedbackStatus("comments", status === "approved" ? "মন্তব্যটি প্রকাশিত হয়েছে।" : "মন্তব্যটি প্রত্যাখ্যাত হয়েছে; public পাতায় দেখাবে না।", "success");
      renderComments();
    } catch (error) {
      setFeedbackStatus("comments", friendlyBackendError(error), "error");
      button.disabled = false;
    }
  }

  async function moderateQuestion(id, status, rawAnswer, button) {
    const answer = String(rawAnswer || "").trim();
    if (status !== "rejected" && !answer) {
      setFeedbackStatus("questions", "প্রশ্নটি pending রাখার বা প্রকাশের আগে উত্তর লিখুন।", "warning");
      return;
    }
    button.disabled = true;
    setFeedbackStatus("questions", "প্রশ্নোত্তর সংরক্ষণ হচ্ছে…", "info");
    try {
      const result = await requestJson(API.moderateQuestion, {
        method: "POST",
        body: JSON.stringify({ id, status, answer }),
      });
      questions = questions.map((question) => question.id === id
        ? {
          ...question,
          answer,
          status: result.question?.status || status,
          updatedAt: result.question?.updatedAt || question.updatedAt,
          publishedAt: result.question?.publishedAt || null,
        }
        : question);
      setFeedbackStatus("questions", status === "approved"
        ? "উত্তরটি প্রকাশিত হয়েছে; public প্রশ্নোত্তর পাতায় শুধু প্রশ্ন ও উত্তর দেখাবে।"
        : status === "rejected" ? "প্রশ্নটি প্রত্যাখ্যাত হয়েছে; public পাতায় দেখাবে না।" : "উত্তরটি pending খসড়া হিসেবে সংরক্ষিত হয়েছে।", "success");
      renderQuestions();
    } catch (error) {
      setFeedbackStatus("questions", friendlyBackendError(error), "error");
      button.disabled = false;
    }
  }

  async function saveSubmissionFeedback(id, input, button) {
    const feedback = String(input.value || "").trim();
    button.disabled = true;
    setFeedbackStatus("submissions", "লেখকের জন্য মতামত সংরক্ষণ হচ্ছে…", "info");
    try {
      const result = await requestJson(API.moderateSubmission, {
        method: "POST",
        body: JSON.stringify({ id, feedback }),
      });
      const update = result.submission || {};
      submissions = submissions.map((submission) => submission.id === id
        ? { ...submission, reviewerFeedback: update.reviewerFeedback ?? feedback, updatedAt: update.updatedAt || submission.updatedAt }
        : submission);
      setFeedbackStatus("submissions", feedback
        ? "মতামত Admin-এ private নোট হিসেবে সংরক্ষিত হয়েছে। চাইলে যোগাযোগের তথ্য ব্যবহার করে আলাদাভাবে পাঠান।"
        : "সংরক্ষিত মতামত মুছে ফেলা হয়েছে।", "success");
      renderSubmissions();
    } catch (error) {
      setFeedbackStatus("submissions", friendlyBackendError(error), "error");
      button.disabled = false;
    }
  }

  async function moderateSubmission(id, status, button, rawFeedback = "") {
    const feedback = String(rawFeedback || "").trim();
    button.disabled = true;
    setFeedbackStatus("submissions", status === "approved" ? "লেখাটি অনুমোদন করে প্রকাশ করা হচ্ছে…" : "লেখাটি public তালিকা থেকে সরানো হচ্ছে…", "info");
    try {
      const result = await requestJson(API.moderateSubmission, {
        method: "POST",
        body: JSON.stringify({ id, status, feedback }),
      });
      const update = result.submission || {};
      submissions = submissions.map((submission) => submission.id === id
        ? {
          ...submission,
          status: update.status || status,
          reviewerFeedback: update.reviewerFeedback ?? feedback,
          updatedAt: update.updatedAt || submission.updatedAt,
          moderatedAt: update.moderatedAt || submission.moderatedAt,
          publishedAt: update.publishedAt ?? (status === "approved" ? submission.publishedAt : null),
        }
        : submission);
      setFeedbackStatus("submissions", status === "approved"
        ? "লেখাটি অনুমোদিত হয়েছে এবং লেখকের দেওয়া নামসহ public পাতায় প্রকাশিত হয়েছে।"
        : "লেখাটি প্রত্যাখ্যাত/প্রকাশ থেকে সরানো হয়েছে; public API-তে আর দেখাবে না।", "success");
      renderSubmissions();
    } catch (error) {
      setFeedbackStatus("submissions", friendlyBackendError(error), "error");
      button.disabled = false;
    }
  }

  async function dismissSuggestion(id, button) {
    if (dismissingSuggestions.has(id)) return;
    if (!window.confirm("এই বার্তাটি বাতিল করে আর্কাইভ করবেন? এটি মুছে যাবে না এবং ‘বাতিল করা’ তালিকায় থাকবে।")) return;
    dismissingSuggestions.add(id);
    button.disabled = true;
    setSuggestionStatus("পরামর্শটি বাতিল করে আর্কাইভ করা হচ্ছে…", "info");
    try {
      const result = await requestJson(API.dismissSuggestion, {
        method: "POST",
        body: JSON.stringify({ id }),
      });
      const update = result.suggestion || {};
      suggestions = suggestions.map((suggestion) => suggestion.id === id
        ? { ...suggestion, status: update.status || "dismissed", dismissedAt: update.dismissedAt || suggestion.dismissedAt }
        : suggestion);
      setSuggestionStatus("বার্তাটি আর্কাইভ হয়েছে; এটি মুছে ফেলা হয়নি এবং ‘বাতিল করা’ ফিল্টারে থাকবে।", "success");
      renderSuggestions();
    } catch (error) {
      setSuggestionStatus(friendlyBackendError(error), "error");
      button.disabled = false;
    } finally {
      dismissingSuggestions.delete(id);
    }
  }

  async function refreshFeedback(button) {
    if (feedbackLoadPromise) return;
    const label = button.textContent;
    button.disabled = true;
    button.textContent = "লোড হচ্ছে…";
    feedbackLoaded = false;
    try { await loadFeedback(); }
    catch { /* The view status contains the actionable error. */ }
    finally {
      button.disabled = false;
      button.textContent = label;
    }
  }

  async function refreshSuggestions(button) {
    if (suggestionsLoadPromise) return;
    const label = button.textContent;
    button.disabled = true;
    button.textContent = "লোড হচ্ছে…";
    suggestionsLoaded = false;
    try { await loadSuggestions({ force: true }); }
    catch { /* The view status contains the actionable error. */ }
    finally {
      button.disabled = false;
      button.textContent = label;
    }
  }

  async function submitForm(event, status = "published") {
    event?.preventDefault?.();
    if (busy) return;
    clearMessage();
    if (!form.checkValidity()) {
      form.reportValidity();
      setMessage("চিহ্নিত আবশ্যক ঘরগুলো পূরণ করুন এবং slug ঠিক করুন।", "warning");
      return;
    }
    const article = getFormData();
    if (!article.sections.length || article.sections.length > 16) {
      setMessage("কমপক্ষে ১টি এবং সর্বোচ্চ ১৬টি অধ্যায় থাকতে হবে।", "warning");
      return;
    }
    if (article.references.length > 24) {
      setMessage("সর্বোচ্চ ২৪টি তথ্যসূত্র যোগ করা যাবে।", "warning");
      return;
    }

    busy = true;
    submitButton.disabled = true;
    draftButton.disabled = true;
    submitButton.classList.toggle("is-loading", status === "published");
    draftButton.classList.toggle("is-loading", status === "draft");
    submitButton.querySelector("span:last-child").textContent = status === "published" ? "প্রকাশ করা হচ্ছে…" : "প্রকাশ করুন";
    draftButton.textContent = status === "draft" ? "সংরক্ষণ হচ্ছে…" : "খসড়া সংরক্ষণ";
    try {
      const result = await requestJson(API.submit, {
        method: "POST",
        body: JSON.stringify({ article, status, originalSlug: editingSlug }),
      });
      editingSlug = result.record?.slug || article.slug;
      const publishedLink = status === "published" && result.contentUrl
        ? { url: result.contentUrl, label: "প্রকাশিত পাতা খুলুন ↗" }
        : null;
      setMessage(result.message || (status === "published" ? "কনটেন্ট প্রকাশিত হয়েছে।" : "খসড়া সংরক্ষিত হয়েছে।"), "success", publishedLink);
      try { await loadRecords(); } catch { /* The successful save remains visible. */ }
    } catch (error) {
      if (error.status >= 500) setConnectionState("error", error);
      setMessage(friendlyBackendError(error) || "কনটেন্ট সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।", "error");
    } finally {
      busy = false;
      submitButton.disabled = false;
      draftButton.disabled = false;
      submitButton.classList.remove("is-loading");
      draftButton.classList.remove("is-loading");
      submitButton.querySelector("span:last-child").textContent = activeKind === "article" ? "এখনই প্রকাশ করুন" : "পৃষ্ঠা প্রকাশ করুন";
      draftButton.textContent = "খসড়া সংরক্ষণ";
    }
  }

  function openNewContent() {
    editingSlug = null;
    setEditorHeading("নতুন কনটেন্ট", "তৈরি করুন");
    setForm({ kind: "article", category: "দর্শন", sections: [{ heading: "", body: "" }], references: [] });
    setView("editor");
  }

  async function refreshRecords(button) {
    if (recordsLoading) return;
    const label = button.textContent;
    button.disabled = true;
    button.textContent = "যাচাই হচ্ছে…";
    try {
      await loadRecords();
    } catch {
      // The dashboard connection card contains the actionable failure details.
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  }

  navToggle.addEventListener("click", () => {
    setMobileNavigationOpen(navToggle.getAttribute("aria-expanded") !== "true");
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && sidebar.classList.contains("is-nav-open")) {
      setMobileNavigationOpen(false);
      navToggle.focus();
    }
  });
  document.addEventListener("click", (event) => {
    if (sidebar.classList.contains("is-nav-open") && !sidebar.contains(event.target)) {
      setMobileNavigationOpen(false);
    }
  });
  window.addEventListener("resize", () => {
    if (window.innerWidth > 900) setMobileNavigationOpen(false);
  }, { passive: true });
  document.querySelectorAll(".nav-link").forEach((button) => button.addEventListener("click", () => {
    setView(button.dataset.view, button.dataset.view === "suggestions" ? "pending" : "all");
  }));
  document.querySelectorAll("[data-kind]").forEach((button) => button.addEventListener("click", () => updateKind(button.dataset.kind)));
  document.querySelector("#add-section").addEventListener("click", () => addSection());
  document.querySelector("#add-reference").addEventListener("click", () => addReference());
  document.querySelector("#new-content").addEventListener("click", openNewContent);
  document.querySelector("#overview-new-content").addEventListener("click", openNewContent);
  document.querySelectorAll("[data-open-editor]").forEach((button) => button.addEventListener("click", openNewContent));
  document.querySelector("#overview-open-library").addEventListener("click", () => {
    searchInput.value = "";
    setView("records", "all");
  });
  document.querySelector("#overview-open-drafts").addEventListener("click", () => {
    searchInput.value = "";
    setView("records", "draft");
  });
  document.querySelector("#overview-submissions").addEventListener("click", () => setView("submissions", "pending"));
  document.querySelectorAll("[data-review-view]").forEach((button) => button.addEventListener("click", () => setView(button.dataset.reviewView, "pending")));
  document.querySelector("#overview-refresh-feedback").addEventListener("click", (event) => refreshFeedback(event.currentTarget));
  document.querySelectorAll("[data-dashboard-filter]").forEach((button) => button.addEventListener("click", () => {
    searchInput.value = "";
    setView("records", button.dataset.dashboardFilter);
  }));
  document.querySelector("#overview-refresh").addEventListener("click", (event) => refreshRecords(event.currentTarget));
  searchInput.addEventListener("input", renderRecords);
  recordFilter.addEventListener("change", renderRecords);
  document.querySelector("#comment-filter").addEventListener("change", renderComments);
  document.querySelector("#question-filter").addEventListener("change", renderQuestions);
  submissionFilter.addEventListener("change", renderSubmissions);
  submissionSearch.addEventListener("input", renderSubmissions);
  suggestionFilter.addEventListener("change", renderSuggestions);
  document.querySelector("#comments-refresh").addEventListener("click", (event) => refreshFeedback(event.currentTarget));
  document.querySelector("#questions-refresh").addEventListener("click", (event) => refreshFeedback(event.currentTarget));
  document.querySelector("#submissions-refresh").addEventListener("click", (event) => refreshFeedback(event.currentTarget));
  document.querySelector("#suggestions-refresh").addEventListener("click", (event) => refreshSuggestions(event.currentTarget));
  form.addEventListener("input", updatePreview);
  form.addEventListener("submit", (event) => submitForm(event, "published"));
  draftButton.addEventListener("click", () => submitForm(null, "draft"));
  loginForm.addEventListener("submit", signIn);
  document.querySelector("#logout-button").addEventListener("click", signOut);
  document.querySelector("#toggle-login-password").addEventListener("click", (event) => {
    const button = event.currentTarget;
    const visible = loginPassword.type === "password";
    loginPassword.type = visible ? "text" : "password";
    button.setAttribute("aria-pressed", String(visible));
    button.setAttribute("aria-label", visible ? "পাসওয়ার্ড লুকান" : "পাসওয়ার্ড দেখান");
  });
  loginPassword.addEventListener("input", () => {
    loginForm.classList.remove("is-error");
    setLoginStatus("");
  });

  setForm();
})();
