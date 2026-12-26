// Paints every ball. Textures are equirectangular; the face looks out along +z (u = 0.25).
import * as THREE from "three";
import { Kind } from "./content";

export type Mood = "calm" | "ready" | "dazed";
const TW = 1024, TH = 512, FX = 256, FY = 256;
const COLOUR: Record<Kind, string> = {
  cue: "#f3ecd9", spare: "#a9d4ee", imp: "#c9261c", spitter: "#ea7a1c", keg: "#33302f", lump: "#5a378c", bouncer: "#1d4fae",
  tender: "#23804a", twin: "#d8447a", landlord: "#7a1226", croupier: "#a81a1a", scratch: "#121014",
};
export const colourOf = (k: Kind) => (k === "scratch" ? "#ff5a1f" : k === "keg" ? "#ff9d2e" : COLOUR[k]);

function base(g: CanvasRenderingContext2D, kind: Kind) {
  const c = COLOUR[kind];
  g.fillStyle = c; g.fillRect(0, 0, TW, TH);
  if (kind === "spitter" || kind === "tender" || kind === "landlord") {
    g.fillStyle = "#f3ecd9"; g.fillRect(0, 0, TW, 128); g.fillRect(0, TH - 128, TW, 128);
  }
  if (kind === "cue" || kind === "spare") {
    g.fillStyle = kind === "cue" ? "#c9261c" : "#ffffff";
    for (const [u, v] of [[0, 0.5], [0.25, 0.5], [0.5, 0.5], [0.75, 0.5]]) for (const o of [0, TW]) { g.beginPath(); g.arc(u * TW + o, v * TH, 26, 0, 7); g.fill(); }
    g.fillRect(0, 0, TW, 12); g.fillRect(0, TH - 12, TW, 12);
  }
  if (kind === "twin") { g.fillStyle = "#2a9aa8"; g.fillRect(FX, 0, TW / 2, TH); }
  if (kind === "croupier") for (let i = 0; i < 16; i += 2) { g.fillStyle = "#17130f"; g.fillRect(i * 64 + 32, 0, 64, TH); }
  if (kind === "keg") {
    g.fillStyle = "#c08a35"; g.fillRect(0, 96, TW, 26); g.fillRect(0, TH - 122, TW, 26);
    g.fillStyle = "#c9261c"; g.fillRect(0, 0, TW, 40); g.fillRect(0, TH - 40, TW, 40);
  }
}

function eye(g: CanvasRenderingContext2D, x: number, y: number, r: number, mood: Mood, side: number, hot: boolean) {
  if (mood === "dazed") {
    g.fillStyle = "#f7f2e4"; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.strokeStyle = "#1a1210"; g.lineWidth = r * 0.2; g.beginPath();
    for (let t = 0; t < 14; t += 0.3) { const q = (t / 14) * r * 0.85; g.lineTo(x + Math.cos(t * side) * q, y + Math.sin(t * side) * q); }
    g.stroke(); return;
  }
  const angry = mood === "ready";
  g.save();
  g.beginPath(); g.arc(x, y, r, 0, 7); g.clip();
  g.fillStyle = hot ? "#ff7a1a" : angry ? "#ffd84a" : "#f7f2e4"; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  if (hot) { g.fillStyle = "#ffe27a"; g.beginPath(); g.arc(x, y, r * 0.62, 0, 7); g.fill(); }
  g.fillStyle = "#1a1210"; g.beginPath(); g.ellipse(x - side * r * 0.15, y + r * 0.12, r * (hot ? 0.16 : angry ? 0.3 : 0.45), r * (hot ? 0.6 : 0.45), 0, 0, 7); g.fill();
  if (!hot) { g.fillStyle = "#fff"; g.beginPath(); g.arc(x - side * r * 0.15 - r * 0.15, y - r * 0.05, r * 0.13, 0, 7); g.fill(); }
  // Lid: flat when calm, slanted inwards when about to strike.
  g.fillStyle = "rgba(20,10,8,.92)"; g.translate(x, y); g.rotate(side * (angry ? -0.5 : 0.1)); g.fillRect(-2 * r, -2.4 * r, 4 * r, angry ? 1.95 * r : 1.55 * r);
  g.restore();
}
const stroke = (g: CanvasRenderingContext2D, c: string, w: number, f: () => void) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = "round"; g.lineJoin = "round"; g.beginPath(); f(); g.stroke(); };
const shape = (g: CanvasRenderingContext2D, c: string, f: () => void) => { g.fillStyle = c; g.beginPath(); f(); g.closePath(); g.fill(); };

