# Farewindow

[Open the dashboard](https://hieuvm310308-0.github.io/farewindow/) · [Browse the data](https://hieuvm310308-0.github.io/farewindow/data.json) · [Collection runs](https://github.com/hieuvm310308-0/farewindow/actions/workflows/observe.yml)

Farewindow follows one-way economy fares between **Hanoi (HAN) and Singapore (SIN)** in both directions. Compare departure dates, see when a specific trip reached its lowest observed fare, and get an alert when a price looks close to its floor.

## Find a flight

1. Choose your direction in **Explore**. Use the date range above the bars to narrow the next 45 days to your travel window.
2. Select a bar to see its price and booking guidance. Compare the recorded history for a specific departure below the chart.
3. Choose **Watch this fare**. Optionally set a VND target. Enable browser notifications to get alerts while the site is open. The watchlist also shows current signals in the app.
4. Follow **Check Google Flights** to confirm the actual itinerary, stops, baggage costs and final fare before purchasing.

The browser checks the published snapshot when the page opens, when it returns to the foreground and every 15 minutes while running. Background tabs can be suspended. Closing the site stops browser checks until you reopen it. The shared collector keeps running independently. Watches, alert permissions and deduplication state live on the device. No subscriber database or account required.

## Research method

We distinguish two different questions.

- **Which departure date is cheapest today?** The explorer compares current calendar quotes. Each price covers one adult, one way, economy, any stops, in VND. The calendar can differ from the fully loaded Cheapest tab or booking site. Optional extras are excluded.
- **How far ahead should I book?** For each completed departure we record the earliest day at the observed minimum within the final 45 days. The research view reports the median only after 10 completed departures in a direction have at least 36 observations, spanning from at least 43 days ahead to within two days of departure.

### Near-low alerts

For each earlier, closed departure, find the price at the same lead time and the cheapest price subsequently observed, including that starting price. The fractional difference is the saving from waiting. Require at least 10 observed days within 45 days, coverage through the final two days and at least 80% of the remaining window. When 10 or more comparable departures exist, use their median saving to estimate a remaining low for the watched trip. The signal fires within 5% of the estimate and within 5% of the trip’s recorded low.

Before there are enough completed histories, the early signal compares today’s price against the 10th percentile of all current quotes for the direction, with the same 5% tolerances. This is a flexible-date benchmark. It has no validated ability to forecast a future minimum. Seasonality, data gaps, changing itineraries and holiday traffic can bias both methods. Price targets work independently. An unchanged matching condition is muted after the first browser alert.

## Collection and publication

[GitHub Actions](.github/workflows/observe.yml) checks Google Flights twice daily at 00:19 and 12:19 UTC (08:19 and 20:19 Singapore time). Actual start times can vary. Code pushes test and publish the stored data. Use **Actions → Refresh and publish → Run workflow** on main for a manual collection.

[collect.py](collect.py) reads visible public Google Flights calendars in an unsigned Chrome session, plus an optional historical chart for a flight leaving tomorrow. The direction of that extra lookup alternates. This is an independent research project. Google does not operate or endorse it. The collector depends on changing page labels and availability and uses no private Google credentials. No CAPTCHA solving is included. Follow the provider’s terms and access rules.

- Each route must yield at least 42 of 45 dates. Gaps are left missing. A transient failure keeps that direction’s previous valid data and flags a delay. The collector stops on a challenge and alternates which route goes first. Each direction has its own timestamp in `updated`. The top-level `asOf` is the older timestamp. Prolonged failures surface as warnings in Actions. Alerts automatically pause for a direction after 26 hours without fresh prices.
- [docs/data.json](docs/data.json) holds the last current calendar by route plus historical observations indexed by departure date and observation date. Dates follow Singapore time. Each day retains the last successful sample, with earlier intraday versions in Git. Historical chart tooltips only fill missing dates. Chart history and calendar quotes can have different coverage.
- Initial history includes eight recorded Google Flights chart observations for HAN → SIN on 8 January 2027 from 5–14 December 2026. Other initial quotes and chart series came from the [first full collection with history](https://github.com/hieuvm310308-0/farewindow/actions/runs/49458009840). Missing dates are not interpolated in the data.
- No external analytics, API tokens or remote JavaScript dependencies are used by the dashboard. The public repository contains market prices. Personal targets and watch selections stay in browser storage.

## Local development

Use Python 3.13+, Node.js 24 and Chrome. You can serve the existing data with only Python.

```sh
python -m http.server --directory docs 8000
```

Open [localhost:8000](http://localhost:8000). For the collector and checks, use an isolated Python environment with Chrome installed.

```sh
python -m pip install -r requirements.txt
python -m unittest discover -s tests
node --test tests/model.mjs
python tests/browser.py
# Optional live update, writes docs/data.json
python collect.py
```

To deploy your own fork select **GitHub Actions** as the Pages source and permit the workflow to write market data to the main branch. For other routes, update the airport codes in the collector and UI, check local currency and labeling, and start a fresh market dataset.
