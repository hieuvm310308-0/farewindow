import test from 'node:test';
import assert from 'node:assert/strict';
import {forecast, alertFor, today, windowsFor, flightLink} from '../docs/model.mjs';
const clock=Date.parse('2026-12-15T12:00:00Z');
const date='2026-12-25',route='HAN-SIN',watch={date,route};
function market(){
  return {asOf:new Date(clock).toISOString(),routes:{[route]:{[date]:2000000,'2026-12-26':4000000}},
    history:{[route]:{[date]:{'2026-12-15':2000000}}}};
}
test('early signal, target and stale suppression',()=>{
  const d=market();
  assert.equal(alertFor(d,watch,clock),'Near estimated low');
  assert.equal(alertFor(d,{...watch,target:2000000},clock),'Target reached');
  assert.equal(alertFor(d,watch,clock+27*3600000),null);
  d.history[route][date]['2026-12-14']=1500000;
  assert.equal(alertFor(d,watch,clock),null);
  assert.equal(alertFor(d,{...watch,date:'2026-12-15'},clock),null);
});
test('past savings suppress early signal and window counts each departure once',()=>{
  const d=market();
  for(let i=1;i<=10;i++){
    const dep=clock-i*86400000, series={};
    for(let j=1;j<=45;j++) series[today(dep-j*86400000)]=j<=3?1000000:2000000;
    d.history[route][today(dep)]=series;
  }
  const f=forecast(d,route,date);
  assert.equal(f.count,10);
  assert.equal(f.near,false);
  assert.equal(f.floor,1000000);
  assert.equal(windowsFor(d,route).median,3);
});
test('booking search and day boundaries',()=>{
  assert.equal(today(Date.parse('2026-12-31T16:00:00Z')),'2027-01-01');
  assert.equal(new URL(flightLink(route,date)).searchParams.get('q'),'One way flights from HAN to SIN on 2026-12-25');
});
test('only a fresh route can alert during a partial outage',()=>{
  const d=market(), old=new Date(clock-48*3600000).toISOString();
  d.updated={[route]:d.asOf,'SIN-HAN':old};
  d.asOf=old;
  assert.equal(alertFor(d,watch,clock),'Near estimated low');
  d.updated[route]=old;
  assert.equal(alertFor(d,watch,clock),null);
});
