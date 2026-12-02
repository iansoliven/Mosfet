from pathlib import Path

root = Path(__file__).parent / "working"
path = root / "station.js"
code = path.read_text("utf-8")

def swap(old, new):
    global code
    assert code.count(old) == 1, old[:100]
    code = code.replace(old, new)

swap('else if(S.tab==="switching")a.innerHTML=', 'else if(S.tab==="switching"&&S.recoveryReference)a.replaceChildren();\n else if(S.tab==="switching")a.innerHTML=')
swap('else if(S.tab==="ate")a.innerHTML=S.review?', 'else if(S.tab==="ate"&&S.recoveryReference)a.innerHTML=btn("Blind ATE review","review","book","btn");\n else if(S.tab==="ate")a.innerHTML=S.review?')
swap('const ctx=U.getContext(id,params,m,S.layer,{id,...over})', 'const ctx=U.getContext(id,params,m,S.layer,{id,colorRange:S.tab==="station"?currentColorScale():null,...over})')
swap('function compare(){', '''function compare(){''')
ix = code.index('const list=[...S.refs')
end = code.index('\nfunction presetMenu', ix)
code = code[:ix]+'''const list=[...S.refs,{id:S.device,s:S.s,live:true}];
 const colorRange=currentColorScale();
 const columns=list.map((r,i)=>{
   const m=U.model(r.id,r.s),ctx=U.getContext(r.id,r.s,m,S.layer,{id:r.id,colorRange});
   const art=V.sectionArt(r.id,ctx,"section").art;
   const stateLabel=r.live?"Current":"Ref "+(i+1);
   const condition=U.isIntegrated(r.id)?"OUT "+si(m.out,"V"):"VG "+fmt(r.s.vg)+" V · VD "+fmt(r.s.vd||0)+" V";
   const quantity=r.id==="moscap"?"Gate charge / area "+fmt(m.qgate*100,2)+" µC/cm²":"I "+si(m.current,"A");
   const recall=r.live?"":btn("Recall","restore-ref",null,"softbtn",`data-index="${i}" aria-label="Recall reference ${i+1}"`);
   return `<div><strong>${stateLabel} · ${esc(U.names[r.id])}</strong><svg viewBox="0 0 840 340" role="img" aria-label="${esc(U.names[r.id])} comparison">${uniqueArt(art,i)}</svg><span>${esc(condition)}<br>${esc(quantity)}</span>${recall}</div>`;
 }).join("");
 h.innerHTML=`<section class="card">${header("Pinned comparison","pin",btn("Clear","clearref",null,"softbtn"))}<div class="comparison-grid" style="--cols:${list.length}">${columns}</div><p class="comparison-note">Cross-sections share a magnification. Planar potential maps share a ±${fmt(colorRange,2)} V color scale. Power-cell geometry is schematic.</p></section>`;}
''' + code[end:]
swap('function build(){if(renderPending)', '''function openFields(which){
 S.fieldCase=which||"blocking";tab("fields");
}
function recoverySelector(){
 return `<div class="lab-picker"><label>Recovery model ${select("recoveryModel",{generic:"Illustrative device",reference:"ST STD16NF25 · datasheet reference"},S.recoveryReference?"reference":"generic","Recovery model")}</label></div>`;
}
function fieldWorkspace(){
 const options={blocking:"Blocking field and pillar balance",transport:"On-state drift and current spreading",junction:"Equilibrium p–n junction"};
 $("workspace").innerHTML=`<div class="lab-picker"><label>Reference case ${select("fieldCase",options,S.fieldCase,"Reference case")}</label></div><div data-independent id="reference-work"></div>`;
 const host=$("reference-work");
 mountedTool=S.fieldCase==="junction"?JunctionReference.mount(host):FieldReference.mount(host,{caseId:S.fieldCase});
}
function referenceWorkspace(){
 const isATE=S.tab==="ate",options=isATE?Object.fromEntries(Measurements.list.map(v=>[v.id,v.name])):Object.fromEntries(Object.entries(SwitchBench.fixtures).map(([k,v])=>[k,v.name]));
 $("workspace").innerHTML=`<div class="lab-picker"><label>${isATE?"ATE measurement":"Switching fixture"} ${select(isATE?"test":"fixture",options,"recovery",isATE?"ATE measurement":"Switching fixture")}</label></div>`+recoverySelector()+`<div data-independent id="reference-work"></div>`;
 mountedTool=RecoveryReference.mount($("reference-work"),{instrument:isATE?"ate":"scope"});
}
function build(){disposeTool();if(renderPending)''')
swap(' if(S.tab==="station"){$("workspace").innerHTML=D.layout(S);presetMenu();refresh();}', ''' if(S.tab==="fields"){viewContext=null;fieldWorkspace();return;}
 if(S.tab==="ate"&&S.review){
   viewContext=null;$("page-title").textContent="Blind ATE review";$("page-intro").textContent="Identify the fixture and predict the current path from its forced conditions and measured trace.";
   $("workspace").innerHTML='<div id="review-work" data-independent></div>';
   mountedTool=AteReview.mount($("review-work"),{onExit:()=>{S.review=false;build();}});return;
 }
 if(S.recoveryReference&&(S.tab==="switching"&&S.fixture==="recovery"||S.tab==="ate"&&S.test==="recovery")){viewContext=null;referenceWorkspace();return;}
 if(S.tab==="station"){$("workspace").innerHTML=D.layout(S);presetMenu();refresh();}''')
