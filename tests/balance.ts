// Plays whole runs with a simulated player who looks at `looks` shots and has a shaky hand.
import { Sim, newRun, Run, isReady } from "../src/sim";
import { RACKS } from "../src/content";
import { BOSS_PAY, buy, CLEAR_PAY, drink, drinkCost, mulberry, openShop, priceOf } from "../src/shop";

const finish = (s: Sim) => { let n = 0; do { s.step(); if (++n > 240 * 60) { console.log(JSON.stringify({ph:s.phase,q:s.queue,f:s.fires,c:s.run.charms,o:s.obstacles,b:s.balls.filter(b=>b.alive&&(b.vx!==0||b.vy!==0))})); throw new Error("Turn never ended"); }; } while (s.phase === "roll" || s.phase === "enemy"); return n / 240; };
const value = (s: Sim) => s.phase === "won" ? 1000 + s.run.soul * 30 : s.phase === "lost" ? -1000
  : s.run.soul * 30 - s.enemies.reduce((t, e) => t + 8 + e.hp * 6, 0) - s.enemies.filter(isReady).length * 4 + (s.pots && !s.scratched ? 10 : 0);

export function play(seed: number, looks: number, shake: number, heat = 0) {
  const rnd = mulberry(seed * 17 + 3), run: Run = newRun(seed, heat);
  const log: { shots: number; lost: number }[] = []; let time = 0, pots = 0, shots = 0;
  for (; run.rack < RACKS.length; run.rack++) {
    const s = Sim.start(run, () => {}); const soul0 = run.soul; let n = 0;
    while (s.phase === "aim") {
      let best = -1e9, ba = 0, bp = 1;
      for (let i = 0; i < looks; i++) {
        // People aim at balls, not at random angles.
        const e = s.enemies[Math.floor(rnd() * s.enemies.length)];
        const a = Math.atan2(e.y - s.cue.y, e.x - s.cue.x) + (rnd() - 0.5) * 0.3, p = 0.45 + rnd() * 0.55;
        const c = s.clone(); c.rng = Math.floor(rnd() * 1e9); c.shoot(a, p); finish(c);
        const v = value(c); if (v > best) { best = v; ba = a; bp = p; }
      }
      s.shoot(ba + (rnd() + rnd() + rnd() - 1.5) * shake * 1.15, Math.min(1, bp * (0.94 + rnd() * 0.12)));
      time += finish(s) + 4; n++; shots++; if (s.pots) pots++;
      if (n > 150) throw new Error(`Stalemate on rack ${run.rack + 1}, seed ${seed}`);
    }
    log.push({ shots: n, lost: soul0 - run.soul });
    if (s.phase === "lost") return { won: false, rack: run.rack + 1, log, time, run, pots: pots / shots };
    run.chips += run.rack % 4 === 3 ? BOSS_PAY : CLEAR_PAY;
    const shop = openShop(run);
    while (run.soul <= run.maxSoul - 2 && run.chips >= drinkCost(shop)) drink(run, shop);
    shop.offers.forEach((c, i) => { if (c && run.chips >= priceOf(run, c)) buy(run, shop, i); });
    while (run.soul < run.maxSoul && run.chips >= drinkCost(shop)) drink(run, shop);
  }
  return { won: true, rack: 13, log, time, run, pots: pots / shots };
}

for (const [name, looks, shake] of [["novice", 2, 0.05], ["casual", 5, 0.025], ["good", 14, 0.012], ["expert", 40, 0.005]] as const) {
  if (process.argv[2] && process.argv[2] !== name) continue;
  const rs = Array.from({ length: +(process.argv[3] ?? 60) }, (_, i) => play(i + 1, looks, shake));
  const avg = (f: (r: (typeof rs)[0]) => number) => (rs.reduce((t, r) => t + f(r), 0) / rs.length).toFixed(2);
  console.log(name, "win%", (+avg(r => +r.won) * 100).toFixed(0), "| rack reached", avg(r => r.rack), "| minutes", avg(r => r.time / 60), "| pot rate", avg(r => r.pots), "| charms", avg(r => r.run.charms.length));
  console.log("  per rack shots/soul lost/deaths:", RACKS.map((_, k) => { const l = rs.filter(r => r.log[k]); return l.length ? `${(l.reduce((t, r) => t + r.log[k].shots, 0) / l.length).toFixed(1)}/${(l.reduce((t, r) => t + r.log[k].lost, 0) / l.length).toFixed(1)}/${rs.filter(r => !r.won && r.rack === k + 1).length}` : "-"; }).join("  "));
}
