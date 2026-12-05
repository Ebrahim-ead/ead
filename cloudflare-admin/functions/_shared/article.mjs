export const ARTICLE_CATEGORIES = [
  "দর্শন",
  "ইতিহাস",
  "বিজ্ঞান",
  "তুলনামূলক ধর্মতত্ত্ব",
  "ধর্মগ্রন্থ ও বিজ্ঞান",
  "ইসলামের ইতিহাস",
  "অন্যান্য",
];

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const RESERVED_SLUGS = new Set([
  "index", "404", "offline", "atheism", "atheism-2", "about", "ask", "contact",
  "policy", "topics", "books", "grantho", "hadith", "quran", "sitemap", "robots",
]);

function text(value, field, { required = false, max = 5000, multiline = false } = {}) {
  if (typeof value !== "string") value = "";
  value = value.normalize("NFC").replace(/\r\n?/g, "\n");
  value = multiline ? value.replace(/[\t ]+\n/g, "\n").trim() : value.replace(/\s+/g, " ").trim();
  if (required && !value) throw new Error(`${field} আবশ্যক।`);
  if (value.length > max) throw new Error(`${field} ${max} অক্ষরের বেশি হতে পারবে না।`);
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) {
    throw new Error(`${field}-এ অগ্রহণযোগ্য নিয়ন্ত্রণ-চিহ্ন আছে।`);
  }
  return value;
}

export function validateArticle(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("প্রবন্ধের তথ্য সঠিক JSON অবজেক্ট নয়।");
  }

  const kind = input.kind === "page" ? "page" : input.kind === "article" ? "article" : "";
  if (!kind) throw new Error("ধরন article অথবা page হতে হবে।");

  const slug = text(input.slug, "Slug", { required: true, max: 64 }).toLowerCase();
  if (!SLUG_RE.test(slug) || RESERVED_SLUGS.has(slug) || /^reader-[a-f0-9]{32}$/.test(slug)) {
    throw new Error("Slug ইংরেজি ছোট হাতের অক্ষর ও hyphen দিয়ে লিখুন; যেমন: new-article।");
  }

  const category = text(input.category, "বিভাগ", { required: true, max: 60 });
  if (!ARTICLE_CATEGORIES.includes(category)) throw new Error("বিভাগের তালিকা থেকে একটি বেছে নিন।");

  const sections = Array.isArray(input.sections) ? input.sections : [];
  if (sections.length < 1 || sections.length > 16) {
    throw new Error("কমপক্ষে ১টি এবং সর্বোচ্চ ১৬টি অধ্যায় দিন।");
  }
  const normalizedSections = sections.map((section, i) => {
    if (!section || typeof section !== "object" || Array.isArray(section)) {
      throw new Error(`অধ্যায় ${i + 1}-এর তথ্য সঠিক নয়।`);
    }
    return {
      heading: text(section.heading, `অধ্যায় ${i + 1}-এর শিরোনাম`, { required: true, max: 160 }),
      body: text(section.body, `অধ্যায় ${i + 1}-এর লেখা`, { required: true, max: 7000, multiline: true }),
    };
  });

  const references = Array.isArray(input.references) ? input.references : [];
  if (references.length > 24) throw new Error("সর্বোচ্চ ২৪টি তথ্যসূত্র যোগ করা যাবে।");
  const normalizedReferences = references.map((reference, i) => {
    if (!reference || typeof reference !== "object" || Array.isArray(reference)) {
      throw new Error(`তথ্যসূত্র ${i + 1}-এর তথ্য সঠিক নয়।`);
    }
    const title = text(reference.title, `তথ্যসূত্র ${i + 1}-এর নাম`, { required: true, max: 200 });
    const rawUrl = text(reference.url, `তথ্যসূত্র ${i + 1}-এর URL`, { required: true, max: 2048 });
    let parsed;
    try { parsed = new URL(rawUrl); } catch { throw new Error(`তথ্যসূত্র ${i + 1}-এর URL সঠিক নয়।`); }
    if (parsed.protocol !== "https:" || !parsed.hostname || parsed.username || parsed.password) {
      throw new Error(`তথ্যসূত্র ${i + 1}-এর URL অবশ্যই নিরাপদ HTTPS ঠিকানা হতে হবে।`);
    }
    return { title, url: parsed.href };
  });

  const result = {
    kind,
    slug,
    title: text(input.title, "শিরোনাম", { required: true, max: 180 }),
    category,
    subtitle: text(input.subtitle, "উপশিরোনাম", { max: 220 }),
    excerpt: text(input.excerpt, "সংক্ষিপ্ত পরিচিতি", { required: true, max: 280 }),
    introduction: text(input.introduction, "ভূমিকা", { required: true, max: 7000, multiline: true }),
    sections: normalizedSections,
    conclusion: text(input.conclusion, "উপসংহার", { max: 5000, multiline: true }),
    references: normalizedReferences,
  };

  const totalChars = JSON.stringify(result).length;
  if (totalChars > 60000) throw new Error("লেখাটি খুব বড়; অনুগ্রহ করে ৬০,০০০ অক্ষরের মধ্যে রাখুন।");
  return result;
}
