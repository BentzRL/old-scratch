// Everything drawn flat over the 3D view: aim lines, health rings, sparks, numbers.
import { colourOf } from "./faces";
import { Aim, Ball, isBoss, isEnemy, isReady, KEG_R, Sim, SLAM_R } from "./sim";
import { Stage } from "./stage";

interface Spark { x: number; y: number; h: number; vx: number; vy: number; vh: number; t: number; life: number; c: string; s: number }
interface Ring { x: number; y: number; r: number; t: number; life: number; c: string; w: number }
interface Pop { x: number; y: number; t: number; life: number; text: string; c: string; size: number; dy: number }
interface Bolt { pts: { x: number; y: number }[]; t: number }

export class Fx {
  private g: CanvasRenderingContext2D; private dpr = 1;
  private sparks: Spark[] = []; private rings: Ring[] = []; private pops: Pop[] = []; private bolts: Bolt[] = [];
  private streak: { x: number; y: number; t: number }[] = [];
  t = 0;
  constructor(private c: HTMLCanvasElement, private st: Stage) { this.g = c.getContext("2d")!; }
  resize(w: number, h: number) { this.dpr = Math.min(devicePixelRatio, 2); this.c.width = w * this.dpr; this.c.height = h * this.dpr; }
  clear() { this.sparks = []; this.rings = []; this.pops = []; this.bolts = []; this.streak = []; }

