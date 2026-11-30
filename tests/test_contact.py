"""Offline regression checks for the public contact page."""
import unittest
from html.parser import HTMLParser
from pathlib import Path
import json

class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links=[]; self.ids=[]; self.summaries=0; self.details=0
    def handle_starttag(self, tag, attrs):
        a=dict(attrs)
        if 'id' in a: self.ids.append(a['id'])
        if tag=='a': self.links.append(a)
        if tag=='summary': self.summaries+=1
        if tag=='details': self.details+=1

class ContactTests(unittest.TestCase):
    def setUp(self):
        self.html=(Path(__file__).resolve().parents[1]/'index.html').read_text(encoding='utf-8')
        self.page=Page()
        self.page.feed(self.html)
    def test_phone_consistency(self):
        phones=[a['href'] for a in self.page.links if a.get('href','').startswith('tel:')]
        self.assertGreaterEqual(len(phones),3)
        self.assertEqual(set(phones),{'tel:+48668044161'})
    def test_navigation(self):
        self.assertEqual(len(self.page.ids),len(set(self.page.ids)))
        for a in self.page.links:
            href=a.get('href','')
            if href.startswith('#'): self.assertIn(href[1:],self.page.ids)
    def test_expandable_sections(self):
        self.assertGreaterEqual(self.page.details,12)
        self.assertEqual(self.page.details,self.page.summaries)
    def test_sticky_call(self):
        self.assertTrue(any('sticky' in a.get('class','').split() and a.get('href')=='tel:+48668044161' for a in self.page.links))

if __name__=='__main__': unittest.main()
