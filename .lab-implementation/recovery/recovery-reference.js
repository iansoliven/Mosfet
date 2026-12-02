/* ST STD16NF25 body-diode reference. SI internally; time zero is the
   falling ISD zero crossing. Qrr is a comparison output, never a fit input. */
(function (root) {
  "use strict";

  const ns = 1e-9;
  const nC = 1e-9;
  const forwardA = 13;
  const reverseV = 60;
  const rate = 100e6;
  const minNs = -155;
  const maxNs = 190;
  const source = Object.freeze({
    title: "ST STD16NF25, DS5532 Rev 6, Table 7",
    url: "https://www.st.com/resource/en/datasheet/std16nf25.pdf#page=4"
  });
  const method = Object.freeze({
    title: "ST AN4720, Figure 11",
    url: "https://www.st.com/resource/en/application_note/an4720-half-bridge-resonant-llc-converters-and-primary-side-mosfet-selection-stmicroelectronics.pdf#page=15"
  });
  const cases = Object.freeze({
    cold: Object.freeze({label:"25 °C", temperature:"25 °C case baseline", peakA:10, recoveryNs:133, publishedNC:651}),
    hot: Object.freeze({label:"150 °C", temperature:"150 °C junction", peakA:11, recoveryNs:157, publishedNC:895})
  });
  function getCase(id) {
    if (!Object.hasOwn(cases,id)) throw new RangeError("Unknown recovery reference case");
    return cases[id];
  }

  function benchmark(id) {
    const c = getCase(id);
    const peakS = c.peakA/rate;
    const recoveryS = c.recoveryNs*ns;
    const modelC = 0.5*c.peakA*recoveryS;
    const publishedC = c.publishedNC*nC;
    return {...c,forwardA,reverseV,slewAperUs:rate/1e6,peakS,recoveryS,modelC,publishedC,
      leadingS:-forwardA/rate,tangentQuarterS:peakS+0.75*(recoveryS-peakS),
      errorPercent:100*(modelC/publishedC-1)};
  }

  function sample(id, seconds) {
    if (!Number.isFinite(seconds)) throw new RangeError("Reference time must be finite");
    const c = getCase(id);
    const peakS = c.peakA/rate, endS = c.recoveryNs*ns, fallS = endS-peakS;
    let reverse = 0, positive = 0, chargeC = 0, phase;
    if (seconds < 0) {
      positive = Math.min(forwardA,-rate*seconds);
      phase = positive===forwardA ? "Forward body-diode conduction" : "Companion switch commutates forward current";
    } else if (seconds < peakS) {
      reverse = rate*seconds;
      chargeC = 0.5*reverse*seconds;
      phase = seconds===0 ? "Diode current crosses zero" : "Reverse current builds";
    } else if (seconds < endS) {
      const u = (seconds-peakS)/fallS;
      reverse = c.peakA*(1-u);
      chargeC = 0.5*c.peakA*peakS + c.peakA*fallS*(u-0.5*u*u);
      phase = u===0 ? "Peak reverse current" : "Reverse-current tail";
    } else {
      chargeC = 0.5*c.peakA*endS;
      phase = "Reverse blocking";
    }
    const isd = positive-reverse;
    return {t:seconds, x:seconds/ns, y:isd, isd, id:isd===0?0:-isd, vg:0, vd:null,
      reverseC:chargeC, phase, caption:phase};
  }

  function measurement(id) {
    const b = benchmark(id);
    const times = new Set([minNs*ns,b.leadingS,0,b.peakS,b.tangentQuarterS,b.recoveryS,maxNs*ns]);
    for (let t=minNs; t<=maxNs; t++) times.add(t*ns);
    const sorted = [...times].sort((a,z)=>a-z);
    const points = sorted.filter((t,i)=>i===0 || t-sorted[i-1]>1e-16).map(t=>sample(id,t));
    const measured = points.reduce((peak,p,i)=>p.y<points[peak].y?i:peak,0);
    return {id:"recovery",title:"STD16NF25 reverse recovery",xLabel:"Time from forward-current zero crossing",
      unitX:"ns",yLabel:"Source-to-drain terminal current",unitY:"A",points,pickIndex:measured,
      label:"Modeled terminal recovery charge",readout:(b.modelC/nC).toFixed(1)+" nC",
      displayScale:"linear",reference:source,conditions:b.temperature+" · 13 A prior forward current · 60 V bus · 100 A/µs",
      modelNote:"Piecewise-linear reconstruction of the source–drain terminal current. The published table does not separate stored-carrier and capacitive current or report a VDS waveform.",
      metrics:{tailS:b.recoveryS,terminalC:b.modelC,peakA:b.peakA,referenceC:b.publishedC,errorPercent:b.errorPercent},
      landmarks:[{x:0,label:"Zero crossing"},{x:b.peakS/ns,label:"Peak reverse current"},
        {x:b.tangentQuarterS/ns,label:"25% tail level"},{x:b.recoveryNs,label:"Extrapolated end"}]};
  }

  // Preserve the same condition and cursor locations when changing instruments.
  const shared = {caseId:"cold",cursor:"B",a:0,b:cases.cold.recoveryNs};
  const size = {left:52,right:17,currentTop:22,currentBottom:111,chargeTop:146,chargeBottom:204,height:237};
  const format = (v,d=1) => Number(v.toFixed(d)).toString();
  const signed = (v,d=1) => (v>0?"+":"")+format(v,d);
  function mount(target, options={}) {
    const host = typeof target==="string" ? document.querySelector(target) : target;
    if (!host) return null;
    if (host.__recoveryReferenceCleanup) host.__recoveryReferenceCleanup();
    const scope = options.instrument==="scope";
    const currentLabel = scope ? "ID · into drain" : "ISD · source to drain";
    const caption = scope ? "Positive ID flows into the drain during recovery." : "Negative ISD flows from drain to source during recovery.";
    host.innerHTML=`
      <section class="card rr-reference" aria-label="STD16NF25 body-diode reference">
        <style>
          .rr-reference .rr-body{padding:0 15px 15px}.rr-reference .rr-top{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;padding:13px 15px}
          .rr-reference h2{font-size:1.05rem;margin:0}.rr-reference p{margin:.45rem 0}.rr-reference select{font:inherit;padding:.3rem;color:inherit;max-width:100%}
          .rr-reference .rr-stage{background:#142d39;color:#e4f2f0;border-radius:8px;padding:5px 4px 1px}.rr-reference .rr-stage svg{display:block;width:100%;height:237px;touch-action:pan-y;cursor:crosshair}
          .rr-reference .rr-tools{display:flex;align-items:center;flex-wrap:wrap;margin:.6rem 0;gap:7px}.rr-reference .rr-tools label{display:flex;flex:1 1 165px;gap:8px;align-items:center}
          .rr-reference .rr-tools input{width:100%;min-width:80px;accent-color:var(--green,#096958)}.rr-reference .rr-tools button{min-height:32px}
          .rr-reference .rr-tools button[aria-pressed=true]{color:white;background:var(--green,#096958)}
          .rr-reference .rr-values{display:flex;flex-wrap:wrap;gap:4px 15px;font: .82rem/1.6 var(--mono,monospace);color:var(--dim,#506365)}
          .rr-reference .rr-values b{color:var(--ink,#192f32);font-weight:650}.rr-reference .rr-description,.rr-reference details{font-size:.88rem;line-height:1.45}
          .rr-reference details{margin-top:.7rem}.rr-reference .rr-sources{display:flex;gap:1rem;flex-wrap:wrap}.rr-reference table{font-size:.88rem;border-collapse:collapse;width:100%;margin:.65rem 0}
          .rr-reference th,.rr-reference td{text-align:left;padding:.38rem .2rem;border-bottom:1px solid var(--rule,#d7e1dd)}.rr-reference th{font-weight:600}
          .rr-reference .rr-range{font-size:.84rem}.rr-reference .rr-conditions{font-size:.89rem;color:var(--dim,#506365);line-height:1.4;padding-bottom:4px}
          @media(max-width:450px){.rr-reference .rr-body{padding:0 9px 12px}.rr-reference .rr-top{padding:10px 9px}.rr-reference table{font-size:.78rem}.rr-reference .rr-tools label{flex-basis:100%}}
        </style>
        <div class="rr-top"><h2>STD16NF25 body diode</h2><label>Reference case <select data-ref="case" aria-label="Recovery reference temperature">
          <option value="cold">25 °C baseline</option><option value="hot">150 °C junction</option></select></label></div>
        <div class="rr-body">
          <p class="rr-conditions">13 A forward current · 60 V drain supply · 100 A/µs commutation · gate tied to source</p>
          <div class="rr-stage"><svg data-ref="plot" role="img" aria-label="Recovery current and cumulative reverse charge against time"></svg></div>
          <div class="rr-tools"><button class="btn" type="button" data-ref="A">Cursor A</button><button class="btn" type="button" data-ref="B">Cursor B</button>
            <label><input data-ref="time" type="range" min="-155" max="190" step=".1" aria-label="Selected recovery cursor time, nanoseconds"></label>
            <button class="softbtn" type="button" data-ref="bounds">Recovery bounds</button></div>
          <div class="rr-values" data-ref="values" aria-live="off"></div>
          <p class="rr-description" data-ref="state"></p>
          <table aria-label="Compare the model to ST typical reverse recovery charge"><thead><tr><th>Case</th><th>Model Qrr</th><th>ST typical</th><th>Difference</th></tr></thead>
            <tbody data-ref="rows"></tbody></table>
          <details><summary>Model, measurement bounds, and sources</summary>
            <p>Both published tests use the conditions above. The 25 °C case uses the datasheet’s default case-temperature condition. ST explicitly specifies junction temperature for the 150 °C case.</p>
            <p data-ref="fit"></p>
            <p>The incoming slope sets the time to peak current. The return segment follows a straight line through the peak and its 25% tail level to the zero intercept used for recovery time. Charge is the integral of the reverse part of terminal current. The table’s published Qrr is reserved for this comparison.</p>
            <p>${caption} The datasheet gives terminal recovery quantities. It does not resolve the instantaneous drain voltage or the split between stored-carrier and capacitance current. The teaching fixture provides a separate modeled split. The two reference cases apply only at the published conditions.</p>
            <p class="rr-sources"><a href="${source.url}" target="_blank" rel="noopener">STD16NF25 datasheet, Table 7</a>
              <a href="${method.url}" target="_blank" rel="noopener">ST AN4720, recovery-time definition</a></p>
          </details>
        </div></section>`;
    const find = key => host.querySelector('[data-ref="'+key+'"]');
    const chart = find("plot"), input = find("time"), select = find("case");
    const rows = Object.keys(cases).map(id=>{
      const b=benchmark(id);
      return '<tr><td>'+b.label+'</td><td>'+format(b.modelC/nC)+' nC</td><td>'+b.publishedNC+' nC</td><td>'+signed(b.errorPercent,2)+'%</td></tr>';
    });
    find("rows").innerHTML=rows.join("");
    let chartLeft=0,chartWidth=0,dragging=null;
    const number = value => Number(value.toFixed(2));
    function draw() {
      const b=benchmark(shared.caseId);
      select.value=shared.caseId;
      const w=Math.max(225,Math.round(chart.getBoundingClientRect().width||600));
      chartLeft=size.left;chartWidth=Math.max(1,w-chartLeft-size.right);
      const X = t => chartLeft+(t-minNs)/(maxNs-minNs)*chartWidth;
      const Y = a => size.currentBottom-(a+15)/30*(size.currentBottom-size.currentTop);
      const Q = q => size.chargeBottom-q/1000*(size.chargeBottom-size.chargeTop);
      const line=(x1,y1,x2,y2,col,other="")=>'<line x1="'+number(x1)+'" y1="'+number(y1)+'" x2="'+number(x2)+'" y2="'+number(y2)+'" stroke="'+col+'" '+other+'/>';
      const label=(x,y,s,col="#c4d8dc",align="start")=>'<text x="'+number(x)+'" y="'+number(y)+'" text-anchor="'+align+'" fill="'+col+'" font-size="11" font-family="system-ui,sans-serif">'+s+'</text>';
      let markup='<title>ST body diode at '+b.temperature+'</title><desc>Terminal current on top and its integrated reverse charge below, with movable A and B time cursors.</desc>';
      const ticks=w<400?[-150,-50,0,100,150]:[-150,-100,-50,0,50,100,150];
      ticks.forEach(t=>{markup+=line(X(t),size.currentTop,X(t),size.chargeBottom,t===0?"#6f929c":"#35515c",'stroke-width=".7"');markup+=label(X(t),220,t,"#c4d8dc","middle");});
      for(const a of [-10,0,10]){markup+=line(chartLeft,Y(a),w-size.right,Y(a),a===0?"#79939a":"#35515c");markup+=label(chartLeft-6,Y(a)+4,a,"#c4d8dc","end");}
      for(const q of [0,500,1000]){markup+=line(chartLeft,Q(q),w-size.right,Q(q),"#35515c");markup+=label(chartLeft-6,Q(q)+4,q,"#c4d8dc","end");}
      markup+=label(chartLeft,14,currentLabel+" (A)","#ffcc9d")+label(chartLeft,135,"Integrated reverse charge (nC)","#9ce2c9")+label(w-size.right,234,"Time from zero crossing (ns)","#c4d8dc","end");
      markup+=line(chartLeft,Q(b.publishedNC),w-size.right,Q(b.publishedNC),"#c6b4eb",'stroke-dasharray="3 4"');
      const tpoints=new Set([minNs,-forwardA/rate/ns,0,b.peakS/ns,b.tangentQuarterS/ns,b.recoveryNs,maxNs]);
      for(let t=minNs;t<=maxNs;t+=3)tpoints.add(t);
      const samples=[...tpoints].sort((a,z)=>a-z).map(t=>sample(shared.caseId,t*ns));
      const path=(f,color)=>'<path d="'+samples.map((s,i)=>(i?"L":"M")+number(X(s.x))+" "+number(f(s))).join(' ')+'" fill="none" stroke="'+color+'" stroke-width="2.3" stroke-linejoin="round"/>';
      markup+=path(s=>Y(scope?s.id:s.isd),"#ffbd84")+path(s=>Q(s.reverseC/nC),"#8adbbc");
      for(const k of ["A","B"]){
        const t=shared[k.toLowerCase()],x=X(t),c=k==="A"?"#ffd482":"#88deda";
        markup+=line(x,size.currentTop,x,size.chargeBottom,c,'stroke-dasharray="5 3"')+label(x+3,size.currentTop+9,k,c);
        const s=sample(shared.caseId,t*ns);
        markup+='<circle cx="'+number(x)+'" cy="'+number(Y(scope?s.id:s.isd))+'" r="3.2" fill="'+c+'"/>';
      }
      chart.setAttribute("viewBox","0 0 "+w+" "+size.height);chart.innerHTML=markup;
      const sel=shared.cursor, t=shared[sel.toLowerCase()], p=sample(shared.caseId,t*ns);
      input.value=String(t);
      input.setAttribute("aria-valuetext",sel+" at "+format(t)+" nanoseconds");
      find("A").setAttribute("aria-pressed",String(sel==="A"));find("B").setAttribute("aria-pressed",String(sel==="B"));
      const qa=sample(shared.caseId,shared.a*ns).reverseC,qb=sample(shared.caseId,shared.b*ns).reverseC;
      find("values").innerHTML='<span>A <b>'+format(shared.a)+' ns</b></span><span>B <b>'+format(shared.b)+' ns</b></span><span>Δt <b>'+signed(shared.b-shared.a)+' ns</b></span><span>Reverse charge A → B <b>'+signed((qb-qa)/nC)+' nC</b></span>';
      find("state").textContent=sel+" · "+p.phase+" · "+(scope?"ID ":"ISD ")+format(scope?p.id:p.isd,2)+" A. Dashed horizontal line shows published Qrr.";
      find("fit").textContent="At "+b.temperature+", ST lists "+b.peakA+" A peak reverse current and "+b.recoveryNs+" ns recovery time. Those values set the triangular terminal waveform.";
    }
    function setTime(t){shared[shared.cursor.toLowerCase()]=Math.min(maxNs,Math.max(minNs,Math.round(t*10)/10));draw();}
    function resetBounds(){shared.a=0;shared.b=cases[shared.caseId].recoveryNs;shared.cursor="B";draw();}
    select.onchange=()=>{if (Object.hasOwn(cases,select.value)){shared.caseId=select.value;resetBounds();}};
    input.oninput=()=>setTime(Number(input.value));find("bounds").onclick=resetBounds;
    for(const k of ["A","B"])find(k).onclick=()=>{shared.cursor=k;draw();};
    function position(event){const rect=chart.getBoundingClientRect();return minNs+(event.clientX-rect.left-chartLeft)/chartWidth*(maxNs-minNs);}
    chart.onpointerdown=event=>{if(event.button!==0)return;dragging=event.pointerId;chart.setPointerCapture(event.pointerId);setTime(position(event));};
    chart.onpointermove=event=>{if(event.pointerId===dragging)setTime(position(event));};
    chart.onpointerup=chart.onpointercancel=()=>{dragging=null;};
    draw();
    const observer=typeof ResizeObserver==="function"?new ResizeObserver(()=>{if (host.isConnected)draw();else observer.disconnect();}):null;
    if(observer)observer.observe(chart);
    const cleanup=()=>{if(observer)observer.disconnect();};
    host.__recoveryReferenceCleanup=cleanup;
    return {destroy:cleanup};
  }
  const api=Object.freeze({source,method,cases,benchmark,sample,measurement,mount});
  root.RecoveryReference=api;
  if(typeof module==="object"&&module.exports)module.exports=api;
})(typeof window==="object"?window:globalThis);
