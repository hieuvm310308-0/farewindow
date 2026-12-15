"""Snapshot two public Google Flights calendars. No sign-in, cookies or API key required."""
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import re
from urllib.parse import urlencode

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


def search(page, route, anchor):
    page.goto(link(route, anchor), wait_until="domcontentloaded", timeout=60000)
    reject = page.get_by_role("button", name="Reject all", exact=True)
    if reject.is_visible():
        reject.click()
    field = page.get_by_role("textbox", name="Departure", exact=True).first
    try:
        field.wait_for(timeout=25000)
    except Exception:
        print("Missing date picker:", page.title(), page.locator("body").inner_text()[:140])
        raise
    labels = page.get_by_role("combobox").evaluate_all(
        "els => els.map(e=>e.getAttribute('aria-label') || e.innerText)")
    a, b = route.split("-")
    if not (len(labels) >= 4 and a in labels[2] and b in labels[3]
            and "one way" in labels[0].lower() and "economy" in labels[1].lower()):
        raise ValueError("Unexpected search settings")
    print(route, anchor, labels[:4], field.input_value(), flush=True)
    return field


def new_page(browser):
    return browser.new_page(locale="en-US", timezone_id="Asia/Singapore",
                            viewport={"width":1440, "height":1000})


def read_route(browser, route, today):
    prices = {}
    for offset in (DAYS+1, 1):
        # The selected day may lack a quote. A second view can fill any gaps
        # when our travel window straddles three calendar months.
        page = new_page(browser)
        try:
            try:
                search(page, route, today+timedelta(days=offset)).click()
            except Exception:
                if offset == 1 or "sorry" in page.url or "captcha" in page.title().lower():
                    raise
                page.wait_for_timeout(5000)
                continue
            cells = page.get_by_role("gridcell")
            for _ in range(10):
                page.wait_for_timeout(2000)
                values = cells.evaluate_all("""els => els.map(e =>
                    [e, ...e.querySelectorAll('[aria-label]')].map(n=>n.getAttribute('aria-label') || '').join(' ').trim())""")
                prices.update(parse_calendar(values, today))
                if len(prices) == DAYS:
                    break
            print(f"{route}: {len(prices)} quotes", flush=True)
        finally:
            page.close()
        if len(prices) == DAYS:
            break
    if len(prices) < DAYS-3:
        raise ValueError(f"Incomplete {route} calendar. Preserve previous snapshot.")
    return dict(sorted(prices.items()))


def parse_hover(text, today):
    match = re.search(r"(\d+) days? ago\s*[-–:]\s*(?:VND\s*|₫\s*)?([\d,]+)\s*(?:₫|VND)?", text, re.I)
    if match:
        age, amount = int(match[1]), int(match[2].replace(",", ""))
        if 0 < age <= 120 and 100_000 <= amount <= 100_000_000:
            return (today-timedelta(days=age)).isoformat(), amount


def backfill(browser, route, today, departure):
    """Occasionally Google exposes earlier observations in a price history chart."""
    page = new_page(browser)
    points = {}
    try:
        search(page, route, departure)
        toggle = page.get_by_role("button", name=re.compile(r"(view|show).*price history", re.I))
        try:
            toggle.first.click(timeout=14000)
        except Exception:
            print("No history control", page.get_by_role('button').evaluate_all(
                "els => els.map(e=>e.getAttribute('aria-label') || '').filter(t=>/price/i.test(t)).slice(0,6)"))
            return {}
        chart = page.get_by_role("application").first
        chart.scroll_into_view_if_needed(timeout=7000)
        page.wait_for_timeout(600)
        box = chart.bounding_box()
        for x in range(2, int(box["width"]), 8):
            page.mouse.move(box["x"]+x, box["y"]+box["height"]*.5)
            text = chart.inner_text(timeout=2000)
            if "₫" not in text and "VND" not in text:
                continue
            point = parse_hover(text, today)
            if point:
                points[point[0]] = point[1]
        print("Historical prices:", len(points), list(points.items())[:2], text[-110:])
        return points
    finally:
        page.close()


def update(old, now, routes, earlier):
    day = now.date().isoformat()
    history = old.get("history", {})
    for route, fares in routes.items():
        series = history.setdefault(route, {})
        for departure, points in earlier.get(route, {}).items():
            for when, fare in points.items():
                series.setdefault(departure, {}).setdefault(when, fare)
        for departure, fare in fares.items():
            series.setdefault(departure, {})[day] = fare
        history[route] = {d:dict(sorted(s.items())) for d,s in sorted(series.items())}
    return {"asOf":now.isoformat(timespec="seconds"), "routes":routes, "history":history}


def collect():
    from playwright.sync_api import sync_playwright
    now = datetime.now(ZONE)
    today = now.date()
    old = json.loads(DATA.read_text()) if DATA.exists() else {}
    result, earlier = {}, {}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True)
        for route in ROUTES:
            result[route] = read_route(browser, route, today)
        for route in ROUTES:
            earlier[route] = {}
            for offset in [1, 24]:
                departure = (today+timedelta(days=offset)).isoformat()
                if len(old.get("history", {}).get(route, {}).get(departure, {})) >= 35:
                    continue
                try:
                    earlier[route][departure] = backfill(browser, route, today, departure)
                except Exception as exc:
                    print("Optional history unavailable:", str(exc)[:160])
        browser.close()
    if datetime.now(ZONE).date() != today:
        raise RuntimeError("Day changed while sampling")
    data = update(old, now, result, earlier)
    DATA.parent.mkdir(exist_ok=True)
    DATA.write_text(json.dumps(data, indent=2)+"\n")


if __name__ == "__main__":
    collect()
