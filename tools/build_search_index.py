#!/usr/bin/env python3
"""সাইট-সার্চের সূচি বানায় — assets/search-index.js

কোনো HTML চেঞ্জ করলেই এই স্ক্রিপ্ট চালাতে হবে:

    python3 tools/build_search_index.py

সূচিতে যা ঢোকে:
  * প্রতিটি HTML পাতার মূল-বিষয়বস্তু (main) — path, শিরোনাম, সারাংশ
  * কুরআনের ১১৪টি সূরা — নাম, অর্থ, আয়াত-সংখ্যা
  * কুরআনের ৬,২৩৬টি আয়াত — ভেতরের বাংলা লেখাতেও সার্চ হয়
  * হাদিসের ৭টি কিতাব ও ৩৬১টি অধ্যায় — কর্তৃপক্ষ, হাদিস-সংখ্যা
  * ধর্মীয় গ্রন্থের অধ্যায় — গীতা, বাইবেল, বেদ ইত্যাদি

ফলাফল: একটি JS ফাইল (window.SITE_SEARCH = …) — fetch ছাড়াই লোড হয়,
তাই file:// থেকেও সার্চ কাজ করে।
"""
from __future__ import annotations

import json
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "search-index.js"

# ── HTML পাতা → মূল-বিষয়বস্তু ──────────────────────────────────
TAG_RE = re.compile(r"<[^>]+>")
SCRIPT_RE = re.compile(r"<(script|style|nav|header|footer)\b.*?</\1>", re.S | re.I)
MAIN_RE = re.compile(r"<main\b[^>]*>(.*?)</main>", re.S | re.I)
TITLE_RE = re.compile(r"<title>(.*?)</title>", re.S | re.I)
DESC_RE = re.compile(r'<meta\s+name="description"\s+content="([^"]*)"', re.I)
PUB_AT_RE = re.compile(r'<meta\s+name="ead:publish-at"\s+content="([^"]*)"', re.I)
SCHED_GATE_RE = re.compile(r"<section\b[^>]*\bdata-scheduled-gate\b[^>]*>.*?</section>", re.S | re.I)
SCHED_CARD_RE = re.compile(r"<article\b[^>]*\bdata-publish-at\b[^>]*>.*?</article>", re.S | re.I)
FEEDBACK_SECTION_RE = re.compile(r"<section\b[^>]*\bdata-article-feedback\b[^>]*>.*?</section>", re.S | re.I)
H1_RE = re.compile(r"<h1\b[^>]*>(.*?)</h1>", re.S | re.I)

# সাইট-নেভিগেশনে যেসব পাতা আছে — সেগুলোর নাম বাংলায়
PAGE_NAMES = {
    "index.html": "হোম",
    "topics.html": "বিষয়সমূহ",
    "atheism.html": "প্রবন্ধ",
    "books.html": "বই লাইব্রেরি",
    "grantho.html": "ধর্মীয় গ্রন্থ",
    "quran.html": "কুরআন",
    "hadith.html": "হাদিস",
    "ask.html": "প্রশ্ন করুন",
    "answers.html": "প্রশ্নোত্তর",
    "submit-writing.html": "নিজের লেখা যুক্তকরণ",
    "suggestions.html": "পরামর্শ",
    "about.html": "পরিচিতি",
    "contact.html": "যোগাযোগ",
    "policy.html": "উৎস ও সংশোধন নীতি",
}

SKIP_PAGES = {"404.html", "atheism-2.html", "admin.html"}  # রিডাইরেক্ট/noindex ও ব্যক্তিগত অ্যাডমিন


def clean_html(fragment: str) -> str:
    fragment = SCRIPT_RE.sub(" ", fragment)
    fragment = TAG_RE.sub(" ", fragment)
    fragment = (
        fragment.replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", '"')
        .replace("&#39;", "'")
    )
    return re.sub(r"\s+", " ", fragment).strip()


# বাংলায় একই শব্দের একাধিক প্রচলিত বানান — সার্চে সব মিলতে হবে।
# যেমন «ইয়াসীন» লিখলে «ইয়াসিন»-ও ধরা পড়বে।
_FOLD = str.maketrans({
    "\u09c0": "\u09bf",   # ী → ি  (দীর্ঘ ই → হ্রস্ব ই)
    "\u09c2": "\u09c1",   # ূ → ু  (দীর্ঘ উ → হ্রস্ব উ)
    "\u09bc": "",          # ়  নুকতা বাদ (ড়/র মিল)
    "\u09df": "\u09af",   # য় → য
    "\u09ce": "\u09a4",   # ৎ → ত
    "\u200c": "",          # ZWNJ
    "\u200d": "",          # ZWJ
})


