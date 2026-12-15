(function dcBench(){
"use strict";
const U=ProbeUI,C=StationCharts,{esc,fmt,si}=C,{header,btn,seg,select,spec,range,meter,valLine}=U;
const options={nmos:{output:"Output",transfer:"Transfer",profile:"Line probe"},pmos:{output:"Output",transfer:"Transfer",profile:"Line probe"},moscap:{cv:"C–V",profile:"Line probe"},cmos:{transfer:"Transfer",transient:"Input edge"},bcd:{temperature:"Trip sweep"}};
const plotsFor=id=>options[id]||{output:"Output",transfer:"Transfer"};
function optionToggle(key,value,label){
 return `<label class="check-option"><input type="checkbox" data-option="${key}" ${value?"checked":""}>${esc(label)}</label>`;
}
const metrics={potential:"Potential",normalField:"Normal field",lateralField:"Lateral field",n:"Electron density",p:"Hole density",charge:"Space charge",band:"Energy bands"};
const cfgMetric={potential:["Potential (V)",1],normalField:["Normal field (kV/cm)",1e-5],lateralField:["Lateral field (kV/cm)",1e-5],n:["Electrons (cm⁻³)",1],p:["Holes (cm⁻³)",1],charge:["Space charge (C/m³)",1],band:["Energy relative to bulk EF (eV)",1]};
const specs=(id,s,plot)=>{
 if(id==="cmos")return plot==="transient"?[spec("edge","Input edge time","ns",1,80,1),spec("cap","Output capacitance","pF",1,100,1),spec("supply","Supply voltage","V",1.2,5,.1)]:[spec("input","Input voltage  VIN","V",0,s.supply,.01),spec("supply","Supply voltage  VDD","V",1.2,5,.1),spec("temp","Temperature","°C",-40,150,5)];
 if(id==="bcd")return[spec("temp","Junction temperature","°C",-40,180,1),spec("trip","Trip temperature","°C",50,165,1),spec("bus","Load supply","V",2,48,1),spec("load","Nominal load","A",.1,4,.1)];
 if(id==="moscap")return[spec("vg","Gate voltage  VG","V",-3,4,.05),spec("vb","Body voltage  VB","V",-1,1,.05),spec("temp","Temperature","°C",-40,150,5)];
 const p=id==="pmos";return[spec("vg","Gate–source  VGS","V",U.isPower(id)?0:p?-4:-1,U.isPower(id)?10:p?1:4,.05),spec("vd","Drain–source  VDS","V",U.isPower(id)?-1.2:p?-5:-1,U.isPower(id)?36:p?1:5,U.isPower(id)?.05:.025),...(U.isPower(id)?[spec("temp","Junction temperature","°C",-40,150,5)]:[spec("vb","Body–source  VBS","V",p?0:-2,p?2:0,.05)])];
};
function paramsCard(st){const id=st.device,s=st.s,core=U.isCore(id),power=U.isPower(id);const main=specs(id,s,st.plot),add=core?[spec("tox","Oxide thickness","nm",5,25,.5),spec("doping","Body doping","log₁₀ cm⁻³",15,18,.1),...(id==="moscap"?[]:[spec("length","Channel length","µm",.8,6,.1),spec("width","Channel width","µm",5,100,1),spec("temp","Temperature","°C",-40,150,5)])]:[];
 const switchD=id==="cmos"&&st.plot==="transient"?`<div class="optrow"><label>Input edge</label>${seg("direction",{rise:"Rising",fall:"Falling"},s.direction)}</div>`:id==="bcd"?`<div class="optrow"><label>Enable pin</label>${seg("enable",{true:"High",false:"Low"},String(s.enable))}</div>`:"";
 const clm=id==="nmos"||id==="pmos"?optionToggle("clm",s.clm,"Channel-length modulation"):"";
 const cell=power?PowerSections.info[id]:null;
 const geometry=power?select("geometry",{custom:"Custom",low:cell.variantLow,nominal:"Nominal geometry",high:cell.variantHigh},s.variant===0?"low":s.variant===.5?"nominal":s.variant===1?"high":"custom","Cell geometry preset")+range(spec("variant",cell.variation,"",0,1,.01),s.variant)+`<p class="footnote">The geometry view uses a shared DC model. Use the field references to measure a specified silicon region.</p>`:"";
 return `<section class="card bias-card">${header(core||power?"Bias controls":"Circuit controls","sliders",btn("Reset","reset","reset","softbtn"))}<div class="controls-body" id="bias-main">${main.map(q=>range(q,s[q.key])).join("")}${switchD}${clm}${power?'<p class="hintline">Body and source share a contact in this preset.</p>':""}</div>${core||power?`<details class="accordion" data-details="process" ${st.procOpen?"open":""}><summary>${power?"Cell geometry":"Device parameters"}</summary><div>${power?geometry:add.map(q=>range(q,s[q.key])).join("")}</div></details>`:""}</section>`;}
function layout(st){
 const id=st.device;
 return `<div class="instrument-grid station-grid">
 <div class="column left">
   <section class="card device-card">
     <div class="device-bar">
       <div class="device-menu">${U.ico("chip")}${select("device",U.groups,id,"Select device")}</div>
       ${seg("view",{section:"Cross-section",layout:"Top view"},st.view)}
       <div class="view-tools">${StationOptics.controls()}${btn("","focus-view","expand","square",'aria-label="Expand silicon view" title="Expand silicon view"')}</div>
     </div>
     <div id="scene-host"></div>
     <div id="slice-host"></div><div class="overlay-row"><div id="layer-host"></div>
        <div id="sheet-scale" hidden>
          ${id==="nmos"||id==="pmos"?`<label class="zero-outline" title="Compare the channel with the same gate and body biases at zero drain voltage.">
            <input type="checkbox" data-option="zeroOutline" ${st.zeroOutline?"checked":""}>
            <span aria-hidden="true"></span>VDS = 0 outline
          </label>`:""}
          <label for="sheet-gain" title="Enlarge the drawn sheet of mobile charge. Model depths stay fixed.">Channel height</label>
          <input id="sheet-gain" aria-label="Channel height multiplier" type="range" min="1" max="5" step=".25" value="${st.sheetGain}">
          <output for="sheet-gain">${fmt(st.sheetGain)}×</output>
        </div>
     </div>
     <div class="readouts" id="device-readouts"></div>
     ${BiasSweep.bar(st)}
   </section>
   <section class="card tracer-card">
     ${header("Curve tracer","curve",seg("plot",plotsFor(id),st.plot))}
     <div id="plot-tools"></div>
     <div class="plotwrap" id="plot-mount"></div>
     <div class="plotwrap" id="current-plot" hidden></div>
     <div class="plot-footer" id="plot-foot"></div>
     <div id="slope-metrics"></div>
     <div id="family-tools"></div>
   </section>
   <div id="compare-host"></div>
 </div>
<div class="column right">${paramsCard(st)}<section class="card probe-card">${header("Physical probe","cross",`<div class="probe-tools">${seg("probeKey",st.dual?{A:"A",B:"B"}:{A:"A"},st.probeKey)}${btn(st.dual?"− B":"+ B","dual",null,"softbtn",`aria-label="${st.dual?"Remove":"Add"} probe B"`)}</div>`)}${U.isCore(id)?`<div class="probe-jumps">${btn(id==="moscap"?"Interface":"Source end","probe-source",null,"softbtn")}${btn(id==="moscap"?"Oxide":"Center","probe-center",null,"softbtn")}${btn(id==="moscap"?"Bulk":"Drain end","probe-drain",null,"softbtn")}</div>`:""}<div class="probe-body" id="probe-info"></div><div class="bench-toolrow">${btn("Save probes","save-probes","pin","softbtn")}${btn("Recall probes","recall-probes",null,"softbtn",'id="recall-probes"')}</div></section>
<div id="topology-host"></div><section class="card">${header("Device behavior","book")}<div class="context-body" id="dc-context"></div>${U.isPower(id)?`<div class="bench-toolrow">${btn("Blocking-field reference","field-blocking","field","softbtn")}${btn("Drift-current reference","field-transport","carrier","softbtn")}</div>`:id==="bcd"?`<div class="bench-toolrow">${btn("Explore bulk substrate coupling","bcd-coupling","circuit","softbtn")}</div>`:U.isCore(id)?`<div class="bench-toolrow">${btn("Equilibrium p–n junction","field-junction","field","softbtn")}</div>`:""}</section></div></div>`;}
function curve(st,hostContext){const id=st.device,s=st.s,m=hostContext.m,kind=st.plot;const data={kind,series:[],mark:null},g=C.green;
 const add=(points,name,color=g,dash=false,width=2.5)=>{const z={points,name,color,dash,width};data.series.push(z);return z};
 if(kind==="profile"){
   const vertical=st.cut==="depth";const currentProbe=st.probes[st.probeKey]||{x:480,y:154};const lp=StationSections.localCoords(id,s,currentProbe.x,currentProbe.y);const metric=st.metric||"potential",opt=cfgMetric[metric];const val=(z,v)=>{const arg=vertical?[lp.x,z]:[z/s.length,lp.depth];const pt=MosPhysics.local(id,s,m,...arg);let q=pt[v];return pt.quantitative&&Number.isFinite(q)?q*opt[1]:NaN};
   const a=vertical?-s.tox:0,b=vertical?280:s.length;data.xlabel=vertical?"Depth below Si interface (nm)":"Distance from source (µm)";data.ylabel=opt[0];let vals=C.samples(105,a,b,z=>val(z,metric==="band"?"ec":metric));
   add(vals,metric==="band"?"Conduction band":metrics[metric]);if(metric==="band")add(C.samples(105,a,b,z=>val(z,"ev")),"Valence band","#8c729a");data.log=metric==="n"||metric==="p";const px=vertical?lp.depth:lp.x*s.length;data.mark={x:px,y:val(px,metric==="band"?"ec":metric)};data.points=vals;
 }else if(kind==="cv"){
   const normalized=st.cvUnits==="normalized", field=st.cvFrequency==="high"?"high":"low";
   const value=(point,key)=>normalized?point[key+"Norm"]:point[key]*100;
   const branches=[["low","Quasistatic",g],["high","High frequency","#98577e"]];
   data.xlabel="Gate voltage (V)";data.ylabel=normalized?"Capacitance / Cox":"Capacitance (µF/cm²)";
   const sweep=params=>C.samples(89,-3,4,v=>{const p={...params,vg:v};return MosPhysics.cv(id,p,MosPhysics.model(id,p));});
   const active=sweep(s);
   for(const [key,name,color] of branches){
     const points=active.map(({x,y})=>({x,y:value(y,key)}));add(points,name,color,key!==field,key===field?2.8:1.6);
     if(key===field)data.points=points;
   }
   st.refs.forEach((ref,index)=>{
     if(ref.id!==id)return;
     const label="Ref "+(index+1)+" · "+fmt(ref.s.tox,1)+" nm";
     add(sweep(ref.s).map(({x,y})=>({x,y:value(y,field)})),label,index?"#76669e":"#a37138",true,1.8).params=ref.s;
   });
   const reading=MosPhysics.cv(id,s,m);data.mark={x:s.vg,y:value(reading,field)};data.ymin=0;
   if(normalized)data.ymax=1;
   data.readout=(field==="low"?"Quasistatic":"High frequency")+" · "+fmt(data.mark.y,3)+(normalized?" C/Cox":" µF/cm²");
 }else if(id==="cmos"||id==="bcd"){
   if(kind==="transient"){
     const key=[s.supply,s.temp,s.cap,s.edge,s.direction,m.duration].join("|");
     if(st.cmosTrace?.key!==key){
       const samples=C.samples(161,0,m.duration,t=>IntegrationBench.model(id,{...s,time:t}));
       const points=fn=>samples.map(p=>({x:p.x,y:fn(p.y)}));
       st.cmosTrace={key,out:points(v=>v.out),input:points(v=>v.input),
         idd:points(v=>1000*v.pullup),overlap:points(v=>1000*Math.min(v.pullup,v.pulldown)),charging:points(v=>1000*Math.max(0,v.capCurrent))};
     }
     const tr=st.cmosTrace,t=s.time??0;
     data.xlabel="Time (ns)";data.ylabel="Voltage (V)";add(tr.out,"VOUT");add(tr.input,"VIN","#805989");
     data.mark={x:t,y:m.out};data.points=tr.out;
     data.currentPlot={aria:"Supply current on the input-edge timebase",xlabel:data.xlabel,ylabel:"Supply current (mA)",mark:{x:t,y:1000*m.pullup},
       series:[{points:tr.idd,name:"Supply IDD",color:"#a44f22"}]};
     if(st.resolveSupply)data.currentPlot.series.push({points:tr.overlap,name:"Overlap",color:"#5c62a0",dash:true},{points:tr.charging,name:"Load charging",color:"#347b9b",dash:true});
   }else if(id==="bcd"){const a=C.samples(151,-40,180,t=>IntegrationBench.model(id,{...s,temp:t}).out);add(a,"Power output");data.xlabel="Junction temperature (°C)";data.ylabel="Output drain voltage (V)";data.mark={x:s.temp,y:m.out};data.points=a;}
   else{const a=C.samples(91,0,s.supply,v=>IntegrationBench.model(id,{...s,input:v,time:undefined}).out);add(a,"VOUT");data.xlabel="Input voltage (V)";data.ylabel="Output voltage (V)";data.mark={x:s.input,y:m.out};data.points=a;}
 }else{
   const p=id==="pmos",pw=U.isPower(id);const key=kind==="output"?"vd":"vg",unit=pw?1:1000;const lo=key==="vd"?(p?Math.min(-3,s.vd):Math.min(0,s.vd)):(p?-4:pw?0:-.25),hi=key==="vd"?(p?Math.max(0,s.vd):Math.max(pw?Math.min(4,Math.max(.6,s.vd*1.3)):3,s.vd)):(p?.25:pw?10:4);const log=kind==="transfer"&&st.logScale;
   const sample=(params,x)=>{
     const current=U.model(id,{...params,[key]:x}).current;
     return {x,current,y:(log?Math.abs(current):current)*unit};
   };
   const tracePoints=(params,count=101)=>Array.from({length:count},(_,i)=>sample(params,lo+(hi-lo)*i/(count-1)));
   data.xlabel=kind==="output"?"Drain–source voltage (V)":"Gate–source voltage (V)";data.ylabel=(log?"|ID|": "Drain current")+" ("+(pw?"A":"mA")+")";data.log=log;
   if(!pw){
     const config=st.familySettings[id+":"+kind];
     const family=TracerFamily.build({id,plot:kind,params:s,config,log,xmin:lo,xmax:hi});
     Object.assign(data,family);
     if(st.guideId==="body-effect"&&!st.familyOpen&&!config)data.series=data.series.filter(trace=>trace.active);
   }else{
     if(kind==="output"){
       [.55,.78,1.17].forEach((ratio,j)=>{
         const gate=Math.min(10,Math.round(Math.max(.8,Math.abs(s.vg))*ratio*10)/10);
         const params={...s,vg:gate};
         add(tracePoints(params,80),`${fmt(gate,1)} V`,["#799fba","#6b84a4","#9a6893"][j],false,1.6).params=params;
       });
     }
     data.points=tracePoints(s);
     add(data.points,kind==="output"?`${fmt(s.vg)} V (active)`:"Active bias").active=true;
   }
   st.refs.forEach((r,j)=>{
     if(r.id!==id)return;
     const trace=add(tracePoints(r.s),`Ref ${j+1}`,j?"#82559d":"#ac6d20",true,1.9);
     trace.params=r.s;
   });
   if(st.guideId&&st.lessonReference&&kind==="transfer"){
      const ref=st.lessonReference;
      add(tracePoints(ref.params),"VBS = 0 V reference","#93683e",true,1.8).params=ref.params;
      data.readout="Reference ID "+si(ref.current,"A",3)+" at "+fmt(ref.params.vg,2)+" V · Active ID "+si(m.current,"A",3);
    }
   if(!data.mark){data.mark=sample(s,s[key]);data.xmin=lo;data.xmax=hi;}
   if(kind==="output"&&m.overdrive>0&&s.vd*m.polarity>=0)data.landmark={x:m.vdsat,label:"Knee"};
   if(kind==="transfer")data.landmark={x:m.vt,label:"VTH"};
 }
 return data;}
function plotUI(st,ctx){const id=st.device,d=curve(st,ctx);st.plotData=d;const h=document.getElementById("plot-tools");
 const selector=st.plot==="profile"?seg("cut",{depth:"Depth cut",channel:"Along channel"},st.cut)+select("metric",metrics,st.metric,"Profile quantity"):
   st.plot==="cv"?select("cvFrequency",{low:"Quasistatic",high:"High frequency"},st.cvFrequency,"C–V probe frequency")+select("cvUnits",{absolute:"µF/cm²",normalized:"C/Cox"},st.cvUnits,"Capacitance units"):
   st.plot==="transfer"&&!U.isIntegrated(id)?seg("ydomain",{linear:"Linear",log:"Log"},st.logScale?"log":"linear"):
  d.currentPlot?optionToggle("resolveSupply",st.resolveSupply,"Separate overlap and load charging"):"";
 const tune=d.controls?btn("Curve family","toggle-family","sliders","softbtn",`aria-expanded="${st.familyOpen}"`):"";
 const ui=`<div class="bench-toolrow">${selector}${tune}<span class="filler"></span>${optionToggle("scaleLock",st.scaleLock,"Lock scales")}</div>`;
 const extra=document.getElementById("family-tools");
 document.getElementById("slope-metrics").innerHTML=d.metrics||"";
 extra.hidden=!(d.controls&&st.familyOpen);
 if(!extra.hidden){
   if(extra.dataset.source!==d.controls){
     extra.innerHTML=d.controls+'<div class="tf-measurements"></div>';
     extra.dataset.source=d.controls;
   }
   extra.querySelector(".tf-measurements").innerHTML=d.table;
 }
 if(h.dataset.signature!==ui){
    const active=h.contains(document.activeElement)?document.activeElement.dataset:null;
    h.innerHTML=ui;h.dataset.signature=ui;
    if(active?.act)h.querySelector(`[data-act="${active.act}"]`)?.focus({preventScroll:true});
 }
 function render(plot,host){
   if(st.scaleLock){
     const key=[plot.xlabel,plot.ylabel,!!plot.log].join("|");
     plot.domain=st.lockedDomains[key]||(st.lockedDomains[key]=C.plotDomain(plot));
   }
   const active=host.contains(document.activeElement);
   host.traces=plot;
   host.innerHTML=C.plot(plot);
   if(active)host.querySelector("svg")?.focus({preventScroll:true});
 }
 render(d,document.getElementById("plot-mount"));
 const lower=document.getElementById("current-plot");lower.hidden=!d.currentPlot;
 if(d.currentPlot)render(d.currentPlot,lower);else lower.replaceChildren();
 const channels=[...d.series,...(d.currentPlot?.series||[])];
  document.getElementById("plot-foot").innerHTML=`<div class="chipset">${channels.map(z=>`<span class="plot-key"><i style="background:${z.color}"></i>${esc(z.name)}</span>`).join("")}</div><span>${d.readout?esc(d.readout):st.plot==="profile"?"Click to move the probe":d.currentPlot?"Both plots share the time cursor":"Click to set the operating point"}</span>`;}
function pointPanel(st,id,ctx){const p=st.probes[st.probeKey],h=document.getElementById("probe-info");if(!p||!h)return;const info=DeviceView.inspect(id,ctx,p.x,p.y),m=ctx.m;
 if(st.view==="layout"){h.innerHTML=`<h3>Section A–A′</h3><p class="context-text">Drag the cut line on the layout, then switch to the cross-section to inspect a material.</p>${valLine("Slice position",fmt(st.s.slice*100,0)+"%")}`;return}
 let out=`<div class="row-flex" style="gap:7px;margin-bottom:8px"><span class="probe-ident">Probe ${st.probeKey}</span><h3>${esc(info.region||"Silicon")}</h3></div>`;
 if(U.isCore(id)&&info.valid&&info.terminal!=="G"){const z=MosPhysics.local(id,ctx,m,info.x,info.depth);out+=valLine("Position along gate",fmt(info.x*100,1)+"%")+valLine("Depth from oxide",fmt(info.depth,1)+" nm");
 if(z.quantitative){
   if(id!=="moscap"&&info.depth>=0){
     const sheet=MosPhysics.inversionSheet(id,ctx,m,info.x)*1e5;
     out+=valLine("Local sheet charge Qinv",fmt(sheet,2)+" nC/cm²");
   }
   out+=valLine("Electrostatic potential",si(z.potential,"V"))+valLine("Normal field Ey",fmt(z.normalField/1e5,2)+" kV/cm")+valLine("Lateral field Ex",fmt(z.lateralField/1e5,2)+" kV/cm");if(z.n!=null)out+=valLine("Electron density",z.n.toExponential(2)+" cm⁻³")+valLine("Hole density",z.p.toExponential(2)+" cm⁻³")+valLine("Net space charge",si(z.charge,"C/m³"))+valLine("Body doping",m.doping.toExponential(2)+" cm⁻³");}else out+=`<p class="footnote">${esc(z.validity||"Beyond the supported 1D profile.")}</p>`;}
 else if(U.isCore(id)&&info.terminal)out+=valLine("Terminal potential",si(({S:0,G:st.s.vg,D:st.s.vd,B:st.s.vb})[info.terminal],"V"));
 else if(U.isIntegrated(id)&&Number.isFinite(info.potential))out+=valLine("Node potential",si(info.potential,"V"));
 if(st.dual){const other=st.probes[st.probeKey==="A"?"B":"A"];const b=other?DeviceView.inspect(id,ctx,other.x,other.y):null;if(b)out+=valLine("Other probe",b.region);if(b?.valid&&info.valid&&U.isCore(id)){const za=MosPhysics.local(id,ctx,m,info.x,info.depth),zb=MosPhysics.local(id,ctx,m,b.x,b.depth);if(za.quantitative&&zb.quantitative)out+=valLine("Selected − other potential",si(za.potential-zb.potential,"V"));}}
 out+=`<p class="footnote">${esc(info.detail||"")}</p><p class="probe-help">Click or drag to probe. Scroll to zoom, then Shift-drag to pan. Arrow keys fine-step the probe.</p>`;h.innerHTML=out;}
function readouts(id,s,m){const v=U.isIntegrated(id)?meter("Operating state",id==="bcd"?(m.permit?"Enabled":"Inhibited"):(m.pOn&&m.nOn?"Overlap":m.pOn?"Pull-up":"Pull-down"),true)+meter("Output",si(m.out,"V"))+meter(id==="cmos"?"Supply current":"Load current",si(m.current,"A"))+meter(id==="cmos"?"Input":"Driver",si(id==="cmos"?m.input:m.driver,"V")):id==="moscap"?meter("Surface state",m.region,true)+meter("Surface potential",si(m.surfaceBend,"V"))+meter("Oxide C / area",fmt(m.cox*100,3)+" µF/cm²")+meter("Gate charge / area",fmt(m.qgate*100,3)+" µC/cm²"):meter("Drain current  ID",si(m.current,"A"),true)+meter("Threshold  VTH",fmt(m.vt,2)+" V")+meter("Overdrive",fmt(m.overdrive,2)+" V")+meter("Region",m.region);document.getElementById("device-readouts").innerHTML=v;
}
function context(st,id,s,m){let txt="";if(U.isIntegrated(id))txt=m.detail;else if(U.isPower(id))txt=PowerSections.info[id].lesson;else if(id==="moscap")txt=m.mode==="accumulation"?"Negative gate bias enriches the surface with mobile holes. Compare the low- and high-frequency capacitance.":m.mode==="inversion"?"Electrons dominate the p-type surface. At low frequency minority charge can follow the gate excitation.":"The gate field repels holes. Fixed ionized acceptors build space charge beneath the oxide.";else if(Math.abs(s.vd)<1e-7&&m.channel>.1)txt="The gate forms an inversion layer. Equal source and drain potentials give zero net lateral drain current.";else if(m.pinched)txt="The drain-end inversion charge falls as local gate overdrive approaches zero. Carriers cross the high-field region and drain current continues.";else if(m.mode==="weak")txt="A small diffusion current flows below threshold. Switch the transfer curve to a logarithmic scale to inspect it.";else txt=id==="pmos"?"The negative gate bias attracts holes to the n-well surface. With negative drain bias, holes travel from source to drain.":"The positive gate bias draws electrons to the silicon–oxide interface. Drain bias drives net electron flow from source to drain.";
 if((id==="nmos"&&s.vd<0||id==="pmos"&&s.vd>0)&&m.channel>.04){txt="The named drain now supplies "+(id==="pmos"?"holes":"electrons")+" to the channel. Net carrier flow runs from the named drain toward the named source and the signed drain current reverses."}
 const note=U.isPower(id)?"Field and depletion patterns are qualitative. DC readings use a shared illustrative channel and body diode. The field references document their own geometry, boundary conditions, mesh and supported measurements.":U.isIntegrated(id)?"Terminal readings use a compact circuit model. Internal field profiles are schematic.":"Within each cross-section, the drawn height follows the magnitude of local inversion charge. The display rescales high charge levels. The pinch-off location is schematic. Probe depth is measured from the oxide in model coordinates. The lab uses a long-channel charge sheet and 1D quasi-static electrostatics. Profiles use an ideal Si/SiO₂ stack under the gate, the gate-voltage boundary and a charge-neutral bulk. Channel contacts set the quasi-Fermi boundary from source to drain. The depth plot spans the oxide to 280 nm into Si. Junction injection and the post-pinch-off region lie outside this solution.";
 document.getElementById("dc-context").innerHTML=`<h3>${esc(m.state||m.region)}</h3><p class="context-text" style="margin-top:5px">${esc(txt)}</p><details style="margin-top:9px"><summary class="small" style="cursor:pointer">Model & interpretation</summary><p class="footnote">${esc(note)} ${m.junctionForward?"A body junction is forward biased. The planar channel calculation omits junction current.":""}</p></details>`;}
window.DcStation={layout,paramsCard,plotsFor,plotUI,pointPanel,readouts,context};
})();
