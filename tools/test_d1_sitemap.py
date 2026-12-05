#!/usr/bin/env python3
import contextlib
import importlib.util
import io
import json
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import update_d1_sitemap as sitemap


class FakeResponse:
    status = 200

    def __init__(self, payload):
        self.body = json.dumps(payload).encode("utf-8")

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def read(self, limit):
        return self.body[:limit]


class SitemapTests(unittest.TestCase):
    def test_public_feeds_are_read_without_credentials_and_filtered(self):
        content = {
            "records": [
                {"slug": "published-article", "status": "published", "updatedAt": "2026-10-30T11:00:00Z"},
                {"slug": "private-draft", "status": "draft", "updatedAt": "2026-10-30T11:00:00Z"},
                {"slug": "bad--slug", "status": "published"},
                {"slug": "reader-" + "a" * 32, "status": "published", "publishedAt": "2026-10-29T10:00:00Z"},
            ]
        }
        submissions = {"submissions": [
            {"slug": "reader-" + "b" * 32, "publishedAt": "2026-10-31T00:00:00Z"},
            {"slug": "reader-not-an-id", "publishedAt": "2026-10-31T00:00:00Z"},
        ]}
        payloads = [content, submissions]
        calls = []

        def opener(request, timeout):
            calls.append((request, timeout))
            return FakeResponse(payloads.pop(0))

        entries = sitemap.get_dynamic_entries("https://api.example/content", "https://api.example/submissions", opener)
        self.assertEqual(set(entries), {"published-article", "reader-" + "a" * 32, "reader-" + "b" * 32})
        self.assertEqual(len(calls), 2)
        for request, timeout in calls:
            self.assertEqual(timeout, 25)
            self.assertEqual(request.get_method(), "GET")
            self.assertEqual(request.get_header("Accept"), "application/json")
            self.assertIsNone(request.get_header("X-ead-admin-token"))
        self.assertTrue(entries["published-article"].endswith("Z"))

    def test_feed_shape_and_oversized_response_fail_closed(self):
        with self.assertRaisesRegex(RuntimeError, "expected records/submissions array"):
            sitemap.published_slugs({"records": []}, {})

        class LargeResponse(FakeResponse):
            def read(self, limit):
                return b"x" * limit

        with self.assertRaisesRegex(RuntimeError, "size limit"):
            sitemap.fetch_json("https://api.example/content", lambda *_args, **_kwargs: LargeResponse({}))

    def test_sitemap_replaces_only_dynamic_reader_urls_and_keeps_public_metadata(self):
        ns = sitemap.SITEMAP_NS
        xml = f'''<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="{ns}">
  <url><loc>{sitemap.BASE}own-writing.html</loc><changefreq>weekly</changefreq><priority>0.7</priority></url>
  <url><loc>{sitemap.BASE}index.html</loc><priority>1.0</priority></url>
  <url><loc>{sitemap.BASE}own-writing.html?slug=old-article</loc><lastmod>2020-01-01</lastmod></url>
</urlset>
'''
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "sitemap.xml"
            path.write_text(xml, encoding="utf-8")
            changed = sitemap.update_sitemap(path, {
                "new-article": "2026-10-31T00:00:00Z",
                "reader-" + "a" * 32: None,
            })
            self.assertTrue(changed)
            root = ET.parse(path).getroot()
            locs = [node.findtext(f"{{{ns}}}loc") for node in root.findall(f"{{{ns}}}url")]
            self.assertIn(sitemap.BASE + "own-writing.html", locs)
            self.assertIn(sitemap.BASE + "index.html", locs)
            self.assertNotIn(sitemap.BASE + "own-writing.html?slug=old-article", locs)
            self.assertIn(sitemap.BASE + "own-writing.html?slug=new-article", locs)
            reader_url = sitemap.BASE + "own-writing.html?slug=reader-" + "a" * 32
            self.assertIn(reader_url, locs)
            dynamic = root.findall(f"{{{ns}}}url")[-2]
            self.assertEqual(dynamic.findtext(f"{{{ns}}}lastmod"), "2026-10-31T00:00:00Z")
            self.assertEqual(dynamic.findtext(f"{{{ns}}}changefreq"), "monthly")
            unchanged = path.read_bytes()
            self.assertFalse(sitemap.update_sitemap(path, {
                "new-article": "2026-10-31T00:00:00Z",
                "reader-" + "a" * 32: None,
            }))
            self.assertEqual(path.read_bytes(), unchanged)

    def test_static_site_sitemap_is_valid_xml(self):
        root = ET.parse(sitemap.SITEMAP).getroot()
        self.assertEqual(root.tag, f"{{{sitemap.SITEMAP_NS}}}urlset")
        locs = [node.findtext(f"{{{sitemap.SITEMAP_NS}}}loc") for node in root.findall(f"{{{sitemap.SITEMAP_NS}}}url")]
        self.assertIn(sitemap.BASE + "own-writing.html", locs)
        self.assertEqual(len(locs), len(set(locs)), "Static sitemap has no duplicate URLs")

    def test_static_git_date_updater_preserves_d1_record_timestamps(self):
        spec = importlib.util.spec_from_file_location("static_sitemap_updater", Path(__file__).with_name("update_sitemap.py"))
        updater = importlib.util.module_from_spec(spec)
        assert spec.loader is not None
        spec.loader.exec_module(updater)
        ns = sitemap.SITEMAP_NS
        dynamic_lastmod = "2026-10-31T00:00:00Z"
        xml = f'''<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="{ns}">
  <url><loc>{sitemap.BASE}index.html</loc></url>
  <url><loc>{sitemap.BASE}about.html</loc></url>
  <url><loc>{sitemap.BASE}own-writing.html?slug=dynamic-entry</loc><lastmod>{dynamic_lastmod}</lastmod><changefreq>monthly</changefreq></url>
</urlset>
'''
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "sitemap.xml"
            path.write_text(xml, encoding="utf-8")
            updater.SITEMAP = path
            updater.git_date = lambda rel, _today: "2026-10-30" if rel == "index.html" else "2026-10-29"
            with patch.object(sys, "argv", ["update_sitemap.py"]), contextlib.redirect_stdout(io.StringIO()):
                updater.main()
            root = ET.parse(path).getroot()
            urls = {}
            for node in root.findall(f"{{{ns}}}url"):
                loc = node.findtext(f"{{{ns}}}loc")
                urls[loc] = node.findtext(f"{{{ns}}}lastmod")
            self.assertEqual(urls[sitemap.BASE + "own-writing.html?slug=dynamic-entry"], dynamic_lastmod)
            self.assertEqual(urls[sitemap.BASE + "index.html"], "2026-10-30")
            self.assertEqual(urls[sitemap.BASE + "about.html"], "2026-10-29")


if __name__ == "__main__":
    unittest.main(verbosity=2)
