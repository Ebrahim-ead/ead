const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function invalid(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function text(value, field, { required = true, max, min = 0, multiline = false } = {}) {
  if (typeof value !== "string") value = "";
  value = value.normalize("NFC").replace(/\r\n?/g, "\n");
  value = multiline
    ? value.replace(/[\t ]+\n/g, "\n").trim()
    : value.replace(/\s+/g, " ").trim();
  if (required && !value) throw invalid(`${field} আবশ্যক।`);
  if (value.length < min) throw invalid(`${field} কমপক্ষে ${min} অক্ষরের হতে হবে।`);
  if (value.length > max) throw invalid(`${field} ${max} অক্ষরের বেশি হতে পারবে না।`);
  if (CONTROL_CHARACTERS.test(value)) throw invalid(`${field}-এ অগ্রহণযোগ্য নিয়ন্ত্রণ-চিহ্ন আছে।`);
  return value;
}

export function validateFeedbackSlug(value) {
  const slug = text(value, "প্রবন্ধের slug", { max: 64 }).toLowerCase();
  if (!SLUG_RE.test(slug)) throw invalid("প্রবন্ধের slug সঠিক নয়।");
  return slug;
}

export function validatePublicComment(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw invalid("মন্তব্যের তথ্য সঠিক JSON অবজেক্ট নয়।");
  }
  const honeypot = typeof input.honeypot === "string" ? input.honeypot.trim() : "";
  if (honeypot) return { spam: true };
  return {
    spam: false,
    slug: validateFeedbackSlug(input.slug),
    name: text(input.name, "নাম", { max: 80 }),
    body: text(input.body, "মন্তব্য", { min: 2, max: 2000, multiline: true }),
  };
}

export function validateReaderQuestion(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw invalid("প্রশ্নের তথ্য সঠিক JSON অবজেক্ট নয়।");
  }
  const honeypot = typeof input.honeypot === "string" ? input.honeypot.trim() : "";
  if (honeypot) return { spam: true };
  return {
    spam: false,
    name: text(input.name, "নাম", { max: 80 }),
    contact: text(input.contact, "ইমেইল বা ফোন", { min: 3, max: 200 }),
    topic: text(input.topic, "আলোচনার বিষয়", { max: 120 }),
    religiousIdentity: text(input.religiousIdentity, "ধর্মীয় পরিচয়", { max: 100 }),
    body: text(input.body, "প্রশ্ন", { min: 8, max: 5000, multiline: true }),
  };
}

export function validateSiteSuggestion(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw invalid("পরামর্শের তথ্য সঠিক JSON অবজেক্ট নয়।");
  }
  const honeypot = typeof input.honeypot === "string" ? input.honeypot.trim() : "";
  if (honeypot) return { spam: true };
  const kind = text(input.kind, "বার্তার ধরন", { max: 20 });
  if (!["improvement", "problem"].includes(kind)) {
    throw invalid("পরামর্শের ধরন তালিকা থেকে বেছে নিন।");
  }
  const contact = text(input.contact, "যোগাযোগ", { required: false, max: 200 });
  if (contact && contact.length < 3) throw invalid("যোগাযোগের তথ্য কমপক্ষে ৩ অক্ষরের হতে হবে।");
  return {
    spam: false,
    kind,
    name: text(input.name, "নাম", { required: false, max: 80 }),
    contact,
    body: text(input.body, "পরামর্শ বা সমস্যার বিবরণ", { min: 8, max: 5000, multiline: true }),
  };
}

export function validateSuggestionDismissal(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw invalid("পরামর্শ বাতিলের তথ্য সঠিক JSON অবজেক্ট নয়।");
  }
  const id = text(input.id, "আইডি", { max: 80 });
  if (!/^[a-z0-9-]{16,80}$/i.test(id)) throw invalid("পরামর্শের আইডি সঠিক নয়।");
  return { id };
}

export function validateReaderSubmissionSlug(value) {
  const slug = text(value, "লেখার ঠিকানা", { max: 40 }).toLowerCase();
  if (!/^reader-[a-f0-9]{32}$/.test(slug)) throw invalid("লেখার ঠিকানাটি সঠিক নয়।");
  return slug;
}

export function validateReaderSubmission(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw invalid("লেখা জমার তথ্য সঠিক JSON অবজেক্ট নয়।");
  }
  const honeypot = typeof input.honeypot === "string" ? input.honeypot.trim() : "";
  if (honeypot) return { spam: true };
  if (input.publicationConsent !== true) {
    throw invalid("অনুমোদন পেলে লেখা আপনার নামসহ প্রকাশে সম্মতি আবশ্যক।");
  }
  const category = text(input.category, "বিষয়", { max: 80 });
  const allowedCategories = new Set(["দর্শন", "ইতিহাস", "বিজ্ঞান", "তুলনামূলক ধর্মতত্ত্ব", "ধর্মগ্রন্থ ও বিজ্ঞান", "ইসলামের ইতিহাস", "অন্যান্য"]);
  if (!allowedCategories.has(category)) throw invalid("তালিকা থেকে একটি বিষয় বেছে নিন।");
  const contact = text(input.contact, "ব্যক্তিগত যোগাযোগ", { required: false, max: 200 });
  if (contact && contact.length < 3) throw invalid("ব্যক্তিগত যোগাযোগ কমপক্ষে ৩ অক্ষরের হতে হবে।");
  return {
    spam: false,
    authorName: text(input.authorName, "লেখকের নাম", { max: 80 }),
    contact: contact || null,
    title: text(input.title, "শিরোনাম", { min: 3, max: 180 }),
    category,
    excerpt: text(input.excerpt, "সংক্ষিপ্ত পরিচিতি", { min: 20, max: 500, multiline: true }),
    body: text(input.body, "লেখা", { min: 100, max: 24000, multiline: true }),
    sources: text(input.sources, "তথ্যসূত্র", { required: false, max: 5000, multiline: true }),
  };
}

export function validateModerationInput(input, { question = false, submission = false } = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw invalid("Moderation-এর তথ্য সঠিক JSON অবজেক্ট নয়।");
  }
  const id = text(input.id, "আইডি", { max: 80 });
  if (!/^[a-z0-9-]{16,80}$/i.test(id)) throw invalid("আইডি সঠিক নয়।");
  const hasStatus = Object.prototype.hasOwnProperty.call(input, "status");
  const status = input.status;
  if (hasStatus && !["pending", "approved", "rejected"].includes(status)) {
    throw invalid("অবস্থা pending, approved অথবা rejected হতে হবে।");
  }
  if ((question || !submission) && !hasStatus) {
    throw invalid("Moderation-এর অবস্থা আবশ্যক।");
  }
  const result = { id };
  if (hasStatus) result.status = status;
  if (question) {
    result.answer = text(input.answer, "উত্তর", {
      required: status === "approved",
      max: 10000,
      multiline: true,
    });
  }
  if (submission && Object.prototype.hasOwnProperty.call(input, "feedback")) {
    result.feedback = text(input.feedback, "লেখকের জন্য মতামত", {
      required: false,
      max: 2000,
      multiline: true,
    });
  }
  if (submission && !hasStatus && !Object.prototype.hasOwnProperty.call(input, "feedback")) {
    throw invalid("অবস্থা বা লেখকের জন্য মতামত দিতে হবে।");
  }
  return result;
}
