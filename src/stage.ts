// The 3D table: room, lighting, balls, cue and camera.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { Kind, Obstacle } from "./content";
import { ballTexture, Mood } from "./faces";
import { Ball, H, isEnemy, isReady, Pocket, POCKETS, W } from "./sim";

const v3 = (x: number, y: number, h = 0) => new THREE.Vector3(x - W / 2, h, y - H / 2);
const FELT = ["#125a3a", "#22397a", "#4d1127"];
const LIP = 1.4; // how far the cloth runs on under the rails
const HORNS: Partial<Record<Kind, number>> = { imp: 0.8, twin: 0.7, lump: 0.7, landlord: 0.9, scratch: 1.35 };

interface View {
  kind: Kind; root: THREE.Group; spin: THREE.Group; mat: THREE.MeshPhysicalMaterial; horns: THREE.Group | null;
  shield: THREE.Mesh | null; px: number; py: number; r: number; fall: { p: Pocket; t: number } | null; pop: number;
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(32, 1, 0.5, 120);
  private scene = new THREE.Scene();
  private views = new Map<number, View>();
  private dying: View[] = [];
  private sphere = new THREE.SphereGeometry(1, 40, 28);
  private felt!: THREE.Mesh; private cushionMat: THREE.MeshStandardMaterial; private feltMat: THREE.MeshStandardMaterial;
  private extras = new THREE.Group(); private bumpers = new Map<number, { m: THREE.Mesh; k: number }>(); // keyed by place in the obstacle list
  private stick = new THREE.Group(); private bokeh = new THREE.Group();
  private strike = 0;
  w = 1; h = 1; portrait = false; private blend = 0; private wantTable = false; shake = 0; private t = 0;
  readonly calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(canvas: HTMLCanvasElement) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" }));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.15;
    this.scene.background = new THREE.Color("#0d0708");
    this.scene.fog = new THREE.Fog("#0d0708", 26, 62);
    const pm = new THREE.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    this.scene.environmentIntensity = 0.35;

    const lamp = new THREE.SpotLight("#ffdcae", 640, 60, 0.84, 0.75, 1.9);
    lamp.position.set(-2, 15, -2.5); lamp.castShadow = true;
    lamp.shadow.mapSize.set(2048, 2048); lamp.shadow.bias = -0.0006; lamp.shadow.radius = 4; lamp.shadow.camera.near = 6; lamp.shadow.camera.far = 24;
    this.scene.add(lamp, lamp.target, new THREE.HemisphereLight("#ffd9b0", "#3a1010", 0.55));

