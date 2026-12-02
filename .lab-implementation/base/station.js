(function mainStation(){
"use strict";
const U=ProbeUI,C=StationCharts,B=ExperimentBenches,D=DcStation,V=DeviceView;
const {esc,fmt,si}=C,{btn,ico,header,select,seg}=U,$=id=>document.getElementById(id);
const tabs={station:["MOSFET probe station","Explore how bias changes charge, electric field, and current inside a transistor."],switching:["Switching bench","Scrub the switching waveform and inspect the current path at the same instant."],ate:["ATE measurements","Force a test condition, inspect the sweep, and extract a device parameter."]};
const stageDefaults={view:"section",zoom:false,layer:"carriers",probes:{A:null,B:null},probeKey:"A",dual:false};
const reduced=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const S={...stageDefaults,tab:"station",device:"nmos",s:U.defaults("nmos"),plot:"output",cut:"depth",metric:"potential",logScale:false,refs:[],running:!reduced,speed:1,phase:.17,procOpen:false,traceOpen:false,swMore:false,fixture:"inductive",sw:{...SwitchBench.settings},cycles:4,scopeKey:"A",dualTime:false,channels:["vg","vd","id"],time:0,timeB:0,hoverTime:null,edgeZoom:false,zoomRange:null,test:"threshold",ateParams:{},pointIndex:null,guideId:null,step:0,instances:{},lastFrame:0,lastDynamic:0};
let viewContext=null,flows=[],drag=null,timer=null,renderPending=0;let savedStationPlaying=S.running;
function syncHash(){const h="#"+S.tab;if(location.hash!==h){try{history.replaceState(null,"",h)}catch{}}}
function tip(s){const t=$("toast");t.textContent=s;t.classList.add("show");clearTimeout(timer);timer=setTimeout(()=>t.classList.remove("show"),1800)}
function actions(){const a=$("head-actions");if(S.tab==="station")a.innerHTML=btn(S.refs.length?"Pin another state":"Pin reference","snapshot","pin","btn",S.refs.length===2?"disabled":"")+select("speed",B.speed,String(S.speed),"Carrier animation speed")+btn(S.running?"Pause motion":"Play motion","run",S.running?"pause":"play","btn primary");
 else if(S.tab==="switching")a.innerHTML=btn("Restart","rewind","reset")+btn(S.running?"Pause run":"Run continuously","run",S.running?"pause":"play","btn primary");
 else a.innerHTML=btn("Return to extraction","extract","cross","btn primary");}
function lessonBand(){const g=ProbeLessons.find(v=>v.id===S.guideId),holder=$("lesson-band");if(!g){holder.innerHTML="";return}const x=g.steps[S.step];holder.innerHTML=`<div class="lesson-band"><div><b>${esc(g.title)} · ${S.step+1} of ${g.steps.length} · ${esc(x.title)}</b><p>${esc(x.text)}</p></div><div class="miniacts">${btn("","prevstep","back","square",`aria-label="Previous lesson step" ${S.step===0?"disabled":""}`)}${btn(S.step===g.steps.length-1?"Finish":"Next step","nextstep",null,"btn")}${btn("","endlesson","times","square",'aria-label="Close lesson"')}</div></div>`;}
function resetProbe(){S.probes={A:null,B:null};S.probeKey="A";S.dual=false;}
function setDevice(id,keep=false){if(!U.names[id])return;S.instances[S.device]={...S.s};S.device=id;S.s=keep&&S.instances[id]?{...S.instances[id]}:U.defaults(id);S.plot=Object.keys(D.plotsFor(id))[0];S.view="section";S.zoom=false;S.metric="potential";S.cut="depth";resetProbe();}
function setTest(id){const d=Measurements.list.find(x=>x.id===id);if(!d)return;S.test=id;S.ateParams=Object.fromEntries(d.controls.map(c=>[c.key,c.value]));S.ateCache=null;S.pointIndex=null;resetProbe();}
function defaultChannels(f){return f==="recovery"?["driverGate","vd","stored","id"]:f==="buck"?["vg","vd","id","diode"]:["vg","vd","id"];}
function setFixture(id,restart=true){if(!SwitchBench.fixtures[id])return;S.fixture=id;S.channels=defaultChannels(id);S.scopeCache=null;S.timeB=0;S.edgeZoom=false;S.zoomRange=null;S.scopeKey="A";S.dualTime=false;S.hoverTime=null;if(restart)S.time=.16*SwitchBench.period(S.sw);resetProbe();}
function tab(which,keepGuide=false){if(!tabs[which])return;if(!keepGuide)S.guideId=null;if(which!==S.tab){if(S.tab==="station")savedStationPlaying=S.running;S.tab=which;S.running=which==="station"?savedStationPlaying:false;S.hoverTime=null;S.view="section";S.zoom=false;resetProbe();if(which==="switching"&&S.time===0)S.time=.162*SwitchBench.period(S.sw);}syncHash();build();}
function renderLesson(g,i){const z=g.steps[i];S.guideId=g.id;S.step=i;if(z.tab!==S.tab&&S.tab==="station")savedStationPlaying=S.running;S.tab=z.tab;S.running=false;S.view="section";S.zoom=false;S.layer=z.layer||"carriers";resetProbe();
 if(z.tab==="station"){setDevice(z.device);S.s={...U.defaults(z.device),...z.params};S.layer=z.layer||"carriers";S.plot=z.plot&&D.plotsFor(z.device)[z.plot]?z.plot:Object.keys(D.plotsFor(z.device))[0];if(S.device==="cmos"&&S.plot==="transient"&&S.s.time==null)S.s.time=0;S.logScale=z.plot==="transfer"&&S.device==="nmos";S.s.time=S.s.time??undefined;}
 else if(z.tab==="switching"){S.sw={...SwitchBench.settings,...z.params};setFixture(z.fixture,false);const period=SwitchBench.period(S.sw);S.time=(z.atFraction??.2)*period;if(z.phaseMatch){const samples=SwitchBench.sampleWindow(z.fixture,0,period,S.sw,600);const eligible=samples.filter(p=>p.state.toLowerCase().includes(z.phaseMatch.toLowerCase()));if(eligible.length)S.time=eligible.reduce((a,b)=>Math.abs(a.time-S.time)<Math.abs(b.time-S.time)?a:b).time;}}
 else{setTest(z.test);S.ateParams={...S.ateParams,...z.params}}syncHash();build();}
function mountScene(id,params,m,over={},measurePoint=null){const host=$("scene-host");if(!host)return;const focused=document.activeElement?.id==="silicon-view";const ctx=U.getContext(id,params,m,S.layer,{id,...over}),sv=S.tab==="station"?S.view:"section";const localState={...S,view:sv};const scene=V.stage(id,ctx,localState,{measurePoint});const b=scene.sc.defaultProbe||{x:415,y:165};if(!S.probes.A)S.probes.A={...b};if(S.dual&&!S.probes.B)S.probes.B={x:U.clamp(b.x+64,75,730),y:b.y+5};host.innerHTML=scene.html;if(focused)$("silicon-view")?.focus({preventScroll:true});
 if(S.tab!=="station")host.insertAdjacentHTML("beforeend",'<div class="vizline" style="margin-top:7px"><span id="bench-probe"></span></div>');
 viewContext={id,ctx,m,sc:scene.sc};const mk=$("probe-marks");if(mk)mk.innerHTML=V.marks({...S,view:sv});
 flows=V.prepareFlows(host,scene.groups);V.motion(flows,S.phase);
 const bar=$("layer-host");if(bar){let s=sv==="layout"?"":V.layerbar(S.layer);if(bar.innerHTML!==s)bar.innerHTML=s;}
 if(S.tab==="station"){const sl=$("slice-host");if(sl){const proposed=sv==="layout"||U.isPower(id)?`<div class="slice-tools"><label for="section-slice">Cut position</label><input id="section-slice" aria-label="Cut position" type="range" data-range="s" data-key="slice" min="0" max="1" step=".01" value="${S.s.slice}"><span data-slice-pct>${fmt(S.s.slice*100,0)}%</span></div>`:"";const inp=sl.querySelector("input");if(!inp&&!proposed||inp&&proposed){if(inp&&document.activeElement!==inp)inp.value=S.s.slice;const z=sl.querySelector("[data-slice-pct]");if(z)z.textContent=fmt(S.s.slice*100,0)+"%";}else sl.innerHTML=proposed;}}
 if(S.tab!=="station")updateBenchProbe();}
function updateBenchProbe(){const out=$("bench-probe");if(!out||!viewContext)return;const q=S.probes.A;if(!q)return;const a=V.inspect(viewContext.id,viewContext.ctx,q.x,q.y);out.textContent="Probe A · "+(a.region||"Silicon")+" — "+(a.detail||"");}
function renderProbes(){if(!viewContext)return;if($("probe-marks"))$("probe-marks").innerHTML=V.marks({...S,view:S.tab==="station"?S.view:"section"});if(S.tab==="station"){D.pointPanel(S,viewContext.id,viewContext.ctx);if(S.plot==="profile")D.plotUI(S,viewContext.ctx);}else updateBenchProbe();}
function uniqueArt(svg,i){const ids=[...svg.matchAll(/\bid="([^"]+)"/g)].map(a=>a[1]);for(let id of [...new Set(ids)])svg=svg.split('id="'+id+'"').join('id="mini'+i+'-'+id+'"').split('url(#'+id+')').join('url(#mini'+i+'-'+id+')');return svg;}
function compare(){const h=$("compare-host");if(!h)return;if(!S.refs.length){h.innerHTML="";return}const list=[...S.refs,{id:S.device,s:S.s,live:true}];const columns=list.map((r,i)=>{const m=U.model(r.id,r.s),ctx=U.getContext(r.id,r.s,m,S.layer,{id:r.id}),tmp=U.isCore(r.id)?StationSections.draw(r.id,ctx):U.isPower(r.id)?PowerSections.draw(r.id,ctx):IntegrationBench.draw(r.id,ctx);return `<div><strong>${r.live?"Current":`Ref ${i+1}`} · ${esc(U.names[r.id])}</strong><svg viewBox="45 45 750 260" role="img" aria-label="${esc(U.names[r.id])} comparison">${uniqueArt(tmp.markup+(S.layer==="field"?tmp.field||"":""),i)}</svg><span>${U.isIntegrated(r.id)?`OUT ${si(m.out,"V")}`:`VGS ${fmt(r.s.vg)} V · VDS ${fmt(r.s.vd)} V`}<br>${r.id==="moscap"?"Gate charge / area "+fmt(m.qgate*100,2)+" µC/cm²":"I "+si(m.current,"A")}</span></div>`;}).join("");
 h.innerHTML=`<section class="card">${header("Pinned comparison","pin",btn("Clear","clearref",null,"softbtn"))}<div class="comparison-grid" style="--cols:${list.length}">${columns}</div></section>`;}
function presetMenu(){const el=document.querySelector("#bias-main")?.closest(".card");if(!el||U.isIntegrated(S.device))return;const id=S.device,opts=U.isPower(id)?{none:"Select a bias state",off:"Blocking",on:"Enhanced channel",diode:"Body diode",reverse:"Reverse channel"}:id==="moscap"?{none:"Select a bias state",acc:"Accumulation",dep:"Depletion",inv:"Inversion"}:{none:"Select a bias state",zero:"Channel at zero VDS",ohmic:"Small drain bias",sat:"Pinch-off",weak:"Weak inversion"};el.insertAdjacentHTML("beforeend",`<div class="panel-foot"><span class="small">Preset</span>${select("preset",opts,"none","Bias preset")}</div>`);}
function choosePreset(key){const s=S.s,p=S.device==="pmos"?-1:1;if(key==="none")return;if(U.isPower(S.device)){Object.assign(s,{vg:key==="off"||key==="diode"?0:6,vd:key==="off"?24:key==="on"?.15:key==="diode"?-.7:-.18});}else if(S.device==="moscap"){s.vg=s.vb+(key==="acc"?-2:key==="dep"?.05:2.5);}else{const vt=Math.abs(U.model(S.device,s).vt);s.vg=p*(key==="weak"?Math.max(0,vt-.25):3);s.vd=p*(key==="zero"?0:key==="ohmic"?.1:key==="sat"?Math.max(.15,3-vt+.35):.1);}build();}
function build(){if(renderPending){cancelAnimationFrame(renderPending);renderPending=0}const [title,intro]=tabs[S.tab];$("page-title").textContent=title;$("page-intro").textContent=intro;document.querySelectorAll("[data-nav]").forEach(b=>{b.classList.toggle("active",b.dataset.nav===S.tab);if(b.dataset.nav===S.tab)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");});actions();lessonBand();flows=[];
 if(S.tab==="station"){$("workspace").innerHTML=D.layout(S);presetMenu();refresh();}
 else if(S.tab==="switching"){S.scopeCache=null;$("workspace").innerHTML=B.scopeLayout(S);B.switchRead(S,mountScene);}
 else{$("workspace").innerHTML=B.ateLayout(S);B.ateRead(S,mountScene);}
}
function refresh(){if(S.tab==="station"){const id=S.device,s=S.s,m=U.model(id,s);mountScene(id,s,m);D.readouts(id,s,m);D.pointPanel(S,id,viewContext.ctx);D.plotUI(S,viewContext.ctx);D.context(S,id,s,m);compare();}
 else if(S.tab==="switching")B.switchRead(S,mountScene);else B.ateRead(S,mountScene);}
function schedule(){if(!renderPending)renderPending=requestAnimationFrame(()=>{renderPending=0;refresh()});}
function syncControls(){const values={s:S.s,sw:S.sw,ate:S.ateParams};document.querySelectorAll("[data-range],[data-num]").forEach(el=>{const group=el.dataset.range||el.dataset.num,k=el.dataset.key,v=values[group]?.[k];if(v==null)return;if(k==="input"){el.max=S.s.supply;const high=el.closest(".control")?.querySelector(".endpoints span:last-child");if(high)high.textContent=fmt(S.s.supply)+" V";}if(el.dataset.num!==undefined){if(document.activeElement!==el){const dec=(String(el.step).split(".")[1]||"").length;el.value=Number(v).toFixed(dec)}}else{el.value=v;el.style.setProperty("--pct",(v-el.min)/(el.max-el.min)*100+"%")}});
 document.querySelectorAll("[data-dial]").forEach(el=>{const k=el.dataset.key,val=values[el.dataset.dial]?.[k];if(val==null)return;if(k==="input"){el.dataset.max=String(S.s.supply);el.setAttribute("aria-valuemax",S.s.supply)}const a=Number(el.dataset.min),b=Number(el.dataset.max);el.setAttribute("aria-valuenow",val);el.querySelector("[data-needle]")?.setAttribute("transform",`rotate(${-134+268*U.clamp((val-a)/(b-a),0,1)} 19 19)`);});}
function changeValue(g,k,v){const p=g==="s"?S.s:g==="sw"?S.sw:S.ateParams;p[k]=v;if(g==="s"&&k==="supply")p.input=Math.min(p.input,v);if(g==="sw"){S.hoverTime=null;S.scopeCache=null;if(S.edgeZoom)S.zoomRange=B.closestEdge(S);}
 syncControls();schedule();}
function setOption(key,v){switch(key){
 case"device":setDevice(v,true);S.guideId=null;break;
 case"fixture":setFixture(v);S.guideId=null;break;
 case"test":setTest(v);S.guideId=null;break;
 case"preset":choosePreset(v);return;
 case"initial":S.sw.initial=v;S.time=0;S.hoverTime=null;S.edgeZoom=false;break;
 case"speed":S.speed=Number(v);return;
 case"metric":S.metric=v;break;
 case"view":S.view=v;break;
 case"layer":S.layer=v;break;
 case"plot":S.plot=v;if(S.device==="cmos"){if(v==="transient")S.s.time=S.s.time??0;else S.s.time=undefined;}break;
 case"probeKey":S.probeKey=v;break;
 case"cut":S.cut=v;break;
 case"ydomain":S.logScale=v==="log";break;
 case"direction":S.s.direction=v;S.s.time=0;break;
 case"enable":S.s.enable=v==="true";break;
 case"cycles":S.cycles=Number(v);S.edgeZoom=false;S.zoomRange=null;break;
 case"cursor":if(v==="B"&&!S.dualTime){S.dualTime=true;S.timeB=Math.min(B.calcWindow(S).end-1e-16,S.time+SwitchBench.period(S.sw)*.1)}S.scopeKey=v;if(v==="B")S.running=false;break;
 }build();}
function stepProbe(x,y){const p=S.probes[S.probeKey]||{x:400,y:150};S.probes[S.probeKey]={x:U.clamp(p.x+x,2,837),y:U.clamp(p.y+y,6,329)};renderProbes();}
function toggleRun(){S.running=!S.running;S.hoverTime=null;S.lastFrame=performance.now();if(S.tab==="station")savedStationPlaying=S.running;if(S.tab==="switching"&&S.running&&S.scopeKey==="B"){S.scopeKey="A";build();return}actions();const lamp=document.querySelector("#scene-host .lamp");if(lamp)lamp.classList.toggle("stopped",!S.running);if(S.tab==="switching")B.switchRead(S,mountScene);}
function action(k){if(k==="guide"){openGuide();return}if(k==="closeguide"){$("guide").close();return}
 if(k==="run"){toggleRun();return}
 if(k==="zoom"){S.zoom=!S.zoom;S.view="section"}
 else if(k==="dual"){S.dual=!S.dual;S.probeKey=S.dual?"B":"A";if(!S.dual)S.probes.B=null}
 else if(k==="reset"){if(S.tab==="station"){S.s=U.defaults(S.device);if(S.device==="cmos"&&S.plot==="transient")S.s.time=0;resetProbe();}else if(S.tab==="switching"){S.sw={...SwitchBench.settings};setFixture(S.fixture);}else setTest(S.test);tip("Controls reset");}
 else if(k==="snapshot"){if(S.refs.length<2)S.refs.push({id:S.device,s:{...S.s}});tip("Reference pinned below the curve tracer");}
 else if(k==="clearref"){S.refs=[];}
 else if(k==="rewind"){S.time=0;S.timeB=0;S.hoverTime=null;S.edgeZoom=false;S.zoomRange=null;}
 else if(k==="edgezoom"){if(S.edgeZoom){S.edgeZoom=false;S.zoomRange=null}else{S.zoomRange=B.closestEdge(S);S.time=S.zoomRange.center;S.hoverTime=null;S.edgeZoom=true;S.running=false;}}
 else if(k==="dualTime"){S.dualTime=!S.dualTime;S.scopeKey=S.dualTime?"B":"A";if(S.dualTime){const w=B.calcWindow(S);S.timeB=Math.min(w.end-1e-16,S.time+.10*(w.end-w.start));S.running=false;}}
 else if(k==="extract"){S.pointIndex=null;tip("Cursor at the extraction point");}
 else if(k==="endlesson"){S.guideId=null;}
 else if(k==="prevstep"||k==="nextstep"){const g=ProbeLessons.find(a=>a.id===S.guideId);if(g){const i=S.step+(k==="prevstep"?-1:1);if(i>=g.steps.length)S.guideId=null;else{renderLesson(g,Math.max(0,i));return}}}
 build();}
function openGuide(){const src=[
 ["MOS capacitor · Chenming Hu, chapter 5","https://www.chu.berkeley.edu/wp-content/uploads/2020/01/Chenming-Hu_ch5-1.pdf"],
 ["MOS transistor · Chenming Hu, chapter 6","https://www.chu.berkeley.edu/wp-content/uploads/2020/01/Chenming-Hu_ch6-1.pdf"],
 ["Power-cell geometry · onsemi AN-9010","https://www.onsemi.com/pub/Collateral/AN-9010.pdf"],
 ["Shielded trench · onsemi AN-4158","https://www.onsemi.com/download/application-notes/pdf/an-4158.pdf"],
 ["Superjunction · Infineon CoolMOS CP","https://www.infineon.com/assets/row/public/documents/24/42/infineon-applicationnote-mosfet-coolmos-cp-applicationnotes-en.pdf"],
 ["Lateral DMOS · ST AN1226","https://www.st.com/resource/en/application_note/an1226-understanding-ldmos-device-fundamentals-stmicroelectronics.pdf"],
 ["BCD process technology · ST","https://www.st.com/content/st_com/en/about/innovation-and-technology/bcd.html"],
 ["Datasheet measurements · Nexperia AN11158","https://assets.nexperia.com/documents/application-note/AN11158.pdf"]];
 $("guide-content").innerHTML=`<div class="dialog-head"><h2 id="guide-title">Lab guide</h2>${btn("","closeguide","times","square",'aria-label="Close lab guide"')}</div><div class="guide-body guide-layout"><section><h3>Guided experiments</h3>${ProbeLessons.map(g=>`<button class="lesson-card" data-lesson="${g.id}">${ico(g.icon)}<span><b>${esc(g.title)}</b>${esc(g.summary)}</span></button>`).join("")}</section><section><h3>Working at the station</h3><p>Turn a voltage knob or type a value. Click inside the silicon to read a point. Use the line probe for a full depth profile. Pin two states to compare sections and I–V curves.</p><p>On the scope, hover to preview an instant or drag to hold it. Add cursor B to measure intervals and gate charge. At 1×, one electrical period takes about 2.8 seconds of playback.</p><p><kbd>Space</kbd> starts or pauses motion. Arrow keys move a focused probe or curve cursor. Hold <kbd>Shift</kbd> for a larger step.</p><h3 style="margin-top:15px">Model fidelity</h3><p>The planar lab uses 1D electrostatics and long-channel transport. Numeric internal probes apply in the under-gate region. Power-cell field maps show qualitative geometry and charge redistribution. Switching and ATE fixtures use illustrative compact models.</p><details><summary>Physics references</summary><ul class="ref-list">${src.map(([n,u])=>`<li><a href="${u}" target="_blank" rel="noopener">${esc(n)}</a></li>`).join("")}</ul></details></section></div>`;$("guide").showModal();}
function chartPoint(x){const d=S.plotData;if(!d)return;if(S.tab==="ate"){S.pointIndex=C.closest(d.points,x);B.ateRead(S,mountScene);return}const id=S.device,s=S.s,kind=S.plot;
 if(kind==="profile"){const p=S.probes[S.probeKey],lo=id==="moscap"?177:249,hi=id==="moscap"?665:591;S.probes[S.probeKey]=S.cut==="depth"?{x:U.clamp(p.x,lo,hi),y:x>=0?151+x/2.35:151+x*(6+s.tox*.2)/s.tox}:{x:lo+(hi-lo)*x/s.length,y:p.y};renderProbes();return;}
 if(kind==="transient"){s.time=x;S.running=false;actions();}else if(kind==="cv")s.vg=x;else if(kind==="temperature")s.temp=x;else if(id==="cmos")s.input=x;else if(kind==="output")s.vd=x;else s.vg=x;syncControls();schedule();}
function scopePoint(t){const win=B.calcWindow(S);t=U.clamp(t,win.start,win.end-1e-16);S.running=false;S.hoverTime=null;if(S.scopeKey==="B"&&S.dualTime)S.timeB=t;else S.time=t;actions();B.switchRead(S,mountScene);}
function pointer(type,e){if(!viewContext)return;if(type==="scope"){const svg=document.querySelector("#scope-mount svg");if(svg)scopePoint(C.axisX(svg,e));return}
 if(type==="chart"){const svg=document.querySelector("#plot-mount svg");if(svg)chartPoint(C.axisX(svg,e));return}
 const svg=$("silicon-view");if(!svg)return;const p=C.svgEl(svg,e);if(S.view==="layout"&&S.tab==="station"){S.s.slice=U.clamp((p.y-99)/141,0,1);syncControls();schedule();return}
 S.probes[S.probeKey]={x:U.clamp(p.x,2,837),y:U.clamp(p.y,5,332)};renderProbes();}
document.addEventListener("click",e=>{const a=e.target.closest("button,[data-block]");if(!a)return;if(a.dataset.block){if(S.tab==="station"&&S.device==="bcd"){S.s.block=a.dataset.block;resetProbe();refresh()}return}if(a.dataset.nav){tab(a.dataset.nav);return}if(a.dataset.action)return;if(a.dataset.act){action(a.dataset.act);return}if(a.dataset.set){setOption(a.dataset.set,a.dataset.value);return}if(a.dataset.lesson){const g=ProbeLessons.find(q=>q.id===a.dataset.lesson);if(g){$("guide").close();renderLesson(g,0);window.scrollTo(0,0)}}});
document.addEventListener("input",e=>{const el=e.target;if(el.dataset.range)changeValue(el.dataset.range,el.dataset.key,Number(el.value));});
document.addEventListener("change",e=>{const el=e.target;if(el.dataset.select){setOption(el.dataset.select,el.value);return}
 if(el.dataset.num){let v=Number(el.value);if(el.value.trim()===""||!Number.isFinite(v)){syncControls();return}let n=U.clamp(v,Number(el.min),Number(el.max));el.value=n;changeValue(el.dataset.num,el.dataset.key,n);return}
 if(el.dataset.trace){const key=el.dataset.trace;if(el.checked)S.channels=[...new Set([...S.channels,key])];else if(S.channels.length>1)S.channels=S.channels.filter(v=>v!==key);else{el.checked=true;return}build();}
});
document.addEventListener("toggle",e=>{const k=e.target.dataset?.details;if(k==="process")S.procOpen=e.target.open;else if(k==="swmore")S.swMore=e.target.open;else if(k==="traces")S.traceOpen=e.target.open;},true);
function knobValue(el,v){const a=Number(el.dataset.min),b=Number(el.dataset.max),step=Number(el.dataset.step);return Number(U.clamp(a+Math.round((v-a)/step)*step,a,b).toFixed(5));}
document.addEventListener("pointerdown",e=>{if(e.button!==0||e.target.closest("[data-block]"))return;const dial=e.target.closest("[data-dial]");if(dial){drag={type:"dial",id:e.pointerId,el:dial,x:e.clientX,y:e.clientY,v:Number(dial.getAttribute("aria-valuenow"))};dial.focus({preventScroll:true});try{dial.setPointerCapture(e.pointerId)}catch{}e.preventDefault();return}const svg=e.target.closest(".device-svg,.plot-svg,.scope-svg");if(!svg)return;const type=svg.classList.contains("device-svg")?"device":svg.classList.contains("scope-svg")?"scope":"chart";drag={type,id:e.pointerId};if(type==="scope"){const r=B.calcWindow(S);S.dragWindow={...r};}svg.focus({preventScroll:true});const host=svg.closest("#scene-host,#scope-mount,#plot-mount");try{host.setPointerCapture(e.pointerId)}catch{}pointer(type,e);e.preventDefault()});
document.addEventListener("pointermove",e=>{if(drag){if(drag.id!==e.pointerId)return;if(drag.type==="dial"){const el=drag.el,k=el.dataset.key;const delta=(drag.y-e.clientY+e.clientX-drag.x)*(Number(el.dataset.max)-Number(el.dataset.min))/(e.shiftKey?750:165);changeValue(el.dataset.dial,k,knobValue(el,drag.v+delta));}else pointer(drag.type,e);return}if(S.tab==="switching"&&e.pointerType==="mouse"){const svg=e.target.closest(".scope-svg");if(svg){S.hoverTime=C.axisX(svg,e);B.switchRead(S,mountScene);}else if(S.hoverTime!=null){S.hoverTime=null;B.switchRead(S,mountScene)}}});
const release=()=>{drag=null;S.dragWindow=null};document.addEventListener("pointerup",release);document.addEventListener("pointercancel",release);
document.addEventListener("keydown",e=>{if($("guide").open)return;if((e.key==="Enter"||e.key===" ")&&e.target.hasAttribute("data-block")){e.preventDefault();e.target.dispatchEvent(new MouseEvent("click",{bubbles:true}));return}
 const dial=e.target.closest("[data-dial]");if(dial&&["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(e.key)){e.preventDefault();const sign=e.key==="ArrowLeft"||e.key==="ArrowDown"?-1:1;const v=e.key==="Home"?Number(dial.dataset.min):e.key==="End"?Number(dial.dataset.max):Number(dial.getAttribute("aria-valuenow"))+sign*Number(dial.dataset.step)*(e.shiftKey?10:1);changeValue(dial.dataset.dial,dial.dataset.key,knobValue(dial,v));return}
 if(e.key===" "&&S.tab!=="ate"&&!e.target.closest("button,input,select,summary,textarea")){e.preventDefault();toggleRun();return}
 if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))return;const dx=e.key==="ArrowLeft"?-1:e.key==="ArrowRight"?1:0,dy=e.key==="ArrowUp"?-1:e.key==="ArrowDown"?1:0,f=e.shiftKey?10:1;const t=e.target;if(t.classList.contains("device-svg")||t.id==="scene-host"){e.preventDefault();if(S.view==="layout"){S.s.slice=U.clamp(S.s.slice+(dy||dx)*.01*f,0,1);schedule()}else stepProbe(dx*f*2,dy*f*2);}
 else if(t.classList.contains("scope-svg")){e.preventDefault();const win=B.calcWindow(S),v=S.scopeKey==="B"?S.timeB:S.time;scopePoint(U.clamp(v+(dx||-dy)*f*(win.end-win.start)/650,win.start,win.end-1e-16));}
 else if(t.classList.contains("plot-svg")){e.preventDefault();let x=Number(t.getAttribute("aria-valuenow"))+(dx||-dy)*f*((+t.dataset.xmax)-(+t.dataset.xmin))/150;chartPoint(U.clamp(x,+t.dataset.xmin,+t.dataset.xmax));}});
$("guide").addEventListener("click",e=>{if(e.target===$("guide"))$("guide").close()});
window.addEventListener("hashchange",()=>{if(tabs[location.hash.slice(1)]&&S.tab!==location.hash.slice(1))tab(location.hash.slice(1))});
document.querySelectorAll("[data-icon]").forEach(el=>el.innerHTML=ico(el.dataset.icon));
function frame(now){const elapsed=S.lastFrame?Math.min(.1,(now-S.lastFrame)/1000):0;S.lastFrame=now;if(S.running&&!document.hidden&&!$("guide").open){S.phase+=elapsed*.34*S.speed;
 if(S.tab==="switching"&&S.hoverTime==null&&!drag){S.time+=elapsed*SwitchBench.period(S.sw)/2.8*S.speed;if(S.edgeZoom&&S.time>S.zoomRange.end)S.time=S.zoomRange.start;if(now-S.lastDynamic>85){B.switchRead(S,mountScene,true);S.lastDynamic=now;}}
 else if(S.tab==="station"&&S.device==="cmos"&&S.plot==="transient"&&now-S.lastDynamic>100){const dur=viewContext?.m.duration||25;S.s.time=((S.s.time??0)+dur*(now-S.lastDynamic<450?(now-S.lastDynamic)/1000:.1)*S.speed/4)%dur;refresh();S.lastDynamic=now;}
 if(flows.length)V.motion(flows,S.phase);}
 requestAnimationFrame(frame);}
setTest("threshold");S.tab=tabs[location.hash.slice(1)]?location.hash.slice(1):"station";if(S.tab!=="station")S.running=false;build();requestAnimationFrame(frame);
})();
