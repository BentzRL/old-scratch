// Plays the real page in Chrome by hand-stepping its clock, and saves pictures of each screen.
import { chromium } from "playwright";
const [, , size = "1280x720", out = "/tmp/s"] = process.argv, [w, h] = size.split("x").map(Number), touch = w < 600 || h < 480;
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: touch });
const errs = []; p.on("pageerror", e => errs.push(String(e))); p.on("console", m => m.type() === "error" && errs.push(m.text()));
await p.addInitScript(() => { window.__held = true; });
await p.goto("file://" + process.cwd() + "/index.html"); await p.waitForSelector("#play");
const run = (n, dt = 1 / 60) => p.evaluate(([n, dt]) => { for (let i = 0; i < n; i++) __game.tick(dt); __game.render(); }, [n, dt]);
const snap = name => p.screenshot({ path: `${out}-${name}.jpg`, type: "jpeg", quality: 85 });
await run(40); await snap("title");
await p.click("#play"); await run(150); await snap("rack1");
const c = { x: w / 2, y: h / 2 }, back = h > w ? [0, 120] : [-140, 4];
await p.mouse.move(c.x, c.y); await p.mouse.down(); await p.mouse.move(c.x + back[0], c.y + back[1], { steps: 3 }); await run(2); await snap("aim");
await p.mouse.up(); await run(22); await snap("hit"); await run(30); await snap("hit2");
await run(600); await snap("after"); console.log("phase", await p.evaluate(() => [__game.sim.phase, __game.sim.run.shots]));
for (const [r, charms] of [[6, ["wax", "static", "spare", "eye"]], [11, ["coat", "brass", "elbow", "tips", "dice", "wind"]]]) {
  await p.evaluate(([r, charms]) => { const run = structuredClone(__game.run); run.rack = r; run.charms = charms; run.soul = 5; run.chips = 40; __game.begin(run); }, [r, charms]);
  await run(110); await snap(`rack${r + 1}`);
  await p.evaluate(() => { const s = __game.sim, e = s.enemies[0]; s.shoot(Math.atan2(e.y - s.cue.y, e.x - s.cue.x), 1); }); await run(26); await snap(`play${r + 1}`);
}
await p.evaluate(() => { const run = structuredClone(__game.run); run.rack = 2; run.charms = ["wax"]; run.chips = 34; __game.begin(run); const s = __game.sim; for (const e of s.enemies) s.damage(e, 99, false); s.phase = "roll"; });
await run(200); await snap("bar"); await p.evaluate(() => __game.over(false)); await run(2); await snap("over");
console.log("errors", errs); await b.close();
