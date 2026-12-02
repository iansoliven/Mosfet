(function sectionAssets(){
"use strict";
const ink="#182f3d", pale="#deebec", green="#8eeac5", blue="#81b8d8", rose="#e6aaa0", gold="#eec977";
const x1=249,x2=591,top=151,bottom=286;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
function label(x,y,text,options=""){return `<text x="${x}" y="${y}" ${options}>${text}</text>`}
function pin(x,y,letter,name){return `<g><path d="M${x} ${y+2}v23" stroke="#aec3c8" stroke-width="1.4"/><circle cx="${x}" cy="${y}" r="3" fill="#bdd2d3"/><text x="${x}" y="${y-14}" text-anchor="middle" fill="#e3eeee" font-size="13" letter-spacing=".8"><tspan font-weight="700">${letter}</tspan><tspan fill="#aac0c5" dx="5">${name}</tspan></text></g>`}
function simpleArrow(x,y,dx,dy,c){const len=Math.hypot(dx,dy);if(len<.8)return "";const ux=dx/len,uy=dy/len,ex=x+dx,ey=y+dy;return `<path d="M${x} ${y}L${ex} ${ey}m${-ux*5-uy*2.8} ${-uy*5+ux*2.8}L${ex} ${ey}l${-ux*5+uy*2.8} ${-uy*5-ux*2.8}" fill="none" stroke="${c}" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round"/>`}
function defs(){return `<defs><pattern id="ss-body" patternUnits="userSpaceOnUse" width="18" height="18"><circle cx="3" cy="3" r=".9" fill="${ink}" opacity=".17"/></pattern><pattern id="ss-metal" patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(28)"><path d="M0 0v8" stroke="#d4e3e1" stroke-opacity=".18" stroke-width="2"/></pattern><pattern id="ss-strip" patternUnits="userSpaceOnUse" width="9" height="9" patternTransform="rotate(30)"><path d="M0 0v9" stroke="${ink}" stroke-width="1" opacity=".19"/></pattern><linearGradient id="ss-well" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#d69b94"/><stop offset="1" stop-color="#edb7a5"/></linearGradient><linearGradient id="ss-nwell" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#82aec6"/><stop offset="1" stop-color="#bbd8df"/></linearGradient><pattern id="ss-depleted" patternUnits="userSpaceOnUse" width="13" height="13" patternTransform="rotate(35)"><path d="M0 0v13" stroke="#f7e2ca" stroke-width="4" opacity=".48"/></pattern></defs>`}
function gate(x,y,w,h){return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="#59727b" stroke="#b0c3c4" stroke-width="1.2"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="url(#ss-metal)"/>`}
function localCoords(id,s,x,y){const left=id==="moscap"?177:x1,right=id==="moscap"?665:x2;const ratio=clamp((x-left)/(right-left),0,1);const tox=s.tox||12;const oxHeight=clamp(6+tox*.2,7,14);const dep=y>=top?(y-top)*2.35:Math.max(-tox-80,(y-top)*tox/oxHeight);return{x:ratio,depth:dep}}
function isCM(id){return id==="moscap"}
function draw(id,c){
 const m=c.m, p=id==="pmos",cap=isCM(id),q=m.channel||0;const si=p?"url(#ss-nwell)":"url(#ss-well)",implant=p?rose:blue;
 const tpass=p?"n":"p",gend=p?"p":"n",lo=cap?177:x1,hi=cap?665:x2;const sg=p?-1:1;
 const tox=clamp(6+(c.tox||12)*.20,7,14);const surf=top;
 const depth=clamp(14+Math.sqrt(Math.max(0,sg*(c.vg-c.vb)+.65))*13+Math.abs(c.vb)*3,8,58);
 const extra=clamp(Math.abs(c.vd||0)*5,0,27),pinchAt=m.pinchX??1;let leftEnd=c.vd*sg>=0?lo:hi,rightEnd=c.vd*sg>=0?hi:lo;
 const qMax=clamp(2+q*6,2,9),qd=clamp(q*(1-(Math.abs(c.vd||0)/Math.max(.12,Math.abs(m.overdrive||.12)))),0,1);
 const chEnd=cap?rightEnd:leftEnd+(rightEnd-leftEnd)*clamp(1-(m.pinch||0),.74,1);
 const gatePath=`M${leftEnd} ${surf}L${chEnd} ${surf}L${chEnd} ${surf+(cap?qMax:Math.max(1,qd*qMax))}Q${(leftEnd+chEnd)/2} ${surf+qMax*.84} ${leftEnd} ${surf+qMax}Z`;
 let marks="",field="",potential="",current="",charges="",extraInfo="";
 if(!cap){const currentFrom=c.vd*sg>=0?x2:x1;const dir=c.vd*sg>=0?-1:1;if(Math.abs(m.current||0)>1e-13){const conventional=dir*sg;for(const x of [305,405,505])current+=simpleArrow(x,top+14,33*conventional,0,"#fff0a1");}}
 for(let i=0;i<10;i++){const xx=lo+13+i*(hi-lo-26)/9;const fi=i/9;const d=depth+(cap?0:extra*fi);
   if(c.layer==="field"){const gsign=(c.vg??0)-(c.vb??0)-(cap?0:(c.vd||0)*fi);const y=gsign>=0?surf-5:surf+d*.55;field+=simpleArrow(xx,y,0,Math.sign(gsign)*clamp(Math.abs(gsign)*5+5,5,d*.7),"#7750a4");if(!cap&&Math.abs(c.vd)>.001&&i%2===0)field+=simpleArrow(xx,surf+19,-Math.sign(c.vd)*clamp(8+Math.abs(c.vd)*8,8,28),0,"#4f397b");}
   if(c.layer==="carriers"){const isAccum=m.mode==="accumulation";if(!isAccum){for(let j=0;j<2;j++)marks+=label(xx,surf+16+j*13+(i%2)*4,p?"+":"−",`text-anchor="middle" font-size="12" fill="#735750" opacity=".69"`)}else marks+=`<circle cx="${xx}" cy="${surf+6+(i%3)*3}" r="3" fill="none" stroke="${p?"#327e8e":"#b35c47"}" stroke-width="1.7"/>`;}
 }
 if(c.layer==="carriers"||c.layer==="field"||c.layer==="potential"){charges=`<path d="M${lo} ${surf+1}L${hi} ${surf+1}L${hi} ${surf+depth+extra}Q${(hi+lo)/2} ${surf+depth+5} ${lo} ${surf+depth}Z" fill="url(#ss-depleted)" opacity="${m.mode==="accumulation"?.15:.83}"/><path d="M${lo} ${surf+depth}Q${(hi+lo)/2} ${surf+depth+5} ${hi} ${surf+depth+extra}" fill="none" stroke="#956f6a" stroke-width="1.3" stroke-dasharray="5 5" opacity=".85"/>`;}
 if(c.layer==="potential"){for(let i=1;i<=7;i++){const yy=surf+3+i*(depth+8)/7;potential+=`<path d="M${lo} ${yy}Q${(lo+hi)/2} ${yy+4} ${hi} ${yy+(cap?0:extra)*i/7}" stroke="${i%2?"#755f98":"#a278a1"}" stroke-width="1.5" fill="none" opacity=".85"/>`;}}
 const contact=(x,w)=>gate(x,surf-9,w,9);
 let body=`<path d="M72 ${surf}H768V${bottom}H72Z" fill="${si}" stroke="#acc1bd" stroke-width="1.4"/><rect x="72" y="${surf}" width="696" height="${bottom-surf}" fill="url(#ss-body)"/><rect x="72" y="${bottom-10}" width="696" height="10" fill="url(#ss-strip)"/>`;
 if(!cap){const a=clamp((c.slice??.5),0,1);const tapW=29+29*a;body+=`<path d="M86 ${surf}h${tapW}v19q0 8-8 8H94q-8 0-8-8Z" fill="${p?"#6098b8":"#be7b78"}" stroke="#6b7177"/><path d="M150 ${surf}H${x1}v14q0 24-25 24h-50q-24 0-24-23Z" fill="${implant}" stroke="#5b8292"/><path d="M${x2} ${surf}h99v16q0 22-24 22h-50q-25 0-25-24Z" fill="${implant}" stroke="#5b8292"/>`;
 body+=contact(90,tapW-5)+contact(162,67)+contact(615,60)+pin(92+tapW/2,surf-34,"B","Body")+pin(194,surf-34,"S","Source")+pin(645,surf-34,"D","Drain");
 body+=label(86+tapW/2,surf+18,tpass+"+",`text-anchor="middle" font-size="14" font-weight="650" fill="${ink}"`)+label(198,surf+27,gend+"+ source",`text-anchor="middle" font-size="14" font-weight="650" fill="${ink}"`)+label(642,surf+27,gend+"+ drain",`text-anchor="middle" font-size="14" font-weight="650" fill="${ink}"`);
 }else{body+=`<rect x="72" y="${bottom}" width="696" height="6" fill="#677d80"/><path d="M117 ${bottom+6}v13" stroke="#cbd6d7"/>`+label(124,bottom+19,"B   Body contact",'font-size="13" fill="#d4e1e2"');}
 const gateY=surf-tox-33;
 let g=`<rect x="${lo-4}" y="${surf-tox}" width="${hi-lo+8}" height="${tox}" fill="${gold}" stroke="#bb9c63" stroke-width=".8"/>`+gate(lo-3,gateY,hi-lo+6,33)+pin((lo+hi)/2,gateY-26,"G","Gate")+label((lo+hi)/2,gateY+22,"Gate electrode",`text-anchor="middle" font-size="14" font-weight="580" fill="#f0f7f6"`);
 const nearGate=lo+34;const tagY=232;let leaders=`<path d="M${nearGate} ${surf-tox/2}l-13 61h-27" fill="none" stroke="#655b4e" stroke-width="1"/>`+label(nearGate-43,tagY-12,"Gate oxide",`text-anchor="end" fill="#513e32" font-size="13" font-weight="600"`);
 extraInfo=label(708,bottom-23,tpass+"-type "+(p?"well":"body"),`text-anchor="end" font-size="17" font-weight="650" fill="${ink}"`);
 if(q>.10){const xx=cap?390:370;leaders+=`<path d="M${xx} ${surf+4}l17 57h25" fill="none" stroke="#386467" stroke-width="1"/>`+label(xx+46,surf+66,"Inversion layer",'fill="#304e4c" font-size="13" font-weight="600"');}
 const ruler=`<path d="M73 304h693M73 300v8m693-8v8" stroke="#849ea7" opacity=".6"/><text x="418" y="326" fill="#a1b9be" font-family="monospace" font-size="12" text-anchor="middle">${cap?"Gate-to-body section":"Source to drain  ·  channel length "+Number(c.length||2).toFixed(1)+" µm"}</text>`;
 const markCharge=q>.03?`<path d="${gatePath}" fill="${p?"#be725c":"#398e98"}" opacity="${.48+q*.45}"/>`:"";
 if(c.layer==="carriers" && q>.07){
    const count=Math.max(3,Math.round(24*q));for(let k=0;k<count;k++){const f=(k+.4)/count,xx=leftEnd+(chEnd-leftEnd)*f;const radi=p?2.5:1.8;
    marks+=`<circle cx="${xx.toFixed(1)}" cy="${(surf+2+((k*7)%3)*.55).toFixed(1)}" r="${radi}" fill="${p?"#a77167":"#9ce6db"}" stroke="${p?"#ffddad":"#3d7476"}" stroke-width="${p?1.25:.55}"/>`;}
 }
 const forwardPaths=cap?[]:[`M${x1-37} ${surf+2} Q${x1-16} ${surf+1} ${x1+5} ${surf+3} L${x2-4} ${surf+3} Q${x2+19} ${surf+3} ${x2+37} ${surf+1}`];
 const showField=c.layer==="field"?field:c.layer==="potential"?potential:c.layer==="current"?current:"";
 return{markup:defs()+body+charges+markCharge+marks+g+leaders+extraInfo+ruler+showField,paths:p?[]:forwardPaths,holePaths:p?forwardPaths:[],field:"",defaultProbe:{x:510,y:155},bounds:{x:72,y:top,width:696,height:bottom-top}};
}
function inspect(id,s,x,y){const m=s.m,cap=isCM(id),p=id==="pmos",tox=clamp(6+(s.tox||12)*.2,7,14),a=cap?177:x1,b=cap?665:x2;let region="Passivation / exterior",detail="Move the probe into the silicon or gate stack to read this section.",valid=false,terminal="";
 if(x>=72&&x<=768&&y>=top&&y<=bottom){region=p?"n-type well":"p-type body";detail="The body provides the background doping and forms junctions with the source and drain.";valid=x>=a&&x<=b;
 if(valid&&y<top+10&&(m.channel||0)>.12){region="Inversion layer";detail=p?"Mobile holes accumulate at the well surface under sufficient negative gate bias.":"Mobile electrons supplied by the contacts occupy the surface beneath the gate.";}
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
window.StationSections={draw,inspect,layout,localCoords,simpleArrow,arrowForOverlay};
})();
