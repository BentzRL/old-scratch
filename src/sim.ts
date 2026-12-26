// The whole game of pool-against-demons, with no drawing and no sound.
// The renderer listens to `emit`; the balance bot clones a Sim and plays ahead.
import { CharmId, ENEMIES, EnemyKind, Kind, Obstacle, RACKS, roomOf } from "./content";

export const W = 20, H = 10, CUE_R = 0.42;
export const STEP = 1 / 240;
export const MAX_SHOT = 34;
const TOP_SPEED = 38;
const FRICTION = 5, DRAG = 0.35;
const SOFT = 1.1;          // slower contacts than this neither hurt nor daze
const HARD = 14;           // contacts faster than this deal 1 extra
const KNOCK = 2.5;         // ball-on-ball contacts faster than this hurt
const LUNGE = 12.5;

export interface Run {
  rack: number; soul: number; maxSoul: number; chips: number; earned: number;
  charms: CharmId[]; seed: number; heat: number; shots: number; sunk: number; bestShot: number;
}
export const newRun = (seed: number, heat: number): Run => ({
  rack: 0, soul: 6, maxSoul: 6, chips: 0, earned: 0, charms: [], seed, heat, shots: 0, sunk: 0, bestShot: 0,
});

export interface Ball {
  id: number; kind: Kind; x: number; y: number; vx: number; vy: number; r: number; m: number;
  hp: number; max: number; count: number; every: number; dazed: number; alive: boolean;
  face: number;      // bouncer's shield direction
  railed: boolean;   // touched a cushion this shot
  lunging: boolean; burnt: boolean; barbed: boolean; move: number;
}
export interface Pocket { x: number; y: number; r: number; hole: boolean }
export interface Fire { x: number; y: number; vx: number; vy: number; owner: number }
export type Phase = "aim" | "roll" | "enemy" | "won" | "lost";

export type Ev =
  | { t: "shot"; v: number } | { t: "clack"; x: number; y: number; v: number } | { t: "rail"; x: number; y: number; v: number }
  | { t: "bumper"; x: number; y: number; i: number }
  | { t: "dmg"; b: Ball; n: number; crit: boolean } | { t: "block"; b: Ball } | { t: "ko"; b: Ball }
  | { t: "sink"; b: Ball; p: Pocket } | { t: "scratch"; b: Ball; p: Pocket; free: boolean } | { t: "respawn"; b: Ball }
  | { t: "boom"; x: number; y: number; r: number } | { t: "zap"; x: number; y: number; x2: number; y2: number }
  | { t: "lunge"; b: Ball } | { t: "spit"; b: Ball } | { t: "slam"; b: Ball; r: number } | { t: "mend"; b: Ball }
  | { t: "summon"; b: Ball } | { t: "spin"; b: Ball } | { t: "split"; b: Ball } | { t: "daze"; b: Ball }
  | { t: "hurt"; x: number; y: number; n: number } | { t: "shield"; x: number; y: number } | { t: "heal"; n: number }
  | { t: "chips"; n: number; x: number; y: number; label: string } | { t: "again" } | { t: "turn" } | { t: "enemies" }
  | { t: "fireout"; x: number; y: number } | { t: "elbow"; x: number; y: number } | { t: "won" } | { t: "lost" };

export const POCKETS: Pocket[] = [
  { x: 0, y: 0, r: 1.08, hole: false }, { x: W / 2, y: -0.15, r: 0.96, hole: false }, { x: W, y: 0, r: 1.08, hole: false },
  { x: 0, y: H, r: 1.08, hole: false }, { x: W / 2, y: H + 0.15, r: 0.96, hole: false }, { x: W, y: H, r: 1.08, hole: false },
];

export const isEnemy = (b: Ball) => b.kind !== "cue" && b.kind !== "spare";
export const isBoss = (b: Ball) => isEnemy(b) && !!ENEMIES[b.kind as EnemyKind].boss;
export const isReady = (b: Ball) => isEnemy(b) && b.alive && b.count === 1 && b.dazed === 0;
export const SLAM_R = 3.1, KEG_R = 2.7;

