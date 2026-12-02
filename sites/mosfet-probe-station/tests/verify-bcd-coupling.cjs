const assert=require("node:assert/strict");
const path=require("node:path");
const model=require(process.argv[2]?path.resolve(process.argv[2]):"../dist/bcd-coupling.js");
const s=model.setup;

// Independent time-domain integration of nodal KCL, using pF, kΩ, V and ns.
for(const edge of ["rise","fall"])for(const T of [4,12,40]){
  const peaks=[];
  for(const [tie,R] of [["remote",s.remoteK],["guard",s.guardK]]){
    const cfg={tie,edge,edgeNs:T},h=.002;
    const c1=s.cd+s.csub+s.cv,c2=s.cin+s.cv,det=c1*c2-s.cv*s.cv;
    function rates(v,u,slope){
      const f=s.cd*slope-v/R,g=-u/s.rv;
      return [(c2*f+s.cv*g)/det,(s.cv*f+c1*g)/det];
    }
    let v=0,u=0,peak=0,maxError=0;
    for(let i=0;i<Math.round((T+50)/h);i++){
      const q=model.sample(cfg,i*h);
      const slope=i<Math.round(T/h)?(edge==="rise"?10:-10)/T:0;
      assert(Math.abs(q.injectMA-q.returnMA-q.sensorJunctionMA-s.csub*q.subSlope)<1e-11);
      assert(Math.abs(q.sensorJunctionMA-q.senseV/s.rv-s.cin*q.senseSlope)<1e-11);
      maxError=Math.max(maxError,Math.abs(q.senseV-u),Math.abs(q.subV-v));
      peak=Math.max(peak,Math.abs(q.senseV));
      const a=rates(v,u,slope),b=rates(v+h*a[0]/2,u+h*a[1]/2,slope);
      const c=rates(v+h*b[0]/2,u+h*b[1]/2,slope),d=rates(v+h*c[0],u+h*c[1],slope);
      v+=h*(a[0]+2*b[0]+2*c[0]+d[0])/6;u+=h*(a[1]+2*b[1]+2*c[1]+d[1])/6;
    }
    assert(maxError<1e-8);peaks.push(peak);
  }
  assert(peaks[1]<peaks[0]);
  console.log(edge+" "+T+" ns: |sensor| peak "+peaks.map(v=>(v*1000).toFixed(3)+" mV").join(" / "));
}
