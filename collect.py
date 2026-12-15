"""Read the public, unsigned Google Flights departure calendar twice a day."""
from datetime import date, datetime, timedelta, timezone
import re
import json
from pathlib import Path
from urllib.parse import urlencode
from playwright.sync_api import sync_playwright, TimeoutError as BrowserTimeout

ZONE = timezone(timedelta(hours=8))
ROUTES = ["HAN-SIN", "SIN-HAN"]
DATA = Path("docs/data.json")
DAYS = 45


def link(route, day):
    a, b = route.split("-")
    return "https://www.google.com/travel/flights?" + urlencode({
        "hl": "en", "gl": "VN", "curr": "VND",
        "q": f"One way flights from {a} to {b} on {day}"
    })


def parse_calendar(labels, today):
    found = {}
    for label in labels:
        match = re.search(r"([A-Z][a-z]+ \d{1,2}, \d{4})\s*,?\s*(?:VND\s*)?([\d,]+)\s*(?:Vietnamese dong|VND|₫)", label, re.I)
        if not match:
            continue
        key = datetime.strptime(match[1], "%B %d, %Y").date()
        price = int(match[2].replace(",", ""))
        if 1 <= (key-today).days <= DAYS and 100_000 <= price <= 100_000_000:
            found[key.isoformat()] = price
    return dict(sorted(found.items()))


def read_route(browser, route, today):
    page = browser.new_page(locale="en-US", timezone_id="Asia/Singapore",
                            viewport={"width":1440, "height":1000})
    try:
        # Place the initially selected date outside the sample.
        anchor = today + timedelta(days=DAYS+1)
        page.goto(link(route, anchor), wait_until="domcontentloaded", timeout=60000)
        print(route, anchor, page.title(), flush=True)
        reject = page.get_by_role("button", name="Reject all", exact=True)
        if reject.is_visible():
            reject.click()
        field = page.get_by_role("textbox", name="Departure", exact=True).first
        try:
            field.wait_for(timeout=20000)
        except BrowserTimeout:
            print("Could not open departure picker:", page.title())
            raise
        labels = page.get_by_role("combobox").evaluate_all(
            "els => els.map(e=>e.getAttribute('aria-label') || e.innerText)")
        print("Search:", labels[:6], field.input_value())
        a, b = route.split("-")
        if not (any(a in v for v in labels) and any(b in v for v in labels)
                and any("one way" in v.lower() for v in labels)):
            raise ValueError("Unexpected search settings")
        field.click()
        page.wait_for_timeout(11000)
        cells = page.get_by_role("gridcell")
        def read():
            values = cells.evaluate_all("""els => els.map(e =>
                [e, ...e.querySelectorAll('[aria-label]')].map(n=>n.getAttribute('aria-label') || '').join(' ').trim())""")
            print("Cells:", values[10:13], cells.nth(12).inner_text(), flush=True)
            print("Picker:", page.get_by_role('dialog').first.inner_text()[:330], flush=True)
            print("Cell labels:", cells.nth(15).aria_snapshot()[:260], flush=True)
            print("Calendar:", len(values), [x for x in values if len(x)>30][:2], flush=True)
            return parse_calendar(values, today)
        prices = read()
        if len(prices) < DAYS:
            previous = page.get_by_role("button", name=re.compile("^Previous month", re.I))
            if previous.count() and previous.first.is_enabled():
                previous.first.click()
                page.wait_for_timeout(6000)
                prices.update(read())
        if len(prices) < 20:
            print("After waiting for calendar", flush=True)
            page.wait_for_timeout(13000)
            prices.update(read())
        if len(prices) < 20:
            raise ValueError(f"Only {len(prices)} valid quotes")
        return dict(sorted(prices.items()))
    finally:
        page.close()


def collect():
    now = datetime.now(ZONE)
    result = {}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True)
        for route in ROUTES:
            result[route] = read_route(browser, route, now.date())
        browser.close()
    DATA.parent.mkdir(exist_ok=True)
    DATA.write_text(json.dumps({"asOf":now.isoformat(timespec="seconds"), "routes":result}, indent=2)+"\n")


if __name__ == "__main__":
    collect()
