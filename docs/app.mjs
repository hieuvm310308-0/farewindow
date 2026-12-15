import {today, days, entries, stale, observed, forecast, windowsFor, alertFor, flightLink} from './model.mjs';

const $ = s => document.querySelector(s);
const view = $('#view'), editor = $('#editor');
const icon = name => `<svg aria-hidden="true"><use href="#${name}"/></svg>`;
const money = v => v.toLocaleString('en-US')+' ₫';
const short = v => +(v/1e6).toFixed(2)+'M';
const fmt = (d, options={day:'numeric',month:'short'}) =>
  new Date(d+'T12:00:00Z').toLocaleDateString('en-GB', {...options,timeZone:'UTC'});
const full = d => fmt(d,{weekday:'short',day:'numeric',month:'short',year:'numeric'});
const stamp = s => new Date(s).toLocaleString('en-GB',{
  day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Singapore'})+' SGT';
const names = {HAN:'Hanoi',SIN:'Singapore'};
const routes = ['HAN-SIN','SIN-HAN'];
const read = (k,f) => {try{return JSON.parse(localStorage.getItem('fw.'+k)) ?? f}catch{return f}};
function save(k,v) {
  try { localStorage.setItem('fw.'+k,JSON.stringify(v)); return true }
  catch { toast('Browser storage is disabled. Changes won’t be saved.'); return false }
}
let timer;
function toast(text) {
  $('#toast').textContent=text;
  clearTimeout(timer);
  timer=setTimeout(()=>$('#toast').textContent='',4900);
}
const watches = () => read('watches',[]).filter(w=>routes.includes(w.route) && /^\d{4}-\d{2}-\d{2}$/.test(w.date));
const key = w=>w.route+':'+w.date;
let data, route=routes[0], selected, historyDay, failed=false, range=null;
const section = () => ['watchlist','research'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'explore';
const current = () => watches().find(w=>w.route===route&&w.date===selected);
const allowed = () => 'Notification' in window && Notification.permission==='granted' && read('enabled',false);
const routeName = r => r.replace('-', ' → ');
function status() {
  $('#count').textContent=watches().length;
  $('#notify span').textContent=allowed()?'Alerts on':'Enable alerts';
  $('#notify').classList.toggle('on',allowed());
  const delayed=failed||data?.delayed||data?.delayedRoutes?.includes(route);
  const old=data&&stale(data,Date.now(),route);
  $('#status').innerHTML = !data ? '' : `<div class="sync ${old||delayed?'old':''}"><i></i>${old?'Outdated prices · Alerts paused':delayed?'Refresh delayed · Last known data':'Google Flights calendar'} · ${stamp(observed(data,route))}</div>
    <button class="link" data-action="refresh">Refresh</button>`;
}

function banner() {
  const [a,b]=route.split('-');
  return `<section class="banner ${a==='SIN'?'lake':''}">
    <div class="eyebrow">Route explorer</div>
    <h1>${names[a]} <button id="swapRoute" data-action="swap" title="Reverse direction" aria-label="Reverse direction">${icon('swap')}</button> ${names[b]}</h1>
    <div class="details"><b>${a} → ${b}</b> <span>One way</span><span>Economy</span><span>VND</span></div>
  </section>`;
}
function datesFor() {
  return Object.keys(data.routes[route]).filter(d=>d>today()).sort();
}
function chart(dates, best) {
  const fares=data.routes[route];
  const max=Math.ceil(Math.max(...dates.map(d=>fares[d]))/4000000)*4000000;
  const stride=Math.max(1,Math.ceil(dates.length/7));
  return `<section class="card calendar">
    <div class="title"><h2>Departure prices</h2><button class="selector" data-action="range">${icon('calendar')} ${fmt(dates[0])} – ${fmt(dates.at(-1))} ▾</button></div>
    <div class="legend"><span><i></i>Selected</span><span><i></i>Lowest fare</span>
    ${range?'<button class="link" data-action="reset">All dates</button>':''}</div>
    <div class="plot">
      ${[0,1,2,3,4].map(i=>`<div class="gridline" style="bottom:${i*25}%"><span>${i?short(max*i/4):'0'}</span></div>`).join('')}
      <div class="bars">${dates.map((d,i)=>{
        const label=full(d)+' · '+money(fares[d]);
        const tick=i%stride===0 && (dates.length>5||i%2===0);
        return `<button data-date="${d}" aria-label="${label}" aria-pressed="${d===selected}" class="bar ${fares[d]===fares[best]?'best':''}" style="--h:${(fares[d]/max*100).toFixed(3)}%">
          <i></i>${tick?`<small>${fmt(d)}</small>`:''}
          <span class="tip" style="--pos:${(i+.5)*100/dates.length}%">${fmt(d)} · ${money(fares[d])}</span>
        </button>`;
      }).join('')}</div>
    </div>
    <div class="chart-foot"><button class="link" data-action="best">Lowest on ${fmt(best)} · ${money(fares[best])} ${icon('arrow')}</button>
    <select aria-label="Departure date" id="day">${dates.map(d=>`<option value="${d}" ${d===selected?'selected':''}>${fmt(d)} · ${short(fares[d])}</option>`).join('')}</select></div>
  </section>`;
}
function advice() {
  const f=forecast(data,route,selected), saved=current(), old=stale(data,Date.now(),route);
  const label=old?'Stale quote':f.near?'Near estimated low':f.price>f.median?'Above median':'Keep watching';
  return `<aside class="card decision">
    <div class="title"><h2>${full(selected)}</h2><small>${days(today(),selected)}d away</small></div>
    <strong class="amount">${money(f.price)}</strong>
    <div class="signal ${f.near&&!old?'good':''}">
      <b>${icon('star')} ${label}</b>
      <p>${old?'Check the current price on Google Flights.':f.near?'Consider booking if the final price fits your budget.':'Compare other dates or set an alert for a lower fare.'}</p>
      ${old?'':`<p>Route median · <strong>${money(f.median)}</strong></p>`}
      <a href="#research">${f.trained?'Based on '+f.count+' prior departures':'Early estimate · Calendar comparison'} ↗</a>
    </div>
    <button class="primary" data-action="watch">${icon(saved?'check':'bell')} ${saved?'Edit watch':'Watch this fare'}</button>
    <a class="secondary" href="${flightLink(route,selected)}" target="_blank" rel="noopener">Check Google Flights ${icon('open')}</a>
  </aside>`;
}

function history() {
  const choices=Object.keys(data.history[route]).filter(d=>entries(data,route,d).length>=2).sort().reverse();
  if (!historyDay || !data.history[route][historyDay]) historyDay=selected || choices[0];
  if (!choices.includes(historyDay) && historyDay) choices.unshift(historyDay);
  if (!historyDay) return '';
  const rows=entries(data,route,historyDay), vals=rows.map(([,v])=>v);
  const low=Math.min(...vals), high=Math.max(...vals), cheapest=rows[vals.indexOf(low)][0];
  const span=days(rows[0][0],rows.at(-1)[0])||1;
  const coords=rows.map(([d,v])=>[6+588*days(rows[0][0],d)/span,104-92*(v-low)/(high-low||1)]);
  const line=coords.map(p=>p.join(',')).join(' ');
  return `<section class="card history">
    <div class="title"><h2>Price history</h2>
    <select id="historyDay" aria-label="Historical departure date">${choices.map(d=>`<option value="${d}" ${d===historyDay?'selected':''}>Flight on ${full(d)}</option>`).join('')}</select></div>
    <p>${routeName(route)} · ${rows.length} observed day${rows.length===1?'':'s'} for this departure</p>
    ${rows.length<2?`<div class="emptyline">History starts with today’s quote.${choices.length>1?`<button data-action="sample" class="link">View history for ${fmt(choices[1])} →</button>`:''}</div>`:`
    <div class="hist-body">
      <div><svg class="trend" viewBox="0 0 600 120" preserveAspectRatio="none" role="img" aria-label="Price trend from ${money(vals[0])} to ${money(vals.at(-1))}">
      <defs><linearGradient id="fill" x2="0" y2="1"><stop stop-color="#558bff" stop-opacity=".26"/><stop offset="1" stop-color="#558bff" stop-opacity="0"/></linearGradient></defs>
      <polygon points="6,120 ${line} 594,120" fill="url(#fill)"/>
      <polyline points="${line}" fill="none" stroke="#245fee" stroke-width="2.5" vector-effect="non-scaling-stroke"/>
      ${coords.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="${vals[i]===low?4:2}" fill="${vals[i]===low?'#009172':'#215aec'}"><title>${fmt(rows[i][0])} · ${money(vals[i])}</title></circle>`).join('')}</svg>
      <div class="axis"><span>${fmt(rows[0][0])}</span><span>${fmt(rows.at(-1)[0])}</span></div></div>
      <div class="low"><small>Observed low</small><b>${money(low)}</b><span>${fmt(cheapest)} · ${days(cheapest,historyDay)} days before departure</span></div>
    </div>
    <details><summary>Daily observations</summary><table><thead><tr><th>Observed</th><th>Days before flight</th><th>VND</th></tr></thead><tbody>${rows.slice().reverse().map(([d,v])=>`<tr><td>${fmt(d)}</td><td>${days(d,historyDay)}</td><td>${money(v)}</td></tr>`).join('')}</tbody></table></details>`}
  </section>`;
}
function explore() {
  const dates=datesFor().filter(d=>!range||(d>=range[0]&&d<=range[1]));
  if (!dates.length && range) { range=null; return explore() }
  if (!dates.length) return banner()+'<div class="card">No upcoming prices. The next successful sync will refresh this calendar.</div>';
  const prices=data.routes[route];
  const best=dates.reduce((a,b)=>prices[b]<prices[a]?b:a);
  if(!dates.includes(selected)) selected=best;
  if(!historyDay) historyDay=entries(data,route,selected).length>1?selected:
    dates.find(d=>entries(data,route,d).length>1) || selected;
  return banner()+'<div class="layout">'+chart(dates,best)+advice()+'</div>'+history();
}
function watchlist() {
  const items=watches().sort((a,b)=>a.date.localeCompare(b.date));
  return `<div class="intro"><div class="eyebrow">On this device</div><h1>Watchlist</h1>
    <p>Keep this page open for browser alerts. Reopening it checks the latest snapshot. Your watches stay in this browser.</p></div>
    ${items.map(w=>{
      const active=w.date>today(), price=active && data.routes[w.route][w.date], signal=alertFor(data,w);
      return `<section class="card watch"><div><h2>${routeName(w.route)}</h2><p>${full(w.date)}</p></div>
        <div><b>${price?money(price):active?'Quote unavailable':'Departed'}</b>
        <p>${w.target?'Target ≤ '+money(w.target):'Near-low alerts'}</p></div>
        <span class="badge ${signal?'good':''}">${signal||(active?stale(data,Date.now(),w.route)?'Paused':'Monitoring':'Closed')}</span>
        <div>${price?`<button class="link" data-show="${key(w)}">View fare</button> · `:''}
        <button class="link" data-remove="${key(w)}">Remove</button></div></section>`;
    }).join('')||'<section class="card blank"><h2>No watched flights yet</h2><p>Choose a date in Explore and select “Watch this fare”.</p><a href="#explore" class="primary">Explore prices →</a></section>'}
    <section class="card notes"><h2>Notification settings</h2>
    <p>${allowed()?'Browser alerts are on.':'Browser alerts are off. In-app signals still appear here.'} You’ll get a notification when a price reaches your target or looks close to its estimated low. Repeated matches are muted until the signal changes.</p>
    <button data-action="alerts" class="secondary">${allowed()?'Turn off browser alerts':'Enable browser alerts'}</button></section>`;
}
function research() {
  return `<div class="intro"><div class="eyebrow">Research notebook</div><h1>When should you buy?</h1>
    <p>Compare how far ahead different departures reached their lowest recorded price. Each direction has its own sample.</p></div>
    <div class="twocol">${routes.map(r=>{
      const {leads,median}=windowsFor(data,r);
      return `<div class="card notes"><h2>${routeName(r)}</h2><strong class="stat">${leads.length>=10?median+' days ahead':'Collecting history'}</strong>
      <p>${leads.length} completed departures with sufficient coverage. ${leads.length>=10?'Median time to departure at the observed low.':'We need at least 10 before reporting a typical booking window.'}</p>
      <button class="link" data-route="${r}">Explore this direction →</button></div>`;
    }).join('')}</div>
    <section class="card notes"><h2>How to use a signal</h2>
    <p>Choose the dates you can travel, then compare the lowest bars. Check the duration, number of stops, baggage and total price on Google Flights before paying. The cheapest calendar quote may involve an overnight transfer or differ from the final search results.</p>
    <h3>Early estimate</h3><p>When fewer than 10 comparable departures have finished, we use the 10th percentile of the current route calendar as a low-price benchmark. We flag a fare only when it is within 5% of both that benchmark and its own observed low. This compares travel dates and gives limited evidence about future drops.</p>
    <h3>History-based estimate</h3><p>For each past departure with a quote the same number of days ahead, we measure how much a buyer could have saved by waiting for the lowest remaining quote. After 10 qualifying departures, we apply the median saving to today’s price. A near-low signal requires today’s fare to be within 5% of that estimate and its observed minimum. Neither method guarantees a bottom. Holidays, missing days and changes in available flights can distort the estimates.</p>
    <h3>What counts as evidence?</h3><p>The booking-window study requires at least 36 of the final 45 days, starting at least 43 days ahead and ending within two days of departure. Ties favor buying earlier. The forecast requires at least 10 days per past departure, including 80% of the remaining window and a quote within two days of departure. We exclude open trips from training.</p>
    <h3>Data and timing</h3><p>Google Flights public calendar quotes and available chart history, one adult, one way, economy, any stops, VND. Collection is scheduled at 08:19 and 20:19 Singapore time. The latest successful observation each day is retained. Lines connect observed points, including across gaps. Alerts pause after 26 hours without an update.</p>
    <a href="data.json" class="link" download>Download observations (JSON) ↓</a></section>`;
}
function render() {
  if(!data) return;
  status();
  document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('active', a.hash==='#'+section()));
  view.innerHTML=({explore,watchlist,research})[section()]();
}
function modal(title,body,action,submit) {
  editor.innerHTML=`<form><div class="title"><h2>${title}</h2><button class="close" type="button" data-action="close" aria-label="Close">×</button></div>
  ${body}<button class="primary" type="submit">${action}</button></form>`;
  editor.querySelector('form').onsubmit=e=>{ e.preventDefault(); if(submit(new FormData(e.target))!==false)editor.close() };
  editor.showModal();
}
function edit() {
  const w=current(), item={route,date:selected};
  modal(w?'Edit watch':'Watch this fare',`<p>${routeName(route)} · ${full(selected)}</p>
    <p>Signal when the fare is near its estimated low. Add a target for an alert at or below a specific price too.</p>
    <label>Optional target (VND)<input name="target" type="number" min="1" max="100000000" placeholder="e.g. 2200000" value="${Number(w?.target)||''}"></label>
    <p>${allowed()?'Keep Farewindow open for browser alerts.':'Saved on this device. Use Enable alerts for browser notifications.'}</p>
    ${w?`<button type="button" class="link danger" data-remove="${key(w)}">Remove watch</button>`:''}`,w?'Save changes':'Save to watchlist',fd=>{
      const next=watches().filter(x=>key(x)!==key(item));
      item.target=Number(fd.get('target'))||null;
      if(!save('watches',[...next,item])) return false;
      render();toast('Watch saved · '+(alertFor(data,item)||'Monitoring this departure'));
      checkAlerts();
    });
}
function chooseRange() {
  const ds=datesFor();
  const input=(label,k,d)=>`<label>${label}<input required name="${k}" type="date" min="${ds[0]}" max="${ds.at(-1)}" value="${d}"></label>`;
  modal('Compare departure dates',input('Earliest','start',range?.[0]||ds[0])+input('Latest','end',range?.[1]||ds.at(-1))+'<p id="error"></p>','Show lowest fare',fd=>{
    const a=fd.get('start'), b=fd.get('end');
    if(!ds.some(d=>d>=a&&d<=b)) { $('#error').textContent='Choose a range with at least one available date.';return false }
    range=[a,b]; selected=historyDay=null;render();
  });
}
function choose(day) { selected=historyDay=day;render() }
function switchRoute(r,day) {
  route=r; range=null;selected=historyDay=day;
  if(section()==='explore') render(); else location.hash='explore';
}
function remove(id) {
  save('watches',watches().filter(w=>key(w)!==id));
  editor.close();render();checkAlerts();toast('Watch removed');
}
const worker='serviceWorker' in navigator ? navigator.serviceWorker.register('./worker.js').catch(()=>null) : Promise.resolve(null);
async function checkAlerts() {
  if (!data || !allowed()) return;
  const notify=async()=>{
    const sent=read('sent',{}), next={};
    for(const w of watches()){
      const signal=alertFor(data,w), id=key(w);
      if(stale(data,Date.now(),w.route) && sent[id]) {next[id]=sent[id];continue}
      if(!signal) continue;
      if(sent[id]!==signal) {
        const body=routeName(w.route)+' · '+full(w.date)+' · '+money(data.routes[w.route][w.date]);
        const reg=await worker;
        try {
          if(reg?.active) await reg.showNotification(signal,{body,tag:id,icon:'mark.svg'});
          else new Notification(signal,{body,tag:id});
        } catch {toast('Could not deliver a notification. Check browser permissions.');continue}
      }
      next[id]=signal;
    }
    if(JSON.stringify(sent)!==JSON.stringify(next)) save('sent',next);
  };
  if(navigator.locks) await navigator.locks.request('fw-alert',notify);
  else await notify();
}
async function toggleAlerts() {
  if(allowed()){save('enabled',false);toast('Browser notifications off');render();return}
  if(!('Notification' in window) || !window.isSecureContext){toast('Notifications need a supported browser and HTTPS.');return}
  const ok=await Notification.requestPermission();
  if(ok==='granted'){
    save('enabled',true);render();toast('Alerts on · Keep this page open to receive updates.');checkAlerts();
  } else toast('Alerts off. You can allow notifications in your browser’s site settings.');
}
async function refresh(manual=false) {
  try {
    const res=await fetch('./data.json',{cache:'no-store'});
    if(!res.ok) throw Error();
    const next=await res.json();
    if(!next.asOf||!routes.every(r=>next.routes?.[r] && next.history?.[r]))throw Error();
    data=next;failed=false;
    if(manual)toast('Latest published snapshot · '+stamp(observed(data,route)));
  }catch{
    failed=true;
    if(!data){view.innerHTML='<p>Unable to load prices. <button class="link" data-action="refresh">Retry</button></p>';return}
  }
  render();checkAlerts();
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  const d=b.dataset;
  if(d.date) {choose(d.date);$('[data-date="'+d.date+'"]')?.focus({preventScroll:true});return}
  if(d.show) return switchRoute(...d.show.split(':'));
  if(d.route) return switchRoute(d.route);
  if(d.remove) return remove(d.remove);
  const actions={best:()=>{selected=historyDay=null;render()},watch:edit,range:chooseRange,swap:()=>switchRoute(routes.find(r=>r!==route)),
    close:()=>editor.close(),reset:()=>{range=selected=historyDay=null;render()},alerts:toggleAlerts,refresh:()=>refresh(true),
    sample:()=>{historyDay=$('#historyDay').options[1].value;render()}};
  actions[d.action]?.();
});
view.addEventListener('change',e=>{
  if(e.target.id==='day')choose(e.target.value);
  if(e.target.id==='historyDay'){historyDay=e.target.value;render()}
});
$('#notify').onclick=toggleAlerts;
window.addEventListener('hashchange',()=>{render();window.scrollTo(0,0)});
window.addEventListener('storage',render);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
setInterval(refresh,15*60*1000);
refresh();