def norm(text: str) -> str:
    """সার্চের জন্য লেখা স্বাভাবিক করি — বানান-ভিন্নতাও মিলবে।"""
    t = unicodedata.normalize("NFC", text).lower()
    return t.translate(_FOLD)


def clip_words(text: str, limit: int) -> str:
    """Cut at a word boundary, keeping Bengali graphemes intact."""
    if len(text) <= limit:
        return text
    prefix = text[:limit]
    match = re.search(r"\s+\S*$", prefix)
    if match:
        return prefix[:match.start()].rstrip() + "…"
    # A single unusually long word is better left whole than cut mid-grapheme.
    return text.split(None, 1)[0] + "…"


def build_pages() -> list[dict]:
    rows: list[dict] = []
    for path in sorted(ROOT.glob("*.html")):
        if path.name in SKIP_PAGES or re.fullmatch(r"google[0-9a-f]+\.html", path.name, re.I):
            continue
        raw = path.read_text(encoding="utf-8", errors="ignore")
        title = clean_html(TITLE_RE.search(raw).group(1)) if TITLE_RE.search(raw) else path.stem
        title = title.split("|")[0].strip()
        m = MAIN_RE.search(raw)
        frag = m.group(1) if m else raw
        frag = SCHED_GATE_RE.sub(" ", frag)
        frag = SCHED_CARD_RE.sub(" ", frag)
        frag = FEEDBACK_SECTION_RE.sub(" ", frag)
        body = clean_html(frag)
        desc = ""
        dm = DESC_RE.search(raw)
        if dm:
            desc = clean_html(dm.group(1))
        # কার্ড-শিরোনামগুলো আলাদা করে রাখি — সার্চে এগুলো ভালো ফল দেয়
        heads = [clean_html(h) for h in H1_RE.findall(frag)]
        row = {
            "t": "page",
            "u": path.name,
            "n": title or PAGE_NAMES.get(path.name, path.stem),
            "d": clip_words(desc or body, 140),
            "k": norm(body[:480]),
        }
        # The kind and visible category support search filters and related reading.
        kicker = re.search(r'<span\s+class="article-kicker"[^>]*>(.*?)</span>', raw, re.I | re.S)
        if kicker and re.search(r'class="[^"]*\barticle-body\b', raw):
            row["c"] = "article"
            row["cat"] = clean_html(kicker.group(1)).replace("প্রবন্ধ", "", 1).strip(" ·")
        elif path.name == "books.html" or path.name.startswith("book-"):
            row["c"] = "book"
        pm = PUB_AT_RE.search(raw)
        if pm and pm.group(1).strip():
            row["p"] = pm.group(1).strip()
        rows.append(row)
    # গ্রন্থ হাব ও বিশেষ গ্রন্থ-পাতা (যেগুলো রুট ফোল্ডারের বাইরে grantho/-এ)
    extra_pages = [
        ("grantho/islam.html", "ইসলাম ধর্মগ্রন্থ — কুরআন ও হাদিস", "ইসলামি ধর্মগ্রন্থ, আল-কুরআন ও সিহাহ সিত্তাহ হাদিস সংকলনের প্রবেশদ্বার।", "ইসলাম কুরআন হাদিস সিহাহ সিত্তাহ"),
        ("grantho/hindu.html", "হিন্দু ধর্মগ্রন্থ — গীতা, বেদ, উপনিষদ ও মহাভারত", "ভগবদ্গীতা, চার বেদ, উপনিষদ ও ১৮ পর্বের মহাভারত — মূল সংস্কৃত, বাংলা ও ইংরেজি অনুবাদ।", "হিন্দু সনাতন ধর্ম গীতা বেদ উপনিষদ মহাভারত"),
        ("grantho/hindu/veda.html", "চার বেদ — ঋগ্বেদ, সামবেদ, যজুর্বেদ, অথর্ববেদ", "ঋগ্বেদ, সামবেদ, শুক্ল যজুর্বেদ ও অথর্ববেদ — বাংলা, ইংরেজি ও সংস্কৃত পাঠ।", "বেদ চতুর্বেদ ঋক সাম যজুঃ অথর্ব"),
        ("grantho/jewish.html", "ইহুদি ধর্মের গ্রন্থ — তোরাহ, নেভিইম ও কেতুভিম", "তানাখের সমান্তরাল বইয়ের অধ্যায়গুলো Bible.is-এ পড়ুন।", "ইহুদি ইহুদী তানাখ তানাক তোরাহ তওরাত জবুর jewish judaism tanakh torah"),
        ("grantho/christian.html", "খ্রিস্টান ধর্মগ্রন্থ — বাংলা ও English বাইবেল", "পুরাতন ও নতুন নিয়মের সম্পূর্ণ বাংলা বাইবেল এবং ৭৩ পুস্তকের English Bible (NABRE)।", "খ্রিস্টান বাইবেল bible old new testament"),
        ("grantho/christian/english-bible.html", "English Bible — The New American Bible (73 Books)", "৭৩ পুস্তক · ১,৩৩৪ অধ্যায় · ৩৫,৪৬৬ পদ · Old & New Testament, NABRE টীকাসহ।", "english bible nabre catholic old testament new testament genesis psalms matthew revelation"),
    ]
    for u, n_txt, d_txt, k_extra in extra_pages:
        fp = ROOT / u
        if not fp.exists():
            continue
        raw = fp.read_text(encoding="utf-8", errors="ignore")
        m = MAIN_RE.search(raw)
        bbody = clean_html(m.group(1) if m else raw)
        rows.append({
            "t": "page",
            "u": u,
            "n": n_txt,
            "d": d_txt,
            "k": norm(f"{k_extra} {bbody[:320]}"),
        })
    # বৌদ্ধ গ্রন্থ হাব পাতা (PDF ও ডিজিটাল ত্রিপিটক)
    bud_hub = ROOT / "grantho" / "buddhist.html"
    if bud_hub.exists():
        braw = bud_hub.read_text(encoding="utf-8", errors="ignore")
        bm = MAIN_RE.search(braw)
        bbody = clean_html(bm.group(1) if bm else braw)
        rows.append({
            "t": "page",
            "u": "grantho/buddhist.html",
            "n": "বৌদ্ধ গ্রন্থ — ত্রিপিটক ও ধম্মপদ",
            "d": "ধম্মপদ, দীর্ঘ-মধ্যম-সংযুক্ত-অঙ্গুত্তর নিকায়, বিনয় ও ৪১ খণ্ড বাংলা ত্রিপিটক PDF",
            "k": norm("বৌদ্ধ ত্রিপিটক ধম্মপদ নিকায় বিনয় অভিধর্ম সূত্তপিটক " + bbody[:320]),
        })
    # হিন্দু মহাভারত শীর্ষ পাতা
    mbh_page = ROOT / "grantho" / "hindu" / "mahabharata.html"
    if mbh_page.exists():
        rows.append({
            "t": "page",
            "u": "grantho/hindu/mahabharata.html",
            "n": "মহাভারত — ১৮ পর্ব (বাংলা, ইংরেজি ও সংস্কৃত)",
            "d": "১৮ পর্ব · ২,০৮৮ বাংলা অধ্যায় · ২,১০৮ ইংরেজি পরিচ্ছেদ · ৯৬,৮১২ সংস্কৃত শ্লোক",
            "k": norm("মহাভারত মহাকাব্য ব্যাসদেব কালীপ্রসন্ন সিংহ গাঙ্গুলী mahabharata parva kali ganguli"),
        })
    return rows


