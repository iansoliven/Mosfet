/* Event-resolved, lumped switching fixtures. Time, charge and current use SI. */
(function (root) {
  "use strict";

  const ns = 1e-9;
  const nf = 1e-9;
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const unit = value => clamp(value, 0, 1);
  const smooth = x => { x = unit(x); return x * x * (3 - 2 * x); };
  const smoothSlope = x => x > 0 && x < 1 ? 6 * x * (1 - x) : 0;
  const settings = Object.freeze({
    gate: 8, gateLow: 0, rg: 10, bus: 24, load: 5, dead: 90, freq: 300, duty: 45,
    temp: 25, initial: "settled", device: "trench"
  });
  const limits = {
    gate: [0, 20], gateLow: [-5, 2], rg: [0, 150], bus: [0, 100], load: [0, 50], dead: [0, 1500],
    freq: [10, 2000], duty: [2, 96], temp: [-55, 175]
  };
  /* Shape factors describe illustrative examples with matched nominal die area. */
  const cells = {
    trench: [1, 1, 1, 1], shield: [1.05, 0.65, 0.89, 0.92],
    vdmos: [0.85, 1.12, 1.44, 1.18], vmos: [0.78, 1.18, 1.6, 1.12],
    superjunction: [1.12, 1.22, 1.21, 1.63], ldmos: [0.75, 0.82, 1.8, 0.73]
  };
  const fixtures = Object.freeze({
    inductive: {
      name: "Clamped inductive load",
      description: "A low-side NMOS takes a prescribed positive current from an ideal freewheel diode. The clamp holds the drain near the bus until the channel accepts the load.",
      assumption: "The inductor holds its current over each edge. The gate-charge model sets the Miller slew. The ideal clamp and DUT drain load line omit a separate output-capacitance current."
    },
    resistive: {
      name: "Resistive load",
      description: "A resistor from supply to drain sets the load line. Increasing gate charge raises drain current while the resistor drops more of the supply.",
      assumption: "Load resistance equals bus voltage divided by the selected nominal load current. The quasi-static drain load line includes channel and series resistance. Gate displacement current appears at the driver."
    },
    buck: {
      name: "Synchronous buck",
      description: "Inspect the low-side NMOS with positive inductor current. Both freewheel intervals pass current from source to drain.",
      assumption: "Inductor current is held constant. An ideal interlocked high-side driver sets the commutation waveform. The low-side blocking charge is Coss × max(VDS, 0). The conducting body-diode drop is quasi-static."
    },
    recovery: {
      name: "Body-diode double pulse",
      description: "Two pulses on a companion high-side switch commutate a prebiased inductive current. The low-side DUT gate and source are strapped together. Inspect the second rising edge.",
      assumption: "A current fixture maintains forward current between pulses. The stored-charge pulse and output-capacitance current are plotted separately. A triangular recovery model describes the illustrative device."
    }
  });

  function normalize(input) {
    const raw = input || {};
    const p = {};
    for (const [key, range] of Object.entries(limits)) {
      const n = Number(raw[key]);
      p[key] = clamp(raw[key] != null && Number.isFinite(n) ? n : settings[key], range[0], range[1]);
    }
    // Equal rails produce a constant command, including in older externally supplied presets.
    p.gateLow = Math.min(p.gateLow, p.gate);
    p.device = Object.prototype.hasOwnProperty.call(cells, raw.device) ? raw.device : "trench";
    p.initial = ["off", "on"].includes(raw.initial) ? raw.initial : "settled";
    return p;
  }

  function shapeOf(p, fixture) {
    const [capFactor, millerFactor, resistanceFactor, storageFactor] = cells[p.device];
    const tempK = p.temp + 273.15;
    const vt = 2.24 - 0.0032 * (p.temp - 25);
    const gain = 4.0 / resistanceFactor * Math.pow(298.15 / tempK, 1.1); // A/V²
    const over = Math.sqrt(Math.max(0.08, p.load) / gain);
    let va = vt + over;
    let vb = va + 0.26;
    let qMiller = 6.4 * ns * millerFactor * Math.pow(p.bus / 24, 0.66);
    if (fixture === "resistive") {
      va = vt + 0.30 * over; vb = vt + 1.35 * over + 0.2;
    }
    if (fixture === "buck") qMiller *= 0.12; // switching the already clamped low-side gate
    const c0 = 1.65 * nf * capFactor;
    const c2 = 1.38 * nf * capFactor;
    const cm = c0 + qMiller / (vb - va);
    const ron = 0.016 * resistanceFactor * Math.pow(tempK / 298.15, 1.42);
    const coss = (0.30 * nf * capFactor) / Math.pow(Math.max(p.bus, 1) / 24, 0.34);
    return {
      vt, va, vb, c0, cm, c2, qMiller, ron, coss, gain,
      storageTime: 42 * ns * storageFactor * Math.pow(tempK / 298.15, 1.5),
      resistance: p.rg + 1.4, junction: clamp(0.70 - 0.00165 * (p.temp - 25), 0.35, 0.88),
      diodeR: 0.014 * resistanceFactor, powerCell: p.device
    };
  }
  const landmarks = (p, fixture = "inductive") => shapeOf(normalize(p), fixture);
  function qOf(v, m) {
    return m.c0 * Math.min(v, m.va) + m.cm * clamp(v - m.va, 0, m.vb - m.va) + m.c2 * Math.max(0, v - m.vb);
  }
  function vOf(q, m) {
    const qa = m.c0 * m.va;
    const qb = qa + (m.vb - m.va) * m.cm;
    if (q <= qa) return q / m.c0;
    if (q <= qb) return m.va + (q - qa) / m.cm;
    return m.vb + (q - qb) / m.c2;
  }
  const gateCharge = (vg, p, fixture) => qOf(vg, landmarks(p, fixture));
  const gateVoltage = (qg, p, fixture) => vOf(qg, landmarks(p, fixture));
  function qgdOf(vg, m) {
    return m.qMiller * unit((vg - m.va) / (m.vb - m.va));
  }
  const millerCharge = (vg, p, fixture) => qgdOf(vg, landmarks(p, fixture));
  function onR(v, m) {
    const ov = v - m.vt;
    return ov > 0 ? m.ron * 0.68 + 1 / (2 * m.gain * ov) : Infinity;
  }
  const onResistance = (vg, p) => onR(vg, landmarks(p));
  function recoveryLaw(current, rate, temp = 25, forwardDuration = Infinity, device = "trench") {
    const factor = (cells[device] || cells.trench)[3];
    const thermal = Math.pow((clamp(temp, -55, 175) + 273.15) / 298.15, 1.5);
    const filling = -Math.expm1(-Math.max(0, forwardDuration) / (42 * ns * factor * thermal));
    if (current <= 0 || rate <= 0 || !filling) return {qrr: 0, peak: 0, ta: 0, tb: 0};
    const qrr = 38 * ns * factor * thermal * Math.pow(current / 5, 0.76) *
      Math.pow(clamp(rate / 2e8, 0.01, 50), 0.15) * filling;
    const softness = 1.12;
    const ta = Math.sqrt(2 * qrr / (rate * (1 + softness)));
    return {qrr, peak: rate * ta, ta, tb: ta * softness};
  }

  /* Each bias interval integrates dQ/dt = (Vdrive−Vgate)/R, including the plateau. */
  function gatePart(v, up, m) {
    if (v < m.va || (v === m.va && !up)) return [m.c0, up ? m.va : -Infinity];
    if (v < m.vb || (v === m.vb && !up)) return [m.cm, up ? m.vb : m.va];
    return [m.c2, up ? Infinity : m.vb];
  }
  function advance(start, target, seconds, m) {
    const up = target > start;
    let v = start, time = Math.max(0, seconds);
    for (let j = 0; j < 3 && time > 0 && v !== target; j++) {
      const [cap, boundary] = gatePart(v, up, m);
      const tau = m.resistance * cap;
      const crosses = up ? boundary < target : boundary > target;
      const step = crosses ? tau * Math.log((target - v) / (target - boundary)) : Infinity;
      if (time <= step) return v + (target - v) * -Math.expm1(-time / tau);
      v = boundary;
      time -= step;
    }
    return v;
  }
  function timeTo(start, target, threshold, m) {
    if (start === threshold) return 0;
    const up = target > start;
    if (up ? threshold < start || threshold >= target : threshold > start || threshold <= target) return Infinity;
    let elapsed = 0, v = start;
    for (let j = 0; j < 3; j++) {
      const [cap, next] = gatePart(v, up, m);
      const dest = up ? Math.min(next, threshold) : Math.max(next, threshold);
      elapsed += m.resistance * cap * Math.log((target - v) / (target - dest));
      if (dest === threshold) return elapsed;
      v = dest;
    }
    return Infinity;
  }
  function period(p) {
    const f = p == null || p.freq == null ? settings.freq : Number(p.freq);
    return 1 / (1000 * clamp(Number.isFinite(f) ? f : settings.freq, 10, 2000));
  }
  function schedule(fixture, p, T) {
    const d = p.duty / 100;
    const seg = (name, fraction, drive, role) => ({name, duration: fraction * T, drive, role});
    let result;
    if (fixture === "buck") {
      const dead = Math.min(p.dead * ns / T, (1 - d) * 0.46);
      result = [
        seg("Low-to-high dead time", dead, false, "deadLH"),
        seg("High side on", d, false, "high"),
        seg("High-to-low dead time", dead, false, "deadHL"),
        seg("Low side on", 1 - d - 2 * dead, true, "low")
      ];
    } else if (fixture === "recovery") {
      const first = 0.22 + d * 0.22, free = 0.12 + (1 - d) * 0.08, second = 0.10 + d * 0.12;
      result = [seg("Prebias", 0.08, false, "pre"), seg("First companion pulse", first, true, "pulse1"),
        seg("Freewheel interval", free, false, "free"),seg("Second companion pulse", second, true, "pulse2"),
        seg("Diode freewheel", 1 - 0.08 - first - free - second, false, "post")];
    } else {
      const lead = (1 - d) * 0.28;
      result = [seg("Off interval", lead, false, "pre"),seg("Gate command high", d, true, "on"),
        seg("Gate command low", 1 - d - lead, false, "off")];
    }
    result = result.filter(s => s.duration > 1e-16);
    if (p.initial === "on") {
      const i = result.findIndex(s => s.drive);
      if (i > 0) result = result.slice(i).concat(result.slice(0, i));
    }
    return result;
  }
  function makeCycle(start, list, p, m) {
    let t = 0, v = start;
    const segments = list.map((s, i) => {
      const target = s.drive ? p.gate : p.gateLow;
      const entry = {role: s.role, name: s.name, target, startV: v, begin: t, duration: s.duration, drive: s.drive};
      if (s.drive) {
        entry.transfer = v < m.va ? timeTo(v, target, m.va, m) : 0;
        let prev = 0;
        for (let n = 1; n <= list.length; n++) {
          const last = list[(i - n + list.length) % list.length];
          if (last.drive) break;
          prev += last.duration;
        }
        const rate = 2 * m.gain * Math.max(0, m.va - m.vt) * Math.max(0, p.gate - m.va) / (m.c0 * m.resistance);
        entry.storage = recoveryLaw(p.load, rate, p.temp, prev, p.device);
      }
      if (s.role === "high") {
        entry.interlock = p.gateLow > m.vt ? Infinity : v > m.vt ? timeTo(v, target, m.vt, m) : 0;
      }
      v = advance(v, target, s.duration, m);
      t += s.duration;
      return entry;
    });
    return {start, end: v, segments};
  }
  const cache = new Map();
  function fixtureOf(fixture, input) {
    fixture = Object.prototype.hasOwnProperty.call(fixtures, fixture) ? fixture : "inductive";
    const p = normalize(input);
    const key = [fixture, p.gate, p.gateLow, p.rg, p.bus, p.load, p.dead, p.freq, p.duty, p.temp, p.device, p.initial].join("/");
    const found = cache.get(key);
    if (found) return found;
    const T = period(p), m = shapeOf(p, fixture), list = schedule(fixture, p, T);
    let lo = p.gateLow, hi = p.gate;
    /* The one-cycle map is monotone and contractive. This also handles short pulses. */
    for (let j = 0; j < 42; j++) {
      const mid = (lo + hi) * 0.5;
      let end = mid;
      for (const s of list) end = advance(end, s.drive ? p.gate : p.gateLow, s.duration, m);
      if (end > mid) lo = mid; else hi = mid;
    }
    const steady = makeCycle((lo + hi) * 0.5, list, p, m);
    const initialV = p.initial === "on" ? p.gate : p.gateLow;
    const setup = {p, m, T, fixture, list, steady, cycles: [], settledFrom: p.initial === "settled" ? 0 : Infinity};
    if (p.initial !== "settled") setup.cycles.push(makeCycle(initialV, list, p, m));
    cache.set(key, setup);
    if (cache.size > 36) cache.delete(cache.keys().next().value);
    return setup;
  }
  function cycleOf(x, n) {
    if (n >= x.settledFrom) return x.steady;
    while (x.cycles.length <= n) {
      const next = x.cycles[x.cycles.length - 1].end;
      if (Math.abs(next - x.steady.start) < 1e-9 || x.cycles.length >= 420) {
        x.settledFrom = x.cycles.length; return x.steady;
      }
      x.cycles.push(makeCycle(next, x.list, x.p, x.m));
    }
    return x.cycles[n];
  }
  function gateAt(e, dt, m) {
    const vg = advance(e.startV, e.target, dt, m);
    const ig = (e.target - vg) / m.resistance;
    const [cap] = gatePart(vg, ig >= 0, m);
    const slope = ig / cap;
    // Within the Miller interval the background gate capacitance still draws c0*dV/dt.
    const igd = cap === m.cm ? (m.cm - m.c0) * slope : 0;
    return {vg, ig, qg: qOf(vg, m), qgd: qgdOf(vg, m), igd, slope};
  }

  function loadLineCurrent(vg, bus, r, m) {
    if (bus <= 0) return 0;
    const vov = Math.max(0, vg - m.vt), beta = 2 * m.gain;
    let id = m.gain * vov * vov;
    if (bus - id * r < vov) {
      const a = 1 + beta * r * vov;
      const vch = 2 * bus / (a + Math.sqrt(Math.max(0, a * a - 2 * beta * r * bus)));
      id = Math.max(0, (bus - vch) / r);
    }
    return id;
  }
  function resistive(vg, p, m) {
    if (p.bus === 0 || p.load === 0) return {vd: p.bus, id: 0};
    const rload = p.bus / p.load, r = rload + m.ron * 0.68;
    const id = loadLineCurrent(vg, p.bus, r, m);
    return {id, vd: p.bus - id * rload};
  }
  function outResistive(g, e, p, m) {
    const y = resistive(g.vg, p, m);
    return {vd: y.vd, id: y.id, channel: y.id, diode: 0, capacitive: 0,
      state: g.vg <= m.vt ? "Cutoff" : Math.abs(g.ig) > 0.002 ? (e.drive ? "Load-line turn-on" : "Load-line turn-off") : "Resistive conduction",
      detail: "The series resistor and channel share the bus voltage. The operating point satisfies the resistor load line at the sampled gate voltage.",
      active: y.id > 0.01 * p.load ? "dut" : "idle", supplyCurrent: y.id, loadCurrent: y.id};
  }
  function outInductive(g, e, p, m) {
    const scope = unit((g.vg - m.va) / (m.vb - m.va));
    const ov = Math.max(0, g.vg - m.vt);
    const id = Math.min(p.load, loadLineCurrent(g.vg, p.bus, m.ron * 0.68, m));
    const vChannel = ov === 0 ? 0 : id / (m.gain * (ov + Math.sqrt(Math.max(0, ov * ov - id / m.gain))));
    const onDrop = Math.min(p.bus, id * m.ron * 0.68 + vChannel);
    const vd = p.bus + scope * (onDrop - p.bus);
    let state, detail;
    if (ov === 0) {
      state = e.drive ? "Gate charge delay" : "Freewheeling";
      detail = "The external clamp diode carries the inductor current. Gate charge can change while the low-side channel carries essentially zero current.";
    } else if (g.vg < m.va || id < p.load * 0.9999) {
      state = e.drive ? "Current transfer to DUT" : "Current transfer to clamp";
      detail = "The channel and external diode share the prescribed load current. The diode holds the drain close to the bus.";
    } else if (g.vg < m.vb) {
      state = e.drive ? "Miller plateau · drain falling" : "Miller plateau · drain rising";
      detail = "The channel carries the load current. Gate–drain charge changes as the drain voltage slews, giving the gate waveform its shallow plateau.";
    } else {
      state = "Enhanced channel";
      detail = "The inductor current passes through the enhanced channel. The on-state drain voltage follows the current and effective resistance.";
    }
    return {vd, id, channel: id, diode: 0, capacitive: 0, state, detail, active: id > 0.98 * p.load ? "dut" : id > 0.01 * p.load ? "shared" : "clamp",
      clampCurrent: p.load - id, loadCurrent: p.load};
  }
  function sharing(ifwd, vg, m) {
    const conductance = 1 / onR(vg, m);
    const knee = 0.00004;
    if (ifwd <= 0) return {drop: 0, channel: 0, diode: 0};
    /* Soft forward knee with finite slope at zero current and resistive high-current limit. */
    const a = 1 + conductance * m.diodeR, b = a * knee + conductance * m.junction - ifwd;
    const disc = Math.sqrt(b * b + 4 * a * ifwd * knee);
    const branch = b >= 0 ? 2 * ifwd * knee / (disc + b) : (disc - b) / (2 * a);
    const drop = m.junction * branch / (branch + knee) + branch * m.diodeR;
    return {drop, channel: -conductance * drop, diode: -branch};
  }
  function outBuck(g, e, dt, p, m, T) {
    let h = 0, dh = 0;
    const allowed = e.role === "high" && dt >= e.interlock;
    if (allowed) {
      const window = Math.max(0, e.duration - e.interlock);
      const transition = Math.max(1e-15, Math.min(window * 0.42, (9 + 0.5 * p.rg) * ns));
      const up = (dt - e.interlock) / transition, down = (e.duration - dt) / transition;
      h = smooth(up) * smooth(down);
      dh = (smoothSlope(up) * smooth(down) - smooth(up) * smoothSlope(down)) / transition;
    }
    const transfer = unit(h / 0.52);
    const block = unit((h - 0.52) / 0.48);
    const low = sharing(p.load * (1 - transfer), g.vg, m);
    const vd = p.bus * block - low.drop;
    const dBlock = h > 0.52 && h < 1 ? dh / 0.48 : 0;
    // Blocking charge begins at zero VDS; freewheel conduction uses a static diode/channel load line.
    const outputCharge = m.coss * p.bus * block;
    const capacitive = m.coss * p.bus * dBlock;
    const id = low.channel + low.diode + capacitive;
    let state = e.name, detail;
    if (e.role === "high" && !allowed) {
      state = "High side interlocked";
      detail = "The high-side command is held until the low-side gate falls below threshold. The load continues to freewheel.";
    } else if (h > 0.999) {
      state = "High side supplies inductor";
      detail = "The high side supplies positive inductor current. The low-side drain blocks the bus and its channel and body diode carry essentially zero DC current.";
    } else if (h > 0) {
      state = "High-side commutation";
      detail = "The companion switch transfers the inductor current. Its switch-node slew also charges or discharges the low-side output capacitance.";
    } else if (Math.abs(low.diode) > 0.02 * Math.max(0.001, p.load)) {
      const dead = e.role === "deadHL" || e.role === "deadLH";
      state = dead ? e.name + " · freewheel" : "Body-diode freewheel";
      detail = "Positive inductor current returns from ground through the low-side device. Negative drain current denotes source-to-drain conduction. A partly enhanced channel can share current with the diode.";
    } else {
      state = "Reverse channel conduction";
      detail = "The enhanced low-side channel carries current from source to drain with a small negative drain-to-source voltage.";
    }
    return {vd, id, channel: low.channel, diode: low.diode, capacitive, state, detail,
      active: h > 0.995 ? "high" : h > 0 ? "shared" : Math.abs(low.diode) > 0.5 * p.load ? "diode" : "dut",
      highCurrent: p.load * transfer + capacitive, loadCurrent: p.load, outputCharge,
      effectiveDead: Math.min(p.dead * ns, (1 - p.duty / 100) * T * 0.46)};
  }
  function outRecovery(g, e, dt, p, m) {
    const conduct = unit(m.gain * Math.pow(Math.max(0, g.vg - m.vt), 2) / Math.max(1e-12, p.load));
    let vfrac = unit((g.vg - m.va) / (m.vb - m.va));
    let fracSlope = g.vg >= m.va && g.vg < m.vb ? g.slope / (m.vb - m.va) : 0;
    let stored = 0, recovering = false, elapsed = -Infinity;
    if (e.drive && e.startV < m.va && Number.isFinite(e.transfer) && e.storage.ta > 0) {
      elapsed = dt - e.transfer;
      const r = e.storage;
      if (elapsed >= 0 && elapsed < r.ta + r.tb) {
        recovering = true;
        stored = elapsed <= r.ta ? r.peak * elapsed / r.ta : r.peak * (1 - (elapsed - r.ta) / r.tb);
        const recovered = unit((elapsed - r.ta) / r.tb);
        if (recovered < vfrac) {
          vfrac = recovered;
          fracSlope = elapsed > r.ta ? 1 / r.tb : 0;
        }
      }
    }
    const forward = p.load * (1 - conduct);
    const diode = stored - forward;
    const vj = m.junction * p.load / (p.load + 0.00004);
    const vd = -vj * (1 - vfrac) - forward * m.diodeR + p.bus * vfrac;
    const dForward = conduct > 0 && conduct < 1 ? -2 * m.gain * (g.vg - m.vt) * g.slope : 0;
    const capacitive = m.coss * (fracSlope * (p.bus + vj) - dForward * m.diodeR);
    const channel = 0, id = diode + capacitive;
    let state, detail;
    if (recovering) {
      state = elapsed < e.storage.ta ? "Stored-charge extraction" : "Recovery tail";
      detail = "The strapped-off DUT conducts positive reverse current as stored minority charge is removed. Its separate displacement current is included in the terminal trace.";
    } else if (forward > p.load * 0.01 && p.load > 0) {
      state = "Body diode forward biased";
      detail = "The prebiased inductor receives current through the low-side body diode from source to drain. The companion pulse will commutate it.";
    } else {
      state = "DUT blocking";
      detail = "The companion switch carries the load. The low-side DUT blocks drain voltage with its gate strapped to its source.";
    }
    const outputCharge = m.coss * (vd + vj + p.load * m.diodeR);
    return {vg: 0, ig: 0, qg: 0, qgd: 0, igd: 0, vd, id, diode, channel, capacitive, outputCharge, stored, state, detail,
      active: recovering ? "recovery" : forward > 0.5 * p.load ? "diode" : "high",
      driverGate: g.vg, driverCurrent: g.ig, driverCharge: g.qg, loadCurrent: p.load,
      pulse: e.role === "pulse2" ? 2 : e.role === "pulse1" ? 1 : 0,
      qrr: e.storage ? e.storage.qrr : 0};
  }
  function sample(fixture, time, input) {
    const x = fixtureOf(fixture, input), t = Number.isFinite(time) ? Math.max(0, time) : 0;
    const count = t / x.T, nearest = Math.round(count);
    const n = Math.abs(count - nearest) <= 8 * Number.EPSILON * Math.max(1,count) ? nearest : Math.floor(count);
    const cycle = cycleOf(x, n), within = Math.max(0, t - n * x.T);
    const e = cycle.segments.find(s => within < s.begin + s.duration) || cycle.segments[cycle.segments.length - 1];
    const dt = clamp(within - e.begin, 0, e.duration);
    const g = gateAt(e, dt, x.m);
    let y;
    if (x.fixture === "buck") y = outBuck(g, e, dt, x.p, x.m, x.T);
    else if (x.fixture === "recovery") y = outRecovery(g, e, dt, x.p, x.m);
    else if (x.fixture === "resistive") y = outResistive(g, e, x.p, x.m);
    else y = outInductive(g, e, x.p, x.m);
    const result = Object.assign({vg: g.vg, ig: g.ig, qg: g.qg, qgd: g.qgd, igd: g.igd,
      driverGate: g.vg, driverCommand: e.target, driverCurrent: g.ig, driverCharge: g.qg,
      driverQgd: g.qgd, driverIgd: g.igd, stored: 0, qrr: 0, pulse: 0,
      time: t, cycle: n + 1, phase: within / x.T, command: e.name, fixture: x.fixture}, y);
    // The source and body are strapped. Terminal currents are signed into the DUT.
    result.sourceCurrent = -result.id - result.ig;
    result.power = result.vd * result.id;
    return result;
  }

  /* Include short transitions when a many-cycle view is much wider than one edge. */
  function sampleWindow(fixture, left, right, params, points = 420) {
    const x = fixtureOf(fixture, params);
    left = Math.max(0, Number(left) || 0);
    right = Math.max(left + x.T * 1e-8, Number(right) || left + x.T);
    const times = new Set([left, right]);
    const count = clamp(Math.round(points) || 420, 24, 2000);
    for (let j = 1; j < count; j++) times.add(left + j * (right - left) / count);
    const first = Math.floor(left / x.T), last = Math.floor(right / x.T);
    if (last - first <= 32) {
      for (let n = first; n <= last; n++) {
        for (const e of cycleOf(x, n).segments) {
          const origin = n * x.T + e.begin;
          function mark(offset) {
            if (Number.isFinite(offset) && offset >= 0 && offset <= e.duration) {
              const t = origin + offset;
              if (t >= left && t <= right) times.add(t);
            }
          }
          mark(0); mark(e.duration / 2); mark(e.duration * (1 - 1e-6));
          const candidates = [0.005, 0.04, 0.15, 0.4, 0.65, 0.86, 0.98].map(n => e.startV + (e.target - e.startV) * n);
          candidates.push(x.m.vt, x.m.vt + 0.5 * (x.m.va - x.m.vt), x.m.va,
            x.m.va + 0.13 * (x.m.vb - x.m.va), (x.m.va + x.m.vb) / 2, x.m.vb);
          for (const v of candidates) mark(timeTo(e.startV, e.target, v, x.m));
          if (fixture === "recovery" && e.storage && e.storage.ta) {
            for (const f of [0, 0.45, 0.95, 1, 1.05]) mark(e.transfer + f * e.storage.ta);
            for (const f of [0.01, 0.5, 0.95, 1, 1.04]) mark(e.transfer + e.storage.ta + f * e.storage.tb);
          }
          if (fixture === "buck" && e.role === "high") {
            const edge = Math.min((e.duration - e.interlock) * 0.42, (9 + 0.5 * x.p.rg) * ns);
            for (const f of [0.02, 0.25, 0.5, 0.58, 0.75, 0.98, 1]) {
              mark(e.interlock + f * edge); mark(e.duration - f * edge);
            }
          }
        }
      }
    }
    return Array.from(times).sort((a,b) => a-b).map(t => sample(fixture, t, params));
  }

  const traces = Object.freeze({
    power: {label:"PD", name:"Drain power (VDS × ID)", unit:"W", color:"#ffac66"},
    vg: {label:"VGS", name:"Gate–source voltage", unit:"V", color:"#6dd6bb"},
    vd: {label:"VDS", name:"Drain–source voltage", unit:"V", color:"#78b7f3"},
    id: {label:"ID", name:"Total drain current", unit:"A", color:"#efac78"},
    ig: {label:"IG", name:"Gate current", unit:"A", color:"#c09aef"},
    qg: {label:"QG", name:"Gate charge", unit:"C", color:"#e8cb78"},
    qgd: {label:"QGD", name:"Miller charge at the gate", unit:"C", color:"#95d9e4"},
    igd: {label:"IGD", name:"Miller component of gate current", unit:"A", color:"#dc9ad3"},
    sourceCurrent: {label:"IS", name:"Total current into source / body strap", unit:"A", color:"#bda9ec"},
    driverCommand: {label:"VDRV", name:"Driver command relative to source", unit:"V", color:"#94c5a8"},
    diode: {label:"ID diode", name:"Body-diode current into drain", unit:"A", color:"#e79a86"},
    channel: {label:"ID channel", name:"Channel current into drain", unit:"A", color:"#64c9c9"},
    capacitive: {label:"ICoss", name:"Output capacitance current", unit:"A", color:"#e0bcdc"},
    outputCharge: {label:"Qoss", name:"Output capacitance charge above the freewheel state", unit:"C", color:"#d2b7d2"},
    highCurrent: {label:"IHS", name:"Companion current into the switch node", unit:"A", color:"#a6bddf"},
    clampCurrent: {label:"Iclamp", name:"Freewheel clamp current", unit:"A", color:"#dec59b"},
    stored: {label:"Irr", name:"Stored-charge extraction", unit:"A", color:"#df9bb4"},
    driverGate: {label:"VGS high", name:"Companion gate–source voltage", unit:"V", color:"#9bc5f0"},
    driverCurrent: {label:"IG high", name:"Companion gate current", unit:"A", color:"#c09aef"},
    driverCharge: {label:"QG high", name:"Companion total gate charge", unit:"C", color:"#e8cb78"},
    driverQgd: {label:"QGD high", name:"Companion Miller charge", unit:"C", color:"#95d9e4"},
    driverIgd: {label:"IGD high", name:"Companion Miller gate current", unit:"A", color:"#dc9ad3"},
    loadCurrent: {label:"Iload", name:"Load current", unit:"A", color:"#cfcb8e"}
  });
  const traceOrder = Object.keys(traces);
  const gateTraces = ["driverCommand","ig","qg","qgd","igd"];
  const availableTraces = {
    inductive: ["vg","vd","id","power",...gateTraces,"channel","clampCurrent","sourceCurrent","loadCurrent"],
    resistive: ["vg","vd","id","power",...gateTraces,"channel","sourceCurrent","loadCurrent"],
    buck: ["vg","vd","id","power",...gateTraces,"diode","channel","capacitive","outputCharge","highCurrent","sourceCurrent","loadCurrent"],
    recovery: ["vg","vd","id","power","driverGate","driverCommand","driverCurrent","driverCharge","driverQgd","driverIgd",
      "diode","stored","capacitive","outputCharge","ig","qg","sourceCurrent","loadCurrent"]
  };
  const references = [
    {label:"Nexperia · Power MOSFET data-sheet parameters (AN11158)",url:"https://assets.nexperia.com/documents/application-note/AN11158.pdf"},
    {label:"Texas Instruments · Understanding dead time",url:"https://www.ti.com/document-viewer/lit/html/SSZTAT6/GUID-DE9565B1-8831-4628-9DA7-970269A24E4E"}
  ];

  /* Original vector schematics. Wire highlights refer to the sampled circuit state. */
  function circuit(fixture, point, params) {
    const p = normalize(params);
    const s = point || sample(fixture, 0, p);
    const f = Object.prototype.hasOwnProperty.call(fixtures,fixture) ? fixture : "inductive";
    const neutral = "#92a6b8", muted = "#8fabc0", green = "#60d4b9", amber = "#e4ab72", blue = "#80baf2";
    const hiQ = s.active === "dut" || s.active === "shared" ? green : neutral;
    const hiH = s.active === "high" || s.active === "shared" || s.active === "recovery" ? blue : neutral;
    const hiD = ["diode","recovery","clamp","shared"].includes(s.active) ? amber : neutral;
    const line = (x1,y1,x2,y2,col=neutral,w=1.7) => '<path d="M'+x1+' '+y1+'L'+x2+' '+y2+'" stroke="'+col+'" stroke-width="'+w+'" fill="none"/>';
    const path = (d,col=neutral,w=1.7) => '<path d="'+d+'" stroke="'+col+'" stroke-width="'+w+'" fill="none" stroke-linejoin="round" stroke-linecap="round"/>';
    const label = (x,y,str,fill=muted,anchor="start",size=10) => '<text x="'+x+'" y="'+y+'" fill="'+fill+'" text-anchor="'+anchor+'" font-family="system-ui,sans-serif" font-size="'+size+'">'+str+'</text>';
    const dot = (x,y,col) => '<circle cx="'+x+'" cy="'+y+'" r="2.7" fill="'+(col||neutral)+'"/>';
    const ground = (x,y) => line(x,y-7,x,y)+line(x-8,y,x+8,y)+line(x-5,y+3,x+5,y+3)+line(x-2,y+6,x+2,y+6);
    const diode = (x,a,c,col) => {
      const middle = (a+c)/2, up = a>c ? 1 : -1;
      return line(x,a,x,middle+6*up,col)+path('M'+(x-5)+' '+(middle+6*up)+'h10l-5 '+(-11*up)+'z',col)+
        line(x-6,middle-6*up,x+6,middle-6*up,col)+line(x,middle-6*up,x,c,col);
    };
    const mos = (x,top,bot,col,dc) => {
      const y=(top+bot)/2,d=11;
      return path('M'+x+' '+top+'V'+(y-d)+'h-9v5m0 3v6m0 3v5h9V'+bot,col)+
        line(x-14,y-d,x-14,y+d,dc||neutral)+line(x-25,y,x-14,y,dc||neutral)+
        path('M'+(x-5)+' '+(y-4)+'l-5 4 5 4z',col)+path('M'+(x-5)+' '+y+'h5v'+(d+1),col);
    };
    const drive = (x1,y,x2,col=green) => {
      const rr=x2-40;
      return path('M'+x1+' '+(y+4)+'h5v-9h8v9h5',col)+line(x1+18,y,x1+28,y,col)+
        line(x1+28,y,rr,y,col)+path('M'+rr+' '+y+'l3 -4 5 8 5 -8 5 8 5 -8 3 4',col)+line(rr+26,y,x2,y,col)+label(rr+13,y-9,"Rg",muted,"middle",9);
    };
    const rail = (x,y,str,col=neutral) => line(x-9,y,x+9,y,col)+label(x+15,y+3,str,col);
    const coilV = (x,y,col) => path('M'+x+' '+y+'v3c11 0 11 8 0 8c11 0 11 8 0 8c11 0 11 8 0 8v4',col);
    const coilH = (x,y,col) => path('M'+x+' '+y+'h3c0 -9 8 -9 8 0c0 -9 8 -9 8 0c0 -9 8 -9 8 0h3',col);
    let data = '';
    if (f === "inductive" || f === "resistive") {
      const x=220, loadColor = s.loadCurrent>0.005 ? green : neutral;
      data += rail(x,17,'Vbus '+p.bus+' V')+line(x,17,x,32,loadColor);
      if (f === "inductive") {
        data += coilV(x,32,loadColor)+label(198,51,"L",muted,"end")+line(x,63,x,83,loadColor)+
          path('M220 22H301V35',hiD)+diode(301,72,35,hiD)+path('M301 72v9h-81',hiD)+label(315,56,"Clamp",hiD);
      } else {
        data += path('M220 32l-5 4 10 5 -10 5 10 5 -10 5 5 4v23',loadColor)+
          label(201,53,"Rload",muted,"end");
      }
      data += dot(x,81,hiQ)+label(x+12,78,"D",blue)+mos(x,83,142,hiQ,green)+
        path('M220 88h35v6',neutral)+diode(255,135,94,neutral)+path('M255 135v4h-35',neutral)+
        label(266,119,"Body diode")+ground(x,150)+label(231,150,"S",muted)+
        drive(71,112.5,195)+label(71,141,"Gate driver")+label(184,131,"G",green);
    } else {
      const x=195;
      data += rail(x,12,'Vbus '+p.bus+' V')+mos(x,12,70,hiH,blue)+line(x,70,x,86,hiH)+dot(x,79,blue)+
        mos(x,86,145,hiQ, f==="recovery" ? neutral : green)+ground(x,153)+label(208,71,"SW",blue)+
        path('M195 86h38v8',hiD)+diode(233,135,94,hiD)+path('M233 135v7h-38',hiD)+label(244,124,"DUT diode",hiD)+
        line(x,79,269,79,blue)+coilH(269,79,blue)+label(285,60,"L",muted,"middle")+line(299,79,336,79,blue)+
        label(207,43,"QH",hiH);
      if (f === "recovery") {
        data += line(336,79,336,94,blue)+'<circle cx="336" cy="104" r="10" stroke="'+neutral+'" stroke-width="1.6" fill="none"/>'+
          path('M336 98v11m-3 -4 3 4 3 -4',neutral)+line(336,114,336,123)+ground(336,130)+label(351,107,"IF bias",muted)+
          drive(40,41,170,blue)+label(40,66,"Double-pulse drive",blue)+
          path('M170 115.5h-18V142h43',neutral)+dot(195,142,neutral)+label(60,119,"G = S",muted)+label(60,136,"Low-side DUT");
      } else {
        data += path('M336 79v11',blue)+path('M336 90l-4 3 8 4 -8 4 8 4 -8 4 4 3v11',neutral)+ground(336,130)+
          path('M336 79h40v17m-7 0h14m0 5h-14m7 0v22',neutral)+ground(376,130)+
          label(300,106,"Load",muted)+label(387,103,"C",muted)+
          line(87,41,170,41,blue)+label(32,44,"HS drive",blue)+
          drive(42,115.5,170,green)+label(42,141,"Low-side DUT",green)+
          label(302,72,"IL",blue,"end");
      }
    }
    if (Number.isFinite(s.driverCommand)) data += label(16,159,"Drive command "+Number(s.driverCommand.toFixed(2))+" V",muted);
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 168" role="img" aria-label="'+fixtures[f].name+' circuit" style="display:block;width:100%;height:auto"><title>'+fixtures[f].name+'</title><rect width="420" height="168" rx="7" fill="#132132"/>'+data+'</svg>';
  }

  const api = Object.freeze({
    settings, limits, fixtures, sample, sampleWindow, period, circuit, traces, traceOrder, availableTraces,
    landmarks, gateCharge, gateVoltage, millerCharge, onResistance, recoveryLaw, references,
    initialDescription: "Settled repeats the periodic charge solution. The low and high initial gate states begin at the selected driver rails. In double-pulse recovery the rails and initial state apply to the companion switch."
  });
  root.SwitchBench = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
