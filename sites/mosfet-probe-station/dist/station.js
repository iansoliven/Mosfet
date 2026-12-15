(function mainStation(){
"use strict";
const U=ProbeUI,C=StationCharts,B=ExperimentBenches,D=DcStation,V=DeviceView;
const {esc,fmt,si}=C,{btn,ico,header,select,seg}=U,$=id=>document.getElementById(id);
const tabs={station:["MOSFET probe station","Explore how bias changes charge, electric field, and current inside a transistor."],switching:["Switching bench","Scrub the switching waveform and inspect the current path at the same instant."],ate:["ATE measurements","Force a test condition, inspect the sweep, and extract a device parameter."],fields:["Field references","Inspect a solved silicon region and the assumptions behind each numerical probe."]};
const stageDefaults={view:"section",camera:StationOptics.fit(),sheetGain:3,zeroOutline:true,layer:"carriers",probes:{A:null,B:null},probeKey:"A",dual:false};
const reduced=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const S={...stageDefaults,tab:"station",device:"nmos",s:U.defaults("nmos"),plot:"output",cut:"depth",metric:"potential",logScale:false,refs:[],running:!reduced,speed:1,phase:.17,procOpen:false,traceOpen:false,swMore:false,fixture:"inductive",sw:{...SwitchBench.settings},cycles:4,scopeKey:"A",dualTime:false,channels:defaultChannels("inductive"),time:0,timeB:0,hoverTime:null,edgeZoom:false,zoomRange:null,test:"threshold",ateParams:{},pointIndex:null,guideId:null,step:0,instances:{},lastFrame:0,lastDynamic:0};
let viewContext=null,flows=[],drag=null,timer=null,renderPending=0;let savedStationPlaying=S.running;
S.scaleLock=false;S.lockedDomains={};S.resolveSupply=false;S.fieldCase="blocking";S.review=false;
S.familySettings={};S.familyOpen=false;
S.sweepAxis="vd";S.sweepLoop=false;S.sweepDirection=1;
S.cvUnits="absolute";S.cvFrequency="low";S.lessonReference=null;
let mountedTool=null, fieldReturn=null;
const optics=StationOptics.init(S,()=>viewContext,placeProbe,drawProbes,renderTopology);
const storedProbes=new Map();
function disposeTool(){mountedTool?.destroy?.();mountedTool=null;}
function probeFamily(device){return U.isCore(device)?"planar":U.isPower(device)?"power":device;}
function probeState(){
 return {device:S.device,params:{tox:S.s.tox},A:S.probes.A?{...S.probes.A}:null,B:S.probes.B?{...S.probes.B}:null,dual:S.dual,key:S.probeKey,slice:S.s.slice};
}
function restoreProbes(saved,restoreSlice=false){
 if(!saved||probeFamily(S.device)!==probeFamily(saved.device))return;
 const from=saved.device,to=S.device;
 const move=p=>{
   if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))return null;
   if(from===to||!U.isCore(from)||!U.isCore(to))return {...p};
   const a=from==="moscap"?[177,665]:[249,591],b=to==="moscap"?[177,665]:[249,591];
   return {x:U.clamp(b[0]+(p.x-a[0])/(a[1]-a[0])*(b[1]-b[0]),2,837),y:p.y};
 };
 S.probes={A:move(saved.A),B:move(saved.B)};S.dual=!!saved.dual&&!!S.probes.B;S.probeKey=S.dual&&saved.key==="B"?"B":"A";
 if(restoreSlice&&Number.isFinite(saved.slice))S.s.slice=U.clamp(saved.slice,0,1);
}
function savedProbe(){
 const family=probeFamily(S.device);
 if(storedProbes.has(family))return storedProbes.get(family);
 try{return JSON.parse(localStorage.getItem("mosfet-probe.v1."+family));}catch{return null;}
}
function currentColorScale(){
 if(S.scaleLock&&S.lockedColor)return S.lockedColor;
 return Math.max(.5,...[...S.refs,{id:S.device,s:S.s}].filter(r=>U.isCore(r.id)).map(r=>{
   const m=U.model(r.id,r.s);
   return Math.max(Math.abs(m.surface),Math.abs(r.s.vb),Math.abs(r.s.vd||0)+.6);
 }));
}
function syncHash(){const h="#"+S.tab;if(location.hash!==h){try{history.replaceState(null,"",h)}catch{}}}
function tip(s){const t=$("toast");t.textContent=s;t.classList.add("show");clearTimeout(timer);timer=setTimeout(()=>t.classList.remove("show"),1800)}
function actions(){const a=$("head-actions");if(S.tab==="station")a.innerHTML=btn(S.refs.length?"Pin another state":"Pin reference","snapshot","pin","btn",S.refs.length===2?"disabled":"")+select("speed",B.speed,String(S.speed),"Sweep and carrier motion speed")+btn(S.running?"Pause motion":"Play motion","run",S.running?"pause":"play","btn primary");
 else if(S.tab==="switching"&&S.recoveryReference)a.replaceChildren();
 else if(S.tab==="switching")a.innerHTML=btn("Restart","rewind","reset")+btn(S.running?"Pause run":"Run continuously","run",S.running?"pause":"play","btn primary");
 else if(S.tab==="ate"&&S.recoveryReference)a.innerHTML=btn("Blind ATE review","review","book","btn");
 else if(S.tab==="ate")a.innerHTML=S.review?btn("Return to measurements","review","back","btn"):btn("Blind ATE review","review","book","btn")+btn("Return to extraction","extract","cross","btn primary");
 else a.innerHTML=btn("Back to probe station","backToStation","back","btn");
 if(S.tab!=="fields"&&!S.review&&!S.recoveryReference){
   const target=S.tab==="station"?"plotted curves":S.tab==="switching"?"visible scope channels":"measurement trace";
   a.insertAdjacentHTML("afterbegin",btn("CSV","export-data","download","btn export-button",`title="Export ${target}" aria-label="Export ${target} to CSV"`));
 }
}
function lessonBand(){const g=ProbeLessons.find(v=>v.id===S.guideId),holder=$("lesson-band");if(!g){holder.innerHTML="";return}const x=g.steps[S.step];holder.innerHTML=`<div class="lesson-band"><div><b>${esc(g.title)} · ${S.step+1} of ${g.steps.length} · ${esc(x.title)}</b><p>${esc(x.text)}</p></div><div class="miniacts">${btn("","prevstep","back","square",`aria-label="Previous lesson step" ${S.step===0?"disabled":""}`)}${btn(S.step===g.steps.length-1?"Finish":"Next step","nextstep",null,"btn")}${btn("","endlesson","times","square",'aria-label="Close lesson"')}</div></div>`;}
function resetProbe(){S.camera=StationOptics.fit();S.probes={A:null,B:null};S.probeKey="A";S.dual=false;}
function setDevice(id,keep=false){
 BiasSweep.halt(S);
 S.sweepAxis="vd";
 if(!U.names[id])return;
 const previous=S.device,probes=probeState(),profile=S.plot==="profile"&&U.isCore(previous)&&U.isCore(id);
 S.instances[previous]={...S.s};S.device=id;S.s=keep&&S.instances[id]?{...S.instances[id]}:U.defaults(id);
 S.plot=profile?"profile":Object.keys(D.plotsFor(id))[0];S.view="section";
 if(!profile){S.metric="potential";S.cut="depth";}
 resetProbe();restoreProbes(probes);
}
function setTest(id){const d=Measurements.list.find(x=>x.id===id);if(!d)return;S.test=id;S.ateParams=Object.fromEntries(d.controls.map(c=>[c.key,c.value]));S.ateCache=null;S.pointIndex=null;resetProbe();}
function defaultChannels(f){return f==="recovery"?["driverGate","vd","stored","id","power"]:f==="buck"?["vg","vd","id","diode","power"]:["vg","vd","id","power"];}
function setFixture(id,restart=true){if(!SwitchBench.fixtures[id])return;S.energyEdge=null;S.fixture=id;S.channels=defaultChannels(id);S.scopeCache=null;S.timeB=0;S.edgeZoom=false;S.zoomRange=null;S.scopeKey="A";S.dualTime=false;S.hoverTime=null;if(restart)S.time=.16*SwitchBench.period(S.sw);resetProbe();}
function tab(which,keepGuide=false){if(!tabs[which])return;
 BiasSweep.halt(S);document.body.classList.remove("focus-view");if(!keepGuide)S.guideId=null;if(which!==S.tab){if(S.tab==="station"){savedStationPlaying=S.running;fieldReturn=probeState();}S.tab=which;S.running=which==="station"?savedStationPlaying:false;S.hoverTime=null;S.view="section";S.review=false;S.recoveryReference=false;resetProbe();if(which==="station")restoreProbes(fieldReturn);if(which==="switching"&&S.time===0)S.time=.162*SwitchBench.period(S.sw);}syncHash();build();}