def build_quran() -> list[dict]:
    idx = ROOT / "assets" / "quran" / "data" / "index.json"
    if not idx.exists():
        return []
    data = json.loads(idx.read_text(encoding="utf-8"))
    out = []
    for s in data.get("suras", []):
        n = s.get("n")
        name = s.get("bn") or s.get("translit") or f"সূরা {n}"
        out.append(
            {
                "t": "quran",
                "u": f"quran.html#{n}",
                "n": f"সূরা {name}",
                "d": f"{s.get('count', '?')} আয়াত · {s.get('translit', '')}".strip(" ·"),
                "k": norm(f"সূরা {name} {s.get('translit','')} {s.get('name','')} কুরআন quran sura {n}"),
            }
        )
    return out


AYAH_OUT = ROOT / "assets" / "search-ayahs.js"
GRANTHO_VERSES_OUT = ROOT / "assets" / "search-grantho.js"


def build_grantho_verses_file() -> int:
    """গীতা (৭০১ শ্লোক) ও ধম্মপদ (৪০৫ গাথা)-এর হালকা শ্লোক-সূচি — সার্চে চাহিদা-মতো লোড হয়।"""
    rows: list[list] = []
    sources = [
        (0, "gita"),
        (1, "dhammapada"),
    ]
    for code, slug in sources:
        d = ROOT / "assets" / "grantho" / "data" / slug
        if not d.is_dir():
            continue
        for f in sorted(d.glob("ch*.json"), key=lambda x: int(re.sub(r"\D", "", x.stem) or 0)):
            try:
                ch = json.loads(f.read_text(encoding="utf-8"))
            except Exception:
                continue
            cid = int(ch.get("id") or re.sub(r"\D", "", f.stem) or 0)
            for v in ch.get("verses") or []:
                vn = v.get("n")
                bn = (v.get("bn") or "").strip()
                if vn is None or not bn:
                    continue
                txt = re.sub(r"\s+", " ", bn).strip()
                rows.append([code, cid, vn, txt])
    payload = json.dumps(rows, ensure_ascii=False, separators=(",", ":"))
    GRANTHO_VERSES_OUT.write_text(
        "/* স্বয়ংক্রিয়ভাবে তৈরি — হাতে সম্পাদনা করবেন না।\n"
        "   সার্চ করলে তবেই লোড হয়। নতুন করে বানাতে: python3 tools/build_search_index.py */\n"
        f"window.SITE_GRANTHO_VERSES={payload};\n",
        encoding="utf-8",
    )
    return len(rows)


