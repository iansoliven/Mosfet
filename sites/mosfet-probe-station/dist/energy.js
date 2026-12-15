// Drain-port measurements use seconds, watts and joules. Load after switching.js.
(function (root) {
  "use strict";
  const SW = root.SwitchBench;
  const cache = new Map();
  const samplePower = point => point.power ?? point.vd * point.id;
  const supportsEdges = fixture => fixture === "resistive" || fixture === "inductive";

  // The settled solution repeats exactly. For startup, keep different electrical
  // cycles separate so that changing a cursor never changes the device history.
  function cycleRecord(fixture, params, index) {
    const p = {...SW.settings, ...params};
    const cycle = p.initial === "settled" ? 0 : index;
    const key = [fixture, cycle, ...Object.keys(SW.settings).map(k => p[k])].join("|");
    if (cache.has(key)) return cache.get(key);
    const period = SW.period(p);
    const origin = cycle * period;
    const samples = SW.sampleWindow(fixture, origin, origin + period, p, 24);
    const at = t => SW.sample(fixture, origin + t, p);
    const record = {period, origin, samples, at};
    if (cache.size >= 32) cache.delete(cache.keys().next().value);
    cache.set(key, record);
    return record;
  }

  // Seed the integration at exact driver, Miller and diode events, independent
  // of the number of screen pixels. Resolve high curvature in between. The two
  // sides of a jump in Coss current may have different one-sided limits.
  function buildTrace(record) {
    const {samples, origin, at, period} = record;
    const nodes = [];
    const power = t => samplePower(at(t));
    const scale = Math.max(1e-7, ...samples.map(p => Math.abs(samplePower(p))));
    function refine(a, pa, b, pb, depth) {
      const mid = (a+b)/2, pm = power(mid);
      const tolerance = 1e-8*scale + 0.0003*Math.max(Math.abs(pa), Math.abs(pm), Math.abs(pb));
      if (depth < 16 && Math.abs(pm - (pa+pb)/2) > tolerance) {
        refine(a,pa,mid,pm,depth+1);
        refine(mid,pm,b,pb,depth+1);
      } else {
        nodes.push({x:mid,y:pm}, {x:b,y:pb});
      }
    }
    for (let i=1; i<samples.length; i++) {
      const a = i===1 ? 0 : samples[i-1].time - origin;
      const b = i===samples.length-1 ? period : samples[i].time - origin;
      if (b<=a) continue;
      const pad = Math.min((b-a)*.01, Math.max(1e-18, 32*Number.EPSILON*(origin+period)));
      const pa = power(a+pad), pb = power(b-pad);
      nodes.push({x:a,y:pa});
      refine(a,pa,b,pb,0);
    }
    return nodes;
  }

  function integrate(record, start, end) {
    if (record.total && start===0 && end===record.period) return record.total;
    const nodes = record.nodes || (record.nodes = buildTrace(record));
    let absorbed=0, returned=0, peak=-Infinity, minimum=Infinity;
    let low=0, high=nodes.length-1;
    while (high-low>1) {
      const mid=Math.floor((low+high)/2);
      if (nodes[mid].x<=start) low=mid;
      else high=mid;
    }
    for(let i=low+1; i<nodes.length; i++) {
      const a=nodes[i-1], b=nodes[i];
      if(a.x>=end) break;
      const left=Math.max(start,a.x), right=Math.min(end,b.x);
      if(right<=left) continue;
      const slope=(b.y-a.y)/(b.x-a.x);
      const p=a.y+(left-a.x)*slope, q=a.y+(right-a.x)*slope;
      const span=right-left;
      peak=Math.max(peak,p,q);
      minimum=Math.min(minimum,p,q);
      if (p>=0 && q>=0) absorbed+=span*(p+q)/2;
      else if (p<=0 && q<=0) returned-=span*(p+q)/2;
      else {
        // Split exactly at the linear segment's power zero crossing.
        const factor=span/(2*Math.abs(p-q));
        absorbed+=factor*Math.max(p,q)**2;
        returned+=factor*Math.min(p,q)**2;
      }
    }
    const result={absorbed,returned,peak,minimum};
    if(start===0 && end===record.period) record.total=result;
    return result;
  }

  // Keep extrema in each display bin. The integral always uses the full mesh.
  function powerTrace(fixture,params,start,end) {
    const period=SW.period(params);
    const at=t=>({x:t,y:samplePower(SW.sample(fixture,t,params))});
    if(end<=start) return [at(start)];
    const points=[at(start)];
    let bin=-1, begin=null, low=null, high=null, last=null;
    function flush() {
      if(!begin) return;
      const extrema=low.x<high.x?[low,high]:[high,low];
      for(const v of [begin,...extrema,last]) {
        const previous=points[points.length-1];
        if(previous.x!==v.x || previous.y!==v.y) points.push(v);
      }
    }
    for(let i=Math.floor(start/period);i<=Math.floor(end/period);i++){
      if(i*period>=end) break;
      const record=cycleRecord(fixture,params,i);
      const nodes=record.nodes || (record.nodes=buildTrace(record));
      for(const sample of nodes) {
        const x=i*period+sample.x;
        if(x<=start || x>=end) continue;
        const next=Math.floor((x-start)/(end-start)*1000);
        const point={x,y:sample.y};
        if(bin!==next) {
          flush();
          bin=next;
          begin=low=high=point;
        }
        if(point.y<low.y) low=point;
        if(point.y>high.y) high=point;
        last=point;
      }
    }
    flush();
    points.push(at(end));
    return points;
  }

  function measure(fixture,params,timeA,timeB) {
    if (![timeA,timeB].every(t=>Number.isFinite(t) && t>=0)) throw new RangeError("Invalid scope timestamps");
    const start=Math.min(timeA,timeB), end=Math.max(timeA,timeB), duration=end-start;
    if (!duration) {
      const peak=samplePower(SW.sample(fixture,start,params));
      return {start,end,duration,net:0,absorbed:0,returned:0,average:peak,peak,minimum:peak,oriented:0};
    }
    const period=SW.period(params);
    let absorbed=0, returned=0, peak=-Infinity, minimum=Infinity;
    const first=Math.floor(start/period), last=Math.floor(end/period);
    for(let i=first; i<=last; i++) {
      const left=Math.max(0,start-i*period);
      const right=Math.min(period,end-i*period);
      if(right<=left) continue;
      const part=integrate(cycleRecord(fixture,params,i),left,right);
      absorbed+=part.absorbed;
      returned+=part.returned;
      peak=Math.max(peak,part.peak);
      minimum=Math.min(minimum,part.minimum);
    }
    const net=absorbed-returned;
    return {start,end,duration,net,absorbed,returned,average:net/duration,peak,minimum,
      oriented:timeA<=timeB ? net : -net};
  }

  // Use a consistent 10% of the nominal current and bus, never a fraction
  // of a clipped trace maximum. Each pair must belong to one monotone edge.
  function findEdge(record,params,edge) {
    const bus=params.bus??SW.settings.bus, load=params.load??SW.settings.load;
    if (!(bus>0 && load>0)) return null;
    const {samples,origin,at}=record;
    const turnOn=edge==="on";
    const current=p=>p.id-.1*load, voltage=p=>.1*bus-p.vd;
    const from=turnOn?current:voltage, to=turnOn?voltage:current;
    const direction=turnOn?1:-1;
    function crossing(fn,left,right) {
      for(let n=0;n<42;n++) {
        const mid=(left+right)/2;
        if(direction*fn(at(mid))<0) left=mid;
        else right=mid;
      }
      return (left+right)/2;
    }
    let start=null;
    for(let i=1;i<samples.length;i++) {
      const a=samples[i-1],b=samples[i];
      if ((b.vg-a.vg)*direction<0) { start=null;continue; }
      const lo=a.time-origin,hi=b.time-origin;
      if (direction*from(a)<0 && direction*from(b)>=0) start=crossing(from,lo,hi);
      if (start!==null && direction*to(a)<0 && direction*to(b)>=0) {
        const end=crossing(to,lo,hi);
        if(end>start) return {start,end};
      }
    }
    return null;
  }
  function edgeWindow(fixture,params,anchorTime,edge) {
    if(!supportsEdges(fixture) || !["on","off"].includes(edge)) return null;
    if(!Number.isFinite(anchorTime) || anchorTime<0) return null;
    const period=SW.period(params), cycle=Math.floor(anchorTime/period);
    const record=cycleRecord(fixture,params,cycle);
    if (!Object.hasOwn(record,edge)) record[edge]=findEdge(record,params||{},edge);
    const pair=record[edge];
    if(!pair) return null;
    const start=cycle*period+pair.start, end=cycle*period+pair.end;
    return {start,end,center:(start+end)/2};
  }

  function panel(s,point) {
    const {si}=root.StationCharts, {btn,meter}=root.ProbeUI;
    const {fixture,sw,time,timeB,dualTime}=s;
    const edges=supportsEdges(fixture);
    let controls="", note="";
    if(edges) {
      const on=edgeWindow(fixture,sw,time,"on"), off=edgeWindow(fixture,sw,time,"off");
      const action=(label,key,available)=>btn(label,"energy-"+key,null,"btn",
        `aria-pressed="${s.energyEdge?.which===key}" ${available?"":"disabled"}`);
      controls=action("Turn-on","on",on)+action("Turn-off","off",off);
      note="Turn-on runs from 10% of load current to 10% of bus voltage. Turn-off reverses those crossings.";
      if(!on || !off) note+=" A disabled window needs two threshold crossings in this cycle.";
    } else {
      note="Drain power includes output-capacitance current. A negative value means the device returns energy to the circuit.";
    }
    const m=dualTime ? measure(fixture,sw,time,timeB) : null;
    const label=s.energyEdge?.which==="on"?"Eon":s.energyEdge?.which==="off"?"Eoff":"Net energy";
    const summary=m ? `<div class="readouts">${meter(label,si(m.net,"J"),true)}${meter("Absorbed",si(m.absorbed,"J"))}${meter("Returned",si(m.returned,"J"))}${meter("Mean power",si(m.average,"W"))}</div>` : "";
    const interval=m ? `<span class="small">Peak ${si(m.peak,"W")} · ${si(m.duration,"s",3)} · ${time<=timeB?"A to B":"B to A"}</span>` :
      '<span class="small">Use both cursors to integrate power.</span>';
    return `<div class="drain-energy"><div class="bench-toolrow"><b>Drain power</b><output>${si(samplePower(point),"W")}</output>${interval}<span class="filler"></span>${controls}</div>${summary}<p class="footnote" style="padding:0 15px 12px">P = VDS × ID. ${note} Energy covers the drain port only.</p></div>`;
  }
  root.SwitchEnergy=Object.freeze({samplePower,measure,powerTrace,edgeWindow,panel});
  if(typeof module!=="undefined" && module.exports) module.exports=root.SwitchEnergy;
})(typeof window==="undefined"?globalThis:window);