function renderLesson(g,i){BiasSweep.halt(S);S.familyOpen=false;
 document.body.classList.remove("focus-view");const z=g.steps[i];S.guideId=g.id;S.step=i;if(z.tab!==S.tab){if(S.tab==="station")savedStationPlaying=S.running;resetProbe();}S.tab=z.tab;S.running=false;S.review=false;S.recoveryReference=false;S.view="section";S.layer=z.layer||"carriers";S.lessonReference=null;
 if(z.tab==="station"){
   const camera=z.device===S.device&&i>0?S.camera:null;
   setDevice(z.device);S.s={...U.defaults(z.device),...z.params};
   if(camera)S.camera=camera;
   S.plot=z.plot&&D.plotsFor(z.device)[z.plot]?z.plot:Object.keys(D.plotsFor(z.device))[0];
   if(S.plot==="transfer")S.sweepAxis="vg";
    if(S.device==="cmos"&&S.plot==="transient"&&S.s.time==null)S.s.time=0;
   S.logScale=z.log??false;S.s.time=S.s.time??undefined;
   if(z.plot==="profile"){S.cut="depth";S.metric=z.metric||"potential";}
   if(z.plot==="cv"){S.cvFrequency="low";S.cvUnits="absolute";}
   if(z.compareWith){
     const reference={...U.defaults(z.device),...z.compareWith},target=U.model(z.device,reference).current;
     S.lessonReference={params:reference,current:target};
     if(z.matchCurrent){
       let low=0,high=4;
       for(let n=0;n<36;n++){const vg=(low+high)/2;if(U.model(z.device,{...S.s,vg}).current<target)low=vg;else high=vg;}
       S.s.vg=(low+high)/2;
     }
   }
 }
 else if(z.tab==="switching"){S.sw={...SwitchBench.settings,...z.params};setFixture(z.fixture,false);const period=SwitchBench.period(S.sw);S.time=(z.atFraction??.2)*period;if(z.phaseMatch){const samples=SwitchBench.sampleWindow(z.fixture,0,period,S.sw,600);const eligible=samples.filter(p=>p.state.toLowerCase().includes(z.phaseMatch.toLowerCase()));if(eligible.length)S.time=eligible.reduce((a,b)=>Math.abs(a.time-S.time)<Math.abs(b.time-S.time)?a:b).time;}}
 else{setTest(z.test);S.ateParams={...S.ateParams,...z.params}}syncHash();build();}
function mountScene(id,params,m,over={},measurePoint=null){const host=$("scene-host");if(!host)return;const focused=document.activeElement?.id==="silicon-view";const ctx=U.getContext(id,params,m,S.layer,{id,sheetGain:S.sheetGain,zeroOutline:S.tab==="station"&&S.zeroOutline,colorRange:S.tab==="station"?currentColorScale():null,...over}),sv=S.tab==="station"?S.view:"section";const localState={...S,view:sv};const scene=V.stage(id,ctx,localState,{measurePoint});const b=scene.sc.defaultProbe||{x:415,y:165};if(!S.probes.A)S.probes.A={...b};if(S.dual&&!S.probes.B)S.probes.B={x:U.clamp(b.x+64,75,730),y:b.y+5};host.innerHTML=scene.html;if(focused)$("silicon-view")?.focus({preventScroll:true});
 if(S.tab!=="station")host.insertAdjacentHTML("beforeend",'<div class="vizline" style="margin-top:7px"><span id="bench-probe"></span></div>');
 viewContext={id,ctx,m,sc:scene.sc};optics.mount();drawProbes();
 const heightControl=$("sheet-scale");
 if(heightControl){
   heightControl.hidden=sv!=="section"||!U.isCore(id)||!["carriers","current"].includes(S.layer);
   heightControl.querySelector("output").textContent=fmt(S.sheetGain)+"×";
 }
 flows=V.prepareFlows(host,scene.groups);V.motion(flows,S.phase);
 const bar=$("layer-host");if(bar){let s=sv==="layout"?"":V.layerbar(S.layer);if(bar.innerHTML!==s)bar.innerHTML=s;}
 if(S.tab==="station"){const sl=$("slice-host");if(sl){const proposed=sv==="layout"||U.isPower(id)?`<div class="slice-tools"><label for="section-slice">Cut position</label><input id="section-slice" aria-label="Cut position" type="range" data-range="s" data-key="slice" min="0" max="1" step=".01" value="${S.s.slice}"><span data-slice-pct>${fmt(S.s.slice*100,0)}%</span></div>`:"";const inp=sl.querySelector("input");if(!inp&&!proposed||inp&&proposed){if(inp&&document.activeElement!==inp)inp.value=S.s.slice;const z=sl.querySelector("[data-slice-pct]");if(z)z.textContent=fmt(S.s.slice*100,0)+"%";}else sl.innerHTML=proposed;}}
 if(S.tab!=="station")updateBenchProbe();}
