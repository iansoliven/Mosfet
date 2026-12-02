const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const dist = path.resolve(__dirname,"../../sites/mosfet-probe-station/dist");
function read(name) {
  const staged=path.join(__dirname,name);
  return fs.readFileSync(fs.existsSync(staged)?staged:path.join(dist,name),"utf8");
}
const context={};
context.window=context;
vm.createContext(context);
for(const name of ["physics.js","switching.js","measurements.js","measurement-inspector.js"]) {
  vm.runInContext(read(name),context,{filename:name});
}
const {Measurements,MeasurementInspector:inspector}=context;
function close(actual,expected,tolerance=2e-7) {
  assert(Math.abs(actual-expected)<=Math.max(1e-18,Math.abs(expected)*tolerance),String(actual)+" vs "+String(expected));
}
for(const gate of [4,4.5,8,12])for(const load of [.5,8,20])for(const gateCurrent of [.5,2,10]) {
  const r=Measurements.run("gatecharge",{gate,load,gateCurrent}),c=inspector.acquire(r),last=r.points.length-1;
  const forward=inspector.interval(c,0,last),reverse=inspector.interval(c,last,0);
  close(forward.signed,r.metrics.totalC);
  close(forward.slew,r.metrics.slewC);
  close(reverse.signed,-forward.signed);close(reverse.slew,-forward.slew);
  close(forward.dt,r.metrics.durationS);close(reverse.dt,-forward.dt);
  close(inspector.interval(c,0,0).signed,0);
  if(c.dividedMiller)assert(forward.qgd>=0 && forward.qgd<=forward.slew+1e-18);
}
for(const load of [.5,8,20])for(const slew of [25,100,400])for(const temp of [-40,25,125]) {
  const r=Measurements.run("recovery",{load,slew,temp}),c=inspector.acquire(r);
  const {a,b}=c.bounds;
  const f=inspector.interval(c,a,b),v=inspector.interval(c,b,a);
  close(f.reverse,r.metrics.terminalC);close(f.stored+f.capacitive,f.reverse);
  close(f.stored,r.metrics.storedC,1e-5);close(f.capacitive,r.metrics.capacitiveC,1e-4);
  close(f.signed,-f.reverse);close(v.signed,-f.signed);close(v.stored,-f.stored);
  close(v.capacitive,-f.capacitive);close(v.reverse,-f.reverse);
}
const crossing={id:"recovery",points:[{t:0,x:0,y:2},{t:3e-9,x:3,y:-4}],metrics:{tailS:3e-9}};
const single=inspector.acquire(crossing),both=inspector.interval(single,0,1);
assert(!single.branches);close(both.reverse,4e-9);close(both.signed,-3e-9);
for(const body of [0,1,2])for(const criterion of [.05,.25,2])for(const temp of [-40,25,125]) {
  const tied=Measurements.run("threshold",{body,criterion,temp,drainConnection:"tied"});
  const fixed=Measurements.run("threshold",{body,criterion,temp});
  assert(tied.points.every(p=>p.vg===p.vd)&&fixed.points.every(p=>p.vd===.1));
  for(const r of [tied,fixed]){
    close(r.points[r.pickIndex].id,criterion*1e-3);
    assert.equal(inspector.defaultIndex(r),r.pickIndex);
  }
}

async function browserCheck() {
  const {chromium}=require(process.env.PLAYWRIGHT_ROOT ||
    "C:/Users/ianso/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
  const launched=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXE ||
    "C:/Program Files/Google/Chrome/Application/chrome.exe",args:["--disable-background-networking"]});
  try {
    const page=await launched.newPage({viewport:{width:1120,height:900},reducedMotion:"reduce"});
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));page.setDefaultTimeout(5000);
    // Use the actual station entry point with the three staging assets inserted.
    let html=read("index.html").replace('<link rel="stylesheet" href="station.css">',()=>"<style>"+read("station.css")+"</style>");
    if(!html.includes('src="measurement-inspector.js"'))html=html.replace('<script src="benches.js">','<script src="measurement-inspector.js"></script><script src="benches.js">');
    html=html.replace(/<script src="([^"]+)"><\/script>/g,(_,name)=>"<script>"+read(name)+"</script>");
    await page.setContent(html);await page.locator("[data-nav=ate]").click();
    await page.locator("#ate-drain-connection").selectOption("tied");
    assert((await page.locator("#ate-force-text").textContent()).includes("Tie gate and drain"));
    assert((await page.locator("#ate-extraction").textContent()).includes("VG = VD"));
    await page.locator("[data-select=test]").selectOption("gatecharge");
    assert.equal(await page.locator(".mi-plot").count(),2);
    const minfo=()=>page.locator(".mi-measures").innerText();
    const nominal=await minfo();assert(nominal.includes("QG during drain slew"));
    const nominalPlot=await page.locator(".mi-plot").first().getAttribute("aria-label");
    assert(nominalPlot.includes("Integrated gate charge"));
    const sliderA=page.locator("[data-mi-slider=A]"),sliderB=page.locator("[data-mi-slider=B]");
    await sliderA.press("End");await sliderB.press("Home");
    let integral=await page.locator(".mi-measures dd").nth(1).innerText();assert(parseFloat(integral)<0);
    const counts=await page.locator(".mi-plot [data-mi-cursors] text").allTextContents();assert.equal(counts.length,4);
    const gateValue=await page.locator("#ate-meters .meter").nth(1).innerText();assert(/\b0 V/.test(gateValue),gateValue);
    await page.locator("[data-mi-window]").click();assert.equal(await minfo(),nominal);
    await page.locator("[data-mi-active=A]").click();
    const svg=page.locator(".mi-plot").last();const bounds=await svg.boundingBox();
    await svg.click({position:{x:bounds.width*.62,y:bounds.height*.55}});
    assert.equal(await page.locator("[data-mi-active=A]").getAttribute("aria-pressed"),"true");
    assert((await minfo())!==nominal);
    await page.locator("[data-set=layer][data-value=field]").click();
    assert.equal(await page.locator("[data-mi-active=A]").getAttribute("aria-pressed"),"true");
    await page.locator("[data-act=extract]").click();assert.equal(await minfo(),nominal);
    await page.locator("[data-select=test]").selectOption("recovery");
    assert.equal(await page.locator(".mi-plot").count(),1);assert.equal(await page.locator(".mi-keys span").count(),3);
    const defaultRecovery=await minfo();assert(defaultRecovery.includes("Stored-carrier"));
    assert((await page.locator(".mi-windows").innerText()).includes("integration window"));
    await sliderA.press("End");await sliderB.press("Home");
    const reverseArea=await page.locator(".mi-measures dd").nth(2).innerText();assert(parseFloat(reverseArea)<0);
    await page.locator("[data-mi-window]").click();assert.equal(await minfo(),defaultRecovery);
    await page.setViewportSize({width:365,height:800});
    await page.waitForFunction(()=>document.querySelector(".mi-plot").viewBox.baseVal.width<410);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
    await page.locator("[data-select=test]").selectOption("ron");
    assert.equal(await page.locator(".mi-inspector").count(),0);assert(await page.locator("#plot-mount .plot-svg").isVisible());
    assert.deepEqual(errors,[]);
    console.log("ATE browser regression passed for tied-drain extraction, paired plots, cursor direction, return-to-extraction, persistence and mobile layout.");
  }finally{await launched.close();}
}
console.log("Passed 36 gate-charge, 27 recovery, one unresolved zero-crossing and 54 threshold operating-point checks.");
if(process.argv.includes("--browser"))browserCheck().catch(e=>{console.error(e);process.exitCode=1;});
