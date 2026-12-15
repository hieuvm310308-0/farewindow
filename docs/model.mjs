// Calendar dates are civil days in Singapore. UTC arithmetic avoids DST boundaries.
const DAY = 86400000;
export const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
export const today = (clock = Date.now()) => new Date(clock + 8 * 3600000).toISOString().slice(0, 10);
export function quantile(values, p) {
  const a = [...values].sort((x, y) => x - y);
  if (!a.length) return null;
  const i = (a.length - 1) * p, l = Math.floor(i);
  return a[l] + (a[Math.ceil(i)] - a[l]) * (i - l);
}
export const entries = (data, route, date) =>
  Object.entries(data.history[route]?.[date] || {}).sort(([a],[b]) => a.localeCompare(b));
export const observed = (data, route) => data.updated?.[route] || data.asOf;
export const stale = (data, clock = Date.now(), route) =>
  !Number.isFinite(Date.parse(observed(data,route))) || clock - Date.parse(observed(data,route)) > 26 * 3600000;

export function completed(data, route, asOf) {
  return Object.entries(data.history[route]).filter(([d]) => d <= asOf).map(([date, prices]) => {
    const points = Object.entries(prices)
      .map(([day, fare]) => ({lead: days(day, date), fare}))
      .filter(p => p.lead > 0 && p.lead <= 45).sort((a,b) => b.lead - a.lead);
    return {date, points};
  }).filter(({points}) => points.length >= 10 && points.at(-1).lead <= 2);
}

// Compare a departure only with departures already closed at the time of the forecast.
// Estimate how much cheaper waiting got at the same lead time, including buying now.
export function forecast(data, route, date) {
  const price = data.routes[route][date], asOf = observed(data,route).slice(0,10);
  if (!price || date <= asOf) return null;
  const lead = days(asOf, date);
  const records = entries(data, route, date);
  const low = Math.min(price, ...records.map(([,v]) => v));
  const market = Object.values(data.routes[route]);
  const savings = [];
  for (const {points} of completed(data, route, asOf)) {
    const tail = points.filter(p => p.lead <= lead);
    if (tail[0]?.lead !== lead || tail.length < Math.ceil(lead * .8)) continue;
    savings.push(1 - Math.min(...tail.map(p => p.fare)) / tail[0].fare);
  }
  const trained = savings.length >= 10;
  const floor = trained
    ? Math.round(price * (1 - quantile(savings, .5)))
    : Math.round(Math.min(price, quantile(market, .10)));
  const near = price <= floor * 1.05 && price <= low * 1.05;
  return {near, price, floor, low, lead, trained, count:savings.length,
    observations:records.length, median:Math.round(quantile(market,.5))};
}

// Require coverage of the whole window before counting a best day.
// Tied lows count once per departure and favor the earliest chance to buy.
export function windowsFor(data, route) {
  const sample = completed(data, route, observed(data,route).slice(0,10)).filter(({points}) =>
    points.length >= 36 && points[0].lead >= 43);
  const leads = sample.map(({points}) => points.reduce((a,b) => b.fare < a.fare ? b : a).lead);
  return {leads, median:quantile(leads,.5)};
}

export function alertFor(data, watch, clock = Date.now()) {
  if (watch.date <= today(clock) || stale(data,clock,watch.route)) return null;
  const f = forecast(data, watch.route, watch.date);
  if (!f) return null;
  if (watch.target && f.price <= watch.target) return 'Target reached';
  if (f.near) return 'Near estimated low';
  return null;
}

export function flightLink(route, date) {
  const [a,b] = route.split('-');
  return 'https://www.google.com/travel/flights?' + new URLSearchParams({
    hl:'en', gl:'VN', curr:'VND', q:'One way flights from '+a+' to '+b+' on '+date
  });
}