export class Sim {
  balls: Ball[] = [];
  pockets: Pocket[] = [];
  obstacles: Obstacle[] = [];
  fires: Fire[] = [];
  trail: { x: number; y: number }[] = [];
  phase: Phase = "aim";
  run!: Run;
  rng = 1;
  nextId = 1;
  queue: number[] = [];
  wait = 0; clock = 0; rackShots = 0;
  pots = 0; kills = 0; rails = 0; bankHeat = 0; scratched = false; split = false; elbowUsed = false;
  netUsed = false; shield = false; shotChips = 0;
  emit: (e: Ev) => void = () => {};

  static start(run: Run, emit: (e: Ev) => void): Sim {
    const s = new Sim();
    s.run = run; s.emit = emit;
    s.rng = (run.seed * 7919 + run.rack * 104729 + 1) >>> 0;
    const spec = RACKS[run.rack];
    s.obstacles = spec.obstacles;
    s.pockets = [...POCKETS, ...spec.obstacles.filter(o => o.type === "hole").map(o => ({ x: o.x, y: o.y, r: o.r, hole: true }))];
    s.shield = s.has("coat");
    s.balls.push(s.make("cue", 4, H / 2));
    const kinds: EnemyKind[] = [...spec.enemies, ...Array<EnemyKind>(run.heat).fill("imp")];
    if (spec.layout === "triangle") s.layTriangle(kinds); else s.scatter(kinds);
    // Stagger who acts first, so a rack never strikes all at once.
    s.balls.filter(isEnemy).forEach((b, i) => { b.count = b.kind === "keg" ? 3 : 1 + ((i + 1) % b.every); });
    s.turnToCue();
    return s;
  }

  clone(): Sim {
    const s = Object.assign(new Sim(), this) as Sim;
    s.balls = this.balls.map(b => ({ ...b }));
    s.fires = this.fires.map(f => ({ ...f }));
    s.trail = this.trail.slice(); s.queue = this.queue.slice();
    s.run = { ...this.run, charms: this.run.charms };
    s.emit = () => {};
    return s;
  }

