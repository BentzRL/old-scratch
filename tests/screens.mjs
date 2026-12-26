import { chromium } from "playwright";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
for (const [n, w, h] of [["pane", 720, 800], ["land", 844, 390], ["phone", 360, 640]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } }); await p.addInitScript(() => { window.__held = true; });
  await p.goto("file://" + process.cwd() + "/index.html"); await p.waitForSelector("#play");
  const go = (k = 3) => p.evaluate(k => { for (let i = 0; i < k; i++) __game.tick(1 / 60); __game.render(); }, k), snap = s => p.screenshot({ path: `/tmp/${n}-${s}.jpg`, type: "jpeg" });
  await go(30); await snap("title"); await p.click("#help"); await snap("help"); await p.click("#ok"); await p.click("#play");
  await p.evaluate(() => { const r = structuredClone(__game.run); r.rack = 9; r.maxSoul = 8; r.soul = 7; r.chips = 60; r.charms = ["wax", "static", "spare", "eye", "coat", "brass", "elbow", "tips", "dice", "wind", "net", "iron", "cork", "domino"]; __game.begin(r); });
  await go(160); await snap("rack"); await p.click("#menu"); await snap("pause"); await p.click("#on");
  await p.evaluate(() => { const s = __game.sim; for (const e of s.enemies) s.damage(e, 99, false); for (const e of s.enemies) s.damage(e, 99, false); s.phase = "roll"; }); await go(200); await snap("bar");
  const wide = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll("#screen *,#hud *")].some(e => e.getBoundingClientRect().right > innerWidth + 1)); console.log(n, "overflow", wide);
}
await b.close();
