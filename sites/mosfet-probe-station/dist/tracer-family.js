// The chart uses mA. Measurements retain signed terminal A, S, Ω and A/µm.
(function (root) {
  "use strict";
  const {model}=root.MosPhysics;
  const {si,fmt,esc,green}=root.StationCharts;
  const colors=["#406F9F","#98634B","#8664A1","#3A8193","#676F46","#B04C69"];
  const step=1e-4;

  function limits(id) {
    if(id!=="pmos" && id!=="nmos") throw new RangeError("Planar NMOS or PMOS required");
    const p=id==="pmos", d=p?-1:1;
    return {
      vg:{label:"VGS", title:"Gate bias", unit:"V", min:p?-4:-1, max:p?1:4, digits:2, start:d, stop:4*d, count:4},
      vb:{label:"VBS", title:"Body bias", unit:"V", min:p?0:-2, max:p?2:0, digits:2, start:0, stop:-2*d, count:5},
      temp:{label:"T", title:"Temperature", unit:"°C", min:-40, max:150, digits:0, start:-40, stop:125, count:4},
      vd:{label:"VDS", title:"Drain bias", unit:"V", min:p?-5:-1, max:p?1:5, digits:3, start:.1*d, stop:2.5*d, count:4}
    };
  }

  function normalized(raw,fallback,range) {
    if(raw==null || String(raw).trim()==="" || !Number.isFinite(Number(raw))) return fallback;
    return Number(Math.min(range.max,Math.max(range.min,Number(raw))).toFixed(range.digits));
  }
  function sweepConfig(variables,fields,requested) {
    const variable=variables.includes(requested.variable)?requested.variable:variables[0];
    const field=fields[variable];
    return {variable,start:normalized(requested.start,field.start,field),
      stop:normalized(requested.stop,field.stop,field),
      count:normalized(requested.count,field.count,{min:2,max:6,digits:0})};
  }

  // CLM is piecewise in the excess drain voltage. Do not cross one of its
  // corners when evaluating a local slope or cross a terminal control limit.
  function slope(id,params,key,base,range) {
    const x=key==="vg"?base.gate:base.drain;
    const sample=offset=>model(id,{...params,[key]:x+offset*step});
    const nearBranch=m=>m.overdrive<=0?"weak":m.pinched?"saturation":"linear";
    const sameBranch=m=>!base.lambda || nearBranch(base)===nearBranch(m);
    const plus=x+step<=range.max?sample(1):null;
    const minus=x-step>=range.min?sample(-1):null;
    let difference, peak, method="centered";
    if(plus && minus && sameBranch(plus) && sameBranch(minus)){
      difference=plus.current-minus.current;
      peak=Math.max(Math.abs(plus.current),Math.abs(minus.current));
    }else{
      const corner=base.lambda && base.drain!==0 &&
        (Math.abs(base.overdrive-Math.abs(base.drain))<1e-12 ||
         (Math.abs(base.overdrive)<1e-12 && key==="vg"));
      if(corner) return {value:null,method:"corner"};
      const direction=plus && sameBranch(plus)?1:-1;
      const a=direction>0?plus:minus;
      if(!a || !sameBranch(a) || x+2*direction*step<range.min || x+2*direction*step>range.max)
        return {value:null,method:"corner"};
      const b=sample(2*direction);
      if(!sameBranch(b)) return {value:null,method:"corner"};
      difference=direction*(4*(a.current-base.current)-(b.current-base.current));
      peak=Math.max(Math.abs(a.current),Math.abs(b.current),Math.abs(base.current));
      method=direction>0?"forward":"backward";
    }
    const belowPrecision=Math.abs(difference)<=32*Number.EPSILON*peak;
    return {value:belowPrecision?0:difference/(2*step),method};
  }

  function measure(id,params) {
    const fields=limits(id), m=model(id,params);
    const gate=slope(id,params,"vg",m,fields.vg), drain=slope(id,params,"vd",m,fields.vd);
    const ro=drain.value?1/drain.value:null;
    return {current:m.current,gm:gate.value,gds:drain.value,ro,
      idPerWidth:m.current/(m.dimensions.width*1e6),vt:m.vt,region:m.region,
      gmMethod:gate.method,gdsMethod:drain.method,junctionForward:m.junctionForward};
  }

  function controls(variables,fields,config) {
    const options=variables.map(key=>{
      const f=fields[key];
      return `<option value="${key}" ${key===config.variable?"selected":""}>${f.title} (${f.label})</option>`;
    });
    const field=fields[config.variable];
    const numeric=(key,label,lo,hi,increment)=>`<label>${label}<input data-tf-key="${key}" type="number" min="${lo}" max="${hi}" step="${increment}" value="${config[key]}"></label>`;
    return `<div class="tf-controls" role="group" aria-label="Curve family settings">
      <label>Step variable<select data-tf-key="variable">${options.join("")}</select></label>
      ${numeric("start",`Start (${field.unit})`,field.min,field.max,10**-field.digits)}
      ${numeric("stop",`Stop (${field.unit})`,field.min,field.max,10**-field.digits)}
      ${numeric("count","Curves",2,6,1)}
    </div>`;
  }

  function metrics(live) {
    const blocks=[
      ["gₘ","Transconductance",si(live.gm,"S",3)],
      ["gds","Output conductance",si(live.gds,"S",3)],
      ["rₒ","Small-signal output resistance",si(live.ro,"Ω",3)],
      ["ID / W","Drain current per unit channel width",si(live.idPerWidth,"A/µm",3)]
    ];
    const methods=[live.gmMethod,live.gdsMethod];
    const notes=[];
    if(methods.includes("corner")) notes.push("At a slope discontinuity in the CLM model, the affected derivative is undefined.");
    if(methods.some(v=>v==="forward" || v==="backward")) notes.push("A one-sided difference keeps the probe inside the bias range and model branch.");
    if(live.gds===0) notes.push("The drain slope is below numerical resolution, so rₒ has no finite readout.");
    if(live.junctionForward) notes.push("The body junction is forward biased. Values describe channel current only.");
    const cells=blocks.map(([symbol,title,value])=>`<div><dt title="${title}">${symbol}</dt><dd>${esc(value)}</dd></div>`);
    return `<dl class="tf-metrics" aria-label="Local small-signal parameters">${cells.join("")}</dl>`+
      (notes.length?`<p class="tf-note">${notes.join(" ")}</p>`:"");
  }

  function table(rows,field,axis,cursor,config,log) {
    const body=rows.map((row,index)=>{
      const swatch=`<svg class="tf-swatch" width="10" height="10" aria-hidden="true"><circle cx="5" cy="5" r="4" fill="${row.color}"/></svg>`;
      const label=`${fmt(row.value,Math.max(3,field.digits))} ${field.unit}`;
      const control=row.active?`<span class="tf-active">Live</span>`:
        `<button type="button" data-tf-apply="${index}" aria-label="Apply ${field.label} ${esc(label)}">Apply</button>`;
      return `<tr${row.active?' class="tf-live"':""}><th scope="row">${swatch} ${esc(label)}</th>`+
        `<td>${si(row.current,"A",3)}</td><td>${si(row.gm,"S",3)}</td><td>${si(row.gds,"S",3)}</td><td>${control}</td></tr>`;
    });
    const notes=["Slopes use signed drain current with 0.1 mV perturbations. Other terminal biases stay fixed."];
    if(log) notes.push("The log plot shows |ID|. The table preserves sign.");
    const stepped=rows.filter(r=>r.stepped);
    if(stepped.length<config.count) notes.push("Coincident bias levels share a single trace.");
    if(rows.some(r=>r.junctionForward))notes.push("Forward-biased body junctions can add current beyond the channel model.");
    if(rows.some(r=>r.gm==null || r.gds==null))notes.push("A dash marks an undefined slope at a model corner.");
    return `<div class="tf-table-wrap"><table class="tf-table"><caption>At ${axis.label} = ${fmt(cursor,4)} V</caption>
      <thead><tr><th scope="col">${field.label}</th><th scope="col">ID</th><th scope="col">gₘ</th><th scope="col">gds</th><th scope="col">Bias</th></tr></thead>
      <tbody>${body.join("")}</tbody></table></div><p class="tf-note">${notes.join(" ")}</p>`;
  }

  function build({id,plot,params,config:requested={},log=false,xmin,xmax}) {
    if(plot!=="output" && plot!=="transfer") throw new RangeError("Output or transfer plot required");
    const fields=limits(id),output=plot==="output";
    const axisKey=output?"vd":"vg", variables=output?["vg"]:["vb","temp","vd"];
    const config=sweepConfig(variables,fields,requested||{});
    const {variable:key,start,stop,count}=config, field=fields[key], axis=fields[axisKey];
    const base=model(id,params);
    const biases={vg:base.gate,vd:base.drain,vb:base.body,temp:base.temperature-273.15};
    const cursor=biases[axisKey], activeValue=biases[key];
    const left=Number.isFinite(xmin)?xmin:axis.min, right=Number.isFinite(xmax)?xmax:axis.max;
    const lo=Math.min(cursor,Math.max(axis.min,Math.min(left,right)));
    const hi=Math.max(cursor,Math.min(axis.max,Math.max(left,right)));
    if(!(hi>lo)) throw new RangeError("Curve family requires a nonzero horizontal span");
    const xValues=Array.from({length:101},(_,i)=>lo+(hi-lo)*i/100);
    if(xValues.every(x=>Math.abs(cursor-x)>1e-10)) xValues.push(cursor);
    xValues.sort((a,b)=>a-b);
    const levels=Array.from({length:count},(_,i)=>Number((start+(stop-start)*i/(count-1)).toFixed(field.digits)));
    const values=[...new Set(levels)];
    const distinct=values.filter(v=>Math.abs(v-activeValue)>1e-10);
    const logCurrent=!output && log;
    const rows=distinct.map((value,i)=>({key,value,active:false,stepped:true,color:colors[i],
      ...measure(id,{...params,[key]:value})}));
    const live={key,value:activeValue,active:true,stepped:distinct.length<values.length,
      color:green||"#087b62",...measure(id,params)};
    rows.push(live);
    const series=rows.map(row=>{
      const bias={...params,[key]:row.value};
      const points=xValues.map(x=>{
        const current=model(id,{...bias,[axisKey]:x}).current;
        return {x,y:(logCurrent?Math.abs(current):current)*1000,current};
      });
      const label=`${field.label} ${fmt(row.value,3)} ${field.unit}`;
      return {key,value:row.value,active:row.active,points,name:row.active?label+" · live":label,
        color:row.color,width:row.active?2.8:1.65};
    });
    const mark={x:cursor,y:(logCurrent?Math.abs(live.current):live.current)*1000};
    return {config,series,points:series[series.length-1].points,mark,xmin:lo,xmax:hi,log:logCurrent,
      live,rows,axisKey,controls:controls(variables,fields,config),metrics:metrics(live),
      table:table(rows,field,axis,cursor,config,logCurrent)};
  }

  root.TracerFamily=Object.freeze({build,measure,metrics});
})(typeof window==="undefined"?globalThis:window);
