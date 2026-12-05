(() => {
  const API_ORIGIN = (document.documentElement.dataset.apiOrigin || "").replace(/\/+$/, "");
  const API = {
    auth: `${API_ORIGIN}/api/auth`,
    records: `${API_ORIGIN}/api/content/records`,
    submit: `${API_ORIGIN}/api/content/submit`,
  };
  const loginScreen = document.querySelector("#login-screen");
  const loginForm = document.querySelector("#login-form");
  const loginPassword = document.querySelector("#login-password");
  const loginButton = document.querySelector("#login-submit");
  const loginStatus = document.querySelector("#login-status");
  const adminApp = document.querySelector("#admin-app");
  let adminPassword = "";
  const SITE_ROOT = "https://ebrahim-ead.github.io/ead/";
  const form = document.querySelector("#content-form");
  const formMessage = document.querySelector("#form-message");
  const submitButton = document.querySelector("#submit-button");
  const sectionsList = document.querySelector("#sections-list");
  const referencesList = document.querySelector("#references-list");
  const recordsList = document.querySelector("#records-list");
  const recordsEmpty = document.querySelector("#records-empty");
  const searchInput = document.querySelector("#record-search");
  const recordFilter = document.querySelector("#record-filter");
  let activeKind = "article";
  let records = [];
  let activeView = "overview";
  let recordsUpdatedAt = null;
  let recordsLoading = false;
  let busy = false;

  const bn = new Intl.NumberFormat("bn-BD");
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

  async function requestJson(url, options = {}) {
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
    if (!response.ok) {
      const error = new Error(data.error || `অনুরোধ ব্যর্থ হয়েছে (${response.status})।`);
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function friendlyBackendError(error) {
    const message = typeof error === "string" ? error : error?.message || "সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।";
    if (/GitHub API \(403\):\s*Resource not accessible by personal access token/i.test(message)) {
      return "GitHub token-এ Ebrahim-ead/ead repository-র অনুমতি নেই। ead-content-admin Worker-এর Production GITHUB_TOKEN Secret-এ fine-grained token দিন; Repository access-এ Ebrahim-ead/ead এবং Contents ও Pull requests-এ Read and write থাকতে হবে। Secret বদলালে Production deployment-ও সম্পন্ন করুন। Token-টি কখনো চ্যাটে পাঠাবেন না।";
    }
    if (/GitHub API \(401\)/i.test(message)) {
      return "GitHub token ভুল, মেয়াদোত্তীর্ণ বা বাতিল হয়েছে। ead-content-admin Worker-এর Production GITHUB_TOKEN Secret পরীক্ষা করে নতুন সক্রিয় token দিন।";
    }
    if (/GITHUB_TOKEN|GitHub token সেট করা নেই/i.test(message)) {
      return "ead-content-admin Worker-এর Production environment-এ GITHUB_TOKEN Secret নেই। Token-টি Secret হিসেবে সেট করে Worker deployment সম্পন্ন করুন; token-টি চ্যাটে পাঠাবেন না.";
    }
    if (/GitHub API \(403\)/i.test(message)) {
      return "GitHub অনুরোধ অনুমোদন করেনি। Token-এ Ebrahim-ead/ead repository access এবং Contents ও Pull requests-এর Read and write অনুমতি আছে কি না পরীক্ষা করুন।";
    }
    return message;
  }

  function setConnectionState(state, error = null) {
    const card = document.querySelector("#connection-card");
    if (!card) return;
    card.dataset.state = state;
    const title = document.querySelector("#connection-title");
    const detail = document.querySelector("#connection-detail");
    const updated = document.querySelector("#connection-updated");
    if (state === "connected") {
      title.textContent = "Worker ও GitHub সংযোগ ঠিক আছে";
      detail.textContent = "কনটেন্ট লাইব্রেরি GitHub থেকে হালনাগাদ হয়েছে। পরিবর্তন পাঠালে তা reviewable Pull Request হিসেবে যাবে।";
      const formatter = new Intl.DateTimeFormat("bn-BD", { dateStyle: "medium", timeStyle: "short" });
      updated.textContent = recordsUpdatedAt ? `সর্বশেষ যাচাই: ${formatter.format(recordsUpdatedAt)}` : "সংযোগ সক্রিয়";
      return;
    }
    if (state === "checking") {
      title.textContent = "Worker ও GitHub সংযোগ যাচাই হচ্ছে";
      detail.textContent = "কনটেন্ট তালিকা লোড হলে সংযোগের অবস্থা এখানে দেখাবে।";
      updated.textContent = recordsUpdatedAt ? "আবার যাচাই হচ্ছে…" : "এখনো যাচাই হয়নি";
      return;
    }
    title.textContent = /Resource not accessible by personal access token/i.test(error?.message || "")
      ? "GitHub token-এর অনুমতি ঠিক নেই"
      : "Worker বা GitHub সংযোগে সমস্যা হয়েছে";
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
    adminPassword = candidate;
    loginButton.disabled = true;
    loginForm.classList.remove("is-error");
    setLoginStatus("পরিচয় যাচাই হচ্ছে…", "info");
    try {
      const user = await requestJson(API.auth);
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
        showAccessError(error);
      }
    } catch (error) {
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
      loginButton.disabled = false;
    }
  }

  function signOut() {
    adminPassword = "";
    records = [];
    recordsUpdatedAt = null;
    recordsList.replaceChildren();
    document.querySelector("#account-email").textContent = "যাচাই হচ্ছে…";
    document.querySelector("#account-avatar").textContent = "E";
    adminApp.hidden = true;
    loginScreen.hidden = false;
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
      ? "প্রবন্ধটি প্রবন্ধ তালিকায় যুক্ত হবে।"
      : "সাধারণ পৃষ্ঠা তৈরি হবে; সাইটের প্রধান নেভিগেশনে স্বয়ংক্রিয়ভাবে যোগ হবে না।";
    document.querySelector("#preview-type").textContent = activeKind === "article" ? "প্রবন্ধ" : "সাধারণ পৃষ্ঠা";
    document.querySelector("#submit-button span:last-child").textContent = activeKind === "article"
      ? "Pull Request তৈরি করুন"
      : "পৃষ্ঠা প্রস্তাব করুন";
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
    activeView = ["overview", "records"].includes(view) ? view : "editor";
    document.querySelector("#overview-view").hidden = activeView !== "overview";
    document.querySelector("#editor-view").hidden = activeView !== "editor";
    document.querySelector("#records-view").hidden = activeView !== "records";
    document.querySelectorAll(".nav-link").forEach((button) => {
      const selected = button.dataset.view === activeView;
      button.classList.toggle("is-active", selected);
      if (selected) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    if (activeView === "records") {
      recordFilter.value = ["pending", "published", "article", "page"].includes(filter) ? filter : "all";
      renderRecords();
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

  function safePullUrl(value) {
    try {
      const url = new URL(value);
      return url.origin === "https://github.com" ? url.href : null;
    } catch {
      return null;
    }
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
    meta.append(makeBadge(record.pending ? `PR #${bn.format(record.pending.number)} · review` : "প্রকাশিত", record.pending ? "badge-pending" : "badge-live"));
    const slug = document.createElement("code");
    slug.textContent = `${record.slug}.html`;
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

  function makeOverviewPending(record) {
    const item = document.createElement("div");
    item.className = "overview-pending-item";
    const details = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = record.title || "শিরোনাম নেই";
    const meta = document.createElement("small");
    meta.textContent = `PR #${bn.format(record.pending.number)} · ${record.slug}.html`;
    details.append(title, meta);
    const link = document.createElement("a");
    const url = safePullUrl(record.pending.url);
    if (url) {
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "PR খুলুন ↗";
    } else {
      link.textContent = "PR লিংক নেই";
      link.setAttribute("aria-disabled", "true");
    }
    item.append(details, link);
    return item;
  }

  function renderOverview() {
    const total = records.length;
    const articleCount = records.filter((record) => record.kind === "article").length;
    const pageCount = records.filter((record) => record.kind === "page").length;
    const pending = records.filter((record) => Boolean(record.pending));
    document.querySelector("#overview-total").textContent = bn.format(total);
    document.querySelector("#overview-articles").textContent = bn.format(articleCount);
    document.querySelector("#overview-pages").textContent = bn.format(pageCount);
    document.querySelector("#overview-pending-count").textContent = bn.format(pending.length);
    document.querySelector("#overview-review-badge").textContent = bn.format(pending.length);

    const library = document.querySelector("#overview-records");
    const sample = records.slice(0, 5);
    library.replaceChildren(...sample.map(makeOverviewRecord));
    document.querySelector("#overview-empty").hidden = total !== 0;
    library.hidden = total === 0;

    const queue = document.querySelector("#overview-pending");
    queue.replaceChildren(...pending.slice(0, 4).map(makeOverviewPending));
    if (!pending.length) {
      const empty = document.createElement("p");
      empty.className = "dashboard-empty-note";
      empty.textContent = "এখন review-এর অপেক্ষায় কোনো প্রস্তাব নেই।";
      queue.append(empty);
    }
  }

  function makeRecordCard(record) {
    const card = document.createElement("article");
    card.className = "record-card";
    const details = document.createElement("div");
    details.className = "record-details";
    const eyebrow = document.createElement("div");
    eyebrow.className = "record-eyebrow";
    eyebrow.append(makeBadge(record.kind === "page" ? "সাধারণ পৃষ্ঠা" : "প্রবন্ধ", "badge-type"));
    eyebrow.append(makeBadge(record.pending ? `PR #${bn.format(record.pending.number)} · review` : "প্রকাশিত", record.pending ? "badge-pending" : "badge-live"));
    const title = document.createElement("h2");
    title.textContent = record.title || "শিরোনাম নেই";
    const excerpt = document.createElement("p");
    excerpt.className = "record-excerpt";
    excerpt.textContent = record.excerpt || "";
    const slug = document.createElement("code");
    slug.className = "record-slug";
    slug.textContent = `${record.slug}.html`;
    details.append(eyebrow, title, excerpt, slug);

    const actions = document.createElement("div");
    actions.className = "record-actions";
    const pendingUrl = safePullUrl(record.pending?.url);
    if (pendingUrl) {
      const prLink = document.createElement("a");
      prLink.className = "button button-outline button-small";
      prLink.href = pendingUrl;
      prLink.target = "_blank";
      prLink.rel = "noopener noreferrer";
      prLink.textContent = `PR #${bn.format(record.pending.number)} দেখুন ↗`;
      actions.append(prLink);
    }
    if (!record.pending) {
      const pageLink = document.createElement("a");
      pageLink.className = "text-link";
      pageLink.href = new URL(`${record.slug}.html`, SITE_ROOT).href;
      pageLink.target = "_blank";
      pageLink.rel = "noopener noreferrer";
      pageLink.textContent = "পাতা দেখুন ↗";
      actions.append(pageLink);
    }
    const edit = document.createElement("button");
    edit.className = "button button-primary button-small";
    edit.type = "button";
    edit.textContent = record.pending ? "PR-এ সম্পাদনা" : "সম্পাদনা";
    edit.addEventListener("click", () => {
      setForm(record.article);
      setEditorHeading("কনটেন্ট", "সম্পাদনা");
      if (record.pending) {
        const pullUrl = safePullUrl(record.pending.url);
        setMessage(`এই সংস্করণটি PR #${bn.format(record.pending.number)}-এ review-এর অপেক্ষায়। Save করলে একই PR হালনাগাদ হবে।`, "info", pullUrl ? {
          url: pullUrl,
          label: "Pull Request খুলুন ↗",
        } : null);
      } else {
        setMessage("প্রকাশিত পৃষ্ঠার একটি নতুন প্রস্তাব তৈরি হবে। Merge হলে বর্তমান URL-এই আপডেট হবে।", "info");
      }
      setView("editor");
    });
    actions.append(edit);
    card.append(details, actions);
    return card;
  }

  function renderRecords() {
    const query = (searchInput.value || "").trim().toLocaleLowerCase("bn-BD");
    const filter = recordFilter.value;
    const filtered = records.filter((record) => {
      const matchesQuery = `${record.title} ${record.slug} ${record.category}`.toLocaleLowerCase("bn-BD").includes(query);
      const matchesFilter = filter === "pending" ? Boolean(record.pending)
        : filter === "published" ? !record.pending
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
      : filter === "pending" ? "Review-এ থাকা কোনো কনটেন্ট পাওয়া যায়নি।"
        : filter === "published" ? "প্রকাশিত কনটেন্ট পাওয়া যায়নি।"
          : filter === "article" ? "প্রবন্ধ পাওয়া যায়নি।"
            : filter === "page" ? "সাধারণ পৃষ্ঠা পাওয়া যায়নি।"
              : "অন্য শিরোনাম বা slug দিয়ে খুঁজে দেখুন।";
    emptyAction.hidden = !noRecords;
  }

  async function loadRecords() {
    if (recordsLoading) return records;
    recordsLoading = true;
    setConnectionState("checking");
    try {
      const result = await requestJson(API.records);
      records = Array.isArray(result.records) ? result.records : [];
      recordsUpdatedAt = new Date();
      document.querySelector("#record-count").textContent = bn.format(records.length);
      renderRecords();
      renderOverview();
      setConnectionState("connected");
      return records;
    } catch (error) {
      setConnectionState("error", error);
      throw error;
    } finally {
      recordsLoading = false;
    }
  }

  async function submitForm(event) {
    event.preventDefault();
    if (busy) return;
    clearMessage();
    if (!form.checkValidity()) {
      form.reportValidity();
      setMessage("চিহ্নিত আবশ্যক ঘরগুলো পূরণ করুন এবং slug ঠিক করুন।", "warning");
      return;
    }
    const data = getFormData();
    if (!data.sections.length || data.sections.length > 16) {
      setMessage("কমপক্ষে ১টি এবং সর্বোচ্চ ১৬টি অধ্যায় থাকতে হবে।", "warning");
      return;
    }
    if (data.references.length > 24) {
      setMessage("সর্বোচ্চ ২৪টি তথ্যসূত্র যোগ করা যাবে।", "warning");
      return;
    }

    busy = true;
    submitButton.disabled = true;
    submitButton.classList.add("is-loading");
    submitButton.querySelector("span:last-child").textContent = "GitHub-এ পাঠানো হচ্ছে…";
    try {
      const result = await requestJson(API.submit, { method: "POST", body: JSON.stringify(data) });
      const pull = result.pullRequest;
      const pullLink = pull?.url && new URL(pull.url).origin === "https://github.com"
        ? { url: pull.url, label: `Pull Request #${bn.format(pull.number)} খুলুন ↗` }
        : null;
      setMessage(result.message || "Pull Request তৈরি হয়েছে।", "success", pullLink);
      if (!pullLink && result.pageUrl) {
        setMessage(`${result.message || "Pull Request তৈরি হয়েছে।"} PR-এর লিংক GitHub-এর notification-এ দেখুন।`, "success");
      }
      try { await loadRecords(); } catch { /* successful submit remains visible */ }
    } catch (error) {
      if (error.status >= 500 || /GitHub API/i.test(error.message || "")) setConnectionState("error", error);
      setMessage(friendlyBackendError(error) || "Pull Request তৈরি করা যায়নি। আবার চেষ্টা করুন।", "error");
    } finally {
      busy = false;
      submitButton.disabled = false;
      submitButton.classList.remove("is-loading");
      submitButton.querySelector("span:last-child").textContent = activeKind === "article" ? "Pull Request তৈরি করুন" : "পৃষ্ঠা প্রস্তাব করুন";
    }
  }

  function openNewContent() {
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

  document.querySelectorAll(".nav-link").forEach((button) => button.addEventListener("click", () => setView(button.dataset.view)));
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
  document.querySelector("#overview-open-pending").addEventListener("click", () => {
    searchInput.value = "";
    setView("records", "pending");
  });
  document.querySelectorAll("[data-dashboard-filter]").forEach((button) => button.addEventListener("click", () => {
    searchInput.value = "";
    setView("records", button.dataset.dashboardFilter);
  }));
  document.querySelector("#overview-refresh").addEventListener("click", (event) => refreshRecords(event.currentTarget));
  searchInput.addEventListener("input", renderRecords);
  recordFilter.addEventListener("change", renderRecords);
  form.addEventListener("input", updatePreview);
  form.addEventListener("submit", submitForm);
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