function grin(g: CanvasRenderingContext2D, y: number, w: number, h: number, teeth: number) {
  shape(g, "#1a0c0a", () => { g.moveTo(FX - w, y); g.quadraticCurveTo(FX, y + h * 0.5, FX + w, y); g.quadraticCurveTo(FX, y + h * 2.1, FX - w, y); });
  for (let i = 0; i < teeth; i++) {
    const t = (i + 0.5) / teeth, x = FX - w * 0.8 + t * w * 1.6, top = y + h * 0.5 * (1 - Math.pow((x - FX) / w, 2)) - 2;
    shape(g, "#fbf4df", () => { g.moveTo(x - w * 0.7 / teeth, top); g.lineTo(x + w * 0.7 / teeth, top); g.lineTo(x, top + h * 0.55); });
  }
}
const frown = (g: CanvasRenderingContext2D, y: number, w: number) => stroke(g, "#1a0c0a", 11, () => { g.moveTo(FX - w, y + 10); g.quadraticCurveTo(FX, y - 14, FX + w, y + 10); });

function face(g: CanvasRenderingContext2D, kind: Kind, mood: Mood, count: number) {
  const eyes = (dx: number, y: number, r: number, hot = false) => { eye(g, FX - dx, y, r, mood, -1, hot); eye(g, FX + dx, y, r, mood, 1, hot); };
  const wob = () => stroke(g, "#1a0c0a", 10, () => { for (let i = 0; i <= 6; i++) g.lineTo(FX - 48 + i * 16, 318 + (i % 2 ? 10 : -6)); });
  switch (kind) {
    case "imp": eyes(58, 222, 48); mood === "dazed" ? wob() : grin(g, 292, 76, 34, 5); break;
    case "spitter": {
      eyes(56, 208, 42);
      const r = mood === "ready" ? 44 : 27;
      shape(g, "#1a0c0a", () => g.arc(FX, 312, r, 0, 7));
      if (mood === "ready") { shape(g, "#ffb02e", () => g.arc(FX, 318, 29, 0, 7)); shape(g, "#fff2b0", () => g.arc(FX, 322, 15, 0, 7)); }
      break;
    }
    case "keg": {
      const hot = count === 1;
      shape(g, hot ? "#ff3b1f" : "#f3ecd9", () => g.arc(FX, FY, 104, 0, 7));
      g.fillStyle = hot ? "#fff6dc" : "#1a1210"; g.font = `800 190px "Grenze Gotisch"`; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(String(count), FX, FY + 4); break;
    }
    case "lump": eyes(62, 208, 36); stroke(g, "#22103c", 24, () => { g.moveTo(FX - 116, 168); g.lineTo(FX - 22, 184); g.moveTo(FX + 116, 168); g.lineTo(FX + 22, 184); });
      if (mood === "dazed") wob(); else { stroke(g, "#1a0c0a", 14, () => { g.moveTo(FX - 86, 300); g.quadraticCurveTo(FX, 284, FX + 86, 300); }); for (const s of [-1, 1]) shape(g, "#fbf4df", () => { g.moveTo(FX + s * 62, 306); g.lineTo(FX + s * 36, 306); g.lineTo(FX + s * 49, 262); }); }
      break;
    case "bouncer":
      if (mood === "dazed") eyes(54, 216, 42);
      else { shape(g, "#0c0c10", () => { g.rect(FX - 128, 178, 256, 14); }); for (const s of [-1, 1]) { shape(g, "#0c0c10", () => g.roundRect(FX + s * 62 - 54, 180, 108, 66, 20)); stroke(g, mood === "ready" ? "#ff4a2a" : "#8fb4e8", 8, () => { g.moveTo(FX + s * 62 - 30, 226); g.lineTo(FX + s * 62 - 4, 196); }); } }
      frown(g, 306, 52); break;
    case "tender": eyes(54, 204, 40); stroke(g, "#2a1a10", 20, () => { g.moveTo(FX - 78, 288); g.quadraticCurveTo(FX - 40, 252, FX, 278); g.quadraticCurveTo(FX + 40, 252, FX + 78, 288); });
      for (const s of [-1, 1]) shape(g, "#c9261c", () => { g.moveTo(FX, 366); g.lineTo(FX + s * 58, 336); g.lineTo(FX + s * 58, 396); }); break;
    case "twin": eye(g, FX - 66, 214, 50, mood, -1, false); eye(g, FX + 62, 226, 38, mood, 1, false); mood === "dazed" ? wob() : grin(g, 296, 70, 26, 7);
      stroke(g, "#1a0c0a", 6, () => { for (let i = 0; i < 12; i++) g.lineTo(FX + (i % 2 ? 9 : -9), 60 + i * 11); }); break;
    case "landlord": eyes(58, 208, 40); stroke(g, "#e2b04a", 9, () => g.arc(FX + 58, 208, 52, 0, 7));
      shape(g, "#1c0d08", () => { g.moveTo(FX, 268); g.bezierCurveTo(FX + 40, 240, FX + 90, 270, FX + 124, 246); g.bezierCurveTo(FX + 112, 320, FX + 40, 324, FX, 296); g.bezierCurveTo(FX - 40, 324, FX - 112, 320, FX - 124, 246); g.bezierCurveTo(FX - 90, 270, FX - 40, 240, FX, 268); });
      mood === "ready" ? grin(g, 316, 46, 20, 4) : frown(g, 330, 28); break;
    case "croupier": shape(g, "#f0dcc0", () => g.ellipse(FX, 262, 122, 112, 0, 0, 7)); eyes(50, 232, 34);
      shape(g, "#1f7a4d", () => { g.moveTo(FX - 138, 206); g.quadraticCurveTo(FX, 120, FX + 138, 206); g.quadraticCurveTo(FX, 176, FX - 138, 206); });
      mood === "dazed" ? wob() : stroke(g, "#5a1010", 9, () => { g.moveTo(FX - 40, 310); g.quadraticCurveTo(FX + 10, 330, FX + 52, 294); }); break;
    case "scratch":
      shape(g, "#f3ecd9", () => g.arc(FX, 132, 58, 0, 7));
      g.fillStyle = "#121014"; g.font = `800 104px "Grenze Gotisch"`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("8", FX, 136);
      eyes(68, 248, 46, true); mood === "dazed" ? stroke(g, "#ff7a1a", 9, () => { g.moveTo(FX - 40, 332); g.lineTo(FX + 40, 332); })
        : (shape(g, "#ff7a1a", () => { g.moveTo(FX - 96, 306); g.quadraticCurveTo(FX, 344, FX + 96, 306); g.quadraticCurveTo(FX, 398, FX - 96, 306); }), stroke(g, "#121014", 6, () => { for (let i = -2; i <= 2; i++) { g.moveTo(FX + i * 28, 304); g.lineTo(FX + i * 24, 372); } }));
      break;
  }
}

const cache = new Map<string, THREE.CanvasTexture>();
export function ballTexture(kind: Kind, mood: Mood, count: number): THREE.CanvasTexture {
  const key = kind === "keg" ? `keg${count}` : `${kind}${mood}`;
  const old = cache.get(key);
  if (old) return old;
  const c = document.createElement("canvas"); c.width = TW; c.height = TH;
  const g = c.getContext("2d")!;
  base(g, kind); face(g, kind, mood, count);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  cache.set(key, t);
  return t;
}