    this.feltMat = new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.15 });
    this.cushionMat = new THREE.MeshStandardMaterial({ roughness: 0.95, envMapIntensity: 0.15 });
    this.buildTable();
    this.buildRoom();
    this.buildStick();
    this.scene.add(this.extras, this.stick, this.bokeh);
    this.setTable(0, []);
  }

  // ---- building ----

  private buildTable() {
    this.felt = new THREE.Mesh(new THREE.PlaneGeometry(W + 2 * LIP, H + 2 * LIP), this.feltMat);
    this.felt.rotation.x = -Math.PI / 2; this.felt.receiveShadow = true;
    const ring = (inner: THREE.Vector2[], outer: THREE.Vector2[], depth: number, bevel: number, mat: THREE.Material) => {
      const s = new THREE.Shape(outer); s.holes.push(new THREE.Path(inner));
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 20 }), mat);
      m.rotation.x = Math.PI / 2; m.position.y = depth + bevel; m.castShadow = m.receiveShadow = true;
      this.scene.add(m);
    };
    const wood = new THREE.MeshPhysicalMaterial({ map: woodTexture("#5a2413", "#2c0f08"), roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25 });
    for (const pts of cushions()) {
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.42, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 4 }), this.cushionMat);
      m.rotation.x = Math.PI / 2; m.position.y = 0.47; m.castShadow = m.receiveShadow = true; this.scene.add(m);
    }
    ring(railPath(0.62), rounded(1.75, 0.9), 0.5, 0.12, wood);
    const brass = new THREE.MeshStandardMaterial({ color: "#d09a45", metalness: 1, roughness: 0.28, envMapIntensity: 2.2 });
    for (const p of POCKETS) this.scene.add(...hole(p, brass));
    // Sights along the rails, the way real tables have them.
    const dot = new THREE.CylinderGeometry(0.09, 0.09, 0.02, 16), pearl = new THREE.MeshStandardMaterial({ color: "#f3ecd9", roughness: 0.3 });
    const put = (x: number, y: number) => { const m = new THREE.Mesh(dot, pearl); m.position.copy(v3(x, y, 0.63)); this.scene.add(m); };
    for (const x of [2.5, 5, 7.5, 12.5, 15, 17.5]) { put(x, -1.2); put(x, H + 1.2); }
    for (const y of [2.5, 5, 7.5]) { put(-1.2, y); put(W + 1.2, y); }
    this.scene.add(this.felt);
  }
  private buildRoom() {
    const tex = woodTexture("#33160d", "#160806"); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(5, 9);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, envMapIntensity: 0.2 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -7; this.scene.add(floor);
    const glow = document.createElement("canvas"); glow.width = glow.height = 64;
    const g = glow.getContext("2d")!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,.9)"); gr.addColorStop(0.75, "rgba(255,255,255,.55)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    const map = new THREE.CanvasTexture(glow), tint = ["#ff8a2a", "#ffc15a", "#d8321e", "#ff5a2a", "#5fae7a"];
    for (let i = 0; i < 46; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: tint[i % 5], transparent: true, opacity: 0.1 + ((i * 7) % 5) * 0.06, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      const z = (((i * 37) % 100) / 100 - 0.5) * 52, y = 1.5 + ((i * 53) % 100) / 100 * 11;
      s.position.set(26 + ((i * 17) % 10), y, z); s.scale.setScalar(0.8 + ((i * 29) % 10) * 0.22); this.bokeh.add(s);
    }
  }
  private buildStick() {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.17, 7, 20), new THREE.MeshPhysicalMaterial({ color: "#d9a865", roughness: 0.35, clearcoat: 0.6 }));
    const butt = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.24, 5, 20), new THREE.MeshPhysicalMaterial({ color: "#3a0f0c", roughness: 0.3, clearcoat: 1 }));
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.1, 0.16, 16), new THREE.MeshStandardMaterial({ color: "#2f86c4", roughness: 0.9 }));
    const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.35, 16), new THREE.MeshStandardMaterial({ color: "#f3ecd9", roughness: 0.4 }));
    tip.position.y = -0.08; ferrule.position.y = -0.33; shaft.position.y = -4; butt.position.y = -10;
    const all = new THREE.Group(); all.add(tip, ferrule, shaft, butt); all.rotation.z = -Math.PI / 2;
    for (const m of all.children) (m as THREE.Mesh).castShadow = true;
    const lift = new THREE.Group(); lift.add(all); lift.rotation.z = -0.1;
    this.stick.add(lift); this.stick.visible = false;
  }

  setTable(room: number, obstacles: Obstacle[]) {
    this.feltMat.map?.dispose();
    this.feltMat.map = feltTexture(FELT[room]); this.feltMat.needsUpdate = true;
    this.cushionMat.color.set(FELT[room]).multiplyScalar(0.8);
    this.extras.clear(); this.bumpers.clear();
    const brass = new THREE.MeshStandardMaterial({ color: "#d09a45", metalness: 1, roughness: 0.28, envMapIntensity: 2.2 });
    for (const [i, o] of obstacles.entries()) {
      if (o.type === "bumper") {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(o.r * 0.86, o.r, 0.62, 32), new THREE.MeshPhysicalMaterial({ color: "#1d1716", emissive: "#ff5a1a", emissiveIntensity: 0, roughness: 0.4, clearcoat: 1 }));
        m.position.copy(v3(o.x, o.y, 0.31)); m.castShadow = true;
        const cap = new THREE.Mesh(new THREE.TorusGeometry(o.r * 0.72, 0.07, 12, 32), brass); cap.rotation.x = Math.PI / 2; cap.position.y = 0.32; m.add(cap);
        this.extras.add(m); this.bumpers.set(i, { m, k: 0 });
      } else if (o.type === "beer") {
        const pts = Array.from({ length: 26 }, (_, i) => { const a = (i / 26) * Math.PI * 2, r = o.r * (0.93 + 0.08 * Math.sin(a * 3 + o.x) + 0.05 * Math.sin(a * 5)); return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r); });
        const m = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(new THREE.SplineCurve([...pts, pts[0]]).getPoints(80))), new THREE.MeshPhysicalMaterial({ color: "#c98a1e", transparent: true, opacity: 0.55, roughness: 0.08, clearcoat: 1, envMapIntensity: 1.5 }));
        m.rotation.x = -Math.PI / 2; m.position.copy(v3(o.x, o.y, 0.008)); m.receiveShadow = true; this.extras.add(m);
      } else this.extras.add(...hole({ x: o.x, y: o.y, r: o.r, hole: true }, brass));
    }
  }
  bump(i: number) { this.bumpers.get(i)!.k = 1; }

  // ---- balls ----

  private makeView(b: Ball): View {
    const mat = new THREE.MeshPhysicalMaterial({ map: ballTexture(b.kind, "calm", b.count), roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.1 });
    if (b.kind === "spare") { mat.transparent = true; mat.opacity = 0.7; mat.emissive.set("#2f86c4"); mat.emissiveIntensity = 0.5; }
    const ball = new THREE.Mesh(this.sphere, mat); ball.scale.setScalar(b.r); ball.castShadow = true;
    const spin = new THREE.Group(); spin.add(ball);
    const root = new THREE.Group(); root.add(spin);
    let horns: THREE.Group | null = null;
    const hs = HORNS[b.kind];
    if (hs) {
      horns = new THREE.Group();
      const m = new THREE.MeshPhysicalMaterial({ color: b.kind === "scratch" ? "#7a1410" : "#e9dcc0", roughness: 0.4, clearcoat: 0.5 });
      for (const s of [-1, 1]) {
        const c = new THREE.Mesh(hornGeometry(), m); c.scale.setScalar(b.r * hs); c.scale.x *= s;
        c.position.set(s * b.r * 0.52, b.r * 0.72, b.r * 0.25); c.castShadow = true; horns.add(c);
      }
      spin.add(horns);
    }
    let shield: THREE.Mesh | null = null;
    if (b.kind === "bouncer") {
      shield = new THREE.Mesh(new THREE.TorusGeometry(b.r + 0.13, 0.075, 12, 40, 2.3), new THREE.MeshStandardMaterial({ color: "#e0b050", metalness: 1, roughness: 0.25, envMapIntensity: 2.5 }));
      shield.rotation.x = Math.PI / 2; shield.scale.z = 4; root.add(shield);
    }
    if (isEnemy(b)) spin.quaternion.copy(this.upright(b, null));
    this.scene.add(root);
    return { kind: b.kind, root, spin, mat, horns, shield, px: b.x, py: b.y, r: b.r, fall: null, pop: 0 };
  }

  private upright(b: { x: number; y: number }, cue: Ball | null) {
    const z = this.camera.position.clone().sub(v3(b.x, b.y, 0.4)).normalize();
    if (cue && this.wantTable) z.add(new THREE.Vector3(cue.x - b.x, 0, cue.y - b.y).normalize().multiplyScalar(0.32)).normalize();
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const x = up.clone().cross(z).normalize(), y = z.clone().cross(x);
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  }

  sync(balls: Ball[], dt: number) {
    const live = new Set<number>(), cue = balls[0]?.kind === "cue" ? balls[0] : null;
    for (const b of balls) {
      if (!b.alive) continue;
      live.add(b.id);
      let v = this.views.get(b.id);
      if (!v) this.views.set(b.id, (v = this.makeView(b)));
      const dx = b.x - v.px, dy = b.y - v.py, d = Math.hypot(dx, dy);
      v.px = b.x; v.py = b.y;
      v.pop = Math.min(1, v.pop + dt * 5);
      v.root.position.copy(v3(b.x, b.y, b.r)); v.root.scale.setScalar(0.3 + 0.7 * easeBack(v.pop));
      const rolling = Math.hypot(b.vx, b.vy) > 0.6;
      if (d > 1e-5 && d < 4) v.spin.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(dy / d, 0, -dx / d), d / b.r));
      if (isEnemy(b)) {
        if (!rolling) v.spin.quaternion.slerp(this.upright(b, cue), 1 - Math.exp(-9 * dt));
        const mood: Mood = b.dazed > 0 ? "dazed" : isReady(b) ? "ready" : "calm";
        const map = ballTexture(b.kind, mood, b.count);
        if (v.mat.map !== map) v.mat.map = map;
      }
      if (v.horns) { const k = v.horns.scale.x + ((rolling ? 0.01 : 1) - v.horns.scale.x) * Math.min(1, dt * 14); v.horns.scale.setScalar(k); }
      if (v.shield) { v.shield.rotation.z = b.face - 1.15; v.shield.position.y = 0; }
    }
    for (const [id, v] of this.views) if (!live.has(id)) { this.views.delete(id); if (v.fall) this.dying.push(v); else this.drop(v); }
    this.dying = this.dying.filter(v => {
      const f = v.fall!; f.t += dt;
      const p = v3(f.p.x, f.p.y, v.r), k = Math.min(1, f.t * 9);
      v.root.position.x += (p.x - v.root.position.x) * k * 0.5; v.root.position.z += (p.z - v.root.position.z) * k * 0.5;
      v.root.position.y = v.r - f.t * f.t * 16; v.root.scale.setScalar(Math.max(0.2, 1 - f.t * 0.9));
      if (v.horns) v.horns.visible = false;
      if (v.root.position.y > -v.r * 1.2) return true;
      this.drop(v); return false;
    });
  }
  private drop(v: View) { this.scene.remove(v.root); v.mat.dispose(); }
  /** A sunk ball tips into the hole. A boss climbs back out, so its next view starts fresh. */
  sink(b: Ball, p: Pocket) {
    const v = this.views.get(b.id);
    if (!v) return;
    v.fall = { p, t: 0 }; this.views.delete(b.id); this.dying.push(v);
  }
  clearBalls() { for (const v of [...this.views.values(), ...this.dying]) this.drop(v); this.views.clear(); this.dying = []; }

  // ---- cue ----

  aimStick(cue: Ball | null, angle: number, power: number) {
    if (!cue) { if (this.strike <= 0) this.stick.visible = false; return; }
    this.stick.visible = true; this.strike = 0;
    this.stick.position.copy(v3(cue.x, cue.y, cue.r)); this.stick.rotation.y = -angle;
    this.stick.children[0].position.x = -cue.r - 0.12 - power * 2.6;
  }
  strikeStick() { this.strike = 0.22; this.stick.children[0].position.x = -0.5; }

  // ---- camera ----

  /** False while the camera is still swooping up from the title screen. */
  get settled() { return this.wantTable && this.blend > 0.96; }
  showTable(on: boolean) { this.wantTable = on; }
  resize(w: number, h: number) {
    this.w = w; this.h = h; this.portrait = w < h;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); this.renderer.setSize(w, h, false);
  }
  private tablePose(top: number, bottom: number) {
    const c = this.camera, tilt = 0.3, use = (this.h - top - bottom) / this.h;
    c.aspect = this.w / this.h; c.fov = 32; c.setViewOffset(this.w, this.h, 0, (bottom - top) / 2, this.w, this.h);
    const dir = this.portrait ? new THREE.Vector3(-Math.sin(tilt), Math.cos(tilt), 0) : new THREE.Vector3(0, Math.cos(tilt), Math.sin(tilt));
    const edge = 1.75, look = this.portrait ? new THREE.Vector3(-0.3, 0, 0) : new THREE.Vector3(0, 0, 0.25);
    const tan = Math.tan((c.fov * Math.PI) / 360);
    let lo = 8, hi = 110;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2; let ok = true;
      const pos = look.clone().addScaledVector(dir, mid);
      const fwd = dir.clone().negate(), right = this.portrait ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0), up = right.clone().cross(fwd);
      for (const x of [-edge, W + edge]) for (const y of [-edge, H + edge]) {
        const q = v3(x, y, 0.5).sub(pos), z = q.dot(fwd);
        if (Math.abs(q.dot(right)) > z * tan * c.aspect * 0.985 || Math.abs(q.dot(up)) > z * tan * use) ok = false;
      }
      if (ok) hi = mid; else lo = mid;
    }
    return { pos: look.clone().addScaledVector(dir, hi), look };
  }

  frame(dt: number, top: number, bottom: number) {
    this.t += dt;
    this.blend += ((this.wantTable ? 1 : 0) - this.blend) * (1 - Math.exp(-(this.calm ? 50 : 3.2) * dt));
    if (Math.abs((this.wantTable ? 1 : 0) - this.blend) < 0.0005) this.blend = this.wantTable ? 1 : 0;
    const k = this.blend, table = this.tablePose(top, bottom), sway = this.calm ? 0 : Math.sin(this.t * 0.35) * 0.35;
    const side = this.portrait ? 0 : 3.4;
    const low = { pos: new THREE.Vector3(this.portrait ? -8.4 : -5.2, this.portrait ? 3.6 : 2.5, sway + side * 0.35), look: new THREE.Vector3(3, this.portrait ? 2.1 : 1.0, -side * 0.72) };
    const pos = low.pos.lerp(table.pos, k), look = low.look.lerp(table.look, k);
    const up = new THREE.Vector3(0, 1, 0).lerp(this.portrait ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, -1), k).normalize();
    if (this.shake > 0 && !this.calm) { pos.x += (Math.random() - 0.5) * this.shake; pos.z += (Math.random() - 0.5) * this.shake; }
    this.shake = Math.max(0, this.shake - dt * (0.6 + this.shake * 5));
    this.camera.up.copy(up); this.camera.position.copy(pos); this.camera.lookAt(look); this.camera.updateProjectionMatrix(); this.camera.updateMatrixWorld();
    (this.scene.fog as THREE.Fog).near = 26 + 60 * k; (this.scene.fog as THREE.Fog).far = 62 + 90 * k;
    this.bokeh.visible = k < 0.8;
    for (const b of this.bumpers.values()) { b.k = Math.max(0, b.k - dt * 5); b.m.scale.set(1 + b.k * 0.22, 1, 1 + b.k * 0.22); (b.m.material as THREE.MeshPhysicalMaterial).emissiveIntensity = b.k * 3; }
    if (this.strike > 0) { this.strike -= dt; if (this.strike <= 0) this.stick.visible = false; }
  }
  render() { this.renderer.render(this.scene, this.camera); }

  project(x: number, y: number, h = 0) {
    const p = v3(x, y, h).project(this.camera);
    return { x: ((p.x + 1) / 2) * this.w, y: ((1 - p.y) / 2) * this.h };
  }
  /** Table position under a screen point. */
  pick(px: number, py: number) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((px / this.w) * 2 - 1, 1 - (py / this.h) * 2), this.camera);
    const p = new THREE.Vector3();
    if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.4), p)) throw new Error("Pointer is off the table plane");
    return { x: p.x + W / 2, y: p.z + H / 2 };
  }
}

