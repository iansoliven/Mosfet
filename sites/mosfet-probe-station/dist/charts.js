(function chartAsset(){
"use strict";
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));const green="#087b62",grid="#dce5e0",dark="#52696b";const cool=["#98c9b3","#669e91","#167860","#97aaaf"],hot="#be8748";
function fmt(v,d=2){if(v===null||v===undefined||!Number.isFinite(v))return "—";let a=Math.abs(v);if(a<1e-12)v=0;if(a!==0&&(a<.0001||a>=1e6))return v.toExponential(1).replace("e+","e");return Number(v.toFixed(d)).toLocaleString("en-US",{maximumFractionDigits:d,useGrouping:false})}
function si(v,unit,d=2){if(v==null||!Number.isFinite(v))return "—";if(Math.abs(v)<1e-18)return "0 "+unit;let powers=[[1e9,"G"],[1e6,"M"],[1e3,"k"],[1,""],[1e-3,"m"],[1e-6,"µ"],[1e-9,"n"],[1e-12,"p"],[1e-15,"f"],[1e-18,"a"]];const p=powers.find(a=>Math.abs(v)>=a[0])||powers.at(-1);return fmt(v/p[0],d)+" "+p[1]+unit}
function axis(v,d=2){let a=Math.abs(v);if(a!==0&&(a>=1e5||a<.001))return v.toExponential(1).replace(".0e","e").replace("e+","e");return fmt(v,a>0&&a<.1?Math.max(d,1-Math.floor(Math.log10(a))):d)}
function esc(s=""){return String(s).replace(/[&<>"']/g,t=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[t]))}
function svgEl(el,e){const pt=el.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;let mat=el.getScreenCTM();return mat?pt.matrixTransform(mat.inverse()):{x:0,y:0}}
let plotSerial=0;
function plotDomain(data){let {series,xmin,xmax,ymin,ymax,log=false}=data;
 let pass=series.flatMap(z=>z.points).filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&(!log||p.y>0));if(!pass.length)pass=[{x:0,y:0},{x:1,y:1}];
 const extent=(key,f)=>pass.reduce((v,p)=>f(v,p[key]),f===Math.min?Infinity:-Infinity);
 xmin=Number.isFinite(xmin)?xmin:extent("x",Math.min);xmax=Number.isFinite(xmax)?xmax:extent("x",Math.max);if(xmin===xmax)xmax+=1;
 if(log){ymax=Number.isFinite(ymax)&&ymax>0?ymax:Math.max(1e-13,extent("y",Math.max));ymin=Number.isFinite(ymin)&&ymin>0?ymin:Math.max(ymax*1e-8,extent("y",Math.min),1e-16);ymin=Math.pow(10,Math.floor(Math.log10(ymin)));ymax=Math.pow(10,Math.ceil(Math.log10(ymax)));if(ymax<=ymin)ymax=ymin*10;}else{ymin=Number.isFinite(ymin)?ymin:Math.min(0,extent("y",Math.min));ymax=Number.isFinite(ymax)?ymax:Math.max(0,extent("y",Math.max));if(Math.abs(ymax-ymin)<1e-15){ymax=ymin+1}const pad=(ymax-ymin)*.06;if(ymin<0)ymin-=pad;if(ymax>0)ymax+=pad;}
 return {xmin,xmax,ymin,ymax};
}
function plot(data){const w=780,h=230,l=77,r=22,t=17,b=48;const {series,xlabel,ylabel,mark,log=false}=data;
 const {xmin,xmax,ymin,ymax}=data.domain||plotDomain(data), clipId="station-plot-"+(++plotSerial);
 const ytr=v=>log?Math.log10(Math.max(ymin,v)):v;const ax=x=>l+(x-xmin)/(xmax-xmin)*(w-l-r),ay=y=>t+(1-(ytr(y)-ytr(ymin))/(ytr(ymax)-ytr(ymin)))*(h-t-b);
 let o=`<svg viewBox="0 0 ${w} ${h}" class="plot-svg" data-xmin="${xmin}" data-xmax="${xmax}" data-left="${l}" data-right="${w-r}" data-ymin="${ymin}" data-ymax="${ymax}" tabindex="0" role="slider" aria-label="${esc(data.aria||"Curve cursor. Use left and right arrows to inspect.")}" aria-valuemin="${xmin}" aria-valuemax="${xmax}" aria-valuenow="${clamp(mark?.x??xmin,xmin,xmax)}"><defs><clipPath id="${clipId}"><rect x="${l-1}" y="${t-1}" width="${w-l-r+2}" height="${h-t-b+2}"/></clipPath></defs>`;
 for(let j=0;j<=5;j++){const v=xmin+(xmax-xmin)*j/5,x=ax(v);o+=`<path d="M${x} ${t}V${h-b}" stroke="${grid}" stroke-dasharray="2 4"/><text x="${x}" y="${h-b+17}" text-anchor="middle" font-size="12" fill="${dark}">${axis(v,Math.abs(xmax-xmin)<1?3:2)}</text>`}
 const yl=log?Array.from({length:Math.round(Math.log10(ymax/ymin))+1},(_,i)=>ymin*10**i).filter((z,i,a)=>a.length<=6||i%2===0||i===a.length-1):Array.from({length:5},(_,i)=>ymin+(ymax-ymin)*i/4);
 for(const v of yl){const y=ay(v);o+=`<path d="M${l} ${y}H${w-r}" stroke="${grid}"/><text x="${l-9}" y="${y+4}" text-anchor="end" font-size="12" fill="${dark}">${axis(v,2)}</text>`}
 o+=`<text x="${(w+l-r)/2}" y="${h-7}" text-anchor="middle" fill="#526565" font-size="13">${esc(xlabel)}</text><text transform="translate(18 ${(h+t-b)/2}) rotate(-90)" text-anchor="middle" fill="#526565" font-size="13">${esc(ylabel)}</text><g clip-path="url(#${clipId})">`;
 const event=data.landmark;
 if(event&&event.x>xmin&&event.x<xmax){
   const x=ax(event.x), lx=clamp(x,l+50,w-r-50);
   o+=`<g data-landmark><path d="M${x} ${t+18}V${h-b}" stroke="#778fa0" stroke-dasharray="3 4"/>
     <rect x="${lx-47}" y="${t}" width="94" height="18" rx="4" fill="#e7eff5"/>
     <text text-anchor="middle" x="${lx}" y="${t+13}" font-size="12" fill="#37566e">${esc(event.label)} ${fmt(event.x,2)} V</text></g>`;
 }
 for(const z of series){let pen=false,d="";for(const p of z.points){if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||(log&&p.y<=0)){pen=false;continue}d+=(pen?"L":"M")+ax(p.x).toFixed(2)+","+ay(p.y).toFixed(2);pen=true}o+=`<path d="${d}" fill="none" stroke="${z.color||green}" opacity="${z.opacity||1}" stroke-width="${z.width||2.5}" ${z.dash?'stroke-dasharray="6 4"':""} vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;}
 if(mark&&Number.isFinite(mark.x)&&Number.isFinite(mark.y)&&(!log||mark.y>0)){const x=ax(mark.x),y=ay(mark.y);o+=`<path d="M${x} ${t}V${h-b}" stroke="${hot}" stroke-dasharray="4 4"/><circle cx="${x}" cy="${y}" r="6" fill="white" stroke="${hot}" stroke-width="2.1"/><circle cx="${x}" cy="${y}" r="2.4" fill="${hot}"/>`;}
 return o+'<g data-hover></g></g></svg>';}
function preview(svg,e){
 const host=svg.parentNode,d=host.traces;
 if(!d)return;
 const point=svgEl(svg,e), left=Number(svg.dataset.left),right=Number(svg.dataset.right);
 const hover=svg.querySelector("[data-hover]");
 let tip=host.querySelector(".plot-tip");
 if(point.x<left||point.x>right||point.y<17||point.y>182){
   hover.replaceChildren();tip?.remove();return;
 }
 const x=axisX(svg,e), ymin=Number(svg.dataset.ymin),ymax=Number(svg.dataset.ymax);
 const unit=label=>label.match(/\(([^()]*)\)$/)?.[1]||"";
 const transform=y=>d.log?Math.log10(y):y;
 let markers=`<path d="M${point.x} 17V182" stroke="#446777" stroke-dasharray="3 3"/>`;
 const rows=[];
 for(const line of d.series){
   const a=line.points, i=closest(a,x), p=a[i];
   if(!p)continue;
   const next=a[p.x>x?i-1:i+1]||p;
   if(!Number.isFinite(p.y)||d.log&&p.y<=0)continue;
   const f=next.x===p.x?0:clamp((x-p.x)/(next.x-p.x),0,1);
   if(f&&(!Number.isFinite(next.y)||d.log&&next.y<=0))continue;
   const y=transform(p.y)+(f?f*(transform(next.y)-transform(p.y)):0);
   const py=182-165*(y-transform(ymin))/(transform(ymax)-transform(ymin));
   const color=line.color||green;
   markers+=`<circle cx="${point.x}" cy="${py}" r="4" fill="${color}" stroke="white" stroke-width="1.5"/>`;
   const value=d.log?10**y:y;
   rows.push(`<div><i style="background:${color}"></i>${esc(line.name)}<span>${fmt(value,4)} ${esc(unit(d.ylabel))}</span></div>`);
 }
 hover.innerHTML=markers;
 if(!tip){
   tip=document.createElement("div");tip.className="plot-tip";
   host.append(tip);
   svg.addEventListener("pointerleave",()=>{tip.remove();hover.replaceChildren();},{once:true});
 }
 tip.innerHTML=`<b>${esc(d.xlabel)} · ${fmt(x,4)}</b>`+rows.join("");
 const at=e.clientX-host.getBoundingClientRect().left;
 const pos=at+tip.offsetWidth+14<host.clientWidth?at+12:at-tip.offsetWidth-12;
 tip.style.left=Math.max(0,pos)+"px";
}

function closest(arr,x){let best=0,dist=Infinity;for(let i=0;i<arr.length;i++){let d=Math.abs(arr[i].x-x);if(d<dist){dist=d;best=i}}return best}
function axisX(el,e){const p=svgEl(el,e),d=el.dataset,frac=clamp((p.x-(+d.left))/(+d.right-(+d.left)),0,1);return +d.xmin+frac*(+d.xmax-(+d.xmin))}
function samples(n,x0,x1,f){return Array.from({length:n},(_,i)=>{const x=x0+(x1-x0)*i/(n-1);return{x,y:f(x)}});}
function scope(curves,range,names){const w=820,l=83,r=30,t=15,b=29,row=49,h=t+b+row*curves.length,W=w-l-r;
 const {start,end}=range;const toX=t=>l+(t-start)/(end-start)*W;
 let out=`<svg viewBox="0 0 ${w} ${h}" tabindex="0" role="slider" aria-label="Oscilloscope time cursor. Drag or use arrow keys." aria-valuemin="${start}" aria-valuemax="${end}" aria-valuenow="${range.cursor}" class="scope-svg" data-left="${l}" data-right="${w-r}" data-xmin="${start}" data-xmax="${end}">`;
 const step=(end-start)/8;
 const scale=end>=1?1:end>=1e-3?1e-3:end>=1e-6?1e-6:1e-9;
 const digits=clamp(1-Math.floor(Math.log10(step/scale)),1,6);
 const relative=end/step>10000;
 for(let j=0;j<=8;j++){const x=l+W*j/8;
  const tick=relative?(j===0?si(start,"s",5):"+"+si(step*j,"s",2)):si(start+step*j,"s",digits);out+=`<path d="M${x} ${t-4}V${h-b+2}" stroke="#405662" stroke-dasharray="${j%2?"2 5":"2 3"}"/><text x="${x}" y="${h-7}" text-anchor="middle" font-family="monospace" font-size="12" fill="#b3cbd0">${esc(tick)}</text>`}
 curves.forEach((line,i)=>{const key=line.key,Y=t+i*row;let min=Math.min(0,...line.points.map(p=>p.y)),max=Math.max(0,...line.points.map(p=>p.y));if(max-min<1e-15){max=1;min=0}const sy=v=>Y+5+(1-(v-min)/(max-min))*(row-14);
 if(min<0&&max>0)out+=`<path d="M${l} ${sy(0)}H${w-r}" stroke="#b3cbd0" stroke-opacity=".52" stroke-dasharray="4 4"/>`;
 let path=line.points.map((p,i)=>(i?"L":"M")+toX(p.x).toFixed(1)+","+sy(p.y).toFixed(1)).join("");
 out+=`<path d="M${l} ${Y+row-5}H${w-r}" stroke="#49606a" opacity=".7"/><text x="14" y="${Y+18}" fill="${line.color}" font-weight="650" font-size="15">${esc(line.name)}</text><text x="14" y="${Y+36}" fill="#a9bec4" font-size="11">${esc(si(max?max:min,line.unit,1))}</text><path d="${path}" fill="none" stroke="${line.color}" vector-effect="non-scaling-stroke" stroke-width="1.9" stroke-linejoin="round"/>`;});
 out+='<g data-cursors></g></svg>';return out;}
function cursorMarkup(start,end,a,b,enabled,h){const x=v=>83+(v-start)/(end-start)*(820-83-30);const left=clamp(x(Math.min(a,b)),83,790),right=clamp(x(Math.max(a,b)),83,790);
 const window=enabled&&right>left?`<rect data-interval x="${left}" y="15" width="${right-left}" height="${h-44}" fill="#8eedda" opacity=".085"/>`:"";
 return window+[[a,"A","#f4c472"],[b,"B","#9de4d2"]].map(([v,n,c],i)=>{if(i&&!enabled||v<start||v>end||!Number.isFinite(v))return "";const px=x(v);return `<g><path d="M${px} 14V${h-28}" stroke="${c}" stroke-width="1.4" stroke-dasharray="${i?"5 4":"3 2"}"/><rect x="${px-7}" y="1" width="14" height="13" rx="2.5" fill="${c}"/><text text-anchor="middle" x="${px}" y="11" font-size="9" font-weight="750" fill="#17323a">${n}</text></g>`}).join("")}
window.StationCharts={fmt,si,esc,plot,plotDomain,preview,axisX,closest,samples,svgEl,scope,cursorMarkup,cool,hot,green};
})();
