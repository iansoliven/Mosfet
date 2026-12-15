(function renderSectionLibrary(){
"use strict";
const U=ProbeUI,C=StationCharts,{esc,fmt,si}=C;
const layers={structure:["Structure","layers"],carriers:["Carriers","carrier"],field:["Field","field"],potential:["Potential","potential"],current:["Current","current"]};
function markup(id,c,view){if(view==="layout")return StationSections.layout(id,c);if(U.isCore(id))return StationSections.draw(id,c);if(U.isPower(id))return PowerSections.draw(id,c);return IntegrationBench.draw(id,c)}
function inspect(id,c,x,y){if(U.isCore(id))return StationSections.inspect(id,c,x,y);if(U.isPower(id))return PowerSections.inspect(id,x,y,c);return IntegrationBench.inspect(id,x,y,c)}
function quantitativeMap(id,c,layer){if(layer!=="field"&&layer!=="potential")return "";const lo=id==="moscap"?177:249,hi=id==="moscap"?665:591,surface=151;let out="";const nx=23,ny=13;
 const pixDepth=j=>Math.pow(j/ny,1.5)*100;
 const color=v=>{const n=U.clamp(v,-1,1);return `hsl(${n<0?224:22},${Math.abs(n)*72}%,${90-49*Math.abs(n)}%,.79)`;};
 const vref=c.colorRange||Math.max(.5,Math.abs(c.m.surface||0),Math.abs(c.vd||0)+.6,Math.abs(c.vb||0));
 const vals=Array.from({length:ny+1},()=>[]);
 for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){const r=MosPhysics.local(id,c,c.m,i/nx,pixDepth(j)*2.35);vals[j].push(r.quantitative?r.potential:null);}
 if(layer==="potential"){
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const corners=[vals[j][i],vals[j][i+1],vals[j+1][i],vals[j+1][i+1]];if(corners.some(v=>v==null))continue;const v=corners.reduce((a,b)=>a+b,0)/4;out+=`<rect x="${lo+i*(hi-lo)/nx}" y="${surface+pixDepth(j)}" width="${(hi-lo)/nx+.4}" height="${pixDepth(j+1)-pixDepth(j)+.4}" fill="${color(v/vref)}"/>`;}
 }
 const all=vals.flat().filter(x=>x!==null),min=Math.min(...all),max=Math.max(...all);
  for(let z=-12;z<=12;z++){const lev=vref*z/12;if(lev<=min||lev>=max)continue;let d="";for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
   const a=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]];const pts=[];for(let k=0;k<4;k++){const [x1,y1]=a[k],[x2,y2]=a[(k+1)%4],v1=vals[y1][x1],v2=vals[y2][x2];if(v1===null||v2===null||((v1<lev)===(v2<lev)))continue;let f=(lev-v1)/(v2-v1);pts.push([lo+(x1+(x2-x1)*f)*(hi-lo)/nx,surface+pixDepth(y1)+(pixDepth(y2)-pixDepth(y1))*f]);}if(pts.length>=2)d+=`M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}L${pts[1][0].toFixed(1)} ${pts[1][1].toFixed(1)}`;}
   out+=`<path d="${d}" fill="none" stroke="#3e4469" opacity="${layer==="field"?.38:.85}" stroke-width="1.2"/>`;}
 if(layer==="field"){for(let j=0;j<=2;j++)for(let i=0;i<10;i++){
   const f=(i+.5)/10,depth=[1,12,37][j],rr=MosPhysics.local(id,c,c.m,f,depth*2.35);
   if(!rr.quantitative||rr.field<50)continue;
   // Components of the potential gradient in the magnified drawing coordinates.
   const ex=rr.lateralField*c.m.dimensions.length/(hi-lo),ey=rr.normalField*2.35e-9,norm=Math.hypot(ex,ey);
   const length=fieldArrowLength(rr.field);
   if(norm)out+=StationSections.simpleArrow(lo+f*(hi-lo),surface+depth,length*ex/norm,length*ey/norm,"#624b8b");
 }}
 return `<g pointer-events="none">${out}</g>`;}
