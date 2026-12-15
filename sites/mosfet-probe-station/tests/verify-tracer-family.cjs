// node verify-tracer-family.cjs [dist directory] [optional asset path]
"use strict";
const assert=require("node:assert/strict");
const path=require("node:path");
const dist=path.resolve(process.argv[2] || path.join(__dirname,"../dist"));
global.window=globalThis;
require(path.join(dist,"physics.js"));
require(path.join(dist,"charts.js"));
require(process.argv[3]?path.resolve(process.argv[3]):path.join(dist,"tracer-family.js"));
const {measure,build}=TracerFamily;
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<=tol*Math.max(Math.abs(b),1e-12),`${a} != ${b}`);
const nominal={vg:3,vd:.1,vb:0,temp:25,width:20,length:2,tox:12,doping:16.5};

for(const id of ["nmos","pmos"]){
  const sign=id==="nmos"?1:-1, p={...nominal,vg:3*sign,vd:.1*sign};
  const operating=measure(id,p),dc=MosPhysics.model(id,p);
  // Strong inversion, small drain bias. Compare against the square law here.
  near(operating.gm,.1*dc.beta);
  near(operating.gds,(2-.1)*dc.beta);
  near(operating.ro*operating.gds,1);
  near(operating.idPerWidth,dc.current/20);
  assert.equal(Math.sign(operating.current),sign);
  assert.ok(measure(id,{...p,vd:-.1*sign}).gm<0);
  assert.equal(measure(id,{...p,vd:0}).gm,0);
  assert.equal(measure(id,{...p,vd:5*sign}).ro,null);
  const clm=measure(id,{...p,vd:4*sign,clm:true});
  near(clm.gds,2*dc.beta*.018);
  const corner=measure(id,{...p,vd:2*sign,clm:true});
  assert.equal(corner.gm,null);assert.equal(corner.gds,null);
  const edge=measure(id,{...p,vg:4*sign,vd:5*sign,clm:true});
  assert.equal(edge.gmMethod,sign>0?"backward":"forward");
  assert.equal(edge.gdsMethod,edge.gmMethod);
  assert.ok(edge.gm>0 && edge.gds>0);
  for(const variable of ["vg","vd","vb","temp"]){
    const plot=variable==="vg"?"output":"transfer";
    for(const log of [false,true]){
      const family=build({id,params:p,plot,log,config:{variable,count:6}});
      assert.equal(family.series.length,family.rows.length);
      assert.equal(family.rows.filter(r=>r.stepped).length,6);
      assert.equal(family.rows.filter(r=>r.active).length,1);
      near(family.live.current,dc.current);
      assert.equal(family.axisKey,plot==="output"?"vd":"vg");
      for(const [i,row] of family.rows.entries()){
        const curve=family.series[i], current=MosPhysics.model(id,{...p,[row.key]:row.value}).current;
        const matched=curve.points.find(q=>Math.abs(q.x-family.mark.x)<1e-10);
        near(row.current,current);near(matched.current,current);
        near(matched.y,1000*(family.log?Math.abs(current):current));
        assert.ok(curve.points.every((q,i)=>Number.isFinite(q.y)&&(!i||q.x>curve.points[i-1].x)));
        assert.equal(family.table.includes('data-tf-apply="'+i+'"'),!row.active);
      }
    }
  }
}
const opts={id:"nmos",params:nominal,plot:"transfer"};
const bounded=build({...opts,config:{variable:"vb",start:33,stop:-55,count:100}});
assert.deepEqual(bounded.config,{variable:"vb",start:0,stop:-2,count:6});
const repeated=build({...opts,config:{variable:"temp",start:25,stop:25,count:6}});
assert.equal(repeated.series.length,1);
assert.equal(repeated.rows[0].active,true);
assert.equal(build({...opts,config:{variable:"vb",start:"",stop:NaN,count:0}}).config.count,2);
assert.throws(()=>build({...opts,id:"trench"}),RangeError);
assert.throws(()=>build({...opts,plot:"profile"}),RangeError);
console.log("NMOS and PMOS signed slopes, edge handling, family overlays, common-cursor readouts and log-axis signs passed.");
