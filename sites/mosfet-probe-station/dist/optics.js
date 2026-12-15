(function labOptics(root){
  "use strict";
  const {clamp,isCore}=ProbeUI;
  const {fmt,svgEl}=StationCharts;
  const W=840, H=340;
  const fit=()=>({z:1,x:W/2,y:H/2,hand:false});
  const controls=()=>`<div id="lens-controls" class="lens-controls" role="group" aria-label="Silicon magnification">
    <button type="button" data-lens="minus" title="Zoom out (−)" aria-label="Zoom out">−</button>
    <input id="lens-power" type="range" min="1" max="8" step="0.1" aria-label="Silicon zoom" title="Zoom from 1× to 8×">
    <button type="button" data-lens="plus" title="Zoom in (+)" aria-label="Zoom in">+</button>
    <output for="lens-power" id="lens-reading"></output>
    <button type="button" data-lens="channel" title="Frame the channel under the gate (C)" hidden>Channel</button>
    <button type="button" data-lens="fit" title="Fit entire device (0)" aria-label="Fit entire device">Fit</button>
    <button type="button" data-lens="pan" title="Drag to pan or hold Shift while dragging" aria-label="Pan view" aria-pressed="false">
      <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.2 12V5a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v8q0 7-6.7 7c-2.6 0-4.4-1.3-5.8-3.5l-4-6.1c-1-1.7.9-3 2.2-1.8l2.3 2.3"/></svg>
    </button>
  </div>`;

  function projection(context,point,inverse=false){
    if(!point||!context||!isCore(context.id))return point;
    return StationSections.mapDepth(context.id,context.ctx,point,inverse);
  }

  function locator(){
    return `<svg class="lens-map" id="lens-map" viewBox="0 0 840 340" hidden
      role="img" aria-label="Device overview. Drag to recenter the magnified view.">
      <use href="#sample-art" pointer-events="none"/>
      <path fill="#052030" fill-opacity=".6" fill-rule="evenodd"/>
      <rect fill="none" stroke="#ffdb86" stroke-width="1.6" vector-effect="non-scaling-stroke"/>
    </svg>`;
  }

  function init(st,getContext,placeProbe,drawProbes,updateTopology){
    const scene=()=>document.getElementById("silicon-view");
    const probe=()=>st.view==="layout"?{x:420,y:99+141*st.s.slice}:
      projection(getContext(),st.probes[st.probeKey])||{x:420,y:170};
    const touches=new Map();
    let gesture=null;
    const resize=new ResizeObserver(()=>apply());
    // SVG uses xMidYMid meet. The longer screen axis reveals more than the
    // viewBox, especially in the expanded view and on narrow phones.
    function viewSize(svg){
      const {width,height}=svg.getBoundingClientRect();
      const scale=Math.min(width/W,height/H)||1;
      return {width:width/scale||W,height:height/scale||H};
    }
    function apply(){
      const svg=scene(), tools=document.getElementById("lens-controls");
      if(!svg||!tools)return;
      const cam=st.camera, z=cam.z, w=W/z, h=H/z;
      const size=viewSize(svg);
      const width=Math.min(W,size.width/z), height=Math.min(H,size.height/z);
      const x=clamp(cam.x-width/2,0,W-width), y=clamp(cam.y-height/2,0,H-height);
      cam.x=x+width/2;cam.y=y+height/2;
      if(z===1)cam.hand=false;
      svg.setAttribute("viewBox",`${cam.x-w/2} ${cam.y-h/2} ${w} ${h}`);
      svg.classList.toggle("pan-mode",cam.hand);
      const id=getContext().id;
      svg.classList.toggle("close-up",width<(id==="moscap"?665:550));
      svg.classList.toggle("gate-frame",width<(id==="moscap"?665:550)&&x<249&&x+width>591);
      // Clip a label and its leader together when a zoom cuts through the text.
      for(const group of svg.querySelectorAll("[data-callout]")){
        const clipped=z>1&&Array.from(group.querySelectorAll("text")).some(text=>{
          const b=text.getBBox();
          return b.x<x||b.x+b.width>x+width||b.y<y||b.y+b.height>y+height;
        });
        group.style.visibility=clipped?"hidden":"";
      }
      const key=svg.querySelector("#field-key");
      if(key)key.setAttribute("transform",`translate(${x+8/z} ${y+height-25/z}) scale(${1/z})`);
      const map=document.getElementById("lens-map");
      map.toggleAttribute("hidden",z===1);
      if(z>1){
        map.querySelector("path").setAttribute("d",`M0 0H840V340H0Z M${x} ${y}h${width}v${height}h-${width}Z`);
        const frame=map.querySelector("rect");
        for(const [k,v] of Object.entries({x,y,width,height}))frame.setAttribute(k,v);
      }
      const channel=tools.querySelector("[data-lens=channel]");
      channel.hidden=st.view==="layout"||!isCore(id);
      channel.textContent=id==="moscap"?"Gate":"Channel";
      const slider=tools.querySelector("input"), display=fmt(z,1)+"×";
      slider.value=z;
      slider.setAttribute("aria-valuetext",display);
      tools.querySelector("output").textContent=display;
      tools.querySelector("[data-lens=minus]").disabled=z===1;
      tools.querySelector("[data-lens=plus]").disabled=z===8;
      const pan=tools.querySelector("[data-lens=pan]");
      pan.disabled=z===1;
      pan.setAttribute("aria-pressed",String(cam.hand));
      const hint=svg.closest(".device-stage").querySelector(".top-slice-hint");
      hint.textContent=z===1?(st.view==="layout"?" / Plan view":" / Transverse section"):
        ` / ${display} · ${cam.hand?"Drag to pan":"Shift + drag to pan"}`;
    }
    function zoom(target,anchor=null,focus=null){
      const cam=st.camera, previous=cam.z;
      const z=clamp(Math.round(target*10)/10,1,8);
      if(focus){
        cam.x=focus.x;cam.y=focus.y;cam.hand=false;
      }else if(z===previous)return;
      else if(anchor){
        cam.x=anchor.x+(cam.x-anchor.x)*previous/z;
        cam.y=anchor.y+(cam.y-anchor.y)*previous/z;
      }else if(previous===1){
        const p=probe();
        cam.x=p.x;cam.y=p.y;
      }
      cam.z=z;
      apply();
      drawProbes();
      if((previous===1)!==(z===1))updateTopology();
    }
    function center(point){
      st.camera.x=point.x;st.camera.y=point.y;
      apply();
    }
    function follow(){
      if(st.camera.z===1)return;
      const pos=probe(), cam=st.camera;
      if(Math.abs(pos.x-cam.x)>.43*W/cam.z||Math.abs(pos.y-cam.y)>.43*H/cam.z)center(pos);
    }
    function buttons(action){
      const cam=st.camera;
      if(action==="fit")zoom(1);
      if(action==="channel"&&st.view!=="layout"&&isCore(getContext().id)){
        const size=viewSize(scene()), span=getContext().id==="moscap"?565:427;
        const factor=Math.min(size.width/span,size.height/155);
        zoom(factor,null,{x:420,y:169});
      }
      if(action==="plus")zoom(cam.z+.5);
      if(action==="minus")zoom(cam.z-.5);
      if(action==="pan"){cam.hand=!cam.hand;apply();}
    }
    function key(e){
      if(e.ctrlKey||e.metaKey||e.altKey)return;
      const action={"+":"plus","=":"plus","-":"minus","0":"fit","c":"channel"}[e.key];
      if(action){e.preventDefault();buttons(action);}
    }
    function pair(){
      const [a,b]=touches.values();
      return {clientX:(a.clientX+b.clientX)/2,clientY:(a.clientY+b.clientY)/2,
        span:Math.max(2,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY))};
    }
    function point(e){
      const location=svgEl(scene(),e);
      if(location.x<0||location.x>W||location.y<0||location.y>H)return;
      placeProbe(st.view==="layout"?location:projection(getContext(),location,true));
    }
    function down(e){
      const svg=scene(), map=e.target.closest("#lens-map");
      if((e.button!==0&&e.button!==1)||(!map&&!svg.contains(e.target)))return;
      const pan=st.camera.z>1&&(e.shiftKey||e.button===1||st.camera.hand);
      if(!pan&&e.target.closest("[data-block]"))return;
      if(touches.size>=2)return;
      touches.set(e.pointerId,e);
      svg.focus({preventScroll:true});
      e.currentTarget.setPointerCapture(e.pointerId);
      e.preventDefault();
      if(touches.size===2){
        const mid=pair();
        gesture={kind:"pinch",ratio:st.camera.z/mid.span,anchor:svgEl(svg,mid)};
      }else if(map){
        gesture={kind:"overview"};
        center(svgEl(map,e));
      }else if(pan){
        gesture={kind:"pan",anchor:svgEl(svg,e)};
      }else{
        gesture={kind:"probe",start:e,pending:e.pointerType==="touch"};
        if(!gesture.pending)point(e);
      }
    }
    function move(e){
      if(!touches.has(e.pointerId)||!gesture)return;
      touches.set(e.pointerId,e);
      if(gesture.kind==="overview"){center(svgEl(document.getElementById("lens-map"),e));return;}
      if(gesture.kind==="probe"){
        const a=gesture.start;
        if(gesture.pending&&Math.hypot(e.clientX-a.clientX,e.clientY-a.clientY)<5)return;
        gesture.pending=false;point(e);return;
      }
      const mid=gesture.kind==="pinch"?pair():e;
      if(gesture.kind==="pinch")zoom(mid.span*gesture.ratio,gesture.anchor);
      const p=svgEl(scene(),mid);
      center({x:st.camera.x+gesture.anchor.x-p.x,y:st.camera.y+gesture.anchor.y-p.y});
    }
    function up(e){
      if(!touches.delete(e.pointerId))return;
      if(gesture?.pending&&e.type==="pointerup")point(e);
      if(touches.size===1){
        gesture={kind:"pan",anchor:svgEl(scene(),touches.values().next().value)};
      }else gesture=null;
    }
    function mount(){
      const host=document.getElementById("scene-host");
      let bar=document.getElementById("lens-controls");
      if(!bar){
        host.insertAdjacentHTML("beforebegin",controls());
        bar=document.getElementById("lens-controls");
      }
      if(!host.dataset.optics){
        host.dataset.optics="on";
        touches.clear();gesture=null;
        resize.disconnect();
        resize.observe(host);
        bar.addEventListener("click",e=>buttons(e.target.closest("button")?.dataset.lens));
        bar.addEventListener("input",e=>zoom(e.target.valueAsNumber));
        host.addEventListener("keydown",key);
        host.addEventListener("wheel",e=>{
          if(!e.target.closest("#silicon-view"))return;
          const step=e.deltaY*(e.deltaMode===1?15:e.deltaMode===2?300:1);
          if(!step)return;
          if(st.camera.z===1&&step>0&&!e.ctrlKey)return;
          e.preventDefault();
          const delta=Math.max(.1,Math.min(1,Math.abs(step)*.004));
          zoom(st.camera.z-Math.sign(step)*delta,svgEl(scene(),e));
        },{passive:false});
        host.addEventListener("pointerdown",down);
        host.addEventListener("pointermove",move);
        for(const event of ["pointerup","pointercancel","lostpointercapture"])host.addEventListener(event,up);
      }
      apply();
    }
    return {mount,follow,active:()=>!!gesture&&!!scene()};
  }
  root.StationOptics={init,fit,projection,controls,locator};
})(window);