def build_ayah_file() -> int:
    """কুরআনের সব আয়াত — আলাদা ফাইলে, শুধু সার্চ করলে লোড হয়।

    ৬,২৩৬ আয়াত · ~২.৫ MB (বাংলা লেখা ৩ বাইট/অক্ষর) — তাই মূল সূচির
    সঙ্গে রাখা যায় না। এন্ট্রি সংক্ষিপ্ত অ্যারে: [সূরা, আয়াত, লেখা]।
    """
    idx_path = ROOT / "assets" / "quran" / "data" / "index.json"
    if not idx_path.exists():
        return 0
    rows: list[list] = []
    for f in sorted((ROOT / "assets" / "quran" / "data" / "suras").glob("*.json")):
        try:
            data = json.loads(f.read_text(encoding="utf-8"))
        except Exception:
            continue
        sn = data.get("n") or int(f.stem)
        for v in data.get("verses", []):
            an = v.get("a")
            bn = (v.get("bn") or "").strip()
            if an is None or not bn:
                continue
            text = re.sub(r"^\s*[০-৯0-9]+\s*[.।]\s*", "", bn)      # শুরুর নম্বর
            text = re.sub(r"\s*\[\s*[০-৯0-9]+\s*\]", "", text)     # টীকা-চিহ্ন [১]
            text = re.sub(r"\s+", " ", text).strip()
            rows.append([sn, an, text])
    payload = json.dumps(rows, ensure_ascii=False, separators=(",", ":"))
    AYAH_OUT.write_text(
        "/* স্বয়ংক্রিয়ভাবে তৈরি — হাতে সম্পাদনা করবেন না।\n"
        "   সার্চ করলে তবেই লোড হয়। নতুন করে বানাতে: python3 tools/build_search_index.py */\n"
        f"window.SITE_AYAHS={payload};\n",
        encoding="utf-8",
    )
    return len(rows)


def build_hadith() -> list[dict]:
    idx = ROOT / "assets" / "hadith" / "data" / "index.json"
    if not idx.exists():
        return []
    data = json.loads(idx.read_text(encoding="utf-8"))
    out = []
    for b in data.get("books", []):
        slug = b.get("slug")
        bname = b.get("bn") or slug
        out.append(
            {
                "t": "hadith",
                "u": f"hadith.html#{slug}:1",
                "n": bname,
                "d": f"{b.get('count', '?')}টি হাদিস · {len(b.get('chapters') or [])} অধ্যায়",
                "k": norm(f"{bname} {b.get('ar','')} {b.get('short','')} হাদিস hadith {slug}"),
            }
        )
    return out


