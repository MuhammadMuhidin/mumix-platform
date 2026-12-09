"""Assert actual server-rendered HTML from a disposable HTTP response.

The caller must use fail-on-error HTTP retrieval. No live customer data or
external WhatsApp requests are needed.
"""
from html.parser import HTMLParser
import re
import sys


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.footer = False
        self.footers = 0
        self.links = []
        self.link = None
        self.year = False
        self.password = False
        self.error = False
        self.heading = False
        self.text = []

    def handle_starttag(self, tag, pairs):
        attrs = dict(pairs)
        if tag == "template" and ("data-dgst" in attrs or "data-next-error" in attrs):
            self.error = True
        if tag == "h1":
            self.heading = True
        if tag == "input" and attrs.get("type") == "password":
            self.password = True
        if tag == "footer" and "mumix-ecosystem-footer" in (attrs.get("class") or "").split():
            self.footer = True
            self.footers += 1
        if self.footer:
            if "data-mumix-copyright-year" in attrs:
                self.year = True
            if tag == "a":
                self.link = [attrs, []]
                self.links.append(self.link)

    def handle_endtag(self, tag):
        if tag == "a":
            self.link = None
        if tag == "footer":
            self.footer = False

    def handle_data(self, data):
        if self.link is not None:
            self.link[1].append(data)
        self.text.append(data)


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def verify(html, mode):
    page = Page()
    page.feed(html)
    page.close()
    require(bool(html.strip()), "Empty HTTP response")
    require(not page.error, "Next.js streamed a rendering error")
    if mode == "login":
        require(page.heading and page.password, "Login form did not render")
    elif mode == "page":
        require(page.heading, "Page heading did not render")
    elif mode == "footer":
        require(page.footers == 1 and page.year, "Expected one rendered MUMIX footer and copyright year")
        links = {attrs.get("href"): (attrs, " ".join("".join(parts).split()))
                 for attrs, parts in page.links}
        require(len(page.links) == 3 and len(links) == 3, "Unexpected footer links")
        wa = links.get("https://wa.me/6288808309366")
        require(wa is not None, "Missing WhatsApp footer link")
        require(wa[1] == "WhatsApp" and wa[0].get("target") == "_blank"
                and {"noopener", "noreferrer"} <= set((wa[0].get("rel") or "").split()),
                "WhatsApp link must match Wedding checkout handling")
        email = links.get("mailto:dummy.porpose@gmail.com")
        require(email is not None and email[1] == "Email", "Missing Email footer link")
        copyright = links.get("https://www.mumix.biz.id/")
        require(copyright is not None and re.fullmatch(r"© 2022–\d{4} MUMIX", copyright[1]),
                "Copyright must link to the MUMIX home page")
    else:
        raise SystemExit("Unknown page assertion mode")
    print("HTTP rendered page OK: " + mode)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: assert-page.py footer|login|page < response.html")
    verify(sys.stdin.read(), sys.argv[1])
