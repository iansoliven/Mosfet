/* ATE fixtures. Traces use display-axis units. Terminal voltages, currents, times
   and charges on every sample are in V, A, s and C; positive ID enters drain. */
(function (root) {
  "use strict";

  const datasheet = {
    title: "Nexperia · Understanding power MOSFET data sheet parameters",
    url: "https://assets.nexperia.com/documents/application-note/AN11158.pdf"
  };
  const recoveryRef = {
    title: "Nexperia · Half-bridge MOSFET switching and its impact on EMC",
    url: "https://assets.nexperia.com/documents/application-note/AN90011.pdf"
  };
  const thermalVoltagePerK = 8.617333262e-5;

  function control(key, label, unit, min, max, step, value) {
    return {key, label, unit, min, max, step, value};
  }
  const temperature = control("temp", "Junction temperature", "°C", -40, 125, 5, 25);
  const gate = control("gate", "Gate drive", "V", 4, 12, 0.25, 8);
  const load = control("load", "Test current", "A", 0.5, 20, 0.5, 8);
  const bus = control("bus", "Drain supply", "V", 5, 40, 1, 24);
  const lessons = [
    {id: "threshold", name: "Threshold voltage", short: "Constant-current extraction",
      force: "Hold VDS at 100 mV. Sweep VGS with a gate SMU. A separate body supply sets VSB.",
      measure: "Find the gate voltage where the drain current crosses the selected criterion.",
      inspect: "Compare inversion charge at the source end with the drain-current crossing.",
      controls: [control("criterion", "Drain-current criterion", "mA", 0.05, 2, 0.05, 0.25),
        control("body", "Reverse body bias, VSB", "V", 0, 2, 0.1, 0), temperature]},
    {id: "ron", name: "On-resistance", short: "Pulsed Kelvin resistance",
      force: "Force a fixed gate voltage and a sequence of drain-current pulses. Allow the DUT to cool between pulses.",
      measure: "Sense VDS at the device at the end of each pulse, then divide by the forced current.",
      inspect: "Inspect channel and drift resistance. A longer pulse allows junction temperature to rise.",
      controls: [gate, load, control("pulse", "Pulse width", "µs", 10, 1000, 10, 100),
        {...temperature, label: "Starting junction temperature"}]},
    {id: "leakage", name: "Off-state leakage", short: "Blocking drain sweep",
      force: "Short gate and body to source. Sweep drain voltage after the device reaches the selected temperature.",
      measure: "Read settled drain current below avalanche. A guarded SMU measures the reverse leakage.",
      inspect: "Inspect depletion at the reverse-biased p-body to drift junction.",
      controls: [bus, temperature]},
    {id: "diode", name: "Body-diode drop", short: "Third-quadrant conduction",
      force: "Drive conventional current from source into drain. Start with the gate shorted to source.",
      measure: "Read positive VSD and negative ID. Raise VGS to share current with the reverse channel.",
      inspect: "Follow forward current through the body–drift junction and then along the enhanced channel.",
      controls: [load, control("gate", "Gate bias", "V", 0, 10, 0.25, 0), temperature]},
    {id: "gatecharge", name: "Gate charge", short: "Forced gate current",
      force: "Force a constant gate current into a discharged gate while a clamped inductive fixture sets load and drain supply.",
      measure: "Integrate IG over time. Use the falling drain-voltage interval to identify the gate–drain charge.",
      inspect: "Inspect gate coupling to the drain during the Miller interval.",
      controls: [gate, load, bus, control("gateCurrent", "Forced gate current", "mA", 0.5, 10, 0.5, 2)]},
    {id: "recovery", name: "Reverse recovery", short: "Diode commutation",
      force: "Forward-bias the low-side DUT body diode at the set current. The companion high-side switch commutates it at the selected slew.",
      measure: "Integrate reverse terminal current from the diode current zero crossing through the end of the modeled tail.",
      inspect: "Compare reverse charge from stored carriers with displacement current from the changing drain voltage.",
      controls: [load, bus, control("slew", "Commutation slew", "A/µs", 25, 400, 5, 100), temperature]}
  ];
  const byId = Object.fromEntries(lessons.map(item => [item.id, item]));

  function clamp(value, low, high) {
    return Math.min(high, Math.max(low, value));
  }
  function num(value, fallback) {
    if (value == null || value === "") return fallback;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  function fixed(value, digits) {
    return Number(value.toFixed(digits)).toString();
  }
  function microamp(value) {
    if (value < 1) return fixed(value * 1000, 2) + " nA";
    return fixed(value, value < 100 ? 2 : 1) + " µA";
  }
  function settingsFor(lesson, raw) {
    const values = {};
    for (const c of lesson.controls) values[c.key] = clamp(num(raw[c.key], c.value), c.min, c.max);
    if (lesson.id === "threshold") values.drainConnection = raw.drainConnection === "tied" ? "tied" : "fixed";
    values.temp ??= 25;
    values.device = lesson.id === "threshold" ? "nmos" : "trench";
    return values;
  }
  // Insert physical landmarks as actual samples so cursor results remain exact
  // when the UI chooses the nearest point, including current-threshold crossings.
  function axis(low, high, count, extra = []) {
    const values = Array.from({length: count}, (_, i) => low + (high - low) * i / (count - 1));
    for (const x of extra) {
      if (Number.isFinite(x) && x >= low && x <= high) values.push(x);
    }
    values.sort((a, b) => a - b);
    const tolerance = (high - low) * 1e-10;
    return values.filter((v, i) => i === 0 || v - values[i - 1] > tolerance);
  }
  function closest(points, target) {
    return points.reduce((best, point, i) =>
      Math.abs(point.x - target) < Math.abs(points[best].x - target) ? i : best, 0);
  }
  function bisect(lo, hi, f) {
    for (let i = 0; i < 48; i++) {
      const midpoint = 0.5 * (lo + hi);
      if (f(midpoint) > 0) hi = midpoint;
      else lo = midpoint;
    }
    return 0.5 * (lo + hi);
  }

  function finiteGateModel(vg, temp) {
    const vt = 2.05 - 0.003 * (temp - 25);
    const u = (temp + 273.15) / 298.15;
    const a = (vg - vt) / 0.075;
    const overdrive = 0.075 * (a > 40 ? a : Math.log1p(Math.exp(a)));
    return {vt, rChannel: 0.029 * Math.pow(u, 1.55) / Math.max(overdrive, 1e-12),
      rSeries: (0.0084 * Math.pow(u, 1.45) + 0.0012 * Math.pow(u, 1.1))};
  }
  function onResistance(vg, temp, p) {
    // Extend the common strong-inversion resistance smoothly into small
    // conductance so the diode-sharing sweep can cross threshold.
    const sw = root.SwitchBench;
    if (sw && typeof sw.onResistance === "function" && typeof sw.landmarks === "function") {
      const settings = {...p, gate:vg, temp};
      const vt = sw.landmarks(settings).vt;
      const scaled = (vg-vt)/0.075;
      const effective = 0.075*(scaled > 40 ? scaled : Math.log1p(Math.exp(scaled)));
      const r = sw.onResistance(vt+Math.max(effective,1e-12), settings);
      if (Number.isFinite(r) && r > 0) return r;
    }
    const model = finiteGateModel(vg, temp);
    return model.rChannel + model.rSeries;
  }

  function transfer(vg, p) {
    const vd = p.drainConnection === "tied" ? vg : 0.1;
    const s = {vg, vd, vb:-p.body, temp:p.temp, length:2, tox:12, doping:16.5, width:2000};
    if (root.MosPhysics && typeof root.MosPhysics.model === "function") {
      const m = root.MosPhysics.model("nmos", s);
      return {id:m.current, vt:m.vt};
    }
    // Equivalent continuous weak-to-strong-inversion fallback for stand-alone use.
    const T = p.temp + 273.15;
    const kT = thermalVoltagePerK * T;
    const vt = 1.0 - 0.00165 * (p.temp-25) + 0.42*(Math.sqrt(0.76+p.body)-Math.sqrt(0.76));
    const nUt = 1.35 * kT;
    const beta = 0.119 * Math.pow(298.15/T, 1.5);
    const soft = arg => arg > 40 ? arg : Math.log1p(Math.exp(arg));
    const source = soft((vg-vt)/(2*nUt)), drain = soft((vg-vt-vd)/(2*nUt));
    return {id: 2*nUt*nUt*beta*(source*source-drain*drain), vt};
  }
  function threshold(p) {
    const target = p.criterion * 1e-3;
    const tied = p.drainConnection === "tied";
    const v = bisect(tied ? 0 : -1, 5, x => transfer(x,p).id-target);
    const points = axis(Math.max(tied ? 0 : -0.5, v-0.48), v+0.56, 95, [v]).map(x => {
      const m = transfer(x,p);
      return {x, y:m.id*1000, vg:x, vd:tied ? x : 0.1, id:m.id, vb:-p.body,
        caption:"ID = " + fixed(m.id*1e3,4) + " mA at VGS = " + fixed(x,3) + " V"};
    });
    const vt = transfer(v,p).vt;
    return {title:"Constant-current threshold extraction", xLabel:"Gate–source voltage",unitX:"V",
      yLabel:"Drain current",unitY:"mA",points,pickIndex:closest(points,v),displayScale:"log",
      label:"VGS at the test current",readout:fixed(v,3)+" V",
      explanation:"The " + fixed(p.criterion,2) + " mA criterion intersects the transfer curve at " +
        fixed(v,3) + " V. The charge model gives a threshold parameter of " + fixed(vt,3) +
        " V. Changing the extraction current changes the reported voltage.",
      highlight:"Source-end inversion layer",regionKey:"channel",device:"nmos",
      force:tied ? "Tie gate and drain at the DUT. Sweep the common node against the grounded source and measure its current. A separate body supply sets VSB. This DC fixture assumes negligible gate leakage." :
        "Hold VDS at 100 mV. Sweep VGS with a gate SMU. A separate body supply sets VSB.",
      conditions:"Planar NMOS · W/L = 2000/2 µm · "+(tied ? "VG = VD" : "VDS 100 mV")+" · VSB " + fixed(p.body,1) +
        " V · Tj " + p.temp + " °C",metrics:{gateV:v,criterionA:target,modelVt:vt}};
  }

  function pulseEndpoint(current, p) {
    const t = p.pulse * 1e-6;
    // Each branch is a term in a two-pole transient thermal impedance.
    let fast = 0, slow = 0, r = onResistance(p.gate,p.temp,p);
    const slices = 36, fastStep = -Math.expm1(-t / (slices*0.00045));
    const slowStep = -Math.expm1(-t / (slices*0.018));
    for (let k = 0; k < slices; k++) {
      const watts = current*current*r;
      fast += (1.5*watts-fast)*fastStep;
      slow += (1.9*watts-slow)*slowStep;
      r = onResistance(p.gate,p.temp+fast+slow,p);
    }
    return {r,tj:p.temp+fast+slow,v:current*r};
  }
  function ron(p) {
    const points = axis(0,p.load,71).map(x => {
      const end = pulseEndpoint(x,p);
      return {x,y:end.v*1e3,vg:p.gate,vd:end.v,id:x,tj:end.tj,r:end.r,t:p.pulse*1e-6,
        forceLeadV:end.v+x*0.005,
        caption:"Kelvin VDS " + fixed(end.v*1000,2) + " mV · Tj " + fixed(end.tj,2) + " °C"};
    });
    const last = points[points.length-1], resistance = last.r*1e3;
    return {title:"Kelvin voltage versus pulse current",xLabel:"Forced drain current",unitX:"A",
      yLabel:"Sensed drain–source voltage",unitY:"mV",points,pickIndex:points.length-1,
      label:"Pulsed RDS(on)",readout:fixed(resistance,2)+" mΩ",
      explanation:"At " + fixed(p.load,1) + " A, the Kelvin sense reads " + fixed(last.y,2) +
        " mV. Junction temperature reaches " + fixed(last.tj,2) +
        " °C in this two-pole thermal example. Including the illustrative 5 mΩ force path would add " +
        fixed(p.load*5,2) + " mV.",
      highlight:"Enhanced channel and drift layer",regionKey:"drift",device:"trench",
      conditions:"Four-wire fixture · gate " + fixed(p.gate,2) + " V · " + p.pulse + " µs pulses · starts at " +
        p.temp + " °C",metrics:{resistanceOhm:last.r,junctionC:last.tj,kelvinV:last.vd}};
  }

  function leakage(p) {
    const T = p.temp + 273.15;
    const niRatio = Math.pow(T/298.15,1.5) *
      Math.exp((1.12/(2*thermalVoltagePerK))*(1/298.15-1/T));
    const points = axis(0,p.bus,91).map(x => {
      const junction = 8.2e-9 * niRatio * Math.sqrt((0.75+x)/0.75) *
        -Math.expm1(-x/(thermalVoltagePerK*T));
      const surface = 0.19e-9 * x * Math.pow(1.3,(p.temp-25)/35);
      const id = junction+surface;
      return {x,y:id*1e6,vg:0,vd:x,id,junctionA:junction,surfaceA:surface,
        caption:"IDSS " + microamp(id*1e6) + " at VDS = " + fixed(x,2) + " V"};
    });
    const last = points[points.length-1];
    return {title:"Off-state drain sweep",xLabel:"Blocking drain voltage",unitX:"V",
      yLabel:"Drain leakage",unitY:"µA",points,pickIndex:points.length-1,
      label:"IDSS at drain bias",readout:microamp(last.y),
      explanation:"The model sums junction-generation current and a small surface term. Depletion width grows with reverse bias, and the temperature-dependent carrier concentration drives the leakage increase.",
      highlight:"Reverse-biased body–drift junction",regionKey:"junction",device:"trench",
      conditions:"VGS 0 V · body strapped to source · drain " + p.bus + " V · Tj " + p.temp +
        " °C · below avalanche",metrics:{leakageA:last.id,drainV:p.bus}};
  }

  function junctionDrop(current,temp) {
    const T = temp+273.15;
    const ideality = 1.34;
    const saturation = 3e-8 * Math.pow(T/298.15, 2.4) *
      Math.exp(1.12/(ideality*thermalVoltagePerK)*(1/298.15-1/T));
    return ideality*thermalVoltagePerK*T*Math.log1p(current/saturation) +
      current*0.0032*Math.pow(T/298.15,1.35);
  }
  function diode(p) {
    const conductance = 1/onResistance(p.gate,p.temp,p);
    const points = axis(0,p.load,95).map(x => {
      const ij = x===0 ? 0 : bisect(0,x,i => i+conductance*junctionDrop(i,p.temp)-x);
      const vf = junctionDrop(ij,p.temp);
      return {x,y:vf,vg:p.gate,vd:-vf,id:-x,diode:-ij,channel:-(x-ij),
        caption:"Diode " + fixed(ij,3) + " A · reverse channel " + fixed(x-ij,3) + " A"};
    });
    const last=points[points.length-1];
    return {title:"Source-to-drain forward sweep",xLabel:"Forced source–drain current",unitX:"A",
      yLabel:"Source–drain voltage",unitY:"V",points,pickIndex:points.length-1,
      label:"VSD at forced current",readout:fixed(last.y,3)+" V",
      explanation:"At " + fixed(p.load,1) + " A, the source-to-drain current divides between the p–n diode (" +
        fixed(-last.diode,3) + " A) and the reverse channel (" + fixed(-last.channel,3) +
        " A). Drain current is " + fixed(last.id,1) + " A with current into D defined positive.",
      highlight:(-last.diode>p.load/2 ? "Forward-biased body–drift junction" : "Enhanced reverse channel"),
      regionKey:(-last.diode>p.load/2 ? "junction" : "channel"),device:"trench",
      conditions:"Gate " + fixed(p.gate,2) + " V relative to source · ISD " + fixed(p.load,1) +
        " A · Tj " + p.temp + " °C",metrics:{diodeA:-last.diode,channelA:-last.channel,vsdV:last.y}};
  }

  function chargeFixture(p) {
    const sw = root.SwitchBench;
    if (sw && typeof sw.landmarks === "function" && typeof sw.gateCharge === "function" &&
        typeof sw.gateVoltage === "function") {
      const lm=sw.landmarks(p);
      if (Number.isFinite(lm.va) && Number.isFinite(lm.vb) && lm.vb>lm.va) {
        return {vt:lm.vt,va:lm.va,vb:lm.vb,
          charge:v=>sw.gateCharge(v,p),voltage:q=>sw.gateVoltage(q,p)};
      }
    }
    // Charge-domain example for a stand-alone measurement pane. A changing
    // effective gate-drain capacitance during drain slew produces the plateau.
    const vt=2.05-0.003*(p.temp-25), vp=vt+Math.sqrt(p.load/7);
    const va=vp-0.07, vb=vp+0.07, c0=1.65e-9, c2=1.45e-9;
    const qPlateau=(0.10*p.bus+3.6*Math.log1p(p.bus/3))*1e-9;
    const q1=c0*va, q2=q1+qPlateau;
    return {vt,va,vb,
      charge(v) {
        if(v<=va) return c0*v;
        if(v<=vb) return q1+(v-va)*qPlateau/(vb-va);
        return q2+(v-vb)*c2;
      },
      voltage(q) {
        if(q<=q1) return q/c0;
        if(q<=q2) return va+(q-q1)*(vb-va)/qPlateau;
        return vb+(q-q2)/c2;
      }};
  }
  function gatecharge(p) {
    const g=chargeFixture(p);
    const q1=g.charge(g.va), q2=g.charge(g.vb), total=g.charge(p.gate);
    const ig=p.gateCurrent*1e-3;
    const fullyOnV=Math.min(p.bus,p.load*onResistance(p.gate,p.temp,p));
    const plateauV=Math.min(p.bus,Math.max(fullyOnV,0.18));
    const charges=axis(0,total,101,[g.charge(g.vt),q1,q2]);
    const points=charges.map(q=>{
      const vg=g.voltage(q);
      const frac=clamp((q-q1)/(q2-q1),0,1);
      const carry=clamp((vg-g.vt)/Math.max(0.01,g.va-g.vt),0,1);
      let vd=p.bus+(plateauV-p.bus)*frac;
      if(vg>g.vb && p.gate>g.vb) {
        const tail=clamp((vg-g.vb)/(p.gate-g.vb),0,1);
        vd=plateauV+(fullyOnV-plateauV)*tail;
      }
      const phase=vg<g.vt ? "Gate charging" : q<q1 ? "Current takeover" :
        q<q2 ? "Miller interval" : "Gate overdrive";
      return {x:q*1e9,y:vg,vg,vd,id:p.load*carry*carry,ig,qg:q,t:q/ig,phase,
        caption:phase+" · VDS "+fixed(vd,2)+" V · t "+fixed(q/ig*1e6,3)+" µs"};
    });
    const qSlew=Math.max(0,Math.min(total,q2)-q1);
    const ended=total>=q2 ? "The falling-drain interval" : "The portion of drain slew reached";
    return {title:"Gate voltage versus integrated charge",xLabel:"Integrated gate charge",unitX:"nC",
      yLabel:"Gate–source voltage",unitY:"V",points,pickIndex:points.length-1,
      label:"QG to the selected drive",readout:fixed(total*1e9,2)+" nC",
      explanation:ended+" spans "+fixed(qSlew*1e9,2)+" nC. At a fixed "+fixed(p.gateCurrent,2)+
        " mA, the sweep takes "+fixed(total/ig*1e6,2)+
        " µs. Moving the gate-current control changes elapsed time for the same charge-domain curve.",
      highlight:"Gate charge coupled to the drain",regionKey:"gate",device:"trench",
      conditions:"Constant IG "+fixed(p.gateCurrent,2)+" mA · bus "+p.bus+" V · inductive load "+
        fixed(p.load,1)+" A · Tj 25 °C",metrics:{totalC:total,slewC:qSlew,durationS:total/ig},
      landmarks:[{x:q1*1e9,label:"Drain slew begins"},{x:q2*1e9,label:"Drain slew ends"}].filter(x=>x.x<=total*1e9)};
  }

  function recoveryData(p) {
    const sw = root.SwitchBench;
    const rate=p.slew*1e6;
    if(sw && typeof sw.recoveryLaw==="function" && typeof sw.landmarks==="function") {
      const r=sw.recoveryLaw(p.load,rate,p.temp,Infinity,p.device);
      const lm=sw.landmarks({...p,gate:8});
      if(r && r.ta>0 && r.tb>0 && r.peak>0 && lm.coss>0)
        return {...r,coss:lm.coss};
    }
    const qrr=30e-9*Math.pow(p.load/8,0.72)*Math.pow(p.slew/100,0.28)*
      Math.exp((p.temp-25)/140);
    const peak=Math.sqrt(2*qrr*rate/1.65);
    const ta=peak/rate;
    return {qrr,peak,ta,tb:0.65*ta,coss:210e-12};
  }
  function recovery(p) {
    const law=recoveryData(p);
    const rate=p.slew*1e6, forwardRamp=p.load/rate;
    const ta=law.ta,tb=law.tb,tail=ta+tb;
    const vf=junctionDrop(p.load,p.temp),dv=p.bus+vf;
    // Distinct zero crossings are deliberately included. The second interval
    // discharges stored carriers while Coss slews from -VF to the bus voltage.
    const times=axis(-1.12*forwardRamp,tail*1.22,121,[-forwardRamp,0,ta,tail]);
    // Keep a resolved integration window even for widely different IF and slew.
    const segmented=times.concat(axis(0,ta,43),axis(ta,tail,83));
    segmented.sort((a,b)=>a-b);
    const distinct=segmented.filter((t,i)=>i===0 || t-segmented[i-1]>(tail+forwardRamp)*1e-10);
    const points=distinct.map(t=>{
      let carriers=0,displacement=0,vd=-vf,phase;
      if(t<0) {
        carriers=Math.min(p.load,-rate*t);
        phase=t< -forwardRamp ? "Diode forward conduction" : "Forced current commutation";
      } else if(t<=ta) {
        carriers=-law.peak*t/ta;
        phase="Stored-charge extraction";
      } else if(t<tail) {
        const z=(t-ta)/tb;
        carriers=-law.peak*(1-z);
        const progress=z-Math.sin(2*Math.PI*z)/(2*Math.PI);
        vd=-vf+dv*progress;
        displacement=-law.coss*dv*(1-Math.cos(2*Math.PI*z))/tb;
        phase="Depletion recovery and output charging";
      } else {
        vd=p.bus; phase="Reverse blocking";
      }
      const isd=carriers+displacement;
      return {x:t*1e9,y:isd,vg:0,vd,id:-isd,carrierSD:carriers,capacitiveSD:displacement,t,phase,
        caption:phase+" · stored-carrier branch "+fixed(carriers,2)+" A · capacitive branch "+
          fixed(displacement,2)+" A"};
    });
    let total=0;
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      if(a.t>=-1e-16 && b.t<=tail+1e-16)
        total+=(Math.max(0,-a.y)+Math.max(0,-b.y))*0.5*(b.t-a.t);
      b.reverseC=total;
    }
    points[0].reverseC=0;
    const pk=points.reduce((idx,pt,i)=>pt.y<points[idx].y?i:idx,0);
    const stored=0.5*law.peak*(ta+tb),cap=law.coss*dv;
    return {title:"Current through the commutated body diode",xLabel:"Time from diode zero crossing",unitX:"ns",
      yLabel:"Diode current, positive S → D",unitY:"A",points,pickIndex:pk,
      label:"Integrated reverse terminal charge",readout:fixed(total*1e9,2)+" nC",
      explanation:"The negative ISD area contains "+fixed(stored*1e9,2)+" nC of stored-carrier charge and "+
        fixed(cap*1e9,2)+" nC from the charge-equivalent output capacitance. Integration spans 0 to "+
        fixed(tail*1e9,1)+" ns. The negative peak is "+fixed(-points[pk].y,2)+" A in magnitude.",
      highlight:"Stored minority charge in the drift region",regionKey:"junction",device:"trench",
      conditions:"VGS 0 V · prior IF "+fixed(p.load,1)+" A · "+fixed(p.slew,0)+
        " A/µs · bus "+p.bus+" V · Tj "+p.temp+" °C",
      reference:recoveryRef,metrics:{terminalC:total,storedC:stored,capacitiveC:cap,peakA:-points[pk].y,tailS:tail},
      landmarks:[{x:0,label:"Zero crossing"},{x:tail*1e9,label:"End of integration"}]};
  }

  const fixtures = {threshold,ron,leakage,diode,gatecharge,recovery};
  function run(id, raw = {}) {
    const lesson=byId[id];
    if(!lesson) throw new RangeError("Unknown ATE fixture: " + id);
    const parameters=settingsFor(lesson,raw || {});
    const trace=fixtures[id](parameters);
    return {id,displayScale:"linear",reference:datasheet,unitX:"",unitY:"",parameters,
      modelNote:"Illustrative silicon NMOS and fixture model. Values are specific to these teaching examples.",
      ...trace};
  }
  root.Measurements={list:lessons,run,references:[datasheet,recoveryRef]};
  if (typeof module!=="undefined" && module.exports) module.exports=root.Measurements;
})(typeof window!=="undefined"?window:globalThis);