  has(c: CharmId) { return this.run.charms.includes(c); }
  random() {
    this.rng = (this.rng + 0x6d2b79f5) >>> 0;
    let t = this.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  get cue() { return this.balls[0]; }
  get enemies() { return this.balls.filter(b => b.alive && isEnemy(b)); }

  private make(kind: Kind, x: number, y: number): Ball {
    const base = { id: this.nextId++, kind, x, y, vx: 0, vy: 0, dazed: 0, alive: true, face: Math.PI, railed: false, lunging: false, burnt: false, barbed: false, move: 0 };
    if (kind === "cue" || kind === "spare") return { ...base, r: CUE_R, m: this.has("iron") ? 2 : 1.1, hp: 1, max: 1, count: 0, every: 0 };
    const e = ENEMIES[kind];
    const hp = e.boss ? Math.round(e.hp * (1 + 0.3 * this.run.heat)) : kind === "keg" ? 1 : e.hp + roomOf(this.run.rack);
    return { ...base, r: e.r, m: e.m, hp, max: hp, count: e.every, every: e.every };
  }

  free(x: number, y: number, r: number, gap = 0.12) {
    return x > r && x < W - r && y > r && y < H - r
      && this.balls.every(b => !b.alive || Math.hypot(b.x - x, b.y - y) > b.r + r + gap)
      && this.pockets.every(p => Math.hypot(p.x - x, p.y - y) > p.r + r + 0.3)
      && this.obstacles.every(o => o.type === "beer" || Math.hypot(o.x - x, o.y - y) > o.r + r + 0.1);
  }
  private layTriangle(kinds: EnemyKind[]) {
    const gap = 1.02; let i = 0;
    for (let row = 0; i < kinds.length; row++)
      for (let k = 0; k <= row && i < kinds.length; k++, i++)
        this.balls.push(this.make(kinds[i], 13 + row * gap * 0.92, H / 2 + (k - row / 2) * gap * 1.08));
  }
  private scatter(kinds: EnemyKind[]) {
    for (const k of kinds) {
      const spec = ENEMIES[k];
      if (spec.boss) { this.balls.push(this.make(k, 15, H / 2)); continue; }
      this.place(k, 9, W - 1);
    }
  }
  private place(k: EnemyKind, x0: number, x1: number): Ball {
    for (let tries = 0; tries < 2000; tries++) {
      const x = x0 + this.random() * (x1 - x0), y = 0.8 + this.random() * (H - 1.6);
      if (!this.free(x, y, ENEMIES[k].r, 0.25)) continue;
      const b = this.make(k, x, y);
      this.balls.push(b);
      return b;
    }
    throw new Error(`No room on the table for ${k}`);
  }
  private turnToCue() {
    for (const b of this.balls) if (b.kind === "bouncer") b.face = Math.atan2(this.cue.y - b.y, this.cue.x - b.x);
  }

  // ---- the player's turn ----

  shoot(angle: number, power: number) {
    if (this.phase !== "aim") throw new Error(`Cannot shoot during ${this.phase}`);
    const v = MAX_SHOT * power;
    this.cue.vx = Math.cos(angle) * v; this.cue.vy = Math.sin(angle) * v;
    this.phase = "roll";
    this.clock = 0; this.pots = this.kills = this.rails = this.bankHeat = this.shotChips = 0;
    this.scratched = this.split = this.elbowUsed = false;
    this.trail = [];
    this.rackShots++; this.run.shots++;
    for (const b of this.balls) { b.railed = false; b.burnt = false; b.barbed = false; }
    this.emit({ t: "shot", v });
  }

  get canElbow() { return this.phase === "roll" && this.has("elbow") && !this.elbowUsed && this.cue.alive; }
  elbow(x: number, y: number) {
    if (!this.canElbow) throw new Error("Devil's Elbow is not available");
    this.elbowUsed = true;
    const c = this.cue, a = Math.atan2(y - c.y, x - c.x), v = Math.max(20, Math.hypot(c.vx, c.vy));
    c.vx = Math.cos(a) * v; c.vy = Math.sin(a) * v;
    this.emit({ t: "elbow", x: c.x, y: c.y });
  }

  // ---- time ----

  step() {
    if (this.phase !== "roll" && this.phase !== "enemy") return;
    this.clock += STEP;
    this.moveBalls();
    this.collide();
    this.pocketsAndPull();
    if (this.fires.length) this.moveFires();
    if (this.phase === "enemy" && this.queue.length) {
      this.wait -= STEP;
      if (this.wait <= 0) { this.act(this.queue.shift()!); this.wait = 0.32; }
      return;
    }
    if (this.moving()) return;
    if (this.phase === "roll") this.endShot(); else this.endEnemyTurn();
  }

  private moving() {
    if (this.fires.length) return true;
    return this.balls.some(b => b.alive && (b.vx !== 0 || b.vy !== 0));
  }

  private moveBalls() {
    // Long tails are dull, so the cloth grips harder the longer a shot has run.
    const grip = 1 + Math.max(0, this.clock - 2.2) * 1.2;
    for (const b of this.balls) {
      if (!b.alive || (b.vx === 0 && b.vy === 0)) continue;
      b.x += b.vx * STEP; b.y += b.vy * STEP;
      const v = Math.hypot(b.vx, b.vy);
      let f = (FRICTION * grip + DRAG * v) * STEP;
      for (const o of this.obstacles) if (o.type === "beer" && Math.hypot(b.x - o.x, b.y - o.y) < o.r) f *= 4;
      const k = v <= f + 0.05 ? 0 : (v - f) / v;
      b.vx *= k; b.vy *= k;
      this.cushions(b);
      if (b.kind === "cue" && this.phase === "roll" && this.has("wax")) {
        const last = this.trail[this.trail.length - 1];
        if (!last || Math.hypot(last.x - b.x, last.y - b.y) > 0.4) this.trail.push({ x: b.x, y: b.y });
      }
    }
    if (this.trail.length && this.phase === "roll")
      for (const b of this.enemies) {
        if (b.burnt) continue;
        if (this.trail.some(p => Math.hypot(p.x - b.x, p.y - b.y) < b.r + 0.15)) { b.burnt = true; this.damage(b, 1, false); }
      }
  }

  private cushions(b: Ball) {
    let hit = 0;
    if (Math.hypot(b.vx, b.vy) > TOP_SPEED) { const k = TOP_SPEED / Math.hypot(b.vx, b.vy); b.vx *= k; b.vy *= k; }
    const mine = b.kind === "cue" || b.kind === "spare";
    const e = mine && this.has("rubber") ? 1.12 : 0.84;
    if (b.x < b.r) { hit = -b.vx; b.x = b.r; b.vx = Math.abs(b.vx) * e; }
    else if (b.x > W - b.r) { hit = b.vx; b.x = W - b.r; b.vx = -Math.abs(b.vx) * e; }
    if (b.y < b.r) { hit = Math.max(hit, -b.vy); b.y = b.r; b.vy = Math.abs(b.vy) * e; }
    else if (b.y > H - b.r) { hit = Math.max(hit, b.vy); b.y = H - b.r; b.vy = -Math.abs(b.vy) * e; }
    if (hit > 0.6) {
      b.railed = true;
      this.emit({ t: "rail", x: b.x, y: b.y, v: hit });
      this.cushionCharms(b, hit);
    }
    this.obstacles.forEach((o, i) => {
      if (o.type !== "bumper") return;
      const dx = b.x - o.x, dy = b.y - o.y, d = Math.hypot(dx, dy) || 1e-6;
      if (d >= o.r + b.r) return;
      const nx = dx / d, ny = dy / d, vn = b.vx * nx + b.vy * ny;
      b.x = o.x + nx * (o.r + b.r); b.y = o.y + ny * (o.r + b.r);
      if (vn >= 0) return;
      const out = Math.min(-vn * 1.25 + 2, 30);
      b.vx += (out - vn) * nx; b.vy += (out - vn) * ny;
      this.emit({ t: "bumper", x: o.x, y: o.y, i });
      this.cushionCharms(b, -vn);
    });
  }
  private cushionCharms(b: Ball, v: number) {
    if (this.phase !== "roll") return;
    if (b.kind === "cue") { this.rails++; this.bankHeat = Math.min(3, this.bankHeat + 1); }
    if (isEnemy(b) && this.has("barbed") && v > 5 && !b.barbed) { b.barbed = true; this.damage(b, 1, false); }
  }

  private collide() {
    const n = this.balls.length;
    for (let i = 0; i < n; i++) {
      const a = this.balls[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < n; j++) {
        const b = this.balls[j];
        if (!b.alive || !a.alive) continue;
        const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r;
        if (Math.abs(dx) > rr || Math.abs(dy) > rr) continue;
        const d = Math.hypot(dx, dy) || 1e-6;
        if (d >= rr) continue;
        const nx = dx / d, ny = dy / d, push = (rr - d) / (a.m + b.m);
        a.x -= nx * push * b.m; a.y -= ny * push * b.m; b.x += nx * push * a.m; b.y += ny * push * a.m;
        const vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (vn <= 0) continue;
        const aIn = a.vx * nx + a.vy * ny, bIn = -(b.vx * nx + b.vy * ny);
        const J = (1.95 * vn) / (1 / a.m + 1 / b.m);
        a.vx -= (J / a.m) * nx; a.vy -= (J / a.m) * ny; b.vx += (J / b.m) * nx; b.vy += (J / b.m) * ny;
        if (vn < SOFT) continue;
        this.emit({ t: "clack", x: a.x + nx * a.r, y: a.y + ny * a.r, v: vn });
        this.contact(a, b, vn, nx, ny, aIn >= bIn);
      }
    }
  }

  private contact(a: Ball, b: Ball, vn: number, nx: number, ny: number, aFaster: boolean) {
    const mineA = !isEnemy(a), mineB = !isEnemy(b);
    if (mineA && mineB) return;
    if (mineA || mineB) {
      const mine = mineA ? a : b, foe = mineA ? b : a;
      if (this.phase === "enemy") {
        if (foe.lunging && mine.kind === "cue") { foe.lunging = false; this.hurt(1); }
        return;
      }
      // Direction from the foe towards the cue ball at the moment of contact.
      const toMine = mineA ? Math.atan2(-ny, -nx) : Math.atan2(ny, nx);
      this.strike(mine, foe, vn, toMine);
      return;
    }
    if (vn < KNOCK) return;
    const hitter = aFaster ? a : b, target = aFaster ? b : a;
    this.daze(target); if (this.phase === "roll") this.daze(hitter);
    this.damage(target, 1 + (this.phase === "roll" && this.has("domino") ? 1 : 0), false);
  }

  private strike(mine: Ball, foe: Ball, vn: number, toMine: number) {
    if (foe.kind === "bouncer") {
      const off = Math.abs(Math.atan2(Math.sin(toMine - foe.face), Math.cos(toMine - foe.face)));
      if (off < 1.15) { this.emit({ t: "block", b: foe }); this.bankHeat = 0; return; }
    }
    this.daze(foe);
    let n = 1;
    if (vn >= HARD) n += 1;
    if (this.has("brass")) n += 1;
    if (this.has("cigarette")) n += 2;
    if (this.has("break") && this.rackShots === 1) n += 2;
    if (this.has("bank")) n += this.bankHeat;
    this.bankHeat = 0;
    const crit = this.has("dice") && this.random() < 0.25;
    if (crit) n *= 3;
    if (this.has("spare") && !this.split && mine.kind === "cue") {
      this.split = true;
      const s = this.make("spare", mine.x, mine.y);
      const v = Math.max(12, vn * 0.9), side = toMine + 1.0;
      s.vx = Math.cos(side) * v; s.vy = Math.sin(side) * v;
      s.x += Math.cos(side) * 0.05; s.y += Math.sin(side) * 0.05;
      this.balls.push(s);
      this.emit({ t: "split", b: s });
    }
    this.damage(foe, n, crit);
    if (this.has("static")) {
      const near = this.enemies.filter(e => e !== foe).map(e => ({ e, d: Math.hypot(e.x - foe.x, e.y - foe.y) }))
        .filter(o => o.d < 5).sort((p, q) => p.d - q.d)[0];
      if (near) { this.emit({ t: "zap", x: foe.x, y: foe.y, x2: near.e.x, y2: near.e.y }); this.daze(near.e); this.damage(near.e, 1, false); }
    }
  }

  private daze(b: Ball) {
    const n = this.has("chill") && this.phase === "roll" ? 2 : 1;
    if (b.dazed >= n) return;
    if (b.dazed === 0) this.emit({ t: "daze", b });
    b.dazed = n;
  }

  damage(b: Ball, n: number, crit: boolean) {
    if (!b.alive || n <= 0) return;
    b.hp -= n;
    this.emit({ t: "dmg", b, n, crit });
    if (b.hp <= 0) this.knockOut(b);
  }

  private pay(n: number, x: number, y: number, label: string) {
    const c = this.has("tips") ? Math.ceil(n * 1.5) : n;
    this.run.chips += c; this.run.earned += c; this.shotChips += c;
    this.run.bestShot = Math.max(this.run.bestShot, this.shotChips);
    this.emit({ t: "chips", n: c, x, y, label });
  }

  private knockOut(b: Ball) {
    b.alive = false;
    this.emit({ t: "ko", b });
    this.pay(1 + (this.phase === "roll" ? Math.min(2, this.kills) : 0), b.x, b.y, "");
    this.kills++;
    if (b.kind === "keg") this.boom(b.x, b.y, KEG_R, 2, true);
    else if (this.has("volatile")) this.boom(b.x, b.y, 2, 1, false);
    if (b.kind === "twin") {
      const a = Math.atan2(b.vy, b.vx) + Math.PI / 2;
      for (const s of [1, -1]) {
        const c = this.make("imp", b.x + Math.cos(a) * 0.43 * s, b.y + Math.sin(a) * 0.43 * s);
        c.hp = c.max = 1; c.dazed = 1; c.vx = Math.cos(a) * 5 * s; c.vy = Math.sin(a) * 5 * s;
        this.balls.push(c);
        this.emit({ t: "summon", b: c });
      }
    }
    if (isBoss(b)) this.bossDown();
  }
  private bossDown() {
    for (const e of this.enemies) { e.alive = false; this.emit({ t: "ko", b: e }); }
    this.queue = []; this.fires = [];
  }

  boom(x: number, y: number, r0: number, dmg: number, hurtsCue: boolean) {
    const r = r0 * (this.has("fireproof") ? 1.35 : 1);
    this.emit({ t: "boom", x, y, r });
    for (const b of [...this.balls]) {
      if (!b.alive) continue;
      const dx = b.x - x, dy = b.y - y, d = Math.hypot(dx, dy) || 1e-6;
      if (d > r + b.r * 0.5) continue;
      const v = (13 * (1 - (d / (r + 1)) * 0.6)) / b.m;
      b.vx += (dx / d) * v; b.vy += (dy / d) * v;
      if (isEnemy(b)) { this.daze(b); this.damage(b, dmg, false); }
      else if (b.kind === "cue" && hurtsCue && !this.has("fireproof")) this.hurt(1);
    }
  }

  private hurt(n: number) {
    if (this.shield) { this.shield = false; this.emit({ t: "shield", x: this.cue.x, y: this.cue.y }); return; }
    this.run.soul -= n;
    this.emit({ t: "hurt", x: this.cue.x, y: this.cue.y, n });
  }

  private pocketsAndPull() {
    const pull = this.has("magnet") && this.phase === "roll";
    for (const b of this.balls) {
      if (!b.alive) continue;
      const mine = !isEnemy(b);
      for (const p of this.pockets) {
        const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy);
        // You get slightly smaller pockets than they do. Nobody has to know.
        if (d < (mine ? p.r * 0.84 : p.r)) { this.drop(b, p); break; }
        // The lip of every pocket leans inwards a little for them.
        if (!mine && this.phase === "roll" && (b.vx || b.vy) && d < p.r + 0.5) { b.vx += (dx / d) * 22 * STEP; b.vy += (dy / d) * 22 * STEP; }
        if (pull && !mine && d < p.r + 1.9 && (b.vx || b.vy)) { b.vx += (dx / d) * 34 * STEP; b.vy += (dy / d) * 34 * STEP; }
      }
    }
  }

