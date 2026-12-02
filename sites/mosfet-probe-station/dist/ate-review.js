/* Blind instrument exercises use the same electrical samples as the ATE fixtures. */
(function (root) {
  "use strict";

  const fixtures = {
    threshold: "Constant-current threshold",
    ron: "Pulsed Kelvin on-resistance",
    diode: "Reverse conduction"
  };
  const paths = {
    surface: "Drain diffusion to source diffusion through a planar surface channel",
    vertical: "Backside drain to top source through the drift region and a trench channel",
    junction: "Top source/body contact to backside drain through the p-body–drift junction",
    reverse: "Top source to backside drain mainly through an enhanced trench channel"
  };
  const captures = [
    {fixture:"threshold", path:"surface", settings:{criterion:0.25, body:0, temp:25}},
    {fixture:"ron", path:"vertical", settings:{gate:8, load:8, pulse:100, temp:25}},
    {fixture:"diode", path:"junction", settings:{gate:0, load:8, temp:25}},
    {fixture:"diode", path:"reverse", settings:{gate:8, load:8, temp:25}}
  ];
  const mounts = new WeakMap();
  let serial = 0;

  function shuffledCaptures() {
    const deck = captures.slice();
    for (let i=deck.length-1; i>0; i--) {
      const j = Math.floor(Math.random()*(i+1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck.map(capture => ({
      capture, result:root.Measurements.run(capture.fixture, capture.settings),
      fixture:"", path:"", revealed:false, cursor:null
    }));
  }

  function forceText(capture, result) {
    const p = result.parameters;
    if (capture.fixture==="threshold") {
      const points = result.points;
      return "Hold VDS at +100 mV and VSB at "+p.body+" V. Sweep VGS from "+
        points[0].vg.toFixed(2)+" V to "+points[points.length-1].vg.toFixed(2)+
        " V at "+p.temp+" °C. Read VGS when ID reaches "+p.criterion+" mA.";
    }
    if (capture.fixture==="ron") {
      return "Hold VGS at +"+p.gate+" V. Pulse current into the drain from 0 to "+
        p.load+" A. Read VDS through separate sense leads at the end of each "+
        p.pulse+" µs pulse. Each pulse starts at "+p.temp+" °C.";
    }
    const bias = p.gate===0 ? "Tie the gate to the source." : "Hold VGS at +"+p.gate+" V.";
    return bias+" Force 0 to "+p.load+
      " A into the source and out of the drain. Read VSD at "+p.temp+" °C. The body is tied to the source.";
  }

  function explain(capture, result) {
    const point = result.points[result.pickIndex], p = result.parameters;
    if (capture.fixture==="threshold") {
      return "At "+result.readout+" the drain current reaches "+p.criterion+
        " mA. Electrons enter from the n+ source, move along the silicon surface beneath the gate, and reach the n+ drain. Conventional current runs from drain to source.";
    }
    if (capture.fixture==="ron") {
      return "At the end of the "+p.load+" A pulse the sense leads read "+
        root.StationCharts.si(point.vd,"V")+". Dividing by the forced current gives "+result.readout+
        ". Conventional current enters the backside drain, crosses the n-type drift region and the trench-sidewall channel, and leaves the top source.";
    }
    if (capture.path==="junction") {
      return "With the gate tied to the source, the source metal supplies conventional current to the p-body. Current crosses the forward-biased p-body/n-drift junction and reaches the backside drain. At "+
        p.load+" A the model gives VSD = "+result.readout+" and ID = −"+p.load+" A.";
    }
    return "The positive gate bias creates an inversion channel along the trench wall. Conventional current enters the n+ source, crosses that channel and the n-type drift region, and exits the backside drain. At "+
      p.load+" A the model assigns "+root.StationCharts.si(result.metrics.channelA,"A")+
      " to the channel and "+root.StationCharts.si(result.metrics.diodeA,"A")+" to the body diode.";
  }

  function mount(host, options = {}) {
    if (mounts.has(host)) mounts.get(host).destroy();
    const doc = host.ownerDocument;
    const C = root.StationCharts, U = root.ProbeUI, V = root.DeviceView;
    const esc = C.esc, prefix = "review-"+(++serial)+"-";
    const panel = doc.createElement("section");
    panel.className = "ate-review";
    panel.setAttribute("aria-label","Blind ATE exercise");
    host.replaceChildren(panel);
    let deck = shuffledCaptures(), index = 0, drag = null;
    const active = () => deck[index];
    const at = selector => panel.querySelector(selector);
    const controls = new AbortController();

    function drawChart() {
      const entry = active(), r = entry.result;
      const pos = entry.cursor ?? r.pickIndex, sample = r.points[pos];
      const field = at("[data-plot]");
      const focused = field.contains(doc.activeElement);
      const plot = C.plot({
        series:[{points:r.points}], mark:sample, log:r.displayScale==="log",
        xlabel:r.xLabel+" ("+r.unitX+")", ylabel:r.yLabel+" ("+r.unitY+")",
        aria:"Measured trace cursor. Use the arrow keys to move between samples."
      }).replace('class="plot-svg"','class="review-plot"').replaceAll("chartclip",prefix+"clip");
      field.innerHTML = plot;
      const reading = r.xLabel+" "+C.fmt(sample.x,3)+" "+r.unitX+" · "+
        r.yLabel+" "+C.fmt(sample.y,4)+" "+r.unitY;
      field.firstElementChild.setAttribute("aria-valuetext",reading);
      at("[data-reading]").textContent = reading;
      if (focused) field.firstElementChild.focus({preventScroll:true});
      if (entry.revealed) drawSilicon(entry,sample);
    }

    function drawSilicon(entry, point) {
      const r = entry.result, id = r.device;
      const params = {...U.defaults(id), vg:point.vg, vd:point.vd, vb:point.vb??0,
        temp:point.tj??r.parameters.temp};
      if (entry.capture.fixture==="threshold") params.width=2000;
      const model = {...U.model(id,params),current:point.id};
      if (Number.isFinite(point.diode)) model.diode=point.diode;
      if (Number.isFinite(point.channel)) model.channelCurrent=point.channel;
      const ctx = U.getContext(id,params,model,"current",{id});
      const scene = V.stage(id,ctx,{view:"section",layer:"current",running:false},{measurePoint:point});
      const out = at("[data-section]");
      // The review can share the page with a hidden regular instrument.
      const ids = new Set(Array.from(scene.html.matchAll(/\bid="([^"]+)"/g),m=>m[1]));
      out.innerHTML = scene.html
        .replace(/\bid="([^"]+)"/g,(_,key)=>'id="'+prefix+key+'"')
        .replace(/url\(#([^)]+)\)/g,(original,key)=>ids.has(key)?"url(#"+prefix+key+")":original);
      const svg = out.querySelector("svg.device-svg");
      svg.classList.replace("device-svg","review-silicon");
      svg.removeAttribute("tabindex");
      svg.setAttribute("role","img");
      svg.setAttribute("aria-label",U.names[id]+" at the trace cursor. Drain current "+C.si(point.id,"A")+".");
      V.motion(V.prepareFlows(out,scene.groups),0.45);
    }

    function render() {
      const entry = active(), capture = entry.capture, r = entry.result;
      const sel = (value,key) => value===key ? " selected" : "";
      const disabled = entry.revealed ? " disabled" : "";
      const reveal = entry.revealed ? `
        <section class="card" aria-label="Revealed silicon">
          ${U.header("Silicon at the cursor","layers")}
          <div data-section></div>
          <div class="s-context"><h3>${esc(fixtures[capture.fixture])}</h3>
            <p class="context-text">${esc(explain(capture,r))}</p></div>
        </section>` : "";
      const score = (label,correct,answer) => '<p><strong>'+label+
        (correct?' ✓</strong> ':'</strong> Correct answer · ')+esc(answer)+'</p>';
      panel.innerHTML = `
        <style>
          .ate-review .review-prompt {margin:0 0 12px;color:var(--dim);font-size:14px}
          .ate-review .review-form label,.ate-review .review-form legend {font-size:14px}
          .ate-review .review-fixture {display:grid;gap:6px;font-weight:600}
          .ate-review .selectbox {justify-self:start}
          .ate-review fieldset {border:0;margin:16px 0 12px;padding:0;min-width:0}
          .ate-review legend {padding:0;margin-bottom:7px;font-weight:600}
          .ate-review .review-option {display:flex;align-items:flex-start;gap:8px;padding:7px 0;line-height:1.35}
          .ate-review .review-option input {margin:3px 0 0;accent-color:var(--green)}
          .ate-review .review-actions {display:flex;flex-wrap:wrap;align-items:center;gap:8px}
          .ate-review .review-score p {margin:7px 0;line-height:1.4;font-size:14px}
          .ate-review .review-plot {display:block;width:100%;height:auto;touch-action:none;cursor:crosshair}
          .ate-review .review-silicon {display:block;width:100%;height:auto}
          .ate-review [data-reading] {font-family:var(--mono);font-size:13px}
          .ate-review .review-counter {white-space:nowrap}
          .ate-review button:disabled {opacity:.5;cursor:default}
        </style>
        <div class="instrument-grid">
          <div class="column left">
            <section class="card">
              ${U.header("Measured trace","curve",'<span class="small review-counter">Trace '+(index+1)+' of '+deck.length+'</span>')}
              <div class="context-body"><h3>Force and sense</h3><p class="context-text">${esc(forceText(capture,r))}</p></div>
              <div class="plotwrap" data-plot></div>
              <div class="plot-footer"><output data-reading></output><button type="button" class="softbtn" data-review="mark">Marked test point</button></div>
            </section>${reveal}
          </div>
          <div class="column right">
            <section class="card review-form">
              ${U.header("Identify the fixture","cross")}
              <div class="context-body">
                <label class="review-fixture">Measurement
                  <span class="selectbox"><select data-answer="fixture"${disabled}>
                    <option value="">Choose a measurement</option>${Object.entries(fixtures).map(([key,label])=>'<option value="'+key+'"'+sel(entry.fixture,key)+'>'+esc(label)+'</option>').join("")}
                  </select></span>
                </label>
                <fieldset${disabled}><legend>Conventional current path at the marked test point</legend>
                  ${Object.entries(paths).map(([key,label])=>'<label class="review-option"><input type="radio" name="'+prefix+'path" value="'+key+'" data-answer="path"'+(entry.path===key?' checked':'')+'><span>'+esc(label)+'</span></label>').join("")}
                </fieldset>
                ${entry.revealed?'<div class="review-score" tabindex="-1" role="status" aria-label="Prediction results">'+
                      score("Measurement",entry.fixture===capture.fixture,fixtures[capture.fixture])+
                      score("Path",entry.path===capture.path,paths[capture.path])+
                      '</div><button class="btn" type="button" data-review="repeat">Try this trace again</button>'
                    :'<button type="button" class="btn primary" data-review="reveal"'+(entry.fixture && entry.path?'':' disabled')+'>Reveal silicon and check</button>'}
              </div>
              <div class="card-footer review-actions">
                <button class="btn" data-review="prev" type="button"${index===0?' disabled':''}>Previous</button>
                <button class="btn" data-review="next" type="button">${index===deck.length-1?'New set':'Next trace'}</button>
                ${typeof options.onExit==="function"?'<button class="softbtn" data-review="exit" type="button">Back to ATE measurements</button>':''}
              </div>
            </section>
          </div>
        </div>`;
      drawChart();
    }

    function setPoint(pos) {
      const entry=active();
      pos=U.clamp(pos,0,entry.result.points.length-1);
      if (pos!==(entry.cursor??entry.result.pickIndex)) {entry.cursor=pos;drawChart();}
    }
    function pointAtPointer(evt) {
      const svg=at(".review-plot"), p=C.axisX(svg,evt);
      setPoint(C.closest(active().result.points,p));
    }
    function onChange(evt) {
      const key=evt.target.dataset.answer, entry=active();
      if ((key!=="fixture" && key!=="path") || entry.revealed) return;
      entry[key]=evt.target.value;
      at('[data-review="reveal"]').disabled=!(entry.fixture && entry.path);
    }
    function onClick(evt) {
      const action=evt.target.closest("[data-review]")?.dataset.review;
      if (!action) return;
      const entry=active();
      if (action==="exit") {options.onExit?.();return;}
      if (action==="mark") {setPoint(entry.result.pickIndex);return;}
      if (action==="reveal") {
        if (!entry.fixture || !entry.path) return;
        entry.revealed=true;
        entry.cursor=entry.result.pickIndex;
      } else if (action==="repeat") {
        Object.assign(entry,{fixture:"",path:"",revealed:false,cursor:null});
      } else if (action==="prev") {
        index=Math.max(0,index-1);
      } else if (action==="next") {
        if (index===deck.length-1) {deck=shuffledCaptures();index=0;}
        else index++;
      } else return;
      render();
      const focus=action==="reveal"?at(".review-score"):at(".review-plot");
      focus.focus({preventScroll:true});
    }
    function onKey(evt) {
      if (!evt.target.matches(".review-plot")) return;
      const entry=active(), pos=entry.cursor??entry.result.pickIndex, step=evt.shiftKey?10:1;
      const positions={ArrowLeft:pos-step,ArrowDown:pos-step,ArrowRight:pos+step,ArrowUp:pos+step,
        Home:0,End:entry.result.points.length-1};
      if (!Object.hasOwn(positions,evt.key)) return;
      evt.preventDefault();evt.stopPropagation();setPoint(positions[evt.key]);
    }
    const listen=(event,handler)=>panel.addEventListener(event,handler,{signal:controls.signal});
    listen("click",onClick);
    listen("change",onChange);
    listen("keydown",onKey);
    listen("pointerdown",evt=>{
      if (evt.button!==0 || !evt.target.closest(".review-plot")) return;
      drag=evt.pointerId;
      at("[data-plot]").setPointerCapture(evt.pointerId);
      at(".review-plot").focus({preventScroll:true});
      evt.preventDefault();pointAtPointer(evt);
    });
    listen("pointermove",evt=>{if(evt.pointerId===drag)pointAtPointer(evt);});
    const endDrag=()=>{drag=null;};
    listen("pointercancel",endDrag);listen("pointerup",endDrag);listen("lostpointercapture",endDrag);
    const controller = {destroy(){
      controls.abort();panel.remove();
      if (mounts.get(host)===controller) mounts.delete(host);
    }};
    mounts.set(host,controller);render();
    return controller;
  }
  root.AteReview=Object.freeze({mount});
})(typeof window==="undefined"?globalThis:window);
