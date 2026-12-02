"""Offline checks: python -m unittest discover -s tests."""
import json
import unittest
from html.parser import HTMLParser
from pathlib import Path

class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.links = []
        self.details = 0
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.append(attrs["id"])
        if tag == "a" and "href" in attrs:
            self.links.append(attrs["href"])
        if tag == "details":
            self.details += 1

class SiteTests(unittest.TestCase):
    def setUp(self):
        self.html = (Path(__file__).resolve().parents[1] / "index.html").read_text(encoding="utf-8")
        self.page = Page()
        self.page.feed(self.html)
    def test_phone_links(self):
        self.assertEqual(self.page.links.count("tel:+48668044161"), 4)
    def test_unique_ids(self):
        self.assertEqual(len(self.page.ids), len(set(self.page.ids)))
    def test_internal_links(self):
        for link in self.page.links:
            if link.startswith("#"):
                self.assertIn(link[1:], self.page.ids)
    def test_expandable_sections(self):
        self.assertEqual(self.page.details, 13)
        self.assertEqual(self.html.count("<summary>Czytaj więcej"), 12)
    def test_structured_phone(self):
        data = self.html.split('<script type="application/ld+json">', 1)[1].split("</script>", 1)[0]
        self.assertEqual(json.loads(data)["telephone"], "+48668044161")

if __name__ == "__main__":
    unittest.main()