  private drop(b: Ball, p: Pocket) {
    if (b.kind === "spare") { b.alive = false; this.emit({ t: "sink", b, p }); return; }
    if (b.kind === "cue") {
      b.alive = false; b.vx = b.vy = 0;
      this.scratched = true;
      const free = this.has("net") && !this.netUsed;
      if (free) this.netUsed = true;
      this.emit({ t: "scratch", b, p, free });
      if (!free) { this.run.soul -= 1; this.emit({ t: "hurt", x: p.x, y: p.y, n: 1 }); }
      return;
    }
    const mine = this.phase === "roll";
    if (isBoss(b)) {
      this.emit({ t: "sink", b, p });
      if (mine) this.pots++;
      const spot = this.spot(15, H / 2, b.r);
      b.x = spot.x; b.y = spot.y; b.vx = b.vy = 0; b.dazed = 1; b.lunging = false;
      this.pay(4, p.x, p.y, "Sunk the boss");
      this.damage(b, 5, true);
      if (b.alive) this.emit({ t: "respawn", b });
    } else {
      b.alive = false; b.vx = b.vy = 0;
      this.emit({ t: "sink", b, p });
      this.run.sunk++;
      if (mine) this.pots++;
      const chain = mine ? Math.min(3, this.kills) : 0;
      this.pay(2 + chain + (b.railed && mine ? 1 : 0), p.x, p.y, b.railed && mine ? "Bank shot" : this.pots === 2 ? "Double" : this.pots === 3 ? "Triple" : this.pots > 3 ? "Showing off" : "");
      this.kills++;
      if (mine && this.pots === 2 && this.has("cork")) this.heal(1);
    }
    if (this.has("powder")) this.boom(p.x, p.y, 3.6, 2, false);
  }

