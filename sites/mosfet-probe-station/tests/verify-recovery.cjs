// Run: node verify-recovery.cjs [path-to-recovery-reference.js]
const assert = require("node:assert/strict");
const path = require("node:path");
const reference = require(process.argv[2] ? path.resolve(process.argv[2]) : "../dist/recovery-reference.js");

// Independently transcribed ST DS5532 Rev 6, Table 7, at IF 13 A, VDD 60 V,
// |dIF/dt| 100 A/us. The terminal reverse-charge entries are held out.
for (const [id, recoveryNs, peakA, publishedNC] of [
  ["cold",133,10,651], ["hot",157,11,895]
]) {
  const input = reference.benchmark(id);
  const {points, metrics, pickIndex} = reference.measurement(id);
  assert.equal(input.publishedNC,publishedNC);
  assert.equal(input.forwardA,13);
  assert.equal(input.reverseV,60);
  assert.equal(input.slewAperUs,100);
  assert.equal(input.recoveryNs,recoveryNs);
  assert.equal(reference.sample(id,-150e-9).isd,13);
  assert.equal(reference.sample(id,0).isd,0);
  assert.equal(reference.sample(id,input.peakS).id,peakA);
  assert.equal(points[pickIndex].id,peakA);
  assert(Math.abs(reference.sample(id,input.tangentQuarterS).id-peakA/4)<1e-12);
  assert(Math.abs(reference.sample(id,recoveryNs*1e-9).id)<1e-12);
  let numericNC = 0;
  for (let i=1; i<points.length; i++) {
    const a=points[i-1], b=points[i];
    assert(b.t>a.t);
    assert.equal(a.id+a.isd,0);
    assert.equal(a.vd,null);
    numericNC+=1e9*(b.t-a.t)*(Math.max(0,-a.isd)+Math.max(0,-b.isd))/2;
  }
  assert(Math.abs(numericNC-metrics.terminalC*1e9)<1e-8);
  const error=100*(numericNC/publishedNC-1);
  assert(Math.abs(error-input.errorPercent)<1e-8);
  assert(Math.abs(error)<4); // Observed discrepancy of this two-point approximation.
  process.stdout.write(id+" · integrated "+numericNC.toFixed(1)+" nC · ST "+
    publishedNC+" nC · difference "+error.toFixed(2)+"%\n");
}