function fieldArrowLength(magnitude){return 7+3.7*U.clamp(Math.log10(magnitude/1e3),0,5);}
function fieldKey(){
 const entries=[1,100].map((k,i)=>`<g transform="translate(${8+i*79} 13)">${StationSections.simpleArrow(0,0,fieldArrowLength(k*1e5),0,"#dcc4f8")}<text x="27" y="3" fill="#f1eaf8" font-size="10">${k} kV/cm</text></g>`).join("");
 return `<g id="field-key" transform="translate(665 315)" role="img" aria-label="Electric-field arrow lengths for one and one hundred kilovolts per centimetre" pointer-events="none"><rect width="168" height="21" rx="4" fill="#23313f"/>${entries}</g>`;
}
function sectionArt(id,c,view){
 const core=U.isCore(id),layer=c.layer,layout=view==="layout";
 const safeCtx=core&&(layer==="field"||layer==="potential")?{...c,layer:"structure",mapLayer:true}:c;const sc=markup(id,safeCtx,view);
 let art=sc.markup;
 if(!layout){if(core)art+=quantitativeMap(id,c,layer);else if(layer==="field")art+=sc.field||"";else if(layer==="potential")art+=(sc.potential||sc.field||"");else if(layer==="carriers")art+=sc.charge||"";}
 return {sc,art};
}
function stage(id,c,state,{secondary=false,measurePoint=null}={}){
 const {view="section"}=state,layer=state.layer||"carriers",core=U.isCore(id);
 const {sc,art}=sectionArt(id,c,view),m=c.m,layout=view==="layout",isPower=U.isPower(id);
 const current=m.current||0,active=!!(m.nFlux||m.pFlux||Math.abs(current)>1e-13||Math.abs(measurePoint?.id||0)>1e-9||c.active==="diode"||c.active==="channel");
 let electron=sc.paths||[],hole=sc.holePaths||[],diode=[],reverse=core?(id==="pmos"?c.vd>0:c.vd<0):isPower?c.vd<0:false;
 const ddiode=measurePoint?.diode??m.diode??0;const dchannel=measurePoint?.channel??m.channelCurrent??current;
 if(isPower&&Math.abs(ddiode)>.0001){diode=sc.diodePaths||[];if(Math.abs(dchannel)<Math.max(1e-4,Math.abs(ddiode)*.015))electron=[]}
 if(!active||layout){electron=[];hole=[];diode=[]}
 let tr="";const showFlow=!layout&&(layer==="carriers"||layer==="current");
 const groups=[];
 if(showFlow){for(const [paths,clr,typ,direction] of [[electron,"#8ef1df","electron",reverse?-1:1],[hole,"#ffcc9d","hole",reverse?-1:1],[diode,"#ffce9f","diode",1]]){for(const d of paths){const index=groups.length;const dir=layer==="current"&&typ==="electron"?-direction:direction;groups.push({id:index,dir,typ});const pathColor=layer==="current"?"#f8d176":clr;
 tr+=`<path data-flowpath="${index}" d="${d}" fill="none" stroke="${pathColor}" stroke-width="${layer==="current"?2.1:1.1}" opacity=".72"/>`;
 for(let j=0;j<9;j++){if(layer==="current"){tr+=`<path data-flow="${index}" data-step="${j/9}" d="m-3.2-2.3 4.9 2.3-4.9 2.3" fill="none" stroke="#ffe3a0" stroke-width="1.9" stroke-linecap="round"/>`;}else{tr+=`<circle data-flow="${index}" data-step="${j/9}" r="${typ==="electron"?2.6:3.1}" fill="${typ==="hole"?"#795147":clr}" stroke="${typ==="hole"?"#ffd39c":"#163e45"}" stroke-width="${typ==="hole"?1.5:1}"/>`;}}
 if(layer==="carriers")tr+=`<path data-flow="${index}" data-step=".602" d="m-4-3 6 3-6 3" fill="none" stroke="${clr}" stroke-width="2" stroke-linecap="round"/>`;
 }}}
 const enlarged=core&&!layout&&showFlow;
 let legendNote='<span class="legend-spacer">Geometry magnified</span>';
 if(enlarged){
   const heightLabel=id==="moscap"&&m.mode!=="inversion"?m.region:
     m.mode==="weak"?"Weak inversion":"Height shows |Qinv|";
   const charge=v=>{const value=Math.abs(v)*1e5;return value<.01?"<0.01":fmt(value,1);};
   const values=id==="moscap"||m.junctionForward?"":`<b>S ${esc(charge(m.qsrc))}</b><b>D ${esc(charge(m.qdr))} nC/cm²</b>`;
   legendNote=`<span class="charge-endpoints" title="Source and drain magnitudes of mobile sheet charge. The vertical profile is enlarged for visibility.">${heightLabel} ${values}</span>`;
 }
 let key=[["n-type","#83b4cf"],["p-type","#dba39a"],["Gate oxide","#edc77b"]];
 if(!layout&&layer==="carriers"){if(id==="pmos"||id==="moscap"&&m.mode==="accumulation")key.push(["Holes","#ffcea0","ring"]);else if(id!=="moscap"||m.channel>.07)key.push(["Electrons","#8feadc","dot"]);if(diode.length)key.push(["Diode current","#ffcea0","dot"]);}if(layer==="field")key.push(["E-field","#bf9be6"]);if(layer==="potential")key.push(["Equipotentials","#c6b0e9"]);if(layer==="current")key.push(["Conventional current","#f7d585"]);
 const direction=reverse?"D → S":"S → D";
  const flowLabel=core&&id!=="moscap"&&!layout&&showFlow?
    !active?"Zero net flow":layer==="current"? "ID  "+(current>0?"D → S":"S → D"):
    (id==="pmos"?"Holes  ":"Electrons  ")+direction : "";
  const sub=layout?"Plan view":"Transverse section";const status=layout?"Cut A–A′":core?"Analytical model":U.isPower(id)?"Schematic geometry":"Circuit model";
 const h=`<div class="device-stage inner-stage"><div class="stage-top"><span><i class="lamp ${state.running===false?"stopped":""}"></i>${esc(layout?"TOP VIEW":"SECTION A–A′")}<span class="top-slice-hint"> / ${esc(sub)}</span></span><span>${flowLabel?`<span class="direction-label">${flowLabel} · </span>`:""}${esc(status)}</span></div><div class="section-window"><svg class="device-svg" id="silicon-view" role="group" tabindex="0" aria-label="${esc(U.names[id])} ${layout?"layout, drag the section line":"cross-section. Click or use arrow keys to move the probe."}" viewBox="0 0 840 340"><g id="sample-art">${art}</g>${!layout&&core&&layer==="field"?fieldKey():""}<g pointer-events="none" id="flux">${tr}</g><g pointer-events="none" id="probe-marks"></g></svg>${StationOptics.locator()}</div><div class="stage-legend">${U.legend(key)}${!layout&&core&&layer==="potential"?`<span class="color-legend"><i></i>${fmt(-(c.colorRange||1),2)} to +${fmt(c.colorRange||1,2)} V vs source</span>`:""}${!layout&&core&&layer==="field"?'<span>Length varies with log |E|. Probe for kV/cm.</span>':""}${legendNote}</div></div>`;
 return{html:h,sc,groups};}
