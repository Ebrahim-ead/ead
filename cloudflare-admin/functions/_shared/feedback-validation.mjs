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

export function validateModerationInput(input, { question = false } = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw invalid("Moderation-এর তথ্য সঠিক JSON অবজেক্ট নয়।");
  }
  const id = text(input.id, "আইডি", { max: 80 });
  if (!/^[a-z0-9-]{16,80}$/i.test(id)) throw invalid("আইডি সঠিক নয়।");
  const status = input.status;
  if (!["pending", "approved", "rejected"].includes(status)) {
    throw invalid("অবস্থা pending, approved অথবা rejected হতে হবে।");
  }
  const result = { id, status };
  if (question) {
    result.answer = text(input.answer, "উত্তর", {
      required: status === "approved",
      max: 10000,
      multiline: true,
    });
  }
  return result;
}
