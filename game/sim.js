const K = 3.71 / 9.81;
export const PARAMS = {
  g: 3.71,
  dt: 1 / 60,
  substeps: 40,
  cell: 2,
  // grid pitch, m
  beamDensity: 20,
  // kg per m
  cableDensity: 1.5,
  // kg per m
  plateMass: 4,
  // kg per structural node
  plateInertia: 20,
  // kg m^2
  axialCompliance: 5e-8 / K,
  // m per N, per beam
  axialDamping: 3e3 * Math.sqrt(K),
  // N s per m
  weldCompliance: 15e-7 / K,
  // rad per N m, per beam end
  weldDamping: 9e3 * Math.sqrt(K),
  // N m s per rad
  cableCompliance: 1e-7 / K,
  // m per N
  cableDamping: 1500 * Math.sqrt(K),
  momentCap: 1e4 * K,
  // N m, yield moment of a beam end (3.78 kN m)
  bendLimit: 0.16,
  // rad of permanent bend a weld survives
  axialCap: 8e4 * K,
  // N per beam end (30.3 kN)
  cableCap: 6e4 * K,
  // N (22.7 kN)
  structureDrag: 2.6,
  // 1 per s, on nodes still tied to an anchor; debris falls freely
  filterTau: 0.06,
  // s, low-pass on the axial force that decides a rupture
  fitTolerance: 0.06,
  // share of its length a beam may be off and still be bolted in
  lowerTime: 0.45,
  // s, a new part takes its weight over this time
  wheelRadius: 0.42,
  wheelBase: 1.5,
  tyreCompliance: 25e-7 / K,
  // m per N
  tyreDamping: 9e3,
  // N s per m
  friction: 0.8,
  cartSpeed: 1.9,
  // m per s
  killY: -30
};
const wrap = (a) => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};
let nextId = 1;
export class World {
  constructor(level, overrides = {}) {
    this.P = { ...PARAMS, ...level.params || {}, ...overrides };
    this.level = level;
    this.nodes = [];
    this.beams = [];
    this.cables = [];
    this.events = [];
    this.time = 0;
    this.status = "build";
    this.reason = "";
    this.stock = { beam: level.beams ?? 99, cable: level.cables ?? 0 };
    this.used = { beam: 0, cable: 0 };
    this.lost = { beam: 0, cable: 0 };
    this.cart = null;
    this.goalState = null;
    this.firstBreak = null;
    this.peak = 0;
    this.bent = 0;
    this.ground = level.ground.map(([a, b]) => ({ ax: a[0], ay: a[1], bx: b[0], by: b[1] }));
    for (const [gx, gy] of level.anchors) this.addNode(gx, gy, true);
  }
  get spanX() {
    return this.level.span * this.P.cell;
  }
  get cartStart() {
    return this.level.cartStart ?? -3.2;
  }
  // where the front axle waits
  get passMargin() {
    return this.level.passMargin ?? 1.2;
  }
  // how far past the far edge the rear axle must roll
  addNode(gx, gy, fixed = false, x = gx * this.P.cell, y = gy * this.P.cell) {
    const n = { id: nextId++, gx, gy, x, y, vx: 0, vy: 0, x0: x, y0: y, th: 0, om: 0, th0: 0, m: 0, w: 0, wr: 0, fixed, dead: false, wheel: false };
    this.nodes.push(n);
    return n;
  }
  nodeAt(gx, gy) {
    return this.nodes.find((n) => !n.dead && n.gx === gx && n.gy === gy) || null;
  }
  blocked(gx, gy) {
    const L = this.level, r = L.region;
    if (gx < r.gx0 || gx > r.gx1 || gy < r.gy0 || gy > r.gy1) return true;
    return (L.rock || []).some(([x0, y0, x1, y1]) => gx >= x0 && gx <= x1 && gy >= y0 && gy <= y1);
  }
  // A grid node counts as part of the structure while a chain of intact parts ties it to an anchor.
  grounded() {
    const seen = new Set(this.nodes.filter((n) => n.fixed));
    let grew = true;
    while (grew) {
      grew = false;
      for (const b of [...this.beams, ...this.cables]) {
        const a = seen.has(b.a), c = seen.has(b.b);
        if (a !== c) {
          seen.add(a ? b.b : b.a);
          grew = true;
        }
      }
    }
    return seen;
  }
  linked(a, b) {
    return [...this.beams, ...this.cables].some((e) => e.a === a && e.b === b || e.a === b && e.b === a);
  }
  canConnect(a, gx, gy, kind = "beam") {
    if (this.status !== "build") return { ok: false, why: "locked" };
    if (!a || a.dead || a.gx == null) return { ok: false, why: "source" };
    if (this.stock[kind] <= 0) return { ok: false, why: "stock" };
    const dx = gx - a.gx, dy = gy - a.gy;
    if (!dx && !dy) return { ok: false, why: "same" };
    const target = this.nodeAt(gx, gy);
    if (kind === "beam") {
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) return { ok: false, why: "length" };
      if (!target && this.blocked(gx, gy)) return { ok: false, why: "rock" };
    } else {
      if (!target) return { ok: false, why: "cable needs two nodes" };
      if (Math.hypot(dx, dy) > (this.level.cableReach ?? 6)) return { ok: false, why: "length" };
    }
    if (target && this.linked(a, target)) return { ok: false, why: "exists" };
    if (target && kind === "beam") {
      const nominal = Math.hypot(dx, dy) * this.P.cell, now = Math.hypot(target.x - a.x, target.y - a.y);
      if (Math.abs(now - nominal) > this.P.fitTolerance * nominal) return { ok: false, why: "reach", target };
    }
    if (target && target.fixed && a.fixed) return { ok: false, why: "both fixed" };
    return { ok: true, target };
  }
  connect(a, gx, gy, kind = "beam") {
    const check = this.canConnect(a, gx, gy, kind);
    if (!check.ok) return null;
    const P = this.P, cell = P.cell, dx = (gx - a.gx) * cell, dy = (gy - a.gy) * cell;
    let b = check.target;
    if (!b) {
      const c = Math.cos(a.th), s = Math.sin(a.th);
      b = this.addNode(gx, gy, false, a.x + c * dx - s * dy, a.y + s * dx + c * dy);
      b.th = a.th;
      b.vx = a.vx;
      b.vy = a.vy;
    }
    const part = { id: nextId++, kind, a, b, age: 0, alive: true };
    if (kind === "beam") {
      const now = Math.atan2(b.y - a.y, b.x - a.x);
      Object.assign(part, {
        L0: Math.hypot(b.x - a.x, b.y - a.y),
        phiA: wrap(now - a.th),
        phiB: wrap(now + Math.PI - b.th),
        N: 0,
        Nf: 0,
        MA: 0,
        MB: 0,
        uA: 0,
        uB: 0,
        bendA: 0,
        bendB: 0,
        deck: a.gy === 0 && b.gy === 0,
        brokenA: false,
        brokenB: false
      });
      this.beams.push(part);
    } else {
      Object.assign(part, { L0: Math.hypot(b.x - a.x, b.y - a.y), N: 0, u: 0 });
      this.cables.push(part);
    }
    this.stock[kind]--;
    this.used[kind]++;
    this.massDirty = true;
    this.events.push({ type: "place", kind, id: part.id });
    return part;
  }
  intact(part) {
    return part.alive && part.a.gx != null && part.b.gx != null && !part.brokenA && !part.brokenB;
  }
  // Unbolting is an action like any other: the part returns to stock, the structure reacts.
  remove(part) {
    if (this.status !== "build" || !part.alive) return false;
    const whole = this.intact(part) && this.grounded().has(part.a) && this.grounded().has(part.b);
    part.alive = false;
    this[part.kind === "beam" ? "beams" : "cables"] = this[part.kind === "beam" ? "beams" : "cables"].filter((p) => p !== part);
    if (whole) {
      this.stock[part.kind]++;
      this.used[part.kind]--;
    } else this.lost[part.kind]++;
    this.prune();
    this.massDirty = true;
    return true;
  }
  prune() {
    for (const n of this.nodes) if (!n.fixed && !n.wheel && !this.beams.some((b) => b.a === n || b.b === n) && !this.cables.some((c) => c.a === n || c.b === n)) n.dead = true;
    this.nodes = this.nodes.filter((n) => !n.dead);
  }
  masses() {
    const P = this.P;
    for (const n of this.nodes) if (!n.wheel) {
      n.m = 0;
      n.parts = 0;
    }
    for (const b of this.beams) {
      const m = P.beamDensity * b.L0 * Math.min(1, 0.15 + 0.85 * b.age / P.lowerTime) / 2;
      b.a.m += m;
      b.b.m += m;
      b.a.parts++;
      b.b.parts++;
    }
    for (const c of this.cables) {
      const m = P.cableDensity * c.L0 / 2;
      c.a.m += m;
      c.b.m += m;
      c.a.parts++;
      c.b.parts++;
    }
    for (const n of this.nodes) if (!n.wheel) {
      n.m += P.plateMass;
      n.w = n.fixed ? 0 : 1 / n.m;
      n.wr = n.fixed ? 0 : 1 / P.plateInertia;
    }
    const held = this.grounded();
    for (const n of this.nodes) n.held = held.has(n);
    this.massDirty = this.beams.some((b) => b.age < P.lowerTime);
  }
  deckConnected() {
    const left = this.nodeAt(0, 0), right = this.nodeAt(this.level.span, 0);
    if (!left || !right) return false;
    const seen = /* @__PURE__ */ new Set([left]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const b of this.beams) if (b.deck && this.intact(b)) {
        const a = seen.has(b.a), c = seen.has(b.b);
        if (a !== c) {
          seen.add(a ? b.b : b.a);
          grew = true;
        }
      }
    }
    return seen.has(right);
  }
  startTest() {
    if (this.status !== "build") return false;
    const P = this.P, m = this.level.load / 2;
    this.goalState = this.deckConnected();
    this.status = "test";
    this.testTime = 0;
    const rest = P.wheelRadius - m * P.g * P.tyreCompliance;
    const mk = (x) => Object.assign(this.addNode(null, null, false, x, rest), { wheel: true, m, w: 1 / m, wr: 0, contact: 0, normal: 0 });
    const start = this.cartStart;
    this.cart = { front: mk(start), rear: mk(start - P.wheelBase), progress: start, progressAt: 0 };
    this.events.push({ type: "test" });
    return true;
  }
  finish(status, reason) {
    if (this.status !== "test") return;
    this.status = status;
    this.reason = reason;
    this.events.push({ type: status, reason });
  }
  step(dt = this.P.dt) {
    const P = this.P, S = P.substeps, h = dt / S, h2 = h * h;
    for (let s = 0; s < S; s++) {
      if (this.massDirty !== false) this.masses();
      for (const b of this.beams) b.age += h;
      for (const n of this.nodes) {
        n.x0 = n.x;
        n.y0 = n.y;
        n.th0 = n.th;
        if (n.w > 0) {
          n.vy -= P.g * h;
          n.x += n.vx * h;
          n.y += n.vy * h;
        }
        if (n.wr > 0) n.th += n.om * h;
        if (n.wheel) {
          n.contact = 0;
          n.normal = 0;
          n.tx = 1;
          n.ty = 0;
          n.surf = null;
        }
      }
      const aA = P.axialCompliance / h2, gA = P.axialCompliance * P.axialDamping / h;
      const aW = P.weldCompliance / h2, gW = P.weldCompliance * P.weldDamping / h;
      for (const b of this.beams) {
        const a = b.a, c = b.b;
        let dx = c.x - a.x, dy = c.y - a.y, L = Math.hypot(dx, dy) || 1e-9, ux = dx / L, uy = dy / L;
        const W = a.w + c.w;
        if (W > 0) {
          const Cd = ux * (c.x - c.x0 - (a.x - a.x0)) + uy * (c.y - c.y0 - (a.y - a.y0));
          const dl = -(L - b.L0 + gA * Cd) / ((1 + gA) * W + aA);
          a.x -= a.w * dl * ux;
          a.y -= a.w * dl * uy;
          c.x += c.w * dl * ux;
          c.y += c.w * dl * uy;
          b.N = -dl / h2;
        } else b.N = 0;
        const My = P.momentCap * Math.max(0.05, 1 - Math.abs(b.Nf) / P.axialCap);
        b.MA = b.brokenA ? 0 : this.weld(b, "A", a, c, My, aW, gW, h2);
        b.MB = b.brokenB ? 0 : this.weld(b, "B", c, a, My, aW, gW, h2);
      }
      const aC = P.cableCompliance / h2, gC = P.cableCompliance * P.cableDamping / h;
      for (const c of this.cables) {
        const a = c.a, b = c.b, dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1e-9, W = a.w + b.w;
        c.N = 0;
        if (L > c.L0 && W > 0) {
          const ux = dx / L, uy = dy / L, Cd = ux * (b.x - b.x0 - (a.x - a.x0)) + uy * (b.y - b.y0 - (a.y - a.y0));
          const dl = Math.min(0, -(L - c.L0 + gC * Cd) / ((1 + gC) * W + aC));
          a.x -= a.w * dl * ux;
          a.y -= a.w * dl * uy;
          b.x += b.w * dl * ux;
          b.y += b.w * dl * uy;
          c.N = -dl / h2;
        }
      }
      if (this.cart) this.cartConstraints(h, h2);
      const drag = Math.exp(-P.structureDrag * h);
      for (const n of this.nodes) {
        if (n.w > 0) {
          n.vx = (n.x - n.x0) / h;
          n.vy = (n.y - n.y0) / h;
          if (n.held) {
            n.vx *= drag;
            n.vy *= drag;
          }
        }
        if (n.wr > 0) n.om = (n.th - n.th0) / h;
      }
      if (this.cart) this.drive(h);
      this.failures(h);
      this.time += h;
      if (this.status === "test") this.judge(h);
    }
    this.sweep();
  }
  // Rotational spring between the bar n -> m and the plate at n, with yielding.
  // Returns the end moment.
  weld(beam, end, n, m, My, alpha, gamma, h2) {
    const dx = m.x - n.x, dy = m.y - n.y, L2 = dx * dx + dy * dy || 1e-9;
    const W = (n.w + m.w) / L2 + n.wr;
    if (W <= 0) return 0;
    const phi = "phi" + end, bend = "bend" + end, D = (1 + gamma) * W + alpha;
    let C = wrap(Math.atan2(dy, dx) - n.th - beam[phi]);
    const Cy = My * h2 * D;
    if (Math.abs(C) > Cy) {
      const slip = C - Math.sign(C) * Cy;
      beam[phi] = wrap(beam[phi] + slip);
      beam[bend] += slip;
      C -= slip;
    }
    beam["u" + end] = Math.abs(C) / Cy;
    const gx = -dy / L2, gy = dx / L2;
    const Cd = gx * (m.x - m.x0 - (n.x - n.x0)) + gy * (m.y - m.y0 - (n.y - n.y0)) - (n.th - n.th0);
    const dl = -(C + gamma * Cd) / D;
    m.x += m.w * dl * gx;
    m.y += m.w * dl * gy;
    n.x -= n.w * dl * gx;
    n.y -= n.w * dl * gy;
    n.th -= n.wr * dl;
    return dl / h2;
  }
  cartConstraints(h, h2) {
    const P = this.P, { front, rear } = this.cart;
    {
      const dx = front.x - rear.x, dy = front.y - rear.y, L = Math.hypot(dx, dy) || 1e-9, W = front.w + rear.w, dl = -(L - P.wheelBase) / W, ux = dx / L, uy = dy / L;
      rear.x -= rear.w * dl * ux;
      rear.y -= rear.w * dl * uy;
      front.x += front.w * dl * ux;
      front.y += front.w * dl * uy;
    }
    const aT = P.tyreCompliance / h2, gT = P.tyreCompliance * P.tyreDamping / h, r = P.wheelRadius;
    for (const wheel of [front, rear]) {
      for (const g of this.ground) this.touch(wheel, null, null, g.ax, g.ay, g.bx, g.by, r, aT, gT, h2);
      for (const b of this.beams) if (b.deck) this.touch(wheel, b.a, b.b, b.a.x, b.a.y, b.b.x, b.b.y, r, aT, gT, h2);
    }
  }
  touch(wheel, a, b, ax, ay, bx, by, r, alpha, gamma, h2) {
    const ex = bx - ax, ey = by - ay, E = ex * ex + ey * ey || 1e-9;
    let t = ((wheel.x - ax) * ex + (wheel.y - ay) * ey) / E;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = ax + t * ex, qy = ay + t * ey, dx = wheel.x - qx, dy = wheel.y - qy, d = Math.hypot(dx, dy) || 1e-9;
    if (d >= r) return;
    const nx = dx / d, ny = dy / d, wa = a ? a.w * (1 - t) * (1 - t) : 0, wb = b ? b.w * t * t : 0, W = wheel.w + wa + wb;
    let Cd = nx * (wheel.x - wheel.x0) + ny * (wheel.y - wheel.y0);
    if (a) Cd -= (1 - t) * (nx * (a.x - a.x0) + ny * (a.y - a.y0)) + t * (nx * (b.x - b.x0) + ny * (b.y - b.y0));
    const dl = Math.max(0, -(d - r + gamma * Math.min(0, Cd)) / ((1 + gamma) * W + alpha));
    wheel.x += wheel.w * dl * nx;
    wheel.y += wheel.w * dl * ny;
    if (a) {
      a.x -= a.w * (1 - t) * dl * nx;
      a.y -= a.w * (1 - t) * dl * ny;
      b.x -= b.w * t * dl * nx;
      b.y -= b.w * t * dl * ny;
    }
    const N = dl / h2;
    if (N > wheel.normal) {
      wheel.normal = N;
      wheel.tx = ny;
      wheel.ty = -nx;
      wheel.surf = a ? { a, b, t } : null;
    }
    wheel.contact += N;
  }
  // Traction: the tyre pushes back on whatever it stands on, limited by friction.
  drive(h) {
    const P = this.P, target = P.cartSpeed * Math.min(1, this.testTime / 1.2) * (this.status === "test" ? 1 : 0);
    for (const wheel of [this.cart.front, this.cart.rear]) {
      if (wheel.normal <= 0 || wheel.tx <= 0) continue;
      const s = wheel.surf, tx = wheel.tx, ty = wheel.ty;
      let sv = 0, ws = 0;
      if (s) {
        sv = (1 - s.t) * (s.a.vx * tx + s.a.vy * ty) + s.t * (s.b.vx * tx + s.b.vy * ty);
        ws = s.a.w * (1 - s.t) * (1 - s.t) + s.b.w * s.t * s.t;
      }
      const rel = wheel.vx * tx + wheel.vy * ty - sv, W = wheel.w + ws, limit = P.friction * wheel.normal * h;
      const J = Math.max(-limit, Math.min(limit, (target - rel) / W));
      wheel.vx += wheel.w * J * tx;
      wheel.vy += wheel.w * J * ty;
      if (s) {
        s.a.vx -= s.a.w * (1 - s.t) * J * tx;
        s.a.vy -= s.a.w * (1 - s.t) * J * ty;
        s.b.vx -= s.b.w * s.t * J * tx;
        s.b.vy -= s.b.w * s.t * J * ty;
      }
    }
  }
  failures(h) {
    const P = this.P, k = Math.min(1, h / P.filterTau);
    let worst = null, peak = 0, bent = 0;
    for (const b of this.beams) {
      b.Nf += (b.N - b.Nf) * k;
      const axial = Math.abs(b.Nf) / P.axialCap, bendA = Math.abs(b.bendA) / P.bendLimit, bendB = Math.abs(b.bendB) / P.bendLimit;
      peak = Math.max(peak, b.brokenA ? 0 : b.uA, b.brokenB ? 0 : b.uB, axial);
      bent = Math.max(bent, bendA, bendB);
      const over = Math.max(axial, b.brokenA ? 0 : bendA, b.brokenB ? 0 : bendB);
      if (over > 1 && (!worst || over > worst.over)) {
        const end = bendA > 1 || bendB > 1 ? bendA >= bendB ? "A" : "B" : b.brokenA ? "B" : b.brokenB ? "A" : b.uA + bendA >= b.uB + bendB ? "A" : "B";
        if (!(end === "A" ? b.brokenA : b.brokenB)) worst = { part: b, over, end };
      }
    }
    for (const c of this.cables) {
      c.u += (c.N / P.cableCap - c.u) * k;
      if (c.u > peak) peak = c.u;
      if (c.u > 1 && (!worst || c.u > worst.over)) worst = { part: c, over: c.u };
    }
    this.peak = peak;
    this.bent = bent;
    if (!worst) return;
    const part = worst.part;
    if (part.kind === "cable") {
      part.alive = false;
      this.cables = this.cables.filter((c) => c !== part);
      this.lost.cable++;
      this.record({ type: "break", kind: "cable", x: (part.a.x + part.b.x) / 2, y: (part.a.y + part.b.y) / 2, gx: null });
    } else {
      const end = worst.end, old = end === "A" ? part.a : part.b;
      const free = this.addNode(null, null, false, old.x, old.y);
      free.vx = old.vx;
      free.vy = old.vy;
      free.th = old.th;
      free.om = old.om;
      if (end === "A") {
        part.a = free;
        part.brokenA = true;
        part.uA = 0;
      } else {
        part.b = free;
        part.brokenB = true;
        part.uB = 0;
      }
      part.Nf = 0;
      if (!part.counted) {
        part.counted = true;
        this.lost.beam++;
      }
      this.record({ type: "break", kind: "beam", x: old.x, y: old.y, gx: old.gx, gy: old.gy, id: part.id });
    }
    this.massDirty = true;
  }
  record(event) {
    event.t = this.time;
    event.phase = this.status;
    this.events.push(event);
    if (!this.firstBreak) this.firstBreak = event;
  }
  judge(h) {
    const P = this.P, c = this.cart;
    this.testTime += h;
    if (c.rear.x > this.spanX + this.passMargin && c.rear.normal > 0 && c.front.normal > 0) return this.finish("pass", "crossed");
    if (c.front.y < -3 || c.rear.y < -3) return this.finish("fail", "fell");
    if (c.front.x > c.progress + 0.25) {
      c.progress = c.front.x;
      c.progressAt = this.testTime;
    }
    if (this.testTime - c.progressAt > 4) return this.finish("fail", "stalled");
  }
  sweep() {
    const P = this.P;
    let changed = false;
    for (const n of this.nodes) if (!n.fixed && !n.wheel && n.y < P.killY) n.dead = true;
    for (const b of this.beams) if (b.a.dead && b.b.dead) {
      b.alive = false;
      changed = true;
    }
    if (changed) {
      this.beams = this.beams.filter((b) => b.alive);
      this.cables = this.cables.filter((c) => !(c.a.dead || c.b.dead));
      this.prune();
      this.massDirty = true;
    }
  }
  // Convenience for checks and for the build ghost.
  design() {
    return { beams: this.beams.filter((b) => this.intact(b)).map((b) => [b.a.gx, b.a.gy, b.b.gx, b.b.gy]), cables: this.cables.filter((c) => c.a.gx != null && c.b.gx != null).map((c) => [c.a.gx, c.a.gy, c.b.gx, c.b.gy]) };
  }
}
