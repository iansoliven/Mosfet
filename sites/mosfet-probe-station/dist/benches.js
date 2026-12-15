(function benchesAsset(){
"use strict";
const U=ProbeUI,C=StationCharts,{esc,si,fmt}=C,{header,btn,seg,select,range,spec,meter,valLine}=U;
const drawControls=(list,params,group)=>list.map(c=>range(c,params[c.key]??c.value,group)).join("");
const SW=SwitchBench;const fixtures={inductive:"Clamped inductive",resistive:"Resistive load",buck:"Synchronous buck",recovery:"Double-pulse recovery"};
const scopeParams=[
  spec("gate","Driver high","V",3,12,.1),spec("gateLow","Driver low","V",-5,2,.1),
  spec("rg","Gate resistance","Ω",1,60,1),spec("bus","Bus voltage","V",3,60,1),
  spec("load","Load current","A",.1,20,.1)
];
const scopeExtras=[spec("freq","Switching frequency","kHz",20,1000,10),spec("duty","Duty cycle","%",15,85,1),spec("temp","Junction temperature","°C",-40,150,5)];
const initial={settled:"Periodic steady state",off:"Gate at driver low",on:"Gate at driver high"};const speed={"0.25":"0.25×","0.5":"0.5×","1":"1×","2":"2×","4":"4×"};
const optionRow=(n,html)=>`<div class="optrow"><label>${esc(n)}</label>${html}</div>`;
const powerCells=U.groups["Power devices"];
function switchDevice(s){return Object.hasOwn(powerCells,s.sw.device)?s.sw.device:"trench";}
function scopeLayout(s){const f=s.fixture,allowed=SW.availableTraces[f];return `<div class="instrument-grid"><div class="column left"><section class="card">${header("Oscilloscope","scope",select("fixture",fixtures,f,"Switching fixture"))}<div class="scope-stage inner-stage"><div class="stage-top"><span><i class="lamp"></i>TIME DOMAIN</span><span id="scope-runstats"></span></div><div id="scope-mount"></div><div class="stage-legend">${U.legend(s.channels.filter(k=>allowed.includes(k)).map(k=>[SW.traces[k].label,SW.traces[k].color]))}</div></div>
<div class="bench-toolrow"><label>Cycles</label>${seg("cycles",{"1":"1","4":"4","12":"12"},String(s.cycles))}${btn(s.edgeZoom?"Full record":"Zoom to edge","edgezoom","zoom","btn")}<span class="filler"></span>${seg("cursor",{A:"A",B:"B"},s.scopeKey)} ${btn(s.dualTime?"Hide B":"Add cursor B","dualTime",null,"btn")}</div>
<div class="readouts" id="scope-meters"></div><div class="vizline"><span>Point to inspect. Drag to hold an instant. Use ← and → to step.</span></div>
<section id="energy-panel" aria-label="Drain energy measurement"></section>
<details class="accordion" ${s.traceOpen?"open":""} data-details="traces"><summary>Scope channels</summary><div class="scope-options">${allowed.map(k=>`<label class="toggle"><input type="checkbox" data-trace="${k}" ${s.channels.includes(k)?"checked":""}>${esc(SW.traces[k].name)}</label>`).join("")}</div></details></section>
<section class="card">${header("Silicon at the cursor","layers")}<div class="bench-toolrow"><label class="row-flex"><span class="small">Power cell</span>${select("switchDevice",powerCells,switchDevice(s),"Power cell")}</label></div><div id="scene-host"></div><div id="layer-host"></div><div class="s-context" id="switch-observe"></div></section>
<section class="card">${header("Gate–drain coupling","curve")}<div class="context-body" id="scope-coupling"></div></section></div>
<div class="column right"><section class="card">${header("Drive & load","sliders",btn("Reset","reset","reset","softbtn"))}<div class="controls-body">${drawControls(scopeParams,s.sw,"sw")}${f==="buck"?range(spec("dead","Dead time","ns",0,400,5),s.sw.dead,"sw"):""}</div><details class="accordion" data-details="swmore" ${s.swMore?"open":""}><summary>Timing & temperature</summary><div>${drawControls(scopeExtras,s.sw,"sw")}</div></details><div class="card-footer">${optionRow("Initial gate state",select("initial",initial,s.sw.initial,"Initial gate state"))}${optionRow("Run speed",select("speed",speed,String(s.speed),"Run speed"))}${btn("Restart from initial state","rewind","reset","softbtn")}</div></section>
<section class="card">${header("Switching fixture","circuit")}<div class="sw-figure" id="fixture-image"></div><div class="s-context" id="fixture-info"></div></section>
<section class="card">${header("Scope cursors","cross")}<div class="probe-body" id="scope-inspector"></div></section></div></div>`;}
function calcWindow(s){if(s.dragWindow)return s.dragWindow;const T=SW.period(s.sw),span=T*s.cycles;if(s.edgeZoom&&s.zoomRange)return s.zoomRange;const start=Math.max(0,Math.floor(s.time/span)*span);return{start,end:start+span}}
function scopeFrame(s){const win=calcWindow(s),allowed=s.channels.filter(k=>SW.availableTraces[s.fixture].includes(k));
 const key=[s.fixture,JSON.stringify(s.sw),s.cycles,win.start,win.end,allowed.join(",")].join("/");
 if(s.scopeCache?.key!==key){const values=SW.sampleWindow(s.fixture,win.start,win.end,s.sw,s.cycles===12?740:490);const lines=allowed.map(k=>({...SW.traces[k],key:k,name:SW.traces[k].label,points:k==="power"?SwitchEnergy.powerTrace(s.fixture,s.sw,win.start,win.end):values.map(v=>({x:v.time,y:v[k]||0}))}));s.scopeCache={key,values,lines,win,html:C.scope(lines,{...win,cursor:s.time})};const node=document.querySelector("#scope-mount");if(node)node.innerHTML=s.scopeCache.html;}
 return s.scopeCache;}
function closestEdge(s){const T=SW.period(s.sw),b=Math.max(0,s.time-.55*T),e=s.time+.6*T,all=SW.sampleWindow(s.fixture,b,e,s.sw,700);let best=null,score=-1;for(let i=1;i<all.length;i++){const a=all[i-1],v=all[i],ds=Math.abs(v.vd-a.vd)/(v.time-a.time);const weight=1+3*Math.abs(v.time-s.time)/T;if(ds/weight>score){best=v.time;score=ds/weight}}const w=Math.max(T*.065,Math.min(T*.35,(s.sw.rg+2)*8e-9));return {start:Math.max(0,best-w/2),end:Math.max(0,best-w/2)+w,center:best};}
function couplingComparison(s,time,selected){
 const device=switchDevice(s);
 const other=device==="trench"?"shield":"trench";
 const rows=[device,other].map(id=>{
   const pars={...s.sw,device:id};
   const qFull=SW.landmarks(pars,s.fixture).qMiller;
   const qNow=id===device?selected.driverQgd:SW.sample(s.fixture,time,pars).driverQgd;
   return `<tr><th scope="row">${esc(powerCells[id])}</th><td>${esc(si(qFull,"C"))}</td><td>${esc(si(qNow,"C"))}</td></tr>`;
 }).join("");
 const gate=s.fixture==="recovery"?"Companion gate":"DUT gate";
 return `<table class="scope-charge-table" style="width:100%;text-align:left;border-spacing:0 .45rem"><thead><tr><th scope="col">Power cell</th><th scope="col">Full Miller QGD</th><th scope="col">QGD at cursor</th></tr></thead><tbody>${rows}</tbody></table><p class="footnote">${gate}. Both cases use this fixture, driver waveform, bus, load and temperature. Illustrative coupling factors assume equal active die area. Voltage ratings are unspecified.</p>`;
}
function switchRead(s,host,draw=true){const cache=scopeFrame(s),selected=s.dualTime&&s.scopeKey==="B"?s.timeB:s.time,time=s.hoverTime??selected,v=SW.sample(s.fixture,time,s.sw),a=SW.sample(s.fixture,s.time,s.sw);
 const out=document.querySelector("#scope-mount svg"),curs=out.querySelector("[data-cursors]"),height=out.viewBox.baseVal.height;
 let lines=C.cursorMarkup(cache.win.start,cache.win.end,s.time,s.timeB,s.dualTime,height);
 if(s.hoverTime!=null){const x=83+(time-cache.win.start)/(cache.win.end-cache.win.start)*707;lines+=`<path d="M${x} 15V${height-29}" stroke="#eaf1f1" stroke-dasharray="1 3" stroke-width="1.3"/>`}
 curs.innerHTML=lines;out.setAttribute("aria-valuenow",String(time));
 document.getElementById("scope-runstats").textContent=(s.hoverTime!=null?"Preview":s.running?"Running":"Hold")+" · cycle "+v.cycle;
 document.getElementById("scope-meters").innerHTML=meter(s.hoverTime!=null?"Preview time":"Time · "+s.scopeKey,si(time,"s"),true)+meter("VGS",si(v.vg,"V"))+meter("VDS",si(v.vd,"V"))+meter("ID",si(v.id,"A"));
 document.getElementById("switch-observe").innerHTML=`<b>${esc(v.state)}</b><p class="context-text">${esc(v.detail)}</p><p class="footnote">The cross-section follows instantaneous terminal bias. Carrier paths and internal power-cell fields are qualitative.</p>`;
 const b=SW.sample(s.fixture,s.timeB,s.sw);
 const interval=s.dualTime?valLine("Cursor B",si(s.timeB,"s"))+
   valLine("Δt  (B − A)",si(s.timeB-s.time,"s"))+valLine("ΔVDS",si(b.vd-a.vd,"V"))+
   valLine("∫ IG dt  (A to B)",si(b.driverCharge-a.driverCharge,"C"))+
   valLine("∫ IGD dt  (A to B)",si(b.driverQgd-a.driverQgd,"C")):"";
 const measuredGate=s.fixture==="recovery"?"High-side companion gate":"DUT gate";
 document.getElementById("scope-inspector").innerHTML=valLine("Cursor A",si(s.time,"s"))+interval+
   `<h3>${measuredGate}</h3>`+valLine("Driver command",si(v.driverCommand,"V"))+
   valLine("Gate current IG",si(v.driverCurrent,"A"))+valLine("Miller current IGD",si(v.driverIgd,"A"))+
   valLine("Total gate charge QG",si(v.driverCharge,"C"))+valLine("Miller charge QGD",si(v.driverQgd,"C"))+
   '<p class="footnote">QG is signed relative to zero gate bias. QGD is the portion associated with drain slew in the gate-charge model.</p>';
 document.getElementById("scope-coupling").innerHTML=couplingComparison(s,time,v);
 const panel=document.getElementById("energy-panel");
 const action=panel.contains(document.activeElement)?document.activeElement.dataset.act:null;
 panel.innerHTML=SwitchEnergy.panel(s,v);
 if(action)panel.querySelector(`[data-act="${action}"]`)?.focus({preventScroll:true});
 if(draw){const id=switchDevice(s),p={...U.defaults(id),vg:v.vg,vd:v.vd,temp:s.sw.temp};const m={...U.powerModel(id,p),current:v.id,diode:v.diode,channelCurrent:v.channel,region:v.state};host(id,p,m,{active:v.active},v);
 document.getElementById("fixture-image").innerHTML=SW.circuit(s.fixture,v,s.sw);document.getElementById("fixture-info").innerHTML=`<p class="context-text">${esc(SW.fixtures[s.fixture].description)}</p><p class="footnote">${esc(SW.fixtures[s.fixture].assumption||"")}</p>`;}}
function ateLayout(s){const d=Measurements.list.find(x=>x.id===s.test);return `<div class="instrument-grid"><div class="column left"><section class="card">${header("Measurement trace","curve",select("test",Object.fromEntries(Measurements.list.map(v=>[v.id,v.name])),d.id,"ATE measurement"))}
<div class="readout-copy" id="ate-plot-title"></div><div class="plotwrap" id="plot-mount"></div><div class="plot-footer" id="ate-plot-footer"><span class="plot-key"><i></i> Swept measurement</span><span>Click or drag the cursor to inspect a sample</span></div><div class="readouts" id="ate-meters"></div><section id="log-panel" aria-label="Log extraction and check limits"></section></section>
<section class="card">${header("Silicon at the test point","layers")}<div id="scene-host"></div><div id="layer-host"></div><div class="s-context" id="ate-observe"></div></section></div>
<div class="column right"><section class="card">${header("Test conditions","sliders",btn("Reset","reset","reset","softbtn"))}<div class="controls-body">${d.id==="threshold"?'<label class="optrow">Drain connection <span class="selectbox"><select id="ate-drain-connection"><option value="fixed">Fixed VDS · 100 mV</option><option value="tied">Gate tied to drain</option></select></span></label>':""}${drawControls(d.controls,s.ateParams,"ate")}</div></section>
<section class="card">${header("Force & measure","circuit")}<div class="context-body"><h3>Force</h3><p class="context-text" id="ate-force-text">${esc(d.force)}</p><h3 style="margin-top:10px">Measure</h3><p class="context-text">${esc(d.measure)}</p></div></section>
<section class="card">${header("Extraction result","target")}<div class="context-body" id="ate-extraction"></div></section></div></div>`;}
function ateRead(s,host){const key=s.test+JSON.stringify(s.ateParams);if(s.ateCache?.key!==key){s.ateCache={key,run:Measurements.run(s.test,s.ateParams)};s.pointIndex=null;}
 const r=s.ateCache.run,i=U.clamp(s.pointIndex??MeasurementInspector.defaultIndex(r),0,r.points.length-1),p=r.points[i];s.plotData={kind:"ate",points:r.points};document.getElementById("ate-plot-title").textContent=r.title;
 const plotHost=document.getElementById("plot-mount");
 const linked=MeasurementInspector.render(plotHost,r,{selectedIndex:s.pointIndex,onInspect:index=>{s.pointIndex=index;ateRead(s,host);}});
 document.getElementById("ate-plot-footer").style.display=linked?"none":"";
 if(!linked){
   const preserveFocus=document.activeElement?.classList?.contains("plot-svg");
   plotHost.innerHTML=C.plot({series:[{points:r.points}],mark:p,log:r.displayScale==="log",xlabel:`${r.xLabel} (${r.unitX})`,ylabel:`${r.yLabel} (${r.unitY})`});
   if(preserveFocus)plotHost.querySelector("svg")?.focus({preventScroll:true});
 }
 const connection=document.getElementById("ate-drain-connection");
 if(connection){
   connection.value=r.parameters.drainConnection;
   document.getElementById("ate-force-text").textContent=r.force;
   connection.onchange=()=>{s.ateParams.drainConnection=connection.value;ateRead(s,host);};
 }
 document.getElementById("ate-meters").innerHTML=meter(r.label,r.readout,true)+meter("Gate bias",si(p.vg,"V"))+meter("Drain bias",si(p.vd,"V"))+meter("Drain current",si(p.id,"A"));
 document.getElementById("ate-observe").innerHTML=`<b>${esc(r.highlight)}</b><p class="context-text">${esc(p.caption||r.explanation)}</p>`;
 document.getElementById("ate-extraction").innerHTML=`<h3>${esc(r.readout)}</h3><p class="context-text">${esc(r.explanation)}</p><p class="footnote">${esc(r.conditions)}</p><p class="footnote">${esc(r.modelNote)}</p><p class="footnote"><a href="${esc(r.reference.url)}" target="_blank" rel="noopener">${esc(r.reference.title)}</a></p>`;
 LabRecords.panel(s);
 const id=r.device||"trench",params={...U.defaults(id),vg:p.vg,vd:p.vd,vb:p.vb||0,temp:s.ateParams.temp??25,...(s.test==="threshold"?{width:2000}:{})};
 const m=U.model(id,params);
 m.current=p.id;
 if(p.diode!=null)m.diode=p.diode;
 if(p.channel!=null)m.channelCurrent=p.channel;
 host(id,params,m,{},p);}
window.ExperimentBenches={scopeLayout,switchRead,scopeFrame,closestEdge,calcWindow,ateLayout,ateRead,speed};
})();
