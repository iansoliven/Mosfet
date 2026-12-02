/* Quantitative drift-region references. Generated grids have an SI definition in generate_field.py.
   Probe inputs use volts and micrometers. Probe outputs label their display units explicitly. */
(function (root) {
  "use strict";
  const data = __REFERENCE_TABLES__;
  const panel = __FIELD_PANEL__;
  const css = __FIELD_CSS__;
  const q = 1.602176634e-19;
  const limits = {blocking:[48, 60, 72], transport:[0, 0.05, 0.1]};
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
  const approx = (a,b) => Math.abs(a-b) < 1e-8;
  const isInt = value => approx(value, Math.round(value));
  const extents = {left:53, top:37, size:316};
  const twoPitches = data.pitch * 2;
  const props = {
    phi:{name:"Electrostatic potential", unit:"V"},
    field:{name:"Electric-field magnitude", unit:"kV/cm"},
    ex:{name:"Lateral electric field Eₓ", unit:"kV/cm"},
    ez:{name:"Depth electric field E𝓏", unit:"kV/cm"},
    rho:{name:"Fixed space charge", unit:"C/m³"},
    current:{name:"Electron current density |Jₙ|", unit:"A/cm²"},
    jx:{name:"Lateral current density Jₓ", unit:"A/cm²"},
    jz:{name:"Depth current density J𝓏", unit:"A/cm²"},
    electrons:{name:"Electron density", unit:"cm⁻³"}
  };
  const quantities = {blocking:["phi","field","ex","ez","rho"], transport:["current","jx","jz","phi","field","ex","ez","electrons"]};
  const colors = [[27,52,78],[45,86,124],[34,132,148],[100,183,164],[205,220,151],[250,211,102]];
  const signed = [[56,79,142],[76,135,172],[175,204,211],[225,218,191],[222,154,97],[156,79,67]];
  const instances = new WeakMap();
  const cache = new Map();

  function unpack(encoded) {
    const [min, span, b64] = encoded;
    const values = new Float64Array(data.nx * data.nz);
    if (!span) return values.fill(min);
    const binary = atob(b64);
    for (let i=0;i<values.length;i++) {
      const v = binary.charCodeAt(2*i) + 256*binary.charCodeAt(2*i+1);
      values[i]=min + span * v / 65535;
    }
    return values;
  }

  function getCase(id, geometry) {
    const which = data.cases[id];
    if (!Array.isArray(which) || !Number.isInteger(geometry) || !which[geometry]) throw new RangeError("Unknown field reference geometry");
    const key=id+"-"+geometry;
    if (!cache.has(key)) {
      const item=which[geometry];
      cache.set(key,{...item,maps:item.maps.map(unpack)});
    }
    return cache.get(key);
  }

  // Reflect each half-cell about the centers of the p and n stripes.
  // The x field is odd across each symmetry plane; phi and Ez are even.
  function cellValues(entry, x, z) {
    const center = ((x % data.pitch) + data.pitch) % data.pitch - data.pitch/2;
    const a = Math.abs(center), u=a/data.step-0.5, v=z/data.step-0.5;
    const col = clamp(u,0,data.nx-1), row = clamp(v,0,data.nz-1);
    const i0=Math.floor(col), i1=Math.min(data.nx-1,i0+1), j0=Math.floor(row), j1=Math.min(data.nz-1,j0+1);
    const tx=col-i0, tz=row-j0;
    const pixel = arr => {
      const top=arr[j0*data.nx+i0]*(1-tx)+arr[j0*data.nx+i1]*tx;
      return top*(1-tz)+(arr[j1*data.nx+i0]*(1-tx)+arr[j1*data.nx+i1]*tx)*tz;
    };
    let ex=pixel(entry.maps[1])*Math.sign(center);
    if (u<0) ex*=clamp(2*a/data.step,0,1);
    if (u>data.nx-1) ex*=clamp(2*(data.pitch/2-a)/data.step,0,1);
    if (Math.min(a,data.pitch/2-a)<1e-12) ex=0;
    return {x, z, center, a, atNode:isInt(u)&&isInt(v), pv:pixel(entry.maps[0]), fx:ex, fz:pixel(entry.maps[2])};
  }

  function interpolate(id, entry, bias, x, z) {
    if(entry.conventional){
      const width=entry.fronts[0]*Math.sqrt(bias/limits.blocking[0]),inside=width-z;
      const atFront=Math.abs(inside)<1e-9;
      const ez=-10*entry.rhoEps*Math.max(inside,0);
      return {caseId:id,x,z,bias,phi:bias-.5*entry.rhoEps*Math.max(inside,0)**2,ex:0,ez,field:Math.abs(ez),
        rho:atFront?null:inside>0?q*data.doping*1e6:0, width, interfacePoint:atFront,nearCorner:false,
        atNode:false,atBiasAnchor:limits[id].some(v=>approx(v,bias)),analytic:true,
        region:atFront?"Depletion edge":inside>0?"Depleted conventional n⁻ drift":"Neutral conventional n⁻ drift"};
    }
    const cell=cellValues(entry,x,z), blocking=id==="blocking";
    const pv=blocking ? cell.pv+bias*z/data.depth : cell.pv*bias;
    const ex=(blocking ? cell.fx : cell.fx*bias)*10; // V/µm to kV/cm
    const ez=(blocking ? cell.fz-bias/data.depth : cell.fz*bias)*10;
    const field=Math.hypot(ex,ez);
    const interfaceDistance=cell.a-entry.fraction*data.pitch/2;
    const interfacePoint=Math.abs(interfaceDistance)<1e-8;
    const inPillar=interfaceDistance<0;
    const nearCorner=!blocking && entry.fraction<1 && Math.hypot(interfaceDistance,z)<0.20;
    const result={caseId:id,x,z,bias,phi:pv,ex,ez,field,atNode:cell.atNode,
      atBiasAnchor:limits[id].some(v=>approx(v,bias)),nearCorner,interfacePoint};
    if (blocking) {
      result.region=interfacePoint?"P–n pillar boundary":inPillar?"Depleted p pillar":"Depleted n pillar";
      result.rho=interfacePoint ? null : (inPillar?-1:1)*q*data.doping*1e6;
    } else {
      result.region="Neutral n-type drift silicon";
      result.electrons=data.doping;
      result.jx=data.sigma*ex*1000;
      result.jz=data.sigma*ez*1000;
      result.current=Math.hypot(result.jx,result.jz);
      result.meanDrainJ=entry.conductance*bias;
      result.areaResistance=1000/entry.conductance; // mΩ·cm²
    }
    return result;
  }

  function probe(options) {
    const {caseId, geometry, bias, x, z}=options;
    const entry=getCase(caseId,geometry);
    const domain=limits[caseId];
    if (![bias,x,z].every(Number.isFinite) || bias<domain[0] || bias>domain[2] ||
        x<0 || x>twoPitches || z<data.step/2-1e-9 || z>data.depth-data.step/2+1e-9)
      throw new RangeError("Reference probe is outside the supported bias or silicon grid");
    const point=interpolate(caseId,entry,bias,x,z);
    if (point.nearCorner) {
      for (const key of ["ex","ez","field","jx","jz","current"]) point[key]=null;
    }
    return point;
  }

  function format(v,digits=3) {
    if (v===null || !Number.isFinite(v)) return "—";
    if (Math.abs(v)<1e-11) return "0";
    if (Math.abs(v)>=1e6 || Math.abs(v)<1e-3) return v.toExponential(2);
    return String(Number(v.toPrecision(digits)));
  }
  function colorFor(t,palette) {
    const f=clamp(t,0,1)*(palette.length-1),j=Math.min(palette.length-2,Math.floor(f)),w=f-j;
    return palette[j].map((v,i)=>Math.round(v+w*(palette[j+1][i]-v)));
  }
  function mapScale(id,key) {
    const block=id==="blocking", level=q*data.doping*1e6;
    if (key==="rho") return [-level,level,signed];
    if (key==="electrons") return [0,data.doping,colors];
    if (key==="phi") return [0,block?72:0.1,colors];
    if (key==="field") return [0,block?320:.45,colors];
    if (key==="ex") return block?[-55,55,signed]:[-.45,.45,signed];
    if (key==="ez") return block?[-320,320,signed]:[-.45,.45,signed];
    return key==="current"?[0,325,colors]:[-325,325,signed];
  }
  const mapx = x=>extents.left+x/twoPitches*extents.size;
  const mapz = z=>extents.top+z/data.depth*extents.size;
  const startTags = '<title>Two repeating pitches of the silicon drift region</title><desc>Equipotential contours and field or current direction share equal x and depth scales. Probe values are listed alongside the map.</desc>';
  function contours(fn, vmin, vmax) {
    if (vmax-vmin<1e-9) return "";
    const n=40, grid=Array.from({length:n+1},(_,j)=>Array.from({length:n+1},(_,i)=>fn(i*twoPitches/n,j*data.depth/n).phi));
    const edges=[[0,1],[1,2],[2,3],[3,0]];
    let path="";
    for(let level=1;level<=7;level++){
      const cut=vmin+(vmax-vmin)*level/8;
      for(let j=0;j<n;j++)for(let i=0;i<n;i++){
        const vv=[grid[j][i],grid[j][i+1],grid[j+1][i+1],grid[j+1][i]];
        const xx=[i,i+1,i+1,i],zz=[j,j,j+1,j+1],hits=[];
        for(const [a,b] of edges) if((vv[a]<cut)!==(vv[b]<cut)){
          const w=(cut-vv[a])/(vv[b]-vv[a]);
          hits.push(mapx((xx[a]+w*(xx[b]-xx[a]))*twoPitches/n).toFixed(2)+" "+mapz((zz[a]+w*(zz[b]-zz[a]))*data.depth/n).toFixed(2));
        }
        for(let h=0;h+1<hits.length;h+=2)path+="M"+hits[h]+"L"+hits[h+1];
      }
    }
    return '<path d="'+path+'" fill="none" stroke="#f6f4d9" stroke-opacity=".7" stroke-width="1"/>';
  }
  function arrows(fn) {
    let path="";
    for(let j=0;j<8;j++)for(let i=0;i<9;i++){
      const x=(i+0.5)*twoPitches/9,z=(j+0.5)*data.depth/8,p=fn(x,z);
      if(p.field<1e-7||p.nearCorner)continue;
      const vx=p.ex/p.field, vz=p.ez/p.field, ax=mapx(x)-vx*6.2, az=mapz(z)-vz*6.2, bx=ax+vx*12.4,bz=az+vz*12.4;
      const xy=(a,b)=>a.toFixed(2)+" "+b.toFixed(2);
      path+="M"+xy(ax,az)+"L"+xy(bx,bz)+"M"+xy(bx-vx*3.8-vz*2,bz-vz*3.8+vx*2)+"L"+xy(bx,bz)+"L"+xy(bx-vx*3.8+vz*2,bz-vz*3.8-vx*2);
    }
    return '<path d="'+path+'" fill="none" stroke="#0e3441" stroke-opacity=".83" stroke-width="2.6" stroke-linejoin="round"/><path d="'+path+'" fill="none" stroke="#e7ffff" stroke-width="1.05" stroke-linejoin="round"/>';
  }
  function electrodes(id,entry,bias) {
    const e=extents,end=e.left+e.size,bottom=e.top+e.size,half=entry.fraction*data.pitch/2;
    let shapes="";
    if (id==="blocking") {
      if(entry.conventional){
        const y=mapz(entry.fronts[0]*Math.sqrt(bias/limits.blocking[0]));
        shapes+='<path d="M'+e.left+' '+y+'H'+end+'" stroke="#fcdda5" stroke-dasharray="4 4" fill="none"/>';
      } else for (const center of [data.pitch/2,1.5*data.pitch]) {
        const left=mapx(center-half),right=mapx(center+half);
        shapes+='<path d="M'+left+' '+e.top+'V'+bottom+' M'+right+' '+e.top+'V'+bottom+'" stroke="#112c38" stroke-dasharray="3 5" stroke-opacity=".5" fill="none"/>';
      }
      shapes+='<path d="M'+e.left+' '+e.top+'H'+end+'" stroke="#c0ddd7" stroke-width="4"/>';
    } else {
      shapes+='<path d="M'+e.left+' '+e.top+'H'+end+'" stroke="#dcba76" stroke-width="4"/>';
      for (const center of [data.pitch/2,1.5*data.pitch]) shapes+='<path d="M'+mapx(center-half)+' '+e.top+'H'+mapx(center+half)+'" stroke="#a6e1df" stroke-width="6"/>';
    }
    return shapes+'<path d="M'+e.left+' '+bottom+'H'+end+'" stroke="#a4d6d8" stroke-width="3"/>';
  }
  function axes(id) {
    const e=extents,end=e.left+e.size,bottom=e.top+e.size,topLabel=id==="blocking"?"Source-side plane · 0 V":"Source aperture · 0 V";
    let svg='<g fill="#e5eeed" stroke="none" font-family="system-ui,sans-serif" font-size="12"><text x="'+e.left+'" y="24">'+topLabel+'</text><text x="'+end+'" y="24" text-anchor="end">x →   z ↓</text>';
    for(const u of [0,1.6,3.2,4.8,6.4]){
      svg+='<text x="'+mapx(u)+'" y="'+(bottom+19)+'" text-anchor="middle">'+u+'</text><text x="'+(e.left-9)+'" y="'+(mapz(u)+4)+'" text-anchor="end">'+u+'</text>';
    }
    return svg+'<text x="'+(e.left+e.size/2)+'" y="395" text-anchor="middle">Lateral position x (µm)</text><text transform="translate(13 198) rotate(-90)" text-anchor="middle">Depth z (µm)</text></g>';
  }

  function renderMap(doc,ui,s) {
    const entry=getCase(s.caseId,s.geometry),scale=mapScale(s.caseId,s.quantity);
    let [low,high,palette]=scale;
    const nx=data.nx*4,nz=data.nz;
    const canvas=doc.createElement("canvas");canvas.width=nx;canvas.height=nz;
    const ctx=canvas.getContext("2d"),pix=ctx.createImageData(nx,nz);
    const fn=(x,z)=>interpolate(s.caseId,entry,s.bias,x,clamp(z,data.step/2,data.depth-data.step/2));
    const lookup=Array.from({length:256},(_,i)=>colorFor(i/255,palette));
    const meshSensitive=["ex","ez","field","jx","jz","current"].includes(s.quantity);
    const cells=new Float64Array(nx*nz);
    let mapMin=Infinity,mapMax=-Infinity;
    for(let row=0;row<nz;row++)for(let col=0;col<nx;col++){
      const result=fn((col+.5)*data.step,(row+.5)*data.step);
      const value=result.nearCorner&&meshSensitive?NaN:result[s.quantity];
      cells[row*nx+col]=value;
      if(Number.isFinite(value)){mapMin=Math.min(mapMin,value);mapMax=Math.max(mapMax,value);}
    }
    if(!s.locked && mapMax-mapMin>1e-9){
      if(palette===signed){high=Math.max(Math.abs(mapMin),Math.abs(mapMax));low=-high;}
      else{low=mapMin;high=mapMax;}
    }
    for(let i=0;i<cells.length;i++){
      const v=cells[i],u=clamp((v-low)/(high-low),0,1),color=Number.isFinite(v)?lookup[Math.round(255*u)]:[88,94,98];
      const k=4*i;pix.data[k]=color[0];pix.data[k+1]=color[1];pix.data[k+2]=color[2];pix.data[k+3]=255;
    }
    ctx.putImageData(pix,0,0);
    const e=extents;
    const heat='<image x="'+e.left+'" y="'+e.top+'" width="'+e.size+'" height="'+e.size+'" href="'+canvas.toDataURL()+'" preserveAspectRatio="none"/>';
    const cross='<g data-fr-cursor="" fill="none"><circle r="7.5" stroke="#132a32" stroke-width="4"/><path d="M-12 0h7m10 0h7M0 -12v7m0 10v7" stroke="#142b31" stroke-width="4"/><circle r="7.5" stroke="#ffd883" stroke-width="1.8"/><path d="M-12 0h7m10 0h7M0 -12v7m0 10v7" stroke="#fff3cc" stroke-width="1.8"/></g>';
    ui.map.innerHTML=startTags+heat+contours(fn,0,s.bias)+arrows(fn)+electrodes(s.caseId,entry,s.bias)+axes(s.caseId)+cross;
    ui.colorbar.style.background="linear-gradient(to right,"+palette.map(c=>"rgb("+c.join(",")+")").join(",")+")";
    ui["legend-label"].textContent=props[s.quantity].unit;
    ui["legend-values"].textContent=format(low)+" to "+format(high);
  }

  function methods(id,entry) {
    const check=data.metrics;
    const shared='<p>Both sections show two repeats of a 3.2 µm pitch, 6.4 µm deep, at 300 K. The axes have equal physical scale. The loaded grid has 64 × 128 cell centers per pitch at 0.05 µm spacing. The probe uses bilinear spatial interpolation and mirror symmetry. A 16-bit encoding stores each potential or field basis. Between voltage anchors the boundary response is linear. Geometry uses discrete reference cases.</p>';
    const eq='<a target="_blank" rel="noopener" href="https://ocw.mit.edu/courses/6-012-microelectronic-devices-and-circuits-fall-2009/d4188477c2031371931b0ac68b034217_MIT6_012F09_exam1_formula.pdf">MIT 6.012 semiconductor equations</a>';
    if(entry.conventional)return '<p>This conventional n⁻ column uses the same 3.2 µm pitch, 6.4 µm thickness, Nᴅ = 4 × 10¹⁵ cm⁻³, 300 K, source-side 0 V plane and drain value as the pillar sections. A one-sided abrupt junction depletes from the top. Built-in voltage is neglected relative to applied blocking bias. The neutral remainder screens the field. The bias-dependent depletion edge therefore stops inside the silicon.</p><p>For W = √(2εVᴅ/qNᴅ) and depth z below the surface, φ = Vᴅ − qNᴅ max(W − z, 0)²/(2ε), E𝓏 = −qNᴅ max(W − z, 0)/ε, and Eₓ = 0. The reference stores W at 48, 60 and 72 V and evaluates the exact width dependence between anchors. The dashed horizontal line is the calculated depletion edge. An independently discretized 1-D Poisson solve with cell-averaged donor charge differed by at most '+format(check.conventionalV*1e3)+' mV across the three anchors. The case gives electrostatics in the drift layer. Junction leakage and avalanche are excluded.</p><p>'+eq+'</p>';
    if(id==="blocking")return '<p>A fully depleted drift-region approximation fixes ρ to +qNᴅ or −qNₐ, with Nᴅ = Nₐ = 4 × 10¹⁵ cm⁻³ and ε = 11.7 ε₀. Top potential is 0 V, bottom potential is Vᴅ, and the side boundaries are periodic. Each geometry changes the fraction of acceptor charge per pitch. The two end planes are ideal electrostatic boundaries. Gate oxide, channel, carrier injection, leakage and avalanche are outside this boundary-value problem.</p>'+shared+'<p>For −∇²φ = ρ/ε the reference uses 512 Fourier harmonics of the pillar charge and the exact linear voltage term. E is evaluated as −∇φ. An independently discretized finite-volume Poisson solve agreed within '+format(check.poissonV*1e3)+' mV over all three reference meshes. Increasing the series to 1,024 terms changed component fields by at most '+format(check.seriesE*10)+' kV/cm at the sample centers. Net end flux was checked against enclosed charge.</p><p>'+eq+' · <a target="_blank" rel="noopener" href="https://www.infineon.com/assets/row/public/documents/24/42/infineon-applicationnote-mosfet-coolmos-cp-applicationnotes-en.pdf">Infineon superjunction architecture, §1</a></p>';
    return '<p>The on-state section isolates spreading in a uniform, neutral n-type drift region after the channel. A central source-side aperture is grounded and the remaining top surface is insulating. The bottom contact is held at Vᴅ. Sides repeat periodically. The electron density is prescribed at Nᴅ = 4 × 10¹⁵ cm⁻³. The electron mobility is fixed at 1,200 cm²/(V·s). Uniform density removes the diffusion term, giving σ = qμₙn and ∇·(σ∇φ) = 0. Conventional electron current Jₙ = −σ∇φ points toward the source. The channel, contact drop, heating and high-field mobility are outside this calculation.</p>'+shared+'<p>Face fluxes from a cell-centered finite-volume solve give charge continuity and area-averaged drain current. With the full aperture the analytical results are φ = Vᴅz/H and R·A = H/σ. Doubling the mesh to 128 × 256 changed total conductance by at most '+format(check.transportMesh*100)+'% over the three apertures. Source and drain flux agree to better than one part in 10⁸. At an ideal contact corner the local peak depends on mesh resolution. Field and current probes are masked within 0.20 µm of those corners.</p><p>'+eq+'</p>';
  }

  const row=(name,value)=>'<div class="fr-row"><dt>'+name+'</dt><dd>'+value+'</dd></div>';
  function report(ui,s) {
    const p=probe(s),entry=getCase(s.caseId,s.geometry),block=s.caseId==="blocking";
    const text=(v,unit)=>v===null?"Outside probe range":format(v,4)+" "+unit;
    ui["x-val"].textContent=s.x.toFixed(3)+" µm";ui["z-val"].textContent=s.z.toFixed(3)+" µm";
    ui.x.value=s.x;ui.z.value=s.z;ui.location.textContent=p.region;
    let html=row("Potential",text(p.phi,"V"))+row("Eₓ · lateral",text(p.ex,"kV/cm"))+row("E𝓏 · depth",text(p.ez,"kV/cm"))+row("|E|",text(p.field,"kV/cm"));
    if(block)html+=row("Fixed space charge",p.rho===null?"Two one-sided values":text(p.rho,"C/m³"));
    else html+=row("Electron density (prescribed)","4 × 10¹⁵ cm⁻³")+row("Jₙ,ₓ",text(p.jx,"A/cm²"))+row("Jₙ,𝓏",text(p.jz,"A/cm²"))+row("|Jₙ|",text(p.current,"A/cm²"));
    ui.readout.innerHTML=html;
    const status=(p.analytic?"Analytical one-dimensional profile":p.atNode?"Grid-center sample":"Spatially interpolated probe")+" · "+(p.atBiasAnchor?"reference voltage":p.analytic?"between voltage anchors":"interpolated voltage");
    ui["sample-state"].textContent=p.nearCorner?status+". Ideal aperture edge. Local fields and current density lie outside the supported probe range.":status+".";
    ui.comparison.hidden=!s.reference;
    if(s.reference){
      const saved=s.reference,ref=probe({...saved,x:s.x,z:s.z}),geo=ui.geometry.options[saved.geometry].text;
      const current=p[s.quantity],previous=ref[s.quantity],unit=props[s.quantity].unit;
      const delta=Number.isFinite(current)&&Number.isFinite(previous)?text(current-previous,unit):"Outside probe range";
      ui.comparison.textContent="Reference at this probe · "+geo+", "+format(saved.bias,4)+" V. "+props[s.quantity].name+" "+text(previous,unit)+". Current minus reference "+delta+".";
    }
    ui.pin.textContent=s.reference?"Clear reference":"Pin reference";
    const cursor=ui.map.querySelector("[data-fr-cursor]");if(cursor)cursor.setAttribute("transform","translate("+mapx(s.x)+" "+mapz(s.z)+")");
    if(p.analytic){
      ui.summary.textContent="Depletion reaches "+format(p.width,4)+" µm into the conventional n⁻ layer. Beyond the dashed edge, neutral silicon sits at the drain potential. Arrows show the electric-field direction.";
    }else if(block){
      const balance=entry.fraction===0.5?"Equal donor and acceptor charge per pitch.":entry.fraction>0.5?"The p pillar has excess integrated acceptor charge.":"The n pillar has excess integrated donor charge.";
      ui.summary.textContent=balance+" Pale contours show potential. Arrows show the electric-field direction. The mobile-carrier and leakage terms are omitted in the full-depletion approximation.";
    }else{
      ui.summary.textContent="Mean drain current density "+format(p.meanDrainJ,4)+" A/cm² · drift-region R·A "+format(p.areaResistance,4)+" mΩ·cm². Pale contours show potential. Arrows follow conventional electron current toward the source aperture.";
    }
  }
  function mount(host,options={}) {
    if (!host || !host.ownerDocument) throw new TypeError("A host element is required");
    const prior=instances.get(host);if(prior)prior.destroy();
    const doc=host.ownerDocument,events=new AbortController(),on=(node,event,fn)=>node.addEventListener(event,fn,{signal:events.signal});
    const style=doc.createElement("style");style.textContent=css;
    host.innerHTML=panel;host.prepend(style);
    const ui={};for(const node of host.querySelectorAll("[data-fr]"))ui[node.dataset.fr]=node;
    const s={caseId:"blocking",geometry:1,bias:60,x:2.025,z:3.225,quantity:"field",locked:true,reference:null};
    function setup(caseId,initial={}) {
      if(!Object.hasOwn(limits,caseId))caseId="blocking";
      const block=caseId==="blocking",anchors=limits[caseId],factor=block?1:1000,unit=block?"V":"mV";
      if(s.caseId!==caseId)s.reference=null;
      s.caseId=caseId;s.geometry=Number.isInteger(initial.geometry)&&initial.geometry>=0&&initial.geometry<data.cases[caseId].length?initial.geometry:1;
      s.bias=Number.isFinite(initial.bias)?clamp(initial.bias,anchors[0],anchors[2]):anchors[1];
      s.quantity=quantities[caseId].includes(initial.quantity)?initial.quantity:(block?"field":"current");
      ui.case.value=caseId;ui["geometry-title"].textContent=block?"Drift geometry":"Source aperture width";
      ui.geometry.innerHTML=data.cases[caseId].map((c,i)=>'<option value="'+i+'">'+(c.conventional?"Conventional n⁻ drift":(block?"P pillar · ":"")+format(data.pitch*c.fraction)+' µm · '+format(100*c.fraction)+'% of pitch')+'</option>').join("");
      ui.geometry.value=s.geometry;
      ui.quantity.innerHTML=quantities[caseId].map(k=>'<option value="'+k+'">'+props[k].name+'</option>').join("");
      ui.quantity.value=s.quantity;ui["bias-title"].textContent="Drain bias";ui["bias-unit"].textContent=unit;
      for(const el of [ui.bias,ui["bias-number"]]){el.min=anchors[0]*factor;el.max=anchors[2]*factor;el.step=1;el.value=Number((s.bias*factor).toFixed(3));}
      ui["bias-grid"].textContent="Voltage anchors at "+anchors.map(v=>format(v*factor)).join(", ")+" "+unit+".";
      ui.methods.innerHTML=methods(caseId,getCase(caseId,s.geometry));draw();
    }
    function draw(){renderMap(doc,ui,s);report(ui,s);}
    function biasInput(el) {
      const value=el.valueAsNumber,factor=s.caseId==="transport"?1000:1;
      if(!Number.isFinite(value)||!el.checkValidity())return;
      s.bias=value/factor;ui.bias.value=value;ui["bias-number"].value=value;draw();
    }
    on(ui.case,"change",()=>setup(ui.case.value));
    on(ui.lock,"change",()=>{s.locked=ui.lock.checked;draw();});
    on(ui.pin,"click",()=>{s.reference=s.reference?null:{caseId:s.caseId,geometry:s.geometry,bias:s.bias};report(ui,s);});
    on(ui.geometry,"change",()=>{s.geometry=Number(ui.geometry.value);ui.methods.innerHTML=methods(s.caseId,getCase(s.caseId,s.geometry));draw();});
    on(ui.quantity,"change",()=>{s.quantity=ui.quantity.value;draw();});
    on(ui.bias,"input",()=>biasInput(ui.bias));on(ui["bias-number"],"change",()=>{if(!ui["bias-number"].checkValidity()){ui["bias-number"].reportValidity();return;}biasInput(ui["bias-number"]);});
    const move=(x,z)=>{s.x=clamp(Number(x.toFixed(4)),0,twoPitches);s.z=clamp(Number(z.toFixed(4)),data.step/2,data.depth-data.step/2);report(ui,s);};
    on(ui.x,"input",()=>move(ui.x.valueAsNumber,s.z));on(ui.z,"input",()=>move(s.x,ui.z.valueAsNumber));
    let pointer=null;
    function atPointer(ev){
      const pt=ui.map.createSVGPoint();pt.x=ev.clientX;pt.y=ev.clientY;const at=pt.matrixTransform(ui.map.getScreenCTM().inverse());
      move((at.x-extents.left)*twoPitches/extents.size,(at.y-extents.top)*data.depth/extents.size);
    }
    on(ui.map,"pointerdown",ev=>{if(ev.button!==0)return;pointer=ev.pointerId;ui.map.setPointerCapture(pointer);atPointer(ev);});
    on(ui.map,"pointermove",ev=>{if(ev.pointerId===pointer)atPointer(ev);});
    on(ui.map,"lostpointercapture",()=>{pointer=null;});
    on(ui.map,"keydown",ev=>{
      const step=ev.shiftKey?0.25:0.025;
      const delta={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowDown:[0,step],ArrowUp:[0,-step]}[ev.key];
      if(delta){ev.preventDefault();ev.stopPropagation();move(s.x+delta[0],s.z+delta[1]);}
    });
    setup(options.caseId||"blocking",options);
    const controller={getState:()=>({...s}),destroy:()=>{events.abort();if(instances.get(host)===controller){host.replaceChildren();instances.delete(host);}}};
    instances.set(host,controller);return controller;
  }
  root.FieldReference=Object.freeze({mount,probe,metrics:Object.freeze({...data.metrics}),limits});
})(typeof window==="undefined"?globalThis:window);
