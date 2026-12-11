(() => {
  const API_ORIGIN = (document.documentElement.dataset.apiOrigin || "").replace(/\/+$/, "");
  const API = {
    auth: `${API_ORIGIN}/api/auth`,
    maintenance: `${API_ORIGIN}/api/content/maintenance`,
    maintenanceHistory: `${API_ORIGIN}/api/content/maintenance-history`,
    records: `${API_ORIGIN}/api/content/records`,
    deleteContent: `${API_ORIGIN}/api/content/delete`,
    submit: `${API_ORIGIN}/api/content/submit`,
    health: `${API_ORIGIN}/api/content/health`,
    activity: `${API_ORIGIN}/api/content/activity`,
    security: `${API_ORIGIN}/api/content/security-log`,
    versions: `${API_ORIGIN}/api/content/versions`,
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
  const commentSearch = document.querySelector("#comment-search");
  const questionSearch = document.querySelector("#question-search");
  const submissionSearch = document.querySelector("#submission-search");
  const submissionFilter = document.querySelector("#submission-filter");
  const suggestionSearch = document.querySelector("#suggestion-search");
  const suggestionKindFilter = document.querySelector("#suggestion-kind-filter");
  const suggestionFilter = document.querySelector("#suggestion-filter");
  let activeKind = "article";
  let records = [];
  let editingSlug = null;
  let editingBaseUpdatedAt = null;
  let editingStatus = null;
  let editorBaseline = "";
  let autosaveTimer = null;
  let suspendEditorTracking = false;
  let d1Health = null;
  let activeView = "overview";
  const AUTOSAVE_KEY = "ead.admin.editor.autosave.v1";
  const selectedFeedbackIds = {
    comments: new Set(),
    questions: new Set(),
    submissions: new Set(),
    suggestions: new Set(),
  };
  const bulkModerationRunning = new Set();
  const visibleFeedback = { comments: [], questions: [], submissions: [], suggestions: [] };
  const MAX_BULK_MODERATION = 25;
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
  let activities = [];
  let activityLoaded = false;
  let activityLoadPromise = null;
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
    if (Object.prototype.hasOwnProperty.call(data, "activityLogged")) activityLoaded = false;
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

  const maintenanceStatus = document.querySelector("#maintenance-status");
  const maintenanceForm = document.querySelector("#maintenance-form");
  const maintenanceUntil = document.querySelector("#maintenance-until");
  const maintenanceStart = document.querySelector("#maintenance-start");
  const maintenanceReason = document.querySelector("#maintenance-reason");
  const maintenanceReasonHint = document.querySelector("#maintenance-reason-hint");
  const maintenanceBadge = document.querySelector("#maintenance-badge");
  const maintenanceEnable = document.querySelector("#maintenance-enable");
  const maintenanceDisable = document.querySelector("#maintenance-disable");

  let maintenanceScheduleAvailable = false;
  let maintenanceHistoryAvailable = false;
  let maintenanceReasonAvailable = false;
  let maintenanceDuration = 30;
  let maintenanceDurationDisplay = "";
  function renderMaintenance(data) {
    maintenanceScheduleAvailable = data.scheduleAvailable === true;
    maintenanceHistoryAvailable = data.historyAvailable === true;
    maintenanceReasonAvailable = data.reasonAvailable === true;
    maintenanceReasonHint.textContent = maintenanceReasonAvailable ? "কারণ লিখলে সেটি দর্শকদের বন্ধের পাতায় দেখাবে।" : "কারণ চালু করতে Worker হালনাগাদ ও D1 migration 0010 প্রয়োজন।";
    maintenanceBadge.textContent = data.active ? "সাইট এখন বন্ধ" : data.scheduled ? "বন্ধের সময় নির্ধারিত" : "সাইট এখন চালু";
    maintenanceBadge.dataset.state = data.active ? "active" : data.scheduled ? "scheduled" : "open";
    const format = (time) => new Intl.DateTimeFormat("bn-BD", { dateStyle: "long", timeStyle: "short" }).format(new Date(time));
    const state = data.active ? `সাইট সাময়িক বন্ধ। চালু হবে: ${format(data.until)}।`
      : data.scheduled ? `সাইট এখন চালু আছে। বন্ধ হবে: ${format(data.startAt)}; আবার চালু হবে: ${format(data.until)}।`
        : "সাইট বর্তমানে চালু আছে।";
    maintenanceStatus.textContent = state + (!maintenanceScheduleAvailable ? " নির্দিষ্ট সময়ে বন্ধ করতে হালনাগাদ Worker ও D1 migration 0008 প্রয়োজন।" : "") + (!maintenanceHistoryAvailable ? " ইতিহাস সংরক্ষণ চালু করতে D1 migration 0009 প্রয়োজন; জরুরি অবস্থায় শুধু সাইট চালু করা যাবে।" : "") + " (আপনার স্থানীয় সময়)";
    maintenanceStatus.dataset.state = data.active ? "active" : data.scheduled ? "scheduled" : "open";
  }
  let maintenanceRevision = 0;
  async function loadMaintenance() {
    const revision = maintenanceRevision;
    try { const data = await requestJson(API.maintenance); if (revision === maintenanceRevision) renderMaintenance(data); }
    catch (error) {
      if (error.name !== "AbortError" && revision === maintenanceRevision) {
        maintenanceStatus.textContent = `অবস্থা জানা যায়নি: ${friendlyBackendError(error)}`;
        maintenanceBadge.textContent = "অবস্থা অজানা";
        delete maintenanceBadge.dataset.state;
      }
    }
  }
  function notifyMaintenanceChanged() {
    try {
      if (typeof window.BroadcastChannel === "function") {
        const channel = new window.BroadcastChannel("ead-maintenance-updates");
        channel.postMessage("changed");
        channel.close();
      }
    } catch (_) { /* Polling remains the cross-device fallback. */ }
  }
  async function saveMaintenance(until, startAt = null, reason = "") {
    maintenanceRevision++;
    maintenanceEnable.disabled = true;
    maintenanceDisable.disabled = true;
    try {
      renderMaintenance(await requestJson(API.maintenance, { method: "POST", body: JSON.stringify({ until, startAt, reason }) }));
      notifyMaintenanceChanged();
      if (until === null) maintenanceReason.value = "";
      loadMaintenanceHistory();
    } catch (error) {
      if (error.name !== "AbortError") {
        maintenanceStatus.textContent = `পরিবর্তন নিশ্চিত করা যায়নি। অবস্থা পরীক্ষা করুন: ${friendlyBackendError(error)}`;
        maintenanceBadge.textContent = "অবস্থা অজানা";
        delete maintenanceBadge.dataset.state;
      }
    } finally {
      maintenanceEnable.disabled = false;
      maintenanceDisable.disabled = false;
    }
  }
  maintenanceForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const start = maintenanceStart.value ? new Date(maintenanceStart.value) : null;
    const time = maintenanceDuration && !start && maintenanceUntil.value === maintenanceDurationDisplay
      ? new Date(Date.now() + maintenanceDuration * 60000) : new Date(maintenanceUntil.value);
    if (!Number.isFinite(time.getTime()) || time.getTime() <= Date.now()) {
      maintenanceStatus.textContent = "আবার চালুর জন্য ভবিষ্যতের একটি সঠিক তারিখ ও সময় নির্বাচন করুন।";
      return;
    }
    if (!maintenanceHistoryAvailable) {
      maintenanceStatus.textContent = "ইতিহাস সংরক্ষণের জন্য Worker হালনাগাদ ও D1 migration 0009 প্রয়োজন।";
      return;
    }
    if (start && !maintenanceScheduleAvailable) {
      maintenanceStatus.textContent = "সময়সূচি সংরক্ষণের আগে হালনাগাদ Worker ও D1 migration 0008 চালু করতে হবে।";
      return;
    }
    if (start && (!Number.isFinite(start.getTime()) || start.getTime() <= Date.now() || start.getTime() >= time.getTime())) {
      maintenanceStatus.textContent = "বন্ধের সময় ভবিষ্যতে এবং চালুর সময়ের আগে হতে হবে।";
      return;
    }
    const reason = maintenanceReason.value.trim();
    if (reason && !maintenanceReasonAvailable) {
      maintenanceStatus.textContent = "কারণ ও তার ইতিহাসের জন্য D1 migration 0010 প্রয়োজন; খালি রাখলে এখনই বন্ধ করা যাবে।";
      return;
    }
    saveMaintenance(time.toISOString(), start ? start.toISOString() : null, reason);
  });
  maintenanceDisable.addEventListener("click", () => {
    saveMaintenance(null);
  });
  async function loadMaintenanceHistory() {
    const status = document.querySelector("#maintenance-history-status");
    const list = document.querySelector("#maintenance-history-list");
    try {
      const data = await requestJson(API.maintenanceHistory);
      const format = (value) => new Intl.DateTimeFormat("bn-BD", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
      const labels = { scheduled: "নির্ধারিত", active: "বর্তমানে বন্ধ", completed: "সময় শেষ / চালু", cancelled: "শুরুর আগে বাতিল" };
      const cards = data.events.map((event) => {
        const card = document.createElement("article");
        card.className = "maintenance-history-item";
        const title = document.createElement("strong");
        title.textContent = event.action === "release" ? "সাইট চালু / সময়সূচি বাতিল" : `বন্ধের সময়সূচি · ${labels[event.period?.state] || "সংরক্ষিত"}`;
        const recorded = document.createElement("p");
        recorded.textContent = `পরিবর্তনের সময়: ${format(event.recordedAt)}`;
        card.append(title, recorded);
        if (event.reason) {
          const reason = document.createElement("p");
          reason.textContent = `কারণ: ${event.reason}`;
          card.append(reason);
        }
        if (event.period) {
          const period = document.createElement("p");
          period.textContent = event.period.state === "cancelled"
            ? `পরিকল্পিত বন্ধ: ${format(event.period.startAt)} · বাতিল: ${format(event.period.endAt)}`
            : `হিসাবকৃত বন্ধ: ${format(event.period.startAt)} · চালু: ${format(event.period.endAt)}`;
          card.append(period);
        }
        return card;
      });
      list.replaceChildren(...cards);
      status.textContent = cards.length ? "সময় আপনার ডিভাইসের স্থানীয় সময়ে দেখানো হয়েছে।" : "এখনো কোনো ইতিহাস সংরক্ষিত হয়নি।";
    } catch (error) {
      if (error.name === "AbortError") return;
      list.replaceChildren();
      status.textContent = `ইতিহাস পাওয়া যায়নি: ${friendlyBackendError(error)}`;
    }
  }
  function localDateTime(date) {
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }
  function setDuration(minutes) {
    maintenanceDuration = minutes;
    document.querySelectorAll("[data-maintenance-duration]").forEach((button) => {
      const selected = Number(button.dataset.maintenanceDuration) === minutes;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    if (minutes) {
      maintenanceStart.value = "";
      maintenanceDurationDisplay = localDateTime(new Date(Date.now() + minutes * 60000));
      maintenanceUntil.value = maintenanceDurationDisplay;
    } else maintenanceDurationDisplay = "";
  }
  document.querySelectorAll("[data-maintenance-duration]").forEach((button) => button.addEventListener("click", () => setDuration(Number(button.dataset.maintenanceDuration))));
  [maintenanceStart, maintenanceUntil].forEach((input) => input.addEventListener("input", () => setDuration(null)));
  document.querySelectorAll("[data-maintenance-end]").forEach((button) => button.addEventListener("click", () => {
    const start = maintenanceStart.value ? new Date(maintenanceStart.value) : new Date();
    if (!Number.isFinite(start.getTime())) { maintenanceStatus.textContent = "বন্ধের সঠিক সময় নির্বাচন করুন।"; return; }
    const end = new Date(start);
    if (button.dataset.maintenanceEnd === "tomorrow") end.setDate(end.getDate() + 1);
    else end.setTime(end.getTime() + Number(button.dataset.maintenanceEnd) * 60000);
    setDuration(null);
    maintenanceUntil.value = localDateTime(end);
  }));
  document.querySelector("#maintenance-history-refresh").addEventListener("click", loadMaintenanceHistory);
  document.querySelector("#maintenance-refresh").addEventListener("click", loadMaintenance);
  document.querySelector("#overview-open-maintenance").addEventListener("click", () => setView("maintenance"));

  function friendlyBackendError(error) {
    return typeof error === "string"
      ? error
      : error?.message || "সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।";
  }

  function activityLogWarning(result) {
    return result?.activityLogged === false
      ? " কাজটি হয়েছে, কিন্তু audit log-এ লেখা যায়নি—D1 health ও migration 0006 পরীক্ষা করুন।"
      : "";
  }

  function setConnectionState(state, error = null, health = d1Health) {
    const card = document.querySelector("#connection-card");
    if (!card) return;
    card.dataset.state = state;
    const title = document.querySelector("#connection-title");
    const detail = document.querySelector("#connection-detail");
    const updated = document.querySelector("#connection-updated");
    if (state === "connected" && health?.status === "needs_migration") {
      card.dataset.state = "warning";
      title.textContent = "D1 schema migration অসম্পূর্ণ";
      const missing = [...(health.missingTables || []), ...(health.missingTriggers || [])];
      detail.textContent = `D1-এ ${bn.format(health.presentTableCount || 0)}/${bn.format(health.expectedTableCount || 0)}টি দরকারি table আছে। অনুপস্থিত: ${missing.join(", ") || "schema objects"}। Migration list, verified backup ও checksum দেখে তারপর pending migration প্রয়োগ করুন।`;
      updated.textContent = "Migration দরকার";
      return;
    }
    if (state === "connected" && ["database_config_mismatch", "database_config_unverified"].includes(health?.status)) {
      card.dataset.state = "warning";
      title.textContent = health.status === "database_config_mismatch" ? "D1 database config মেলেনি" : "D1 database identity যাচাই বাকি";
      detail.textContent = health.status === "database_config_mismatch"
        ? `প্রত্যাশিত ${health.database?.expectedName || "eadd1"} / ${health.database?.expectedId || ""}; Wrangler config-এ ${health.database?.configuredName || "নাম নেই"} / ${health.database?.configuredId || "ID নেই"}। Dashboard ও wrangler.toml মিল না হওয়া পর্যন্ত migration করবেন না।`
        : "Worker config-এ CONTENT_DB_EXPECTED_NAME/ID নেই। Wrangler config ও Cloudflare Dashboard-এর database ID মিলিয়ে না দেখা পর্যন্ত migration করবেন না।";
      updated.textContent = "পরিচয় যাচাই বাকি";
      return;
    }
    if (state === "connected") {
      title.textContent = "Worker ও D1 সংযোগ ঠিক আছে";
      detail.textContent = health?.status === "ready"
        ? `D1 schema ${health.schemaVersion || "0006"} আছে; Wrangler config-এ ${health.database?.configuredName || "eadd1"} / ${health.database?.configuredId || ""} ঘোষিত। Runtime প্রকৃত binding ID introspect করতে পারে না। Local backup freshness Worker দেখে না—Admin README-র checksum checker ব্যবহার করুন।`
        : "কনটেন্ট লাইব্রেরি Cloudflare D1 থেকে হালনাগাদ হয়েছে। প্রকাশিত লেখা সরাসরি পাঠকের সাইটে দেখায়।";
      const formatter = new Intl.DateTimeFormat("bn-BD", { dateStyle: "medium", timeStyle: "short" });
      updated.textContent = recordsUpdatedAt ? `সর্বশেষ যাচাই: ${formatter.format(recordsUpdatedAt)}` : "সংযোগ সক্রিয়";
      return;
    }
    if (state === "checking") {
      title.textContent = "Worker ও D1 সংযোগ যাচাই হচ্ছে";
      detail.textContent = "কনটেন্ট তালিকা ও D1 schema পরীক্ষা করা হচ্ছে।";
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
        const recordsRequest = loadRecords();
        loadMaintenance();
        await recordsRequest;
      } catch (error) {
        if (session !== authSession) return;
        showAccessError(error);
      }
      if (session !== authSession) return;
      offerAutosaveRecovery(session);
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
        : error.status === 429
          ? "অনেক অনুরোধ এসেছে। এক মিনিট অপেক্ষা করে আবার চেষ্টা করুন।"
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
    if (!canLeaveEditor()) return;
    if (editorIsDirty()) persistLocalAutosave();
    window.clearTimeout(autosaveTimer);
    autosaveTimer = null;
    authSession++;
    adminPassword = "";
    maintenanceScheduleAvailable = false;
    maintenanceHistoryAvailable = false;
    maintenanceReasonAvailable = false;
    maintenanceForm.reset();
    setDuration(30);
    maintenanceStatus.textContent = "অবস্থা যাচাই হচ্ছে…";
    delete maintenanceStatus.dataset.state;
    document.querySelector("#maintenance-history-list").replaceChildren();
    document.querySelector("#maintenance-history-status").textContent = "ইতিহাস লোড হচ্ছে…";
    records = [];
    comments = [];
    questions = [];
    submissions = [];
    suggestions = [];
    feedbackLoaded = false;
    feedbackLoadPromise = null;
    suggestionsLoaded = false;
    suggestionsLoadPromise = null;
    activities = [];
    activityLoaded = false;
    activityLoadPromise = null;
    dismissingSuggestions.clear();
    bulkModerationRunning.clear();
    Object.values(selectedFeedbackIds).forEach((selection) => selection.clear());
    Object.keys(visibleFeedback).forEach((kind) => { visibleFeedback[kind] = []; });
    commentSearch.value = "";
    questionSearch.value = "";
    submissionSearch.value = "";
    suggestionSearch.value = "";
    recordsLoading = false;
    editingSlug = null;
    editingBaseUpdatedAt = null;
    editingStatus = null;
    editorBaseline = "";
    d1Health = null;
    recordsUpdatedAt = null;
    recordsList.replaceChildren();
    document.querySelector("#comments-list").replaceChildren();
    document.querySelector("#questions-list").replaceChildren();
    document.querySelector("#submissions-list").replaceChildren();
    document.querySelector("#suggestions-list").replaceChildren();
    document.querySelector("#security-list").replaceChildren();
    document.querySelector("#security-status").textContent = "লগইন করলে নিরাপত্তা লগ দেখা যাবে।";
    document.querySelector("#activity-list").replaceChildren();
    document.querySelector("#activity-status").textContent = "লগইন করলে কার্যকলাপের তালিকা দেখা যাবে।";
    document.querySelector("#activity-status").dataset.tone = "info";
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
    markEditorBaseline();
    updateVersionHistoryButton();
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
      handleEditorChange();
    });
    sectionsList.append(card);
    renumber(sectionsList, ".section-card", "অধ্যায়");
    handleEditorChange();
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
      handleEditorChange();
    });
    referencesList.append(card);
    renumber(referencesList, ".reference-card", "উৎস");
    handleEditorChange();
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

  function editorFingerprint() {
    return JSON.stringify({ editingSlug, article: getFormData() });
  }

  function editorIsDirty() {
    return Boolean(editorBaseline) && editorFingerprint() !== editorBaseline;
  }

  function setAutosaveStatus(message, tone = "") {
    const status = document.querySelector("#autosave-status");
    if (!status) return;
    status.textContent = message;
    if (tone) status.dataset.tone = tone;
    else delete status.dataset.tone;
  }

  function readLocalAutosave() {
    try {
      const raw = window.localStorage.getItem(AUTOSAVE_KEY);
      if (!raw) return null;
      const snapshot = JSON.parse(raw);
      const article = snapshot?.article;
      const isPlainObject = (value) => Boolean(value && typeof value === "object" && !Array.isArray(value));
      const isText = (value) => typeof value === "string";
      if (!snapshot || snapshot.version !== 1 || !isPlainObject(article)
        || !["article", "page"].includes(article.kind)
        || !["title", "slug", "category", "subtitle", "excerpt", "introduction", "conclusion"].every((key) => isText(article[key]))
        || !Array.isArray(article.sections) || article.sections.length > 16
        || !article.sections.every((section) => isPlainObject(section) && isText(section.heading) && isText(section.body))
        || !Array.isArray(article.references) || article.references.length > 24
        || !article.references.every((reference) => isPlainObject(reference) && isText(reference.title) && isText(reference.url))
        || !(snapshot.editingSlug == null || isText(snapshot.editingSlug))
        || !(snapshot.editingBaseUpdatedAt == null || (isText(snapshot.editingBaseUpdatedAt) && Number.isFinite(Date.parse(snapshot.editingBaseUpdatedAt))))
        || !(snapshot.editingStatus == null || ["draft", "published"].includes(snapshot.editingStatus))) return null;
      return snapshot;
    } catch {
      return null;
    }
  }

  function autosaveMatchesCurrentEditor(snapshot, article = getFormData()) {
    return Boolean(snapshot && snapshot.editingSlug === editingSlug
      && JSON.stringify(snapshot.article) === JSON.stringify(article));
  }

  function clearLocalAutosave(message = "পরিবর্তনগুলো D1-এ সংরক্ষিত।", { force = false } = {}) {
    window.clearTimeout(autosaveTimer);
    autosaveTimer = null;
    const existing = readLocalAutosave();
    if (!force && existing && !autosaveMatchesCurrentEditor(existing)) {
      setAutosaveStatus("অন্য কনটেন্টের browser autosave অক্ষত আছে; login-এর পরে সেটি পুনরুদ্ধার করা যাবে।", "info");
      return false;
    }
    try { window.localStorage.removeItem(AUTOSAVE_KEY); }
    catch { /* Storage may be disabled; server-side saves still work. */ }
    setAutosaveStatus(message);
    return true;
  }

  function clearAutosaveForSavedEditor(expectedSlug, expectedArticle, message) {
    const snapshot = readLocalAutosave();
    if (!snapshot) {
      setAutosaveStatus(message);
      return;
    }
    const matches = snapshot.editingSlug === expectedSlug
      && JSON.stringify(snapshot.article) === JSON.stringify(expectedArticle);
    if (!matches) {
      setAutosaveStatus("অন্য কনটেন্টের browser autosave অক্ষত আছে; সেটি এখনো D1-এ সংরক্ষিত নয়।", "info");
      return;
    }
    try { window.localStorage.removeItem(AUTOSAVE_KEY); }
    catch { /* Storage may be disabled; server-side saves still work. */ }
    setAutosaveStatus(message, "success");
  }

  function hasEditorContent(article = getFormData()) {
    return Boolean(editingSlug || article.title || article.slug || article.subtitle || article.excerpt || article.introduction
      || article.conclusion || article.sections.some((section) => section.heading || section.body)
      || article.references.some((reference) => reference.title || reference.url));
  }

  function persistLocalAutosave() {
    autosaveTimer = null;
    if (!editorIsDirty()) {
      clearLocalAutosave();
      return true;
    }
    const article = getFormData();
    if (!hasEditorContent(article)) {
      clearLocalAutosave("খালি নতুন কনটেন্টের জন্য browser autosave রাখা হয়নি।");
      return true;
    }
    const snapshot = {
      version: 1,
      editedAt: new Date().toISOString(),
      editingSlug,
      editingBaseUpdatedAt,
      editingStatus,
      article,
    };
    try {
      window.localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(snapshot));
      setAutosaveStatus(`এই browser-এ অটো-সেভ হয়েছে (${feedbackDate(snapshot.editedAt)})—D1-এ নয়।`, "success");
      return true;
    } catch {
      setAutosaveStatus("Browser storage-এ অটো-সেভ করা যায়নি; হারানোর আগে D1-এ খসড়া সংরক্ষণ করুন।", "error");
      return false;
    }
  }

  function noteEditorChange() {
    if (!form || suspendEditorTracking) return;
    if (!editorIsDirty()) {
      clearLocalAutosave("পরিবর্তনগুলো D1-এ সংরক্ষিত।");
      return;
    }
    setAutosaveStatus("পরিবর্তন আছে—এই browser-এ অটো-সেভ হচ্ছে; D1-এ নয়।", "info");
    window.clearTimeout(autosaveTimer);
    autosaveTimer = window.setTimeout(persistLocalAutosave, 450);
  }

  function canLeaveEditor() {
    if (busy) {
      setMessage("সংরক্ষণ চলমান—শেষ না হওয়া পর্যন্ত editor ছেড়ে যাবেন না।", "warning");
      return false;
    }
    if (!editorIsDirty()) return true;
    const leave = window.confirm("এই পরিবর্তন D1-এ নেই। Browser autosave-এ অটো-সেভ করে অন্য অংশে যাবেন? পরে login করলে পুনরুদ্ধার করা যাবে; এটি server backup নয়।");
    if (!leave) return false;
    if (!persistLocalAutosave()) {
      setMessage("Browser storage-এ অটো-সেভ হয়নি; এই editor খোলা রাখুন বা আগে D1-এ খসড়া সংরক্ষণ করুন।", "error");
      return false;
    }
    return true;
  }

  function markEditorBaseline(article = getFormData()) {
    editorBaseline = JSON.stringify({ editingSlug, article });
  }

  function handleEditorChange() {
    updatePreview();
    noteEditorChange();
  }

  function offerAutosaveRecovery(session) {
    const snapshot = readLocalAutosave();
    if (!snapshot) return;
    if (session !== authSession) return;
    const record = snapshot.editingSlug
      ? records.find((item) => item.slug === snapshot.editingSlug)
      : null;
    if (snapshot.editingSlug && !record) {
      setAutosaveStatus("এই browser-এ একটি অটো-সেভ আছে, কিন্তু তার D1 record আর পাওয়া যায়নি। Local copy মুছবেন না; slug ও server backup যাচাই করুন।", "warning");
      return;
    }
    const stale = Boolean(record && snapshot.editingBaseUpdatedAt && record.updatedAt
      && snapshot.editingBaseUpdatedAt !== record.updatedAt);
    const when = feedbackDate(snapshot.editedAt);
    const detail = stale
      ? "D1-এ এই content পরে বদলেছে। Recover করলে stale-edit সতর্কতা থাকবে; নতুন সংস্করণ পরীক্ষা না করে save করলে server 409 দেবে।"
      : "এটি শুধু এই browser-এর copy—এখনো D1-এ সংরক্ষিত নয়।";
    if (!window.confirm(`${when}-এর browser autosave পাওয়া গেছে। ${detail} Editor-এ পুনরুদ্ধার করবেন?`)) {
      setAutosaveStatus("একটি browser autosave অপেক্ষায় আছে; editor খুলে আবার login করলে পুনরুদ্ধার করতে পারবেন।", "info");
      return;
    }
    if (record) {
      openRecordEditor(record);
      editingBaseUpdatedAt = snapshot.editingBaseUpdatedAt || record.updatedAt || null;
      editingStatus = snapshot.editingStatus || record.status;
      setForm(snapshot.article);
    } else {
      openNewContent();
      setForm(snapshot.article);
    }
    setView("editor");
    setAutosaveStatus(stale
      ? `Browser autosave পুনরুদ্ধার হয়েছে (${when}); D1-এ পরিবর্তন আছে—আগে সর্বশেষ সংস্করণ মিলিয়ে নিন।`
      : `Browser autosave পুনরুদ্ধার হয়েছে (${when}); D1-এ রাখতে খসড়া সংরক্ষণ করুন।`, stale ? "warning" : "success");
    setMessage(stale
      ? "স্থানীয় পরিবর্তন ফিরেছে, কিন্তু D1-এ নতুন সংস্করণ আছে। পূর্ব সংস্করণ/লাইব্রেরি দেখে মিলিয়ে নিন; stale edit সংরক্ষণে 409 হবে।"
      : "Browser-এ থাকা অসম্পূর্ণ পরিবর্তন ফিরিয়ে আনা হয়েছে; এটি D1-এ সংরক্ষিত নয়।", stale ? "warning" : "info");
  }

  function updatePreview() {
    const data = getFormData();
    document.querySelector("#preview-title").textContent = data.title || "আপনার শিরোনাম এখানে";
    document.querySelector("#preview-subtitle").textContent = data.subtitle || "উপশিরোনাম যোগ করলে এখানে দেখা যাবে।";
    document.querySelector("#preview-excerpt").textContent = data.excerpt || "সংক্ষিপ্ত পরিচিতি যোগ করলে এখানে দেখাবে।";
    document.querySelector("#preview-category").textContent = data.category || "বিভাগ";
    const count = data.sections.filter((section) => section.heading || section.body).length;
    document.querySelector("#preview-sections").textContent = `${bn.format(count)}টি অধ্যায়`;
    document.querySelector('[data-count-for="excerpt"]').textContent = `${bn.format(data.excerpt.length)} / ২৮০`;
    const previewDialog = document.querySelector("#content-preview-dialog");
    if (previewDialog?.open) renderFullPreview(data);
  }

  function appendPreviewText(parent, rawText) {
    const text = String(rawText || "").trim();
    if (!text) return;
    text.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean).forEach((part) => {
      const paragraph = document.createElement("p");
      paragraph.className = "full-preview-paragraph";
      paragraph.textContent = part;
      parent.append(paragraph);
    });
  }

  function renderFullPreview(article = getFormData(), metadata = null) {
    const root = document.querySelector("#full-preview-content");
    root.replaceChildren();
    const heading = document.createElement("header");
    heading.className = "full-preview-header";
    const category = document.createElement("p");
    category.className = "full-preview-category";
    category.textContent = `${article.kind === "page" ? "সাধারণ পৃষ্ঠা" : "প্রবন্ধ"} · ${article.category || "বিভাগ নেই"}`;
    const title = document.createElement("h1");
    title.textContent = article.title || "আপনার শিরোনাম এখানে";
    heading.append(category, title);
    if (article.subtitle) {
      const subtitle = document.createElement("p");
      subtitle.className = "full-preview-subtitle";
      subtitle.textContent = article.subtitle;
      heading.append(subtitle);
    }
    if (metadata?.status) {
      const state = document.createElement("p");
      state.className = "full-preview-state";
      state.textContent = `সংরক্ষিত অবস্থায়: ${metadata.status === "published" ? "প্রকাশিত" : "খসড়া"}${metadata.createdAt ? ` · ${feedbackDate(metadata.createdAt)}` : ""}`;
      heading.append(state);
    }
    root.append(heading);
    if (article.excerpt) {
      const excerpt = document.createElement("p");
      excerpt.className = "full-preview-excerpt";
      excerpt.textContent = article.excerpt;
      root.append(excerpt);
    }
    if (article.introduction) {
      const introduction = document.createElement("section");
      introduction.className = "full-preview-section";
      const introTitle = document.createElement("h2");
      introTitle.textContent = "ভূমিকা";
      introduction.append(introTitle);
      appendPreviewText(introduction, article.introduction);
      root.append(introduction);
    }
    (Array.isArray(article.sections) ? article.sections : []).forEach((section) => {
      if (!section?.heading && !section?.body) return;
      const block = document.createElement("section");
      block.className = "full-preview-section";
      if (section.heading) {
        const sectionTitle = document.createElement("h2");
        sectionTitle.textContent = section.heading;
        block.append(sectionTitle);
      }
      appendPreviewText(block, section.body);
      root.append(block);
    });
    if (article.conclusion) {
      const conclusion = document.createElement("section");
      conclusion.className = "full-preview-section";
      const conclusionTitle = document.createElement("h2");
      conclusionTitle.textContent = "উপসংহার";
      conclusion.append(conclusionTitle);
      appendPreviewText(conclusion, article.conclusion);
      root.append(conclusion);
    }
    const references = (Array.isArray(article.references) ? article.references : [])
      .filter((reference) => reference?.title || reference?.url);
    if (references.length) {
      const sources = document.createElement("section");
      sources.className = "full-preview-section full-preview-references";
      const sourcesTitle = document.createElement("h2");
      sourcesTitle.textContent = "তথ্যসূত্র";
      const list = document.createElement("ol");
      references.forEach((reference) => {
        const item = document.createElement("li");
        const label = document.createElement("span");
        label.textContent = reference.title || reference.url || "উৎস";
        item.append(label);
        try {
          const url = new URL(reference.url);
          if (url.protocol === "https:") {
            const link = document.createElement("a");
            link.href = url.href;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.textContent = url.hostname;
            item.append(document.createTextNode(" · "), link);
          }
        } catch { /* Invalid URLs remain plain text until form validation. */ }
        list.append(item);
      });
      sources.append(sourcesTitle, list);
      root.append(sources);
    }
    if (!root.childElementCount) {
      const empty = document.createElement("p");
      empty.className = "full-preview-empty";
      empty.textContent = "লেখার অংশ যোগ করলে পূর্ণ preview এখানে দেখা যাবে।";
      root.append(empty);
    }
  }

  function openDialog(dialog) {
    if (!dialog) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }

  function closeDialog(dialog) {
    if (!dialog) return;
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
    else dialog.removeAttribute("open");
  }

  function updateVersionHistoryButton() {
    const button = document.querySelector("#version-history-open");
    if (button) button.hidden = !editingSlug;
  }

  function setVersionHistoryStatus(message, tone = "info") {
    const status = document.querySelector("#version-history-status");
    status.textContent = message || "";
    status.dataset.tone = tone;
  }

  function versionHistoryUrl(slug, id = null) {
    const url = new URL(API.versions);
    url.searchParams.set("slug", slug);
    if (id !== null) url.searchParams.set("id", String(id));
    return url.href;
  }

  async function loadVersionHistory() {
    const session = authSession;
    const slug = editingSlug;
    if (!slug) {
      setVersionHistoryStatus("আগে D1-এ সংরক্ষিত কনটেন্ট খুলুন।", "warning");
      return;
    }
    setVersionHistoryStatus("সংস্করণ ইতিহাস লোড হচ্ছে…", "info");
    document.querySelector("#version-history-list").replaceChildren();
    try {
      const result = await requestJson(versionHistoryUrl(slug));
      if (session !== authSession || slug !== editingSlug) return;
      const versions = Array.isArray(result.versions) ? result.versions : [];
      if (!versions.length) {
        setVersionHistoryStatus("এখনো কোনো আগের সংস্করণ নেই। কনটেন্টে পরিবর্তন সংরক্ষণ হলে ইতিহাস তৈরি হবে।", "info");
        return;
      }
      const list = document.querySelector("#version-history-list");
      list.replaceChildren(...versions.map((version) => {
        const item = document.createElement("li");
        item.className = "version-item";
        const details = document.createElement("div");
        details.className = "version-item-details";
        const name = document.createElement("strong");
        name.textContent = version.title || "শিরোনাম নেই";
        const meta = document.createElement("small");
        meta.textContent = `${feedbackDate(version.createdAt)} · ${version.status === "published" ? "প্রকাশিত" : "খসড়া"}`;
        details.append(name, meta);
        const actions = document.createElement("div");
        actions.className = "version-item-actions";
        const preview = document.createElement("button");
        preview.type = "button";
        preview.className = "button button-outline button-small";
        preview.textContent = "দেখুন";
        preview.addEventListener("click", () => previewContentVersion(version));
        const restore = document.createElement("button");
        restore.type = "button";
        restore.className = "button button-danger button-small";
        restore.textContent = "ফিরিয়ে আনুন";
        restore.addEventListener("click", () => restoreContentVersion(version, restore));
        actions.append(preview, restore);
        item.append(details, actions);
        return item;
      }));
      setVersionHistoryStatus(`${bn.format(versions.length)}টি পূর্ববর্তী সংস্করণ পাওয়া গেছে।`, "success");
    } catch (error) {
      if (session === authSession) setVersionHistoryStatus(`${friendlyBackendError(error)} Migration 0005 না থাকলে আগে D1 migration প্রয়োগ করুন।`, "error");
    }
  }

  async function previewContentVersion(version) {
    try {
      const result = await requestJson(versionHistoryUrl(editingSlug, version.id));
      renderFullPreview(result.version.article, result.version);
      closeDialog(document.querySelector("#version-history-dialog"));
      document.querySelector("#content-preview-dialog-title").textContent = "পূর্ব সংস্করণের preview";
      document.querySelector("#content-preview-note").textContent = "এটি D1-এ সংরক্ষিত আগের সংস্করণ; দেখলে বর্তমান editor বদলায় না।";
      openDialog(document.querySelector("#content-preview-dialog"));
    } catch (error) {
      setVersionHistoryStatus(friendlyBackendError(error), "error");
    }
  }

  async function restoreContentVersion(version, button) {
    if (!editingSlug || button.disabled || busy) return;
    const dirty = editorIsDirty();
    const message = `“${version.title || editingSlug}” সংস্করণটি ফিরিয়ে আনলে বর্তমান ${editingStatus === "published" ? "প্রকাশিত" : "খসড়া"} কনটেন্ট ${version.status === "published" ? "প্রকাশিত" : "খসড়া"} সংস্করণ দিয়ে প্রতিস্থাপিত হবে।${dirty ? " বর্তমান unsaved পরিবর্তনও প্রতিস্থাপিত হবে; আগে browser autosave-এ রাখা হবে." : ""} এটি কি এখনই D1-এ ফিরিয়ে আনবেন?`;
    if (!window.confirm(message)) return;
    const currentRecord = records.find((record) => record.slug === editingSlug);
    if (!currentRecord) {
      setVersionHistoryStatus("বর্তমান কনটেন্টটি লাইব্রেরিতে নেই। Refresh করে আবার চেষ্টা করুন।", "error");
      return;
    }
    if (dirty && !persistLocalAutosave()) {
      setVersionHistoryStatus("Browser storage-এ বর্তমান পরিবর্তন রাখা যায়নি; তাই rollback থামানো হয়েছে। আগে D1-এ খসড়া সংরক্ষণ করুন বা storage ঠিক করে আবার চেষ্টা করুন।", "error");
      return;
    }
    const previousSlug = editingSlug;
    const beforeArticle = getFormData();
    const matchingAutosave = autosaveMatchesCurrentEditor(readLocalAutosave(), beforeArticle);
    const previousButtonText = button.textContent;
    busy = true;
    button.disabled = true;
    button.textContent = "ফিরিয়ে আনছি…";
    setVersionHistoryStatus("সংস্করণটি stale-edit সুরক্ষাসহ D1-এ ফিরিয়ে আনা হচ্ছে…", "info");
    try {
      const loaded = await requestJson(versionHistoryUrl(previousSlug, version.id));
      if (loaded.version.slug !== previousSlug) throw new Error("সংস্করণটি বর্তমান slug-এর নয়; লাইব্রেরি রিফ্রেশ করুন।");
      const result = await requestJson(API.submit, {
        method: "POST",
        body: JSON.stringify({
          article: loaded.version.article,
          status: loaded.version.status,
          originalSlug: previousSlug,
          originalUpdatedAt: editingBaseUpdatedAt,
        }),
      });
      const saved = result.record;
      if (!saved?.article || !saved.slug) throw new Error("Worker সংরক্ষিত সংস্করণটি নিশ্চিত করেনি; লাইব্রেরি রিফ্রেশ করুন।");
      editingSlug = saved.slug;
      editingBaseUpdatedAt = saved.updatedAt || null;
      editingStatus = saved.status;
      setForm(saved.article);
      markEditorBaseline();
      records = records.filter((record) => record.slug !== previousSlug && record.slug !== saved.slug);
      records.unshift(saved);
      records.sort((left, right) => String(right.updatedAt || "").localeCompare(String(left.updatedAt || "")));
      document.querySelector("#record-count").textContent = bn.format(records.length);
      renderRecords();
      renderOverview();
      updateVersionHistoryButton();
      if (matchingAutosave) clearLocalAutosave("পূর্ব সংস্করণ D1-এ ফিরেছে; এই editor-এর browser autosave সরানো হয়েছে।", { force: true });
      else setAutosaveStatus("পূর্ব সংস্করণ D1-এ ফিরেছে; অন্য কনটেন্টের autosave থাকলে সেটি অক্ষত আছে।", "success");
      setMessage(result.message || "পূর্ববর্তী কনটেন্ট সংস্করণ ফিরিয়ে আনা হয়েছে।", "success");
      await loadVersionHistory();
    } catch (error) {
      setVersionHistoryStatus(friendlyBackendError(error), "error");
      setMessage(error.status === 409
        ? "D1-এ কনটেন্টটি ইতিমধ্যে বদলেছে। আপনার browser autosave অক্ষত আছে; লাইব্রেরি রিফ্রেশ করে সর্বশেষ সংস্করণ মিলিয়ে নিন।"
        : friendlyBackendError(error), error.status === 409 ? "warning" : "error");
    } finally {
      busy = false;
      button.disabled = false;
      button.textContent = previousButtonText;
    }
  }

  function openVersionHistory() {
    document.querySelector("#content-preview-dialog-title").textContent = "পূর্ণ কনটেন্ট preview";
    document.querySelector("#content-preview-note").textContent = "এটি আপনার বর্তমান editor-এর local preview; এখনো public নয়।";
    openDialog(document.querySelector("#version-history-dialog"));
    loadVersionHistory();
  }

  function setForm(data = null) {
    suspendEditorTracking = true;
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
    suspendEditorTracking = false;
    updateVersionHistoryButton();
  }

  function setView(view, filter = "all") {
    const nextView = ["overview", "editor", "records", "comments", "questions", "submissions", "suggestions", "activity", "security", "maintenance"].includes(view) ? view : "editor";
    if (nextView !== activeView && activeView === "editor" && busy) {
      setMessage("সংরক্ষণ চলমান—শেষ না হওয়া পর্যন্ত editor ছেড়ে যাবেন না।", "warning");
      return false;
    }
    if (nextView !== activeView && editorIsDirty() && !canLeaveEditor()) return false;
    setMobileNavigationOpen(false);
    activeView = nextView;
    document.querySelector("#overview-view").hidden = activeView !== "overview";
    document.querySelector("#editor-view").hidden = activeView !== "editor";
    document.querySelector("#records-view").hidden = activeView !== "records";
    document.querySelector("#comments-view").hidden = activeView !== "comments";
    document.querySelector("#questions-view").hidden = activeView !== "questions";
    document.querySelector("#submissions-view").hidden = activeView !== "submissions";
    document.querySelector("#suggestions-view").hidden = activeView !== "suggestions";
    document.querySelector("#activity-view").hidden = activeView !== "activity";
    document.querySelector("#security-view").hidden = activeView !== "security";
    document.querySelector("#maintenance-view").hidden = activeView !== "maintenance";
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
    if (activeView === "security") loadSecurity().catch(() => {});
    if (activeView === "activity") loadActivity({ force: true }).catch(() => {});
    if (activeView === "maintenance" && adminPassword) { if (!maintenanceUntil.value) setDuration(30); loadMaintenance(); loadMaintenanceHistory(); }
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
    if (!canLeaveEditor()) return;
    editingSlug = record.slug;
    editingBaseUpdatedAt = record.updatedAt || null;
    editingStatus = record.status || "draft";
    setEditorHeading("কনটেন্ট", "সম্পাদনা");
    setForm(record.article);
    markEditorBaseline();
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
      setRecordActionStatus(`${result.message || "কনটেন্টটি স্থায়ীভাবে মুছে ফেলা হয়েছে।"}${activityLogWarning(result)}`, result.activityLogged === false ? "warning" : "success");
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
      const [recordsResult, healthResult] = await Promise.allSettled([
        requestJson(API.records),
        requestJson(API.health),
      ]);
      if (session !== authSession) return records;
      if (recordsResult.status === "rejected") throw recordsResult.reason;
      records = Array.isArray(recordsResult.value.records) ? recordsResult.value.records : [];
      d1Health = healthResult.status === "fulfilled"
        ? healthResult.value
        : { status: "unavailable" };
      recordsUpdatedAt = new Date();
      document.querySelector("#record-count").textContent = bn.format(records.length);
      renderRecords();
      renderOverview();
      if (healthResult.status === "fulfilled") setConnectionState("connected", null, d1Health);
      else setConnectionState("error", healthResult.reason, d1Health);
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

  function normalizedSearchText(value) {
    return String(value || "").normalize("NFC").toLocaleLowerCase("bn-BD");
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

  function selectionDisabled(kind, item) {
    if (kind === "questions") return item.status === "rejected";
    if (kind === "suggestions") return item.status === "dismissed";
    return false;
  }

  function updateBulkToolbar(kind, filtered = visibleFeedback[kind]) {
    const prefix = kind === "comments" ? "comments" : kind === "questions" ? "questions"
      : kind === "submissions" ? "submissions" : "suggestions";
    const selection = selectedFeedbackIds[kind];
    const visibleIds = new Set(filtered.map((item) => String(item.id)));
    for (const id of selection) if (!visibleIds.has(String(id))) selection.delete(id);
    const eligible = filtered.filter((item) => !selectionDisabled(kind, item));
    const selected = filtered.filter((item) => selection.has(String(item.id)));
    const all = document.querySelector(`#${prefix}-select-all`);
    const count = document.querySelector(`#${prefix}-selected-count`);
    const toolbar = document.querySelector(`#${prefix}-bulk-toolbar`);
    if (toolbar) toolbar.hidden = filtered.length === 0;
    const listId = kind === "comments" ? "comments-list" : kind === "questions" ? "questions-list"
      : kind === "submissions" ? "submissions-list" : "suggestions-list";
    document.querySelectorAll(`#${listId} .feedback-select input[type="checkbox"]`).forEach((checkbox) => {
      const item = filtered.find((candidate) => String(candidate.id) === checkbox.closest(".feedback-card")?.dataset.feedbackId);
      checkbox.disabled = bulkModerationRunning.has(kind) || !item || selectionDisabled(kind, item);
    });
    if (all) {
      all.disabled = eligible.length === 0 || bulkModerationRunning.has(kind);
      all.checked = eligible.length > 0 && eligible.every((item) => selection.has(String(item.id)));
      all.indeterminate = eligible.some((item) => selection.has(String(item.id))) && !all.checked;
    }
    if (count) count.textContent = `${bn.format(selected.length)}টি নির্বাচিত (সর্বোচ্চ ${bn.format(MAX_BULK_MODERATION)}টি)`;
    const canRun = selected.length > 0 && !bulkModerationRunning.has(kind);
    const approve = document.querySelector(`#${prefix}-bulk-approve`);
    const reject = document.querySelector(`#${prefix}-bulk-reject`);
    const dismiss = document.querySelector(`#${prefix}-bulk-dismiss`);
    if (approve) approve.disabled = !canRun || (kind === "submissions" && selected.some((item) => item.publicationConsent !== true));
    if (reject) reject.disabled = !canRun || (kind === "questions" && selected.every((item) => item.status === "rejected"));
    if (dismiss) dismiss.disabled = !canRun || selected.every((item) => item.status === "dismissed");
  }

  function makeFeedbackSelection(kind, item) {
    const label = document.createElement("label");
    label.className = "feedback-select";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = selectedFeedbackIds[kind].has(String(item.id));
    checkbox.disabled = selectionDisabled(kind, item) || bulkModerationRunning.has(kind);
    checkbox.setAttribute("aria-label", `“${item.title || item.topic || item.name || item.slug || "পাঠকের জমা"}” নির্বাচন করুন`);
    checkbox.addEventListener("change", () => {
      const id = String(item.id);
      if (checkbox.checked) selectedFeedbackIds[kind].add(id);
      else selectedFeedbackIds[kind].delete(id);
      updateBulkToolbar(kind);
    });
    const text = document.createElement("span");
    text.textContent = checkbox.disabled && selectionDisabled(kind, item) ? "ইতিমধ্যে আর্কাইভ / প্রত্যাখ্যাত" : "bulk action-এর জন্য নির্বাচন";
    label.append(checkbox, text);
    return label;
  }

  function makeCommentCard(comment) {
    const card = document.createElement("article");
    card.className = "feedback-card comment-review-card";
    card.dataset.feedbackId = String(comment.id);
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
    card.append(makeFeedbackSelection("comments", comment), heading, articleLink, body, actions);
    return card;
  }

  function renderComments() {
    const list = document.querySelector("#comments-list");
    const selectedStatus = document.querySelector("#comment-filter").value;
    const query = normalizedSearchText(commentSearch.value.trim());
    const filtered = comments.filter((comment) => {
      const matchesStatus = selectedStatus === "all" || comment.status === selectedStatus;
      const searchable = normalizedSearchText(`${comment.name || ""} ${comment.body || ""} ${comment.slug || ""} ${comment.id || ""}`);
      return matchesStatus && searchable.includes(query);
    });
    visibleFeedback.comments = filtered;
    list.replaceChildren(...filtered.map(makeCommentCard));
    updateBulkToolbar("comments", filtered);
    list.hidden = filtered.length === 0;
    document.querySelector("#comments-empty").hidden = filtered.length !== 0;
    document.querySelector("#comments-total").textContent = `${bn.format(filtered.length)}টি মন্তব্য`;
    document.querySelector("#comment-pending-count").textContent = bn.format(comments.filter((comment) => comment.status === "pending").length);
    renderReviewQueue();
  }

  function makeQuestionCard(question) {
    const card = document.createElement("article");
    card.className = "feedback-card question-review-card";
    card.dataset.feedbackId = String(question.id);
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
    card.append(makeFeedbackSelection("questions", question), heading, privateDetails, body, answerLabel, privacy, actions);
    return card;
  }

  function renderQuestions() {
    const list = document.querySelector("#questions-list");
    const selectedStatus = document.querySelector("#question-filter").value;
    const query = normalizedSearchText(questionSearch.value.trim());
    const filtered = questions.filter((question) => {
      const matchesStatus = selectedStatus === "all" || question.status === selectedStatus;
      const searchable = normalizedSearchText(`${question.name || ""} ${question.topic || ""} ${question.question || ""} ${question.answer || ""} ${question.contact || ""} ${question.id || ""}`);
      return matchesStatus && searchable.includes(query);
    });
    visibleFeedback.questions = filtered;
    list.replaceChildren(...filtered.map(makeQuestionCard));
    updateBulkToolbar("questions", filtered);
    list.hidden = filtered.length === 0;
    document.querySelector("#questions-empty").hidden = filtered.length !== 0;
    document.querySelector("#questions-total").textContent = `${bn.format(filtered.length)}টি প্রশ্ন`;
    document.querySelector("#question-pending-count").textContent = bn.format(questions.filter((question) => question.status === "pending").length);
    renderReviewQueue();
  }

  function makeSubmissionCard(submission) {
    const card = document.createElement("article");
    card.className = "feedback-card submission-review-card";
    card.dataset.feedbackId = String(submission.id);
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
    card.append(makeFeedbackSelection("submissions", submission), heading, excerpt, preview, privacy, privacyNote, reviewerFeedbackLabel, reviewerFeedbackNote, actions);
    return card;
  }

  function renderSubmissions() {
    const list = document.querySelector("#submissions-list");
    const selectedStatus = submissionFilter.value;
    const query = normalizedSearchText(submissionSearch.value.trim());
    const filtered = submissions.filter((submission) => {
      const matchesStatus = selectedStatus === "all" || submission.status === selectedStatus;
      const searchable = normalizedSearchText(`${submission.title || ""} ${submission.authorName || ""} ${submission.category || ""} ${submission.excerpt || ""} ${submission.body || ""} ${submission.slug || ""}`);
      return matchesStatus && searchable.includes(query);
    });
    visibleFeedback.submissions = filtered;
    list.replaceChildren(...filtered.map(makeSubmissionCard));
    updateBulkToolbar("submissions", filtered);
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
    card.dataset.feedbackId = String(suggestion.id);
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
    card.append(makeFeedbackSelection("suggestions", suggestion), heading, privateDetails, body, privacy, actions);
    return card;
  }

  function renderSuggestions() {
    const list = document.querySelector("#suggestions-list");
    const selectedStatus = suggestionFilter.value;
    const selectedKind = suggestionKindFilter.value;
    const query = normalizedSearchText(suggestionSearch.value.trim());
    const filtered = suggestions.filter((suggestion) => {
      const matchesStatus = selectedStatus === "all" || suggestion.status === selectedStatus;
      const matchesKind = selectedKind === "all" || suggestion.kind === selectedKind;
      const searchable = normalizedSearchText(`${suggestion.kind || ""} ${suggestion.name || ""} ${suggestion.contact || ""} ${suggestion.body || ""} ${suggestion.id || ""}`);
      return matchesStatus && matchesKind && searchable.includes(query);
    });
    visibleFeedback.suggestions = filtered;
    list.replaceChildren(...filtered.map(makeSuggestionCard));
    updateBulkToolbar("suggestions", filtered);
    list.hidden = filtered.length === 0;
    document.querySelector("#suggestions-empty").hidden = filtered.length !== 0;
    document.querySelector("#suggestions-total").textContent = `${bn.format(filtered.length)}টি বার্তা`;
    const pending = suggestions.filter((suggestion) => suggestion.status === "pending").length;
    document.querySelector("#suggestion-pending-count").textContent = bn.format(pending);
  }

  async function loadSecurity() {
    const status = document.querySelector("#security-status");
    const list = document.querySelector("#security-list");
    const empty = document.querySelector("#security-empty");
    const session = authSession;
    status.textContent = "নিরাপত্তা লগ লোড হচ্ছে…";
    status.dataset.tone = "info";
    try {
      const result = await requestJson(API.security);
      if (session !== authSession) return;
      const events = Array.isArray(result.events) ? result.events : [];
      const fragment = document.createDocumentFragment();
      events.forEach((event) => {
        const item = document.createElement("li");
        item.className = "activity-item";
        const main = document.createElement("div");
        main.className = "activity-item-main";
        const title = document.createElement("strong");
        title.className = "activity-item-title";
        title.textContent = event.type === "rate_limited" ? "সীমায় আটকানো (নমুনা)" : "ভুল পাসওয়ার্ড";
        const address = document.createElement("code");
        address.className = "activity-item-entity";
        address.textContent = `IP: ${event.ip || "অজানা"}`;
        const detail = document.createElement("span");
        detail.className = "activity-item-actor";
        const location = [event.country, event.region].filter(Boolean).join(", ") || "অবস্থান অজানা";
        detail.textContent = `${location} · ${event.browser || "অজানা"} / ${event.os || "অজানা"}${event.asn ? ` · ASN ${event.asn}` : ""} · ${bn.format(Number(event.attempts) || 0)} বার`;
        const time = document.createElement("time");
        const parsed = new Date(event.lastSeen || "");
        time.dateTime = Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString();
        time.textContent = Number.isNaN(parsed.getTime()) ? "সময় অজানা" : `সর্বশেষ: ${feedbackDate(event.lastSeen)}`;
        const first = document.createElement("span");
        first.className = "activity-item-actor";
        const firstDate = new Date(event.firstSeen || "");
        first.textContent = Number.isNaN(firstDate.getTime()) ? "প্রথম সময় অজানা" : `প্রথম: ${feedbackDate(event.firstSeen)}`;
        main.append(title, address, detail, first);
        item.append(main, time);
        fragment.append(item);
      });
      list.replaceChildren(fragment);
      list.hidden = events.length === 0;
      empty.hidden = events.length !== 0;
      status.textContent = events.length ? `সর্বশেষ ${bn.format(events.length)}টি দল দেখানো হচ্ছে।` : "গত ৩০ দিনে কোনো রেকর্ড নেই।";
      status.dataset.tone = events.length ? "success" : "info";
    } catch (error) {
      if (session !== authSession) return;
      list.replaceChildren();
      empty.hidden = true;
      status.textContent = error?.message || "নিরাপত্তা লগ লোড করা যায়নি।";
      status.dataset.tone = "error";
      throw error;
    }
  }

  function activityActionLabel(action) {
    const labels = {
      "content.created": "খসড়া তৈরি",
      "content.published": "কনটেন্ট প্রকাশ",
      "content.updated": "কনটেন্ট সম্পাদনা",
      "content.unpublished": "প্রকাশ থেকে খসড়া",
      "content.deleted": "কনটেন্ট মুছে ফেলা",
      "comment.pending": "মন্তব্য pending করা",
      "comment.approved": "মন্তব্য অনুমোদন",
      "comment.rejected": "মন্তব্য প্রত্যাখ্যান",
      "question.pending": "প্রশ্নের উত্তর pending",
      "question.approved": "প্রশ্নোত্তর প্রকাশ",
      "question.rejected": "প্রশ্ন প্রত্যাখ্যান",
      "submission.reviewed": "লেখকের জন্য private মতামত সংরক্ষণ",
      "submission.pending": "পাঠকের লেখা pending করা",
      "submission.approved": "পাঠকের লেখা প্রকাশ",
      "submission.rejected": "পাঠকের লেখা প্রত্যাখ্যান",
      "suggestion.dismissed": "পরামর্শ আর্কাইভ",
    };
    return labels[action] || "অ্যাডমিন কার্যকলাপ";
  }

  function activityEntityLabel(entityType) {
    return ({
      content: "কনটেন্ট",
      comment: "মন্তব্য",
      question: "প্রশ্ন",
      submission: "পাঠকের লেখা",
      suggestion: "পরামর্শ",
    })[entityType] || "রেকর্ড";
  }

  function renderActivity() {
    const list = document.querySelector("#activity-list");
    const empty = document.querySelector("#activity-empty");
    const status = document.querySelector("#activity-status");
    const fragment = document.createDocumentFragment();
    activities.forEach((event) => {
      const item = document.createElement("li");
      item.className = "activity-item";
      const main = document.createElement("div");
      main.className = "activity-item-main";
      const title = document.createElement("strong");
      title.className = "activity-item-title";
      title.textContent = activityActionLabel(event.action);
      const entity = document.createElement("code");
      entity.className = "activity-item-entity";
      entity.textContent = `${activityEntityLabel(event.entityType)} · ${String(event.entityKey || "")}`;
      const actor = document.createElement("span");
      actor.className = "activity-item-actor";
      actor.textContent = event.actor === "admin" ? "শেয়ার করা Admin account" : "অ্যাডমিন অ্যাকাউন্ট";
      const time = document.createElement("time");
      const parsed = new Date(event.createdAt || "");
      time.dateTime = Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString();
      time.textContent = Number.isNaN(parsed.getTime()) ? "তারিখ নেই" : feedbackDate(event.createdAt);
      main.append(title, entity, actor);
      item.append(main, time);
      fragment.append(item);
    });
    list.replaceChildren(fragment);
    list.hidden = activities.length === 0;
    empty.hidden = activities.length !== 0;
    status.textContent = activities.length
      ? `সর্বশেষ ${bn.format(activities.length)}টি কাজ দেখানো হচ্ছে।`
      : "এখনো কোনো কার্যকলাপ নেই।";
    status.dataset.tone = activities.length ? "success" : "info";
  }

  async function loadActivity({ force = false } = {}) {
    if (activityLoaded && !force) return activities;
    if (activityLoadPromise) return activityLoadPromise;
    const session = authSession;
    const pending = (async () => {
      const status = document.querySelector("#activity-status");
      status.textContent = "কার্যকলাপের তালিকা লোড হচ্ছে…";
      status.dataset.tone = "info";
      try {
        const result = await requestJson(API.activity);
        if (session !== authSession) return [];
        activities = Array.isArray(result.events) ? result.events : [];
        activityLoaded = true;
        renderActivity();
        return activities;
      } catch (error) {
        if (session !== authSession) return [];
        status.textContent = friendlyBackendError(error);
        status.dataset.tone = "error";
        throw error;
      }
    })();
    activityLoadPromise = pending;
    try { return await pending; }
    finally { if (activityLoadPromise === pending) activityLoadPromise = null; }
  }

  async function refreshActivity(button) {
    const label = button.textContent;
    button.disabled = true;
    button.textContent = "হালনাগাদ হচ্ছে…";
    try {
      await loadActivity({ force: true });
    } catch {
      // The activity status contains the actionable error.
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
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
      selectedFeedbackIds.comments.delete(String(id));
      const commentMessage = status === "approved" ? "মন্তব্যটি প্রকাশিত হয়েছে।" : "মন্তব্যটি প্রত্যাখ্যাত হয়েছে; public পাতায় দেখাবে না।";
      setFeedbackStatus("comments", `${commentMessage}${activityLogWarning(result)}`, result.activityLogged === false ? "warning" : "success");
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
      selectedFeedbackIds.questions.delete(String(id));
      const questionMessage = status === "approved"
        ? "উত্তরটি প্রকাশিত হয়েছে; public প্রশ্নোত্তর পাতায় শুধু প্রশ্ন ও উত্তর দেখাবে।"
        : status === "rejected" ? "প্রশ্নটি প্রত্যাখ্যাত হয়েছে; public পাতায় দেখাবে না।" : "উত্তরটি pending খসড়া হিসেবে সংরক্ষিত হয়েছে।";
      setFeedbackStatus("questions", `${questionMessage}${activityLogWarning(result)}`, result.activityLogged === false ? "warning" : "success");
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
      const feedbackMessage = feedback
        ? "মতামত Admin-এ private নোট হিসেবে সংরক্ষিত হয়েছে। চাইলে যোগাযোগের তথ্য ব্যবহার করে আলাদাভাবে পাঠান।"
        : "সংরক্ষিত মতামত মুছে ফেলা হয়েছে।";
      setFeedbackStatus("submissions", `${feedbackMessage}${activityLogWarning(result)}`, result.activityLogged === false ? "warning" : "success");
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
      selectedFeedbackIds.submissions.delete(String(id));
      const submissionMessage = status === "approved"
        ? "লেখাটি অনুমোদিত হয়েছে এবং লেখকের দেওয়া নামসহ public পাতায় প্রকাশিত হয়েছে।"
        : "লেখাটি প্রত্যাখ্যাত/প্রকাশ থেকে সরানো হয়েছে; public API-তে আর দেখাবে না।";
      setFeedbackStatus("submissions", `${submissionMessage}${activityLogWarning(result)}`, result.activityLogged === false ? "warning" : "success");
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
      selectedFeedbackIds.suggestions.delete(String(id));
      const message = `বার্তাটি আর্কাইভ হয়েছে; এটি মুছে ফেলা হয়নি এবং ‘বাতিল করা’ ফিল্টারে থাকবে।${activityLogWarning(result)}`;
      setSuggestionStatus(message, result.activityLogged === false ? "warning" : "success");
      renderSuggestions();
    } catch (error) {
      setSuggestionStatus(friendlyBackendError(error), "error");
      button.disabled = false;
    } finally {
      dismissingSuggestions.delete(id);
    }
  }

  function setVisibleSelection(kind, checked) {
    const selection = selectedFeedbackIds[kind];
    visibleFeedback[kind].forEach((item) => {
      const id = String(item.id);
      if (selectionDisabled(kind, item)) return;
      if (checked) selection.add(id);
      else selection.delete(id);
    });
    const listId = kind === "comments" ? "comments-list" : kind === "questions" ? "questions-list"
      : kind === "submissions" ? "submissions-list" : "suggestions-list";
    document.querySelectorAll(`#${listId} .feedback-select input[type="checkbox"]`).forEach((checkbox) => {
      const card = checkbox.closest(".feedback-card");
      const item = visibleFeedback[kind].find((candidate) => String(candidate.id) === card?.dataset.feedbackId);
      if (item && !selectionDisabled(kind, item)) checkbox.checked = checked;
    });
    updateBulkToolbar(kind);
  }

  async function runBulkModeration(kind, status) {
    if (bulkModerationRunning.has(kind)) return;
    const selected = visibleFeedback[kind].filter((item) => selectedFeedbackIds[kind].has(String(item.id)));
    if (!selected.length) return;
    if (selected.length > MAX_BULK_MODERATION) {
      const message = `একবারে সর্বোচ্চ ${bn.format(MAX_BULK_MODERATION)}টি নির্বাচন করুন।`;
      if (kind === "suggestions") setSuggestionStatus(message, "warning");
      else setFeedbackStatus(kind, message, "warning");
      return;
    }
    if (kind === "questions" && status !== "rejected") return;
    if (kind === "suggestions" && status !== "dismissed") return;
    if (kind === "submissions" && status === "approved" && selected.some((item) => item.publicationConsent !== true)) {
      setFeedbackStatus(kind, "প্রকাশের সম্মতি নেই এমন লেখা bulk approval-এ অন্তর্ভুক্ত করা যাবে না।", "warning");
      return;
    }
    const actionLabel = kind === "suggestions" ? "আর্কাইভ" : status === "approved" ? "অনুমোদন / প্রকাশ" : "প্রত্যাখ্যান";
    const warning = kind === "submissions" && status === "approved"
      ? " লেখকের প্রকাশ-সম্মতি যাচাই করেই এগোবেন; ব্যক্তিগত যোগাযোগ public হবে না।"
      : kind === "questions"
        ? " Bulk action কেবল প্রত্যাখ্যান করবে; প্রশ্ন প্রকাশের জন্য প্রতিটির non-empty উত্তর আলাদাভাবে লিখুন।"
        : kind === "suggestions"
          ? " আর্কাইভ করলে বার্তা মুছে যাবে না।"
          : "";
    if (!window.confirm(`${bn.format(selected.length)}টি দৃশ্যমান নির্বাচিত item-এ “${actionLabel}” চালাবেন?${warning}`)) return;

    bulkModerationRunning.add(kind);
    updateBulkToolbar(kind);
    const successIds = new Set();
    const failures = [];
    let activityLogFailures = 0;
    const session = authSession;
    const statusNode = kind === "suggestions" ? null : document.querySelector(`#${kind}-status`);
    if (kind === "suggestions") setSuggestionStatus(`${bn.format(selected.length)}টি বার্তায় archive action চলছে…`, "info");
    else setFeedbackStatus(kind, `${bn.format(selected.length)}টি নির্বাচিত item সংরক্ষণ হচ্ছে…`, "info");
    try {
      for (const item of selected) {
        if (session !== authSession) break;
        try {
          let result;
          if (kind === "comments") {
            result = await requestJson(API.moderateComment, { method: "POST", body: JSON.stringify({ id: item.id, status }) });
            comments = comments.map((row) => row.id === item.id
              ? { ...row, status: result.comment?.status || status, moderatedAt: result.comment?.moderatedAt || "" }
              : row);
          } else if (kind === "questions") {
            result = await requestJson(API.moderateQuestion, {
              method: "POST",
              body: JSON.stringify({ id: item.id, status: "rejected", answer: item.answer || "" }),
            });
            questions = questions.map((row) => row.id === item.id
              ? { ...row, answer: result.question?.answer ?? row.answer, status: result.question?.status || "rejected", updatedAt: result.question?.updatedAt || row.updatedAt, publishedAt: null }
              : row);
          } else if (kind === "submissions") {
            result = await requestJson(API.moderateSubmission, {
              method: "POST",
              body: JSON.stringify({ id: item.id, status, feedback: item.reviewerFeedback || "" }),
            });
            const update = result.submission || {};
            submissions = submissions.map((row) => row.id === item.id
              ? { ...row, status: update.status || status, reviewerFeedback: update.reviewerFeedback ?? row.reviewerFeedback, updatedAt: update.updatedAt || row.updatedAt, moderatedAt: update.moderatedAt || row.moderatedAt, publishedAt: update.publishedAt ?? (status === "approved" ? row.publishedAt : null) }
              : row);
          } else {
            result = await requestJson(API.dismissSuggestion, { method: "POST", body: JSON.stringify({ id: item.id }) });
            const update = result.suggestion || {};
            suggestions = suggestions.map((row) => row.id === item.id
              ? { ...row, status: update.status || "dismissed", dismissedAt: update.dismissedAt || row.dismissedAt }
              : row);
          }
          if (result.activityLogged === false) activityLogFailures++;
          successIds.add(String(item.id));
          selectedFeedbackIds[kind].delete(String(item.id));
        } catch (error) {
          failures.push(error);
        }
      }
      if (session !== authSession) return;
      if (kind === "comments") renderComments();
      else if (kind === "questions") renderQuestions();
      else if (kind === "submissions") renderSubmissions();
      else renderSuggestions();
      const summary = failures.length
        ? `${bn.format(successIds.size)}টি সম্পন্ন; ${bn.format(failures.length)}টি ব্যর্থ—ব্যর্থগুলো এখনো নির্বাচিত আছে। ${friendlyBackendError(failures[0])}`
        : `${bn.format(successIds.size)}টি item-এ ${actionLabel} সম্পন্ন হয়েছে।`;
      const logNotice = activityLogFailures
        ? ` ${bn.format(activityLogFailures)}টি action audit log-এ লেখা যায়নি—D1 health ও migration 0006 পরীক্ষা করুন।`
        : "";
      const tone = failures.length ? "error" : activityLogFailures ? "warning" : "success";
      if (kind === "suggestions") setSuggestionStatus(`${summary}${logNotice}`, tone);
      else setFeedbackStatus(kind, `${summary}${logNotice}`, tone);
    } finally {
      bulkModerationRunning.delete(kind);
      if (kind === "comments") renderComments();
      else if (kind === "questions") renderQuestions();
      else if (kind === "submissions") renderSubmissions();
      else renderSuggestions();
      if (statusNode && !statusNode.textContent && !failures.length) statusNode.textContent = "";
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

    const submittedSlug = editingSlug;
    const submittedBaseUpdatedAt = editingBaseUpdatedAt;
    if (editorIsDirty()) persistLocalAutosave();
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
        body: JSON.stringify({
          article,
          status,
          originalSlug: submittedSlug,
          originalUpdatedAt: submittedBaseUpdatedAt,
        }),
      });
      const saved = result.record || {};
      const formUnchanged = JSON.stringify(getFormData()) === JSON.stringify(article);
      editingSlug = saved.slug || article.slug;
      editingBaseUpdatedAt = saved.updatedAt || null;
      editingStatus = saved.status || status;
      updateVersionHistoryButton();
      markEditorBaseline(saved.article || article);
      if (formUnchanged) {
        setForm(saved.article || article);
        markEditorBaseline();
        clearAutosaveForSavedEditor(submittedSlug, article, "পরিবর্তনগুলো D1-এ সংরক্ষিত।");
      } else {
        persistLocalAutosave();
      }
      const publishedLink = status === "published" && result.contentUrl
        ? { url: result.contentUrl, label: "প্রকাশিত পাতা খুলুন ↗" }
        : null;
      const saveMessage = result.message || (status === "published" ? "কনটেন্ট প্রকাশিত হয়েছে।" : "খসড়া সংরক্ষিত হয়েছে।");
      setMessage(`${saveMessage}${activityLogWarning(result)}`, result.activityLogged === false ? "warning" : "success", publishedLink);
      try { await loadRecords(); } catch { /* The successful save remains visible. */ }
    } catch (error) {
      if (error.status >= 500) setConnectionState("error", error);
      setMessage(friendlyBackendError(error) || "কনটেন্ট সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।", error.status === 409 ? "warning" : "error");
      if (error.status === 409) setAutosaveStatus("আপনার পরিবর্তন browser autosave-এ অক্ষত আছে; D1-এর নতুন সংস্করণ দেখে মিলিয়ে নিন।", "warning");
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
    if (!canLeaveEditor()) return;
    editingSlug = null;
    editingBaseUpdatedAt = null;
    editingStatus = null;
    setEditorHeading("নতুন কনটেন্ট", "তৈরি করুন");
    setForm({ kind: "article", category: "দর্শন", sections: [{ heading: "", body: "" }], references: [] });
    markEditorBaseline();
    updateVersionHistoryButton();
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
  window.addEventListener("beforeunload", (event) => {
    if (!editorIsDirty()) return;
    persistLocalAutosave();
    event.preventDefault();
    event.returnValue = "";
  });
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
  commentSearch.addEventListener("input", renderComments);
  document.querySelector("#comment-filter").addEventListener("change", renderComments);
  questionSearch.addEventListener("input", renderQuestions);
  document.querySelector("#question-filter").addEventListener("change", renderQuestions);
  submissionFilter.addEventListener("change", renderSubmissions);
  submissionSearch.addEventListener("input", renderSubmissions);
  suggestionSearch.addEventListener("input", renderSuggestions);
  suggestionKindFilter.addEventListener("change", renderSuggestions);
  suggestionFilter.addEventListener("change", renderSuggestions);
  ["comments", "questions", "submissions", "suggestions"].forEach((kind) => {
    document.querySelector(`#${kind}-select-all`).addEventListener("change", (event) => setVisibleSelection(kind, event.currentTarget.checked));
  });
  document.querySelector("#comments-bulk-approve").addEventListener("click", () => runBulkModeration("comments", "approved"));
  document.querySelector("#comments-bulk-reject").addEventListener("click", () => runBulkModeration("comments", "rejected"));
  document.querySelector("#questions-bulk-reject").addEventListener("click", () => runBulkModeration("questions", "rejected"));
  document.querySelector("#submissions-bulk-approve").addEventListener("click", () => runBulkModeration("submissions", "approved"));
  document.querySelector("#submissions-bulk-reject").addEventListener("click", () => runBulkModeration("submissions", "rejected"));
  document.querySelector("#suggestions-bulk-dismiss").addEventListener("click", () => runBulkModeration("suggestions", "dismissed"));
  document.querySelector("#comments-refresh").addEventListener("click", (event) => refreshFeedback(event.currentTarget));
  document.querySelector("#questions-refresh").addEventListener("click", (event) => refreshFeedback(event.currentTarget));
  document.querySelector("#submissions-refresh").addEventListener("click", (event) => refreshFeedback(event.currentTarget));
  document.querySelector("#suggestions-refresh").addEventListener("click", (event) => refreshSuggestions(event.currentTarget));
  document.querySelector("#security-refresh").addEventListener("click", () => loadSecurity().catch(() => {}));
  document.querySelector("#activity-refresh").addEventListener("click", (event) => refreshActivity(event.currentTarget));
  form.addEventListener("input", handleEditorChange);
  form.addEventListener("change", handleEditorChange);
  form.addEventListener("submit", (event) => submitForm(event, "published"));
  draftButton.addEventListener("click", () => submitForm(null, "draft"));
  document.querySelector("#full-preview-open").addEventListener("click", () => {
    document.querySelector("#content-preview-dialog-title").textContent = "পূর্ণ কনটেন্ট preview";
    document.querySelector("#content-preview-note").textContent = "এটি আপনার বর্তমান editor-এর local preview; এখনো public নয়।";
    renderFullPreview(getFormData());
    openDialog(document.querySelector("#content-preview-dialog"));
  });
  document.querySelector("#content-preview-close").addEventListener("click", () => closeDialog(document.querySelector("#content-preview-dialog")));
  document.querySelector("#version-history-open").addEventListener("click", openVersionHistory);
  document.querySelector("#version-history-close").addEventListener("click", () => closeDialog(document.querySelector("#version-history-dialog")));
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
  markEditorBaseline();
  updateVersionHistoryButton();
})();