swap('B.ateRead(S,mountScene);}\n}', '''B.ateRead(S,mountScene);}
 if(S.tab==="switching"&&S.fixture==="recovery"||S.tab==="ate"&&S.test==="recovery")$("workspace").insertAdjacentHTML("afterbegin",recoverySelector());
}''')
swap('D.context(S,id,s,m);compare();', '''D.context(S,id,s,m);renderTopology();compare();
   const recall=$("recall-probes");if(recall)recall.disabled=!savedProbe();''')
swap('else if(S.tab==="switching")B.switchRead(S,mountScene);else B.ateRead(S,mountScene);', 'else if(S.tab==="switching"&&!S.recoveryReference)B.switchRead(S,mountScene);else if(S.tab==="ate"&&!S.review&&!S.recoveryReference)B.ateRead(S,mountScene);')
swap('case"fixture":setFixture(v);', 'case"fixture":S.recoveryReference=false;setFixture(v);')
swap('case"test":setTest(v);', 'case"test":S.review=false;S.recoveryReference=false;setTest(v);')
swap(' case"preset":choosePreset', ''' case"recoveryModel":S.recoveryReference=v==="reference";S.running=false;S.hoverTime=null;break;
 case"switchDevice":if(U.isPower(v)){S.sw.device=v;S.hoverTime=null;S.scopeCache=null;resetProbe();if(S.edgeZoom)S.zoomRange=B.closestEdge(S);}break;
 case"fieldCase":if(["blocking","transport","junction"].includes(v))S.fieldCase=v;break;
 case"geometry":if(v!=="custom")S.s.variant={low:0,nominal:.5,high:1}[v];break;
 case"preset":choosePreset''')
swap('function action(k){', 'function action(k,button){')
swap(' if(k==="zoom"){', ''' if(k==="field-blocking"||k==="field-transport"||k==="field-junction"){openFields(k.slice(6));return}
 if(k==="backToStation"){tab("station");return;}
 if(k==="review"){S.review=!S.review;S.guideId=null;S.recoveryReference=false;S.running=false;build();return;}
 if(k==="bcd-coupling"){const dialog=$("bcd-dialog");if(!dialog.open){dialog.showModal();S.coupling=BcdCoupling.mount($("bcd-coupling-host"));}return}
 if(k==="closecoupling"){$("bcd-dialog").close();return;}
 if(k==="save-probes"){
   const family=probeFamily(S.device),p=probeState();storedProbes.set(family,p);
   try{localStorage.setItem("mosfet-probe.v1."+family,JSON.stringify(p));}catch{}
   $("recall-probes").disabled=false;tip("Probe positions saved");return;
 }
 if(k==="recall-probes"){restoreProbes(savedProbe(),true);build();return;}
 if(k==="restore-ref"){
   const r=S.refs[Number(button.dataset.index)];if(!r)return;
   setDevice(r.id);S.s={...r.s};restoreProbes(r.probes,true);S.plot=r.plot;S.layer=r.layer;S.metric=r.metric;S.cut=r.cut;S.logScale=r.logScale;
   S.guideId=null;build();return;
 }
 if(k==="zoom"){''')