  burst(x: number, y: number, c: string, n: number, v = 6, h = 0.4) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 7, k = v * (0.3 + Math.random() * 0.9); this.sparks.push({ x, y, h, vx: Math.cos(a) * k, vy: Math.sin(a) * k, vh: 2 + Math.random() * v * 0.8, t: 0, life: 0.3 + Math.random() * 0.45, c, s: 0.05 + Math.random() * 0.09 }); }
  }
  ring(x: number, y: number, r: number, c: string, life = 0.4, w = 0.22) { this.rings.push({ x, y, r, c, life, w, t: 0 }); }
  pop(x: number, y: number, text: string, c: string, size = 26, dy = 0) { this.pops.push({ x, y, text, c, size, t: 0, life: 1.05, dy }); }
  bolt(x: number, y: number, x2: number, y2: number) {
    const pts = [{ x, y }]; for (let i = 1; i < 8; i++) { const k = i / 8; pts.push({ x: x + (x2 - x) * k + (Math.random() - 0.5) * 0.7, y: y + (y2 - y) * k + (Math.random() - 0.5) * 0.7 }); } pts.push({ x: x2, y: y2 });
    this.bolts.push({ pts, t: 0 });
  }

  private poly(pts: { x: number; y: number }[], h: number, close = false) {
    const g = this.g; g.beginPath();
    pts.forEach((p, i) => { const q = this.st.project(p.x, p.y, h); i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y); });
    if (close) g.closePath();
  }
  private circle(x: number, y: number, r: number, h: number, a0 = 0, a1 = Math.PI * 2) {
    const n = Math.max(6, Math.ceil((a1 - a0) * 7));
    this.poly(Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r }; }), h);
  }

  frame(dt: number, sim: Sim | null, aim: { a: Aim; angle: number; power: number } | null, hover: Ball | null) {
    this.t += dt;
    const g = this.g, st = this.st;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, st.w, st.h);
    const u = Math.hypot(st.project(11, 5).x - st.project(10, 5).x, st.project(11, 5).y - st.project(10, 5).y);
    g.lineCap = "round"; g.lineJoin = "round";
    if (sim) {
      this.trail(sim, u);
      this.threats(sim, u, hover);
      for (const b of sim.balls) if (b.alive && isEnemy(b)) this.health(b, u);
      const c = sim.cue;
      if (c.alive) {
        if (sim.shield) { g.strokeStyle = "rgba(120,200,255,.85)"; g.lineWidth = u * 0.09; this.circle(c.x, c.y, 0.62, 0.42); g.stroke(); }
        if (sim.phase === "aim" && !aim) { const k = (this.t * 0.8) % 1; g.strokeStyle = `rgba(255,248,230,${0.7 * (1 - k)})`; g.lineWidth = u * 0.06; this.circle(c.x, c.y, 0.5 + k * 0.6, 0.42); g.stroke(); }
        const v = Math.hypot(c.vx, c.vy);
        if (v > 3) this.streak.push({ x: c.x, y: c.y, t: 0 });
      }
      this.tail(dt, u);
      if (aim) this.aim(sim, aim, u);
      this.flames(sim, u);
    }
    this.particles(dt, u);
  }

  private tail(dt: number, u: number) {
    const g = this.g; for (const p of this.streak) p.t += dt;
    this.streak = this.streak.filter(p => p.t < 0.22);
    for (let i = 1; i < this.streak.length; i++) {
      const a = this.streak[i - 1], b = this.streak[i], k = 1 - b.t / 0.22;
      if (Math.hypot(a.x - b.x, a.y - b.y) > 3) continue;
      g.strokeStyle = `rgba(255,246,225,${k * 0.3})`; g.lineWidth = u * 0.6 * k; this.poly([a, b], 0.2); g.stroke();
    }
  }
  private trail(sim: Sim, u: number) {
    const g = this.g; g.globalCompositeOperation = "lighter";
    sim.trail.forEach((p, i) => { const q = st(this, p.x, p.y), r = u * (0.22 + 0.07 * Math.sin(this.t * 14 + i * 1.7)); g.fillStyle = "rgba(255,90,20,.35)"; g.beginPath(); g.arc(q.x, q.y, r, 0, 7); g.fill(); g.fillStyle = "rgba(255,210,90,.5)"; g.beginPath(); g.arc(q.x, q.y, r * 0.45, 0, 7); g.fill(); });
    g.globalCompositeOperation = "source-over";
  }
  private threats(sim: Sim, u: number, hover: Ball | null) {
    const g = this.g, pulse = 0.5 + 0.5 * Math.sin(this.t * 6);
    for (const b of sim.enemies) {
      const area = b.kind === "lump" ? SLAM_R : b.kind === "keg" ? KEG_R * (sim.has("fireproof") ? 1.35 : 1) : 0;
      if (area && (isReady(b) || hover === b)) { g.fillStyle = `rgba(255,60,25,${0.1 + pulse * 0.07})`; this.circle(b.x, b.y, area, 0.02); g.fill(); g.strokeStyle = "rgba(255,90,40,.6)"; g.lineWidth = u * 0.05; g.setLineDash([u * 0.25, u * 0.2]); g.stroke(); g.setLineDash([]); }
      if (isReady(b)) {
        this.circle(b.x, b.y, b.r + 0.32, b.r); g.strokeStyle = "rgba(20,4,4,.7)"; g.lineWidth = u * 0.22; g.stroke();
        g.strokeStyle = `rgba(255,${60 + pulse * 50},30,${0.8 + pulse * 0.2})`; g.lineWidth = u * (0.09 + pulse * 0.05); g.stroke();
        const q = this.st.project(b.x, b.y, b.r), r = (b.r + 0.72) * u;
        g.fillStyle = "#ff4322"; g.font = `800 ${u * 0.72}px "Grenze Gotisch"`; g.textAlign = "center"; g.textBaseline = "middle"; g.strokeStyle = "#1a0605"; g.lineWidth = u * 0.12; g.strokeText("!", q.x + r * 0.75, q.y - r * 0.75); g.fillText("!", q.x + r * 0.75, q.y - r * 0.75);
      }
    }
  }
  private health(b: Ball, u: number) {
    const g = this.g, r = b.r + 0.14, a0 = Math.PI * 0.15, span = Math.PI * 0.7, tilt = this.st.portrait ? Math.PI / 2 : 0;
    const seg = (from: number, to: number, on: boolean) => { g.strokeStyle = "rgba(10,4,4,.75)"; g.lineWidth = u * 0.16; this.circle(b.x, b.y, r, b.r, from, to); g.stroke(); g.strokeStyle = on ? "#fff3d8" : "rgba(90,60,55,.9)"; g.lineWidth = u * 0.1; g.stroke(); };
    // Reads left to right along the lower edge of the ball.
    if (isBoss(b)) return;
    const n = b.max, gap = 0.09, w = (span - gap * (n - 1)) / n;
    for (let i = 0; i < n; i++) { const s = a0 + span - i * (w + gap) - w + tilt; seg(s, s + w, i < b.hp); }
  }
  private aim(sim: Sim, { a, angle, power }: { a: Aim; angle: number; power: number }, u: number) {
    const g = this.g, end = a.path[a.path.length - 1], c = sim.cue, red = a.scratch;
    g.setLineDash([u * 0.16, u * 0.24]); g.lineDashOffset = -this.t * u * 1.4;
    g.strokeStyle = red ? "rgba(255,80,50,.95)" : "rgba(255,250,235,.9)"; g.lineWidth = u * 0.075; this.poly(a.path, 0.42); g.stroke(); g.setLineDash([]);
    g.lineWidth = u * 0.055; this.circle(end.x, end.y, c.r, 0.42); g.stroke();
    if (red) { const q = this.st.project(end.x, end.y, 0.4); this.label("Scratch!", q.x, q.y - u * 0.9, "#ff6a45", Math.max(20, u * 0.55)); }
    if (a.target) {
      const { b, a: ta, strength, glance, glanceStrength } = a.target, len = (sim.has("eye") ? 7 : 3.4) * strength * (0.4 + power * 0.6);
      this.arrow(b.x, b.y, ta, b.r + len, "#ffcf5a", u, b.r);
      if (glanceStrength > 0.12) this.arrow(end.x, end.y, glance, c.r + 1.7 * glanceStrength * (0.4 + power * 0.6), "rgba(255,250,235,.75)", u, c.r);
    }
    // Power, as an arc round the cue ball.
    const s = angle + Math.PI - 0.8 * power, e = angle + Math.PI + 0.8 * power;
    g.strokeStyle = `hsl(${46 - power * 40} 100% 58%)`; g.lineWidth = u * 0.13; this.circle(c.x, c.y, 0.68, 0.42, s, e); g.stroke();
  }
  private arrow(x: number, y: number, a: number, len: number, col: string, u: number, from: number) {
    const g = this.g, dx = Math.cos(a), dy = Math.sin(a), tx = x + dx * len, ty = y + dy * len;
    if (len - from < 0.15) return;
    g.strokeStyle = g.fillStyle = col; g.lineWidth = u * 0.075; this.poly([{ x: x + dx * from, y: y + dy * from }, { x: tx, y: ty }], 0.42); g.stroke();
    this.poly([{ x: tx + dx * 0.26, y: ty + dy * 0.26 }, { x: tx - dy * 0.17, y: ty + dx * 0.17 }, { x: tx + dy * 0.17, y: ty - dx * 0.17 }], 0.42, true); g.fill();
  }
  private flames(sim: Sim, u: number) {
    const g = this.g; g.globalCompositeOperation = "lighter";
    for (const f of sim.fires) {
      for (let i = 5; i >= 0; i--) { const q = this.st.project(f.x - f.vx * i * 0.013, f.y - f.vy * i * 0.013, 0.42), r = u * (0.36 - i * 0.045); g.fillStyle = i ? "rgba(255,80,15,.4)" : "rgba(255,225,130,.95)"; g.beginPath(); g.arc(q.x, q.y, r, 0, 7); g.fill(); }
    }
    g.globalCompositeOperation = "source-over";
  }
  private label(text: string, x: number, y: number, c: string, size: number) {
    const g = this.g; g.font = `700 ${size}px "Grenze Gotisch"`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = size * 0.2; g.strokeStyle = "rgba(16,6,6,.92)";
    x = Math.max(g.measureText(text).width / 2 + 10, Math.min(this.st.w - g.measureText(text).width / 2 - 10, x));
    g.strokeText(text, x, y); g.fillStyle = c; g.fillText(text, x, y);
  }
  private particles(dt: number, u: number) {
    const g = this.g;
    for (const r of this.rings) { r.t += dt; const k = r.t / r.life; if (k >= 1) continue; g.globalAlpha = 1 - k; g.strokeStyle = r.c; g.lineWidth = u * r.w * (1 - k) + 1; this.circle(r.x, r.y, r.r * (1 - Math.pow(1 - k, 3)), 0.3); g.stroke(); }
    g.globalAlpha = 1; this.rings = this.rings.filter(r => r.t < r.life);
    g.globalCompositeOperation = "lighter";
    for (const b of this.bolts) { b.t += dt; g.globalAlpha = Math.max(0, 1 - b.t / 0.22); g.strokeStyle = "#4aa8ff"; g.lineWidth = u * 0.24; this.poly(b.pts, 0.45); g.stroke(); g.strokeStyle = "#f0faff"; g.lineWidth = u * 0.08; g.stroke(); }
    this.bolts = this.bolts.filter(b => b.t < 0.22);
    for (const s of this.sparks) {
      s.t += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.h += s.vh * dt; s.vh -= 14 * dt; if (s.h < 0) { s.h = 0; s.vh *= -0.4; }
      const q = this.st.project(s.x, s.y, s.h); g.globalAlpha = Math.max(0, 1 - s.t / s.life); g.fillStyle = s.c; g.beginPath(); g.arc(q.x, q.y, s.s * u, 0, 7); g.fill();
    }
    this.sparks = this.sparks.filter(s => s.t < s.life);
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
    for (const p of this.pops) {
      p.t += dt; const k = p.t / p.life, q = this.st.project(p.x, p.y, 0.6), grow = Math.min(1, p.t * 9), over = 1 + Math.max(0, 0.35 - p.t) * 1.1;
      g.globalAlpha = Math.max(0, Math.min(1, (1 - k) * 2.4)); this.label(p.text, q.x, Math.max(80, q.y - 18 - p.dy - (1 - Math.pow(1 - k, 3)) * 34), p.c, p.size * grow * over);
    }
    this.pops = this.pops.filter(p => p.t < p.life); g.globalAlpha = 1;
  }
  gore(b: Ball) { this.burst(b.x, b.y, colourOf(b.kind), 26, 8); this.burst(b.x, b.y, "#fff3d8", 8, 5); }
}
const st = (f: Fx, x: number, y: number) => f["st"].project(x, y, 0.05);
