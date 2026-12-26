// Plays whole runs through the real page: real drags for the shots, real clicks in the bar.
import { chromium } from "playwright";
const seed = +(process.argv[2] ?? 1), end = Date.now() + 80000;
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const p = await b.newPage({ viewport: { width: 700, height: 420 } });
const errs = []; p.on("pageerror", e => errs.push(e.stack)); p.on("console", m => m.type() === "error" && errs.push(m.text()));
await p.addInitScript(() => { window.__held = true; });
await p.goto("file://" + process.cwd() + "/index.html"); await p.click("#play");
await p.evaluate(s => { const r = structuredClone(__game.run); r.seed = s; r.soul = r.maxSoul = 14; __game.begin(r); }, seed);
await p.evaluate(() => { for (let i = 0; i < 200; i++) __game.tick(1 / 60); });
let shots = 0, worst = 0, elbows = 0, ended = false, off = 0;
while (!errs.length && Date.now() < end) {
  const st = await p.evaluate(() => {
    const G = __game; let worst = 0, elbow = false;
    for (let i = 0; i < 3000 && G.sim && !G.shop && G.sim.phase !== "aim" && !document.querySelector(".stats"); i++) {
      if (G.sim.canElbow && G.sim.clock > 0.3) { elbow = true; break; }
      const t = performance.now(); G.tick(1 / 60); worst = Math.max(worst, performance.now() - t);
    }
    if (elbow) return { elbow, worst };
    if (document.querySelector(".stats")) return { over: document.querySelector("h2").textContent, rack: G.run.rack + 1, charms: G.run.charms.length, worst };
    if (G.shop) return { shop: true, worst };
    const s = G.sim; let best = -1e9, ba = 0, bp = 1;
    for (let i = 0; i < 25; i++) {
      const es = s.enemies, e = es[i % es.length], a = Math.atan2(e.y - s.cue.y, e.x - s.cue.x) + (Math.random() - 0.5) * 0.3, pw = 0.5 + Math.random() * 0.5, c = s.clone();
      c.shoot(a, pw); let n = 0; do c.step(); while (++n < 9000 && (c.phase === "roll" || c.phase === "enemy"));
      const v = c.run.soul * 30 - c.enemies.reduce((t, q) => t + 8 + q.hp * 6, 0); if (v > best) { best = v; ba = a; bp = pw; }
    }
    const q = G.stage.project(s.cue.x, s.cue.y, 0.4), t = G.stage.project(s.cue.x + Math.cos(ba), s.cue.y + Math.sin(ba), 0.4), d = Math.hypot(t.x - q.x, t.y - q.y), len = 14 + Math.min(230, 420 * 0.36) * (bp - 0.08) / 0.92;
    return { drag: [-(t.x - q.x) / d * len, -(t.y - q.y) / d * len], want: ba, worst };
  });
  worst = Math.max(worst, st.worst);
  if (st.elbow) { elbows++; await p.mouse.click(300, 200); await p.evaluate(() => __game.tick(1 / 60)); continue; }
  if (st.over) { ended = true; console.log(`seed ${seed}:`, st.over, "| rack", st.rack, "| charms", st.charms, "| shots", shots, "| elbows", elbows, "| aim error", off.toFixed(4), "| slowest tick ms", worst.toFixed(1)); break; }
  if (st.shop) { for (const id of ["#c0", "#c1", "#c2", "#drink"]) { const el = p.locator(id); if (await el.count() && await el.isEnabled()) await el.click(); } await p.click("#next"); await p.evaluate(() => { for (let i = 0; i < 30; i++) __game.tick(1 / 60); }); continue; }
  const x = 350, y = 210; await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + st.drag[0], y + st.drag[1]); await p.mouse.up(); shots++;
  const got = await p.evaluate(() => { const c = __game.sim.cue; return __game.sim.phase === "roll" ? Math.atan2(c.vy, c.vx) : null; });
  if (got === null) { errs.push("drag did not shoot"); break; }
  off = Math.max(off, Math.abs(Math.atan2(Math.sin(got - st.want), Math.cos(got - st.want))));
}
if (errs.length || !ended) { console.log(`seed ${seed} FAILED`, errs.slice(0, 2), "shots", shots); process.exitCode = 1; }
await b.close();
