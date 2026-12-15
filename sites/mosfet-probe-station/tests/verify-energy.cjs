"use strict";
// Run with node verify-energy.cjs [path to the app's dist directory].
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const dist=path.resolve(process.argv[2] || path.join(__dirname,"../dist"));
const sw=require(path.join(dist,"switching.js"));
const energy=require(fs.existsSync(path.join(__dirname,"energy.js")) ? "./energy.js" : path.join(dist,"energy.js"));
function near(actual,expected,rel=1e-7,absolute=1e-17) {
  assert.ok(Math.abs(actual-expected)<=absolute+Math.abs(expected)*rel,`${actual} differs from ${expected}`);
}

// Independent midpoint integration of the model's drain port. Only the event
// boundaries are shared with the adaptive piecewise-linear instrument.
function quadrature(fixture,s,start,end) {
  const times=sw.sampleWindow(fixture,start,end,s,40).map(v=>v.time);
  let absorbed=0,returned=0;
  for(let j=1;j<times.length;j++) {
    const left=times[j-1],step=(times[j]-left)/180;
    for(let n=0;n<180;n++){
      const v=sw.sample(fixture,left+(n+.5)*step,s);
      const watts=v.vd*v.id;
      absorbed+=Math.max(0,watts)*step;
      returned+=Math.max(0,-watts)*step;
    }
  }
  return {absorbed,returned};
}
const variants=[
  {},
  {freq:20,rg:1,bus:60,load:18,gateLow:-3},
  {freq:1000,rg:52,gate:3.9,gateLow:1.8,temp:150,load:.3,initial:"on",device:"ldmos"},
  {freq:700,rg:9,gate:6.3,gateLow:-4,bus:12,temp:75,load:14,device:"superjunction",initial:"off"}
];
for(const params of variants)for(const fixture of Object.keys(sw.fixtures)) {
  const s={...sw.settings,...params},T=sw.period(s);
  const measured=energy.measure(fixture,s,0,T);
  const reference=quadrature(fixture,s,0,T);
  near(measured.absorbed,reference.absorbed,.0003);
  near(measured.returned,reference.returned,.0003);
  near(measured.net,measured.absorbed-measured.returned);
  near(measured.net,measured.average*T);
  const back=energy.measure(fixture,s,T,0);
  near(back.net,measured.net);
  near(back.oriented,-measured.net);
  const zero=energy.measure(fixture,s,T/3,T/3);
  near(zero.net,0);
  near(zero.peak,energy.samplePower(sw.sample(fixture,T/3,s)));
  const a=energy.measure(fixture,s,0,.62*T), b=energy.measure(fixture,s,.62*T,T);
  near(a.net+b.net,measured.net);
  const trace=energy.powerTrace(fixture,s,0,12*T);
  assert.ok(trace.length<=4006 && trace.every((p,i)=>Number.isFinite(p.y)&&(!i||p.x>=trace[i-1].x)));
  const twelve=energy.measure(fixture,s,0,12*T);
  near(Math.max(...trace.map(pt=>pt.y)),twelve.peak,.0001,1e-12);
  near(Math.min(...trace.map(pt=>pt.y)),twelve.minimum,.0001,1e-12);
  if(s.initial==="settled") near(twelve.net,12*measured.net);
}
const s=sw.settings, T=sw.period(s);
for(const fixture of ["inductive","resistive"]) {
  const metric=energy.measure(fixture,s,0,T);
  near(metric.peak,s.bus*s.load*(fixture==="inductive"?1:.25),.0001);
  for(const edge of ["on","off"]) {
    const window=energy.edgeWindow(fixture,s,T*3.5,edge);
    assert.ok(window && 3*T<window.start && window.end<4*T);
    const a=sw.sample(fixture,window.start,s), b=sw.sample(fixture,window.end,s);
    near((edge==="on"?a:b).id,s.load*.1);
    near((edge==="on"?b:a).vd,s.bus*.1);
    const result=energy.measure(fixture,s,window.start,window.end);
    near(result.net,quadrature(fixture,s,window.start,window.end).absorbed,.0002);
    assert.equal(energy.edgeWindow(fixture,{...s,gate:2},0,edge),null);
  }
}
for(const fixture of ["buck","recovery"]){
  assert.equal(energy.edgeWindow(fixture,s,0,"on"),null);
  const state=energy.measure(fixture,s,0,T);
  assert.ok(state.absorbed>0 && state.returned>0 && state.minimum<0);
}
near(energy.measure("buck",s,0,T).returned,sw.landmarks(s,"buck").coss*s.bus*s.bus/2,.0002);
console.log("Drain power, edge thresholds, absorbed/returned energy, reversed cursors and twelve-cycle traces passed.");