swap('S.refs.push({id:S.device,s:{...S.s}})', 'S.refs.push({id:S.device,s:{...S.s},probes:probeState(),plot:S.plot,layer:S.layer,metric:S.metric,cut:S.cut,logScale:S.logScale})')
swap('function pointer(type,e){if(!viewContext)return;', '''function pointer(type,e){if(!viewContext)return;''')
swap('if(type==="chart"){const svg=document.querySelector("#plot-mount svg");','if(type==="chart"){const svg=drag?.plotHost?.querySelector("svg")||document.querySelector("#plot-mount svg");')
swap('action(a.dataset.act);','action(a.dataset.act,a);')
swap('document.addEventListener("click",e=>{const a=', '''document.addEventListener("click",e=>{if(e.target.closest("[data-independent]"))return;const a=''')
swap('document.addEventListener("input",e=>{const el=e.target;', 'document.addEventListener("input",e=>{const el=e.target;if(el.closest("[data-independent]"))return;')
swap('document.addEventListener("change",e=>{const el=e.target;', '''document.addEventListener("change",e=>{const el=e.target;if(el.closest("[data-independent]"))return;
 if(el.dataset.option){
   if(el.dataset.option==="clm")S.s.clm=el.checked;
   if(el.dataset.option==="resolveSupply")S.resolveSupply=el.checked;
   if(el.dataset.option==="scaleLock"){const scale=currentColorScale();S.scaleLock=el.checked;S.lockedColor=el.checked?scale:null;S.lockedDomains={};}
   refresh();return;
 }''')
swap('if(e.button!==0||e.target.closest("[data-block]"))return;', 'if(e.button!==0||e.target.closest("[data-independent],[data-block]"))return;')
swap('const host=svg.closest("#scene-host,#scope-mount,#plot-mount");try', 'const host=svg.closest("#scene-host,#scope-mount,#plot-mount,#current-plot");if(type==="chart")drag.plotHost=host;try')
swap('document.addEventListener("pointermove",e=>{if(drag)', 'document.addEventListener("pointermove",e=>{if(e.target.closest("[data-independent]"))return;if(drag)')
swap('if(S.tab==="switching"&&e.pointerType==="mouse")', 'if(S.tab==="switching"&&!S.recoveryReference&&e.pointerType==="mouse")')
swap('document.addEventListener("keydown",e=>{if($("guide").open)return;', 'document.addEventListener("keydown",e=>{if($("guide").open||$("bcd-dialog").open||e.target.closest("[data-independent]"))return;')
swap('if(e.key===" "&&S.tab!=="ate"', 'if(e.key===" "&&(S.tab==="station"||S.tab==="switching"&&!S.recoveryReference)')
swap('function frame(now)', '''$("bcd-dialog").addEventListener("close",()=>{S.coupling?.destroy?.();S.coupling=null;$("bcd-coupling-host").replaceChildren();});
function frame(now)''')
swap('&&!$("guide").open){S.phase', '&&!$("guide").open&&!$("bcd-dialog").open){S.phase')
swap(' syncControls();schedule();}', ''' if(g==="s"&&k==="variant"){const preset=document.querySelector('[data-select="geometry"]');if(preset)preset.value=v===0?"low":v===.5?"nominal":v===1?"high":"custom";}
 syncControls();schedule();}''')
path.write_text(code,encoding="utf-8")
