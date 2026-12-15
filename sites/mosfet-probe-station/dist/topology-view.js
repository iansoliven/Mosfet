/* Connections between the existing probe cross-sections and their circuit symbols. */
(() => {
  "use strict";

  const hosts = new WeakMap();
  const scaleByDevice = new Map();
  const isPower = id => Object.hasOwn(PowerSections.info, id);
  const esc = value => StationCharts.esc(String(value));
  const point = (x, y) => ({x, y});
  const result = (key, title, description) => ({key, title, description});
  const empty = name => result("", name, "Select a contact or silicon region in the cross-section.");
  const schematicText = (x, y, content, anchor = "middle") =>
    '<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'">'+esc(content)+'</text>';
  const wire = d => '<path d="'+d+'"/>';
  const node = (x, y) => '<circle class="tv-node" cx="'+x+'" cy="'+y+'" r="2.8"/>';
  const contact = (x, y) => '<circle class="tv-contact" cx="'+x+'" cy="'+y+'" r="3.5"/>';
  const ground = (x, y) => wire('M'+(x-9)+' '+y+'h18m-15 4h12m-9 4h6');

  function terminal(key, name, text) { return result(key, name, text); }
  function nearby(id, ctx, pt, distance = 2.3) {
    return [[-distance,0],[distance,0],[0,-distance],[0,distance]]
      .map(([dx,dy]) => DeviceView.inspect(id, ctx, pt.x+dx, pt.y+dy));
  }
  function planarSelection(id, ctx, pt, hit) {
    let {region, terminal: net} = hit;
    const cap = id === "moscap";
    const pos = pt.x, depth = pt.y;
    const body = id === "pmos" ? "n-well" : "p-type body";
    if (cap && pos >= 72 && pos <= 768 && depth > 285 && depth <= 293) {
      return terminal("b", "Body contact", "The back contact establishes the silicon bulk potential.");
    }
    if (!cap && depth >= 142 && depth < 151) {
      const width = 29 + 29*(ctx.slice ?? .5);
      if (pos >= 90 && pos <= 90+width-5) {region="Body contact metal";net="B";}
      if (pos >= 162 && pos <= 229) {region="Source contact metal";net="S";}
      if (pos >= 615 && pos <= 675) {region="Drain contact metal";net="D";}
    }
    if (!cap && depth >= 154 && depth <= 188 &&
        (net==="S" || net==="D" || /type (?:well|body)|depletion/.test(region))) {
      const around=[hit,...nearby(id,ctx,pt)];
      const junctionNet=around.find(r=>r.terminal==="D"||r.terminal==="S")?.terminal;
      if (junctionNet && around.some(r=>/type (?:well|body)|depletion/.test(r.region))) {
        const key=junctionNet==='D'?'jd':'js';
        return result(key, junctionNet==="D"?"Drain–body junction":"Source–body junction",
          "The "+body+" meets the opposite-type diffusion here. A depletion region separates their neutral interiors.");
      }
    }
    if(net==="S") return terminal("s",region,"The source diffusion is connected to S, the voltage reference in this fixture.");
    if(net==="D") return terminal("d",region,"The drain diffusion is connected to D. Positive drain current enters this terminal.");
    if(net==="G") return terminal("g",region,"The gate supply biases the conductive electrode across the insulating oxide.");
    if(net==="B") return terminal("b",region,"The body contact fixes the bulk potential independently of the source.");
    if(/oxide/.test(region)) return result("oxide",region,"The dielectric couples the gate field to silicon. It has no conducting terminal.");
    if(cap && pos>=177 && pos<=665 && depth>=151 && depth<158) {
      return result("channel",ctx.m.region+" at the surface","The silicon surface responds to the gate field. The body contact fixes the neutral bulk potential.");
    }
    if(/inversion|depletion|pinch-off|accumulation/i.test(region)) return result("channel",region,
      cap?"The silicon surface stores charge under the gate. The bulk contact establishes the body bias.":
      "The gated silicon lies along the source–drain path. Its local potential and carrier density depend on bias.");
    if(/body|well/.test(region)) return result("b",region,"The bulk connects to B through its ohmic body contact. Potential can vary inside depleted silicon.");
    return empty(region);
  }
  function powerSelection(id, ctx, pt, hit) {
    const r=hit.region;
    const tied="The source metallization connects the source diffusion and p-body tap. Their contact voltages track together.";
    if(/oxide|dielectric|Insulation/.test(r)) return result("oxide",r,
      /above body/.test(r)?"An insulating cap covers this cut. The ohmic body tie lies elsewhere along this cell.":
      "The dielectric supports electric field between the electrode and silicon. It does not carry the channel current.");
    if(/shield/.test(r)) return terminal("sb",r,"The lower shield electrode connects to S. The separate upper electrode is driven by G.");
    if(/field plate|gate electrode|groove gate/i.test(r)) return terminal("g",r,"This conductor is on G. Its field changes the charge in the adjacent silicon.");
    if(/Inversion channel|Gated p-body surface/.test(r)) return result("channel",r,
      "This part of the p-body surface forms the electron channel under sufficient positive gate drive.");
    if(/source/i.test(r)) return terminal("s",r,tied);
    if(/p\+ body tap/.test(r)) return terminal("sb",r,tied);
    if(/drain contact|drain metal|n\+ drain/.test(r)) return terminal("d",r,
      id==="ldmos"?"D contacts the lateral drift region through the top-side n+ drain.":"D contacts the drift layer through the backside n+ substrate.");
    if(/p-type substrate/.test(r)) return result("substrate",r,"The p-type substrate supports this lateral structure. The drawn power drain is on the top surface.");
    if(/^[pP](-body| compensation pillar)|p-body|drift region/i.test(r)) {
      const surrounds=[hit,...nearby(id,ctx,pt)];
      const hasDrift=surrounds.some(h=>/drift region/.test(h.region));
      const hasBody=surrounds.some(h=>/^(?:p-body|Diffused p-body)$/.test(h.region));
      const hasPillar=surrounds.some(h=>/compensation pillar/.test(h.region));
      if(hasDrift && hasBody) return result("junction","Body–drift junction","The p-body is the anode of the intrinsic diode. The n-drift region leads to its drain-side cathode.");
      if(hasDrift && hasPillar) return result("drift","Pillar junction","This internal p/n boundary supports lateral depletion in the drift region.");
    }
    if(/compensation pillar/.test(r)) return result("drift",r,"The p pillar joins the body in this example. Ionized acceptors balance charge in neighboring n-type drift silicon during blocking.");
    if(/drift/.test(r)) return result("drift",r,"This silicon carries on-state current and supports off-state voltage. Its local potential varies between the channel and the drain contact.");
    if(/body/i.test(r)) return result("sb",r,"The p-body has an ohmic tie to S and a rectifying junction to the n-drift region.");
    return empty(r);
  }
  function cmosSelection(pt, hit, logic) {
    const r=hit.region, pSide=pt.x<390, out=logic?"GATE":"OUT", input=logic?"INHIBIT":"IN";
    if(/dielectric/.test(r)) return result(pSide?"oxp":"oxn",r,"The dielectric separates "+input+" from the "+(pSide?"PMOS":"NMOS")+" surface.");
    if(/gate electrode/.test(r) || r===input+" interconnect") return terminal("in",r,"Both transistor gates connect to "+input+".");
    if(/drain/.test(r)||r===out+" interconnect") return terminal("out",r,"Both drains connect to "+out+".");
    if(/well tie|p\+ source|n-well/.test(r)) return terminal("vdd",r,"The PMOS source and n-well contact connect to VDD.");
    if(/substrate|n\+ source/.test(r)) return terminal("gnd",r,"The NMOS source and p-substrate contact connect to GND.");
    if(/surface/.test(r)) return result(pSide?"pchan":"nchan",r,pSide?"The PMOS channel connects VDD to the output when enhanced.":"The NMOS channel connects the output to GND when enhanced.");
    return empty(r);
  }
  function bcdSelection(ctx, pt, hit) {
    const r=hit.region;
    if(ctx.block==="logic") return cmosSelection(pt,hit,true);
    if(ctx.block==="sensor") {
      if(/emitter/i.test(r)) return terminal("gnd",r,"The grounded emitter is the reference for the sensor’s base–emitter voltage.");
      if(/base contact|collector sinker/i.test(r)) return terminal("sense",r,"The base contact and collector sinker share the sensor output net.");
      if(/base|collector/i.test(r)) return result("npn",r,"Carrier transport in the bipolar transistor sets its base–emitter voltage at the forced bias current.");
      if(/substrate/i.test(r)) return terminal("isolation",r,"The grounded p-substrate forms a junction-isolated boundary around the collector island.");
      if(/bias/.test(r)) return result("bias",r,"The nominal 10 µA source feeds the shorted base and collector.");
      return empty(r);
    }
    if(ctx.block==="output") {
      if(/drift|p-body/i.test(r) && !/channel|body tie/i.test(r)) {
        const nearbyRegions=[hit,...nearby("bcd",ctx,pt)];
        if(nearbyRegions.some(q=>q.region==="LDMOS p-body") && nearbyRegions.some(q=>q.region==="Lateral drift region"))
          return result("junction","Body–drift junction","The grounded p-body forms the diode anode. The n-drift region links its cathode to OUT.");
      }
      if(/oxide|dielectric/.test(r)) return result("oxide",r,"The oxide couples the gate or field plate to the underlying silicon.");
      if(/gate and field plate/i.test(r)) return terminal("g",r,"G is driven by the logic supply domain through the CMOS driver.");
      if(/channel/.test(r)) return result("channel",r,"The controlled channel feeds the lateral drift path into the output drain.");
      if(/drain/.test(r)) return terminal("d",r,"OUT is the power drain. The external load connects OUT to the bus supply.");
      if(/drift/.test(r)) return result("drift",r,"The lateral drift region supports the load voltage when the output is off.");
      if(/body tie|p-body/i.test(r)) return terminal("sb",r,"The power body and source share the grounded return.");
      if(/source/.test(r)) return terminal("s",r,"The low-side source is grounded.");
      if(/substrate/.test(r)) return result("substrate",r,"The grounded p-substrate forms the junction-isolation boundary around the power island.");
      return empty(r);
    }
    if(/sensor island/.test(r)) return result("sensor",r,"A diode-connected NPN supplies the temperature-dependent sense voltage.");
    if(/control island/.test(r)) return result("logic",r,"The comparator, enable logic and driver control the LDMOS gate from the logic supply.");
    if(/output island/.test(r)) return result("output",r,"The low-side LDMOS switches the bus-fed load to the common return.");
    if(/substrate|[Ii]solation/.test(r)) return result("isolation",r,"Grounded p-type isolation separates the device islands in this bulk BCD example.");
    return empty(r);
  }
  function selected(id,ctx,pt) {
    const hit=DeviceView.inspect(id,ctx,pt.x,pt.y);
    if(id==="bcd")return bcdSelection(ctx,pt,hit);
    if(id==="cmos")return cmosSelection(pt,hit,false);
    if(isPower(id))return powerSelection(id,ctx,pt,hit);
    return planarSelection(id,ctx,pt,hit);
  }

  function destination(id,ctx,key) {
    const to=(p,block) => p?{point:point(...p),...(block?{block}:{})}:null;
    if(id==="cmos"||id==="bcd"&&ctx.block==="logic") {
      return to({in:[251,137],out:[405,75],vdd:[125,166],gnd:[712,166],
        oxp:[251,150],oxn:[558,150],pchan:[251,158],nchan:[558,158]}[key]);
    }
    if(id==="bcd") {
      if(ctx.block==="sensor")return to({gnd:[385,166],sense:[515,167],npn:[448,184],bias:[620,80],isolation:[688,269]}[key]);
      if(ctx.block==="output")return to({g:[315,126],d:[685,169],s:[235,169],sb:[150,168],channel:[289,159],oxide:[315,150],drift:[503,193],substrate:[697,281],junction:[348,194]}[key]);
      const go={sensor:[[515,167],"sensor"],logic:[[251,137],"logic"],output:[[685,169],"output"],isolation:[[283,203],"die"]}[key];
      return go?to(go[0],go[1]):null;
    }
    if(!isPower(id)) {
      if(id==="moscap")return to({g:[410,127],b:[410,275],oxide:[410,148],channel:[410,154]}[key]);
      return to({g:[410,127],s:[198,166],d:[642,166],b:[106,163],channel:[417,155],oxide:[417,148],js:[200,185],jd:[640,185]}[key]);
    }
    const current=PowerSections.draw(id,ctx).defaultProbe;
    if(key==="channel")return {point:{...current}};
    const lateral=id==="ldmos", planar=id==="vdmos"||id==="superjunction";
    const bodyPoint=ctx.slice>=.025&&ctx.slice<=.975 ? [lateral?155:161,103] : [197,lateral?139:136];
    const common={g:lateral?[317,82]:[420,planar?82:112],d:lateral?[698,91]:[420,279],
      s:[184,90],sb:bodyPoint,drift:lateral?[520,160]:[490,212],substrate:[480,245],
      junction:lateral?[348,130]:planar?[184,154]:[184,148]};
    if(key==="oxide"){
      if(lateral)return to([310,93]);
      if(planar)return to([420,93]);
      if(id==="vmos") {
        const depth=71+43*(ctx.variant??.5);
        return to([319+101*21/depth+2,117]);
      }
      const half=id==="shield"?43:27+22*(ctx.variant??.5);
      return to([420-half+2,121]);
    }
    return to(common[key]);
  }

  // Hit paths extend the fine schematic strokes for mouse and touch selection.
  function pen(selectedKey) {
    return (key,title,markup,hit="",related=[]) => {
      const active=key===selectedKey||related.includes(selectedKey);
      return '<g class="tv-part'+(active?' tv-selected':'')+'" data-tv-target="'+key+'" role="button" tabindex="0" aria-label="'+esc(title)+'" aria-pressed="'+active+'">'+
        (hit?'<path class="tv-hit" d="'+hit+'"/>':'')+markup+'</g>';
    };
  }
  function symbolFet(id, selection, integrated=false) {
    const p=pen(selection.key),power=isPower(id)||integrated,pType=id==="pmos";
    const drain=integrated?"OUT / D":"D",source=integrated?"GND / S":"S";
    const group=[];
    if(power) {
      group.push(p("d","Drain contact",wire("M170 23V36")+contact(170,23)+schematicText(187,24,drain,"start"),"M170 22V36"));
      group.push(p("drift","Drain drift region",wire("M170 36v5m0 24v9")+'<rect x="164" y="41" width="12" height="24"/>'+schematicText(193,57,"Drift","start"),"M170 39v28"));
      group.push(p("junction","Body-to-drift junction",wire("M170 72h83v18m-10 0h20m-10 21v24h-83")+
        '<path d="M243 110h20l-10-18Z"/>'+schematicText(267,105,"Diode","start")+node(170,72)+node(170,135),"M185 72h68v63h-68"));
    } else {
      group.push(p("d","Drain contact",wire("M170 38v36")+contact(170,38)+schematicText(188,42,drain,"start"),"M170 36v36",["jd"]));
    }
    group.push(p("g",integrated?"CMOS-driven power gate":"Gate electrode",wire("M65 102h55m0-27v53")+contact(65,102)+schematicText(49,107,"G"),"M64 102h56m0-28v54"));
    // Oxide has no lead. Show a highlighted gate-to-channel gap when it is probed.
    group.push(p("oxide","Gate dielectric",'<rect class="tv-gap" x="123" y="80" width="9" height="45"/>',"M127 84v38"));
    group.push(p("channel","Gated channel",wire("M136 76v12m0 8v12m0 8v12M136 78h34v-5m-34 53h34v8"),"M136 74v56",["js","jd"]));
    group.push(p("s","Source contact",wire("M170 128v27")+contact(170,155)+schematicText(170,175,source),"M170 126v32",["js"]));
    const bodyTap=wire("M136 102h72");
    const bodyArrow=pType?'<path class="tv-arrow" d="M154 98l9 4-9 4Z"/>':'<path class="tv-arrow" d="M159 98l-9 4 9 4Z"/>';
    if(power) {
      group.push(p("sb","Source-to-body connection",bodyTap+bodyArrow+wire("M208 102v33h-38")+node(170,135)+schematicText(215,124,"B","start"),"M143 102h65v33h-38"));
    } else {
      group.push(p("b","Independent body contact",bodyTap+bodyArrow+wire("M208 102h30")+contact(238,102)+schematicText(256,107,"B"),"M145 102H238",["js","jd"]));
    }
    if(selection.key==="js"||selection.key==="jd") {
      const y=selection.key==="jd"?82:124;
      group.push('<ellipse class="tv-internal" cx="143" cy="'+y+'" rx="17" ry="11"/>');
    }
    if(selection.key==="substrate")group.push(schematicText(77,159,"Substrate"));
    return {art:group.join(""),width:316,height:184,name:power?"N-channel power MOSFET with body tied to source":pType?"Four-terminal PMOS":"Four-terminal NMOS"};
  }
  function symbolCap(selection) {
    const p=pen(selection.key);
    const art=[
      p("g","Gate electrode",wire("M145 25v45m-45 0h90")+contact(145,25)+schematicText(168,31,"G","start"),"M145 25v44m-44 1h88"),
      p("oxide","Gate dielectric",'<rect class="tv-gap" x="99" y="73" width="92" height="8"/>',"M104 77h82"),
      p("channel","Semiconductor surface charge",wire("M101 88q43-12 88 0"),"M101 88q43-12 88 0"),
      p("b","Bulk and body contact",wire("M145 83v43")+contact(145,126)+schematicText(168,132,"B","start"),"M145 95v31")
    ];
    return {art:art.join(""),width:296,height:148,name:"Two-terminal MOS capacitor"};
  }
  function symbolInverter(selection,logic) {
    const p=pen(selection.key),i=logic?"INHIBIT":"IN",o=logic?"GATE":"OUT";
    const art=[
      p("vdd","PMOS source and well contact",wire("M168 26v17h-29m19 0v18h-19")+'<path class="tv-arrow" d="M144 58l7 3-7 3Z"/>'+node(158,43)+schematicText(168,19,"VDD"),"M168 26v17h-29m19 0v18h-19"),
      p("gnd","NMOS source and substrate contact",wire("M139 144h29v20m-29-36h18v16")+'<path class="tv-arrow" d="M151 125l-7 3 7 3Z"/>'+node(157,144)+ground(168,165)+schematicText(199,172,"GND"),"M139 144h29v20m-29-36h18v16"),
      p("in","Common gate connection",wire("M49 94h37m0-34v68m0-68h26m8 0h5m0-13v27m-39 54h39m0-13v26")+
        '<circle cx="116" cy="60" r="4"/>'+node(86,94)+contact(49,94)+schematicText(49,81,i),"M49 94h37m0-34v68m0-68h34m-34 68h40"),
      p("oxp","PMOS gate oxide",'<rect class="tv-gap" x="127" y="47" width="7" height="29"/>',"M130 48v27"),
      p("oxn","NMOS gate oxide",'<rect class="tv-gap" x="127" y="114" width="7" height="29"/>',"M130 115v27"),
      p("pchan","PMOS channel",wire("M139 42v10m0 4v10m0 4v10m0-37h10m-10 36h29v15"),"M139 43v37"),
      p("nchan","NMOS channel",wire("M139 109v10m0 4v10m0 4v9m0-36h29V94m-29 50h10"),"M139 108v38"),
      p("out",logic?"Gate-driver output":"Output and load capacitor",wire("M168 94h69")+node(168,94)+contact(237,94)+schematicText(237,80,o),
        "M166 94h71")
    ];
    if(!logic)art.push(wire("M213 94v25m-10 0h20m-20 5h20m-10 0v23")+node(213,94)+ground(213,148)+schematicText(239,127,"Cₗ"));
    return {art:art.join(""),width:288,height:185,name:logic?"CMOS gate-driver output stage":"CMOS inverter and load capacitor"};
  }
  function symbolSensor(selection) {
    const p=pen(selection.key);
    const art=[
      p("bias","Sensor bias current",wire("M160 26v8m0 25v15")+'<circle cx="160" cy="46" r="12"/>'+wire("M160 39v14m-4-5 4 5 4-5")+schematicText(160,19,"VDD")+schematicText(185,50,"10 µA","start"),"M160 26v48"),
      p("sense","Shorted base and collector",wire("M160 74h-51v37h26M160 74h58")+node(160,74)+contact(218,74)+schematicText(219,65,"SENSE"),"M218 74H109v37h26"),
      p("npn","Bipolar sensor transistor",wire("M135 90v42m0-28 25-18V74m-25 45 25 18v2")+'<path class="tv-arrow" d="M157 136l-10-3 5-5Z"/>',
        "M135 89v43m0-27 24-18m-24 32 24 18"),
      p("gnd","Grounded emitter",wire("M160 138v14")+ground(160,153)+schematicText(183,158,"GND","start"),"M160 137v18"),
      p("isolation","Junction-isolated substrate",wire("M78 132v19")+ground(78,152)+schematicText(78,123,"Isolation"),"M78 132v20")
    ];
    return {art:art.join(""),width:290,height:174,name:"Diode-connected bipolar temperature sensor"};
  }
  function symbolBcd(selection) {
    const p=pen(selection.key);
    const box=(x,y,w,t)=>'<rect class="tv-box" x="'+x+'" y="'+y+'" width="'+w+'" height="36" rx="4"/>'+schematicText(x+w/2,y+22,t);
    return {width:344,height:148,name:"Protected low-side switch",art:[
      p("sensor","Open the bipolar sensor",box(7,57,65,"NPN")+wire("M40 39v17m32 19h31")+schematicText(39,32,"VDD")+schematicText(87,66,"VBE"),"M11 75h58"),
      p("logic","Open the CMOS control",box(108,57,80,"Control")+wire("M148 39v17m40 19h30")+schematicText(147,32,"Enable")+schematicText(204,66,"G"),"M112 75h72"),
      p("output","Open the LDMOS output",box(220,57,65,"LDMOS")+wire("M252 57V43h43m-43 0v-9")+
        '<rect x="247" y="14" width="10" height="20"/>'+wire("M252 14V9h22")+schematicText(282,13,"VBUS","start")+node(252,43)+contact(296,43)+schematicText(305,47,"OUT","start"),"M224 75h57"),
      p("isolation","Locate the grounded isolation",wire("M40 94v18h212V94m-104 0v18m0 0v7")+node(148,112)+ground(148,120)+schematicText(168,132,"GND","start"),"M41 111h212")
    ].join("")};
  }
  function circuit(id,ctx,sel) {
    if(id==="moscap")return symbolCap(sel);
    if(id==="cmos"||id==="bcd"&&ctx.block==="logic")return symbolInverter(sel,id==="bcd");
    if(id==="bcd"&&ctx.block==="sensor")return symbolSensor(sel);
    if(id==="bcd"&&ctx.block!=="output")return symbolBcd(sel);
    return symbolFet(id,sel,id==="bcd");
  }

  const stageNotes = {
    vdmos:"Electrons turn under a planar gate, pass between the two p-bodies and travel toward the backside drain.",
    vmos:"The gated channel follows the sloped wall of the V-groove before entering the drift layer.",
    trench:"The channel runs down the trench sidewall alongside the p-body. Electrons exit below the body into the drift layer.",
    shield:"The upper trench electrode controls the channel. The separate lower shield connects to source.",
    superjunction:"The planar channel feeds an n pillar. Neighboring p pillars help balance charge in the blocking state.",
    ldmos:"The channel and drift path carry electrons laterally to a top-side drain. The gate extends over field oxide."
  };
  const palette={n:"#a7cadd",nPlus:"#70accd",p:"#dea7a0",gate:"#536b74",oxide:"#eac376",path:"#076b5d",line:"#527173"};
  const solid=(x,y,w,h,color)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+color+'"/>';
  const filled=(d,color)=>'<path d="'+d+'" fill="'+color+'"/>';
  function dieMap(id) {
    const lateral=id==="ldmos";
    let drawing='<rect x="12" y="16" width="135" height="91" rx="4" fill="#e1ebe7" stroke="#6f8982"/>'+
      '<rect x="19" y="23" width="121" height="77" rx="2" fill="#eff4ef" stroke="#a6b9b0"/>';
    for(let i=0;i<9;i++) drawing+=solid(25+i*12,29,8,59,i%2&&lateral?"#90b8c7":"#bacdc1");
    if(lateral) {
      drawing+=solid(25,30,101,9,"#adc7b7")+solid(34,80,102,9,"#8fb6ca");
    } else {
      drawing+='<rect x="25" y="30" width="103" height="59" rx="3" fill="#aec5ba" opacity=".82"/>';
      drawing+=solid(22,33,4,63,palette.oxide)+solid(22,92,107,4,palette.oxide);
    }
    drawing+=solid(23,27,18,16,palette.gate);
    drawing+='<rect x="70" y="50" width="24" height="18" rx="1" fill="none" stroke="#087461" stroke-width="2.3"/>'+
      '<path d="M94 53l58-13h17M127 83l25 7h17" fill="none" stroke="#598479" stroke-width="1.25"/>'+
      schematicText(175,44,"Selected cell array","start")+schematicText(175,94,lateral?"Top drain bus":"Top source metal","start")+
      '<path d="M31 27v-8h123l14 3" fill="none" stroke="#598479" stroke-width="1.1"/>'+schematicText(175,25,"Gate pad","start");
    if(lateral)drawing+=schematicText(175,69,"S and D on top","start");
    else drawing+=schematicText(175,69,"D on the backside","start");
    return drawing;
  }
  function cellCrossSection(id) {
    const {n,nPlus,p,gate,oxide,path}=palette;
    let d=solid(0,27,80,53,n);
    let route;
    if(id==="ldmos") {
      d+=solid(0,61,80,19,p)+filled("M0 27h28l-2 10-6 10H0z",p)+solid(7,27,7,5,nPlus)+solid(64,27,11,6,nPlus)+
        solid(12,24,22,3,oxide)+solid(31,19,21,8,oxide)+filled("M12 21h20v-4h19v3H34v4H12z",gate)+solid(3,23,8,4,gate)+solid(66,23,7,4,gate);
      route="M8 29h18q12 8 21 9t22-8";
    } else {
      d+=solid(0,74,80,6,nPlus)+solid(0,80,80,4,gate);
      if(id==="vdmos"||id==="superjunction"){
        if(id==="superjunction")d+=solid(8,42,14,32,p)+solid(58,42,14,32,p);
        d+=filled("M0 27h28v6q-1 10-13 11H0zm80 0H52v6q1 10 13 11h15z",p)+
          solid(5,27,12,4,nPlus)+solid(63,27,12,4,nPlus)+solid(15,24,50,3,oxide)+solid(15,19,50,5,gate)+
          solid(0,22,13,5,gate)+solid(67,22,13,5,gate);
        route="M12 29h16q11 0 11 16v26";
      } else {
        d+=solid(0,27,80,17,p)+solid(6,27,28,5,nPlus)+solid(46,27,28,5,nPlus);
        if(id==="vmos"){
          d+=filled("M22 25h36L40 58Z",oxide)+filled("M25 25h30L40 52Z",gate);route="M19 29h4l8 15q-1 12 1 27";
        }else {
          d+=solid(31,24,18,38,oxide)+solid(33,24,14,id==="shield"?20:35,gate);
          if(id==="shield")d+=solid(35,48,10,10,gate);
          route="M21 29h8v16q-3 13-3 26";
        }
        d+=solid(0,22,18,5,gate)+solid(62,22,18,5,gate);
      }
    }
    return {d,route};
  }
  function cellMap(id) {
    const cell=cellCrossSection(id);
    let markup='';
    for(let i=0;i<3;i++) {
      markup+='<g transform="translate('+(21+i*86)+' 4)">'+cell.d;
      if(i===1)markup+='<path d="'+cell.route+'" fill="none" stroke="'+palette.path+'" stroke-width="2.2" stroke-linecap="round"/>';
      markup+="</g>";
    }
    markup+='<rect x="105" y="17" width="84" height="76" rx="3" fill="none" stroke="#087461" stroke-width="1.75" stroke-dasharray="4 3"/>'+
      schematicText(145,110,"Selected cell · forward electron path");
    return markup;
  }
  function scaleMarkup(id,level,zoom,open) {
    const radio=(value,label)=>'<button type="button" data-tv-level="'+value+'" aria-pressed="'+(level===value)+'">'+label+'</button>';
    let plate='';
    if(level!=="channel"){
      const die=level==="die";
      plate='<svg class="tv-map" viewBox="0 0 304 116" role="img" aria-label="'+(die?"Die top view and shared electrodes":"Three repeated cell sections with a selected channel")+'">'+(die?dieMap(id):cellMap(id))+'</svg>';
    }
    const notes=level==="die"?(id==="ldmos"?"Parallel fingers connect the top-side source and drain buses.":"Front-side gate and source metallization serve many parallel cells. The n+ backside connects them to D."):stageNotes[id];
    const link=PowerSections.info[id].source;
    return '<details class="tv-scale"'+(open?' open':'')+'><summary>Power-cell navigator</summary><div class="tv-scale-body">'+
      '<div class="tv-levels" role="group" aria-label="Physical scale">'+radio("die","Die")+radio("array","Cell array")+radio("channel","Focus channel")+'</div>'+
      '<div class="tv-scale-grid">'+plate+'<div><p>'+esc(notes)+'</p><p class="tv-muted">'+
      (level==="channel"&&zoom?'The live cross-section is centered on the selected channel. ': '')+
      'Geometry is schematic. The DC curves share a terminal model across cells. Active area and voltage class are unspecified.</p>'+
      '<a href="'+esc(link)+'" target="_blank" rel="noopener">Geometry reference</a></div></div></div></details>';
  }

  function assetStyle() {
    if(document.getElementById("station-topology-style"))return;
    const s=document.createElement("style");s.id="station-topology-style";
    s.textContent=`
      .tv-panel{border-top:1px solid var(--rule,#d7e1dd);padding:12px 16px;color:var(--ink,#192f32);font-size:.9rem}
      .tv-panel h3{font-size:.96rem;margin:0 0 3px;font-weight:650}
      .tv-panel p{margin:3px 0;line-height:1.46}
      .tv-pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,205px),1fr));gap:8px 18px;align-items:center}
      .tv-scheme{display:block;margin:auto;width:100%;max-width:330px;height:145px}
      .tv-scheme path,.tv-scheme circle,.tv-scheme rect,.tv-scheme ellipse{fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
      .tv-scheme .tv-part{color:#47605d;cursor:pointer}
      .tv-scheme .tv-selected{color:#007852}
      .tv-scheme .tv-part:focus-visible{outline:2px solid #007852;outline-offset:2px}
      .tv-scheme .tv-part:hover{color:#007852}
      .tv-scheme text,.tv-map text{fill:currentColor;stroke:none;font:600 13px "Segoe UI",system-ui,sans-serif}
      .tv-scheme .tv-node,.tv-scheme .tv-arrow{fill:currentColor}
      .tv-scheme .tv-contact,.tv-scheme .tv-box{fill:#f8fbf9}
      .tv-scheme .tv-part.tv-selected path:not(.tv-hit),.tv-scheme .tv-part.tv-selected circle,.tv-scheme .tv-part.tv-selected rect{stroke-width:3}
      .tv-scheme .tv-selected .tv-box,.tv-scheme .tv-selected .tv-contact{fill:#d7efdc}
      .tv-scheme .tv-part .tv-gap{fill:transparent;stroke:none}
      .tv-scheme .tv-selected .tv-gap{fill:#d7a845;fill-opacity:.65;stroke:#987226;stroke-width:1}
      .tv-scheme .tv-internal{stroke:#007852;stroke-width:2;stroke-dasharray:3 3}
      .tv-scheme .tv-part .tv-hit{stroke:transparent;stroke-width:15;fill:none;pointer-events:stroke}
      .tv-probe{font-weight:650;color:#145c4d}
      .tv-muted{color:var(--dim,#506365);font-size:.82rem}
      .tv-scale{border-top:1px solid var(--rule,#d7e1dd);margin-top:8px}
      .tv-scale summary{padding-top:10px;cursor:pointer;color:#28574f;font-weight:650}
      .tv-scale-body{padding-top:8px}
      .tv-levels{display:flex;align-items:center;gap:5px;flex-wrap:wrap}
      .tv-levels button{min-height:32px;padding:3px 10px;border:1px solid #b3ccc0;color:#37564b;background:#fff;border-radius:5px;font:600 .82rem "Segoe UI",sans-serif;cursor:pointer}
      .tv-levels button[aria-pressed=true]{background:#e0f2e8;color:#095b46;border-color:#88b29b}
      .tv-map{display:block;width:100%;max-width:325px;max-height:125px;color:#36534c}
      .tv-map text{font-size:12px}
      .tv-scale-grid{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:7px}
      .tv-scale-grid>.tv-map,.tv-scale-grid>div{flex:1 1 200px}
      .tv-scale-grid a{font-size:.82rem;color:#11644f}
    `;
    document.head.append(s);
  }
  function render(host, opts, onNavigate) {
    if(!host || !opts || !opts.ctx)return;
    assetStyle();
    const {id,ctx,point:probe,probeKey="A",view="section",zoom=false}=opts;
    let session=hosts.get(host);
    if(!session) {
      session={key:"",opts,onNavigate};
      hosts.set(host,session);
      host.addEventListener("click",event=>{
        const btn=event.target.closest("[data-tv-level],[data-tv-target]");
        if(btn && host.contains(btn)){event.stopPropagation();activate(host,btn);}
      });
      host.addEventListener("keydown",event=>{
        if(event.key!=="Enter" && event.key!==" ")return;
        const group=event.target.closest("[data-tv-target]");
        if(group){
          event.preventDefault();event.stopPropagation();activate(host,group);
        }else if(event.target.closest("button,summary"))event.stopPropagation();
      });
      host.addEventListener("toggle",event=>{
        if(event.target.matches(".tv-scale") && event.target.isConnected){
          const key=hosts.get(host).opts.id;
          if(scaleByDevice.has(key))scaleByDevice.get(key).open=event.target.open;
        }
      },true);
    }
    session.opts=opts;session.onNavigate=onNavigate;
    if(isPower(id) && !scaleByDevice.has(id))scaleByDevice.set(id,{level:"die",open:false});
    const scale=scaleByDevice.get(id);
    const selection=view==="layout"||!probe?result("","Top view","Move the A–A′ line to select a slice, or select a symbol terminal to locate its contact."):
      selected(id,ctx,probe);
    const key=[id,ctx.block,view,zoom,selection.key,selection.title,selection.description,probeKey,scale?.level].join("|");
    if(session.key===key)return;
    session.key=key;
    const focus=host.contains(document.activeElement)?document.activeElement:null;
    const restore=focus?.dataset.tvTarget?['tv-target',focus.dataset.tvTarget]:focus?.dataset.tvLevel?['tv-level',focus.dataset.tvLevel]:null;
    const open=host.querySelector(".tv-scale")?.open ?? scale?.open;
    const diagram=circuit(id,ctx,selection);
    host.innerHTML='<section class="tv-panel" aria-label="Terminal schematic"><div class="tv-pair">'+
      '<svg class="tv-scheme" viewBox="0 0 '+diagram.width+' '+diagram.height+'" role="group" aria-label="'+esc(diagram.name)+'">'+diagram.art+'</svg>'+
      '<div><h3>Terminal schematic</h3><p class="tv-probe">'+(view==="layout"?'':('Probe '+esc(probeKey)+' · '))+esc(selection.title)+'</p>'+
      '<p>'+esc(selection.description)+'</p><p class="tv-muted">Select a terminal or element to locate it in the section.</p></div></div>'+
      (scale?scaleMarkup(id,scale.level,zoom,open):'')+'</section>';
    if(restore)host.querySelector('[data-'+restore[0]+'="'+restore[1]+'"]')?.focus({preventScroll:true});
  }
  function activate(host,el) {
    const s=hosts.get(host);
    const {id,ctx}=s.opts,level=el.dataset.tvLevel;
    if(level) {
      const scale=scaleByDevice.get(id);
      if(!scale)return;
      scale.level=level;scale.open=true;
      if(level==="channel"){
        const dest=destination(id,ctx,"channel");
        s.onNavigate?.({...dest,zoom:true});
        const live=document.getElementById("silicon-view");
        if(live && (live.getBoundingClientRect().bottom<0||live.getBoundingClientRect().top>innerHeight))live.scrollIntoView({block:"center"});
      }
      if(host.isConnected)render(host,s.opts,s.onNavigate);
      return;
    }
    const dest=destination(id,ctx,el.dataset.tvTarget);
    if(dest)s.onNavigate?.(dest);
  }
  window.StationTopology={render};
})();