GRANTH_LABELS = {
    "gita": "ভগবদ্গীতা",
    "bible": "বাইবেল",
    "rigveda": "ঋগ্বেদ",
    "samaveda": "সামবেদ",
    "veda": "বেদ",
    "yajurveda-shukla": "শুক্ল যজুর্বেদ",
    "atharvaveda": "অথর্ববেদ",
    "shvetashvatara": "শ্বেতাশ্বতর উপনিষদ",
    "prashna": "প্রশ্ন উপনিষদ",
    "chandogya": "ছান্দোগ্য উপনিষদ",
    "brihadaranyaka": "বৃহদারণ্যক উপনিষদ",
    "mahabharata": "মহাভারত",
    "dhammapada": "ধম্মপদ",
    "digha-nikaya": "দীর্ঘ নিকায়",
    "majjhima-nikaya": "মধ্যম নিকায়",
    "samyutta-nikaya": "সংযুক্ত নিকায়",
    "anguttara-nikaya": "অঙ্গুত্তর নিকায়",
    "vinaya-vibhanga": "ভিক্ষু বিভঙ্গ",
}

# কোন গ্রন্থ-পাতা কোন ফোল্ডারে — grantho.js `data-granth` পড়ে `#ch<N>` hash-এ
GRANTH_PAGE = {
    "gita": "grantho/hindu/gita.html",
    "rigveda": "grantho/hindu/rigveda.html",
    "samaveda": "grantho/hindu/samaveda.html",
    "veda": "grantho/hindu/veda.html",
    "yajurveda-shukla": "grantho/hindu/yajurveda-shukla.html",
    "atharvaveda": "grantho/hindu/atharvaveda.html",
    "shvetashvatara": "grantho/hindu/shvetashvatara.html",
    "prashna": "grantho/hindu/prashna.html",
    "chandogya": "grantho/hindu/chandogya.html",
    "brihadaranyaka": "grantho/hindu/brihadaranyaka.html",
    "mahabharata": "grantho/hindu/mahabharata.html",
    "bible": "grantho/christian/bible.html",
    "dhammapada": "grantho/buddhist/dhammapada.html",
    "digha-nikaya": "grantho/buddhist/digha-nikaya.html",
    "majjhima-nikaya": "grantho/buddhist/majjhima-nikaya.html",
    "samyutta-nikaya": "grantho/buddhist/samyutta-nikaya.html",
    "anguttara-nikaya": "grantho/buddhist/anguttara-nikaya.html",
    "vinaya-vibhanga": "grantho/buddhist/vinaya-vibhanga.html",
}

BUDDHIST_SLUGS = {"dhammapada", "digha-nikaya", "majjhima-nikaya",
                  "samyutta-nikaya", "anguttara-nikaya", "vinaya-vibhanga"}


