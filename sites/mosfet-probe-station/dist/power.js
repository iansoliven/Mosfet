/* Schematic silicon power cells. Distances, densities and field overlays are illustrative. */
(() => {
  "use strict";
  const P = { n: "#8daabd", nplus: "#70b4df", p: "#da9d94", pplus: "#b87576",
    oxide: "#ebc377", metal: "#52697b", gate: "#52697b", dark: "#243642",
    text: "#172e3a", lead: "#9eabb9", paper: "#e1eaf2", field: "#9359be", channel: "#17648b" };
  const left = 88, right = 752, middle = 420, top = 96, buffer = 259, bottom = 283;
  const bounds = {x:left, y:top, width:right-left, height:bottom-top,
    x0:left, x1:right, y0:top, y1:bottom, minX:left,maxX:right,minY:top,maxY:bottom};
  const info = {
    vdmos: {
      name:"Planar VDMOS",description:"A planar gate controls two surface channels. Electrons turn downward through the opening between the p-bodies and reach a backside drain.",
      lesson:"Follow a channel under the top gate, then follow the bend into the JFET neck. A narrower neck constricts the on-state path.",variation:"JFET neck width",variantLow:"Narrow neck",variantHigh:"Wide neck",
      source:"https://www.onsemi.com/pub/Collateral/AN-9010.pdf"},
    vmos: {
      name:"V-groove MOSFET",description:"A gate lines a V-shaped groove. Each angled wall crosses the n+ source, the p-body and the n-type drift region.",
      lesson:"Probe the sloped silicon sidewall where it crosses the p-body. In blocking, equipotentials crowd near the groove tip.",variation:"Groove depth",variantLow:"Shallow groove",variantHigh:"Deep groove",
      source:"https://www.onsemi.com/pub/Collateral/AN-9010.pdf"},
    trench: {
      name:"Trench MOSFET",description:"The gate sits in an insulated trench. Its vertical sidewall channel connects a top source diffusion to the lightly doped drift region.",
      lesson:"The inversion path ends at the bottom of the p-body even though the trench extends deeper. Probe the lower gate corner under blocking bias.",variation:"Trench width",variantLow:"Narrow trench",variantHigh:"Wide trench",
      source:"https://www.onsemi.com/pub/Collateral/AN-9010.pdf"},
    shield: {
      name:"Shielded trench",description:"An upper gate controls the channel. A second electrode, connected to the source, extends deeper into the drift region.",
      lesson:"Inspect the oxide between the gate and the lower shield. The shield intercepts part of the gate–drain field and redistributes the blocking field.",variation:"Shield depth",variantLow:"Short shield",variantHigh:"Long shield",
      source:"https://www.onsemi.com/download/application-notes/pdf/an-4158.pdf"},
    superjunction: {
      name:"Superjunction MOSFET",description:"Pillars of opposite doping share the drift layer. Reverse bias depletes the pillars laterally as well as vertically.",
      lesson:"Move from a p pillar into its n neighbor. Their integrated dopant charges influence blocking-field uniformity. On-state electrons travel down n-type silicon.",variation:"P-pillar width",variantLow:"Narrow p pillar",variantHigh:"Wide p pillar",
      source:"https://www.infineon.com/assets/row/public/documents/24/42/infineon-applicationnote-mosfet-coolmos-cp-applicationnotes-en.pdf"},
    ldmos: {
      name:"Lateral DMOS",description:"Both source and drain are contacted from above. The gate controls a short surface channel next to a longer lateral drift region.",
      lesson:"Follow the field plate from the thin gate oxide onto the thicker field oxide. Vary plate length and observe where the blocking-field contours bend.",variation:"Field-plate length",variantLow:"Short plate",variantHigh:"Long plate",
      source:"https://www.st.com/resource/en/application_note/an1226-understanding-ldmos-device-fundamentals-stmicroelectronics.pdf"}
  };
  const clamp = (n,a,b) => Math.min(b,Math.max(a,n));
  const num = (v,f=0) => Number.isFinite(Number(v)) ? Number(v) : f;
  const f = n => +n.toFixed(2);
  function fraction(v, fallback) {
    if (v == null || !Number.isFinite(Number(v))) return fallback;
    const n=Number(v);
    return clamp(n>1 ? n/100 : n,0,1);
  }
  function xml(s) {
    return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
  }
  const pts = list => list.map(p => f(p[0])+","+f(p[1])).join(" ");
  const rectPoints = (x,y,w,h) => [[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
  function roundedPocket(x0,x1,y,d,r=13) {
    r=Math.min(r,(x1-x0)/2,d);
    return [[x0,y],[x1,y],[x1,y+d-r],[x1-r*.12,y+d-r*.52],[x1-r*.43,y+d-r*.16],
      [x1-r,y+d],[x0+r,y+d],[x0+r*.43,y+d-r*.16],[x0+r*.12,y+d-r*.52],[x0,y+d-r]];
  }
  function inShape(x,y,polygon) {
    let inside=false;
    for (let a=0,b=polygon.length-1;a<polygon.length;b=a++) {
      const p=polygon[a],q=polygon[b];
      if ((p[1]>y)!==(q[1]>y) && x < (q[0]-p[0])*(y-p[1])/(q[1]-p[1])+p[0]) inside=!inside;
    }
    return inside;
  }
  function text(x,y,s,sz=13,fill=P.text,weight=610,anchor="middle") {
    return '<text x="'+f(x)+'" y="'+f(y)+'" fill="'+fill+'" font-family="Inter,Segoe UI,Arial,sans-serif" font-size="'+sz+'" font-weight="'+weight+'" text-anchor="'+anchor+'" pointer-events="none">'+xml(s)+'</text>';
  }
  function stroke(d,color,width,opacity=1,extra="") {
    return '<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="'+f(width)+'" opacity="'+f(opacity)+'" stroke-linecap="round" stroke-linejoin="round" '+extra+'/>';
  }
  function vector(x1,y1,x2,y2,weight=1.65,alpha=.93) {
    const dx=x2-x1,dy=y2-y1,len=Math.hypot(dx,dy);
    if (len<2) return "";
    const ux=dx/len,uy=dy/len,h=Math.min(len*.38,5.8),span=h*.58;
    const tailx=x2-ux*h,taily=y2-uy*h;
    return stroke("M"+f(x1)+" "+f(y1)+"L"+f(x2)+" "+f(y2),P.field,weight,alpha)+
      '<polygon points="'+pts([[x2,y2],[tailx-uy*span,taily+ux*span],[tailx+uy*span,taily-ux*span]])+'" fill="'+P.field+'" opacity="'+f(alpha)+'"/>';
  }
  function build(id,ctx={}) {
    if (!info[id]) id="vdmos";
    const variant=fraction(ctx.variant,.5),slice=fraction(ctx.slice,.5),ch=clamp(num(ctx.channel),0,1);
    const vd=num(ctx.vd,.1),vg=num(ctx.vg,0);
    const off=ctx.blocking===undefined ? ch<.13 : !!ctx.blocking;
    const forwardDiode=vd<-.35 && ch<.2;
    const drainExc=clamp(Math.log1p(Math.max(0,vd))/Math.log(11),0,1);
    const fieldBias=clamp(.10+drainExc*(off?.9:.46)-(forwardDiode?.09:0),0,1);
    // Each illustrated cell has a repeating body-contact opening along the third axis.
    // A transverse cut through a rounded end of that opening sees a narrower p+ tap.
    const tapHalf=32*Math.sqrt(Math.max(0,1-Math.pow((slice-.5)/.48,2)));
    const tapVisible=tapHalf>2;
    const regions=[],surface=[],labels=[],paths=[],diodePaths=[],contours=[],vectors=[],depletion=[];
    let defaultProbe={x:344,y:98};
    const px="pws-"+id;
    const definitions='<defs><pattern id="'+px+'-metal" width="9" height="9" patternUnits="userSpaceOnUse"><path d="M-2 2L2 -2M0 9L9 0M7 11L11 7" fill="none" stroke="#c3d2dc" stroke-opacity=".18" stroke-width=".75"/></pattern><pattern id="'+px+'-drift" width="15" height="15" patternUnits="userSpaceOnUse"><circle cx="3" cy="4" r=".7" fill="#274b65" opacity=".19"/></pattern></defs>';
    const detail = {
      drift:"Lightly doped n-type material carries electrons in the on state and supports much of the applied blocking voltage.",
      body:"The p-body supplies the silicon surface that inverts beneath the gate. Its junction with n-type drift silicon forms the body diode.",
      tap:"A heavily doped p+ implant provides an ohmic connection between source metal and the p-body.",
      source:"The n+ source diffusion supplies electrons to the inversion layer.",
      sourceMetal:tapVisible?"Source metal contacts both the n+ source and the p+ body tap in this section.":"This cut misses the periodic body-tap opening. The source and body remain connected elsewhere along the cell.",
      oxide:"Gate dielectric separates the conductive gate from silicon. Its electric field changes charge at the adjacent silicon surface.",
      gate:"The gate electrode establishes an electric field across its dielectric.",
      channel:"An inverted layer on the p-body surface connects the n+ source to the n-type drift region.",
      substrate:"The heavily doped n+ substrate conducts electrons to the backside drain contact.",
      drain:"The drain contact collects electrons under positive drain bias."
    };
    function part(poly,kind,region,detailText,fill,patternName="") {
      const coords=pts(poly);
      surface.push('<polygon points="'+coords+'" fill="'+fill+'" stroke="'+P.dark+'" stroke-width=".9" stroke-linejoin="round"/>');
      if (patternName) surface.push('<polygon points="'+coords+'" fill="url(#'+px+'-'+patternName+')" pointer-events="none"/>');
      regions.push({poly,kind,region,detail:detailText});
    }
    function block(x,y,w,h,kind,name,descr,fill,patternName="") { part(rectPoints(x,y,w,h),kind,name,descr,fill,patternName); }
    function label(x,y,s,sz,fill,weight,anchor) { labels.push(text(x,y,s,sz,fill,weight,anchor)); }
    function contact(x,topOfMetal,title,offset=0) {
      const topEnd=54;
      const cx=x+offset;
      const d=offset?"M"+cx+" "+topEnd+"V63L"+x+" 74V"+topOfMetal:"M"+x+" "+topEnd+"V"+topOfMetal;
      labels.push(stroke(d,P.lead,1.5));
      labels.push('<circle cx="'+cx+'" cy="'+topEnd+'" r="3.3" fill="#192c3b" stroke="'+P.paper+'" stroke-width="1.3"/>');
      label(cx,43,title,15,P.paper,620);
    }
    function bottomContact() {
      block(left,buffer,right-left,15,"nplus","n+ drain substrate",detail.substrate,P.nplus);
      block(left,buffer+15,right-left,9,"metal","Backside drain metal",detail.drain,P.metal,"metal");
      label(right-13,buffer+11,"n+ substrate",11,P.text,600,"end");
      labels.push(stroke("M420 283V301",P.lead,1.45),'<circle cx="420" cy="301" r="3" fill="#192c3b" stroke="'+P.paper+'" stroke-width="1.2"/>');
      label(420,321,"Drain",15,P.paper,620);
    }
    function tap(x) {
      if(tapVisible) {
        part(roundedPocket(x-tapHalf,x+tapHalf,top,19,5),"pplus","p+ body tap",detail.tap,P.pplus);
        if(tapHalf>18) label(x,109,"p+",11);
      } else {
        block(x-18,top-2,36,2,"oxide","Insulation above body","The body-contact opening lies outside this cut. The source/body short occurs in another section.",P.oxide);
      }
    }
    function sourceStrap(x0,x1) {
      block(x0,top-12,x1-x0,12,"metal","Source metal",detail.sourceMetal,P.metal,"metal");
    }
    function channel(d,poly) {
      if(ch>.015){
        const width=1.25+4.5*ch;
        surface.push(stroke(d,"#124757",width+1.2,.25+.7*ch));
        surface.push(stroke(d,"#14af9f",width,.22+.78*ch));
      }
      regions.push({poly,kind:ch>.12?"channel":"body",region:ch>.12?"Inversion channel":"Gated p-body surface",
        detail:ch>.12?detail.channel:"The local gate field controls surface charge. Raising gate voltage can create an electron inversion layer here."});
    }
    function fieldContour(d,i) {
      contours.push(stroke(d,"#80569e",i===0?1.8:1.25,clamp(.37+fieldBias*.27-i*.035,.20,.75)));
    }
    function chargeArea(d) {
      depletion.push('<path d="'+d+'" fill="#a782b9" opacity="'+f(.18+fieldBias*.19)+'" stroke="#73508d" stroke-dasharray="5 4" stroke-width="1.15"/>');
    }
    function fixed(x,y,sign) {
      depletion.push(text(x,y,sign,12,"#583e6a",740));
    }
    function baseDrift() {
      block(left,top,right-left,buffer-top,"n","n− drift region",detail.drift,P.n,"drift");
    }
    function planar() {
      const sj=id==="superjunction",neck=sj?114:67+variant*86,e=middle-neck/2,es=middle+neck/2;
      const srcEnd=e-40, depth=58, p1=254,p2=2*middle-p1;
      const pillarWidth=52+variant*35;
      baseDrift();
      if(sj) for(const cx of [p1,p2]) {
        part(roundedPocket(cx-pillarWidth/2,cx+pillarWidth/2,top+27,buffer-top-30,8),"p","p compensation pillar",
          "This p-type pillar joins the p-body. Under reverse bias it depletes laterally against neighboring n-type silicon.",P.p);
        label(cx,218,"p pillar",12);
      }
      for(const side of [0,1]) {
        const mirror=x=>side?2*middle-x:x;
        const body=[[left,top],[e,top],[e,top+18],[e-4,top+36],[e-15,top+51],[e-34,top+depth],[left,top+depth]].map(([x,y])=>[mirror(x),y]);
        part(body,"p","p-body",detail.body,P.p);
        const sx=mirror(srcEnd),sx0=mirror(205);
        part(roundedPocket(Math.min(sx,sx0),Math.max(sx,sx0),top,22,5),"nplus","n+ source diffusion",detail.source,P.nplus);
        tap(mirror(162));
        sourceStrap(Math.min(mirror(left+10),mirror(srcEnd-8)),Math.max(mirror(left+10),mirror(srcEnd-8)));
        label(mirror((srcEnd+206)/2),111,"n+ source",12);
        label(mirror(203),139,"p-body",13);
        let start=mirror(srcEnd-10),exit=mirror(e+4),output=mirror(390-(sj?8:0));
        paths.push("M"+f(start)+" 103 Q"+f(mirror(srcEnd-2))+" 98 "+f(mirror(srcEnd+3))+" 98 L"+f(exit)+" 98 Q"+f(mirror(e+21))+" 99 "+f(mirror(e+24))+" 126 Q"+f(output)+" 181 "+f(output)+" 270");
        const dx=mirror(tapVisible?163:181), dxEnd=mirror(sj?193:197);
        diodePaths.push("M"+f(dx)+" 103 Q"+f(dx)+" 135 "+f(dxEnd)+" 165 T"+f(dxEnd)+" 269");
        const channelD="M"+f(mirror(srcEnd))+" 98H"+f(mirror(e));
        channel(channelD,[[mirror(srcEnd),top],[mirror(e),top],[mirror(e),top+6],[mirror(srcEnd),top+6]]);
        const wy=top+depth,ext=6+fieldBias*38;
        chargeArea("M"+f(mirror(left+2))+" "+(wy-3)+"H"+f(mirror(e-37))+"Q"+f(mirror(e-8))+" "+(wy-4)+" "+f(mirror(e))+" 115L"+f(mirror(e+ext*.5))+" 117Q"+f(mirror(e+ext*.57))+" "+f(wy+ext)+" "+f(mirror(e-22))+" "+f(wy+ext)+"H"+f(mirror(left+2))+"Z");
        for(let i=0;i<4;i++) {
          const dy=7+i*(6+fieldBias*4);
          fieldContour("M"+f(mirror(left+7))+" "+f(wy+dy)+" H"+f(mirror(e-30))+" Q"+f(mirror(e+dy*.68))+" "+f(wy+dy-1)+" "+f(mirror(e+dy*.72))+" "+f(118+dy*.14),i);
        }
        for(const x of [146,213,e-55]) {
          const rise=8+fieldBias*25;
          vectors.push(vector(mirror(x),wy+rise+11,mirror(x),wy+8,1.45,.73));fixed(mirror(x+6),wy+15,"+");
        }
        if(vg>.2) for(const x of [srcEnd+9,srcEnd+27]) vectors.push(vector(mirror(x),84,mirror(x),102+Math.min(vg,8)*.6,1.45));
        if(ch>.1&&Math.abs(vd)>.005) {
          const a=mirror(srcEnd+5),b=mirror(e-5);
          vectors.push(vd>0?vector(b,100,a,100,1.4):vector(a,100,b,100,1.4));
        }
        if(sj) {
          const cx=side?p2:p1,lp=cx-pillarWidth/2,rp=cx+pillarWidth/2,spread=3+fieldBias*19;
          for(const boundary of [lp,rp]) {
            chargeArea("M"+f(boundary-spread)+" 156H"+f(boundary+spread)+"V252H"+f(boundary-spread)+"Z");
            for(const y of [178,222,244]) {
              const direction=boundary===lp?1:-1;
              vectors.push(vector(boundary-direction*(8+fieldBias*14),y,boundary+direction*5,y,1.2,.8));
            }
          }
        }
      }
      block(srcEnd-3,top-6,2*(middle-srcEnd)+6,6,"oxide","Gate oxide",detail.oxide,P.oxide);
      block(srcEnd-3,top-18,2*(middle-srcEnd)+6,12,"gate","Planar gate electrode",detail.gate,P.gate,"metal");
      contact(184,top-12,"Source / body");contact(middle,top-18,"Gate");contact(656,top-12,"Source");
      if(sj) label(middle,208,"n pillar",13);
      else {label(526,218,"n− drift region",14);label(middle,126,"JFET neck",11);}
      defaultProbe={x:f(srcEnd+18),y:98};
      bottomContact();
    }
    function recessed() {
      const v=id==="vmos", shield=id==="shield";
      const half=v?101:(shield?43:27+22*variant), wallL=middle-half, wallR=middle+half;
      const depth=v?71+43*variant:(shield?95+38*variant:91);
      const by=top+depth,bodyDepth=52,bodyBottom=top+bodyDepth;
      const edge=(dy)=>v?wallL+half*dy/depth:wallL;
      baseDrift();
      block(left,top,right-left,bodyDepth,"p","p-body",detail.body,P.p);
      const sx=wallL-110,near=wallL+(v?40:5);
      for(const side of [0,1]) {
        const m=x=>side?2*middle-x:x;
        const lo=Math.min(m(sx),m(near)),hi=Math.max(m(sx),m(near));
        part(roundedPocket(lo,hi,top,21,4),"nplus","n+ source diffusion",detail.source,P.nplus);
        tap(m(161));sourceStrap(Math.min(m(left+10),m(wallL-12)),Math.max(m(left+10),m(wallL-12)));
        label(m(wallL-58),110,"n+ source",12);label(m(213),136,"p-body",13);
      }
      if(v) {
        part([[wallL,top-7],[wallR,top-7],[wallR,top],[middle,by],[wallL,top]],"oxide","V-groove oxide",detail.oxide,P.oxide);
        part([[wallL+6,top-7],[wallR-6,top-7],[wallR-6,top-1],[middle,by-8],[wallL+6,top-1]],"gate","V-groove gate",detail.gate,P.gate,"metal");
      } else {
        part(roundedPocket(wallL,wallR,top-7,depth+7,12),"oxide","Trench dielectric",detail.oxide,P.oxide);
        const gateBot=shield?bodyBottom+6:by-6;
        part(roundedPocket(wallL+5,wallR-5,top-7,gateBot-top+7,7),"gate","Trench gate electrode",detail.gate,P.gate,"metal");
        if(shield) {
          part(roundedPocket(wallL+10,wallR-10,gateBot+9,by-8-(gateBot+9),8),"metal","Source-connected shield",
            "A lower electrode tied to source outside this cut intercepts drain-side field. An inter-electrode dielectric separates it from the gate.",P.metal,"metal");
          label(middle,gateBot+25,"Shield",12,"#f2f5f6");
        }
      }
      for(const side of [0,1]) {
        const m=x=>side?2*middle-x:x;
        const x0=edge(5)-3,xs=edge(20)-2,xe=edge(bodyDepth)-2;
        const xEnd=v?edge(bodyDepth)-19:wallL-19;
        paths.push("M"+f(m(wallL-24))+" 102 Q"+f(m(x0))+" 99 "+f(m(xs))+" 116 L"+f(m(xe))+" "+bodyBottom+" Q"+f(m(xEnd))+" 184 "+f(m(xEnd))+" 215 V269");
        diodePaths.push("M"+f(m(tapVisible?161:181))+" 104 Q"+f(m(164))+" 145 "+f(m(191))+" 174 T"+f(m(200))+" 269");
        channel("M"+f(m(xs))+" 116 L"+f(m(xe))+" "+bodyBottom,
          [[m(xs+2),115],[m(xe+2),bodyBottom],[m(xe-6),bodyBottom+2],[m(xs-6),117]]);
        const ext=6+34*fieldBias,ey=bodyBottom+ext;
        chargeArea("M"+f(m(left+1))+" "+(bodyBottom-3)+"H"+f(m(edge(bodyDepth)-2))+"L"+f(m(edge(Math.min(depth-5,bodyDepth+ext))-2))+" "+f(ey)+" H"+f(m(left+1))+"Z");
        for(let i=0;i<4;i++) {
          const dy=7+i*(6+3*fieldBias);
          fieldContour("M"+f(m(left+8))+" "+f(bodyBottom+dy)+" H"+f(m(wallL-28))+" Q"+f(m(wallL-7+i*2))+" "+f(bodyBottom+dy)+" "+f(m(v?middle-(12+i*4):wallL-5-i*2))+" "+f(by+5+i*4),i);
        }
        for(const x of [147,218,wallL-42]) {
          vectors.push(vector(m(x),bodyBottom+17+fieldBias*22,m(x),bodyBottom+8,1.5,.76));
          fixed(m(x+4),bodyBottom+16,"+");
        }
        vectors.push(vector(m(v?middle-23:wallL-19),by+17+8*fieldBias,m(v?middle-6:wallL-6),by+5,1.8,.93));
        if(vg>.2) for(const dy of [27,43]) {
          const len=7+Math.min(vg,9);
          vectors.push(vector(m(edge(dy)+4),top+dy-(v?4:0),m(edge(dy)-len),top+dy+(v?len*.9:0)));
        }
      }
      label(560,218,"n− drift region",14);
      contact(184,top-12,"Source / body");contact(middle,top-7,"Gate");contact(656,top-12,"Source");
      defaultProbe={x:f(edge(34)-2),y:top+34};
      bottomContact();
    }
    function lateral() {
      const bodyEdge=355,plateEnd=397+variant*138,drainX=698;
      block(left,top,right-left,bottom-top,"p","p-type substrate",
        "The substrate supports the lateral structure. The load-current drain contact is at the top right.",P.p);
      part([[bodyEdge-27,top],[right,top],[right,201],[right-12,210],[bodyEdge+37,210],[bodyEdge+2,201],[bodyEdge-24,175]],"n","n− lateral drift region",
        "This lightly doped region supports lateral blocking voltage and carries electrons to the top-side drain.",P.n,"drift");
      part([[left,top],[bodyEdge,top],[bodyEdge-3,123],[bodyEdge-17,146],[bodyEdge-43,161],[left,161]],
        "p","Diffused p-body",detail.body,P.p);
      part(roundedPocket(200,278,top,21,5),"nplus","n+ source diffusion",detail.source,P.nplus);
      part(roundedPocket(669,729,top,24,5),"nplus","n+ drain diffusion","A heavily doped n+ region connects lateral drift silicon to the drain metal.",P.nplus);
      tap(155);sourceStrap(left+11,262);
      block(672,top-13,54,13,"metal","Top drain contact",detail.drain,P.metal,"metal");
      part([[274,90],[bodyEdge+14,90],[bodyEdge+24,79],[646,79],[650,96],[274,96]],
        "oxide","Gate and field oxide","Thin gate oxide covers the channel. Thicker field oxide insulates the plate over drift silicon.",P.oxide);
      part([[274,77],[bodyEdge+9,77],[bodyEdge+19,67],[plateEnd,67],[plateEnd,79],[bodyEdge+24,79],[bodyEdge+14,90],[274,90]],
        "gate","Gate-connected field plate","The gate electrode extends across field oxide. Its drain-side edge changes the surface blocking-field distribution.",P.gate,"metal");
      channel("M277 98H355",[[276,96],[356,96],[356,102],[276,102]]);
      label(239,110,"n+ source",12);label(698,112,"n+ drain",12);label(222,145,"p-body",13);
      label(535,174,"n− lateral drift",14);label(475,255,"p-type substrate",14);
      if(plateEnd-bodyEdge>93) label((plateEnd+bodyEdge+21)/2,76,"Field plate",10,"#f0f5f7");
      paths.push("M254 103 Q271 98 281 98 H355 C401 98 445 129 512 132 S632 130 690 114 Q699 112 699 103");
      diodePaths.push("M"+(tapVisible?155:182)+" 104 Q181 142 275 148 Q319 154 356 155 Q471 161 572 151 T697 110");
      const ext=12+fieldBias*48;
      chargeArea("M354 97Q354 140 316 161Q397 177 "+f(358+ext)+" 97Z");
      for(let i=0;i<5;i++) {
        const start=bodyEdge+19+(plateEnd-bodyEdge-17)*(i/6)+i*4;
        fieldContour("M"+f(start)+" 98 Q"+f(start-i*2+4)+" 139 "+f(332+18*i)+" 164 Q"+f(326+19*i)+" 177 "+f(318+19*i)+" 191",i);
      }
      for(const y of [116,144,174]) {
        vectors.push(vector(bodyEdge+60+fieldBias*12,y,bodyEdge+37,y+(y-137)*.22,1.55,.82));
        fixed(bodyEdge+(y<140?18:6),y+4,"+");
      }
      if(off&&vd>0) vectors.push(vector(plateEnd+22,122,plateEnd+4,102,1.6,.9));
      if(vg>.2) for(const x of [292,328]) vectors.push(vector(x,85,x,103+Math.min(vg,8)*.7));
      if(ch>.1&&Math.abs(vd)>.005) vectors.push(vd>0?vector(333,99,297,99,1.4):vector(297,99,333,99,1.4));
      contact(182,top-12,"Source / body");contact(320,77,"Gate");contact(drainX,top-13,"Drain");
      defaultProbe={x:317,y:99};
    }
    if(id==="vdmos"||id==="superjunction") planar();
    else if(id==="ldmos") lateral();
    else recessed();
    return {regions, markup:definitions+surface.join("")+'<g>'+labels.join("")+'</g>',paths,diodePaths,
      field:'<g pointer-events="none">'+contours.join("")+vectors.join("")+'</g>',
      potential:'<g pointer-events="none">'+contours.join("")+'</g>',
      charge:'<g pointer-events="none">'+depletion.join("")+'</g>',defaultProbe,bounds:{...bounds}};
  }
  // Retain the last render so the spatial readout uses exactly the drawn geometry.
  let cachedId=null,cachedKey="",cachedSection=null;
  function get(id,ctx={}) {
    const key=[ctx.vg,ctx.vd,ctx.channel,ctx.blocking,ctx.variant,ctx.slice].join("|");
    if(!cachedSection||cachedId!==id||cachedKey!==key){
      cachedId=id;cachedKey=key;cachedSection=build(id,ctx);
    }
    return cachedSection;
  }
  function draw(id,ctx) {
    const {regions,...scene}=get(id,ctx);
    return scene;
  }
  function inspect(id,x,y,ctx) {
    const section=get(id,ctx),regions=section.regions;
    for(let i=regions.length-1;i>=0;i--){
      const r=regions[i];
      if(inShape(x,y,r.poly)) return {region:r.region,detail:r.detail,material:r.kind,regionKind:r.kind};
    }
    return {region:"Exterior",detail:"Move the probe onto the cross-section to inspect a material, electrode or junction.",material:"outside",regionKind:"outside"};
  }
  window.PowerSections={draw,inspect,info};
})();
