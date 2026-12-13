"""Offline regression checks for the landing page; no calls or network requests."""
import unittest
from pathlib import Path
from html.parser import HTMLParser

class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.links = []
        self.details = 0
        self.closed = 0
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.append(attrs["id"])
        if tag == "a" and "href" in attrs:
            self.links.append(attrs["href"])
        if tag == "details":
            self.details += 1
    def handle_endtag(self, tag):
        if tag == "details":
            self.closed += 1

class ContactTests(unittest.TestCase):
    def setUp(self):
        self.page = Page()
        self.page.feed((Path(__file__).resolve().parents[1] / "index.html").read_text(encoding="utf-8"))
    def test_phone_links(self):
        phones = [x for x in self.page.links if x.startswith("tel:")]
        self.assertGreaterEqual(len(phones), 3)
        self.assertEqual(set(phones), {"tel:+48668044161"})
    def test_internal_links(self):
        self.assertEqual(len(self.page.ids), len(set(self.page.ids)))
        for link in self.page.links:
            if link.startswith("#"):
                self.assertIn(link[1:], self.page.ids)
    def test_expandable_sections(self):
        self.assertGreaterEqual(self.page.details, 12)
        self.assertEqual(self.page.details, self.page.closed)

if __name__ == "__main__":
    unittest.main()
