/* Linked ATE cursors. All integration uses the acquisition's sample times in seconds. */
(function (root) {
  "use strict";

  const mounted = new WeakMap();
  const savedCursors = new WeakMap();
  const cursorColors = {A:"#955813", B:"#346dac"};
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const round = (v, decimals=3) => Number(v.toFixed(decimals)).toLocaleString("en-US", {
    useGrouping:false, maximumFractionDigits:decimals
  });
  const escape = value => String(value).replace(/[&<>"']/g, ch =>
    ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"})[ch]);
  const isGate = run => run.id === "gatecharge";
  const supports = run => !!run && (isGate(run) || run.id === "recovery") &&
    Array.isArray(run.points) && run.points.length > 1;

  function closest(points, field, value) {
    let low = 0, high = points.length-1;
    while (low < high) {
      const mid = Math.floor((low+high)/2);
      if (points[mid][field] < value) low = mid+1;
      else high = mid;
    }
    return low && Math.abs(points[low-1][field]-value) < Math.abs(points[low][field]-value) ? low-1 : low;
  }

  function physicalWindow(run) {
    const points = run.points, last = points.length-1, landmarks = run.landmarks || [];
    if (isGate(run)) {
      const first = landmarks.find(mark => /begins|start/i.test(mark.label));
      const end = landmarks.find(mark => /ends|end/i.test(mark.label));
      if (!first) return null;
      const a = closest(points,"x",first.x), b = end ? closest(points,"x",end.x) : last;
      if (b <= a || !(points[a].vd-points[b].vd > 1e-9)) return null;
      return {a,b,partial:!end};
    }
    const a = closest(points,"t",0);
    const tail = run.metrics?.tailS;
    const end = landmarks.find(mark => /end/i.test(mark.label));
    const b = Number.isFinite(tail) ? closest(points,"t",tail) :
      end ? closest(points,"x",end.x) : last;
    return b > a ? {a,b,partial:false} : null;
  }

  // Integrate a component only on the part of the linear segment with ISD < 0.
  // Clipping at an interpolated zero avoids a half-bin error when it lies between samples.
  function reverseArea(y0, y1, c0, c1, dt) {
    if (y0 >= 0 && y1 >= 0) return 0;
    const lo = y0 > 0 ? y0/(y0-y1) : 0;
    const hi = y1 > 0 ? y0/(y0-y1) : 1;
    return -0.5*(2*c0+(lo+hi)*(c1-c0))*(hi-lo)*dt;
  }

  function acquire(run) {
    const points = run.points, bounds = physicalWindow(run), gate = isGate(run);
    const branches = !gate && points.every(p => Number.isFinite(p.carrierSD) && Number.isFinite(p.capacitiveSD));
    const columns = {signed:new Float64Array(points.length)};
    if (!gate) columns.reverse = new Float64Array(points.length);
    if (branches) {
      columns.stored = new Float64Array(points.length);
      columns.capacitive = new Float64Array(points.length);
    }
    for (let i=1; i<points.length; i++) {
      const a = points[i-1], b = points[i], dt = b.t-a.t;
      const iA = gate ? a.ig : a.y, iB = gate ? b.ig : b.y;
      columns.signed[i] = columns.signed[i-1]+0.5*(iA+iB)*dt;
      if (!gate) columns.reverse[i] = columns.reverse[i-1]+reverseArea(iA,iB,iA,iB,dt);
      if (branches) {
        columns.stored[i] = columns.stored[i-1]+reverseArea(iA,iB,a.carrierSD,b.carrierSD,dt);
        columns.capacitive[i] = columns.capacitive[i-1]+reverseArea(iA,iB,a.capacitiveSD,b.capacitiveSD,dt);
      }
    }
    const dividedMiller = gate && typeof root.SwitchBench?.millerCharge === "function";
    return {run,points,bounds,gate,branches,columns,dividedMiller};
  }

  function interval(acq, a, b) {
    const {points,columns,bounds} = acq;
    const result = {dt:points[b].t-points[a].t};
    for (const [key,column] of Object.entries(columns)) result[key] = column[b]-column[a];
    if (acq.gate) {
      const lo = bounds ? clamp(Math.min(a,b),bounds.a,bounds.b) : 0;
      const hi = bounds ? clamp(Math.max(a,b),bounds.a,bounds.b) : 0;
      result.slew = Math.sign(b-a)*(columns.signed[hi]-columns.signed[lo]);
      if (acq.dividedMiller) {
        const charge = point => root.SwitchBench.millerCharge(point.vg,acq.run.parameters,"inductive");
        result.qgd = charge(points[b])-charge(points[a]);
      }
    }
    return result;
  }

  const styles = `
    .mi-inspector{color:var(--ink,#193632);font-size:14px;line-height:1.4;padding:1px 4px 10px}
    .mi-inspector h3{font-size:1rem;margin:0;color:var(--ink,#193632)}
    .mi-inspector .mi-plot{display:block;width:100%;height:auto;overflow:visible;touch-action:none;cursor:crosshair;user-select:none}
    .mi-inspector .mi-plots{margin:8px 0}
    .mi-inspector .mi-keys,.mi-inspector .mi-bar,.mi-inspector .mi-windows{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px}
    .mi-inspector .mi-keys,.mi-inspector .mi-windows{color:var(--dim,#455d5a);font-size:13px}
    .mi-inspector .mi-keys span{display:inline-flex;gap:5px;align-items:center}
    .mi-inspector .mi-line{width:23px;height:0;display:inline-block;border-top:3px solid}
    .mi-inspector .mi-window-key{display:inline-block;width:16px;height:10px;background:#deeee4;border-inline:1px solid #729582}
    .mi-inspector .mi-bar{border-top:1px solid var(--rule,#d7e1dd);padding-top:9px}
    .mi-inspector .mi-select{display:inline-flex;gap:0}
    .mi-inspector button{touch-action:manipulation}
    .mi-inspector .mi-select button{border:1px solid var(--rule,#bfccc5);border-radius:0;background:#fff;color:var(--dim,#45635c);padding:5px 9px;font-weight:600;min-height:32px}
    .mi-inspector .mi-select button:first-child{border-radius:6px 0 0 6px}
    .mi-inspector .mi-select button:last-child{border-radius:0 6px 6px 0;border-left:0}
    .mi-inspector .mi-select [aria-pressed=true]{color:var(--ink,#183e36);background:var(--mint,#dfefe6)}
    .mi-inspector .mi-window{margin-left:auto}
    .mi-inspector .mi-sliders{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(190px,100%),1fr));gap:7px 16px;margin:9px 0}
    .mi-inspector .mi-sliders label{display:grid;font-size:13px;gap:2px}
    .mi-inspector .mi-sliders .mi-position{font-family:var(--mono,monospace);font-variant-numeric:tabular-nums}
    .mi-inspector input[type=range]{width:100%;accent-color:#096958;margin:0;min-height:25px}
    .mi-inspector .mi-measures{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(130px,100%),1fr));gap:5px 12px;margin:8px 0;padding:8px 0;border-top:1px solid var(--rule,#d7e1dd)}
    .mi-inspector .mi-measures dt{font-size:12px;color:var(--dim,#4e615b)}
    .mi-inspector .mi-measures dd{margin:0;font:600 14px var(--mono,monospace);font-variant-numeric:tabular-nums}
    .mi-inspector .mi-windows{margin-top:4px}
    .mi-inspector .mi-note{font-size:13px;color:var(--dim,#455d5a);margin:4px 0 0}
    @media(max-width:540px){.mi-inspector .mi-window{margin-left:0}.mi-inspector .mi-sliders{grid-template-columns:1fr}}
  `;

  function plotSpecs(acq) {
    if (acq.gate) return [
      {label:"Gate-source voltage (V)",axis:"Integrated gate charge (nC)",x:"qg",scale:1e9,
        series:[{key:"vg",name:"VGS",color:"#08745d"}]},
      {label:"Drain-source voltage (V)",axis:"Time (µs)",x:"t",scale:1e6,
        series:[{key:"vd",name:"VDS",color:"#3568a1"}]}
    ];
    const series = [{key:"y",name:"Terminal ISD",color:"#08745d"}];
    if (acq.branches) series.push({key:"carrierSD",name:"Carrier branch",color:"#965d28",dash:"7 4"},
      {key:"capacitiveSD",name:"Capacitive branch",color:"#7a5897",dash:"2 4"});
    return [{label:"Source-to-drain current (A)",axis:"Time from zero crossing (ns)",x:"t",scale:1e9,series}];
  }

  function makePlot(state, spec, width) {
    const points=state.acq.points, compact=width<420, left=compact?47:57, right=width-12;
    const top=31,bottom=state.acq.gate?117:161,height=bottom+39;
    const first=points[0][spec.x],last=points.at(-1)[spec.x];
    const x = value => left+(value-first)/(last-first)*(right-left);
    let min=0,max=0;
    for (const p of points) for (const series of spec.series) {
      min=Math.min(min,p[series.key]);max=Math.max(max,p[series.key]);
    }
    if (max===min) max=min+1;
    const y = value => bottom-(value-min)/(max-min)*(bottom-top);
    const bounds=state.acq.bounds;
    let markup=`<svg xmlns="http://www.w3.org/2000/svg" class="mi-plot" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escape(spec.label)} versus ${escape(spec.axis)}" data-axis="${spec.x}" data-left="${left}" data-right="${right}" data-low="${first}" data-high="${last}"><title>${escape(spec.label)} versus ${escape(spec.axis)}</title><text x="${left}" y="14" font-size="13" font-weight="600" fill="#29483f">${escape(spec.label)}</text>`;
    if (bounds) {
      const start=x(points[bounds.a][spec.x]),end=x(points[bounds.b][spec.x]);
      markup+=`<rect x="${start}" y="${top}" width="${end-start}" height="${bottom-top}" fill="#e3f0e8"/><path d="M${start} ${top}V${bottom} M${end} ${top}V${bottom}" stroke="#769985" fill="none" stroke-dasharray="2 3"/>`;
    }
    const ticks=compact?3:5;
    for(let j=0;j<=ticks;j++) {
      const value=first+(last-first)*j/ticks,xp=x(value);
      markup+=`<path d="M${xp} ${top}V${bottom}" stroke="#dae3df" stroke-dasharray="2 4"/><text x="${xp}" y="${bottom+15}" text-anchor="${j===ticks?"end":j===0?"start":"middle"}" font-size="11.5" fill="#4b625c">${round(value*spec.scale,2)}</text>`;
    }
    const levels=[min,min+(max-min)/2,max];
    if (min<0 && max>0) {
      if(Math.abs(levels[1])<(max-min)*.12)levels[1]=0;
      else levels.push(0);
    }
    for(const value of levels) {
      const yp=y(value);
      markup+=`<path d="M${left} ${yp}H${right}" stroke="${value===0?"#94a7a0":"#d6dfda"}"/><text x="${left-7}" y="${yp+4}" text-anchor="end" font-size="11.5" fill="#4b625c">${round(value,2)}</text>`;
    }
    for (const series of spec.series) {
      const path=points.map((p,i)=>(i?"L":"M")+x(p[spec.x]).toFixed(2)+" "+y(p[series.key]).toFixed(2)).join(" ");
      markup+=`<path d="${path}" fill="none" stroke="${series.color}" stroke-width="${series.key==="y"?3:2.15}" ${series.dash?'stroke-dasharray="'+series.dash+'"':""} stroke-linejoin="round"/>`;
    }
    return markup+`<text x="${.5*(left+right)}" y="${height-4}" text-anchor="middle" font-size="12" fill="#4b625c">${escape(spec.axis)}</text><g data-mi-cursors data-top="${top}" data-bottom="${bottom}" pointer-events="none"></g></svg>`;
  }

  function drawCursors(state) {
    const {points,gate} = state.acq;
    for(const svg of state.node.querySelectorAll(".mi-plot")){
      const d=svg.dataset, overlay=svg.querySelector("[data-mi-cursors]");
      const at=i=>+d.left+(points[i][d.axis]-Number(d.low))/(Number(d.high)-Number(d.low))*(Number(d.right)-Number(d.left));
      const top=Number(overlay.dataset.top), bottom=Number(overlay.dataset.bottom);
      const order=state.active==="A"?["B","A"]:["A","B"];
      overlay.innerHTML=order.map(k=>{
        const px=at(state[k]),color=cursorColors[k];
        const left=k==="A"?px-5:px+5;
        return `<path d="M${px} ${top-5}V${bottom}" fill="none" stroke="${color}" stroke-width="1.5" stroke-dasharray="${k==="A"?"5 2":"2 2"}"/><text x="${left}" y="${top-6}" text-anchor="${k==="A"?"end":"start"}" fill="${color}" font-weight="700" font-size="12">${k}</text>`;
      }).join("");
    }
    for(const k of ["A","B"]){
      const point=points[state[k]], time=gate?round(point.t*1e6)+" µs":round(point.t*1e9)+" ns";
      const label=time+" · "+(gate?round(point.qg*1e9)+" nC":round(point.y)+" A");
      state.node.querySelector('[data-position="'+k+'"]').textContent=label;
      const slider=state.node.querySelector('[data-mi-slider="'+k+'"]');slider.value=state[k];
      slider.setAttribute("aria-valuetext",label);
      state.node.querySelector('[data-mi-active="'+k+'"]').setAttribute("aria-pressed",String(state.active===k));
    }
    const v=interval(state.acq,state.A,state.B);
    const nC=charge=>round(charge*1e9,3)+" nC";
    const values=[["Δt (B − A)",gate?round(v.dt*1e6,4)+" µs":round(v.dt*1e9,3)+" ns"]];
    if(gate) {
      values.push(["∫ IG dt",nC(v.signed)],["QG during drain slew",nC(v.slew)]);
      if(Number.isFinite(v.qgd))values.push(["Modeled ΔQGD",nC(v.qgd)]);
      values.push(["ΔVDS",round(points[state.B].vd-points[state.A].vd,3)+" V"]);
    } else {
      values.push(["∫ ISD dt",nC(v.signed)],["Reverse charge",nC(v.reverse)]);
      if(state.acq.branches)values.push(["Stored-carrier contribution",nC(v.stored)],["Capacitive contribution",nC(v.capacitive)]);
    }
    state.node.querySelector(".mi-measures").innerHTML=values.map(([name,val])=>`<div><dt>${name}</dt><dd>${val}</dd></div>`).join("");
  }

  function drawPlots(state){
    const width=Math.max(240,Math.round(state.node.getBoundingClientRect().width)-8);
    if(width===state.width)return;
    state.width=width;
    state.node.querySelector(".mi-plots").innerHTML=state.specs.map(spec=>makePlot(state,spec,width)).join("");
    drawCursors(state);
  }

  function inspect(state,k,index){
    state.active=k;
    state[k]=clamp(index,0,state.acq.points.length-1);
    savedCursors.set(state.acq.run,{A:state.A,B:state.B,active:state.active});
    drawCursors(state);
    state.onInspect?.(state[k]);
  }

  function mount(host,run) {
    const acq=acquire(run), last=acq.points.length-1, bounds=acq.bounds;
    const node=document.createElement("div");node.className="mi-inspector";
    const state={acq,node,specs:plotSpecs(acq),A:bounds?.a??0,B:bounds?.b??last,active:"B",width:0};
    Object.assign(state,savedCursors.get(run));
    mounted.set(host,state);
    const details=acq.gate ? (bounds ? (bounds.partial?"Drain slew through the end of the acquisition":"Falling-drain interval") : "Drive ends before a resolved drain-voltage transition") :
      "Reverse-recovery integration window";
    const keys=acq.gate?"":'<div class="mi-keys">'+state.specs[0].series.map(s=>`<span><i class="mi-line" style="border-color:${s.color};border-top-style:${s.dash?"dashed":"solid"}"></i>${s.name}</span>`).join("")+'</div>';
    node.innerHTML=`<style>${styles}</style>${keys}<div class="mi-plots"></div>
      <div class="mi-windows">${bounds?'<i class="mi-window-key" aria-hidden="true"></i>':""}<span>${details}${bounds?" · "+(acq.gate?round(acq.points[bounds.a].qg*1e9)+" to "+round(acq.points[bounds.b].qg*1e9)+" nC":round(acq.points[bounds.a].t*1e9)+" to "+round(acq.points[bounds.b].t*1e9)+" ns"):""}</span></div>
      <div class="mi-bar"><span>Move cursor</span><div class="mi-select" role="group" aria-label="Cursor to move on the traces"><button type="button" data-mi-active="A">A</button><button type="button" data-mi-active="B">B</button></div><button type="button" class="softbtn mi-window" data-mi-window>${bounds?(acq.gate?"Mark drain slew":"Mark recovery window"):"Mark full record"}</button></div>
      <div class="mi-sliders">${["A","B"].map(k=>`<label><span>Cursor ${k} · <span class="mi-position" data-position="${k}"></span></span><input type="range" min="0" max="${last}" step="1" data-mi-slider="${k}" aria-label="Cursor ${k} sample"></label>`).join("")}</div>
      <dl class="mi-measures" aria-label="Measurements from cursor A to cursor B"></dl>
      <p class="mi-note">${acq.gate?"Cursors mark the same samples on both plots. Gate charge integrates IG from A to B.": "ISD is positive from source to drain. Reverse charge integrates −ISD while ISD is negative. Reversing the cursors reverses the integral."}</p>`;
    host.replaceChildren(node);
    node.addEventListener("input",event=>{
      const key=event.target.dataset.miSlider;
      if(key)inspect(state,key,Number(event.target.value));
    });
    node.addEventListener("click",event=>{
      const button=event.target.closest("button");if(!button)return;
      if(button.hasAttribute("data-mi-window")){
        state.A=bounds?.a??0;state.B=bounds?.b??last;inspect(state,state.active,state[state.active]);
      }else if(button.dataset.miActive){const k=button.dataset.miActive;inspect(state,k,state[k]);}
    });
    function pointerIndex(svg,event) {
      const d=svg.dataset, pt=svg.createSVGPoint();pt.x=event.clientX;pt.y=event.clientY;
      const matrix=svg.getScreenCTM();if(!matrix)return state[state.active];
      const x=pt.matrixTransform(matrix.inverse()).x;
      const fraction=clamp((x-Number(d.left))/(Number(d.right)-Number(d.left)),0,1);
      return closest(acq.points,d.axis,Number(d.low)+fraction*(Number(d.high)-Number(d.low)));
    }
    let dragged=null;
    node.addEventListener("pointerdown",event=>{
      const svg=event.target.closest(".mi-plot");if(!svg || event.button!==0)return;
      dragged=event.pointerId;svg.setPointerCapture(event.pointerId);
      inspect(state,state.active,pointerIndex(svg,event));event.preventDefault();
    });
    node.addEventListener("pointermove",event=>{
      const svg=event.target.closest(".mi-plot");if(event.pointerId!==dragged || !svg)return;
      const i=pointerIndex(svg,event);if(i!==state[state.active])inspect(state,state.active,i);
    });
    const release=event=>{if(event.pointerId===dragged)dragged=null;};
    node.addEventListener("pointerup",release);node.addEventListener("pointercancel",release);
    node.addEventListener("lostpointercapture",release);
    drawPlots(state);
    if (typeof ResizeObserver!=="undefined") {
      state.observer=new ResizeObserver(()=>{
        if (!node.isConnected) {state.observer.disconnect();return;}
        drawPlots(state);
      });
      state.observer.observe(node);
    }
    return state;
  }

  function unmount(host) {
    const state=mounted.get(host);if(!state)return;
    state.observer?.disconnect();state.node.remove();mounted.delete(host);
  }
  function render(host,run,options={}) {
    if(!supports(run)){unmount(host);return false;}
    let state=mounted.get(host);
    if(!state || state.acq.run!==run || state.node.parentNode!==host) {
      unmount(host);state=mount(host,run);
    }
    state.onInspect=options.onInspect;
    if(options.selectedIndex===null){
      const a=state.acq.bounds?.a??0,b=state.acq.bounds?.b??run.points.length-1;
      if(state.A!==a || state.B!==b || state.active!=="B"){
        state.A=a;state.B=b;state.active="B";savedCursors.delete(run);drawCursors(state);
      }
    }else if(Number.isInteger(options.selectedIndex)) {
      const i=clamp(options.selectedIndex,0,run.points.length-1);
      if(state[state.active]!==i){
        state[state.active]=i;savedCursors.set(run,{A:state.A,B:state.B,active:state.active});drawCursors(state);
      }
    }
    return true;
  }
  function defaultIndex(run) {
    return supports(run) ? physicalWindow(run)?.b??run.points.length-1 : run.pickIndex;
  }
  root.MeasurementInspector={supports,render,unmount,acquire,interval,defaultIndex};
})(typeof window==="undefined"?globalThis:window);
