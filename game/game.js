import { World } from "./sim.js?v=28d355409dd78b7b";
import { LEVELS } from "./levels.js?v=28d355409dd78b7b";
const INK = "#2c557b", DEEP = "#16324a", CREAM = "#f7f3e3", RED = "#ff6b57", GOLD = "#efd159";
const PART = [247, 243, 227], YELLOW = [239, 209, 89], AMBER = [240, 150, 62], REDC = [226, 84, 62], LINE = [232, 226, 208];
const $ = (id) => document.getElementById(id);
const game = $("game"), canvas = $("scene"), ctx = canvas.getContext("2d");
const art = { earth: $("art-earth"), judge: $("art-judge"), pass: $("art-pass"), fail: $("art-fail") };
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const mix = (a, b, t) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(",")})`;
const tonnes = (kg) => (kg / 1e3).toFixed(1).replace(/\.0$/, "") + " t";
const scatter = (n, seed) => {
  let s = seed;
  const r = () => (s = s * 1664525 + 1013904223 >>> 0) / 2 ** 32;
  return Array.from({ length: n }, () => [r(), r(), r(), r()]);
};
const STARS = scatter(90, 11), PEBBLES = scatter(46, 5);
let levelIndex = 0, level, world, attempt = 1, tool = "beam", started = false;
let view = { s: 40, ox: 0, oy: 0, w: 0, h: 0, narrow: false };
let drag = null, press = null, hover = null, selected = null, trace = null, hint = true;
let bursts = [], resultAt = null, shown = false, frozenAt = null, placed = false, visible = true, last = 0, acc = 0;
const passed = /* @__PURE__ */ new Set();
function load(index) {
  levelIndex = index;
  level = LEVELS[index];
  attempt = 1;
  trace = null;
  tool = "beam";
  hint = index === 0 && !passed.size;
  fit();
  reset();
  for (const b of document.querySelectorAll(".levels button")) b.setAttribute("aria-current", String(+b.dataset.level === index));
  $("goal").innerHTML = `Carry <b>${tonnes(level.load)}</b> across the <b>${level.span * 2} m</b> gap.`;
}
function reset() {
  world = new World(view.narrow ? { ...level, cartStart: -1.75 } : level);
  drag = press = hover = selected = null;
  bursts = [];
  resultAt = null;
  shown = false;
  frozenAt = null;
  placed = false;
  acc = 0;
  $("result").hidden = true;
  game.dataset.phase = started ? "build" : "cover";
  $("test").disabled = false;
  hud();
}
function again() {
  if (placed || world.status !== "build") {
    const d = world.tested || world.design(), fb = world.firstBreak;
    if (d.beams.length + d.cables.length) trace = { ...d, mark: fb && { x: fb.x, y: fb.y } };
    attempt++;
  }
  reset();
}
function startTest() {
  if (!started || world.status !== "build") return;
  world.tested = world.design();
  selected = drag = null;
  hint = false;
  world.startTest();
  game.dataset.phase = "test";
  $("test").disabled = true;
  hud();
}
function play() {
  started = true;
  game.dataset.phase = "build";
}
const building = () => started && world.status === "build";
const X = (x) => view.ox + x * view.s, Y = (y) => view.oy - y * view.s;
const toWorld = (e) => {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left - view.ox) / view.s, y: (view.oy - (e.clientY - r.top)) / view.s, px: e.clientX - r.left, py: e.clientY - r.top };
};
function fit() {
  const r = game.getBoundingClientRect(), dpr = Math.min(2.5, window.devicePixelRatio || 1), narrow = r.width < 640;
  canvas.width = Math.round(r.width * dpr);
  canvas.height = Math.round(r.height * dpr);
  const span = level.span * 2, left = narrow ? 4.5 : Math.max(6.6, 2.6 - (level.cartStart ?? -3.2)), right = narrow ? 5.3 : 7.6, top = level.top ?? 6.4, bottom = level.depth;
  const padTop = narrow ? 104 : 62, padBottom = 76, room = r.height - padTop - padBottom;
  const s = Math.min(r.width / (span + left + right), room / (top + bottom));
  view = { s, w: r.width, h: r.height, dpr, narrow, ox: (r.width - (span + left + right) * s) / 2 + left * s, oy: narrow ? r.height - padBottom - Math.min(bottom, 4.2) * s : padTop + (room - (top + bottom) * s) / 2 + top * s };
}
function sky() {
  const g = ctx.createLinearGradient(0, 0, 0, view.h);
  g.addColorStop(0, "#07111d");
  g.addColorStop(clamp(Y(0) / view.h, 0.2, 0.9), "#12293d");
  g.addColorStop(1, "#0a1524");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, view.w, view.h);
  ctx.fillStyle = CREAM;
  for (const [x, y, r, a] of STARS) {
    ctx.globalAlpha = 0.25 + a * 0.55;
    ctx.beginPath();
    ctx.arc(x * view.w, y * Y(0), 0.5 + r * 0.9, 0, 7);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const R = clamp(Math.min(view.w, view.h) * 0.096, 36, 68), ex = view.w * (view.narrow ? 0.78 : 0.9) - R * 0.3, ey = view.narrow ? Math.max(150, view.h * 0.27) + R * 0.25 : 50 + R;
  if (art.earth.complete && art.earth.naturalWidth) {
    const glow = ctx.createRadialGradient(ex, ey, R * 0.9, ex, ey, R * 1.5);
    glow.addColorStop(0, "rgba(120,170,220,.22)");
    glow.addColorStop(1, "rgba(120,170,220,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(ex, ey, R * 1.5, 0, 7);
    ctx.fill();
    ctx.drawImage(art.earth, ex - R, ey - R, R * 2, R * 2);
    ctx.strokeStyle = "rgba(190,215,240,.5)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(ex, ey, R - 0.4, 0, 7);
    ctx.stroke();
  }
  const mx = ex + R * 1.42, my = ey - R * 0.38, mr = R * 0.2;
  ctx.fillStyle = "#b9b5af";
  ctx.beginPath();
  ctx.arc(mx, my, mr, 0, 7);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(mx, my, mr, 0, 7);
  ctx.clip();
  ctx.fillStyle = "rgba(20,30,45,.5)";
  ctx.beginPath();
  ctx.arc(mx + mr * 0.55, my + mr * 0.45, mr * 1.05, 0, 7);
  ctx.fill();
  ctx.restore();
}
function bank(side) {
  const S = level.span * 2, dir = side < 0 ? -1 : 1, x0 = side < 0 ? 0 : S, deep = level.depth + 4;
  const face = [[0, 0], [0, -2.8], [-0.3, -3.7], [0.12, -5], [-0.38, -6.5], [-0.08, -8.3], [-0.5, -10.5], [-0.2, -deep]];
  const p = new Path2D();
  p.moveTo(X(x0 + dir * 70), Y(0));
  for (const [dx, y] of face) p.lineTo(X(x0 + dir * dx), Y(y));
  p.lineTo(X(x0 + dir * 70), Y(-deep));
  p.closePath();
  const edge = new Path2D();
  face.forEach(([dx, y], i) => i ? edge.lineTo(X(x0 + dir * dx), Y(y)) : edge.moveTo(X(x0 + dir * dx), Y(y)));
  return { fill: p, edge, x0, dir, lit: side > 0 };
}
function spire() {
  const g = level.spire;
  if (!g) return null;
  const x = g.gx * 2, y = g.gy * 2, deep = level.depth + 4;
  const pts = [[-1.5, -deep], [-1.05, y - 4.2], [-0.62, y - 2.3], [-0.72, y - 1.1], [-0.4, y - 0.12], [0.4, y - 0.12], [0.62, y - 1.3], [0.5, y - 2.6], [0.95, y - 4.6], [1.4, -deep]];
  const p = new Path2D();
  pts.forEach(([dx, yy], i) => i ? p.lineTo(X(x + dx), Y(yy)) : p.moveTo(X(x + dx), Y(yy)));
  const edge = new Path2D(p);
  p.closePath();
  return { fill: p, edge, x0: x, dir: 0, top: y - 0.12 };
}
function regolith(shape) {
  const top = shape.top ?? 0, s = view.s;
  ctx.save();
  ctx.clip(shape.fill);
  const g = ctx.createLinearGradient(0, Y(top), 0, Y(top - 9));
  g.addColorStop(0, "#c87a5b");
  g.addColorStop(0.3, "#ad6148");
  g.addColorStop(1, "#6f3a2e");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, view.w, view.h);
  ctx.strokeStyle = "rgba(70,28,20,.26)";
  ctx.lineWidth = 1.2;
  for (let k = 0; k < 16; k++) {
    const y = Y(top - 0.55 - k * 0.62);
    ctx.beginPath();
    for (let px = -20; px <= view.w + 20; px += 26) {
      const yy = y + Math.sin(px * 0.021 + k * 1.7) * 2.2 + Math.sin(px * 0.07 + k) * 0.8;
      px === -20 ? ctx.moveTo(px, yy) : ctx.lineTo(px, yy);
    }
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(70,28,20,.16)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let d = -view.h; d < view.w + view.h; d += 9) {
    ctx.moveTo(d, 0);
    ctx.lineTo(d + view.h, view.h);
  }
  ctx.stroke();
  for (const [a, b, c, d] of PEBBLES) {
    const px = a * view.w, py = Y(top - 0.5 - b * 7);
    ctx.fillStyle = d > 0.5 ? "rgba(70,28,20,.3)" : "rgba(232,160,125,.3)";
    ctx.beginPath();
    ctx.ellipse(px, py, (2 + c * 4) * s / 44, (1.4 + c * 2.2) * s / 44, d, 0, 7);
    ctx.fill();
  }
  if (shape.dir) {
    const x0 = X(shape.x0), x1 = X(shape.x0 + shape.dir * 1.5), w = ctx.createLinearGradient(x0, 0, x1, 0);
    w.addColorStop(0, shape.lit ? "rgba(255,205,170,.3)" : "rgba(40,14,12,.42)");
    w.addColorStop(1, shape.lit ? "rgba(255,205,170,0)" : "rgba(40,14,12,0)");
    ctx.fillStyle = w;
    ctx.fillRect(0, 0, view.w, view.h);
  }
  ctx.fillStyle = "#e09a73";
  ctx.fillRect(0, Y(top) - 1, view.w, Math.max(3, 0.1 * s));
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = "#4b221b";
  ctx.lineWidth = 2;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.stroke(shape.edge);
  ctx.restore();
}
function ridge() {
  const S = level.span * 2;
  ctx.fillStyle = "#2c2030";
  for (const [from, dir] of [[-1.4, -1], [S + 1.4, 1]]) {
    ctx.beginPath();
    ctx.moveTo(X(from), Y(0));
    for (let k = 0; k <= 40; k++) {
      const d = k * 0.9, h = clamp(d / 3) * (0.55 + 0.42 * Math.sin(d * 0.37 + dir) + 0.3 * Math.sin(d * 0.93 + 2 * dir)) * (k % 5 < 2 ? 1.25 : 1);
      ctx.lineTo(X(from + dir * d), Y(Math.max(0.05, h)));
    }
    ctx.lineTo(X(from + dir * 37), Y(0));
    ctx.closePath();
    ctx.fill();
  }
}
function boulders() {
  const S = level.span * 2, edge = world.cartStart - world.P.wheelBase - 1.4;
  for (const [x, r] of [[edge - 0.6, 0.34], [edge - 1.9, 0.22], [edge - 3.4, 0.42], [S + 7.6, 0.3], [S + 8.9, 0.44], [S + 10.4, 0.24]]) {
    ctx.save();
    ctx.translate(X(x), Y(0));
    ctx.scale(view.s, view.s);
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(-r, 0);
    ctx.lineTo(-r * 0.8, -r * 0.7);
    ctx.lineTo(-r * 0.2, -r * 1.05);
    ctx.lineTo(r * 0.6, -r * 0.8);
    ctx.lineTo(r, 0);
    ctx.closePath();
    ctx.fillStyle = "#8f4d3a";
    ctx.fill();
    ctx.strokeStyle = "#4b221b";
    ctx.lineWidth = 2 / view.s;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 0.8, -r * 0.7);
    ctx.lineTo(-r * 0.2, -r * 1.05);
    ctx.lineTo(r * 0.6, -r * 0.8);
    ctx.lineTo(-r * 0.1, -r * 0.55);
    ctx.closePath();
    ctx.fillStyle = "#d18a67";
    ctx.fill();
    ctx.restore();
  }
}
function terrain() {
  const S = level.span * 2;
  ridge();
  regolith(bank(-1));
  regolith(bank(1));
  const sp = spire();
  if (sp) regolith(sp);
  boulders();
  const v = ctx.createLinearGradient(0, Y(-level.depth * 0.42), 0, view.h);
  v.addColorStop(0, "rgba(6,12,20,0)");
  v.addColorStop(0.85, "rgba(6,12,20,.9)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, view.w, view.h);
  if (view.narrow) return;
  const fx = S + world.passMargin + world.P.wheelBase;
  ctx.save();
  ctx.strokeStyle = CREAM;
  ctx.lineWidth = 2;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(X(fx), Y(0));
  ctx.lineTo(X(fx), Y(1.9));
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(X(fx), Y(1.9));
  ctx.lineTo(X(fx + 0.85), Y(1.6));
  ctx.lineTo(X(fx), Y(1.3));
  ctx.closePath();
  ctx.fillStyle = GOLD;
  ctx.fill();
  ctx.strokeStyle = DEEP;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}
function grid() {
  if (!building()) return;
  const r = level.region;
  ctx.save();
  ctx.fillStyle = `rgba(247,243,227,${drag ? 0.42 : 0.26})`;
  for (let gx = r.gx0; gx <= r.gx1; gx++) for (let gy = r.gy0; gy <= r.gy1; gy++) {
    if (world.blocked(gx, gy) || world.nodeAt(gx, gy)) continue;
    ctx.beginPath();
    ctx.arc(X(gx * 2), Y(gy * 2), drag ? 2 : 1.6, 0, 7);
    ctx.fill();
  }
  ctx.restore();
}
const RAMP = [PART, YELLOW, AMBER, REDC];
function tint(u, bend) {
  const v = Math.max(clamp((u - 0.25) / 0.6) + clamp((u - 0.85) / 0.15) * 0.8, bend > 0.01 ? 1.3 + 1.7 * clamp(bend) : 0), i = Math.min(2, Math.floor(v));
  return mix(RAMP[i], RAMP[i + 1], clamp(v - i));
}
const half = (b) => Math.max(b.deck ? 4.2 : 3, (b.deck ? 0.135 : 0.085) * view.s);
function beamShape(b) {
  let ax = X(b.a.x), ay = Y(b.a.y), bx = X(b.b.x), by = Y(b.b.y);
  if (b.deck) {
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, s = dx >= 0 ? 1 : -1, hw = half(b);
    const nx = -dy / L * s, ny = dx / L * s;
    ax += nx * hw;
    ay += ny * hw;
    bx += nx * hw;
    by += ny * hw;
  }
  return [ax, ay, bx, by];
}
function line(ax, ay, bx, by) {
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();
}
function beam(b) {
  const [ax, ay, bx, by] = beamShape(b), hw = half(b), P = world.P, hot = b === selected || b === hover;
  const g = ctx.createLinearGradient(ax, ay, bx, by);
  g.addColorStop(0.15, tint(b.brokenA ? 0 : b.uA, Math.abs(b.bendA) / P.bendLimit));
  g.addColorStop(0.85, tint(b.brokenB ? 0 : b.uB, Math.abs(b.bendB) / P.bendLimit));
  ctx.save();
  ctx.globalAlpha = 0.45 + 0.55 * clamp(b.age / P.lowerTime);
  if (b.deck) {
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, nx = -uy * hw, ny = ux * hw;
    ctx.beginPath();
    ctx.moveTo(ax + nx, ay + ny);
    ctx.lineTo(bx + nx, by + ny);
    ctx.lineTo(bx - nx, by - ny);
    ctx.lineTo(ax - nx, ay - ny);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineJoin = "round";
    ctx.strokeStyle = hot ? GOLD : INK;
    ctx.lineWidth = hot ? 3 : 2.3;
    ctx.stroke();
  } else {
    ctx.lineCap = "round";
    ctx.strokeStyle = hot ? GOLD : INK;
    ctx.lineWidth = hw * 2 + (hot ? 6 : 4.4);
    line(ax, ay, bx, by);
    ctx.strokeStyle = g;
    ctx.lineWidth = hw * 2;
    line(ax, ay, bx, by);
  }
  ctx.restore();
}
function cable(c) {
  const ax = X(c.a.x), ay = Y(c.a.y), bx = X(c.b.x), by = Y(c.b.y), d = Math.hypot(c.b.x - c.a.x, c.b.y - c.a.y);
  const slack = Math.sqrt(Math.max(0, c.L0 * c.L0 - d * d)) * 0.4 * view.s, hot = c === selected || c === hover;
  ctx.save();
  ctx.lineCap = "round";
  ctx.strokeStyle = hot ? GOLD : mix(LINE, REDC, clamp((c.u - 0.5) / 0.5));
  ctx.lineWidth = hot ? 3.4 : 2.2;
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 + slack, bx, by);
  ctx.stroke();
  ctx.restore();
}
function plates(held, t) {
  const build = building();
  for (const n of world.nodes) {
    if (n.wheel) continue;
    const x = X(n.x), y = Y(n.y), handle = build && held.has(n) && n.gx != null, hot = handle && (n === hover || drag && drag.from === n);
    ctx.save();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.fillStyle = hot ? GOLD : CREAM;
    if (n.fixed) {
      const r = Math.max(5.5, 0.2 * view.s);
      if (hint && build && !placed) {
        const k = t * 1.1 % 1;
        ctx.save();
        ctx.globalAlpha = (1 - k) * 0.9;
        ctx.strokeStyle = GOLD;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, y, r + 4 + k * 16, 0, 7);
        ctx.stroke();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.roundRect(x - r, y - r, r * 2, r * 2, r * 0.32);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(2.2, r * 0.3), 0, 7);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(x, y, Math.max(3.4, (handle ? 0.13 : 0.1) * view.s), 0, 7);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
}
function anchorBlocks() {
  for (const [gx, gy] of level.anchors) if (gy === 0 && (gx < 0 || gx > level.span)) {
    const x = X(gx * 2), y = Y(0), w = 0.9 * view.s, h = 0.55 * view.s;
    ctx.save();
    ctx.fillStyle = "#d9d2bf";
    ctx.strokeStyle = DEEP;
    ctx.lineWidth = 2.2;
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x - w, y);
    ctx.lineTo(x - w * 0.7, y - h);
    ctx.lineTo(x + w * 0.7, y - h);
    ctx.lineTo(x + w, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
function cart() {
  const P = world.P, r = P.wheelRadius, start = world.cartStart;
  const f = world.cart ? world.cart.front : { x: start, y: r }, b = world.cart ? world.cart.rear : { x: start - P.wheelBase, y: r };
  const s = view.s, cx = (f.x + b.x) / 2, cy = (f.y + b.y) / 2, ang = Math.atan2(f.y - b.y, f.x - b.x);
  ctx.save();
  ctx.translate(X(cx), Y(cy));
  ctx.rotate(-ang);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = INK;
  const side = (0.82 + 0.22 * level.load / 1e3) * s, bodyW = (P.wheelBase + 0.95) * s, bodyY = -0.16 * s, bodyH = 0.46 * s;
  ctx.fillStyle = GOLD;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.rect(-side / 2, bodyY - bodyH - side + 2, side, side);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = DEEP;
  ctx.font = `800 ${Math.max(9, side * 0.32)}px "Open Sans SemiCondensed", Arial, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(tonnes(level.load), 0, bodyY - bodyH - side / 2 + 3);
  ctx.fillStyle = CREAM;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.roundRect(-bodyW / 2, bodyY - bodyH, bodyW, bodyH, bodyH * 0.32);
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-bodyW / 2 + bodyH * 0.3, bodyY - bodyH * 0.5);
  ctx.lineTo(bodyW / 2 - bodyH * 0.3, bodyY - bodyH * 0.5);
  ctx.stroke();
  ctx.restore();
  for (const w of [f, b]) {
    ctx.save();
    ctx.translate(X(w.x), Y(w.y));
    ctx.rotate(w.x / r);
    ctx.strokeStyle = INK;
    ctx.fillStyle = CREAM;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, r * s - 1.3, 0, 7);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, r * s * 0.42, 0, 7);
    ctx.stroke();
    ctx.fillStyle = INK;
    for (let i = 0; i < 3; i++) {
      const a = i * 2.094;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * s * 0.42, Math.sin(a) * r * s * 0.42, 1.6, 0, 7);
      ctx.fill();
    }
    ctx.restore();
  }
}
function judge() {
  const im = !shown ? art.judge : world.status === "pass" ? art.pass : art.fail;
  if (!im.complete || !im.naturalWidth) return;
  const S = level.span * 2, h = 2.55 * (view.narrow ? 0.86 : 1) * view.s, w = h * im.naturalWidth / im.naturalHeight;
  const outer = level.anchors.some(([gx]) => gx > level.span);
  const x = X(S + (view.narrow ? outer ? 2.3 : 4.3 : 6.1));
  ctx.drawImage(im, x - w / 2, Y(0) - h + 2, w, h);
}
function cross(x, y, r, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = RED;
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  line(x - r, y - r, x + r, y + r);
  line(x - r, y + r, x + r, y - r);
  ctx.restore();
}
function ghost() {
  if (!trace || !building()) return;
  const done = (g) => {
    const a = world.nodeAt(g[0], g[1]), b = world.nodeAt(g[2], g[3]);
    return a && b && world.linked(a, b);
  };
  ctx.save();
  ctx.setLineDash([5, 6]);
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(247,243,227,.46)";
  for (const g of trace.beams) {
    if (done(g)) continue;
    ctx.lineWidth = g[1] === 0 && g[3] === 0 ? 3 : 2;
    line(X(g[0] * 2), Y(g[1] * 2), X(g[2] * 2), Y(g[3] * 2));
  }
  ctx.lineWidth = 1.3;
  for (const g of trace.cables) if (!done(g)) line(X(g[0] * 2), Y(g[1] * 2), X(g[2] * 2), Y(g[3] * 2));
  ctx.restore();
}
function cue(t) {
  if (!hint || placed || drag || !building()) return;
  const k = t * 0.7 % 1, e = k < 0.7 ? k / 0.7 : 1, ease = e * e * (3 - 2 * e), x0 = X(0), x1 = X(2), y = Y(0), x = x0 + (x1 - x0) * ease;
  ctx.save();
  ctx.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
  ctx.strokeStyle = CREAM;
  ctx.lineCap = "round";
  ctx.lineWidth = 2;
  ctx.setLineDash([2, 6]);
  line(x0, y, x, y);
  ctx.setLineDash([]);
  ctx.fillStyle = GOLD;
  ctx.strokeStyle = DEEP;
  ctx.beginPath();
  ctx.arc(x, y, 8, 0, 7);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
function dragLayer() {
  if (!drag) return;
  const a = drag.from;
  for (const c of drag.candidates) {
    ctx.save();
    ctx.strokeStyle = DEEP;
    ctx.lineWidth = 1.6;
    ctx.fillStyle = c === drag.target ? GOLD : CREAM;
    ctx.beginPath();
    ctx.arc(X(c.x), Y(c.y), c === drag.target ? 7.5 : 5, 0, 7);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.save();
  ctx.lineCap = "round";
  if (drag.target) {
    const t = drag.target;
    if (tool === "beam") {
      ctx.globalAlpha = 0.7;
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = half({ deck: false }) * 2 + 2;
      line(X(a.x), Y(a.y), X(t.x), Y(t.y));
    } else {
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([6, 5]);
      line(X(a.x), Y(a.y), X(t.x), Y(t.y));
    }
  } else if (drag.moved) {
    ctx.strokeStyle = "rgba(247,243,227,.55)";
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 5]);
    line(X(a.x), Y(a.y), X(drag.x), Y(drag.y));
  }
  ctx.restore();
}
function badge() {
  if (!selected || !selected.alive || !building()) return null;
  const [ax, ay, bx, by] = selected.kind === "beam" ? beamShape(selected) : [X(selected.a.x), Y(selected.a.y), X(selected.b.x), Y(selected.b.y)];
  return { x: (ax + bx) / 2, y: (ay + by) / 2 - 22 };
}
function draw(t) {
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.clearRect(0, 0, view.w, view.h);
  const held = world.grounded();
  sky();
  terrain();
  judge();
  anchorBlocks();
  grid();
  ghost();
  for (const c of world.cables) cable(c);
  for (const b of world.beams) if (!b.deck) beam(b);
  for (const b of world.beams) if (b.deck) beam(b);
  plates(held, t);
  cue(t);
  if (started) cart();
  dragLayer();
  if (trace && trace.mark && building()) cross(X(trace.mark.x), Y(trace.mark.y), 8, 0.6);
  if (world.firstBreak && world.status !== "build") cross(X(world.firstBreak.x), Y(world.firstBreak.y), 8);
  bursts = bursts.filter((b) => t - b.t < 0.7);
  for (const b of bursts) {
    const k = (t - b.t) / 0.7;
    ctx.save();
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = RED;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(X(b.x), Y(b.y), 6 + k * 26, 0, 7);
    ctx.stroke();
    ctx.restore();
  }
  const bd = badge();
  if (bd) {
    ctx.save();
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = RED;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(bd.x, bd.y, 12, 0, 7);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    cross(bd.x, bd.y, 4.5);
  }
}
const beamIcon = '<svg viewBox="0 0 30 14" aria-hidden="true"><rect x="1" y="3" width="28" height="8" rx="4"/></svg>';
const cableIcon = '<svg viewBox="0 0 30 14" aria-hidden="true"><path d="M1 3 Q15 14 29 3" fill="none"/></svg>';
function hud() {
  const s = world.stock, both = level.cables > 0;
  const chip = (kind, icon, n) => both ? `<button type="button" data-tool="${kind}" aria-pressed="${tool === kind}" aria-label="${kind}s left: ${n}"${n ? "" : " data-empty"}>${icon}${n}</button>` : `<span aria-label="${kind}s left: ${n}"${n ? "" : " data-empty"}>${icon}${n}</span>`;
  const html = chip("beam", beamIcon, s.beam) + (both ? chip("cable", cableIcon, s.cable) : "");
  if ($("stock").dataset.html !== html) {
    $("stock").innerHTML = html;
    $("stock").dataset.html = html;
  }
  $("attempt").textContent = `Attempt ${attempt}`;
  const el = $("stress"), any = world.beams.length + world.cables.length > 0;
  if (!any) {
    el.textContent = "";
    el.dataset.state = "";
  } else if (world.bent > 0.015 && world.peak > 0.97) {
    el.textContent = "Yielding";
    el.dataset.state = "yield";
  } else {
    el.textContent = `Peak stress ${Math.round(Math.min(1, world.peak) * 100)}%`;
    el.dataset.state = "";
  }
}
function result() {
  shown = true;
  const ok = world.status === "pass", el = $("result");
  game.dataset.phase = "result";
  if (ok) passed.add(levelIndex);
  for (const b of document.querySelectorAll(".levels button")) b.toggleAttribute("data-passed", passed.has(+b.dataset.level));
  el.dataset.verdict = world.status;
  $("verdict").textContent = ok ? "PASS" : "FAIL";
  $("goal-state").textContent = world.goalState ? "banks connected" : "banks not connected";
  $("goal-mark").textContent = world.goalState ? "\u2713" : "\u2717";
  $("goal-mark").dataset.ok = world.goalState;
  $("function").textContent = ok ? "load crossed" : world.reason === "stalled" ? "load stalled" : "load fell";
  $("function-mark").textContent = ok ? "\u2713" : "\u2717";
  $("function-mark").dataset.ok = ok;
  const d = world.tested;
  $("tally").textContent = [`Beams ${d.beams.length}`, level.cables ? `Cables ${d.cables.length}` : "", `Attempt ${attempt}`].filter(Boolean).join(" \xB7 ");
  $("next").hidden = !(ok && levelIndex < LEVELS.length - 1);
  el.hidden = false;
}
const segment = (p, ax, ay, bx, by) => {
  const ex = bx - ax, ey = by - ay, t = clamp(((p.px - ax) * ex + (p.py - ay) * ey) / (ex * ex + ey * ey || 1));
  return Math.hypot(p.px - ax - t * ex, p.py - ay - t * ey);
};
function pick(p, coarse) {
  if (!building()) return null;
  const bd = badge();
  if (bd && Math.hypot(p.px - bd.x, p.py - bd.y) < (coarse ? 22 : 15)) return { badge: true };
  const held = world.grounded(), reach = Math.max(coarse ? 26 : 16, 0.34 * view.s);
  let best = null, bestD = reach;
  for (const n of world.nodes) if (!n.wheel && n.gx != null && held.has(n)) {
    const d = Math.hypot(p.px - X(n.x), p.py - Y(n.y));
    if (d < bestD) {
      best = n;
      bestD = d;
    }
  }
  if (best) return { node: best };
  let part = null, partD = coarse ? 16 : 10;
  for (const b of world.beams) {
    const d = segment(p, ...beamShape(b)) - half(b);
    if (d < partD) {
      part = b;
      partD = d;
    }
  }
  for (const c of world.cables) {
    const d = segment(p, X(c.a.x), Y(c.a.y), X(c.b.x), Y(c.b.y));
    if (d < partD) {
      part = c;
      partD = d;
    }
  }
  if (part) return { part };
  if (trace) {
    for (const [kind, list] of [["beam", trace.beams], ["cable", trace.cables]]) for (const g of list) {
      const a = world.nodeAt(g[0], g[1]), b = world.nodeAt(g[2], g[3]);
      if (a && b && world.linked(a, b)) continue;
      if (segment(p, X(g[0] * 2), Y(g[1] * 2), X(g[2] * 2), Y(g[3] * 2)) < (coarse ? 14 : 9)) return { trace: g, kind };
    }
  }
  return null;
}
function candidates(a) {
  const list = [];
  if (tool === "beam") {
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      if (!dx && !dy) continue;
      const gx = a.gx + dx, gy = a.gy + dy, c = world.canConnect(a, gx, gy, "beam");
      if (!c.ok) continue;
      const cs = Math.cos(a.th), sn = Math.sin(a.th);
      list.push(c.target ? { gx, gy, x: c.target.x, y: c.target.y } : { gx, gy, x: a.x + cs * dx * 2 - sn * dy * 2, y: a.y + sn * dx * 2 + cs * dy * 2 });
    }
  } else for (const n of world.grounded()) if (n !== a && n.gx != null && world.canConnect(a, n.gx, n.gy, "cable").ok) list.push({ gx: n.gx, gy: n.gy, x: n.x, y: n.y });
  return list;
}
function place(a, gx, gy, kind) {
  const part = world.connect(a, gx, gy, kind);
  if (part) {
    placed = true;
    hint = false;
    selected = null;
    if (world.stock[tool] <= 0 && level.cables) tool = world.stock.beam > 0 ? "beam" : world.stock.cable > 0 ? "cable" : tool;
    hud();
  }
  return part;
}
canvas.addEventListener("pointerdown", (e) => {
  if (e.button > 0) return;
  const p = toWorld(e), hit = pick(p, e.pointerType === "touch");
  if (!hit) {
    selected = null;
    return;
  }
  if (hit.badge) {
    world.remove(selected);
    selected = null;
    hud();
    return;
  }
  canvas.setPointerCapture(e.pointerId);
  if (hit.node) {
    drag = { from: hit.node, x: p.x, y: p.y, sx: p.px, sy: p.py, moved: false, target: null, candidates: candidates(hit.node), id: e.pointerId };
    canvas.classList.add("dragging");
  } else press = { ...hit, sx: p.px, sy: p.py, id: e.pointerId };
});
canvas.addEventListener("pointermove", (e) => {
  const p = toWorld(e);
  if (drag && e.pointerId === drag.id) {
    drag.x = p.x;
    drag.y = p.y;
    if (Math.hypot(p.px - drag.sx, p.py - drag.sy) > 6) drag.moved = true;
    let best = null, bestD = 1.25;
    if (drag.moved) for (const c of drag.candidates) {
      const d = Math.hypot(p.x - c.x, p.y - c.y);
      if (d < bestD) {
        best = c;
        bestD = d;
      }
    }
    drag.target = best;
    return;
  }
  if (e.pointerType !== "touch") {
    const hit = pick(p, false);
    hover = hit && (hit.node || hit.part) || null;
    canvas.classList.toggle("grab", !!(hit && hit.node));
    canvas.classList.toggle("pick", !!(hit && (hit.part || hit.badge || hit.trace)));
  }
});
const release = (e) => {
  if (drag && e.pointerId === drag.id) {
    if (e.type === "pointerup" && drag.target) place(drag.from, drag.target.gx, drag.target.gy, tool);
    drag = null;
    canvas.classList.remove("dragging");
  }
  if (press && e.pointerId === press.id) {
    const p = toWorld(e), still = Math.hypot(p.px - press.sx, p.py - press.sy) < 8;
    if (e.type === "pointerup" && still) {
      if (press.part) selected = selected === press.part ? null : press.part;
      else if (press.trace) {
        const [x1, y1, x2, y2] = press.trace, was = tool;
        tool = press.kind;
        const a = world.nodeAt(x1, y1), b = world.nodeAt(x2, y2), held = world.grounded();
        if (a && held.has(a) && world.canConnect(a, x2, y2, press.kind).ok) place(a, x2, y2, press.kind);
        else if (b && held.has(b) && world.canConnect(b, x1, y1, press.kind).ok) place(b, x1, y1, press.kind);
        tool = was;
        hud();
      }
    }
    press = null;
  }
};
canvas.addEventListener("pointerup", release);
canvas.addEventListener("pointercancel", release);
canvas.addEventListener("pointerleave", () => {
  hover = null;
});
canvas.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  const hit = pick(toWorld(e), false);
  if (hit && hit.part) {
    world.remove(hit.part);
    selected = null;
    hud();
  }
});
canvas.addEventListener("touchstart", (e) => {
  const t = e.changedTouches[0];
  if (pick(toWorld(t), true)) e.preventDefault();
}, { passive: false });
$("stock").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tool]");
  if (b) {
    tool = b.dataset.tool;
    selected = null;
    hud();
  }
});
document.querySelector(".levels").addEventListener("click", (e) => {
  const b = e.target.closest("[data-level]");
  if (b) load(+b.dataset.level);
});
$("play").onclick = play;
$("test").onclick = startTest;
$("again").onclick = again;
$("retry").onclick = again;
$("next").onclick = () => load(Math.min(LEVELS.length - 1, levelIndex + 1));
const fs = $("fullscreen");
if (!document.fullscreenEnabled || !game.requestFullscreen) fs.hidden = true;
fs.onclick = () => document.fullscreenElement ? document.exitFullscreen() : game.requestFullscreen().catch(() => {
});
document.addEventListener("fullscreenchange", () => fs.setAttribute("aria-label", document.fullscreenElement ? "Exit fullscreen" : "Enter fullscreen"));
addEventListener("resize", fit);
new ResizeObserver(fit).observe(game);
if ("IntersectionObserver" in window) new IntersectionObserver((es) => {
  visible = es[0].isIntersecting;
}).observe(game);
for (const im of Object.values(art)) if (!im.complete) im.addEventListener("load", () => draw(last), { once: true });
function pump(t) {
  for (const e of world.events) {
    if (e.type === "break") bursts.push({ x: e.x, y: e.y, t });
    if (e.type === "pass") resultAt = t + 0.7;
    if (e.type === "fail") resultAt = t + 1.5;
  }
  world.events.length = 0;
}
function frame(ms) {
  requestAnimationFrame(frame);
  const t = ms / 1e3, dt = Math.min(0.05, t - last);
  last = t;
  if (!visible || document.hidden) return;
  if (started && (frozenAt == null || t < frozenAt)) {
    acc += dt;
    let n = 0;
    while (acc >= world.P.dt && n < 3) {
      world.step();
      acc -= world.P.dt;
      n++;
      pump(t);
    }
    if (n === 3) acc = 0;
  }
  if (resultAt != null && t >= resultAt && !shown) {
    result();
    frozenAt = t + 9;
  }
  if (selected && !selected.alive) selected = null;
  hud();
  draw(t);
}
load(0);
draw(0);
requestAnimationFrame((t) => {
  last = t / 1e3;
  requestAnimationFrame(frame);
});
window.construct = { get world() {
  return world;
}, get view() {
  return view;
}, get level() {
  return level;
}, load, again, startTest, play, X, Y };
