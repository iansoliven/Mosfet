/* A linearized displacement-current example for a junction-isolated bulk BCD die.
   pF, kΩ, ns and V give consistent mA units in C dv/dt and V/R. */
(function (root) {
  "use strict";
  const setup=Object.freeze({
    cd:.25,cv:.20,csub:5.6,cin:2.4,rv:2.57,lowV:2,highV:12,
    remoteK:0.080,guardK:0.008
  });
  const settings={tie:"remote",edge:"rise",edgeNs:12};
  const source="https://infoscience.epfl.ch/entities/publication/df58a5c4-a29e-431b-a715-1806aa997baa";

  function coefficients(cfg) {
    const edge=cfg.edge||"rise",tie=cfg.tie||"remote",T=Number(cfg.edgeNs??12);
    if(!["remote","guard"].includes(tie)||!["rise","fall"].includes(edge)||!Number.isFinite(T)||T<=0)
      throw new RangeError("Select a valid drain edge, positive duration, and substrate return.");
    const rs=tie==="remote"?setup.remoteK:setup.guardK;
    const c1=setup.cd+setup.csub+setup.cv,c2=setup.cin+setup.cv,det=c1*c2-setup.cv*setup.cv;
    const gs=1/rs,gv=1/setup.rv,a11=c2*gs/det,a21=setup.cv*gs/det,a22=c1*gv/det;
    const sum=a11+a22,product=gs*gv/det;
    const fast=(sum+Math.sqrt(sum*sum-4*product))/2,slow=product/fast;
    const positive=edge==="rise",start=positive?setup.lowV:setup.highV;
    const swing=(positive?1:-1)*(setup.highV-setup.lowV),slope=swing/T;
    return {tie,edge,T,rs,gs,gv,c1,c2,det,a11,a21,fast,slow,start,swing,slope,steady:setup.cd*slope*rs};
  }

  // The derivative of a ramp is a rectangular pulse. Each step below is the
  // two-pole solution of C v' + G v = [Cd Vd', 0] with zero initial state.
  function edgeStep(c,t) {
    if(t<=0)return [0,0];
    const slowRise=-Math.expm1(-c.slow*t);
    const difference=Math.exp(-c.slow*t)*(-Math.expm1(-(c.fast-c.slow)*t))/(c.fast-c.slow);
    return [c.steady*(slowRise+(c.a11-c.slow)*difference),c.steady*c.a21*difference];
  }
  function at(c,t) {
    if(!Number.isFinite(t))throw new RangeError("Time must be finite");
    const first=edgeStep(c,t),last=edgeStep(c,t-c.T);
    const vsub=first[0]-last[0],vsense=first[1]-last[1];
    const vdSlope=t>=0&&t<c.T?c.slope:0;
    const f1=setup.cd*vdSlope-c.gs*vsub, f2=-c.gv*vsense;
    const ds=(c.c2*f1+setup.cv*f2)/c.det;
    const dv=(setup.cv*f1+c.c1*f2)/c.det;
    return {timeNs:t,drainV:c.start+c.swing*Math.max(0,Math.min(1,t/c.T)),subV:vsub,senseV:vsense,
      drainSlope:vdSlope,subSlope:ds,senseSlope:dv,injectMA:setup.cd*(vdSlope-ds),
      returnMA:vsub*c.gs,sensorJunctionMA:setup.cv*(ds-dv)};
  }
  function sample(cfg={},t=0) {return at(coefficients(cfg),t);}
  function peak(c) {
    const peakTime=Math.log(c.fast/c.slow)/(c.fast-c.slow);
    return at(c,Math.min(c.T,peakTime));
  }
  const rounded=(n,d=2)=>Number(n.toFixed(d)).toString();
  function mount(target,opts={}) {
    const host=typeof target==="string"?document.querySelector(target):target;if(!host)return null;
    if(host.__bcdCouplingCleanup)host.__bcdCouplingCleanup();
    const state={...settings,...opts};let tProbe=peak(coefficients(state)).timeNs;
    host.innerHTML=`<section class="card bcdx" aria-label="BCD substrate coupling experiment"><style>
      .bcdx .bcdx-body{padding:0 15px 14px}.bcdx h2{font-size:1.05rem;margin:0;padding:13px 15px 4px}.bcdx p{line-height:1.43;margin:.4rem 0}.bcdx .bcdx-help,.bcdx details{font-size:.86rem}.bcdx .bcdx-controls{display:flex;flex-wrap:wrap;gap:7px 13px;margin:.65rem 0}
      .bcdx .bcdx-controls label{display:flex;align-items:center;gap:5px;font-size:.86rem}.bcdx select{font:inherit;color:inherit;max-width:100%;padding:.2rem}
      .bcdx .bcdx-stage{border-radius:7px;background:#142d39;color:#edf5f2}.bcdx .bcdx-stage svg{display:block;width:100%;height:155px;touch-action:pan-y}
      .bcdx .bcdx-probe{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:.45rem 0}.bcdx .bcdx-probe label{flex:1 1 150px;display:flex;gap:6px;align-items:center;white-space:nowrap;font-size:.85rem}.bcdx input[type=range]{min-width:60px;width:100%;accent-color:var(--green,#096958)}
      .bcdx .bcdx-values{display:flex;gap:2px 12px;flex-wrap:wrap;font:.81rem/1.55 var(--mono,monospace);color:var(--dim,#506365)}.bcdx .bcdx-values b{color:var(--ink,#192f32)}
      .bcdx details{margin-top:.55rem}.bcdx .bcdx-schematic{display:block;width:100%;height:104px;margin:6px 0}.bcdx .bcdx-foot{font-size:.82rem;color:var(--dim,#506365)}.bcdx .bcdx-key{display:flex;align-items:center;flex-wrap:wrap;gap:12px;font-size:.86rem;padding:4px 8px;color:#eff6f4}.bcdx .bcdx-mark{display:inline-block;width:20px;margin-right:5px;vertical-align:middle;border-top:2px solid #ffbd84}.bcdx .bcdx-mark.guarded{border-top:2px dashed #96ddcf}
      @media(max-width:420px){.bcdx .bcdx-body{padding:0 9px 10px}.bcdx h2{padding:9px 9px 3px}}
      </style><h2>Substrate coupling</h2><div class="bcdx-body">
      <p class="bcdx-help">Switch the LDMOS drain between 2 V and 12 V. Compare the voltage disturbance at the bipolar sensor with a remote substrate tie and a nearby grounded p+ guard ring.</p>
      <div class="bcdx-controls"><label>Drain edge <select data-bcd="edge"><option value="rise">Rising</option><option value="fall">Falling</option></select></label>
        <label>Edge time <select data-bcd="duration"><option value="4">4 ns</option><option value="12">12 ns</option><option value="40">40 ns</option></select></label>
        <label>Probe <select data-bcd="tie"><option value="remote">Remote tie</option><option value="guard">Guard ring</option></select></label></div>
      <div class="bcdx-stage"><div class="bcdx-key"><span><i class="bcdx-mark"></i>Remote tie · 80 Ω</span><span><i class="bcdx-mark guarded"></i>Guard ring · 8 Ω</span></div>
      <svg data-bcd="plot" role="img" aria-label="Incremental sensor base-emitter voltage against time for two substrate return resistances"></svg></div>
      <div class="bcdx-probe"><label>Cursor <input type="range" data-bcd="cursor" aria-label="Substrate coupling time cursor in nanoseconds" step=".01"></label><button type="button" data-bcd="peak" class="softbtn">First peak</button></div>
      <div class="bcdx-values" data-bcd="values" aria-live="off"></div>
      <details><summary>Process, contacts, and coupling circuit</summary>
        <svg data-bcd="diagram" class="bcdx-schematic" role="img" aria-label="Two reverse-biased island junction capacitances couple the LDMOS drain through the p substrate to the bipolar sensor"></svg>
        <p><b>Representative bulk BCD with junction isolation.</b> The power drain is in an n-type drift island. Its source and p-body contact are tied to power ground. A separate n-type collector island holds the diode-connected NPN on the 5 V analog domain. Its collector and base form SENSE, and its emitter is tied to analog ground. Both islands meet the shared p-type substrate across reverse-biased junctions.</p>
        <p>Current through C<sub>D</sub> raises or lowers the local substrate voltage. C<sub>V</sub> then couples that motion to SENSE. The grounded p+ guard ring gives substrate current a shorter resistive return. Both traces use the same drain ramp, capacitances and sensor bias.</p>
        <p>Illustrative lumped values at 25 °C are C<sub>D</sub> = 0.25 pF, C<sub>V</sub> = 0.20 pF, C<sub>sub</sub> = 5.6 pF and C<sub>in</sub> = 2.4 pF. A 10 µA sensor bias gives a linearized r<sub>BE</sub> of 2.57 kΩ. Ground and supply rails are ideal. This small-signal example covers depletion displacement current and ohmic returns. Forward injection, latch-up, package inductance and thermal feedback are outside its range.</p>
        <p class="bcdx-foot">The component values illustrate a representative topology. A process-specific prediction requires extracted junction capacitances and substrate impedances. <a href="${source}" target="_blank" rel="noopener">EPFL study of bulk smart-power substrate coupling</a></p>
      </details></div></section>`;
    const el=k=>host.querySelector('[data-bcd="'+k+'"]');
    const chart=el("plot"),diagram=el("diagram"),cursor=el("cursor");
    el("edge").value=state.edge;el("duration").value=String(state.edgeNs);el("tie").value=state.tie;
    const px=n=>+n.toFixed(2);
    const text=(x,y,t,color="#c6dcdf",anchor="start",sz=11)=>'<text x="'+px(x)+'" y="'+px(y)+'" fill="'+color+'" text-anchor="'+anchor+'" font-family="system-ui,sans-serif" font-size="'+sz+'">'+t+'</text>';
    const line=(x,y,x2,y2,color,width=1,dash="")=>'<line x1="'+px(x)+'" y1="'+px(y)+'" x2="'+px(x2)+'" y2="'+px(y2)+'" stroke="'+color+'" stroke-width="'+width+'"'+(dash?' stroke-dasharray="'+dash+'"':'')+'/>';
    let geometry={};
    function drawDiagram(){
      const w=Math.max(230,diagram.clientWidth||chart.clientWidth||600),a=27,s=w*.5,v=w-35;
      const col="#3c5d63",wire="#52727a",y=39;
      function cap(x1,x2,name){const x=(x1+x2)/2;
        return line(x1,y,x-3,y,wire,1.5)+line(x-3,y-7,x-3,y+7,wire,2)+line(x+3,y-7,x+3,y+7,wire,2)+line(x+3,y,x2,y,wire,1.5)+text(x,y-12,name,col,"middle");
      }
      function ret(x,name){return line(x,y,x,y+9,wire,1.5)+'<rect x="'+px(x-28)+'" y="48" width="56" height="18" rx="3" fill="#e4efeb" stroke="#809e99"/>'+text(x,61,name,col,"middle",10)+line(x,66,x,75,wire)+line(x-8,75,x+8,75,wire,1.5)+line(x-5,78,x+5,78,wire)+line(x-2,81,x+2,81,wire);}
      const r=state.tie==="remote"?"80 Ω":"8 Ω";
      diagram.setAttribute("viewBox","0 0 "+w+" 104");
      diagram.innerHTML='<title>Incremental substrate equivalent circuit</title>'+text(a,12,"Drain",col,"middle")+text(s,12,"p substrate",col,"middle")+text(v,12,"SENSE",col,"middle")+cap(a,s,"CD")+cap(s,v,"CV")+ret(s,"Rsub ∥ Csub")+ret(v,"rBE ∥ Cin")+[a,s,v].map(x=>'<circle cx="'+px(x)+'" cy="39" r="3" fill="'+wire+'"/>').join("")+text(s,98,"p+ return · "+r,col,"middle",10)+text(v,98,"Analog GND",col,"middle",10);
    }
    function draw() {
      const r=coefficients({...state,tie:"remote"}),g=coefficients({...state,tie:"guard"}),c=state.tie==="guard"?g:r;
      const w=Math.max(225,Math.round(chart.clientWidth||600)),l=43,rr=w-12,top=19,base=122;
      const start=-Math.max(1,.08*c.T),end=c.T+Math.max(25,5/r.slow);
      const n=180,ts=Array.from({length:n+1},(_,i)=>start+(end-start)*i/n);
      ts.push(0,c.T,peak(r).timeNs,peak(g).timeNs);
      const extremum=q=>q.T+Math.log(q.fast*(-Math.expm1(-q.fast*q.T))/(q.slow*(-Math.expm1(-q.slow*q.T))))/(q.fast-q.slow);
      ts.push(extremum(r),extremum(g));ts.sort((a,b)=>a-b);
      const yr=Math.max(...ts.map(t=>Math.max(Math.abs(at(r,t).senseV),Math.abs(at(g,t).senseV))))*1.12*1000;
      const X=t=>l+(t-start)/(end-start)*(rr-l),Y=val=>(top+base)/2-val/yr*(base-top)/2;
      geometry={start,end,l,rr};tProbe=Math.min(end,Math.max(start,tProbe));cursor.min=start;cursor.max=end;cursor.value=tProbe;
      chart.setAttribute("viewBox","0 0 "+w+" 155");let z='<title>Coupled sensor voltage for identical drain edges</title><desc>A finite ramp in drain voltage launches a transient in the shared substrate and a bipolar perturbation at the grounded-emitter sensor.</desc>';
      const tickStep=end>70?20:10;
      for(let t=0;t<=end;t+=tickStep){z+=line(X(t),top,X(t),base,"#35535d",.75)+text(X(t),137,String(t),"#bad2d4","middle");}
      const tick=Math.max(.1,Number((yr*.83).toPrecision(1)));
      [-tick,0,tick].forEach(val=>z+=line(l,Y(val),rr,Y(val),val===0?"#8fa8a9":"#35535d",val===0?1:.7)+text(l-6,Y(val)+3,rounded(val,2),"#bad2d4","end"));
      z+=line(X(c.T),top,X(c.T),base,"#899aa3",1,"2 3")+text(l,13,"Sensor ΔVBE (mV)")+text(rr,151,"Time (ns)","#bad2d4","end");
      for(const [q,col,dash] of [[r,"#ffbd84",""],[g,"#96ddcf","5 3"]]){
        const path=ts.map((t,i)=>(i?"L":"M")+px(X(t))+" "+px(Y(at(q,t).senseV*1000))).join(" ");
        z+='<path d="'+path+'" fill="none" stroke="'+col+'" stroke-width="2.1"'+(dash?' stroke-dasharray="'+dash+'"':'')+'/>';
      }
      const point=at(c,tProbe);
      z+=line(X(tProbe),top,X(tProbe),base,"#f5df9d",1,"4 3")+'<circle cx="'+px(X(tProbe))+'" cy="'+px(Y(point.senseV*1000))+'" r="3" fill="#f5df9d"/>';chart.innerHTML=z;
      const value=(label,v)=>'<span>'+label+' <b>'+v+'</b></span>';
      cursor.setAttribute("aria-valuetext",rounded(tProbe,2)+" nanoseconds");
      el("values").innerHTML=value("t",rounded(tProbe,2)+" ns")+value("Drain",rounded(point.drainV)+" V")
        +value("Into substrate",rounded(point.injectMA*1000,1)+" µA")+value("Substrate",rounded(point.subV*1000)+" mV")
        +value("Sensor ΔVBE",rounded(point.senseV*1000,3)+" mV");
      if(host.querySelector("details").open)drawDiagram();
    }
    for(const [key,field] of [["edge","edge"],["duration","edgeNs"],["tie","tie"]])
      el(key).onchange=()=>{state[field]=key==="duration"?Number(el(key).value):el(key).value;
        if(key!=="tie")tProbe=peak(coefficients(state)).timeNs;draw();};
    el("peak").onclick=()=>{tProbe=peak(coefficients(state)).timeNs;draw();};cursor.oninput=()=>{tProbe=Number(cursor.value);draw();};
    let drag=null;const pick=e=>{const {start,end,l,rr}=geometry;tProbe=start+(end-start)*(e.clientX-chart.getBoundingClientRect().left-l)/(rr-l);draw();};
    chart.onpointerdown=e=>{if(e.button!==0)return;drag=e.pointerId;chart.setPointerCapture(e.pointerId);pick(e);};
    chart.onpointermove=e=>{if(drag===e.pointerId)pick(e);};chart.onpointerup=chart.onpointercancel=()=>{drag=null;};
    host.querySelector("details").ontoggle=()=>{if(host.querySelector("details")?.open)drawDiagram();};
    draw();const obs=typeof ResizeObserver==="function"?new ResizeObserver(()=>{if(chart.isConnected)draw();else obs.disconnect();}):null;
    if(obs)obs.observe(chart);const cleanup=()=>obs?.disconnect();host.__bcdCouplingCleanup=cleanup;return {destroy:cleanup};
  }
  const api=Object.freeze({setup,source,sample,mount});
  root.BcdCoupling=api;if(typeof module==="object"&&module.exports)module.exports=api;
})(typeof window==="object"?window:globalThis);
