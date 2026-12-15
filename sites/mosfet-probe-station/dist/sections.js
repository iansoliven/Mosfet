(function sectionAssets(){
"use strict";
const ink="#182f3d", pale="#deebec", green="#8eeac5", blue="#76b9e3", rose="#f1a893", gold="#eec977";
const x1=249,x2=591,top=151,bottom=286;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
function label(x,y,text,options=""){return `<text x="${x}" y="${y}" ${options}>${text}</text>`}
function pin(x,y,letter,name,volts){
 const tone={G:"#7af2cd",D:"#96d2ff",B:"#e2b8ff",S:"#d7e7f4"}[letter];
 const bias=Number(volts||0).toFixed(2);
 return `<g text-anchor="middle" data-terminal="${letter}">
   <path d="M${x} ${y+1}v24" stroke="${tone}" stroke-width="1.65"/>
   <circle cx="${x}" cy="${y}" r="6" fill="${tone}" opacity=".16"/>
   <circle cx="${x}" cy="${y}" r="3.1" fill="#122b3f" stroke="${tone}" stroke-width="1.8"/>
   <text x="${x}" y="${y-34}" class="pin-name" fill="#c0d5e3" font-size="13"><tspan fill="${tone}" font-weight="700">${letter}</tspan><tspan dx="5">${name}</tspan></text>
   <text x="${x}" y="${y-13}" fill="${tone}" class="pin-value" font-family="monospace" font-size="15">${bias} V</text>
 </g>`;
}
function simpleArrow(x,y,dx,dy,c){const len=Math.hypot(dx,dy);if(len<.8)return "";const ux=dx/len,uy=dy/len,ex=x+dx,ey=y+dy;return `<path d="M${x} ${y}L${ex} ${ey}m${-ux*5-uy*2.8} ${-uy*5+ux*2.8}L${ex} ${ey}l${-ux*5+uy*2.8} ${-uy*5-ux*2.8}" fill="none" stroke="${c}" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round"/>`}
function defs(){return `<defs><pattern id="ss-body" patternUnits="userSpaceOnUse" width="18" height="18"><circle cx="3" cy="3" r=".9" fill="${ink}" opacity=".17"/></pattern><linearGradient id="ss-contact" x2="0" y2="1"><stop stop-color="#89a7ba"/><stop offset=".32" stop-color="#517185"/><stop offset="1" stop-color="#36556b"/></linearGradient><pattern id="ss-metal" patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(28)"><path d="M0 0v8" stroke="#d4e3e1" stroke-opacity=".18" stroke-width="2"/></pattern><pattern id="ss-strip" patternUnits="userSpaceOnUse" width="9" height="9" patternTransform="rotate(30)"><path d="M0 0v9" stroke="${ink}" stroke-width="1" opacity=".19"/></pattern><linearGradient id="ss-well" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#e7a28c"/><stop offset="1" stop-color="#f3c4ac"/></linearGradient><linearGradient id="ss-nwell" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#82aec6"/><stop offset="1" stop-color="#bbd8df"/></linearGradient><pattern id="ss-depleted" patternUnits="userSpaceOnUse" width="13" height="13" patternTransform="rotate(35)"><path d="M0 0v13" stroke="#f7e2ca" stroke-width="4" opacity=".48"/></pattern></defs>`}
function gate(x,y,w,h){return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="url(#ss-contact)" stroke="#bcd2dc" stroke-width="1.2"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="url(#ss-metal)"/>`}
function localCoords(id,s,x,y){const left=id==="moscap"?177:x1,right=id==="moscap"?665:x2;const ratio=clamp((x-left)/(right-left),0,1);const tox=s.tox||12;const oxHeight=clamp(6+tox*.2,7,14);const dep=y>=top?(y-top)*2.35:Math.max(-tox-80,(y-top)*tox/oxHeight);return{x:ratio,depth:dep}}
function isCM(id){return id==="moscap"}
// The colored sheet encodes local mobile charge. Its visual gain only
// changes the near-interface drawing. Stored probe positions stay in the
// original device coordinate system, including when switching overlays.
function channelProfile(id,c) {
 const m=c.m, cap=isCM(id), lo=cap?177:x1, hi=cap?665:x2;
 const reverse=!cap&&m.polarity*c.vd<0;
 const gain=c.layer==="carriers"||c.layer==="current"?c.sheetGain??3:1;
 // One drawing unit per 75 nC/cm² at low charge. Soften the gain as the
 // peak approaches ten units; keep the charge ratios along the gate exact.
 const peak=Math.abs(MosPhysics.inversionSheet(id,c,m,reverse?1:0))*1e5;
 const unit=1e5/Math.pow(75**4+(peak/10)**4,.25);
 const edge=m.pinched?m.pinchX:(reverse?0:1);
 const visible=cap?m.mode==="inversion":m.overdrive>0;
 function height(x) {
   if(!visible||x<lo||x>hi)return 0;
   const f=(x-lo)/(hi-lo);
   if(m.pinched&&(reverse?f<=edge:f>=edge))return 0;
   return unit*Math.abs(MosPhysics.inversionSheet(id,c,m,f));
 }
 return {gain,height,unit,lo,hi,reverse,visible,edgeX:lo+(hi-lo)*edge};
}
function mapDepth(id,c,point,inverse=false) {
 const profile=channelProfile(id,c), z=point.y-top, outer=112;
 if(profile.gain===1||z<=0||z>=outer)return point;
 const base=profile.height(point.x);
 if(base<.001)return point;
 const a=inverse?base*profile.gain:base, b=inverse?base:base*profile.gain;
 const depth=z<=a?z*b/a:b+(z-a)*(outer-b)/(outer-a);
 return {x:point.x,y:top+depth};
}
function draw(id,c){
 const m=c.m, p=id==="pmos",cap=isCM(id);
 const si=p?"url(#ss-nwell)":"url(#ss-well)",implant=p?rose:blue;
 const tpass=p?"n":"p",gend=p?"p":"n",sg=p?-1:1;
 const {height,gain,unit,visible,lo,hi,reverse,edgeX}=channelProfile(id,c);
 const tox=clamp(6+(c.tox||12)*.20,7,14), surf=top;
 const leftEnd=reverse?hi:lo, rightEnd=reverse?lo:hi;
 const band=x=>height(x)*gain;
 const maxBand=band(leftEnd);
 const depth=clamp(14+Math.sqrt(Math.max(0,sg*(c.vg-c.vb)+.65))*13+Math.abs(c.vb)*3,8,58);
 const extra=clamp(Math.abs(c.vd||0)*5,0,27);
 const baseDepth=Math.max(depth,maxBand+19);
 const depletionAt=x=>baseDepth+extra*Math.abs((x-leftEnd)/(hi-lo));
 let marks="",charges="",extraInfo="";
 if(c.layer==="carriers"){
   if(m.mode!=="accumulation"){
     const a=depletionAt(lo),b=depletionAt(hi);
     const boundary=`M${lo} ${surf+a}Q${(hi+lo)/2} ${surf+(a+b)/2+6} ${hi} ${surf+b}`;
     charges=`<path d="${boundary}V${surf}H${lo}Z" fill="url(#ss-depleted)" opacity=".75"/>
       <path d="${boundary}" fill="none" stroke="#926b60" stroke-width="1.2" stroke-dasharray="5 5"/>`;
   }
   for(let i=0;i<12;i++){
     const x=lo+13+i*(hi-lo-26)/11;
     if(m.mode==="accumulation"){
       marks+=`<circle cx="${x}" cy="${surf+6+(i%3)*3}" r="3.4" fill="none" stroke="#9b3f3c" stroke-width="1.8"/>`;
     }else{
       // Fixed lattice sites become visible as the depletion boundary moves.
       for(let y=12+(i%2)*6;y<depletionAt(x)-2;y+=13){
         if(y>band(x)+5)marks+=label(x,surf+y,p?"+":"−",'text-anchor="middle" font-size="12" fill="#754d4d" opacity=".78"');
       }
     }
   }
 }
 const contact=(x,w)=>gate(x,surf-9,w,9);
 let body=`<path d="M72 ${surf}H768V${bottom}H72Z" fill="${si}" stroke="#acc1bd" stroke-width="1.4"/><rect x="72" y="${surf}" width="696" height="${bottom-surf}" fill="url(#ss-body)"/><rect x="72" y="${bottom-10}" width="696" height="10" fill="url(#ss-strip)"/>`;
 if(!cap){const a=clamp((c.slice??.5),0,1);const tapW=29+29*a;body+=`<path d="M86 ${surf}h${tapW}v19q0 8-8 8H94q-8 0-8-8Z" fill="${p?"#6098b8":"#be7b78"}" stroke="#6b7177"/><path d="M150 ${surf}H${x1}v14q0 24-25 24h-50q-24 0-24-23Z" fill="${implant}" stroke="#5b8292"/><path d="M${x2} ${surf}h99v16q0 22-24 22h-50q-25 0-25-24Z" fill="${implant}" stroke="#5b8292"/>`;
 body+=contact(90,tapW-5)+contact(162,67)+contact(615,60)+pin(87+tapW/2,surf-34,"B","Body",c.vb)+pin(196,surf-34,"S","Source",0)+pin(645,surf-34,"D","Drain",c.vd);
 body+=label(86+tapW/2,surf+18,tpass+"+",'text-anchor="middle" font-size="14" font-weight="650" fill="'+ink+'"');
 const contactStyle='text-anchor="middle" font-size="14" font-weight="650" fill="'+ink+'"';
 body+=`<g class="wide-label" ${contactStyle}>${label(198,surf+27,gend+"+ source")}${label(642,surf+27,gend+"+ drain")}</g>
        <g class="detail-label" ${contactStyle}>${label(226,surf+24,gend+"+ S")}${label(614,surf+24,gend+"+ D")}</g>`;

 }else{body+=`<rect x="72" y="${bottom}" width="696" height="6" fill="#677d80"/><path d="M117 ${bottom+6}v13" stroke="#cbd6d7"/>`+label(124,bottom+14,"B   Body  "+Number(c.vb||0).toFixed(2)+" V",'font-size="13" fill="#d4e1e2"');}
 const gateY=surf-tox-33;
 let g=`<rect x="${lo-4}" y="${surf-tox}" width="${hi-lo+8}" height="${tox}" fill="${gold}" stroke="#bb9c63" stroke-width=".8"/>`+gate(lo-3,gateY,hi-lo+6,33)+pin((lo+hi)/2,gateY-26,"G","Gate",c.vg)+label((lo+hi)/2,gateY+22,"Gate electrode",`text-anchor="middle" font-size="14" font-weight="580" fill="#f0f7f6"`);
 let leaders="";
 if(!c.mapLayer){
   const nearGate=lo+19;
   const labelX=cap?145:234;
   const oxideY=Math.round(surf-tox/2+71);
   const oxideStyle='fill="#513e32" font-size="13" font-weight="600"';
   leaders=`<g data-callout class="wide-label"><path d="M${nearGate} ${surf-tox/2}l-10 66H${labelX+5}" fill="none" stroke="#6f5649" stroke-width="1.2"/>
       ${label(labelX,oxideY,"Gate oxide",'text-anchor="end" '+oxideStyle)}</g>
     <g data-callout class="detail-label"><path d="M${nearGate} ${surf-tox/2}l-10 66h-8" fill="none" stroke="#6f5649" stroke-width="1.2"/>
       ${label(lo-7,oxideY+14,"Gate oxide",oxideStyle)}</g>`;
   if(visible){
     const x=cap?360:334, endY=surf+Math.max(65,baseDepth+extra*.45+10);
     leaders+=`<g data-callout><path d="M${x} ${surf+band(x)}l12 ${endY-surf-band(x)}h15" fill="none" stroke="#484244" stroke-width="1.15"/>`+
       label(x+31,endY+5,"Inversion layer",'fill="#283e42" font-size="14" font-weight="650"')+'</g>';
   }
 }
 extraInfo=label(715,bottom-23,tpass+"-type "+(p?"well":"body"),`class="wide-label" text-anchor="end" font-size="17" font-weight="650" fill="${ink}"`);
 if(!cap&&m.pinched&&!c.mapLayer){
   const sign=reverse?-1:1;
   const labelX=rightEnd+sign*26,anchor=reverse?"end":"start";
   const lineY=reverse?247:222;
   const width=Math.abs(edgeX-rightEnd);
   const atEdge=width<1?"Pinch-off onset":"Pinch-off";
   const percent=(width<1?"":"≈")+Math.round(m.pinchX*100)+"% of L";
   const compactX=rightEnd-sign*3;
   leaders+=`<g data-pinchoff>
     <rect x="${Math.min(edgeX,rightEnd)}" y="${surf}" width="${width}" height="${Math.max(17,maxBand*.84)}" fill="#ffb649" opacity=".52"/>
     <path d="M${edgeX} ${surf}v24" fill="none" stroke="#a43d0a" stroke-width="1.65" stroke-dasharray="3 2"/>
     <g data-callout class="wide-label" text-anchor="${anchor}" fill="#702908">
       <path d="M${edgeX} ${surf+24}V${lineY-4}H${labelX-sign*6}" fill="none" stroke="#853a1c"/>
       ${label(labelX,lineY,atEdge,'font-size="14" font-weight="650"')}
       ${label(labelX,lineY+16,percent,'font-size="12"')}
     </g>
     <g data-callout class="detail-label" text-anchor="${reverse?"start":"end"}" fill="#702908">
       <path d="M${edgeX} ${surf+24}V${lineY-15}H${compactX-sign*25}" fill="none" stroke="#853a1c"/>
       ${label(compactX,lineY,atEdge,'font-size="13" font-weight="650"')}
       ${label(compactX,lineY+15,percent,'font-size="12"')}
     </g></g>`;
 }
 const ruler=`<path d="M${lo} 304H${hi}M${lo} 299v10M${hi} 299v10" stroke="#95b7ca" stroke-width="1.1"/><text x="420" y="326" fill="#bed6e5" class="section-ruler" font-family="monospace" font-size="13" text-anchor="middle">${cap?"Gate footprint":"Channel length  "+Number(c.length||2).toFixed(1)+" µm"}</text>`;
 let markCharge="";
 const chEnd=cap?hi:edgeX, edgeColor=p?"#702945":"#075865";
 const shade=p?"#ae4466":"#057d80", light=p?"#ffb390":"#3cf1d3";
 if(visible&&maxBand>.14&&!c.mapLayer){
   const contour=[];
   for(let i=0;i<=72;i++){
     const x=leftEnd+(chEnd-leftEnd)*i/72;
     const h=m.pinched&&i===72?0:band(x);
     contour.push(x.toFixed(2)+","+(surf+h).toFixed(2));
   }
   const shape=`M${leftEnd} ${surf}L${contour.join(" ")}L${chEnd} ${surf}Z`;
   markCharge=`<g data-channel data-height="${maxBand.toFixed(3)}" data-gain="${gain}">
     <defs><linearGradient id="ss-layer" x2="0" y2="1">
       <stop stop-color="${edgeColor}"/><stop offset=".52" stop-color="${shade}"/><stop offset="1" stop-color="${p?"#d5677e":"#0ea8a2"}"/>
     </linearGradient></defs>
     <path d="${shape}" stroke="${edgeColor}" stroke-width="1.4" fill="url(#ss-layer)"/>
     <path d="M${contour.join(" ")}" fill="none" stroke="${light}" stroke-width="1.2" opacity=".86"/>
   </g>`;
   if(c.zeroOutline&&!cap&&!m.junctionForward&&(c.layer==="carriers"||c.layer==="current")){
     // Reversing the terminal roles also changes the effective source bias.
     const zero=reverse?MosPhysics.model(id,{...c,vd:0}):m;
     const y=surf+unit*gain*Math.abs(zero.qsrc);
     if(zero.overdrive>0)markCharge+=`<path data-zero-outline d="M${lo} ${y}H${hi}" stroke="#234458" stroke-width="1.2" stroke-dasharray="4 4" opacity=".84" fill="none"/>`;
   }
   if(c.layer==="carriers"){
     for(let i=0;i<26;i++){
       const x=leftEnd+(chEnd-leftEnd)*(i+.5)/26;
       const h=band(x);
       for(let j=0;j<3;j++){
         if(h<6+9*j)break;
         const y=surf+4+9*j+(i%3)*.6;
         if(Math.abs(y-surf-h/2)<3.8&&!cap&&Math.abs(m.current)>1e-13)continue;
         marks+=`<circle cx="${x.toFixed(2)}" cy="${y}" r="${p?2.45:1.8}" stroke="${light}" fill="${p?"none":"#adffef"}" stroke-width="${p?1.4:.6}"/>`;
       }
     }
   }
 }
 // The flow crosses the depleted end even after the charge sheet has tapered out.
 const path=[];
 for(let i=0;i<=48;i++){
   const x=lo+(hi-lo)*i/48;
   path.push(`L${x.toFixed(2)} ${(surf+Math.max(3,band(x)/2)).toFixed(2)}`);
 }
 const forwardPaths=cap?[]:[`M${lo-37} ${surf+7} ${path.join(" ")} L${hi+37} ${surf+7}`];
 return {markup:defs()+body+charges+markCharge+marks+g+leaders+extraInfo+ruler,
   paths:p?[]:forwardPaths,holePaths:p?forwardPaths:[],field:"",
   defaultProbe:{x:510,y:152.5},bounds:{x:72,y:top,width:696,height:bottom-top}};

}
function inspect(id,s,x,y){const m=s.m,cap=isCM(id),p=id==="pmos",tox=clamp(6+(s.tox||12)*.2,7,14),a=cap?177:x1,b=cap?665:x2;let region="Passivation / exterior",detail="Move the probe into the silicon or gate stack to read this section.",valid=false,terminal="";
 if(x>=72&&x<=768&&y>=top&&y<=bottom){region=p?"n-type well":"p-type body";detail="The body provides the background doping and forms junctions with the source and drain.";valid=x>=a&&x<=b;
 const fraction=(x-a)/(b-a);
  const beyondPinch=!cap&&m.pinched&&(m.polarity*s.vd<0?fraction<m.pinchX:fraction>m.pinchX);
  if(valid&&y<top+10&&beyondPinch){
    region="Pinch-off region";detail="The inversion charge tapers to zero here. The lateral field sweeps carriers toward the collecting terminal.";
  }
  else if(valid&&y<top+channelProfile(id,s).height(x)){region="Inversion layer";detail=p?"Mobile holes accumulate at the well surface under sufficient negative gate bias.":"Mobile electrons form an inversion sheet just below the oxide. The band height represents their local sheet charge.";}
 else if(valid&&y<top+10&&cap&&m.mode==="accumulation"){region="Hole accumulation";detail="A negative gate attracts mobile holes to the oxide interface."}
  else if(valid&&y<top+43&&m.mode!=="accumulation"){region="Surface depletion";detail="Mobile majority carriers recede, leaving ionized dopants in the space-charge region."}
 if(!cap&&y<top+35&&((x>150&&x<x1)||(x>x2&&x<690))){terminal=x<x1?"S":"D";region=(p?"p+ ":"n+ ")+(terminal==="S"?"source":"drain");detail="A heavily doped contact connects this diffusion to the external terminal.";valid=false;}
 if(!cap&&x>85&&x<144&&y<top+23){region="Body tap";terminal="B";detail="This ohmic contact sets the body potential.";valid=false;}
 }else if(x>=a-4&&x<=b+4&&y<top&&y>=top-tox){region="Gate oxide";detail="The insulating dielectric supports the gate field. A changing bias charges the gate capacitance.";valid=true;}
 else if(x>=a-4&&x<=b+4&&y<top-tox&&y>top-tox-36){region="Gate electrode";terminal="G";detail="The external gate source sets the electrode potential.";valid=true;}
 return{region,detail,valid,terminal,...localCoords(id,s,x,y)};}
function layout(id,s){const power=["vdmos","vmos","trench","shield","superjunction","ldmos"].includes(id),p=id==="pmos",integ=id==="cmos"||id==="bcd";const yy=99+clamp(s.slice??.5,0,1)*141;let g=defs();const gateFill="#b5aaa0";g+=`<rect x="99" y="66" width="646" height="198" rx="4" fill="#89a3a5" stroke="#b3c6c5" stroke-width="2"/><rect x="105" y="72" width="634" height="186" fill="url(#ss-strip)"/>`;
 if(integ){const blocks=id==="bcd"?["Bipolar sensor","CMOS logic","Power LDMOS"]:["PMOS in n-well","NMOS in substrate"];blocks.forEach((v,i)=>{let w=555/blocks.length,x=140+i*w;g+=`<rect x="${x}" y="115" width="${w-12}" height="84" fill="${[rose,blue,gold][i]}" rx="2"/><text x="${x+(w-12)/2}" y="160" text-anchor="middle" fill="${ink}" font-size="15">${v}</text>`;});}
 else if(power){for(let j=0;j<7;j++){const x=145+j*77;g+=`<rect x="${x}" y="85" width="49" height="155" rx="3" fill="#8db8cb" stroke="#4c707b"/><rect x="${x+4}" y="93" width="8" height="138" rx="2" fill="${gateFill}"/><rect x="${x+35}" y="93" width="8" height="138" rx="2" fill="${gateFill}"/>`;for(let i=0;i<3;i++)g+=`<rect x="${x+17}" y="${104+i*45}" width="14" height="17" fill="#cf9a8d" stroke="#796a64"/>`;}}
 else{for(const [xx,w,v,col] of [[125,64,"Body",p?blue:rose],[212,96,"Source",p?rose:blue],[324,181,"Gate",gold],[521,148,"Drain",p?rose:blue]]){if(id==="moscap"&&v!=="Gate"&&v!=="Body")continue;g+=`<rect x="${xx}" y="92" width="${w}" height="143" fill="${col}" stroke="#536a6e" rx="3"/><text x="${xx+w/2}" y="168" text-anchor="middle" font-weight="600" fill="${ink}" font-size="14">${v}</text>`;}}
 g+=`<path d="M66 ${yy}H777" stroke="#ffe49a" stroke-width="2" stroke-dasharray="8 5"/><circle cx="76" cy="${yy}" r="12" fill="#f2d48b"/><circle cx="765" cy="${yy}" r="12" fill="#f2d48b"/><text x="76" y="${yy+4}" text-anchor="middle" font-weight="700" font-size="12">A</text><text x="765" y="${yy+4}" text-anchor="middle" font-weight="700" font-size="12">A′</text><text x="420" y="303" text-anchor="middle" fill="#b9cdd1" font-size="14">Drag the cut line to select a transverse section</text>`;
 return {markup:g,paths:[],holePaths:[],bounds:{x:99,y:66,width:646,height:198},defaultProbe:{x:420,y:yy}};}
function arrowForOverlay(d,color,reverse){return `<path d="${d}" stroke="${color}" stroke-dasharray="4 7" stroke-width="2" opacity=".78" fill="none"/>`;}
window.StationSections={draw,inspect,layout,localCoords,simpleArrow,arrowForOverlay,mapDepth};
})();
