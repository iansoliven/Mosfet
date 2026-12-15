(function records(root){
  "use strict";
  const {btn}=ProbeUI, {esc}=StationCharts;
  const entries=[];
  const limits=new Map();
  // Keep the native result in its measurement unit. Limit decisions always
  // use the unrounded extraction, including when the plot cursor is elsewhere.
  const definitions={
    threshold:["gateV","V",1], ron:["resistanceOhm","mΩ",1e3],
    leakage:["leakageA","nA",1e9], diode:["vsdV","V",1],
    gatecharge:["totalC","nC",1e9], recovery:["terminalC","nC",1e9]
  };
  const display=v=>v==null?"—":Number(v.toPrecision(7)).toString();
  function extraction(run) {
    const [key,unit,scale]=definitions[run.id], value=run.metrics[key]*scale;
    const bounds=limits.get(run.id)||{min:null,max:null};
    let status="Recorded";
    if(!Number.isFinite(value))status="No result";
    else if(bounds.min!=null&&bounds.max!=null&&bounds.min>bounds.max)status="Check limits";
    else if(bounds.min!=null||bounds.max!=null){
      const low=bounds.min!=null&&value<bounds.min;
      const high=bounds.max!=null&&value>bounds.max;
      status=low||high?"Fail":"Pass";
    }
    return {test:run.id,label:run.label,params:{...run.parameters},conditions:run.conditions,
            value,unit,...bounds,status};
  }
  function panel(st) {
    const run=st.ateCache.run, host=document.getElementById("log-panel");
    const result=extraction(run);
    if(host.dataset.key!==run.id){
      host.dataset.key=run.id;
      host.innerHTML=`<div class="record-heading"><span>Extraction limits <small>(${result.unit})</small></span>
        <span id="record-value"></span>
        <button type="button" class="softbtn" data-act="view-log">Results log <b id="record-count"></b></button></div>
        <div class="record-fields">
          <label>Low<input type="number" step="any" placeholder="Open" value="${result.min??""}" data-limit="min"></label>
          <label>High<input type="number" step="any" placeholder="Open" value="${result.max??""}" data-limit="max"></label>
          <output id="record-status" aria-live="polite"></output>
          ${btn("Log result","log-result","add","btn primary")}
        </div>
        <p class="footnote">Limits are optional and inclusive. The log uses the full-precision extraction at the specified test point.</p>`;
    }
    const output=host.querySelector("output"), add=host.querySelector("[data-act=log-result]");
    const reading=host.querySelector("#record-value");
    reading.textContent=`${display(result.value)} ${result.unit}`;
    reading.title=`${result.value} ${result.unit}`;
    host.querySelector("#record-count").textContent=String(entries.length);
    const invalid=[...host.querySelectorAll("input")].some(input=>input.validity.badInput);
    const status=invalid?"Check limits":result.status;
    output.textContent=status==="Recorded"?"No limits":status;
    output.dataset.result=status;
    add.disabled=status==="Check limits"||status==="No result";
    add.title=`${display(result.value)} ${result.unit}`;
  }
  function changeLimit(st,input){
    const key=st.test;
    const bound=limits.get(key)||{min:null,max:null};
    bound[input.dataset.limit]=Number.isFinite(input.valueAsNumber)?input.valueAsNumber:null;
    limits.set(key,bound);
    panel(st);
  }
  function capture(st){
    const row=extraction(st.ateCache.run);
    if(!["Pass","Fail","Recorded"].includes(row.status))return;
    entries.push(row);
    panel(st);
    return row;
  }
  function restore(index) {
    const row=entries[index];
    if(!row)return;
    limits.set(row.test,{min:row.min,max:row.max});
    return {test:row.test,params:{...row.params}};
  }
  function logDialog(){
    const dialog=document.getElementById("record-book");
    const lines=entries.map((item,index)=>`<tr><td>${index+1}</td><th scope="row">${esc(item.label)}<small>${esc(item.conditions)}</small></th>
      <td>${display(item.value)} ${item.unit}</td><td>${display(item.min)}</td><td>${display(item.max)}</td>
      <td><span data-result="${item.status}">${item.status==="Recorded"?"No limits":item.status}</span></td>
      <td>${btn("Recall","recall-entry",null,"softbtn",`data-index="${index}" aria-label="Recall row ${index+1}"`)}</td></tr>`).reverse().join("");
    dialog.innerHTML=`<div class="dialog-head"><h2 id="record-title">ATE results log</h2>${btn("","close-log","times","square",'aria-label="Close results log"')}</div>
      <div class="record-body">
      ${entries.length?`<div class="record-heading"><p>${entries.length} logged · ${entries.filter(r=>r.status==="Pass").length} passed · ${entries.filter(r=>r.status==="Fail").length} failed</p>${btn("Save log CSV","export-log","download","btn primary")}</div>
        <div class="record-table"><table><thead><tr><th>Run</th><th>Test and conditions</th><th>Result</th><th>Low</th><th>High</th><th>Decision</th><th></th></tr></thead><tbody>${lines}</tbody></table></div>
        <p class="footnote">Recall restores the fixture, forces and limits. Export the log before closing or reloading the page.</p>`:
        `<p>Set the force conditions on a measurement and select <strong>Log result</strong> to capture its extraction here.</p>`}</div>`;
    dialog.showModal();
  }
  function logRows(){
    return [["run","test","value","unit","low_limit","high_limit","decision","conditions","setup"],
      ...entries.map((item,i)=>[i+1,item.label,item.value,item.unit,item.min,item.max,
        item.status==="Recorded"?"No limits":item.status,item.conditions,JSON.stringify(item.params)])];
  }
  function plotRows(st) {
    const d=st.plotData, setup={...st.s};
    const header=["device","plot","trace","x_axis","x","y_axis","y","signed_ID_A","parameters"];
    const rows=[header];
    for(const chart of [d,d.currentPlot].filter(Boolean))for(const line of chart.series){
      const params={...(line.params||setup)};
      if(line.key!=null&&Number.isFinite(line.value))params[line.key]=line.value;
      if(d.kind==="profile")Object.assign(params,{probe:st.probes[st.probeKey],cut:st.cut,metric:st.metric});
      const config=JSON.stringify(params);
      for(const point of line.points)rows.push([st.device,d.kind,line.name,chart.xlabel,point.x,
        chart.ylabel,point.y,point.current,config]);
    }
    return rows;
  }
  function scopeRows(st) {
    const {values,win}=st.scopeCache;
    const traces=st.channels.filter(c=>SwitchBench.availableTraces[st.fixture].includes(c));
    const axes=traces.map(key=>key+"_"+SwitchBench.traces[key].unit);
    const times=new Set(values.map(v=>v.time));
    const powerLine=st.scopeCache.lines.find(line=>line.key==="power");
    if(powerLine)for(const pt of powerLine.points)times.add(pt.x);
    for(const t of [st.time,st.dualTime?st.timeB:null])if(t!==null&&t>=win.start&&t<=win.end)times.add(t);
    const rows=[["fixture","power_cell","time_s","cursor","cycle","state",...axes,
      "window","cursor_A_s","cursor_B_s","net_J","absorbed_J","returned_J","mean_W","conditions"]];
    const integration=st.dualTime?SwitchEnergy.measure(st.fixture,st.sw,st.time,st.timeB):null;
    const window=integration?(st.energyEdge?.which||"manual"):"";
    const setup=[window,st.time,st.dualTime?st.timeB:null,integration?.net,integration?.absorbed,
      integration?.returned,integration?.average,JSON.stringify(st.sw)];
    for(const time of [...times].sort((a,b)=>a-b)){
      const p=SwitchBench.sample(st.fixture,time,st.sw);
      const cursor=(time===st.time?"A":"")+(st.dualTime&&time===st.timeB?"B":"");
      const values=traces.map(k=>p[k]);
      rows.push([st.fixture,st.sw.device,time,cursor,p.cycle,p.state,...values,...setup]);
    }
    return rows;
  }
  function ateRows(st) {
    const r=st.ateCache.run, result=extraction(r);
    const fields={vg:"VGS_V",vd:"VDS_V",vb:"VBS_V",id:"ID_A",t:"time_s",r:"RDS_ohm",
      tj:"Tj_C",forceLeadV:"force_lead_V",junctionA:"junction_A",surfaceA:"surface_A",
      diode:"diode_A",channel:"channel_A",qg:"QG_C",ig:"IG_A",carrierSD:"carrier_ISD_A",
      capacitiveSD:"capacitive_ISD_A",reverseC:"reverse_C"};
    const keys=Object.keys(fields).filter(k=>r.points.some(p=>Number.isFinite(p[k])));
    const header=["test",`${r.xLabel} (${r.unitX})`,`${r.yLabel} (${r.unitY})`,...keys.map(k=>fields[k]),
      "result_name","result","result_unit","low_limit","high_limit","decision","is_default_cursor","conditions","setup"];
    const pars=JSON.stringify(r.parameters), initial=MeasurementInspector.defaultIndex(r);
    return [header,...r.points.map((p,i)=>[r.id,p.x,p.y,...keys.map(k=>p[k]),r.label,result.value,
      result.unit,result.min,result.max,result.status==="Recorded"?"No limits":result.status,
      Number(i===initial),r.conditions,pars])];
  }
  function cell(value){
    if(value==null||typeof value==="number"&&!Number.isFinite(value))return "";
    return typeof value==="number"?String(value):'"'+String(value).replaceAll('"','""')+'"';
  }
  function download(st,log=false){
    const rows=log?logRows():st.tab==="station"?plotRows(st):st.tab==="ate"?ateRows(st):scopeRows(st);
    const csv=rows.map(r=>r.map(cell).join(",")).join("\r\n")+"\r\n";
    const name=log?"ate-log":st.tab==="station"?st.device+"-"+st.plot:st.tab==="ate"?"ate-"+st.test:"scope-"+st.fixture;
    const link=document.createElement("a");
    link.download="MOSFET-"+name+".csv";
    link.href=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));
    document.body.appendChild(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),3000);
    return rows.length-1;
  }
  root.LabRecords={panel,changeLimit,capture,restore,logDialog,download};
})(window);
