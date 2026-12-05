#!/usr/bin/env python3
"""Refresh public D1 reader URLs in sitemap.xml without exposing private data.

The API feeds contain published content summaries and approved reader-writing
summaries only. Requests contain no credentials; malformed feeds fail closed so
an outage cannot erase previously indexed URLs.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import tempfile
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any, Callable

ROOT = Path(__file__).resolve().parent.parent
SITEMAP = ROOT / "sitemap.xml"
BASE = "https://ebrahim-ead.github.io/ead/"
CONTENT_URL = "https://ead-content-admin.www-mdrazu55555.workers.dev/api/public/content"
SUBMISSIONS_URL = "https://ead-content-admin.www-mdrazu55555.workers.dev/api/public/submissions"
SITEMAP_NS = "http://www.sitemaps.org/schemas/sitemap/0.9"
ET.register_namespace("", SITEMAP_NS)
SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
READER_SLUG_RE = re.compile(r"^reader-[a-f0-9]{32}$")
MAX_RESPONSE_BYTES = 2_000_000


def fetch_json(url: str, opener: Callable[..., Any] = urllib.request.urlopen) -> dict[str, Any]:
    request = urllib.request.Request(
        url,
        headers={"Accept": "application/json", "User-Agent": "EAD-public-sitemap/1.0"},
        method="GET",
    )
    try:
        with opener(request, timeout=25) as response:
            status = getattr(response, "status", 200)
            if status != 200:
                raise RuntimeError(f"Public content API returned HTTP {status}.")
            body = response.read(MAX_RESPONSE_BYTES + 1)
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise RuntimeError(f"Could not read the public content API: {exc}") from exc
    if len(body) > MAX_RESPONSE_BYTES:
        raise RuntimeError("Public content API response exceeded the safe size limit.")
    try:
        payload = json.loads(body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise RuntimeError("Public content API did not return valid UTF-8 JSON.") from exc
    if not isinstance(payload, dict):
        raise RuntimeError("Public content API response must be a JSON object.")
    return payload


def normalized_lastmod(*values: Any) -> str | None:
    for value in values:
        if not isinstance(value, str) or not value.strip():
            continue
        try:
            parsed = dt.datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
        except ValueError:
            continue
        if parsed.tzinfo is None:
            continue
        parsed = parsed.astimezone(dt.timezone.utc)
        if parsed > dt.datetime.now(dt.timezone.utc) + dt.timedelta(minutes=5):
            continue
        return parsed.isoformat(timespec="seconds").replace("+00:00", "Z")
    return None


def published_slugs(content_payload: dict[str, Any], submissions_payload: dict[str, Any]) -> dict[str, str | None]:
    content_rows = content_payload.get("records")
    submission_rows = submissions_payload.get("submissions")
    if not isinstance(content_rows, list) or not isinstance(submission_rows, list):
        raise RuntimeError("A public sitemap feed is missing its expected records/submissions array.")

    entries: dict[str, str | None] = {}
    for row in content_rows:
        if not isinstance(row, dict) or row.get("status") != "published":
            continue
        slug = row.get("slug")
        if not isinstance(slug, str) or not SLUG_RE.fullmatch(slug):
            continue
        entries[slug] = normalized_lastmod(row.get("updatedAt"), row.get("publishedAt"))

    for row in submission_rows:
        if not isinstance(row, dict):
            continue
        slug = row.get("slug")
        if not isinstance(slug, str) or not READER_SLUG_RE.fullmatch(slug):
            continue
        entries.setdefault(slug, normalized_lastmod(row.get("publishedAt")))
    return entries


def get_dynamic_entries(content_url: str = CONTENT_URL, submissions_url: str = SUBMISSIONS_URL,
                        opener: Callable[..., Any] = urllib.request.urlopen) -> dict[str, str | None]:
    content = fetch_json(content_url, opener)
    submissions = fetch_json(submissions_url, opener)
    return published_slugs(content, submissions)


def update_sitemap(path: Path, entries: dict[str, str | None]) -> bool:
    try:
        tree = ET.parse(path)
    except (ET.ParseError, OSError) as exc:
        raise RuntimeError(f"Could not parse existing sitemap: {exc}") from exc
    root = tree.getroot()
    if root.tag != f"{{{SITEMAP_NS}}}urlset":
        raise RuntimeError("Existing sitemap does not have the standard sitemap urlset root.")

    dynamic_prefix = BASE + "own-writing.html?slug="
    for node in list(root.findall(f"{{{SITEMAP_NS}}}url")):
        loc = node.find(f"{{{SITEMAP_NS}}}loc")
        if loc is not None and (loc.text or "").startswith(dynamic_prefix):
            root.remove(node)

    for slug, lastmod in sorted(entries.items()):
        url_node = ET.SubElement(root, f"{{{SITEMAP_NS}}}url")
        loc = ET.SubElement(url_node, f"{{{SITEMAP_NS}}}loc")
        loc.text = f"{BASE}own-writing.html?slug={slug}"
        if lastmod:
            ET.SubElement(url_node, f"{{{SITEMAP_NS}}}lastmod").text = lastmod
        ET.SubElement(url_node, f"{{{SITEMAP_NS}}}changefreq").text = "monthly"
        ET.SubElement(url_node, f"{{{SITEMAP_NS}}}priority").text = "0.6"

    ET.indent(tree, space="  ")
    content = ET.tostring(root, encoding="utf-8", xml_declaration=True) + b"\n"
    if path.read_bytes() == content:
        return False
    temporary: str | None = None
    try:
        with tempfile.NamedTemporaryFile("wb", dir=path.parent, prefix=f".{path.name}.", delete=False) as output:
            temporary = output.name
            output.write(content)
            output.flush()
            os.fsync(output.fileno())
        os.replace(temporary, path)
        temporary = None
    finally:
        if temporary:
            Path(temporary).unlink(missing_ok=True)
    return True


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--content-url", default=CONTENT_URL)
    parser.add_argument("--submissions-url", default=SUBMISSIONS_URL)
    parser.add_argument("--sitemap", type=Path, default=SITEMAP)
    args = parser.parse_args()
    entries = get_dynamic_entries(args.content_url, args.submissions_url)
    changed = update_sitemap(args.sitemap, entries)
    print(f"D1 sitemap: {len(entries)} public reader URL(s); {'updated' if changed else 'already current'}.")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except RuntimeError as error:
        raise SystemExit(str(error))