const easeBack = (t: number) => 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2);

let hornGeo: THREE.BufferGeometry | null = null;
function hornGeometry() {
  if (hornGeo) return hornGeo;
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, -0.1, 0), new THREE.Vector3(0.42, 0.25, 0), new THREE.Vector3(0.3, 0.85, 0.05));
  const g = new THREE.TubeGeometry(curve, 14, 0.2, 10), p = g.attributes.position;
  for (let i = 0; i <= 14; i++) {
    const c = curve.getPoint(i / 14), k = 1 - i / 14.2;
    for (let j = 0; j <= 10; j++) { const n = i * 11 + j; p.setXYZ(n, c.x + (p.getX(n) - c.x) * k, c.y + (p.getY(n) - c.y) * k, c.z + (p.getZ(n) - c.z) * k); }
  }
  g.computeVertexNormals();
  return (hornGeo = g);
}

function hole(p: Pocket, brass: THREE.Material): THREE.Object3D[] {
  const d = new THREE.Mesh(new THREE.CircleGeometry(p.r, 40), new THREE.MeshBasicMaterial({ map: pitTexture(), fog: false }));
  d.rotation.x = -Math.PI / 2; d.position.copy(v3(p.x, p.y, 0.012));
  const rim = new THREE.Mesh(new THREE.TorusGeometry(p.r, 0.06, 12, 48), brass);
  rim.rotation.x = Math.PI / 2; rim.position.copy(v3(p.x, p.y, 0.02));
  return [d, rim];
}
let pit: THREE.CanvasTexture | null = null;
function pitTexture() {
  if (pit) return pit;
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d")!, r = g.createRadialGradient(64, 70, 6, 64, 64, 64);
  r.addColorStop(0, "#5a1206"); r.addColorStop(0.45, "#200504"); r.addColorStop(1, "#050102"); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  pit = new THREE.CanvasTexture(c); pit.colorSpace = THREE.SRGBColorSpace;
  return pit;
}