function drawProbes(){
 const target=$("probe-marks");
 if(target)target.innerHTML=V.marks(S,viewContext);
}
function updateBenchProbe(){const out=$("bench-probe");if(!out||!viewContext)return;const q=S.probes.A;if(!q)return;const a=V.inspect(viewContext.id,viewContext.ctx,q.x,q.y);out.textContent="Probe A · "+(a.region||"Silicon")+" — "+(a.detail||"");}
function renderTopology(){
 const host=$("topology-host");if(!host||!viewContext)return;
 StationTopology.render(host,{id:S.device,ctx:viewContext.ctx,point:S.probes[S.probeKey],probeKey:S.probeKey,view:S.view,zoom:S.camera.z>1},selection=>{
   S.view="section";if(selection.block)S.s.block=selection.block;
   if(selection.point)S.probes[S.probeKey]={...selection.point};
   if(selection.zoom)S.camera.z=Math.max(3,S.camera.z);
   else if(selection.zoom===false)S.camera=StationOptics.fit();
   if(selection.point&&S.camera.z>1){
     const p=StationOptics.projection(viewContext,selection.point);
     S.camera.x=p.x;S.camera.y=p.y;
   }
   build();
 });
}
function renderProbes(){if(!viewContext)return;drawProbes();if(S.tab==="station"){D.pointPanel(S,viewContext.id,viewContext.ctx);renderTopology();if(S.plot==="profile")D.plotUI(S,viewContext.ctx);}else updateBenchProbe();}
function uniqueArt(svg,i){const ids=[...svg.matchAll(/\bid="([^"]+)"/g)].map(a=>a[1]);for(let id of [...new Set(ids)])svg=svg.split('id="'+id+'"').join('id="mini'+i+'-'+id+'"').split('url(#'+id+')').join('url(#mini'+i+'-'+id+')');return svg;}
function referenceDelta(reference,live) {
 const before=U.model(reference.id,reference.s);
 if(U.isIntegrated(reference.id))return "ΔVOUT "+si(live.out-before.out,"V",3);
 if(reference.id==="moscap")return "ΔQG / A "+fmt((live.qgate-before.qgate)*100,4)+" µC/cm²";
 return "ΔID "+si(live.current-before.current,"A",3)+"  ·  ΔVTH "+si(live.vt-before.vt,"V",3);
}
function compare(){const h=$("compare-host");if(!h)return;if(!S.refs.length){h.innerHTML="";return}const list=[...S.refs,{id:S.device,s:S.s,live:true}];
 const colorRange=currentColorScale();
 const live=U.model(S.device,S.s);
 const columns=list.map((r,i)=>{
   const m=U.model(r.id,r.s),ctx=U.getContext(r.id,r.s,m,S.layer,{id:r.id,colorRange,sheetGain:S.sheetGain,zeroOutline:S.zeroOutline});
   const art=V.sectionArt(r.id,ctx,"section").art;
   const stateLabel=r.live?"Current":"Ref "+(i+1);
   const condition=U.isIntegrated(r.id)?"OUT "+si(m.out,"V"):"VG "+fmt(r.s.vg)+" V · VD "+fmt(r.s.vd||0)+" V";
   const quantity=r.id==="moscap"?"Gate charge / area "+fmt(m.qgate*100,2)+" µC/cm²":
        U.isIntegrated(r.id)?m.region||m.state||"":"ID "+si(m.current,"A");
   const delta=!r.live&&r.id===S.device?`<div class="compare-delta">Live − ${stateLabel} · ${esc(referenceDelta(r,live))}</div>`:"";
   const remove=r.live?"":btn("Remove","remove-ref",null,"softbtn",`data-index="${i}" aria-label="Remove reference ${i+1}"`);
   const recall=r.live?"":btn("Recall","restore-ref",null,"softbtn",`data-index="${i}" aria-label="Recall reference ${i+1}"`);
   return `<div><strong>${stateLabel} · ${esc(U.names[r.id])}</strong><svg viewBox="0 0 840 340" role="img" aria-label="${esc(U.names[r.id])} comparison">${uniqueArt(art,i)}</svg><span>${esc(condition)}<br>${esc(quantity)}</span>${delta}<div class="ref-actions">${recall}${remove}</div></div>`;
 }).join("");
 h.innerHTML=`<section class="card">${header("Pinned comparison","pin",btn("Clear","clearref",null,"softbtn"))}<div class="comparison-grid" style="--cols:${list.length}">${columns}</div><p class="comparison-note">Cross-sections share a magnification. Planar potential maps share a ±${fmt(colorRange,2)} V color scale. Power-cell geometry is schematic.</p></section>`;}

function presetMenu(){const el=document.querySelector("#bias-main")?.closest(".card");if(!el||U.isIntegrated(S.device))return;const id=S.device,opts=U.isPower(id)?{none:"Select a bias state",off:"Blocking",on:"Enhanced channel",diode:"Body diode",reverse:"Reverse channel"}:id==="moscap"?{none:"Select a bias state",acc:"Accumulation",dep:"Depletion",inv:"Inversion"}:{none:"Select a bias state",zero:"Channel at zero VDS",ohmic:"Small drain bias",sat:"Pinch-off",weak:"Weak inversion"};el.insertAdjacentHTML("beforeend",`<div class="panel-foot"><span class="small">Preset</span>${select("preset",opts,"none","Bias preset")}</div>`);}
function choosePreset(key){const s=S.s,p=S.device==="pmos"?-1:1;if(key==="none")return;if(U.isPower(S.device)){Object.assign(s,{vg:key==="off"||key==="diode"?0:6,vd:key==="off"?24:key==="on"?.15:key==="diode"?-.7:-.18});}else if(S.device==="moscap"){s.vg=s.vb+(key==="acc"?-2:key==="dep"?.05:2.5);}else{const vt=Math.abs(U.model(S.device,s).vt);s.vg=p*(key==="weak"?Math.max(0,vt-.25):3);s.vd=p*(key==="zero"?0:key==="ohmic"?.1:key==="sat"?Math.max(.15,3-vt+.35):.1);}build();}
function openFields(which){
 S.fieldCase=which||"blocking";tab("fields");
}
function recoverySelector(){
 return `<div class="lab-picker"><label>Recovery model ${select("recoveryModel",{generic:"Illustrative device",reference:"ST STD16NF25 · datasheet reference"},S.recoveryReference?"reference":"generic","Recovery model")}</label></div>`;
}
function fieldWorkspace(){
 const options={power:"Power-cell drift region",junction:"Equilibrium p–n junction"};
 $("workspace").innerHTML=`<div class="lab-picker"><label>Experiment ${select("fieldCase",options,S.fieldCase==="junction"?"junction":"power","Field experiment")}</label></div><div data-independent id="reference-work"></div>`;
 const host=$("reference-work");
 mountedTool=S.fieldCase==="junction"?JunctionReference.mount(host):FieldReference.mount(host,{caseId:S.fieldCase});
 if(S.fieldCase!=="junction")host.addEventListener("change",()=>{const state=mountedTool?.getState?.();if(state)S.fieldCase=state.caseId;});
}
function referenceWorkspace(){
 const isATE=S.tab==="ate",options=isATE?Object.fromEntries(Measurements.list.map(v=>[v.id,v.name])):Object.fromEntries(Object.entries(SwitchBench.fixtures).map(([k,v])=>[k,v.name]));
 $("workspace").innerHTML=`<div class="lab-picker"><label>${isATE?"ATE measurement":"Switching fixture"} ${select(isATE?"test":"fixture",options,"recovery",isATE?"ATE measurement":"Switching fixture")}</label></div>`+recoverySelector()+`<div data-independent id="reference-work"></div>`;
 mountedTool=RecoveryReference.mount($("reference-work"),{instrument:isATE?"ate":"scope"});
}
function build(){disposeTool();document.body.dataset.instrument=S.tab;if(renderPending){cancelAnimationFrame(renderPending);renderPending=0}const [title,intro]=tabs[S.tab];$("page-title").textContent=title;$("page-intro").textContent=intro;document.querySelectorAll("[data-nav]").forEach(b=>{b.classList.toggle("active",b.dataset.nav===S.tab);if(b.dataset.nav===S.tab)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");});actions();lessonBand();flows=[];
 if(S.tab==="fields"){viewContext=null;fieldWorkspace();return;}
 if(S.tab==="ate"&&S.review){
   viewContext=null;$("page-title").textContent="Blind ATE review";$("page-intro").textContent="Identify the fixture and predict the current path from its forced conditions and measured trace.";
   $("workspace").innerHTML='<div id="review-work" data-independent></div>';
   mountedTool=AteReview.mount($("review-work"),{onExit:()=>{S.review=false;build();}});return;
 }
 if(S.recoveryReference&&(S.tab==="switching"&&S.fixture==="recovery"||S.tab==="ate"&&S.test==="recovery")){viewContext=null;referenceWorkspace();return;}
 if(S.tab==="station"){$("workspace").innerHTML=D.layout(S);presetMenu();focusLabel();refresh();}
 else if(S.tab==="switching"){S.scopeCache=null;$("workspace").innerHTML=B.scopeLayout(S);B.switchRead(S,mountScene);}
 else{$("workspace").innerHTML=B.ateLayout(S);B.ateRead(S,mountScene);}
 if(S.tab==="switching"&&S.fixture==="recovery"||S.tab==="ate"&&S.test==="recovery")$("workspace").insertAdjacentHTML("afterbegin",recoverySelector());
}
function refresh(){if(S.tab==="station"){const id=S.device,s=S.s,m=U.model(id,s);mountScene(id,s,m);D.readouts(id,s,m);D.pointPanel(S,id,viewContext.ctx);D.plotUI(S,viewContext.ctx);D.context(S,id,s,m);renderTopology();compare();BiasSweep.update(S);
   $("page-intro").textContent=BiasSweep.describe(id,s,m);
   const recall=$("recall-probes");if(recall)recall.disabled=!savedProbe();}
 else if(S.tab==="switching"&&!S.recoveryReference)B.switchRead(S,mountScene);else if(S.tab==="ate"&&!S.review&&!S.recoveryReference)B.ateRead(S,mountScene);}
function schedule(){if(!renderPending)renderPending=requestAnimationFrame(()=>{renderPending=0;refresh()});}
function syncControls(){const values={s:S.s,sw:S.sw,ate:S.ateParams};document.querySelectorAll("[data-range],[data-num]").forEach(el=>{const group=el.dataset.range||el.dataset.num,k=el.dataset.key,v=values[group]?.[k];if(v==null)return;if(k==="input"){el.max=S.s.supply;const high=el.closest(".control")?.querySelector(".endpoints span:last-child");if(high)high.textContent=fmt(S.s.supply)+" V";}if(el.dataset.num!==undefined){if(document.activeElement!==el){const dec=(String(el.step).split(".")[1]||"").length;el.value=Number(v).toFixed(dec)}}else{el.value=v;el.style.setProperty("--pct",(v-el.min)/(el.max-el.min)*100+"%")}});
 document.querySelectorAll("[data-dial]").forEach(el=>{const k=el.dataset.key,val=values[el.dataset.dial]?.[k];if(val==null)return;if(k==="input"){el.dataset.max=String(S.s.supply);el.setAttribute("aria-valuemax",S.s.supply)}const a=Number(el.dataset.min),b=Number(el.dataset.max);el.setAttribute("aria-valuenow",val);el.querySelector("[data-needle]")?.setAttribute("transform",`rotate(${-134+268*U.clamp((val-a)/(b-a),0,1)} 19 19)`);});}
function changeValue(g,k,v){
 if(g==="s"&&k===BiasSweep.spec(S)?.key)BiasSweep.halt(S);
 const p=g==="s"?S.s:g==="sw"?S.sw:S.ateParams;p[k]=v;if(g==="s"&&k==="supply")p.input=Math.min(p.input,v);if(g==="sw")updateScopeSetup();
 if(g==="s"&&k==="variant"){const preset=document.querySelector('[data-select="geometry"]');if(preset)preset.value=v===0?"low":v===.5?"nominal":v===1?"high":"custom";}
 syncControls();schedule();}
function setOption(key,v){switch(key){
 case"device":setDevice(v,true);S.guideId=null;break;
 case"fixture":S.recoveryReference=false;setFixture(v);S.guideId=null;break;
 case"test":S.review=false;S.recoveryReference=false;setTest(v);S.guideId=null;break;
 case"recoveryModel":S.recoveryReference=v==="reference";S.running=false;S.hoverTime=null;break;
 case"switchDevice":if(U.isPower(v)){S.sw.device=v;resetProbe();updateScopeSetup();}break;
 case"fieldCase":S.fieldCase=v==="junction"?"junction":"blocking";break;
 case"geometry":if(v!=="custom")S.s.variant={low:0,nominal:.5,high:1}[v];break;
 case"preset":BiasSweep.halt(S);choosePreset(v);return;
 case"sweepAxis":BiasSweep.halt(S);S.sweepAxis=v;S.plot=BiasSweep.spec(S).plot;break;
 case"initial":S.sw.initial=v;restartScope();break;
 case"speed":S.speed=Number(v);return;
 case"metric":S.metric=v;break;
 case"cvUnits":S.cvUnits=v;break;
 case"cvFrequency":S.cvFrequency=v;break;
 case"view":S.view=v;S.camera=StationOptics.fit();break;
 case"layer":S.layer=v;break;
 case"plot":BiasSweep.halt(S);S.plot=v;if(v==="output")S.sweepAxis="vd";if(v==="transfer")S.sweepAxis="vg";if(S.device==="cmos"){if(v==="transient")S.s.time=S.s.time??0;else S.s.time=undefined;}break;
 case"probeKey":S.probeKey=v;break;
 case"cut":S.cut=v;break;
 case"ydomain":S.logScale=v==="log";break;
 case"direction":S.s.direction=v;S.s.time=0;break;
 case"enable":S.s.enable=v==="true";break;
 case"cycles":S.cycles=Number(v);S.edgeZoom=false;S.zoomRange=null;break;
 case"cursor":if(v==="B"&&!S.dualTime){S.dualTime=true;S.timeB=Math.min(B.calcWindow(S).end-1e-16,S.time+SwitchBench.period(S.sw)*.1)}S.scopeKey=v;if(v==="B")S.running=false;break;
 }build();
 if(key==="probeKey"||key==="layer")optics.follow();
}
function stepProbe(x,y){const p=S.probes[S.probeKey]||{x:400,y:150};S.probes[S.probeKey]={x:U.clamp(p.x+x,2,837),y:U.clamp(p.y+y,6,329)};optics.follow();renderProbes();}
function toggleRun(){
 if(S.tab==="switching")S.energyEdge=null;
 S.running=!S.running;S.hoverTime=null;S.lastFrame=performance.now();if(S.tab==="station")savedStationPlaying=S.running;if(S.tab==="switching"&&S.running&&S.scopeKey==="B"){S.scopeKey="A";build();return}actions();const lamp=document.querySelector("#scene-host .lamp");if(lamp)lamp.classList.toggle("stopped",!S.running);if(S.tab==="switching")B.switchRead(S,mountScene);}
function focusLabel(){
 const button=document.querySelector('[data-act="focus-view"]');
 if(!button)return;
 const active=document.body.classList.contains("focus-view");
 button.title=active?"Close expanded view (Esc)":"Expand silicon view";
 button.setAttribute("aria-label",button.title);button.setAttribute("aria-pressed",String(active));
 button.innerHTML=ico(active?"times":"expand");
}
function sweepControl(k){
 const a=BiasSweep.spec(S);
 if(!a)return;
 if(k==="sweep-loop"){S.sweepLoop=!S.sweepLoop;BiasSweep.update(S);return;}
 if(k==="sweep-play"){
   if(S.sweeping){BiasSweep.halt(S,true);BiasSweep.update(S);return;}
   BiasSweep.start(S);
   build();return;
 }
 BiasSweep.halt(S);
 if(k==="sweep-target"){
   const event=BiasSweep.landmark(S,a);if(!event)return;
   S.s[a.key]=event.value;
 }else BiasSweep.setPosition(S,k==="sweep-last"?1:0);
 syncControls();refresh();
}
function restartScope(){
 S.energyEdge=null;S.time=0;S.timeB=0;S.hoverTime=null;
 S.edgeZoom=false;S.zoomRange=null;S.scopeKey="A";S.dualTime=false;
}
function placeEdge(pair){
 const pad=(pair.end-pair.start)*.35;
 S.time=pair.start;S.timeB=pair.end;
 if(S.edgeZoom)S.zoomRange={start:Math.max(0,pair.start-pad),end:pair.end+pad,center:pair.center};
}
function measureEdge(which){
 const pair=SwitchEnergy.edgeWindow(S.fixture,S.sw,S.time,which);
 if(!pair){tip("The selected cycle has no complete transition");return;}
 S.dualTime=true;S.scopeKey="A";S.running=false;S.hoverTime=null;S.edgeZoom=true;
 S.energyEdge={which,cycle:Math.floor(pair.center/SwitchBench.period(S.sw))};
 placeEdge(pair);
 if(!S.channels.includes("power"))S.channels.push("power");
 build();
}
function updateScopeSetup(){
 S.hoverTime=null;S.scopeCache=null;
 if(!S.energyEdge){
   if(S.edgeZoom)S.zoomRange=B.closestEdge(S);
   return;
 }
 // Keep the original cycle when a frequency edit moves the edge in time.
 const anchor=(S.energyEdge.cycle+.5)*SwitchBench.period(S.sw);
 const pair=SwitchEnergy.edgeWindow(S.fixture,S.sw,anchor,S.energyEdge.which);
 if(pair){placeEdge(pair);return;}
 restartScope();
 build();
 tip("No complete transition at these settings. The energy window was cleared.");
}
function action(k,button){
 if(k.startsWith("sweep-")){sweepControl(k);return;}
 if(k==="focus-view"){
   document.body.classList.toggle("focus-view");focusLabel();
   window.scrollTo({top:0,behavior:"instant"});return;
 }
 if(k==="toggle-family"){
   S.familyOpen=!S.familyOpen;D.plotUI(S,viewContext.ctx);
   if(S.familyOpen)$("family-tools").scrollIntoView({block:"nearest"});
   return;
 }
 if(k==="energy-on"||k==="energy-off"){measureEdge(k.slice(7));return;}
 if(k==="export-data"||k==="export-log"){
   const count=LabRecords.download(S,k==="export-log");tip(`Exported ${count} data rows`);return;
 }
 if(k==="log-result"){
   const result=LabRecords.capture(S);
   if(result)tip(`${result.label} logged · ${S.ateCache.run.readout}`);
   return;
 }
 if(k==="view-log"){LabRecords.logDialog();return;}
 if(k==="close-log"){$("record-book").close();return;}
 if(k==="recall-entry"){
   const setup=LabRecords.restore(Number(button.dataset.index));if(!setup)return;
   $("record-book").close();S.guideId=null;setTest(setup.test);S.ateParams=setup.params;
   build();return;
 }
 if(k.startsWith("probe-")){
   const where=k.slice(6),cap=S.device==="moscap";
   const x=cap?421:({source:261,center:420,drain:579})[where];
   const y=cap?({source:151,center:151-(6+S.s.tox*.2)/2,drain:260})[where]:151.75;
   S.probes[S.probeKey]={x,y};S.view="section";build();optics.follow();return;
 }
 if(k==="guide"){openGuide();return}if(k==="closeguide"){$("guide").close();return}
 if(k==="run"){toggleRun();return}
 if(k==="field-blocking"||k==="field-transport"||k==="field-junction"){openFields(k.slice(6));return}
 if(k==="backToStation"){tab("station");return;}
 if(k==="review"){S.review=!S.review;S.guideId=null;S.recoveryReference=false;S.running=false;build();return;}
 if(k==="bcd-coupling"){const dialog=$("bcd-dialog");if(!dialog.open){dialog.showModal();S.coupling=BcdCoupling.mount($("bcd-coupling-host"));}return}
 if(k==="closecoupling"){$("bcd-dialog").close();return;}
 if(k==="save-probes"){
   const family=probeFamily(S.device),p=probeState();storedProbes.set(family,p);
   try{localStorage.setItem("mosfet-probe.v1."+family,JSON.stringify(p));}catch{}
   $("recall-probes").disabled=false;tip("Probe positions saved");return;
 }
 if(k==="recall-probes"){restoreProbes(savedProbe(),true);build();optics.follow();return;}
 if(k==="restore-ref"){
   const r=S.refs[Number(button.dataset.index)];if(!r)return;
   setDevice(r.id);S.s={...r.s};restoreProbes(r.probes,true);S.plot=r.plot;S.sweepAxis=r.sweepAxis;S.layer=r.layer;S.metric=r.metric;S.cut=r.cut;S.logScale=r.logScale;
   S.view=r.view;S.camera={...r.camera};S.sheetGain=r.sheetGain;S.zeroOutline=r.zeroOutline;S.cvUnits=r.cvUnits;S.cvFrequency=r.cvFrequency;S.resolveSupply=r.resolveSupply;
   S.running=false;savedStationPlaying=false;S.guideId=null;build();return;
 }
 if(k==="dual"){S.dual=!S.dual;S.probeKey=S.dual?"B":"A";if(!S.dual)S.probes.B=null}
 else if(k==="reset"){if(S.tab==="station"){BiasSweep.halt(S);S.sheetGain=stageDefaults.sheetGain;S.zeroOutline=stageDefaults.zeroOutline;S.s=U.defaults(S.device);if(S.device==="cmos"&&S.plot==="transient")S.s.time=0;resetProbe();}else if(S.tab==="switching"){S.sw={...SwitchBench.settings};setFixture(S.fixture);}else setTest(S.test);tip("Controls reset");}
 else if(k==="snapshot"){if(S.refs.length<2)S.refs.push({id:S.device,sweepAxis:S.sweepAxis,s:{...S.s},probes:probeState(),view:S.view,camera:{...S.camera},sheetGain:S.sheetGain,zeroOutline:S.zeroOutline,plot:S.plot,layer:S.layer,metric:S.metric,cut:S.cut,logScale:S.logScale,cvUnits:S.cvUnits,cvFrequency:S.cvFrequency,resolveSupply:S.resolveSupply});tip("Reference pinned below the curve tracer");}
 else if(k==="clearref"){S.refs=[];}
 else if(k==="remove-ref")S.refs.splice(Number(button.dataset.index),1);
 else if(k==="rewind")restartScope();
 else if(k==="edgezoom"){if(S.edgeZoom){S.edgeZoom=false;S.zoomRange=null}else{S.energyEdge=null;S.zoomRange=B.closestEdge(S);S.time=S.zoomRange.center;S.hoverTime=null;S.edgeZoom=true;S.running=false;}}
 else if(k==="dualTime"){S.energyEdge=null;S.dualTime=!S.dualTime;S.scopeKey=S.dualTime?"B":"A";if(S.dualTime){const w=B.calcWindow(S);S.timeB=Math.min(w.end-1e-16,S.time+.10*(w.end-w.start));S.running=false;}}
 else if(k==="extract"){S.pointIndex=null;tip("Cursor at the extraction point");}
 else if(k==="endlesson"){S.guideId=null;}
 else if(k==="prevstep"||k==="nextstep"){const g=ProbeLessons.find(a=>a.id===S.guideId);if(g){const i=S.step+(k==="prevstep"?-1:1);if(i>=g.steps.length)S.guideId=null;else{renderLesson(g,Math.max(0,i));return}}}
 build();if(k==="dual")optics.follow();}
function openGuide(){const src=[
 ["MOS capacitor · Chenming Hu, chapter 5","https://www.chu.berkeley.edu/wp-content/uploads/2020/01/Chenming-Hu_ch5-1.pdf"],
 ["MOS transistor · Chenming Hu, chapter 6","https://www.chu.berkeley.edu/wp-content/uploads/2020/01/Chenming-Hu_ch6-1.pdf"],
 ["Power-cell geometry · onsemi AN-9010","https://www.onsemi.com/pub/Collateral/AN-9010.pdf"],
 ["Shielded trench · onsemi AN-4158","https://www.onsemi.com/download/application-notes/pdf/an-4158.pdf"],
 ["Superjunction · Infineon CoolMOS CP","https://www.infineon.com/assets/row/public/documents/24/42/infineon-applicationnote-mosfet-coolmos-cp-applicationnotes-en.pdf"],
 ["Lateral DMOS · ST AN1226","https://www.st.com/resource/en/application_note/an1226-understanding-ldmos-device-fundamentals-stmicroelectronics.pdf"],
 ["BCD process technology · ST","https://www.st.com/content/st_com/en/about/innovation-and-technology/bcd.html"],
 ["Datasheet measurements · Nexperia AN11158","https://assets.nexperia.com/documents/application-note/AN11158.pdf"]];
 $("guide-content").innerHTML=`<div class="dialog-head"><h2 id="guide-title">Lab guide</h2>${btn("","closeguide","times","square",'aria-label="Close lab guide"')}</div><div class="guide-body guide-layout"><section><h3>Guided experiments</h3>${ProbeLessons.map(g=>`<button class="lesson-card" data-lesson="${g.id}">${ico(g.icon)}<span><b>${esc(g.title)}</b>${esc(g.summary)}</span></button>`).join("")}</section><section><h3>Working at the station</h3><p>Turn a voltage knob or type a value. Click inside the silicon to read a point. Use the line probe for a full depth profile. Pin two states to compare sections and I–V curves.</p><p><strong>Channel height</strong> enlarges the inversion sheet. Compare the charge magnitudes at S and D as you increase drain bias. The band shows charge per unit area. The probe reads depth in the device model.</p><p>Zoom with the slider, wheel or a pinch. Use the hand or Shift-drag to pan. Drag the overview to move across the device. With the section focused, use + or − to zoom and 0 to fit.</p><p><strong>Sweep</strong> moves the selected bias through the marked interval. Select Knee or Threshold to jump to the model boundary. Choose Curve family to step a second condition and apply a row at the live cursor.</p><p>On the scope, hover to preview an instant or drag to hold it. Add cursor B to measure intervals and gate charge. At 1×, one electrical period takes about 2.8 seconds of playback.</p><p>Turn-on and Turn-off place the energy cursors automatically. On ATE, enter optional limits, then log several extractions to compare and recall their conditions. The CSV button exports the displayed curves or scope record.</p><p><kbd>Space</kbd> starts or pauses motion. Arrow keys move a focused probe or curve cursor. Hold <kbd>Shift</kbd> for a larger step.</p><h3 style="margin-top:15px">Model fidelity</h3><p>The planar device uses a 1D MOS stack and long-channel transport. The power-cell atlas shows schematic sections. Field references provide numerical probes on specified geometries, with equations, bias limits and verification in each experiment. The switching and ATE benches use terminal models. In double-pulse recovery, select the ST reference to compare integrated charge with its datasheet.</p><details><summary>Physics references</summary><ul class="ref-list">${src.map(([n,u])=>`<li><a href="${u}" target="_blank" rel="noopener">${esc(n)}</a></li>`).join("")}</ul></details></section></div>`;$("guide").showModal();}
function chartPoint(x){if(S.tab==="station")BiasSweep.halt(S);const d=S.plotData;if(!d)return;if(S.tab==="ate"){S.pointIndex=C.closest(d.points,x);B.ateRead(S,mountScene);return}const id=S.device,s=S.s,kind=S.plot;
 if(kind==="profile"){const p=S.probes[S.probeKey],lo=id==="moscap"?177:249,hi=id==="moscap"?665:591;S.probes[S.probeKey]=S.cut==="depth"?{x:U.clamp(p.x,lo,hi),y:x>=0?151+x/2.35:151+x*(6+s.tox*.2)/s.tox}:{x:lo+(hi-lo)*x/s.length,y:p.y};optics.follow();renderProbes();return;}
 if(kind==="transient"){s.time=x;S.running=false;actions();}else if(kind==="cv")s.vg=x;else if(kind==="temperature")s.temp=x;else if(id==="cmos")s.input=x;else if(kind==="output")s.vd=x;else s.vg=x;syncControls();schedule();}
function scopePoint(t){S.energyEdge=null;const win=B.calcWindow(S);t=U.clamp(t,win.start,win.end-1e-16);S.running=false;S.hoverTime=null;if(S.scopeKey==="B"&&S.dualTime)S.timeB=t;else S.time=t;actions();B.switchRead(S,mountScene);}
function pointer(type,e){if(!viewContext)return;if(type==="scope"){const svg=document.querySelector("#scope-mount svg");if(svg)scopePoint(C.axisX(svg,e));return}
 if(type==="chart"){const svg=drag?.plotHost?.querySelector("svg")||document.querySelector("#plot-mount svg");if(svg)chartPoint(C.axisX(svg,e));return}
}
function placeProbe(p){
 if(S.view==="layout"&&S.tab==="station"){S.s.slice=U.clamp((p.y-99)/141,0,1);syncControls();schedule();return}
 S.probes[S.probeKey]={x:U.clamp(p.x,2,837),y:U.clamp(p.y,5,332)};renderProbes();}
document.addEventListener("click",e=>{if(e.target.closest("[data-independent]"))return;const a=e.target.closest("button,[data-block]");if(!a)return;if(a.dataset.tfApply!==undefined){
 const row=S.plotData.rows[Number(a.dataset.tfApply)];
 if(row){BiasSweep.halt(S);changeValue("s",row.key,row.value);}return;
 }if(a.dataset.block){if(S.tab==="station"&&S.device==="bcd"){S.s.block=a.dataset.block;resetProbe();refresh()}return}if(a.dataset.nav){tab(a.dataset.nav);return}if(a.dataset.action)return;if(a.dataset.act){action(a.dataset.act,a);return}if(a.dataset.set){setOption(a.dataset.set,a.dataset.value);return}if(a.dataset.lesson){const g=ProbeLessons.find(q=>q.id===a.dataset.lesson);if(g){$("guide").close();renderLesson(g,0);window.scrollTo(0,0)}}});
document.addEventListener("input",e=>{const el=e.target;if(el.closest("[data-independent]"))return;if(el.dataset.limit){LabRecords.changeLimit(S,el);return;}
 if(el.id==="sheet-gain"){
   S.sheetGain=el.valueAsNumber;
   $("sheet-scale").querySelector("output").textContent=fmt(S.sheetGain)+"×";
   schedule();return;
 }
 if(el.id==="sweep-position"){
   BiasSweep.halt(S,true);BiasSweep.setPosition(S,el.valueAsNumber/1000);syncControls();schedule();return;
 }
 if(el.dataset.range)changeValue(el.dataset.range,el.dataset.key,Number(el.value));});
document.addEventListener("change",e=>{const el=e.target;if(el.closest("[data-independent]"))return;
 if(el.dataset.tfKey){
   const key=el.dataset.tfKey,setting=S.device+":"+S.plot;
   const previous=S.plotData.config;
   const requested=key==="variable"?{variable:el.value}:{...previous,[key]:el.value===""?previous[key]:el.valueAsNumber};
   S.familySettings[setting]=requested;
   D.plotUI(S,viewContext.ctx);
   S.familySettings[setting]=S.plotData.config;
   const replacement=document.querySelector(`[data-tf-key="${key}"]`);
   if(replacement)replacement.value=String(S.plotData.config[key]);
   return;
 }
 if(el.dataset.option){
   if(el.dataset.option==="zeroOutline")S.zeroOutline=el.checked;
   if(el.dataset.option==="clm")S.s.clm=el.checked;
   if(el.dataset.option==="resolveSupply")S.resolveSupply=el.checked;
   if(el.dataset.option==="scaleLock"){const scale=currentColorScale();S.scaleLock=el.checked;S.lockedColor=el.checked?scale:null;S.lockedDomains={};}
   refresh();return;
 }if(el.dataset.select){setOption(el.dataset.select,el.value);return}
 if(el.dataset.num){let v=Number(el.value);if(el.value.trim()===""||!Number.isFinite(v)){
   const values=el.dataset.num==="s"?S.s:el.dataset.num==="sw"?S.sw:S.ateParams;
   el.value=values[el.dataset.key];return;
 }let n=U.clamp(v,Number(el.min),Number(el.max));el.value=n;changeValue(el.dataset.num,el.dataset.key,n);return}
 if(el.dataset.trace){const key=el.dataset.trace;if(el.checked)S.channels=[...new Set([...S.channels,key])];else if(S.channels.length>1)S.channels=S.channels.filter(v=>v!==key);else{el.checked=true;return}build();}
});
document.addEventListener("toggle",e=>{const k=e.target.dataset?.details;if(k==="process")S.procOpen=e.target.open;else if(k==="swmore")S.swMore=e.target.open;else if(k==="traces")S.traceOpen=e.target.open;},true);
function knobValue(el,v){const a=Number(el.dataset.min),b=Number(el.dataset.max),step=Number(el.dataset.step);return Number(U.clamp(a+Math.round((v-a)/step)*step,a,b).toFixed(5));}
document.addEventListener("pointerdown",e=>{if(e.button!==0||e.target.closest("[data-independent],[data-block]"))return;const dial=e.target.closest("[data-dial]");if(dial){drag={type:"dial",id:e.pointerId,el:dial,x:e.clientX,y:e.clientY,v:Number(dial.getAttribute("aria-valuenow"))};dial.focus({preventScroll:true});try{dial.setPointerCapture(e.pointerId)}catch{}e.preventDefault();return}const svg=e.target.closest(".plot-svg,.scope-svg");if(!svg)return;const type=svg.classList.contains("scope-svg")?"scope":"chart";drag={type,id:e.pointerId};if(type==="scope"){const r=B.calcWindow(S);S.dragWindow={...r};}svg.focus({preventScroll:true});const host=svg.closest("#scene-host,#scope-mount,#plot-mount,#current-plot");if(type==="chart")drag.plotHost=host;try{host.setPointerCapture(e.pointerId)}catch{}pointer(type,e);e.preventDefault()});
document.addEventListener("pointermove",e=>{if(e.target.closest("[data-independent]"))return;if(drag){if(drag.id!==e.pointerId)return;if(drag.type==="dial"){const el=drag.el,k=el.dataset.key;const delta=(drag.y-e.clientY+e.clientX-drag.x)*(Number(el.dataset.max)-Number(el.dataset.min))/(e.shiftKey?750:165);changeValue(el.dataset.dial,k,knobValue(el,drag.v+delta));}else pointer(drag.type,e);return}
 if(S.tab==="station"&&e.pointerType==="mouse"&&!S.sweeping){
   const plot=e.target.closest(".plot-svg");
   if(plot)C.preview(plot,e);
 }
 if(S.tab==="switching"&&!S.recoveryReference&&e.pointerType==="mouse"){const svg=e.target.closest(".scope-svg");if(svg){S.hoverTime=C.axisX(svg,e);B.switchRead(S,mountScene);}else if(S.hoverTime!=null){S.hoverTime=null;B.switchRead(S,mountScene)}}});
const release=()=>{drag=null;S.dragWindow=null};document.addEventListener("pointerup",release);document.addEventListener("pointercancel",release);
document.addEventListener("keydown",e=>{if($("guide").open||$("bcd-dialog").open||$("record-book").open||e.target.closest("[data-independent]"))return;
 if(e.key==="Escape"&&document.body.classList.contains("focus-view")){document.body.classList.remove("focus-view");focusLabel();return;}if((e.key==="Enter"||e.key===" ")&&e.target.hasAttribute("data-block")){e.preventDefault();e.target.dispatchEvent(new MouseEvent("click",{bubbles:true}));return}
 const dial=e.target.closest("[data-dial]");if(dial&&["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(e.key)){e.preventDefault();const sign=e.key==="ArrowLeft"||e.key==="ArrowDown"?-1:1;const v=e.key==="Home"?Number(dial.dataset.min):e.key==="End"?Number(dial.dataset.max):Number(dial.getAttribute("aria-valuenow"))+sign*Number(dial.dataset.step)*(e.shiftKey?10:1);changeValue(dial.dataset.dial,dial.dataset.key,knobValue(dial,v));return}
 if(e.key===" "&&(S.tab==="station"||S.tab==="switching"&&!S.recoveryReference)&&!e.target.closest("button,input,select,summary,textarea")){e.preventDefault();toggleRun();return}
 if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))return;const dx=e.key==="ArrowLeft"?-1:e.key==="ArrowRight"?1:0,dy=e.key==="ArrowUp"?-1:e.key==="ArrowDown"?1:0,f=e.shiftKey?10:1;const t=e.target;if(t.classList.contains("device-svg")||t.id==="scene-host"){e.preventDefault();if(S.view==="layout"){S.s.slice=U.clamp(S.s.slice+(dy||dx)*.01*f,0,1);schedule()}else stepProbe(dx*f*2,dy*f*2);}
 else if(t.classList.contains("scope-svg")){e.preventDefault();const win=B.calcWindow(S),v=S.scopeKey==="B"?S.timeB:S.time;scopePoint(U.clamp(v+(dx||-dy)*f*(win.end-win.start)/650,win.start,win.end-1e-16));}
 else if(t.classList.contains("plot-svg")){e.preventDefault();let x=Number(t.getAttribute("aria-valuenow"))+(dx||-dy)*f*((+t.dataset.xmax)-(+t.dataset.xmin))/150;chartPoint(U.clamp(x,+t.dataset.xmin,+t.dataset.xmax));}});
$("guide").addEventListener("click",e=>{if(e.target===$("guide"))$("guide").close()});
window.addEventListener("hashchange",()=>{if(tabs[location.hash.slice(1)]&&S.tab!==location.hash.slice(1))tab(location.hash.slice(1))});
document.querySelectorAll("[data-icon]").forEach(el=>el.innerHTML=ico(el.dataset.icon));
$("bcd-dialog").addEventListener("close",()=>{if($("bcd-dialog").open)return;S.coupling?.destroy?.();S.coupling=null;$("bcd-coupling-host").replaceChildren();});
function frame(now){const elapsed=S.lastFrame?Math.min(.1,(now-S.lastFrame)/1000):0;S.lastFrame=now;
 const visible=!document.hidden&&!$("guide").open&&!$("bcd-dialog").open&&!$("record-book").open;
 if(visible&&S.tab==="station"&&S.sweeping&&!drag&&!optics.active()&&BiasSweep.tick(S,elapsed)){
   syncControls();refresh();
 }
 if(S.running&&visible&&!optics.active()){S.phase+=elapsed*.34*S.speed;
 if(S.tab==="switching"&&S.hoverTime==null&&!drag){const interval=S.timeB-S.time;
    S.time+=elapsed*SwitchBench.period(S.sw)/2.8*S.speed;
    if(S.edgeZoom&&S.time>S.zoomRange.end)S.time=S.zoomRange.start;
    if(S.dualTime)S.timeB=Math.max(0,S.time+interval);
    if(now-S.lastDynamic>85){B.switchRead(S,mountScene,true);S.lastDynamic=now;}}
 else if(S.tab==="station"&&S.device==="cmos"&&S.plot==="transient"&&now-S.lastDynamic>100){const dur=viewContext?.m.duration||25;S.s.time=((S.s.time??0)+dur*(now-S.lastDynamic<450?(now-S.lastDynamic)/1000:.1)*S.speed/4)%dur;refresh();S.lastDynamic=now;}
 if(flows.length)V.motion(flows,S.phase);}
 requestAnimationFrame(frame);}
setTest("threshold");S.tab=tabs[location.hash.slice(1)]?location.hash.slice(1):"station";if(S.tab!=="station")S.running=false;build();requestAnimationFrame(frame);
})();
