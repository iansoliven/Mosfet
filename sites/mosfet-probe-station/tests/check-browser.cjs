"use strict";
const assert=require("node:assert/strict");
const path=require("node:path");
const {pathToFileURL}=require("node:url");
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const input=process.argv[2];
const url=/^https?:/.test(input)?input:pathToFileURL(path.resolve(input)).href;

async function inspect(browser){
 const page=await browser.newPage({reducedMotion:"reduce",viewport:{width:1366,height:900}});
 const errors=[],network=[];
 page.on("pageerror",e=>errors.push(e.message));
 page.on("requestfailed",r=>errors.push(r.failure().errorText+" "+r.url()));
 page.on("request",r=>{if(/^https?:/.test(r.url())&&new URL(r.url()).origin!==new URL(url).origin)network.push(r.url());});
 page.setDefaultTimeout(5000);
 const loc=selector=>page.locator(selector);
 const click=selector=>loc(selector).first().click();
 const text=selector=>loc(selector).innerText();
 const choose=(key,value)=>loc(`[data-select="${key}"]`).selectOption(String(value));
 const setting=(key,value)=>click(`[data-set="${key}"][data-value="${value}"]`);
 const act=key=>click(`[data-act="${key}"]`);
 const nav=key=>click(`[data-nav="${key}"]`);
 const frame=()=>page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
 const num=async(group,key,value)=>{
   const el=loc(`[data-num="${group}"][data-key="${key}"]`);
   await el.fill(String(value));await el.press("Tab");await frame();
 };
 const marks=()=>loc("#probe-marks>g").evaluateAll(nodes=>nodes.map(n=>[
    +n.querySelector("circle").getAttribute("cx"),+n.querySelector("circle").getAttribute("cy")]));
 const plotDomain=()=>loc("#plot-mount svg").evaluate(svg=>[svg.dataset.xmin,svg.dataset.xmax,svg.dataset.ymin,svg.dataset.ymax]);
 const guide=async id=>{await act("guide");await click(`[data-lesson="${id}"]`);};
 const same=(a,b,tol=1e-5)=>assert.ok(Math.abs(a-b)<tol,`${a} differs from ${b}`);
 await page.goto(url);
 await loc("#silicon-view").waitFor();
 assert.equal(await loc('[data-num="s"][data-key="vg"]').inputValue(),"3.00");
 same(+(await loc('[data-num="s"][data-key="vd"]').inputValue()),.1);
 const titles=await page.evaluate(()=>ProbeLessons.map(l=>({id:l.id,steps:l.steps.map(s=>({title:s.title,tab:s.tab,device:s.device,fixture:s.fixture,test:s.test}))})));
 let steps=0;
 for(const g of titles){
   await guide(g.id);
   for(let i=0;i<g.steps.length;i++){
     const step=g.steps[i];
     assert.ok((await text("#lesson-band")).includes(step.title));
     assert.equal(await loc(`[data-nav="${step.tab}"]`).getAttribute("aria-current"),"page");
     const [control,v]=step.tab==="ate"?["test",step.test]:step.tab==="switching"?["fixture",step.fixture]:["device",step.device];
     assert.equal(await loc(`[data-select="${control}"]`).inputValue(),v);
     assert.ok(!(await text("#workspace")).includes("NaN"),step.title+" invalid reading");
     assert.equal(await loc("#silicon-view").count(),1);
     if(g.id==="body-effect"&&i===2){
       same(+await loc('[data-num="s"][data-key="vg"]').inputValue(),3.16,.006);
       const readings=(await text("#plot-foot")).match(/(?:Reference ID|Active ID) ([\d.]+ [a-zµ]*A)/g);
       assert.equal(readings[0].split("ID ")[1],readings[1].split("ID ")[1]);
     }
     steps++;await act("nextstep");
   }
 }
 console.log("Guided experiments:",titles.length,"  Steps checked:",steps);

 await guide("channel");await loc("#silicon-view").press("Shift+ArrowLeft");await act("dual");
 await loc("#silicon-view").press("Shift+ArrowRight");const both=await marks();assert.equal(both.length,2);
 await act("nextstep");assert.deepEqual(await marks(),both);
 await act("save-probes");await loc("#silicon-view").press("Shift+ArrowDown");assert.notDeepEqual(await marks(),both);
 await act("recall-probes");assert.deepEqual(await marks(),both);
 await act("endlesson");await page.reload();await act("recall-probes");assert.deepEqual(await marks(),both);
 await guide("channel");await act("nextstep");const guidedMeters=await text("#device-readouts");
 await act("endlesson");
 await num("s","vd",1.7);await num("s","vg",1.55);await num("s","vb",-.8);
 await num("s","vd",.1);await num("s","vb",0);await num("s","vg",3);
 assert.equal(await text("#device-readouts"),guidedMeters);
 await choose("device","moscap");await setting("plot","profile");await loc("#silicon-view").press("Shift+ArrowRight");
 const mc=await marks();await choose("device","nmos");const nm=await marks();
 mc.forEach((m,i)=>{same((m[0]-177)/488,(nm[i][0]-249)/342);same(m[1],nm[i][1]);});
 assert.equal(await loc('[data-set=plot][data-value=profile]').getAttribute("aria-pressed"),"true");

 await setting("plot","output");await num("s","vd",2.5);const pre=await text("#device-readouts");
 await act("snapshot");await loc('[data-option=clm]').check();
 assert.notEqual(await text("#device-readouts"),pre);assert.ok((await text("#plot-foot")).includes("Ref 1"));
 await setting("layer","potential");await loc('[data-option=scaleLock]').check();
 const domain=await plotDomain(),color=await text(".color-legend");
 await num("s","vd",4.5);assert.deepEqual(await plotDomain(),domain);assert.equal(await text(".color-legend"),color);
 await act("restore-ref");same(+await loc('[data-num=s][data-key=vd]').inputValue(),2.5);
 assert.equal(await loc('[data-option=clm]').isChecked(),false);
 await loc('[data-option=scaleLock]').uncheck();await act("clearref");
 await choose("device","moscap");await setting("plot","cv");await num("s","vg",2);
 const qslow=await text("#plot-foot");await choose("cvFrequency","high");assert.notEqual(await text("#plot-foot"),qslow);
 assert.ok((await text("#plot-foot")).includes("µF/cm²"));await choose("cvUnits","normalized");assert.ok((await text("#plot-foot")).includes("C/Cox"));
 await act("snapshot");assert.ok((await text("#plot-foot")).includes("12 nm"));await act("clearref");

 const ids=await loc('[data-select=device] option').evaluateAll(ns=>ns.map(o=>o.value));
 for(const id of ids){await choose("device",id);assert.ok((await text("#topology-host")).trim().length>60,id);await setting("view","layout");await loc("#silicon-view").press("ArrowDown");await setting("view","section");}
 await choose("device","cmos");await setting("plot","transient");await loc('[data-option=resolveSupply]').check();
 assert.ok((await text("#plot-foot")).includes("Supply IDD"));assert.ok((await text("#plot-foot")).includes("Load charging"));
 let ts=await loc("#plot-mount svg").getAttribute("aria-valuenow");await loc("#current-plot svg").press("Shift+ArrowRight");await frame();
 assert.notEqual(await loc("#plot-mount svg").getAttribute("aria-valuenow"),ts);
 assert.equal(await loc("#plot-mount svg").getAttribute("aria-valuenow"),await loc("#current-plot svg").getAttribute("aria-valuenow"));
 await choose("device","bcd");await act("bcd-coupling");await loc("[data-bcd=tie]").selectOption("guard");await loc("[data-bcd=edge]").selectOption("fall");await click("[data-bcd=peak]");await act("closecoupling");
 await page.waitForFunction(()=>!document.getElementById("bcd-dialog").open&&!document.getElementById("bcd-coupling-host").firstChild);

 await nav("fields");await loc("[data-fr=map]").press("ArrowRight");
 await loc("[data-fr=geometry]").selectOption({index:3});await loc("[data-fr=pin]").click();
 await loc("[data-fr=case]").selectOption("transport");await loc("[data-fr=geometry]").selectOption({index:0});
 assert.ok((await text("[data-fr=readout]")).length>40);
 await choose("fieldCase","junction");await loc("[data-doping]").selectOption({index:2});assert.ok((await text("#reference-work")).includes("diffusion"));
 await nav("station");await choose("device","ldmos");await act("field-transport");assert.equal(await loc("[data-fr=case]").inputValue(),"transport");
 await act("backToStation");assert.equal(await loc("[data-select=device]").inputValue(),"ldmos");
 console.log("DC, C–V, topology, synchronized CMOS, BCD, saved probes and quantitative field references passed.");

 await nav("switching");
 const fixtures=await loc("[data-select=fixture] option").evaluateAll(ns=>ns.map(o=>o.value));
 for(const f of fixtures){
   await choose("fixture",f);
   const devices=await loc("[data-select=switchDevice] option").evaluateAll(ns=>ns.map(o=>o.value));
   for(const d of devices){await choose("switchDevice",d);assert.ok((await text("#scope-coupling")).includes("Miller QGD"));}
   if(f==="inductive"){await num("sw","gateLow",-2);await num("sw","rg",20);}
   for(const n of [1,4,12]){await setting("cycles",n);assert.ok(await loc("#scope-mount svg").count());}
   await act("edgezoom");await act("dualTime");await loc("#scope-mount svg").press("Shift+ArrowRight");
   assert.ok((await text("#scope-inspector")).includes("Δ"));await act("dualTime");
 }
 await choose("recoveryModel","reference");await loc("[data-ref=case]").selectOption("hot");await click("[data-ref=bounds]");
 assert.ok((await text("#reference-work")).includes("895"));await choose("fixture","buck");
 await choose("initial","off");await act("rewind");await act("run");await page.waitForTimeout(220);await act("run");
 assert.ok((await text("#scope-runstats")).includes("Hold"));
 await nav("ate");
 const tests=await loc("[data-select=test] option").evaluateAll(ns=>ns.map(o=>o.value));
 for(const t of tests){
   await choose("test",t);
   if(t==="threshold"){await loc("#ate-drain-connection").selectOption({index:1});assert.ok((await text("#ate-force-text")).length>10);}
   if(t==="gatecharge"||t==="recovery"){
     assert.equal(await loc(".mi-plot").count(),t==="gatecharge"?2:1);await click("[data-mi-window]");await loc("[data-mi-slider=B]").press("ArrowLeft");
   }
   assert.ok((await text("#ate-extraction")).length>65);
 }
 await choose("test","recovery");await choose("recoveryModel","reference");await loc("[data-ref=case]").selectOption("cold");
 assert.ok((await text("#reference-work")).includes("651"));await act("review");
 for(let i=0;i<4;i++){
   assert.equal(await loc("[data-review=reveal]").isDisabled(),true);assert.equal(await loc("#review-work .device-svg").count(),0);
   await loc("[data-answer=fixture]").selectOption({index:1});await loc("[data-answer=path]").first().check();
   await click("[data-review=reveal]");assert.ok(await loc("[data-review=repeat]").isVisible());if(i!==3)await click("[data-review=next]");
 }
 await click("[data-review=exit]");assert.ok(await loc("[data-select=test]").isVisible());
 console.log("Switching fixtures:",fixtures.length,"× 6 geometries. ATE fixtures:",tests.length,". Four blind captures and both recovery instruments passed.");

 for(const w of [390,320]){
  await page.setViewportSize({width:w,height:800});
  for(const n of ["station","switching","ate","fields"]){
   await nav(n);
   const overflow=await page.evaluate(()=>({screen:innerWidth,content:document.documentElement.scrollWidth,
     overflow:[...document.querySelectorAll("main *,header *")].filter(e=>e.getBoundingClientRect().right>innerWidth+2&&e.getBoundingClientRect().width>1).map(e=>e.tagName+"."+e.className).slice(0,5)}));
   assert.ok(overflow.content<=w+1,n+" "+w+" "+JSON.stringify(overflow));
  }
 }
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
 console.log("320 px and 390 px layouts passed. No runtime errors or external requests.");
 await page.close();
 const animated=await browser.newPage({reducedMotion:"no-preference",viewport:{width:1280,height:850}});
 const liveErrors=[];
 animated.on("pageerror",e=>liveErrors.push(e.message));
 await animated.goto(url);
 const carrier=animated.locator("#flux circle").first();
 const initial=await carrier.getAttribute("cx");
 await animated.waitForFunction(x=>document.querySelector("#flux circle")?.getAttribute("cx")!==x,initial);
 await animated.locator("[data-act=run]").click();
 const held=await carrier.getAttribute("cx");await animated.waitForTimeout(160);assert.equal(await carrier.getAttribute("cx"),held);
 for(const tab of ["fields","ate","switching"]){
   await animated.goto(url.split("#")[0]+"#"+tab);
   await animated.locator(`[data-nav="${tab}"][aria-current=page]`).waitFor();
 }
 await animated.locator("[data-act=run]").click();
 const live=animated.locator("#scope-mount svg");const earlier=Number(await live.getAttribute("aria-valuenow"));
 await animated.waitForFunction(t=>Number(document.querySelector("#scope-mount svg")?.getAttribute("aria-valuenow"))>t,earlier);
 await animated.locator("[data-act=run]").click();assert.deepEqual(liveErrors,[]);await animated.close();
 console.log("Manual knob order reproduced the guide; live carrier motion, pause, direct instrument links and the free-running scope passed.");
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});try{await inspect(b);}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
