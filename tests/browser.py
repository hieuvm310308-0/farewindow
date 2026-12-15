"""Exercise the built static site in Chrome before publishing it."""
from datetime import datetime
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import threading
from playwright.sync_api import sync_playwright

server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory="docs"))
threading.Thread(target=server.serve_forever,daemon=True).start()
snapshot = json.loads(Path("docs/data.json").read_text())
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="chrome")
    page=browser.new_page()
    errors=[]
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.clock.set_fixed_time(datetime.fromisoformat(snapshot["asOf"]))
    page.set_default_timeout(7000)
    page.goto(f"http://127.0.0.1:{server.server_port}/")
    page.locator(".amount").wait_for()
    assert page.locator(".bar").count() >= 42
    page.locator("#swapRoute").click()
    assert page.locator("h1").inner_text().strip().startswith("Singapore")
    page.locator(".bar").first.click()
    page.locator('[data-action="watch"]').click()
    page.locator("input[name=target]").fill("3000000")
    page.locator("form .primary").click()
    page.locator("nav a[href='#watchlist']").click()
    page.locator(".watch").wait_for()
    page.reload()
    page.locator("[data-remove]").click()
    page.locator(".blank").wait_for()
    page.locator("nav a[href='#research']").click()
    page.locator(".twocol").wait_for()
    page.set_viewport_size({"width":375,"height":812})
    page.locator("nav a[href='#explore']").click()
    page.locator(".bar").first.wait_for()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.locator('[data-action="range"]').click()
    page.locator("form .primary").click()
    assert not errors, errors
    browser.close()
server.shutdown()
