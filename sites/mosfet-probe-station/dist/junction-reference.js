/* Abrupt equilibrium silicon junction. Internal length is cm, field V/cm, charge C/cm³. */
(function (root) {
  "use strict";
  const q = 1.602176634e-19;
  const eps = 11.7 * 8.8541878128e-14;
  const vt = 8.617333262145e-5 * 298.15;
  const ni = 1.0e10;
  const muN = 1350, muP = 450;
  const cases = {
    balanced: {na:1e16,nd:1e16,label:"Equal · 10¹⁶ cm⁻³ on each side"},
    pHeavy: {na:4e16,nd:1e16,label:"p side 4 × 10¹⁶ · n side 10¹⁶ cm⁻³"},
    nHeavy: {na:1e16,nd:4e16,label:"p side 10¹⁶ · n side 4 × 10¹⁶ cm⁻³"}
  };
  const mounts = new WeakMap();
  const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
  const fmt = (x,places=3) => Number(x.toFixed(places)).toLocaleString("en-US",{maximumFractionDigits:places,useGrouping:false});
  const currentText = x => Math.abs(x)<1e-14?"0":Math.abs(x)<0.001?x.toExponential(2):Number(x.toPrecision(4)).toString();

  function model(key = "balanced") {
    if (!Object.hasOwn(cases,key)) throw new RangeError("Unknown junction doping case");
    const {na,nd} = cases[key];
    const builtIn = vt*Math.log(na*nd/(ni*ni));
    const width = Math.sqrt(2*eps*builtIn/q*(1/na+1/nd));
    const xp = width*nd/(na+nd), xn = width*na/(na+nd);
    const peak = q*na*xp/eps;
    const xpNm=xp*1e7, xnNm=xn*1e7;
    function sample(xNm) {
      const x=xNm*1e-7;
      let phi, field, rho, region;
      if (xNm<=-xpNm) {
        phi=0; field=0; rho=0; region="Neutral p-type silicon";
      } else if (xNm>=xnNm) {
        phi=builtIn; field=0; rho=0; region="Neutral n-type silicon";
      } else if (xNm<0) {
        phi=q*na*(x+xp)**2/(2*eps); field=-q*na*(x+xp)/eps;
        rho=-q*na; region="Depleted p side · fixed acceptors";
      } else {
        phi=builtIn-q*nd*(xn-x)**2/(2*eps); field=-q*nd*(xn-x)/eps;
        rho=xNm===0?null:q*nd;
        region=xNm===0?"Metallurgical junction · ρ shows the p-side and n-side limits":"Depleted n side · fixed donors";
      }
      const n=ni*ni/na*Math.exp(phi/vt), p=na*Math.exp(-phi/vt);
      const driftN=q*muN*n*field, driftP=q*muP*p*field;
      // A flat Fermi level gives dn/dx = -n E/VT and dp/dx = p E/VT.
      // With D = mu VT the two balance relations hold for each carrier.
      const diffN=q*(muN*vt)*(-n*field/vt), diffP=-q*(muP*vt)*(p*field/vt);
      return {xNm,phi,field,rho,region,n,p,driftN,diffN,driftP,diffP};
    }
    // Independent central differences on the potential use cm in the denominator.
    const delta=width*1e-5;
    let maxFieldError=0;
    for (const [left,right] of [[-xp,0],[0,xn]]) {
      for (let i=1;i<=49;i++) {
        const x=left+(right-left)*i/50;
        const a=sample((x-delta)*1e7), b=sample((x+delta)*1e7);
        const reported=sample(x*1e7).field, fromPhi=-(b.phi-a.phi)/(2*delta);
        maxFieldError=Math.max(maxFieldError,Math.abs(reported-fromPhi));
      }
    }
    // Trapezoidal quadrature of the plotted field, independently of the
    // closed-form potential. The grid includes the junction and both edges.
    let voltageFromField=0;
    for (const [left,right] of [[-xp,0],[0,xn]]) {
      const step=(right-left)/32;
      let e0=sample(left*1e7).field;
      for (let i=1;i<=32;i++) {
        const e1=sample((left+i*step)*1e7).field;
        voltageFromField-=(e0+e1)*step/2; e0=e1;
      }
    }
    return {key,na,nd,builtIn,xpNm,xnNm,peak,sample,checks:{
      maxFieldError,relativeFieldError:maxFieldError/peak,voltageFromField,
      pSheetC:-q*na*xp,nSheetC:q*nd*xn
    }};
  }

  function mount(host) {
    if (mounts.has(host)) mounts.get(host).destroy();
    const doc=host.ownerDocument, parent=doc.createElement("section");
    parent.className="junction-reference";
    parent.setAttribute("aria-label","Equilibrium silicon p–n junction");
    host.replaceChildren(parent);
    parent.innerHTML=`
      <style>
        .junction-reference{--jr-potential:#157a62;--jr-field:#785491;--jr-rho:#9b6033;--jr-grid:var(--rule,#d7e1dd);color:var(--ink,#192f32);font-family:var(--sans,system-ui);min-width:0}
        .junction-reference .jr-head {display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px}
        .junction-reference h2,.junction-reference h3,.junction-reference p {margin:0}
        .junction-reference h2 {font-size:1.3rem}.junction-reference h3 {font-size:1rem}
        .junction-reference .jr-head p,.junction-reference .jr-cursor-text {color:var(--dim,#506365);font-size:.875rem}
        .junction-reference .jr-select {display:flex;flex-wrap:wrap;align-items:center;gap:7px;font-weight:600;font-size:.875rem}
        .junction-reference select {max-width:100%;font:inherit;min-height:36px;border:1px solid var(--rule,#d7e1dd);border-radius:6px;background:var(--paper,#fff);color:inherit;padding:4px 7px}
        .junction-reference .jr-svg {display:block;width:100%;height:auto;touch-action:pan-y;user-select:none}
        .junction-reference .jr-svg text {font-family:var(--sans,system-ui);fill:var(--ink,#192f32);font-size:12px}
        .junction-reference .jr-svg .jr-axistext {fill:var(--dim,#506365);font-size:11px}
        .junction-reference .jr-svg .jr-axis {stroke:var(--jr-grid);stroke-width:1;fill:none}
        .junction-reference .jr-cursor-ctrl {display:flex;gap:8px 15px;align-items:center;flex-wrap:wrap;margin:3px 0 8px}
        .junction-reference .jr-cursor-ctrl label {display:flex;align-items:center;flex:1 1 230px;gap:8px;font-size:.875rem;font-weight:600}
        .junction-reference input[type=range] {min-width:70px;flex:1;accent-color:var(--green,#096958)}
        .junction-reference [data-x] {font-variant-numeric:tabular-nums;min-width:56px}
        .junction-reference dl {display:flex;gap:10px 26px;flex-wrap:wrap;margin:13px 0}
        .junction-reference dt {font-size:.78rem;color:var(--dim,#506365)}
        .junction-reference dd {margin:1px 0 0;font-weight:600;font-variant-numeric:tabular-nums}
        .junction-reference details {border-top:1px solid var(--rule,#d7e1dd);margin:8px 0 0;padding:8px 0 0}
        .junction-reference summary {cursor:pointer;font-weight:600}
        .junction-reference details p,.junction-reference .jr-note {margin:6px 0;line-height:1.45;font-size:.9rem}
        .junction-reference table {border-collapse:collapse;width:100%;max-width:600px;font-size:.875rem;font-variant-numeric:tabular-nums}
        .junction-reference th,.junction-reference td {padding:4px 8px;text-align:right;border-bottom:1px solid var(--rule,#d7e1dd)}
        .junction-reference th:first-child {text-align:left;padding-left:0}
        .junction-reference a {color:var(--green,#096958);text-underline-offset:2px}
        .junction-reference button {width:auto;min-height:34px}
        @media(max-width:420px){.junction-reference dl{display:grid;grid-template-columns:1fr 1fr;gap:7px 12px}.junction-reference th,.junction-reference td{padding:4px}}
      </style>
      <div class="jr-head">
        <div><h2>Equilibrium p–n junction</h2><p>Silicon at 25 °C · 0 V applied across the contacts</p></div>
        <label class="jr-select">Doping <select data-doping>${Object.entries(cases).map(([k,c])=>'<option value="'+k+'">'+c.label+'</option>').join("")}</select></label>
      </div>
      <svg class="jr-svg" role="img" aria-label="Abrupt junction section, signed fixed space charge, electrostatic potential, and signed electric field on the same position axis"></svg>
      <div class="jr-cursor-ctrl">
        <label>Probe x <input type="range" step="1" value="0" aria-label="Junction probe position in nanometres"><output data-x></output></label>
        <button class="btn" type="button" data-origin>Probe x = 0</button>
      </div>
      <p class="jr-cursor-text" data-region></p>
      <dl>
        <div><dt>Potential φ</dt><dd data-phi></dd></div>
        <div><dt>Field Eₓ</dt><dd data-field></dd></div>
        <div><dt>Space charge ρ</dt><dd data-rho></dd></div>
        <div><dt>Net DC current density</dt><dd>0 A/cm²</dd></div>
      </dl>
      <p class="jr-note">The fixed acceptors on the p side and donors on the n side create a field toward the p side. Its arrow crosses the vertical equipotentials at right angles. At equilibrium, drift and diffusion cancel separately for electrons and holes.</p>
      <details><summary>Carrier currents at the probe</summary>
        <table><caption>Conventional current density (A/cm²), positive toward n</caption><thead><tr><th scope="col">Carrier</th><th scope="col">Drift</th><th scope="col">Diffusion</th><th scope="col">Net</th></tr></thead>
        <tbody><tr><th scope="row">Electrons</th><td data-ndrift></td><td data-ndiff></td><td>0</td></tr>
        <tr><th scope="row">Holes</th><td data-pdrift></td><td data-pdiff></td><td>0</td></tr></tbody></table>
        <p>The Fermi level is flat. A constant mobility and the Einstein relation D = μkT/q give equal, opposite drift and diffusion terms. The table uses equilibrium Boltzmann carrier densities on the displayed potential.</p>
      </details>
      <details><summary>Boundary conditions and numerical checks</summary>
        <p data-dimensions></p>
        <p>The neutral p bulk sets φ = 0. Both neutral bulks have Eₓ = 0. The n-side interior is higher by (kT/q) ln(NₐNᴅ/nᵢ²). The three dashed equipotentials in the strip mark 25%, 50% and 75% of that rise. Ohmic contacts in the complete equilibrium device give zero externally measured voltage.</p>
        <p>This one-dimensional depletion approximation uses uniform, fully ionized dopants, ε = 11.7 ε₀, nᵢ = 1.0 × 10¹⁰ cm⁻³ and 298.15 K. The depleted space charge omits mobile carriers. Carrier-current estimates use μₙ = 1350 and μₚ = 450 cm²/(V·s). Neutral material contains compensating mobile charge.</p>
        <p data-checks></p>
        <p><a href="https://www.chu.berkeley.edu/wp-content/uploads/2020/01/Chenming-Hu_ch4-1.pdf#page=6" target="_blank" rel="noopener">Chenming Hu, <i>Modern Semiconductor Devices for Integrated Circuits</i>, chapter 4, §§4.1–4.2</a></p>
      </details>`;

    const at=s=>parent.querySelector(s), select=at("[data-doping]"), slider=at("input"), svg=at("svg");
    let sol=model(), xNm=0, startNm, endNm, layout, drag=null;
    function dot(cls) {
      return '<circle class="'+cls+'" r="3.2" stroke="var(--paper,#fff)" stroke-width="1.2"/>';
    }
    function configure() {
      sol=model(select.value);
      const pad=(sol.xpNm+sol.xnNm)*0.2;
      startNm=Math.floor(-sol.xpNm-pad);endNm=Math.ceil(sol.xnNm+pad);
      slider.min=startNm;slider.max=endNm;xNm=clamp(xNm,startNm,endNm);slider.value=xNm;
      const c=sol.checks, doping=n=>fmt(n/1e16,1)+" × 10¹⁶ cm⁻³";
      at("[data-dimensions]").textContent="Nₐ = "+doping(sol.na)+" and Nᴅ = "+doping(sol.nd)+
        ". Depletion extends "+fmt(sol.xpNm,1)+" nm into p and "+fmt(sol.xnNm,1)+" nm into n. The built-in potential is "+fmt(sol.builtIn,4)+" V.";
      at("[data-checks]").textContent="The signed fixed sheet charges are "+fmt(c.pSheetC*1e9,3)+" and +"+fmt(c.nSheetC*1e9,3)+
        " nC/cm². Integrating −Eₓ across the depletion layer gives "+fmt(c.voltageFromField,4)+" V. Across 98 interior check points the maximum difference between Eₓ and the centered numerical −dφ/dx is "+
        c.maxFieldError.toExponential(2)+" V/cm (peak field "+fmt(sol.peak/1000,2)+" kV/cm).";
      draw();
    }
    function draw() {
      const w=Math.max(240,Math.round(svg.getBoundingClientRect().width)||620), l=w<430?45:60, r=w-13;
      const yRho=121,yPhi=235,yField=277, amplitude=w<430?32:38;
      const tx=x=>l+(x-startNm)/(endNm-startNm)*(r-l);
      const rmax=Math.max(sol.na,sol.nd)*q;
      const yR=v=>yRho-v/rmax*amplitude, yP=v=>yPhi-v/sol.builtIn*(amplitude+8), yE=v=>yField-v/sol.peak*(amplitude+8);
      layout={l,r,w,tx,yR,yP,yE};
      const t=(x,y,value,attr="")=>'<text x="'+x+'" y="'+y+'" '+attr+'>'+value+'</text>';
      const ln=(x1,yy1,x2,yy2,attr='class="jr-axis"')=>'<line x1="'+x1+'" y1="'+yy1+'" x2="'+x2+'" y2="'+yy2+'" '+attr+'/>';
      const leftEdge=tx(-sol.xpNm),rightEdge=tx(sol.xnNm),x0=tx(0);
      const junctionPhi=sol.sample(0).phi;
      const contours=[.25,.5,.75].map(f=>{
        const target=f*sol.builtIn;
        const pos=target<=junctionPhi
          ? -sol.xpNm+1e7*Math.sqrt(2*eps*target/(q*sol.na))
          : sol.xnNm-1e7*Math.sqrt(2*eps*(sol.builtIn-target)/(q*sol.nd));
        return ln(tx(pos),22,tx(pos),51,'stroke="#586063" stroke-dasharray="2 2"');
      }).join("");
      const arrow=Math.min(32,(rightEdge-leftEdge)*.19);
      const fieldArrow='<path d="M'+(x0+arrow)+' 54H'+(x0-arrow)+'l4 -3m-4 3l4 3" fill="none" stroke="var(--jr-field)" stroke-width="1.8"/>';
      const sides=[{lo:leftEdge,hi:x0,charge:"−",fill:"#edc4be"},{lo:x0,hi:rightEdge,charge:"+",fill:"#b5d7eb"}];
      const section=sides.map(s=>{
        const count=Math.max(1,Math.floor((s.hi-s.lo)/26));
        let g='<rect x="'+s.lo+'" y="23" width="'+(s.hi-s.lo)+'" height="25" fill="'+s.fill+'"/>';
        for(let i=0;i<count;i++)g+=t(s.lo+(s.hi-s.lo)*(i+.5)/count,40,s.charge,'text-anchor="middle" style="fill:#253a3b;font-size:14px;font-weight:650"');
        return g;
      }).join("");
      const xrange=[];
      for(let i=0;i<=100;i++)xrange.push(startNm+(endNm-startNm)*i/100);
      xrange.push(-sol.xpNm,0,sol.xnNm);xrange.sort((a,b)=>a-b);
      const values=xrange.map(x=>sol.sample(x));
      const curve=(ys,field)=>values.map((v,i)=>(i?"L":"M")+tx(v.xNm).toFixed(2)+" "+ys(v[field]).toFixed(2)).join("");
      const yNeg=yR(-q*sol.na),yPos=yR(q*sol.nd);
      const rhoPath='M'+l+' '+yRho+'H'+leftEdge+'V'+yNeg+'H'+x0+'V'+yPos+'H'+rightEdge+'V'+yRho+'H'+r;
      const stroke=(d,color)=>'<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="2.3" stroke-linejoin="round"/>';
      const fade='stroke="var(--jr-grid)" stroke-dasharray="3 4"';
      const centered='text-anchor="middle"', tick='text-anchor="end" class="jr-axistext"';
      let labels=t(l,16,"p-type") + t(r,16,"n-type",'text-anchor="end"');
      labels+=t(l,72,"Space charge ρ (mC/cm³)")+t(l,179,"Potential φ (V)")+t(l,264,"Field Eₓ (kV/cm)");
      labels+=t(l-5,yNeg+4,fmt(-sol.na*q*1000,2),tick)+t(l-5,yPos+4,fmt(sol.nd*q*1000,2),tick);
      if(Math.min(yNeg-yRho,yRho-yPos)>=13)labels+=t(l-5,yRho+4,"0",tick);
      labels+=t(l-5,yP(sol.builtIn)+4,fmt(sol.builtIn,2),tick)+t(l-5,yPhi+4,"0",tick);
      labels+=t(l-5,yField+4,"0",tick)+t(l-5,yE(-sol.peak)+4,fmt(-sol.peak/1000,1),tick);
      const stepWanted=(endNm-startNm)/(w<430?4:8);
      const base=10**Math.floor(Math.log10(stepWanted));
      const spacing=base*[1,2,5,10].find(a=>a*base>=stepWanted);
      let ticks="";
      for(let x=Math.ceil(startNm/spacing)*spacing;x<=endNm;x+=spacing){
        ticks+=ln(tx(x),333,tx(x),339)+t(tx(x),352,Math.round(x),centered+' class="jr-axistext"');
      }
      svg.setAttribute("viewBox","0 0 "+w+" 377");
      svg.innerHTML='<title>Equilibrium junction profiles</title><desc>The colored strip marks the fixed depletion charge. The potential rises from the p side to the n side while the electric field points in the negative x direction.</desc>'+
        '<rect x="'+l+'" y="23" width="'+(r-l)+'" height="25" fill="var(--canvas,#f2f6f4)" stroke="var(--jr-grid)"/>'+section+contours+fieldArrow+
        ln(leftEdge,48,leftEdge,333,fade)+ln(rightEdge,48,rightEdge,333,fade)+ln(x0,23,x0,333,fade)+
        ln(l,yRho,r,yRho)+ln(l,yPhi,r,yPhi)+ln(l,yField,r,yField)+ln(l,333,r,333)+
        stroke(rhoPath,"var(--jr-rho)")+stroke(curve(yP,"phi"),"var(--jr-potential)")+
        stroke(curve(yE,"field"),"var(--jr-field)")+
        '<g data-cursor><line y1="22" y2="331" stroke="var(--ink,#192f32)" opacity=".65" stroke-dasharray="2.5 4.5"/>'+
        dot("rmark")+dot("pmark")+dot("emark")+'</g>'+labels+ticks+
        t((l+r)/2,371,"Position from the junction (nm)",centered);
      update();
    }
    function update() {
      const point=sol.sample(xNm), {tx,yR,yP,yE}=layout;
      const x=tx(xNm);
      const marker=(cls,y,fill)=>{
        const obj=svg.querySelector(cls);
        obj.setAttribute("cx",x);obj.setAttribute("cy",y??0);obj.setAttribute("fill",fill);
        obj.setAttribute("visibility",y==null?"hidden":"visible");
      };
      const line=svg.querySelector("[data-cursor] line");line.setAttribute("x1",x);line.setAttribute("x2",x);
      marker(".rmark",point.rho===null?null:yR(point.rho),"var(--jr-rho)");
      marker(".pmark",yP(point.phi),"var(--jr-potential)");marker(".emark",yE(point.field),"var(--jr-field)");
      const nm=fmt(xNm,0)+" nm";slider.value=xNm;slider.setAttribute("aria-valuetext",nm+" · "+point.region);
      at("[data-x]").textContent=nm;at("[data-region]").textContent=point.region;
      at("[data-phi]").textContent=fmt(point.phi,4)+" V";at("[data-field]").textContent=fmt(point.field/1000,2)+" kV/cm";
      at("[data-rho]").textContent=(point.rho===null?fmt(-sol.na*q*1000,2)+" / +"+fmt(sol.nd*q*1000,2):fmt(point.rho*1000,2))+" mC/cm³";
      at("[data-ndrift]").textContent=currentText(point.driftN);at("[data-ndiff]").textContent=currentText(point.diffN);
      at("[data-pdrift]").textContent=currentText(point.driftP);at("[data-pdiff]").textContent=currentText(point.diffP);
    }
    function pick(evt) {
      const rect=svg.getBoundingClientRect();
      if (!rect.width) return;
      const x=(evt.clientX-rect.left)*layout.w/rect.width;
      xNm=Math.round(startNm+(endNm-startNm)*clamp((x-layout.l)/(layout.r-layout.l),0,1));update();
    }
    slider.addEventListener("input",()=>{xNm=Number(slider.value);update();});
    select.addEventListener("change",configure);
    at("[data-origin]").addEventListener("click",()=>{xNm=0;update();slider.focus({preventScroll:true});});
    svg.addEventListener("pointerdown",evt=>{
      if(evt.button!==0)return;drag=evt.pointerId;svg.setPointerCapture(drag);pick(evt);
    });
    svg.addEventListener("pointermove",evt=>{if(drag===evt.pointerId)pick(evt);});
    const release=()=>{drag=null;};
    svg.addEventListener("pointerup",release);svg.addEventListener("pointercancel",release);
    svg.addEventListener("lostpointercapture",release);
    configure();
    const resize=new ResizeObserver(()=>{if(parent.isConnected)draw();});
    resize.observe(parent);
    const controller={destroy(){
      resize.disconnect();parent.remove();if(mounts.get(host)===controller)mounts.delete(host);
    }};
    mounts.set(host,controller);return controller;
  }
  root.JunctionReference=Object.freeze({mount,model});
})(typeof window==="undefined"?globalThis:window);