/** The six cushions, each running between two pockets. */
function cushions(): THREE.Vector2[][] {
  const near = 0.06, far = 0.62, rc = POCKETS[0].r + 0.1, rs = POCKETS[1].r + 0.1;
  const corner = (e: number) => Math.sqrt(rc * rc - e * e), side = (e: number) => Math.sqrt(rs * rs - (e - 0.15) ** 2);
  const at = (x: number, y: number) => new THREE.Vector2(x - W / 2, y - H / 2), out: THREE.Vector2[][] = [];
  for (const top of [true, false]) for (const left of [true, false]) {
    const Y = (e: number) => (top ? -e : H + e), X = (x: number) => (left ? x : W - x);
    out.push([at(X(corner(near)), Y(near)), at(X(W / 2 - side(near)), Y(near)), at(X(W / 2 - side(far)), Y(far)), at(X(corner(far)), Y(far))]);
  }
  for (const left of [true, false]) {
    const X = (e: number) => (left ? -e : W + e);
    out.push([at(X(near), corner(near)), at(X(near), H - corner(near)), at(X(far), H - corner(far)), at(X(far), corner(far))]);
  }
  return out;
}
/** Inner edge of the rails, `e` outside the playing area, opening round every pocket. */
function railPath(e: number): THREE.Vector2[] {
  const out: THREE.Vector2[] = [], P = (x: number, y: number) => out.push(new THREE.Vector2(x - W / 2, y - H / 2));
  const arc = (cx: number, cy: number, r: number, a0: number, a1: number) => { for (let i = 0; i <= 18; i++) { const a = a0 + ((a1 - a0) * i) / 18; P(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } };
  const rc = POCKETS[0].r + 0.06, rs = POCKETS[1].r + 0.06, k = Math.asin(e / rc), side = Math.asin((e - 0.15) / rs), PI = Math.PI;
  arc(0, 0, rc, PI / 2 + k, 2 * PI - k);
  arc(W / 2, -0.15, rs, PI + side, 2 * PI - side);
  arc(W, 0, rc, PI + k, 2.5 * PI - k);
  arc(W, H, rc, -PI / 2 + k, PI - k);
  arc(W / 2, H + 0.15, rs, side, PI - side);
  arc(0, H, rc, k, 1.5 * PI - k);
  return out;
}
function rounded(e: number, r: number): THREE.Vector2[] {
  const out: THREE.Vector2[] = [], x = W / 2 + e - r, y = H / 2 + e - r;
  [[x, y, 0], [-x, y, 1], [-x, -y, 2], [x, -y, 3]].forEach(([cx, cy, q]) => { for (let i = 0; i <= 10; i++) { const a = (q + i / 10) * Math.PI / 2; out.push(new THREE.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r)); } });
  return out;
}