def build_grantho() -> list[dict]:
    base = ROOT / "assets" / "grantho" / "data"
    if not base.is_dir():
        return []
    out = []
    for granth_dir in sorted(p for p in base.iterdir() if p.is_dir()):
        gslug = granth_dir.name
        glabel = GRANTH_LABELS.get(gslug, gslug)
        for f in sorted(granth_dir.glob("ch*.json"), key=lambda x: int(re.sub(r"\D", "", x.stem) or 0)):
            try:
                d = json.loads(f.read_text(encoding="utf-8"))
            except Exception:
                continue
            # ফাঁকা ফাইল বাদ (বাইবেলে ৫৪টি ডুপ্লিকেট শেল আছে — count=0, কোনো শ্লোক নেই)
            if not d.get("verses") or d.get("count", 0) == 0:
                continue
            cid = d.get("id") or f.stem.replace("ch", "")
            cname = d.get("bn") or f"অধ্যায় {cid}"
            testament = d.get("testament") or ""
            # বৌদ্ধ সূত্রে শুরুর প্রথাবদ্ধ «আমি এইরূপ শ্রবণ করিয়াছি» বাদ দিয়ে সূত্র-শিরোনাম রাখি
            if gslug in BUDDHIST_SLUGS:
                sutta_titles = " ".join((s.get("title") or "") for s in (d.get("suktas") or [])[:12])
                sample = (sutta_titles or (d.get("verses") or [{}])[0].get("bn", "")[:45])[:140]
            else:
                sample = " ".join((v.get("bn") or "")[:36] for v in (d.get("verses") or [])[:2])
            unit = d.get("groupWord") or "অধ্যায়"
            en_title = d.get("en") or ""
            out.append(
                {
                    "t": "grantho",
                    "u": f"{GRANTH_PAGE.get(gslug, 'grantho.html')}#ch{cid}",
                    "n": f"{glabel} — {cname}",
                    "d": f"{d.get('count', '?')}টি শ্লোক · {unit} {cid}"
                         + (f" · {testament}" if testament else ""),
                    "k": norm(f"{glabel} {cname} {en_title} {gslug.replace('-', ' ')} {cid} {testament} {sample}"),
                }
            )
    # মহাভারত: ১৮টি পর্বের সরাসরি সার্চ এন্ট্রি
    mbh_idx = base / "mahabharata" / "index.json"
    if mbh_idx.exists():
        try:
            md = json.loads(mbh_idx.read_text(encoding="utf-8"))
        except Exception:
            md = {}
        for pv in md.get("parvas") or []:
            pid = pv.get("id")
            pbn = pv.get("bn") or f"পর্ব {pid}"
            pen = pv.get("en") or ""
            ed = pv.get("editions") or {}
            bn_n = int((ed.get("bn") or {}).get("chCount") or 0)
            sa_n = int((ed.get("sa") or {}).get("shlokaCount") or 0)
            out.append({
                "t": "grantho",
                "u": f"grantho/hindu/mahabharata.html#ch{pid}",
                "n": f"মহাভারত — {pbn}",
                "d": f"{sa_n}টি শ্লোক · পর্ব {pid} · {bn_n} বাংলা অধ্যায়",
                "k": norm(f"মহাভারত {pbn} {pen} mahabharata parva {pid}"),
            })
    # English Bible: ৭৩টি পুস্তকের সরাসরি সার্চ এন্ট্রি
    en_idx = base / "bible" / "english" / "index.json"
    if en_idx.exists():
        try:
            ed = json.loads(en_idx.read_text(encoding="utf-8"))
        except Exception:
            ed = {}
        for bk in ed.get("chapters") or []:
            bid = bk.get("id")
            en_name = bk.get("en") or f"Book {bid}"
            bn_name = bk.get("bn") or ""
            cnt = int(bk.get("count") or 0)
            nch = len(bk.get("chapters") or [])
            if not cnt:
                continue
            tlabel = "New Testament" if bk.get("testament") == "new" else "Old Testament"
            out.append({
                "t": "grantho",
                "u": f"grantho/christian/english-bible.html#b{bid}c1",
                "n": f"English Bible — {en_name}",
                "d": f"{cnt}টি শ্লোক · {nch} অধ্যায় · {bn_name}",
                "k": norm(f"english bible nabre {en_name} {bn_name} {tlabel}"),
            })
    return out


def main() -> int:
    rows = build_pages() + build_quran() + build_hadith() + build_grantho()
    payload = json.dumps(rows, ensure_ascii=False, separators=(",", ":"))
    OUT.write_text(
        "/* স্বয়ংক্রিয়ভাবে তৈরি — হাতে সম্পাদনা করবেন না।\n"
        "   নতুন করে বানাতে: python3 tools/build_search_index.py */\n"
        f"window.SITE_SEARCH={payload};\n",
        encoding="utf-8",
    )
    kb = OUT.stat().st_size / 1024
    counts: dict[str, int] = {}
    for r in rows:
        counts[r["t"]] = counts.get(r["t"], 0) + 1
    print(f"✓ {OUT.relative_to(ROOT)} — {len(rows)} এন্ট্রি, {kb:.0f} KB")
    for k, v in sorted(counts.items()):
        print(f"   {k:12} {v}")

    n_ayah = build_ayah_file()
    if n_ayah:
        akb = AYAH_OUT.stat().st_size / 1024
        print(f"✓ {AYAH_OUT.relative_to(ROOT)} — {n_ayah} আয়াত, {akb:.0f} KB (শুধু সার্চে লোড হয়)")

    n_gv = build_grantho_verses_file()
    if n_gv:
        gkb = GRANTHO_VERSES_OUT.stat().st_size / 1024
        print(f"✓ {GRANTHO_VERSES_OUT.relative_to(ROOT)} — {n_gv} শ্লোক/গাথা, {gkb:.0f} KB (শুধু সার্চে লোড হয়)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
