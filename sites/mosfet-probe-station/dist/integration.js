/* Terminal teaching models and original schematic silicon sections.
 * model(id, settings) takes V, A, pF, °C, ns. CMOS time omitted = DC;
 * with time supplied the requested input makes a single full-rail edge.
 * draw(id, {...settings, m}) emits SVG fragments in an 840 × 340 viewBox.
 * inspect uses coordinates in that same viewBox. Spatial fields are qualitative.
 */
(function (root) {
  'use strict';
  const finite = (v, fallback) => v === '' || v == null || !Number.isFinite(Number(v)) ? fallback : Number(v);
  const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
  const setting = (v, fallback, low, high) => clamp(finite(v, fallback), low, high);
  const bool = (v, fallback) => v == null ? fallback : !(v === false || v === 0 || v === 'false' || v === 'off' || v === '0');
  const isFalling = d => d === 'fall' || d === 'falling' || d === 'down';
  const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const fixed = (x, n = 2) => Number(x).toFixed(n);
  const info = {
    cmos: {
      name: 'CMOS inverter',
      description: 'A PMOS in an n-well and an NMOS in p-type silicon share a gate input and output node.',
      lesson: 'Pause midway through an input edge and inspect both channels. The difference between pull-up and pull-down current changes the load voltage.',
      fidelity: 'Matched long-channel devices with smooth effective overdrive, channel-length modulation and a lumped load capacitor. Spatial graphics are schematic.'
    },
    bcd: {
      name: 'BCD smart-power die',
      description: 'A bipolar temperature sensor, CMOS control and lateral DMOS output share one representative silicon process.',
      lesson: 'Raise the junction temperature through the trip point. Follow the sensor voltage, driver output and load current in sequence.',
      fidelity: 'Illustrative bulk BCD. The constant-current sensor, ideal comparator, driver and resistive power stage form a static protection example.'
    }
  };
  function inverterParams(s) {
    const vdd = setting(s.supply, 3.3, 0.4, 6);
    const temp = setting(s.temp, 25, -65, 200);
    const kelvin = 273.15 + temp;
    // Equal effective beta represents a wider PMOS compensating for lower hole mobility.
    return {vdd, temp, beta: 0.0027 * Math.pow(298.15 / kelvin, 1.45),
      vt: clamp(0.50 - 0.0014 * (temp - 25), 0.22, 0.72),
      slope: 2 * 1.4 * 8.617333262e-5 * kelvin,
      cap: setting(s.cap, 15, 0.05, 5000), edge: setting(s.edge, 10, 0.02, 10000),
      falling: isFalling(s.direction)};
  }
  function effectiveOverdrive(gate, p) {
    const x = (gate - p.vt) / p.slope;
    return p.slope * (x > 30 ? x : Math.log1p(Math.exp(x)));
  }
  function branchCurrent(drive, drop, beta) {
    const d = Math.max(0, drop);
    const pinch = Math.min(d, drive);
    return beta * pinch * (drive - 0.5 * pinch) * (1 + 0.035 * d);
  }
  function driveAt(vin, p) {
    return {n: effectiveOverdrive(vin, p), p: effectiveOverdrive(p.vdd - vin, p)};
  }
  function balance(out, drive, p) {
    return branchCurrent(drive.p, p.vdd - out, p.beta) - branchCurrent(drive.n, out, p.beta);
  }
  function solveOutput(vin, p, previous, weight) {
    const drive = driveAt(vin, p);
    let lo = 0, hi = p.vdd;
    for (let i = 0; i < 33; i++) {
      const v = (lo + hi) / 2;
      // weight is C/dt in S for an implicit time step. DC sets weight to zero.
      if (balance(v, drive, p) > weight * (v - previous)) lo = v;
      else hi = v;
    }
    return (lo + hi) / 2;
  }
  function edgeInput(time, p) {
    const f = clamp(time / p.edge, 0, 1);
    return p.vdd * (p.falling ? 1 - f : f);
  }
  function settlingTime(p) {
    return p.cap * 1e-3 / Math.max(1e-9, p.beta * effectiveOverdrive(p.vdd, p));
  }
  // A trace is generated from the pre-edge equilibrium. Reversing the cursor
  // uses the same solution, independently of animation timing and frame rate.
  const traceCache = new Map();
  function transientTrace(p) {
    const key = [p.vdd,p.temp,p.cap,p.edge,p.falling].join('|');
    if (traceCache.has(key)) return traceCache.get(key);
    let oldT = 0, v = solveOutput(edgeInput(0, p), p, 0, 0);
    const ts = [0], vs = [v], dv = [0];
    const tau = settlingTime(p);
    function step(t) {
      const dt = t - oldT;
      const vin = edgeInput(t,p);
      // Trapezoidal KCL integrates the capacitor. For an exceptionally stiff
      // user-supplied edge, use an L-stable backward step on the bounded grid.
      const trapezoid = dt <= tau;
      const weight = (trapezoid?2:1)*p.cap*1e-3/dt;
      const previous = trapezoid?v + .5*dt*dv[dv.length-1]:v;
      v = solveOutput(vin,p,previous,weight);
      ts.push(t); vs.push(v);
      dv.push(balance(v,driveAt(vin,p),p)/(p.cap*1e-3));
      oldT = t;
    }
    const edgeSteps=Math.min(4096,Math.max(240,Math.ceil(p.edge/(.4*tau))));
    for (let j = 1; j <= edgeSteps; j++) step(p.edge*j/edgeSteps);
    for (let j = 1; j <= 160; j++) step(p.edge + tau * 18 * Math.pow(j / 160, 1.8));
    const trace = {ts, vs, dv};
    if (traceCache.size >= 12) traceCache.delete(traceCache.keys().next().value);
    traceCache.set(key, trace);
    return trace;
  }
  function readTrace(t, p) {
    const {ts, vs, dv} = transientTrace(p);
    if (t <= 0) return vs[0];
    if (t >= ts[ts.length - 1]) return solveOutput(edgeInput(t,p),p,0,0);
    let lo = 0, hi = ts.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (ts[mid] <= t) lo = mid; else hi = mid;
    }
    const h=ts[hi]-ts[lo], f=(t-ts[lo])/h;
    const a=h*dv[lo], b=h*dv[hi], change=vs[hi]-vs[lo];
    return clamp(vs[lo]+f*(a+f*((3*change-2*a-b)+f*(a+b-2*change))),0,p.vdd);
  }
  function cmosModel(s) {
    const p = inverterParams(s);
    const transient = s.time != null && s.time !== '' && Number.isFinite(Number(s.time));
    const time = transient ? Math.max(0, Number(s.time)) : null;
    const vin = transient ? edgeInput(time, p) : setting(s.input, p.vdd / 2, 0, p.vdd);
    const vout = transient ? readTrace(time, p) : solveOutput(vin, p, 0, 0);
    const drive = driveAt(vin,p);
    const pullup = branchCurrent(drive.p,p.vdd-vout,p.beta);
    const pulldown = branchCurrent(drive.n,vout,p.beta);
    const nOn = vin > p.vt, pOn = p.vdd-vin > p.vt;
    const capCurrent = pullup - pulldown;
    let state, detail;
    if (nOn && pOn) {
      state = 'Both channels on';
      detail = 'The complementary devices conduct together. Positive supply current enters the PMOS. The difference between pull-up and pull-down current charges or discharges the output capacitance.';
    } else if (nOn) {
      state = vout < 0.04 * p.vdd ? 'Output low' : 'Pull-down conducting';
      detail = 'The NMOS connects OUT to GND. While the load discharges, electrons travel from the grounded source toward the shared output node.';
    } else if (pOn) {
      state = vout > 0.96 * p.vdd ? 'Output high' : 'Pull-up conducting';
      detail = 'The PMOS connects VDD to OUT. While the load charges, holes travel from the VDD-side source toward the shared output node.';
    } else {
      state = 'Weak inversion';
      detail = 'Both devices have small subthreshold currents. The charge on the load can change slowly under this reduced supply.';
    }
    return {id:'cmos', input:vin, out:vout, current:pullup, supply:p.vdd, temp:p.temp, vt:p.vt,
      pOn,nOn,pullup,pulldown,capCurrent,edge:p.edge,cap:p.cap,time,
      duration:p.edge+Math.max(8*settlingTime(p),0.25*p.edge), channel:clamp(Math.max(drive.p,drive.n)/effectiveOverdrive(p.vdd,p),0,1),
      nFlux:pulldown>5e-8,pFlux:pullup>5e-8,state,detail,mode:transient?'Single-edge transient':'DC transfer',
      currentLabel:'VDD supply current',outLabel:'Inverter output',precision:'Compact terminal model'};
  }
  function bcdModel(s) {
    const temp = setting(s.temp,25,-65,220), trip = setting(s.trip,125,-55,200);
    const supply = setting(s.supply,3.3,0.4,6), bus = setting(s.bus,12,0,80);
    const nominalLoad = setting(s.load,1,0,20), enable = bool(s.enable,true);
    const senseV = t => 0.700 - 0.0018 * (t-25);
    const vbe = senseV(temp), vref = senseV(trip);
    const validBias = supply > vbe+0.15;
    const hot = temp >= trip, permit = validBias && enable && !hot;
    const driver = permit ? supply : 0, vt = Math.max(0.50,0.94-0.0016*(temp-25));
    const on = driver > vt, rOn = on ? 0.075 * Math.pow((273.15+temp)/298.15,1.6) * 2.36 / (driver-vt) : Infinity;
    // Load means the ideal closed-switch current at this bus voltage.
    // A 1 GΩ sense pull-up defines the unpowered/open load DC reading.
    const resistance = bus > 0 && nominalLoad > 0 ? bus/nominalLoad : 1e9;
    const current = on ? bus/(resistance+rOn) : 0;
    const out = on ? current*rOn : bus;
    const state = !validBias?'Sensor bias low':hot?'Thermal trip':!enable?'Disabled':!on?'Gate below threshold':'Output enabled';
    const detail = !validBias ? 'The sensor current source lacks headroom. The protection logic inhibits the power gate.'
      : hot ? 'VBE has reached or fallen below the trip reference. CMOS discharges the power gate and the external load pulls OUT up to the bus.'
      : !enable ? 'Enable is low. The driver grounds the power gate and the external load pulls OUT up to the bus.'
      : !on ? 'The logic permits conduction, but the available gate drive is below the illustrative LDMOS threshold.'
      : 'The sensor is below the trip temperature and enable is asserted. The driver raises the LDMOS gate and load current enters its drain.';
    return {id:'bcd',input:enable?supply:0,out,current,driver,channel:on?1:0,mode:'Protected low-side switch',state,detail,
      temp,trip,supply,bus,nominalLoad,enable,vbe,vref,hot,permit,validBias,on,rOn,resistance,
      sensorCurrent:validBias?10e-6:0, currentLabel:'LDMOS drain current',outLabel:'Power output',
      precision:'Illustrative terminal model'};
  }
  function model(id, s={}) { return id==='bcd'?bcdModel(s):cmosModel(s); }

  const c = {p:'#d6a098',pPlus:'#c98783',n:'#9dbacb',nPlus:'#76b3da',ink:'#192e3a',edge:'#344854',
    wire:'#bfd3da',wellEdge:'#698c9e',metal:'#587483',oxide:'#e8c376',off:'#789199',
    e:'#70dcf3',h:'#ffc5a5',field:'#d6a1ee',dim:'#a6bdc8',bright:'#ecf4f5',guard:'#b86e70'};
  const bounds = {x:62,y:135,width:716,height:162,x0:62,x1:778,y0:135,y1:297};
  function text(x,y,value,{size=13,fill=c.bright,anchor='middle',weight=500,mono=false,spacing=0}={}) {
    return `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${fill}" font-family="${mono?'ui-monospace,Consolas,monospace':'Segoe UI,Arial,sans-serif'}" font-size="${size}" font-weight="${weight}" letter-spacing="${spacing}">${esc(value)}</text>`;
  }
  function rect(x,y,w,h,fill,stroke='none',r=0) {
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}"/>`;
  }
  function path(d,fill='none',stroke='none',width=1,dash='') {
    return `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-dasharray="${dash}" stroke-linejoin="round" stroke-linecap="round"/>`;
  }
  function circle(x,y,r,fill) { return `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`; }
  function arrow(x1,y1,x2,y2,col=c.field,width=1.6) {
    const len=Math.hypot(x2-x1,y2-y1); if (len<4) return '';
    const ux=(x2-x1)/len,uy=(y2-y1)/len;
    const xx=x2-ux*6, yy=y2-uy*6;
    const d=`M${x1} ${y1} L${x2} ${y2} M${xx+uy*2.7} ${yy-ux*2.7} L${x2} ${y2} L${xx-uy*2.7} ${yy+ux*2.7}`;
    return (col===c.field?path(d,'none','#654775',width+1.8):'')+path(d,'none',col,width);
  }
  function contact(cx,metalY=132,surface=153,width=25) {
    return rect(cx-width/2,metalY,width,surface-metalY,c.metal,c.edge,1)+rect(cx-width/2,metalY,width,3,c.wire);
  }
  function pocket(x,w,surface,depth,fill) {
    const end=x+w, b=surface+depth;
    return path(`M${x} ${surface} H${end} V${b-5} Q${end} ${b} ${end-7} ${b} H${x+7} Q${x} ${b} ${x} ${b-5} Z`,fill,c.edge,0.8);
  }
  function gate(x,w,surface=153) {
    return rect(x,surface-6,w,6,c.oxide,c.edge)+rect(x+1,surface-25,w-2,19,c.metal,c.edge,2)+rect(x+2,surface-25,w-4,3,c.wire);
  }
  function chipLabel(x,y,label,w) {
    return rect(x-w/2,y-14,w,21,'#203c49','#45606c',4)+text(x,y,label,{size:11.8,mono:true,fill:c.bright});
  }
  function blockButton(block,x,y,w,label) {
    return `<g class="integration-drill" data-block="${block}" role="button" tabindex="0" aria-label="${esc(label)}" style="cursor:pointer">`+
      rect(x,y,w,25,'#1b3846','#506875',5)+text(x+w/2,y+17,label,{size:12.4,fill:c.bright})+'</g>';
  }
  function region(name,detail,material,potential) {
    const result={region:name,detail,material,regionKind:material};
    if (Number.isFinite(potential)) result.potential=potential;
    return result;
  }
  const siliconLabel={fill:c.ink,size:14.2,weight:600};
  const implantLabel={fill:c.ink,size:12.5,weight:650};
  const wireText={fill:c.bright,size:13.2,mono:true,weight:650};
  function fieldsCMOS(m) {
    const normal=[];
    const nStrength=clamp(m.input/m.supply,0,1),pStrength=clamp((m.supply-m.input)/m.supply,0,1);
    for(const x of [230,251,272]) if(pStrength>.06) normal.push(arrow(x,155+25*pStrength,x,141,c.field));
    for(const x of [532,554,576]) if(nStrength>.06) normal.push(arrow(x,141,x,155+25*nStrength,c.field));
    if(m.out>0.04*m.supply) normal.push(arrow(520,166,525+58*m.out/m.supply,166,c.field));
    if(m.supply-m.out>0.04*m.supply) normal.push(arrow(215,166,220+60*(m.supply-m.out)/m.supply,166,c.field));
    return normal.join('');
  }
  function drawCMOS(m,logic=false) {
    const base=[];
    const sourceY=153;
    base.push(rect(62,sourceY,716,142,c.p,c.edge,2));
    base.push(path('M76 153 H384 V219 Q384 250 353 250 H107 Q76 250 76 219 Z',c.n,c.wellEdge,1.4));
    const implants=[[111,29,c.nPlus],[161,49,c.pPlus],[292,50,c.pPlus],[468,52,c.nPlus],[596,51,c.nPlus],[697,31,c.pPlus]];
    for (const [x,w,fill] of implants) base.push(pocket(x,w,sourceY,26,fill));
    base.push(gate(207,88),gate(516,84));
    for (const [x,w] of [[126,18],[184,28],[316,28],[494,28],[622,28],[711,18]]) base.push(contact(x,134,sourceY,w));
    base.push(path('M126 135 V113 H184 V135 M622 135 V113 H711 V135','none',c.wire,2));
    base.push(path('M316 135 V75 H494 V135 M405 75 V55','none',c.wire,2.2),circle(405,75,3,c.wire));
    const outName=logic?'GATE':'OUT';
    base.push(chipLabel(405,46,outName,logic?72:63));
    for(const x of [251,558]) base.push(path(`M${x} 128 V112`,'none',c.wire,2),text(x,101,logic?'INHIBIT':'IN',wireText));
    base.push(text(153,101,'VDD',wireText),text(666,101,'GND',wireText));
    if(m.pOn) base.push(path('M208 154 Q251 154 295 155','none',c.h,3.8));
    if(m.nOn) base.push(path('M515 155 Q560 154 600 154','none',c.e,3.8));
    for (const [x,label] of [[125,'n+'],[184,'p+ S'],[316,'p+ D'],[494,'n+ D'],[622,'n+ S'],[712,'p+']])
      base.push(text(x,171,label,implantLabel));
    base.push(text(236,213,'PMOS',siliconLabel),text(236,232,'n-well',{fill:c.ink,size:12.8}),
      text(561,211,'NMOS',siliconLabel),text(561,231,'p-type body',{fill:c.ink,size:12.8}),
      text(420,276,'p-type substrate',{fill:c.ink,size:13.1}));
    if(logic) base.push(blockButton('die',63,31,113,'Die overview'));
    const potential=[];
    for(const [left,right,bias] of [[292,342,m.supply-m.out],[468,520,m.out]]) {
      const nContours=Math.round(4*Math.sqrt(clamp(bias/m.supply,0,1)));
      for(let i=1;i<=nContours;i++) {
        const w=4*i*Math.sqrt(Math.max(0.05,bias));
        const d=`M${left-w} 154 V170 Q${left-w} ${179+w} ${left+6} ${179+w} H${right-6} Q${right+w} ${179+w} ${right+w} 170 V154`;
        potential.push(path(d,'none','#704c82',1.15,'4 4'));
      }
    }
    return {markup:base.join(''),paths:m.nFlux?['M621 158 C612 159 610 154 595 154 L519 155 Q505 157 494 158']:[],
      holePaths:m.pFlux?['M184 159 C195 158 201 154 210 154 L292 155 Q305 157 316 159']:[],
      field:fieldsCMOS(m),potential:potential.join(''),defaultProbe:{x:555,y:158},bounds};
  }
  function inspectCMOS(x,y,m,logic=false) {
    const input=logic?'INHIBIT':'IN',output=logic?'GATE':'OUT';
    const gates=(x>=207&&x<=295)||(x>=516&&x<=600);
    const pSide=x<390;
    if(gates && y>=128 && y<=147) return region(input+' gate electrode','Both gates connect to '+input+'. Their electric fields respond to gate voltage relative to their respective bodies.','Gate electrode',m.input);
    if(gates && y>147 && y<153) return region('Gate dielectric','The ideal gate oxide carries displacement current while its field changes.','Gate oxide');
    if(gates && y>=153 && y<166) return region((pSide?'PMOS':'NMOS')+' surface',(pSide?m.pOn:m.nOn)?(pSide?'Hole inversion beneath the PMOS gate links the two p+ regions.':'Electron inversion beneath the NMOS gate links the two n+ regions.'):'The surface is below the strong-inversion threshold of this device.','Gated silicon');
    const regions=[[111,140,'n+ well tie','The well contact ties the PMOS body to VDD.',m.supply],[161,210,'p+ source','The PMOS source shares the VDD rail with its well tie.',m.supply],
      [292,342,'p+ drain','The PMOS drain connects to '+output+'.',m.out],[468,520,'n+ drain','The NMOS drain connects to '+output+'.',m.out],
      [596,647,'n+ source','The NMOS source supplies electrons from GND.',0],[697,728,'p+ substrate tie','The substrate contact ties the NMOS body to GND.',0]];
    for(const [left,right,name,desc,v] of regions) if(x>=left && x<=right && y>=134 && y<=180)
      return region(y<153?name+' contact':name,desc,y<153?'Metal contact':'Heavily doped silicon',v);
    if(x>=76&&x<=384&&y>=153&&y<=250) return region('PMOS n-well','The neutral n-well is held at VDD. Its junction with the p-type substrate is reverse biased at this supply.','n-type well',m.supply);
    if(x>=62&&x<=778&&y>=153&&y<=295) return region('p-type substrate','This substrate contains the NMOS body. Its p+ contact is tied to GND.','p-type silicon',0);
    if((x>=309&&x<=501&&Math.abs(y-75)<8)||(x>=396&&x<=412&&y>=35&&y<=76)) return region(output+' interconnect','A common metal net joins the two drain contacts.', 'Metal interconnect',m.out);
    if(gates&&y>=92&&y<128) return region(input+' interconnect','The shared input is referenced to GND.','Gate interconnect',m.input);
    return region('Contact and interconnect plane','Place the probe on a gate, source, drain, body contact or well.','Schematic space');
  }

  function dieButton(block,label,left,right,parts) {
    // Transparent hit area makes the entire functional island available to a
    // pointer. The host handles Enter/Space on the same data-block attribute.
    return `<g data-block="${block}" role="button" tabindex="0" aria-label="Inspect ${label}" style="cursor:pointer">`+
      rect(left,54,right-left,199,'transparent')+
      rect(left+2,58,right-left-4,29,'#203b48','#46616c',5)+
      text((left+right)/2,77,label,{size:13.2,weight:600})+parts.join('')+'</g>';
  }
  function drawDie(m) {
    const parts=[rect(62,153,716,142,c.p,c.edge,2)];
    parts.push(pocket(277,12,153,76,c.guard),pocket(524,12,153,76,c.guard));
    const sensor=[path('M81 153 H253 V208 Q253 229 230 229 H105 Q81 229 81 207 Z',c.n,c.wellEdge),
      pocket(131,69,153,36,c.p),pocket(147,26,153,15,c.nPlus),pocket(183,13,153,10,c.pPlus),pocket(97,19,153,16,c.nPlus),
      contact(106,140,153,13),contact(160,140,153,17),contact(189,140,153,10),
      path('M106 140 V122 H189 V140 M160 140 V131','none',c.wire,1.5),
      text(167,206,'NPN',{...siliconLabel,size:13}),text(167,246,'Temperature sense',{...siliconLabel,size:12.1})];
    const logic=[path('M303 153 H402 V202 Q402 218 386 218 H319 Q303 218 303 202 Z',c.n,c.wellEdge),
      pocket(319,17,153,14,c.pPlus),pocket(370,17,153,14,c.pPlus),pocket(425,17,153,14,c.nPlus),pocket(468,17,153,14,c.nPlus),
      gate(334,37,153),gate(441,28,153),contact(327,140,153,10),contact(379,140,153,10),contact(434,140,153,10),contact(477,140,153,10),
      path('M379 140 V119 H434 V140','none',c.wire,1.6),text(352,191,'pMOS',{...implantLabel,size:12.4}),
      text(457,191,'nMOS',{...implantLabel,size:12.4}),text(404,246,'Compare and drive',{...siliconLabel,size:12.1})];
    const stage=[path('M548 153 H763 V205 Q763 228 739 228 H569 Q548 228 548 208 Z',c.n,c.wellEdge),
      pocket(557,72,153,38,c.p),pocket(568,13,153,12,c.pPlus),pocket(594,22,153,14,c.nPlus),pocket(720,23,153,15,c.nPlus),
      gate(615,41,153),contact(576,140,153,14),contact(604,140,153,14),contact(731,138,153,15),
      path('M576 139 V128 H604 V139 M731 137 V128','none',c.wire,1.5),
      m.on?path('M616 155 H630','none',c.e,3.3):'',
      text(679,195,'n− drift',{...siliconLabel,size:12.2}),text(655,246,'Low-side LDMOS',{...siliconLabel,size:12.1})];
    const divider=(a,b,t,label)=>path(`M${a} ${t} H${b}`,'none','#8fcabe',1.25,'2.5 4')+
      path(`M${b-5} ${t-3} L${b} ${t} L${b-5} ${t+3}`,'none','#8fcabe',1.2)+
      text((a+b)/2,t-8,label,{size:11.5,fill:'#b5d6d1',mono:true});
    parts.push(dieButton('sensor','Bipolar sensor',72,257,sensor),dieButton('logic','CMOS control',300,511,logic),dieButton('output','DMOS output',547,772,stage));
    parts.push(divider(220,319,110,'VBE'),divider(491,577,110,'GATE'));
    parts.push(text(419,276,'Shared p-type substrate and junction isolation',{fill:c.ink,size:13}));
    const paths=[],potential=path('M552 185 Q561 222 585 222 H727 Q753 222 756 191','none',c.field,1,'4 5');
    if(m.validBias) paths.push('M158 160 C158 178 157 193 146 199 S111 208 106 178 L106 159');
    if(m.on&&m.current>5e-8) paths.push('M603 158 Q610 154 618 154 L628 154 C644 156 665 170 693 169 Q718 169 732 159');
    let field=m.validBias?arrow(162,205,162,189):'';
    if(m.permit) field+=arrow(350,171,350,145);
    else field+=arrow(451,145,451,170);
    if(m.on) field+=arrow(623,143,623,166);
    if(m.out>0.05) field+=arrow(720,174,711-45*Math.sqrt(clamp(m.out/36,0,1)),174);
    return {markup:parts.join(''),paths,holePaths:[],field,potential,defaultProbe:{x:664,y:182},bounds};
  }
  function drawSensor(m) {
    const pieces=[blockButton('die',63,31,113,'Die overview'),rect(62,153,716,142,c.p,c.edge,2),
      path('M87 153 H652 V221 Q652 258 615 258 H119 Q87 258 87 225 Z',c.n,c.wellEdge,1.2),
      path('M135 153 H166 V236 H601 V249 H121 V166 Q121 153 135 153 Z',c.nPlus,c.wellEdge),
      pocket(258,308,153,62,c.p),pocket(360,54,153,28,c.nPlus),pocket(492,47,153,22,c.pPlus),pocket(699,34,153,19,c.pPlus)];
    pieces.push(contact(147,133,153,24),contact(386,133,153,28),contact(515,133,153,26),contact(716,133,153,22));
    pieces.push(path('M147 133 V97 H515 V133 M515 97 H632 V87 M632 61 V50 M386 133 V117 M716 133 V117','none',c.wire,1.9));
    pieces.push(`<circle cx="632" cy="74" r="13" fill="#203b48" stroke="${c.wire}" stroke-width="1.5"/>`,arrow(632,66,632,82,c.wire,1.4));
    pieces.push(circle(515,97,2.5,c.wire),text(631,42,'VDD',wireText),text(655,79,'10 µA',{...wireText,anchor:'start',size:12.2}),
      text(331,84,m.validBias?'B,C  '+fixed(m.vbe,3)+' V':'B,C  •  bias low',wireText),text(385,110,'GND',wireText),text(715,110,'GND',wireText));
    pieces.push(text(386,172,'n+ E',implantLabel),text(515,169,'p+ B',implantLabel),text(147,169,'n+ C',implantLabel),text(716,168,'p+',implantLabel),
      text(412,200,'p-type base',{...siliconLabel,size:13.4}),text(365,231,'n-type collector',{...siliconLabel,size:13}),
      text(410,273,'p-type substrate',{...siliconLabel,size:13}));
    const paths=m.validBias?['M386 160 C386 175 392 190 382 214 C370 231 277 234 166 237 Q146 236 146 216 L146 161']:[];
    const field=m.validBias?arrow(399,226,399,208)+arrow(373,228,373,210):'';
    const potential=path('M271 170 Q276 210 309 213 H520 Q553 212 557 174','none',c.field,1,'4 5');
    return {markup:pieces.join(''),paths,holePaths:[],field,potential,defaultProbe:{x:398,y:194},bounds};
  }
  function drawLDMOS(m) {
    const parts=[blockButton('die',63,31,113,'Die overview'),rect(62,153,716,142,c.p,c.edge,2),
      path('M91 153 H745 V222 Q745 257 714 257 H122 Q91 257 91 224 Z',c.n,c.wellEdge,1.25),
      path('M95 153 H314 Q339 153 349 175 Q363 208 332 218 H120 Q94 218 94 194 Z',c.p,c.wellEdge,1),
      pocket(130,41,153,25,c.pPlus),pocket(205,56,153,25,c.nPlus),pocket(656,57,153,27,c.nPlus),
      rect(255,147,106,6,c.oxide,c.edge),path('M359 147 H390 L405 134 H498 V153 H359 Z',c.oxide,c.edge),
      path('M256 126 H390 L405 116 H480 V132 H405 L392 145 H256 Z',c.metal,c.edge,1.2),
      contact(150,132,153,24),contact(233,132,153,32),contact(684,132,153,28),
      path('M150 132 V107 H233 V132 M307 126 V103 M684 132 V100','none',c.wire,2)];
    parts.push(text(191,92,'S,B  •  GND',wireText),text(308,91,'G  '+fixed(m.driver)+' V',wireText),text(684,87,'D  '+fixed(m.out)+' V',wireText),
      text(151,170,'p+',implantLabel),text(233,171,'n+ S',implantLabel),text(684,171,'n+ D',implantLabel),
      text(197,198,'p-body',siliconLabel),text(520,203,'n− lateral drift region',siliconLabel),
      text(415,276,'p-type substrate',{...siliconLabel,size:13.1}));
    if(m.on) parts.push(path('M259 155 H315 Q330 155 337 159','none',c.e,3.6));
    const paths=m.on&&m.current>5e-8?['M231 160 Q246 154 258 154 L314 154 C348 153 405 177 492 180 Q599 183 644 170 Q673 159 685 159']:[];
    const vNorm=Math.sqrt(clamp(m.out/36,0,1));
    let field='';
    if(m.on) for(let x=271;x<=309;x+=19) field+=arrow(x,140,x,165,c.field);
    if(m.out>0.04) for(let j=0;j<4;j++) field+=arrow(395+j*78,179+(j%2)*10,385+j*78-31*vNorm,179+(j%2)*10,c.field);
    const count=Math.max(1,Math.ceil(7*vNorm));
    const potential=m.out>.04?Array.from({length:count},(_,i)=>{
      const x=352+i*(65+185*vNorm)/count;
      return path(`M${x} 157 Q${x+21*vNorm} 186 ${x+6} ${195+45*vNorm}`,'none','#704c82',1.15,'4 4');
    }).join(''):'';
    return {markup:parts.join(''),paths,holePaths:[],field,potential,defaultProbe:{x:500,y:186},bounds};
  }
  function inspectSensor(x,y,m) {
    if(x>=258&&x<=566&&y>=153&&y<=215) {
      if(x>=360&&x<=414&&y<=181) return region('NPN emitter','The grounded n+ emitter injects electrons across the forward-biased emitter–base junction.','n+ emitter',0);
      if(x>=492&&x<=539&&y<=175) return region('NPN base contact','The p+ base contact is joined to the collector metal in this diode-connected sensor.','p+ base',m.validBias?m.vbe:undefined);
      return region('NPN base','Electrons injected by the emitter diffuse across the p-type base. Most reach the collector-side junction.','p-type base');
    }
    if(x>=120&&x<=168&&y>=152&&y<=246) return region('Collector sinker','This n+ region connects the buried collector layer to its surface contact.','n+ collector',m.validBias?m.vbe:undefined);
    if(x>=121&&x<=602&&y>=235&&y<=250) return region('Buried collector','An n+ buried layer lowers the collector spreading resistance.','n+ buried layer');
    if(x>=87&&x<=652&&y>=153&&y<=258) return region('NPN collector','The collector-side junction sweeps excess electrons out of the thin base.','n-type collector');
    if(x>=62&&x<=778&&y>=153&&y<=295) return region('Isolating substrate','The p-type substrate separates this collector island from neighboring active devices.','p-type silicon',0);
    if(y>44&&y<134&&x>590&&x<673) return region('Sensor bias','A nominal 10 µA source biases the diode-connected NPN. VBE falls with temperature in this model.','Current-source interconnect');
    return region('Sensor terminals','The base and collector share the sense node. The emitter and substrate are grounded.','Interconnect');
  }
  function inspectOutput(x,y,m) {
    if(x>=255&&x<=481&&y>=115&&y<147) {
      if(y>=133 && x>=407) return region('Field oxide','This thicker dielectric separates the gate-connected plate from the drift region.','Oxide');
      return region('Power gate and field plate','The CMOS driver biases the channel gate. Its extension overlays the drain-side field oxide.','Gate metal',m.driver);
    }
    if(x>=255&&x<=498&&y>=147&&y<153) return region('Gate and field oxide','The thin channel dielectric transitions to a thicker drain-side field oxide.','Oxide');
    if(x>=258&&x<=327&&y>=153&&y<165) return region('LDMOS channel surface',m.on?'An electron inversion channel connects the n+ source to the n-drift region.':'The gate is below threshold. The p-body surface separates source from drift silicon.','Gated p-body');
    if(x>=130&&x<=171&&y>=132&&y<=178) return region('Body tie','The p+ body contact shares the grounded source metal.','p+ body tie',0);
    if(x>=205&&x<=261&&y>=132&&y<=178) return region('LDMOS source','The grounded n+ source supplies electrons when the gate enables the channel.','n+ source',0);
    if(x>=656&&x<=713&&y>=132&&y<=180) return region('Power output drain','Conventional load current enters this drain from the external resistor.','n+ drain',m.out);
    if(x>=94&&x<=348&&y>=153&&y<219) return region('LDMOS p-body','The source and p-body are shorted in this low-side structure.','p-type body',0);
    if(x>=91&&x<=745&&y>=153&&y<=258) return region('Lateral drift region',m.on?'Electrons cross the lateral n-drift region on their way to the drain.':'The body-to-drift junction is reverse biased. Much of the drain blocking voltage is supported in this lightly doped drift region.','n− drift');
    if(x>=62&&x<=778&&y>=153&&y<=295) return region('Isolating substrate','The power device occupies a junction-isolated island in this representative bulk BCD section.','p-type substrate',0);
    return region('Power-stage interconnect','Select the source/body short, gate, lateral drift region or output drain.','Interconnect');
  }
  function getBlock(s) { return ['sensor','logic','output'].includes(s.block)?s.block:'die'; }
  function logicStage(m) {
    return cmosModel({input:m.permit?0:m.supply,supply:m.supply,temp:m.temp});
  }
  function draw(id,s={}) {
    const m=s.m||model(id,s);
    if(id!=='bcd') return drawCMOS(m);
    switch(getBlock(s)) {
      case 'sensor':return drawSensor(m);
      case 'logic':return drawCMOS(logicStage(m),true);
      case 'output':return drawLDMOS(m);
      default:return drawDie(m);
    }
  }
  function inspect(id,x,y,s={}) {
    const m=s.m||model(id,s);
    if(id!=='bcd') return inspectCMOS(x,y,m);
    switch(getBlock(s)) {
      case 'sensor':return inspectSensor(x,y,m);
      case 'logic':return inspectCMOS(x,y,logicStage(m),true);
      case 'output':return inspectOutput(x,y,m);
      default:
        if(y>252&&y<=295) return region('BCD substrate','The three device types occupy separate regions of a common silicon die. This example uses bulk junction isolation.','p-type substrate',0);
        if((x>=276&&x<=290)||(x>=523&&x<=537)) return region('Isolation boundary','Grounded p-type isolation and well junctions separate neighboring device islands.','p+ isolation',0);
        if(x>=72&&x<=257) return region('Bipolar sensor island','A constant-current NPN sensor supplies a temperature-dependent voltage to the comparator. Open this island for the transistor section.','Bipolar');
        if(x>=300&&x<=511) return region('CMOS control island','The comparator and enable logic set the gate-driver state. Open the island to inspect its final representative inverter.','CMOS');
        if(x>=547&&x<=772) return region('DMOS output island','The low-side power stage connects the load node to ground when its gate is enabled. Open the island for the LDMOS cross-section.','Lateral DMOS');
        return region('BCD interconnect','Dashed lines carry signals between blocks. Load current flows through the output-stage terminals.','Control routing');
    }
  }
  root.IntegrationBench={model,draw,inspect,info};
  if(typeof module!=='undefined'&&module.exports) module.exports=root.IntegrationBench;
})(typeof window!=='undefined'?window:globalThis);
