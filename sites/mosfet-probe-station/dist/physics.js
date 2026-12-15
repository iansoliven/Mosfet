/* Ideal silicon / SiO2 teaching models. Terminal current is positive into D.
   x runs from the named source (0) to the named drain (1); z points into Si.
   Sources: Chenming Hu, Modern Semiconductor Devices, chapters 5 and 6.
   The DC charge sheet and quasi-static 1D electrostatic slices share a bias.
   Neither solves the 2D junctions or the high-field velocity distribution. */
(function (host) {
  "use strict";

  const q = 1.602176634e-19;
  const kOverQ = 8.617333262145e-5;
  const epsilonSi = 11.7 * 8.8541878128e-12;
  const epsilonOx = 3.9 * 8.8541878128e-12;
  const referenceT = 298.15;
  const referenceN = Math.pow(10, 16.5);
  const referenceCox = epsilonOx / 12e-9;
  const gridCount = 72;
  const profileCount = 88;
  const privateData = new WeakMap();

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  function parameter(value, fallback, lo, hi) {
    if (value === undefined || value === null || value === "") return fallback;
    const n = Number(value);
    return Number.isFinite(n) ? clamp(n, lo, hi) : fallback;
  }
  function gap(T) { return 1.17 - 4.73e-4 * T * T / (T + 636); }
  function intrinsic(T) {
    return 9.65e9 * Math.pow(T / 300, 1.5) *
      Math.exp(gap(300) / (600 * kOverQ) - gap(T) / (2 * kOverQ * T));
  }
  function fermi(N, T) {
    return kOverQ * T * Math.asinh(N / (2 * intrinsic(T)));
  }
  function gamma(N, cox) { return Math.sqrt(2 * q * epsilonSi * N * 1e6) / cox; }
  const refPhi = fermi(referenceN, referenceT);
  const vfb = 1 - 2 * refPhi - gamma(referenceN, referenceCox) * Math.sqrt(2 * refPhi);

  // Integral of the Boltzmann space charge. expm1 avoids loss of significance
  // near flat band, where the linear terms of the two contributions cancel.
  function expRemainder(x) {
    return Math.abs(x) < 0.001
      ? x*x*(0.5 + x*(1/6 + x*(1/24 + x/120)))
      : Math.expm1(Math.min(x, 190)) - x;
  }
  function smoothPositive(v, width) {
    const t = v / width;
    if (t > 35) return v;
    if (t < -35) return width * Math.exp(t);
    return width * Math.log1p(Math.exp(t));
  }
  function inverseSmooth(y, width) {
    const a = y / width;
    return a > 35 ? y : width * Math.log(Math.max(1e-300, Math.expm1(a)));
  }
  function surfaceCharge(psi, t) {
    if (psi === 0) return 0;
    const u = psi / t.ut;
    const carriers = t.major * expRemainder(-u) + t.minor * expRemainder(u);
    return -Math.sign(psi) * Math.sqrt(2 * q * epsilonSi * t.ut * 1e6 * Math.max(0, carriers));
  }
  function bulkAtBias(b, quasiFermi) {
    // Minority quasi-Fermi level is supplied by the channel. The majority
    // population satisfies bulk neutrality. Forward-injected junctions are
    // outside the model; the exponential is capped only in that regime.
    const relative = Math.max(-0.38, quasiFermi - b.ub);
    const product = b.ni*b.ni * Math.exp(-Math.min(190, relative/b.ut));
    const major = (b.N + Math.sqrt(b.N*b.N + 4*product))/2;
    return {ut:b.ut, major, minor:product/major};
  }
  function surfaceSolution(b, quasiFermi) {
    const bulk = bulkAtBias(b, quasiFermi);
    const target = b.ug - b.ub - vfb;
    let a = Math.min(0, target), z = Math.max(0, target);
    for (let i = 0; i < 40 && z-a > 2e-10; i++) {
      const mid = (a+z)/2;
      if (mid - surfaceCharge(mid, bulk)/b.cox > target) z = mid;
      else a = mid;
    }
    const psi = (a+z)/2;
    return {bulk, psi, qs:surfaceCharge(psi, bulk)};
  }

  function model(id, s = {}) {
    const cap = id === "moscap";
    const pol = id === "pmos" ? -1 : 1;
    const vg = parameter(s.vg, 3*pol, -25, 25);
    const vd = cap ? 0 : parameter(s.vd, 0.1*pol, -30, 30);
    const vb = parameter(s.vb, 0, -12, 12);
    const T = parameter(s.temp, 25, -100, 225) + 273.15;
    const L = parameter(s.length, 2, 0.2, 100) * 1e-6;
    const W = parameter(s.width, 20, 0.1, 1e4) * 1e-6;
    const tox = parameter(s.tox, 12, 1, 250) * 1e-9;
    const N = Math.pow(10, parameter(s.doping, 16.5, 14, 18.5));
    const ut = kOverQ*T, ni = intrinsic(T), phi = fermi(N,T);
    const cox = epsilonOx / tox, g = gamma(N,cox);
    const ug = pol*vg, ub = pol*vb, ud = pol*vd;
    const low = Math.min(0,ud), span = Math.abs(ud);
    const bodyPotential = Math.max(0.02, 2*phi + low - ub);
    const vtLow = vfb + 2*phi + g * Math.sqrt(bodyPotential);
    const vtSource = vfb + 2*phi + g * Math.sqrt(Math.max(0.02,2*phi - ub));
    const vtCap = vfb + 2*phi + g*Math.sqrt(2*phi);
    const overdrive = cap ? ug - ub - vtCap : ug - low - vtLow;
    const slope = 1 + g/(2*Math.sqrt(bodyPotential));
    const nUt = slope*ut;
    const left = smoothPositive(overdrive, 2*nUt);
    const right = smoothPositive(overdrive-span, 2*nUt);
    // Effective channel mobilities, in m²/V/s. The absolute current scale
    // describes this teaching geometry only. PMOS mirrors the bias polarities.
    const mobility = (pol === 1 ? 0.047 : 0.019) * Math.pow(referenceT/T,1.55) *
      Math.pow((1 + referenceN/1.2e17)/(1 + N/1.2e17),0.28);
    const beta = mobility * cox * W/L;
    const overDrain = Math.max(0,span - Math.max(0,overdrive));
    const lambda = s.clm === true ? Math.min(0.07,0.036/(L*1e6)) : 0;
    const channelCurrent = beta/2 * (left-right)*(left+right)*(1+lambda*overDrain);
    const current = cap || vd === 0 ? 0 : Math.sign(vd)*channelCurrent;
    const pinched = !cap && overdrive > 0 && span >= overdrive;
    // Pinch-off length is schematic. Model current can optionally include
    // channel-length modulation; no absolute peak field is inferred here.
    const pinch = pinched ? 0.25*(-Math.expm1(-overDrain/1.2)) : 0;
    const qLow = -pol*cox*smoothPositive(overdrive,nUt);
    const qHigh = -pol*cox*smoothPositive(overdrive-span,nUt);
    const b = {cap,pol,vg,vd,vb,T,L,W,tox,cox,N,ni,phi,ut,ug,ud,ub,
               low,span,overdrive,pinch,nUt,vtLow,columns:new Map()};
    const sourceSolution = surfaceSolution(b,cap ? ub : 0);
    const capMode = sourceSolution.psi < -1e-7 ? "accumulation" :
      sourceSolution.psi < phi ? "depletion" : sourceSolution.psi < 2*phi ? "weak" : "inversion";
    const mode = cap ? capMode : overdrive <= 0 ? "weak" : pinched ? "saturation" : "linear";
    const names = {accumulation:"Accumulation", depletion:"Depletion", weak:"Weak inversion",
                   inversion:"Strong inversion", saturation:"Saturation", linear:"Ohmic"};
    const channel = 1 - Math.exp(-Math.abs(qLow)/(0.75*cox));
    const result = {
      id, vt:cap ? vb+pol*vtCap : pol*vtSource, current, overdrive, pinch, pinched,
      pinchX: ud < 0 ? pinch : 1-pinch, channel:clamp(channel,0,1),
      qsrc:cap ? 0 : ud < 0 ? qHigh : qLow, qdr:cap ? 0 : ud < 0 ? qLow : qHigh,
      region:names[mode], mode, polarity:pol, surface:vb+pol*sourceSolution.psi,
      surfaceBend:pol*sourceSolution.psi, cox, vdsat:pol*Math.max(0,overdrive),
      qsemi:pol*sourceSolution.qs, qgate:-pol*sourceSolution.qs, vfb:pol*vfb,
      beta, mobility, lambda, phiF:phi, thermalVoltage:ut, slopeFactor:slope,
      subthresholdSwing:Math.LN10*nUt, junctionForward:!cap && ub-low>0.38,
      dimensions:{length:L,width:W,oxideThickness:tox}, doping:N,
      effectiveSource:pol*low, effectiveVt:pol*(low+vtLow), temperature:T,
      gate:vg, drain:vd, body:vb, flatBandGate:vb+pol*vfb
    };
    b.sourceSolution = sourceSolution;
    privateData.set(result,b);
    return result;
  }

  function channelVoltage(b, x) {
    if (b.cap) return b.ub;
    if (b.span === 0) return 0;
    const along = b.ud < 0 ? 1-x : x;
    if (along <= 0) return b.low;
    if (along >= 1) return b.low+b.span;
    const edge = 1-b.pinch;
    if (b.pinch > 0 && along > edge) {
      return b.low+b.overdrive+(b.span-b.overdrive)*(along-edge)/b.pinch;
    }
    const top = b.pinch > 0 ? b.overdrive : b.span;
    const a = smoothPositive(b.overdrive,2*b.nUt);
    const d = smoothPositive(b.overdrive-top,2*b.nUt);
    const f = clamp(along/edge,0,1);
    const effective = Math.sqrt(a*a*(1-f) + d*d*f);
    // Extremely deep cutoff has negligible channel charge; the interpolating
    // quasi-Fermi potential still obeys both terminal boundary conditions.
    if (effective < 1e-125) return b.low+f*top;
    return b.low+clamp(b.overdrive-inverseSmooth(effective,2*b.nUt),0,top);
  }

  // Use the same quasi-Fermi profile and weak-inversion smoothing as qsrc and qdr.
  // This is the mobile sheet term of the long-channel model, in C/m².
  function inversionSheet(id, s, m, fraction) {
    if (!privateData.has(m)) m = model(id,s);
    const b = privateData.get(m);
    const drop = b.cap ? 0 : channelVoltage(b,clamp(fraction,0,1)) - b.low;
    return -b.pol * b.cox * smoothPositive(b.overdrive - drop,b.nUt);
  }

  function column(b, index) {
    if (b.cap) index = 0;
    if (b.columns.has(index)) return b.columns.get(index);
    const x = index/gridCount, vq = channelVoltage(b,x);
    const surface = index === 0 ? b.sourceSolution : surfaceSolution(b,vq);
    const {psi,bulk} = surface;
    const depth = new Float64Array(profileCount+1);
    const bends = new Float64Array(profileCount+1);
    bends[0] = psi;
    // Integrate dz = -dψ/E(ψ). Sampling in log(|ψ|) gives resolution of
    // the near-interface inversion layer and the tail toward neutral bulk.
    if (Math.abs(psi) > 1e-11) {
      for (let j=1;j<=profileCount;j++) {
        const a = (j-1)/profileCount, z = j/profileCount;
        const t0 = 16*a*a, t1 = 16*z*z;
        const mid = psi*Math.exp(-(t0+t1)/2);
        bends[j] = psi*Math.exp(-t1);
        const e = Math.abs(surfaceCharge(mid,bulk))/epsilonSi;
        depth[j] = depth[j-1]+Math.abs(mid)*(t1-t0)/Math.max(1e-20,e)*1e9;
      }
    }
    const slopes = bends.map(value=>surfaceCharge(value,bulk)/epsilonSi*1e-9);
    const c = {surface,depth,bends,slopes,vq};
    b.columns.set(index,c);
    return c;
  }
  function siliconProfile(c, z) {
    if (z <= 0) return {psi:c.surface.psi,normal:-c.surface.qs/epsilonSi};
    if (z >= c.depth[profileCount]) {
      const i=c.depth[profileCount]>0?profileCount:0, last=c.bends[i];
      if (!last) return {psi:0,normal:0};
      const decay=-c.slopes[i]/last, psi=last*Math.exp(-decay*(z-c.depth[i]));
      return {psi,normal:psi*decay*1e9};
    }
    let lo=0,hi=profileCount;
    while(hi-lo>1) {
      const mid=(lo+hi)>>1;
      if (c.depth[mid] < z) lo=mid; else hi=mid;
    }
    // Reconstruct potential with the Poisson first-integral slope at each
    // node. Differentiate that same cubic for the probe's normal field.
    const h=c.depth[hi]-c.depth[lo], t=(z-c.depth[lo])/h;
    const a=h*c.slopes[lo], b=h*c.slopes[hi], change=c.bends[hi]-c.bends[lo];
    const quadratic=3*change-2*a-b, cubic=a+b-2*change;
    return {psi:c.bends[lo]+t*(a+t*(quadratic+t*cubic)),
            normal:-(a+t*(2*quadratic+3*t*cubic))/h*1e9};
  }
  function columnPoint(b,c,z) {
    const oxideNm=b.tox*1e9;
    if (z < -oxideNm) return {psi:b.ug-b.ub-vfb,normal:0,maj:null,min:null,rho:0};
    if (z < 0) {
      const e = -c.surface.qs/epsilonOx;
      return {psi:c.surface.psi - e*z*1e-9,normal:e,maj:null,min:null,rho:0};
    }
    const {psi,normal}=siliconProfile(c,z), u=psi/b.ut, bulk=c.surface.bulk;
    const maj=bulk.major*Math.exp(Math.min(190,-u)), min=bulk.minor*Math.exp(Math.min(190,u));
    const rho=q*1e6*(bulk.major*Math.expm1(Math.min(190,-u))-bulk.minor*Math.expm1(Math.min(190,u)));
    return {psi, normal, maj,min,rho};
  }
  function local(id, s, m, x, depthNm) {
    if (!privateData.has(m)) m=model(id,s);
    const b=privateData.get(m);
    const xx=parameter(x,0.5,0,1), z=parameter(depthNm,0,-1000,1e6);
    const fx=xx*gridCount, i=Math.min(gridCount-1,Math.floor(fx)), f=fx-i;
    const a=columnPoint(b,column(b,i),z);
    const d=b.cap ? a : columnPoint(b,column(b,i+1),z);
    const mix=(one,two)=>one+(two-one)*f;
    const potential=b.vb+b.pol*mix(a.psi,d.psi);
    const normalField=b.pol*mix(a.normal,d.normal);
    const lateralField=b.cap ? 0 : -b.pol*(d.psi-a.psi)/(b.L/gridCount);
    const material=z < -b.tox*1e9 ? "Gate electrode" : z < 0 ? "Gate oxide" : "Silicon";
    const band = material === "Silicon" ? b.pol*b.phi+gap(b.T)/2-(potential-b.vb) : null;
    const afterPinch = b.pinch > 0 && (b.ud < 0 ? xx < b.pinch : xx > 1-b.pinch);
    const isSilicon = a.maj !== null;
    const n = isSilicon ? (b.pol===1 ? mix(a.min,d.min) : mix(a.maj,d.maj)) : null;
    const p = isSilicon ? (b.pol===1 ? mix(a.maj,d.maj) : mix(a.min,d.min)) : null;
    return {potential, field:Math.hypot(normalField,lateralField),normalField,lateralField,
            n,p,charge:b.pol*mix(a.rho,d.rho),band,ec:band,ev:band===null ? null : band-gap(b.T),
            material, x:xx, depthNm:z, quasiFermi:b.pol*channelVoltage(b,xx),
            quantitative:!afterPinch && !m.junctionForward,
            validity:m.junctionForward ? "Forward-injected junction outside this model" :
              afterPinch ? "High-field region, qualitative" : "1D quasi-static slice"};
  }

  function differentialCs(psi, bulk) {
    const u=psi/bulk.ut;
    if(Math.abs(u)<1e-5) return Math.sqrt(epsilonSi*q*1e6*(bulk.major+bulk.minor)/bulk.ut);
    const numerator=q*epsilonSi*1e6*Math.abs(-bulk.major*Math.expm1(-u)+bulk.minor*Math.expm1(Math.min(u,190)));
    return numerator/Math.abs(surfaceCharge(psi,bulk));
  }
  function cv(id, s, m) {
    if (!privateData.has(m)) m=model(id,s);
    const b=privateData.get(m), sol=b.sourceSolution;
    const series=cs=>m.cox*cs/(m.cox+cs);
    const low=series(differentialCs(sol.psi,sol.bulk));
    // HF depletion extends to about its threshold width; minority carriers
    // equilibrate at DC but cannot follow the small-signal AC excitation.
    const hfBulk={...sol.bulk,minor:0};
    const high=Math.min(low,series(differentialCs(Math.min(sol.psi,2*b.phi),hfBulk)));
    return {low,high,cox:b.cox,lowNorm:low/b.cox,highNorm:high/b.cox,
            area:b.W*b.L,totalLow:low*b.W*b.L,totalHigh:high*b.W*b.L};
  }
  const api={model,local,cv,inversionSheet,units:{current:"A",vt:"V",qsrc:"C/m²",qdr:"C/m²",
    cox:"F/m²",potential:"V referenced to source",normalField:"V/m into Si",
    lateralField:"V/m from S to D",n:"cm⁻³",p:"cm⁻³",charge:"C/m³",band:"eV vs body Fermi level"}};
  host.MosPhysics=api;
  if (typeof module==="object" && module.exports) module.exports=api;
})(typeof window==="undefined" ? globalThis : window);
