"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const dist = path.resolve(process.argv[2] || path.join(__dirname,"../dist"));
const read = file => require(path.join(dist,file));
const mos = read("physics.js"), sw = read("switching.js"), integrated = read("integration.js");
read("junction-reference.js");
const junction = globalThis.JunctionReference;
function near(a,b,tolerance,label) {
  assert.ok(Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b)<=tolerance,
    `${label}: ${a} vs ${b}, tolerance ${tolerance}`);
}
const base = {vg:3,vd:.1,vb:0,temp:25,tox:12,length:2,width:20,doping:16.5};
const model = changes => mos.model("nmos",{...base,...changes});
const zero = model({vd:0}), on = model({}), knee = model({vd:2}), sat = model({vd:2.5});
near(zero.current,0,0,"zero-bias current");assert.ok(zero.qsrc<0 && zero.qdr===zero.qsrc);
near(knee.vdsat,2,1e-10,"pinch-off condition");assert.ok(knee.pinched && sat.current>0);
assert.ok(on.qsrc<on.qdr && on.qdr<0 && on.current>0);
assert.ok(model({vd:2.5,clm:true}).current>sat.current);
assert.ok(model({vb:-1}).current<on.current && model({vb:-1}).vt>on.vt);
near(model({vb:-1,vg:3+model({vb:-1}).vt-on.vt}).current,on.current,1e-11,"body-effect current recovery");
const mirror = mos.model("pmos",{...base,vg:-3,vd:-.1});
assert.ok(mirror.qsrc>mirror.qdr && mirror.qdr>0 && mirror.current<0);
for(const id of ["nmos","pmos"]){
  const sign=id==="nmos"?1:-1;
  for(const vg of [0,1.1,3])for(const vd of [-.3,0,.1,2,3]){
    const s={...base,vg:sign*vg,vd:sign*vd}, m=mos.model(id,s);
    const sheet=x=>mos.inversionSheet(id,s,m,x);
    near(sheet(0),m.qsrc,1e-14,"source sheet charge");
    near(sheet(1),m.qdr,1e-14,"drain sheet charge");
    if(vd===0)near(sheet(.5),m.qsrc,1e-14,"uniform sheet at zero drain bias");
    const lo=Math.min(m.qsrc,m.qdr),hi=Math.max(m.qsrc,m.qdr);
    for(let i=1;i<20;i++){
      const q=sheet(i/20);
      assert.ok(q>=lo-1e-14 && q<=hi+1e-14 && sign*q<=0);
    }
  }
}
const ac = mos.cv("moscap",{...base,vg:-2}), thin = mos.cv("moscap",{...base,vg:-2,tox:6});
near(thin.cox/ac.cox,2,1e-12,"oxide capacitance per area");
assert.ok(thin.low>ac.low && ac.low<=ac.cox && ac.high<=ac.low);
const inv=mos.cv("moscap",{...base,vg:2});assert.ok(inv.high<inv.low/2);
for(const key of ["nmos","pmos","moscap"])for(const vg of [-1.3,.3,2.3]) {
  const s={...base,vg,vd:key==="pmos"?-.1:.1}, m=mos.model(key,s);
  const at=(x,z)=>mos.local(key,s,m,x,z);
  for(const x of [.23,.451,.797])for(const z of [-3,2,17,65,130]) {
    const deltaX=2e-6,deltaZ=2e-5, v=at(x,z);
    const ex=(at(x-deltaX,z).potential-at(x+deltaX,z).potential)/(2*deltaX*m.dimensions.length);
    const ey=(at(x,z-deltaZ).potential-at(x,z+deltaZ).potential)/(2*deltaZ*1e-9);
    near(v.lateralField,ex,.015+Math.abs(ex)*2e-6,"Ex = −∂φ/∂x");
    near(v.normalField,ey,.02+Math.abs(ey)*2e-6,"Ey = −∂φ/∂z");
  }
}
for(const key of ["balanced","pHeavy","nHeavy"]){
  const j=junction.model(key);
  near(j.checks.pSheetC+j.checks.nSheetC,0,1e-22,"junction charge neutrality");
  near(j.checks.voltageFromField,j.builtIn,1e-10,"integrated built-in field");
  for(const x of [-.5*j.xpNm,0,.5*j.xnNm]){
    const v=j.sample(x);
    assert.ok(v.field<0);near(v.driftN+v.diffN,0,1e-8,"equilibrium electron current");
    near(v.driftP+v.diffP,0,1e-8,"equilibrium hole current");
  }
}
for(const direction of ["rise","fall"])for(const cap of [5,15,60])for(const time of [2,6,10,16]){
  const s={supply:3.3,edge:12,cap,direction,time,temp:25},m=integrated.model("cmos",s);
  near(m.pullup-m.pulldown,m.capCurrent,1e-15,"inverter KCL");
  near(Math.min(m.pullup,m.pulldown)+Math.max(0,m.capCurrent),m.pullup,1e-15,"supply-current components");
  const delta=.001, v=t=>integrated.model("cmos",{...s,time:t}).out;
  const capacitor=cap*1e-12*(v(time+delta)-v(time-delta))/(2*delta*1e-9);
  near(m.capCurrent,capacitor,1e-7+6e-4*Math.abs(m.capCurrent),"capacitor current");
}
const cold=integrated.model("bcd",{temp:40,trip:90,enable:true,bus:12,load:1,supply:5});
const hot=integrated.model("bcd",{temp:100,trip:90,enable:true,bus:12,load:1,supply:5});
assert.ok(cold.permit&&!hot.permit && cold.current>hot.current && cold.out<hot.out);
const cells=["trench","shield","vdmos","vmos","ldmos","superjunction"];
let operatingPoints=0;
for(const f of Object.keys(sw.fixtures))for(const device of cells)for(const initial of ["off","on","settled"])
 for(const params of [{gate:8,gateLow:0},{gate:6,gateLow:-3},{bus:48,load:12,rg:5},{temp:125,dead:250},{gate:5,gateLow:1,rg:38}]){
  const s={...sw.settings,...params,device,initial},T=sw.period(s);
  const t0=.163*T,t1=2.433*T,first=sw.sample(f,t0,s);
  const waveform=sw.sampleWindow(f,0,2*T,s,95);
  for(const v of waveform){
    near(v.id,v.diode+v.channel+v.capacitive,1e-12,"drain current components");
    near(v.id+v.ig+v.sourceCurrent,0,1e-12,"terminal current balance");
    if(f==="buck")near(v.highCurrent-v.id,v.loadCurrent,1e-11,"switch-node KCL");
    if(f==="inductive")near(v.clampCurrent+v.id,v.loadCurrent,1e-12,"clamp current transfer");
    if(f==="recovery")near(v.vg,0,0,"recovery DUT gate strap");
  }
  sw.sample(f,t1,s);assert.deepEqual(sw.sample(f,t0,s),first);
  operatingPoints++;
}
assert.ok(sw.landmarks({...sw.settings,device:"shield"},"inductive").qMiller<
          sw.landmarks({...sw.settings,device:"trench"},"inductive").qMiller);
