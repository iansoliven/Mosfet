(function biasPlayer(root) {
  "use strict";
  const {btn,select,ico,clamp,isPower} = ProbeUI;
  const {fmt,si} = StationCharts;
  const axes = {
    nmos:["vd","vg","vb"], pmos:["vd","vg","vb"], moscap:["vg"],
    cmos:["input"], bcd:["temp"]
  };
  function spec(state) {
    const {device:id,s}=state;
    if(id==="cmos" && state.plot==="transient")return null;
    const power=isPower(id), pol=id==="pmos"?-1:1;
    const choices=axes[id]||["vd","vg"];
    const key=choices.includes(state.sweepAxis)?state.sweepAxis:choices[0];
    const labels={vg:id==="moscap"?"VG":"VGS",vd:"VDS",vb:"VBS",input:"VIN",temp:"TJ"};
    const options=Object.fromEntries(choices.map(k=>[k,labels[k]]));
    const ranges={
      vg:id==="moscap"?[-3,4]:[0,power?10:4*pol],
      vd: [0,power?6:3*pol], vb:[0,-2*pol], input:[0,s.supply], temp:[-40,180]
    };
    const [start,stop]=ranges[key];
    const unit=key==="temp"?"°C":"V";
    const plot={vg:id==="moscap"?"cv":"transfer",vd:"output",vb:"transfer",input:"transfer",temp:"temperature"}[key];
    return {key,options,start,stop,unit,plot};
  }

  function bar(state) {
    const a=spec(state);
    if(!a)return "";
    const chooser=Object.keys(a.options).length>1?select("sweepAxis",a.options,a.key,"Quantity to sweep"):`<span class="fixed-axis">${a.options[a.key]}</span>`;
    return `<div class="sweep" id="bias-sweep">
      ${btn("Sweep","sweep-play","play","btn sweep-start",'aria-label="Run bias sweep"')}
      ${chooser}
      <div class="sweep-track">
        <button type="button" data-act="sweep-first" title="Set the start bias">${fmt(a.start)} ${a.unit}</button>
        <div class="sweep-rail">
          <input type="range" aria-label="Sweep position" id="sweep-position" min="0" max="1000" step="1">
          <i id="sweep-event" hidden></i>
        </div>
        <button type="button" data-act="sweep-last" title="Set the end bias">${fmt(a.stop)} ${a.unit}</button>
      </div>
      <button class="sweep-target" type="button" data-act="sweep-target" hidden></button>
      <button class="square" data-act="sweep-loop" title="Repeat sweep in both directions" aria-label="Repeat sweep in both directions" aria-pressed="${state.sweepLoop}">${ico("repeat")}</button>
    </div>`;
  }

  // A gate or drain landmark is evaluated with the swept terminal at its
  // reference end. A previous reverse-drain bias must not move the knee.
  function landmark(st,a) {
    const id=st.device, s=st.s;
    if(a.key==="temp")return {value:s.trip,label:"Trip"};
    if(a.key==="input")return {value:s.supply/2,label:"Midrail"};
    if(a.key==="vb")return {value:(a.start+a.stop)/2,label:"Midpoint"};
    const m=ProbeUI.model(id,{...s,[a.key]:0});
    if(a.key==="vg")return {value:m.vt,label:"Threshold"};
    if(m.overdrive<=0)return null;
    return {value:m.vdsat,label:"Knee"};
  }
  function update(st) {
    const el=document.getElementById("bias-sweep");
    if(!el)return;
    const a=spec(st), vol=st.s[a.key], span=a.stop-a.start, fraction=(vol-a.start)/span;
    const play=el.querySelector("[data-act=sweep-play]");
    const label=st.sweeping?"Pause":st.sweepPaused?"Resume":"Sweep";
    if(play.dataset.label!==label){
      play.dataset.label=label;
      play.innerHTML=ico(st.sweeping?"pause":"play")+label;
      play.setAttribute("aria-label",label==="Sweep"?"Run bias sweep":label+" bias sweep");
    }
    const slider=document.getElementById("sweep-position");
    slider.value=Math.round(clamp(fraction,0,1)*1000);
    slider.style.setProperty("--pct",slider.value/10+"%");
    slider.setAttribute("aria-valuetext",`${a.options[a.key]} ${fmt(vol,3)} ${a.unit}`);
    const hit=landmark(st,a), mark=hit?(hit.value-a.start)/span:NaN;
    const button=el.querySelector("[data-act=sweep-target]"), tick=document.getElementById("sweep-event");
    const inRange=mark>0&&mark<=1;
    tick.hidden=button.hidden=!inRange;
    if(inRange){
      tick.style.left=100*mark+"%";
      button.textContent=`${hit.label} ${fmt(hit.value,2)} ${a.unit}`;
      button.title="Jump to this operating point";
    }
    el.querySelector("[data-act=sweep-loop]").setAttribute("aria-pressed",String(st.sweepLoop));
  }
  function setPosition(st,fraction){
    const a=spec(st);
    st.s[a.key]=Number((a.start+(a.stop-a.start)*clamp(fraction,0,1)).toFixed(5));
  }
  function halt(st,canResume=false) {
    st.sweeping=false;st.sweepPaused=canResume;
    if(!canResume)st.sweepDirection=1;
  }
  function start(st) {
    const a=spec(st);
    const fraction=(st.s[a.key]-a.start)/(a.stop-a.start);
    if(!st.sweepPaused || fraction<0 || fraction>1){
      st.sweepDirection=1;
      setPosition(st,0);
    }
    st.sweepPaused=false;st.sweeping=true;st.sweepElapsed=0;
    st.plot=a.plot;
  }
  function tick(st,elapsed) {
    st.sweepElapsed+=elapsed;
    if(st.sweepElapsed<.055)return false;
    const a=spec(st);
    const progress=(st.s[a.key]-a.start)/(a.stop-a.start);
    const next=progress+st.sweepDirection*st.sweepElapsed*st.speed/6;
    st.sweepElapsed=0;
    setPosition(st,next);
    if(next>=1||next<=0){
      if(st.sweepLoop)st.sweepDirection*=-1;
      else halt(st);
    }
    return true;
  }
  function describe(id,s,m){
    if(id==="cmos")return s.time==null?"Sweep the common gate to follow the transition between supply rails.":"Both traces follow the same input edge. Probe either plot to hold time.";
    if(id==="bcd")return m.permit?`The driver is enabled. The thermal trip is set to ${fmt(s.trip)} °C.`:
      s.enable?"The sensor has tripped. The gate driver holds the power stage off.":"The enable input is low. The driver holds the power stage off.";
    if(id==="moscap")return `Gate-to-body bias is ${fmt(s.vg-s.vb,3)} V. Surface potential relative to bulk is ${si(m.surfaceBend,"V")}.`;
    if(isPower(id))return m.region==="Body diode"?"The source and body share a contact. The body diode carries reverse current.":
      m.region==="Reverse channel"?"Gate overdrive lets the reverse channel share current with the body diode.":
      `The body follows the source. ${m.blocking?"The drift region supports the drain voltage.":"Select a cell contact to follow its circuit connection."}`;
    if(m.junctionForward)return "A body junction is forward biased. The readout includes only channel current.";
    if(m.mode==="weak")return "Below threshold, a log transfer curve reveals the diffusion current.";
    if(Math.abs(s.vd)<1e-9)return "Both contacts are at the same potential. The inversion layer is uniform and net drain current is zero.";
    const forward=s.vd*m.polarity>0;
    const collecting=forward?"drain":"source", injecting=forward?"source":"drain";
    const carriers=id==="nmos"?"Electrons":"Holes";
    if(m.pinched){
      if(m.pinch<.001)return `Pinch-off begins at the ${collecting} as the local gate overdrive reaches zero. ${carriers} still flow.`;
      return `Pinch-off moves toward the ${injecting}. ${carriers} cross the amber high-field region to reach the ${collecting}.`;
    }
    const ratio=forward?m.qdr/m.qsrc:m.qsrc/m.qdr;
    return `The ${collecting}-end charge is ${fmt(100*ratio,1)}% of the ${injecting}-end charge. Increase |VDS| to see the channel taper.`;
  }
  root.BiasSweep={spec,bar,update,landmark,setPosition,halt,start,tick,describe};
})(window);