function marks(st,ctx){if(st.view==="layout")return "";let view=st.probeKey||"A";return Object.entries(st.probes||{}).filter(([k,v])=>v&&(k==="A"||st.dual)).map(([k,p])=>{let col=k==="A"?"#f3c36e":"#83dece",x=p.x,y=p.y,tx=Math.max(15,x-42),ty=Math.max(16,y>139&&y<171?y-67:y-36);
 const location=StationOptics.projection(ctx,p);
 const zoom=st.camera.z;
 const scale=1/Math.pow(zoom,.8);
 const transform=`translate(${location.x} ${location.y}) scale(${scale}) translate(${-x} ${-y})`;
 return `<g transform="${transform}" opacity="${k===view?1:.72}"><circle cx="${x}" cy="${y}" r="8" fill="none" stroke="#173b42" stroke-width="3.8"/><circle cx="${x}" cy="${y}" r="8" fill="none" stroke="${col}" stroke-width="1.8"/><path d="M${x-13} ${y}h7m12 0h7M${x} ${y-13}v7m0 12v7" stroke="${col}" stroke-width="1.2"/><path d="M${x-6} ${y-7}L${tx+12} ${ty+7}" stroke="${col}" stroke-width="1.45"/><rect x="${tx-2}" y="${ty-4}" width="22" height="21" rx="4" fill="${col}" stroke="#344842"/><text x="${tx+9}" y="${ty+11}" fill="#252f29" font-size="13" text-anchor="middle" font-weight="700">${k}</text></g>`}).join("");}
function prepareFlows(host,groups){return groups.map(g=>{const line=host.querySelector(`[data-flowpath="${g.id}"]`);if(!line)return null;let len=line.getTotalLength(),pos=[];for(let i=0;i<=96;i++){let p=line.getPointAtLength(i/96*len);pos.push([p.x,p.y])}return{...g,pos,nodes:[...host.querySelectorAll(`[data-flow="${g.id}"]`)].map(node=>[node,Number(node.dataset.step)])}}).filter(Boolean)}
function motion(arr,phase){for(const g of arr){for(const [n,delta] of g.nodes){const f=((phase*g.dir+delta)%1+1)%1*95,k=Math.floor(f),p=g.pos[k],q=g.pos[k+1],x=p[0]+(q[0]-p[0])*(f-k),y=p[1]+(q[1]-p[1])*(f-k);if(n.tagName==="circle"){n.setAttribute("cx",x.toFixed(1));n.setAttribute("cy",y.toFixed(1))}else n.setAttribute("transform",`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${Math.atan2(q[1]-p[1],q[0]-p[0])*180/Math.PI+(g.dir<0?180:0)})`);}}}
function layerbar(current){return `<div class="layerbar" role="group" aria-label="Physical overlay"><span class="layer-label">Overlay</span>${Object.entries(layers).map(([k,[s,ic]])=>`<button class="layer-btn" data-set="layer" data-value="${k}" aria-pressed="${k===current}">${U.ico(ic)}${s}</button>`).join("")}</div>`}
window.DeviceView={stage,sectionArt,inspect,marks,prepareFlows,motion,layerbar,layers};
})();