for(const fixture of Object.keys(sw.fixtures)){
  const s={...sw.settings,gateLow:-2}, period=sw.period(s), points=sw.sampleWindow(fixture,0,period,s,1100);
  for(const [charge,current] of [["driverCharge","driverCurrent"],["driverQgd","driverIgd"],
    ...(fixture==="buck"||fixture==="recovery"?[["outputCharge","capacitive"]]:[])]){
    const j=points.findIndex((b,i)=>i>0 && b.command===points[i-1].command &&
      Math.abs(b[charge]-points[i-1][charge])>1e-11 && b[current]>1e-4 && points[i-1][current]>1e-4);
    assert.ok(j>0,fixture+" contains a measurable "+current+" interval");
    const p=points[j-1].time, q=points[j].time;
    // Stay inside the event and away from idealized instantaneous rail edges.
    const a=p+.15*(q-p), b=q-.15*(q-p), intervals=48, dt=(b-a)/intervals;
    let area=0;
    for(let k=0;k<intervals;k++)area+=sw.sample(fixture,a+(k+.5)*dt,s)[current]*dt;
    const delta=sw.sample(fixture,b,s)[charge]-sw.sample(fixture,a,s)[charge];
    near(area,delta,1e-16+.0003*Math.abs(delta),fixture+" ∫"+current+" dt");
  }
}
console.log(`Planar bias, gradients, equilibrium, C–V, body effect, integration and ${operatingPoints} switching operating points passed.`);