  heal(n: number) {
    const got = Math.min(n, this.run.maxSoul - this.run.soul);
    if (got <= 0) return;
    this.run.soul += got;
    this.emit({ t: "heal", n: got });
  }

  /** Nearest clear spot to where something should stand. */
  spot(x: number, y: number, r: number) {
    for (let ring = 0; ring < 30; ring++)
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2, px = x + Math.cos(a) * ring * 0.35, py = y + Math.sin(a) * ring * 0.35;
        if (this.free(px, py, r, 0.05)) return { x: px, y: py };
      }
    throw new Error("No clear spot on the table");
  }

  private settle(): boolean {
    this.balls = this.balls.filter(b => b.kind !== "spare");
    this.trail = [];
    if (this.run.soul <= 0) { this.phase = "lost"; this.emit({ t: "lost" }); return true; }
    if (!this.cue.alive) {
      const p = this.spot(4, H / 2, CUE_R), c = this.cue;
      c.x = p.x; c.y = p.y; c.alive = true;
      this.emit({ t: "respawn", b: c });
    }
    if (this.enemies.length === 0) {
      this.phase = "won";
      this.emit({ t: "won" });
      return true;
    }
    return false;
  }

  private endShot() {
    const again = this.pots > 0 && !this.scratched;
    if (this.settle()) return;
    if (again) { this.phase = "aim"; this.turnToCue(); this.emit({ t: "again" }); return; }
    this.phase = "enemy"; this.clock = 0; this.wait = 0.35;
    this.queue = this.enemies.filter(isReady).map(b => b.id);
    this.emit({ t: "enemies" });
  }

  private endEnemyTurn() {
    if (this.settle()) return;
    for (const b of this.enemies) {
      b.lunging = false;
      if (b.dazed > 0) { b.dazed--; if (b.count === 1 && b.kind !== "keg") b.count = Math.min(2, b.every); }
      else if (b.count <= 1) b.count = b.every;
      else b.count--;
    }
    this.phase = "aim";
    this.turnToCue();
    this.emit({ t: "turn" });
  }

  // ---- the enemies' turn ----

  private act(id: number) {
    const b = this.balls.find(o => o.id === id);
    if (!b || !b.alive || b.dazed > 0 || !this.cue.alive) return;
    const c = this.cue, a = Math.atan2(c.y - b.y, c.x - b.x);
    switch (b.kind) {
      case "imp": case "twin": case "bouncer": this.lunge(b, a, LUNGE); break;
      case "spitter": this.spit(b, a); break;
      case "keg": b.hp = 0; this.knockOut(b); break;
      case "lump": this.slam(b, SLAM_R); break;
      case "tender": this.emit({ t: "mend", b }); for (const e of this.enemies) if (e !== b && !isBoss(e)) e.hp = Math.min(e.max, e.hp + 1); break;
      case "landlord": if (b.move++ % 2 === 0) this.lunge(b, a, 15); else this.summon(b, ["imp", "imp"]); break;
      case "croupier":
        if (b.move++ % 2 === 0) for (let k = 0; k < 8; k++) this.spit(b, a + (k * Math.PI) / 4);
        else this.spin(b);
        break;
      case "scratch": this.scratchActs(b, a); break;
      default: throw new Error(`${b.kind} has no move`);
    }
  }
  private scratchActs(b: Ball, a: number) {
    if (b.hp <= b.max / 2) b.every = 1;
    switch (b.move++ % 4) {
      case 0: for (const k of [-0.28, 0, 0.28]) this.spit(b, a + k); break;
      case 1: this.summon(b, this.random() < 0.5 ? ["imp", "keg"] : ["spitter", "imp"]); break;
      case 2: this.lunge(b, a, 17); break;
      case 3: this.spin(b); break;
    }
  }
  private lunge(b: Ball, a: number, v: number) {
    b.vx = Math.cos(a) * v; b.vy = Math.sin(a) * v; b.lunging = true;
    this.emit({ t: "lunge", b });
  }
  private spit(b: Ball, a: number) {
    this.fires.push({ x: b.x + Math.cos(a) * b.r, y: b.y + Math.sin(a) * b.r, vx: Math.cos(a) * 15, vy: Math.sin(a) * 15, owner: b.id });
    this.emit({ t: "spit", b });
  }
  private slam(b: Ball, r: number) {
    this.emit({ t: "slam", b, r });
    for (const o of this.balls) {
      if (!o.alive || o === b) continue;
      const dx = o.x - b.x, dy = o.y - b.y, d = Math.hypot(dx, dy) || 1e-6;
      if (d > r + o.r * 0.5) continue;
      o.vx += (dx / d) * 9 / o.m; o.vy += (dy / d) * 9 / o.m;
      if (o === this.cue) this.hurt(1);
    }
  }
  private summon(b: Ball, kinds: EnemyKind[]) {
    if (this.enemies.length > 8) return this.slam(b, SLAM_R);
    for (const k of kinds) {
      const s = this.place(k, 1, W - 1);
      s.count = s.every;
      this.emit({ t: "summon", b: s });
    }
  }
  private spin(b: Ball) {
    this.emit({ t: "spin", b });
    for (const o of this.balls) {
      if (!o.alive || o === b) continue;
      const dx = o.x - W / 2, dy = o.y - H / 2, d = Math.hypot(dx, dy) || 1e-6;
      o.vx += (-dy / d) * 13 / Math.sqrt(o.m); o.vy += (dx / d) * 13 / Math.sqrt(o.m);
    }
  }
  private moveFires() {
    this.fires = this.fires.filter(f => {
      f.x += f.vx * STEP; f.y += f.vy * STEP;
      if (f.x < 0 || f.x > W || f.y < 0 || f.y > H) { this.emit({ t: "fireout", x: f.x, y: f.y }); return false; }
      for (const b of this.balls) {
        if (!b.alive || b.id === f.owner || Math.hypot(b.x - f.x, b.y - f.y) > b.r + 0.14) continue;
        this.emit({ t: "fireout", x: f.x, y: f.y });
        if (b.kind === "cue") this.hurt(1); else { this.daze(b); this.damage(b, 1, false); }
        return false;
      }
      return true;
    });
  }

  // ---- aiming help ----

  /** Where the cue ball goes first: a path, and the first ball it meets. */
  predict(angle: number, power: number): Aim {
    let x = this.cue.x, y = this.cue.y, dx = Math.cos(angle), dy = Math.sin(angle);
    let left = (this.has("eye") ? 34 : 13) * (0.35 + 0.65 * power);
    const path = [{ x, y }], maxBounce = this.has("eye") ? 3 : 1;
    for (let bounce = 0; ; bounce++) {
      let t = left, hit: "ball" | "rail" | "bumper" | "none" = "none", who: Ball | null = null, nx = 0, ny = 0;
      const wall = (d: number, wx: number, wy: number) => { if (d >= 0 && d < t) { t = d; hit = "rail"; nx = wx; ny = wy; } };
      if (dx < 0) wall((CUE_R - x) / dx, 1, 0); if (dx > 0) wall((W - CUE_R - x) / dx, -1, 0);
      if (dy < 0) wall((CUE_R - y) / dy, 0, 1); if (dy > 0) wall((H - CUE_R - y) / dy, 0, -1);
      const ray = (ox: number, oy: number, r: number) => {
        const fx = ox - x, fy = oy - y, along = fx * dx + fy * dy, off = fx * fx + fy * fy - along * along;
        return along <= 0 || off >= r * r ? Infinity : along - Math.sqrt(r * r - off);
      };
      for (const b of this.balls) {
        if (!b.alive || b === this.cue) continue;
        const d = ray(b.x, b.y, b.r + CUE_R);
        if (d < t) { t = Math.max(0, d); hit = "ball"; who = b; }
      }
      for (const o of this.obstacles) {
        if (o.type !== "bumper") continue;
        const d = ray(o.x, o.y, o.r + CUE_R);
        if (d < t) { t = d; hit = "bumper"; nx = (x + dx * d - o.x) / (o.r + CUE_R); ny = (y + dy * d - o.y) / (o.r + CUE_R); }
      }
      for (const p of this.pockets) {
        const d = ray(p.x, p.y, p.r * 0.84);
        if (d < t) return { path: [...path, { x: x + dx * d, y: y + dy * d }], target: null, scratch: true };
      }
      x += dx * t; y += dy * t; left -= t;
      path.push({ x, y });
      if (hit === "ball" && who) {
        const b = who as Ball, a = Math.atan2(b.y - y, b.x - x);
        const n = dx * Math.cos(a) + dy * Math.sin(a), tx = dx - n * Math.cos(a), ty = dy - n * Math.sin(a);
        return { path, target: { b, a, strength: n, glance: Math.atan2(ty, tx), glanceStrength: Math.hypot(tx, ty) }, scratch: false };
      }
      if (hit === "none" || left <= 0.01 || bounce >= maxBounce) return { path, target: null, scratch: false };
      const dot = dx * nx + dy * ny;
      dx -= 2 * dot * nx; dy -= 2 * dot * ny;
    }
  }
}

export interface Aim {
  path: { x: number; y: number }[];
  target: { b: Ball; a: number; strength: number; glance: number; glanceStrength: number } | null;
  scratch: boolean;
}