function feltTexture(colour: string) {
  const S = 80, c = document.createElement("canvas"); c.width = (W + 2 * LIP) * S; c.height = (H + 2 * LIP) * S;
  const g = c.getContext("2d")!; g.fillStyle = colour; g.fillRect(0, 0, c.width, c.height);
  const img = g.getImageData(0, 0, c.width, c.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 20; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
  g.translate(LIP * S, LIP * S); g.scale(S, S);
  for (const p of POCKETS) { const r = g.createRadialGradient(p.x, p.y, 0.6, p.x, p.y, 2.6); r.addColorStop(0, "rgba(255,80,20,.32)"); r.addColorStop(1, "rgba(255,60,10,0)"); g.fillStyle = r; g.fillRect(p.x - 3, p.y - 3, 6, 6); }
  g.strokeStyle = "rgba(255,245,225,.26)"; g.lineWidth = 0.05; g.lineCap = "round";
  g.beginPath(); g.moveTo(5, 0.1); g.lineTo(5, H - 0.1); g.stroke(); g.beginPath(); g.arc(5, 5, 1.7, Math.PI / 2, -Math.PI / 2); g.stroke();
  // His mark: a pentacle in a ring, worn into the cloth.
  g.strokeStyle = "rgba(255,245,225,.11)"; g.lineWidth = 0.08; g.beginPath(); g.arc(14.2, 5, 2.9, 0, 7); g.stroke();
  g.beginPath(); for (let i = 0; i <= 5; i++) { const a = (i * 4 * Math.PI) / 5 + Math.PI; g.lineTo(14.2 + Math.cos(a) * 2.9, 5 + Math.sin(a) * 2.9); } g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function woodTexture(a: string, b: string) {
  const c = document.createElement("canvas"); c.width = c.height = 512;
  const g = c.getContext("2d")!; g.fillStyle = a; g.fillRect(0, 0, 512, 512); g.strokeStyle = b;
  for (let i = 0; i < 150; i++) {
    const y = Math.random() * 512; g.globalAlpha = 0.08 + Math.random() * 0.3; g.lineWidth = 0.6 + Math.random() * 3;
    g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(170, y + Math.random() * 24 - 12, 340, y + Math.random() * 24 - 12, 512, y); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(0.09, 0.09);
  return t;
}
