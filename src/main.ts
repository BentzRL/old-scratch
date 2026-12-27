import { CHARMS, CharmId, ENEMIES, EnemyKind, RACKS, ROOMS, roomOf } from "./content";
import { Sound } from "./audio";
import { Fx } from "./fx";
import { icon } from "./icons";
import { BOSS_PAY, buy, CLEAR_PAY, drink, drinkCost, openShop, priceOf, reroll, rerollCost, Shop } from "./shop";
import { Ball, Ev, H, isBoss, isEnemy, isReady, newRun, Run, Sim, STEP } from "./sim";
import { Stage } from "./stage";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const screen = $("screen"), hud = $("hud"), hintBox = $("hint"), tip = $("tip"), flash = $("flash");

// ---- what the browser remembers ----
interface Score { chips: number; rack: number; heat: number; won: boolean; at: number }
interface Saved { run: Run | null; heat: number; best: number; wins: number; seen: string[]; muted: boolean; scores: Score[] }
const KEY = "old-scratch-1";
const store: Saved = { run: null, heat: 0, best: 0, wins: 0, seen: [], muted: false, scores: [] };
// Storage can be switched off in private windows; the game then simply forgets.
try { Object.assign(store, JSON.parse(localStorage.getItem(KEY) ?? "{}")); } catch { /* nothing saved */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* not allowed to save */ } };
const first = (k: string) => { if (store.seen.includes(k)) return false; store.seen.push(k); save(); return true; };

const stage = new Stage($<HTMLCanvasElement>("scene"));
const fx = new Fx($<HTMLCanvasElement>("fx"), stage);
const sound = new Sound(); sound.muted = store.muted;

let sim: Sim | null = null, run: Run = newRun(1, 0), shop: Shop | null = null, paused = false;
let speed = 1, freeze = 0, acc = 0, endTimer = 0;

// ---- the title pose: the Devil and his regulars ----
const pose = (): Ball[] => {
  const mk = (id: number, kind: Ball["kind"], x: number, y: number, count = 2): Ball => {
    const r = kind === "cue" ? 0.42 : ENEMIES[kind as EnemyKind].r;
    return { id: -id, kind, x, y, vx: 0, vy: 0, r, m: 1, hp: 1, max: 1, count, every: 2, dazed: 0, alive: true, face: Math.PI, railed: false, lunging: false, burnt: false, barbed: false, move: 0 };
  };
  const s = stage.portrait ? 0 : 0.5;
  return [mk(2, "scratch", 10.6, 5 + s), mk(3, "imp", 11.6, 3.7 + s, 1), mk(4, "spitter", 11.7, 6.3 + s, 1), mk(5, "twin", 12.9, 5.4 + s), mk(6, "lump", 13.2, 3.1 + s), mk(7, "tender", 13.4, 7.2 + s), mk(8, "keg", 9.7, 6.7 + s, 3), mk(9, "croupier", 14.6, 5 + s), mk(1, "cue", 7.7, 4.2 + s)];
};
let posed: Ball[] = [];

// ---- screens ----
function show(html: string, shade: boolean, on: Record<string, () => void>) {
  screen.className = shade ? "shade" : ""; screen.innerHTML = html; screen.scrollTop = 0;
  for (const [id, f] of Object.entries(on)) { const b = document.getElementById(id); if (!b) throw new Error(`No button ${id}`); b.onclick = () => { sound.start(); sound.click(); f(); }; }
}
const hide = () => { screen.innerHTML = ""; };

function title() {
  sim = null; shop = null; paused = false; hud.hidden = true; $("charms").innerHTML = ""; hint(null); tip.hidden = true;
  stage.clearBalls(); fx.clear(); stage.setTable(2, []); stage.showTable(false); posed = pose(); sound.heat = 0;
  const top = store.scores.length ? `<button class="plain" id="scores">High scores</button>` : "";
  const heat = store.wins ? `<button class="plain" id="heat">Heat ${store.heat}</button>` : "";
  show(`<div class="title"><h1>Old Scratch</h1><p>You are the cue ball. The Devil owns the table, and everyone on it works for him. Sink the lot.</p>
    <div class="row">${store.run ? `<button class="go" id="resume">Back to rack ${store.run.rack + 1}</button><button class="plain" id="play">New game</button>` : `<button class="go" id="play">Break</button>`}<button class="plain" id="help">How to play</button>${top}${heat}</div></div>`, false, {
    play: () => begin(newRun(Math.floor(Math.random() * 1e9), store.heat)), help: () => help(title),
    ...(top ? { scores: () => scores(title, -1) } : {}),
    ...(store.run ? { resume: () => begin(store.run!) } : {}),
    ...(store.wins ? { heat: () => { store.heat = (store.heat + 1) % (Math.min(5, store.wins) + 1); save(); title(); } } : {}),
  });
}

const RULES: [string, string][] = [
  ["Drag back, let go", "Pull further for a harder shot. The ball flies the opposite way. Drag back to the start to call it off."],
  ["Sink one, go again", "Pot any ball and you keep your turn. Miss, and theirs begins."],
  ["Red ring means trouble", "A ringed ball strikes when your turn ends. Hit it first, with anything, and it loses its turn."],
  ["Mind the pockets", "Fall in yourself and it costs 1 soul. Lose all your soul and he keeps you."],
  ["Hits hurt too", "Every hit deals 1 damage, and 2 at full speed. Balls also hurt each other when they collide."],
  ["Chips buy charms", "Bigger combos pay more. Spend them at the bar between racks. Tap or hover over any ball to see what it does."],
];
function help(back: () => void) {
  show(`<div class="panel"><h2>House rules</h2><ul class="rules">${RULES.map(([h, t]) => `<li><b>${h}</b>${t}</li>`).join("")}</ul>
    <div class="bar"><button class="go" id="ok">Got it</button></div></div>`, true, { ok: back });
}
function scores(back: () => void, mine: number) {
  const row = (s: Score, i: number) => `<li${i === mine ? ` class="mine"` : ""}><b>${s.chips}</b><span>${s.won ? "Beat the Devil" : `Fell on rack ${s.rack}`}${s.heat ? `, heat ${s.heat}` : ""}</span><time>${new Date(s.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</time></li>`;
  show(`<div class="panel"><header><h2>High scores</h2><p>Chips earned in one game</p></header><ol class="scores">${store.scores.map(row).join("")}</ol>
    <div class="bar"><button class="go" id="ok">Back</button></div></div>`, true, { ok: back });
}
function pause() {
  paused = true; tip.hidden = true;
  show(`<div class="panel"><h2>Paused</h2><div class="row"><button class="go" id="on">Carry on</button><button class="side" id="help">How to play</button><button class="side" id="mute">${store.muted ? "Sound on" : "Sound off"}</button><button class="side" id="quit">Leave the table</button></div><p>Leaving keeps your place at the start of this rack.</p></div>`, true, {
    on: () => { paused = false; hide(); }, help: () => help(pause),
    mute: () => { store.muted = !store.muted; sound.mute(store.muted); save(); pause(); }, quit: title,
  });
}

function begin(r: Run) { run = structuredClone(r); posed = []; stage.clearBalls(); stage.showTable(true); rack(); }
function rack() {
  // Saved as the rack begins, so leaving mid-rack returns to its first shot.
  store.run = structuredClone(run); store.best = Math.max(store.best, run.rack + 1); save();
  shop = null; hide(); fx.clear(); stage.clearBalls();
  sim = Sim.start(run, onEvent); endTimer = 0; speed = 1; acc = 0;
  stage.setTable(roomOf(run.rack), sim.obstacles);
  sound.heat = roomOf(run.rack) + (run.rack % 4 === 3 ? 1 : 0);
  hud.hidden = false; refresh();
  const boss = sim.enemies.find(isBoss);
  fx.pop(10, 5, boss ? ENEMIES[boss.kind as EnemyKind].name : run.rack % 4 === 0 ? ROOMS[roomOf(run.rack)] : `Rack ${run.rack + 1}`, "#fff3d8", Math.min(84, innerWidth / 8));
  if (first("drag")) hint("Drag back anywhere and let go to shoot."); else introduce();
}
function introduce() {
  if (!sim) return;
  const fresh = sim.enemies.find(b => b.kind !== "imp" && !store.seen.includes(b.kind));
  if (!fresh) return;
  first(fresh.kind);
  const e = ENEMIES[fresh.kind as EnemyKind]; hint(`${e.name}. ${e.blurb}`);
}

function bar() {
  const s = shop!, full = run.soul >= run.maxSoul;
  const card = (c: CharmId | null, i: number) => c ? `<button class="card" id="c${i}" ${run.chips < priceOf(run, c) ? "disabled" : ""}>${icon(c)}<h3>${CHARMS[c].name}</h3><p>${CHARMS[c].text}</p><b>${priceOf(run, c)} chips</b></button>` : `<div class="card sold">Sold</div>`;
  const next = RACKS[run.rack + 1].enemies.find(k => ENEMIES[k].boss);
  show(`<div class="panel"><header><div><h2>The bar</h2><p>${next ? `${ENEMIES[next].name} is up next.` : "Something for the next rack?"}</p></div><div class="purse">${run.chips} chips</div></header>
    <div class="cards">${s.offers.map(card).join("")}</div>
    <div class="bar"><div class="row"><button class="side" id="drink" ${full || run.chips < drinkCost(s) ? "disabled" : ""}>${full ? "Soul is full" : `Drink: heal 1 soul (${drinkCost(s)})`}</button><button class="side" id="again" ${run.chips < rerollCost(s) ? "disabled" : ""}>New stock (${rerollCost(s)})</button></div><button class="go" id="next">Rack ${run.rack + 2}</button></div></div>`, true, {
    ...Object.fromEntries(s.offers.flatMap((c, i) => c ? [[`c${i}`, () => { buy(run, s, i); sound.buy(); refresh(); bar(); }]] : [])),
    drink: () => { drink(run, s); sound.heal(); refresh(); bar(); }, again: () => { reroll(run, s); bar(); },
    next: () => { run.rack++; rack(); },
  });
}
/** Puts the finished run on the high scores and returns its place from 0, or -1 if it missed the list. */
function record(won: boolean) {
  if (!run.earned) return -1;
  const s: Score = { chips: run.earned, rack: run.rack + 1, heat: run.heat, won, at: Date.now() };
  store.scores = [...store.scores, s].sort((a, b) => b.chips - a.chips).slice(0, 5);
  return store.scores.indexOf(s);
}
function over(won: boolean) {
  const place = record(won);
  store.run = null; if (won) { store.wins++; store.heat = Math.min(5, Math.max(store.heat, run.heat + 1)); } save();
  hud.hidden = true; hint(null); $("charms").innerHTML = "";
  result(won, place);
}
function result(won: boolean, place: number) {
  const ranked = place === 0 ? " New high score!" : place > 0 ? ` Number ${place + 1} on your high scores.` : "";
  const stat = (n: number | string, t: string) => `<div><b>${n}</b>${t}</div>`;
  show(`<div class="panel"><header><div><h2>${won ? "You beat the Devil" : "He keeps your soul"}</h2><p>${won ? `The table is yours. He wants a rematch at heat ${store.heat}: more balls, tougher bosses.` : `You fell on rack ${run.rack + 1} of ${RACKS.length}. Your best is rack ${store.best}.`}${ranked}</p></div></header>
    <div class="stats">${stat(run.shots, "shots taken")}${stat(run.sunk, "balls sunk")}${stat(run.earned, "chips earned")}${stat(run.bestShot, "chips in one shot")}</div>
    <div class="bar"><button class="go" id="play">Rack them up</button><div class="row">${store.scores.length ? `<button class="plain" id="scores">High scores</button>` : ""}<button class="plain" id="home">Title screen</button></div></div></div>`, true, {
    ...(store.scores.length ? { scores: () => scores(() => result(won, place), place) } : {}),
    play: () => begin(newRun(Math.floor(Math.random() * 1e9), store.heat)), home: title,
  });
}

// ---- HUD ----
function hint(t: string | null) { hintBox.hidden = !t; if (t) hintBox.textContent = t; }
function refresh() {
  const balls = Array.from({ length: run.maxSoul }, (_, i) => `<i class="${i < run.soul ? "" : "gone"}"></i>`).join("");
  $("soul").innerHTML = `<p>Soul <b>${Math.max(0, run.soul)}</b></p><div>${balls}</div>`;
  $("soul").classList.toggle("low", run.soul <= 2);
  $("soul").setAttribute("aria-label", `${run.soul} of ${run.maxSoul} soul`);
  $("chips").textContent = `${run.chips} chips`;
  const boss = sim?.enemies.find(isBoss), box = $("boss"), label = $("where").querySelector("b")!;
  label.textContent = boss ? "" : `Rack ${run.rack + 1} of ${RACKS.length}`;
  box.hidden = !boss;
  if (boss) { (box.querySelector("i") as HTMLElement).style.transform = `scaleX(${boss.hp / boss.max})`; box.querySelector("span")!.textContent = `${ENEMIES[boss.kind as EnemyKind].name} ${Math.max(0, boss.hp)}`; }
  const strip = $("charms");
  if (strip.childElementCount !== run.charms.length || !run.charms.length) {
    strip.innerHTML = run.charms.map((c, i) => `<button data-i="${i}" aria-label="${CHARMS[c].name}">${icon(c)}</button>`).join("");
    strip.querySelectorAll("button").forEach(b => {
      const c = CHARMS[run.charms[+b.dataset.i!]], r = () => b.getBoundingClientRect();
      const open = () => tipAt(r().left + 18, r().top - 8, c.name, c.text, "");
      b.onpointerenter = open; b.onclick = open; b.onpointerleave = () => { tip.hidden = true; };
    });
  }
}
function tipAt(x: number, y: number, name: string, text: string, now: string) {
  tip.innerHTML = `<h3>${name}</h3>${text}${now ? `<em>${now}</em>` : ""}`; tip.hidden = false;
  const h = tip.offsetHeight; tip.style.left = `${Math.max(8, Math.min(innerWidth - 268, x - 130))}px`; tip.style.top = `${y - h > 64 ? y - h : Math.min(innerHeight - h - 8, y + 70)}px`;
}

// ---- things that happen on the table ----
function onEvent(e: Ev) {
  const s = sim!;
  switch (e.t) {
    case "shot": sound.shot(e.v / 34); stage.strikeStick(); fx.ring(s.cue.x, s.cue.y, 1, "#8fd0ff", 0.25, 0.12); hint(null); break;
    case "clack": sound.clack(e.v); if (e.v > 6) fx.burst(e.x, e.y, "#fff3d8", Math.min(14, e.v / 2), e.v / 4); if (e.v > 16) { freeze = 0.045; stage.shake = Math.max(stage.shake, 0.16); fx.ring(e.x, e.y, 1.1, "#fff3d8", 0.22, 0.14); } break;
    case "rail": sound.rail(e.v); if (e.v > 10) fx.burst(e.x, e.y, "#ffcf8a", 4, 3); break;
    case "bumper": sound.bumper(); stage.bump(e.i); fx.ring(e.x, e.y, 1.2, "#ff8a3a", 0.28); break;
    case "dmg": fx.pop(e.b.x, e.b.y, e.crit ? `${e.n}!` : String(e.n), e.crit ? "#ffcf5a" : "#ffffff", e.crit ? 46 : 26 + e.n * 3); break;
    case "block": sound.block(); fx.pop(e.b.x, e.b.y, "Blocked", "#e0b050", 28); break;
    case "ko": sound.ko(); fx.gore(e.b); if (isBoss(e.b)) { stage.shake = 1; speed = 0.15; fx.ring(e.b.x, e.b.y, 6, "#ffcf5a", 0.9, 0.5); fx.burst(e.b.x, e.b.y, "#ff7a1a", 80, 14); } break;
    case "sink": if (isEnemy(e.b)) { sound.sink(Math.max(0, s.pots - 1)); fx.burst(e.p.x, e.p.y, "#ff7a2a", 26, 7, 0.1); fx.ring(e.p.x, e.p.y, 1.9, "#ffcf5a", 0.4); stage.shake = Math.max(stage.shake, 0.12); } stage.sink(e.b, e.p); break;
    case "scratch": sound.scratch(); stage.sink(e.b, e.p); fx.pop(e.p.x, e.p.y, e.free ? "Caught by the net" : "Scratch", e.free ? "#8fd0ff" : "#ff5a3a", 42); break;
    case "boom": sound.boom(); stage.shake = Math.max(stage.shake, 0.55); freeze = 0.05; fx.ring(e.x, e.y, e.r, "#ffb03a", 0.45, 0.7); fx.ring(e.x, e.y, e.r * 0.7, "#fff2c0", 0.3, 0.9); fx.burst(e.x, e.y, "#ff7a1a", 44, 12); break;
    case "zap": sound.zap(); fx.bolt(e.x, e.y, e.x2, e.y2); break;
    case "lunge": sound.lunge(); fx.ring(e.b.x, e.b.y, 1.1, "#ff4322", 0.25); break;
    case "spit": sound.spit(); break;
    case "slam": sound.boom(); stage.shake = Math.max(stage.shake, 0.4); fx.ring(e.b.x, e.b.y, e.r, "#c79aff", 0.45, 0.5); break;
    case "mend": sound.heal(); fx.ring(e.b.x, e.b.y, 5, "#7fe0a0", 0.6, 0.15); fx.pop(e.b.x, e.b.y, "Same again", "#7fe0a0", 28); break;
    case "summon": fx.burst(e.b.x, e.b.y, "#ff7a1a", 16, 5, 0.1); fx.ring(e.b.x, e.b.y, 1.1, "#ff7a1a", 0.35); break;
    case "spin": sound.lunge(); fx.ring(10, 5, 9, "#ffcf5a", 0.8, 0.3); fx.pop(e.b.x, e.b.y, "Spin!", "#ffcf5a", 44); break;
    case "split": fx.ring(e.b.x, e.b.y, 1, "#8fd0ff", 0.3); break;
    case "hurt": sound.hurt(); refresh(); $("soul").animate([{ transform: "scale(1.5)" }, { transform: "none" }], 450); fx.pop(e.x, e.y, `-${e.n} soul`, "#ff5a3a", 36, 26); stage.shake = Math.max(stage.shake, 0.35); flash.animate([{ opacity: 1 }, { opacity: 0 }], 450); break;
    case "shield": sound.block(); fx.pop(e.x, e.y, "Coat took it", "#8fd0ff", 32); fx.burst(e.x, e.y, "#8fd0ff", 20); break;
    case "heal": sound.heal(); refresh(); fx.pop(s.cue.alive ? s.cue.x : 10, s.cue.alive ? s.cue.y : 5, `+${e.n} soul`, "#7fe0a0", 34, 30); break;
    case "chips": if (e.label) fx.pop(e.x, e.y, e.label, "#ffcf5a", 34, 24); fx.pop(e.x, e.y, `+${e.n}`, "#ffcf5a", 25, -8); break;
    case "elbow": sound.bumper(); fx.ring(e.x, e.y, 1.4, "#ff4322", 0.3); stage.shake = Math.max(stage.shake, 0.15); break;
    case "again": sound.again(); fx.pop(s.cue.x, s.cue.y, "Go again", "#8fd0ff", 36, 12); if (first("again")) hint("You sank one, so you shoot again before they get a turn."); else hint(null); break;
    case "turn": if (s.enemies.some(isReady) && first("ready")) hint("Red rings strike when your turn ends. Hit one first and it loses its turn."); else introduce(); break;
    case "fireout": fx.burst(e.x, e.y, "#ff8a2a", 8, 4); break;
    case "won": endTimer = isLast() ? 2.2 : 1.1; sound.win(); fx.pop(10, 5, isLast() ? "Eight ball, corner pocket" : "Table cleared", "#ffcf5a", Math.min(76, innerWidth / 9)); break;
    case "lost": endTimer = 1.4; sound.lose(); break;
    case "respawn": case "daze": case "enemies": break;
  }
  if (e.t === "chips" || e.t === "dmg" || e.t === "ko") refresh();
}
const isLast = () => run.rack === RACKS.length - 1;

function finishRack() {
  const s = sim!;
  if (s.phase === "lost") return over(false);
  if (isLast()) return over(true);
  const pay = run.rack % 4 === 3 ? BOSS_PAY : CLEAR_PAY;
  run.chips += pay; run.earned += pay;
  shop = openShop(run); hint(null); refresh(); bar();
}

// ---- aiming ----
let drag: { id: number; x: number; y: number; px: number; py: number } | null = null, hover: Ball | null = null, peek = 0;
const fxCanvas = $<HTMLCanvasElement>("scene");
function pull() {
  if (!drag || !sim || sim.phase !== "aim") return null;
  const dx = drag.x - drag.px, dy = drag.y - drag.py, len = Math.hypot(dx, dy);
  if (len < 14) return null;
  const c = sim.cue, a = stage.project(c.x, c.y, 0.4), k = 40 / len, to = stage.pick(a.x + dx * k, a.y + dy * k);
  const power = Math.min(1, (len - 14) / Math.min(230, Math.min(innerWidth, innerHeight) * 0.36));
  return { angle: Math.atan2(to.y - c.y, to.x - c.x), power: 0.08 + 0.92 * power };
}
function ballAt(x: number, y: number) {
  if (!sim) return null;
  for (const b of sim.enemies) { const p = stage.project(b.x, b.y, b.r), q = stage.project(b.x + b.r, b.y, b.r); if (Math.hypot(p.x - x, p.y - y) < Math.max(18, Math.hypot(q.x - p.x, q.y - p.y) * 1.3)) return b; }
  return null;
}
const look = (b: Ball | null) => {
  hover = b;
  if (!b) { tip.hidden = true; return; }
  const e = ENEMIES[b.kind as EnemyKind], p = stage.project(b.x, b.y, b.r);
  tipAt(p.x, p.y - 34, e.name, e.blurb, b.dazed ? "Dazed. It will miss its turn." : isReady(b) ? "Strikes at the end of your turn." : `Strikes in ${b.count} turns.`);
};
fxCanvas.addEventListener("pointerdown", e => {
  sound.start();
  if (!sim || paused || shop || e.button !== 0 || !stage.settled) return;
  if (sim.canElbow) { const p = stage.pick(e.clientX, e.clientY); sim.elbow(p.x, p.y); return; }
  look(null);
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY };
  fxCanvas.setPointerCapture(e.pointerId);
});
fxCanvas.addEventListener("pointermove", e => {
  if (drag && e.pointerId === drag.id) { drag.px = e.clientX; drag.py = e.clientY; return; }
  if (!drag && e.pointerType === "mouse" && sim?.phase === "aim") look(ballAt(e.clientX, e.clientY));
});
fxCanvas.addEventListener("pointerup", e => {
  if (!drag || e.pointerId !== drag.id) return;
  const p = pull(), tapped = Math.hypot(drag.px - drag.x, drag.py - drag.y) < 14; drag = null;
  if (p) sim!.shoot(p.angle, p.power);
  else if (tapped && e.pointerType !== "mouse") { look(ballAt(e.clientX, e.clientY)); peek = 3.5; }
});
fxCanvas.addEventListener("pointercancel", () => { drag = null; });
addEventListener("contextmenu", e => { e.preventDefault(); drag = null; });
addEventListener("keydown", e => {
  if (e.key !== "Escape" || !sim || shop || endTimer) return;
  if (drag) { drag = null; return; }
  if (paused) { paused = false; hide(); } else pause();
});
$("menu").onclick = () => { if (!endTimer && !shop) pause(); };

// ---- the loop ----
function resize() { stage.resize(innerWidth, innerHeight); fx.resize(innerWidth, innerHeight); if (posed.length) { posed = pose(); stage.clearBalls(); } }
addEventListener("resize", resize);

function tick(dt: number) {
  if (sim && !paused && !shop) {
    speed = Math.min(1, speed + dt * 0.55);
    if (freeze > 0) freeze -= dt; else acc += dt * speed;
    while (acc >= STEP) { acc -= STEP; sim.step(); }
    if (peek > 0) { peek -= dt; if (peek <= 0) look(null); }
    if (endTimer > 0) { endTimer -= dt; if (endTimer <= 0) { endTimer = 0; finishRack(); } }
  }
  const small = innerHeight < 480, top = small ? 48 : 62, bottom = small ? 44 : 54;
  stage.frame(dt, top, bottom);
  stage.sync(sim ? sim.balls : posed, dt);
  const p = pull();
  stage.aimStick(p && sim ? sim.cue : null, p?.angle ?? 0, p?.power ?? 0);
  if (p) tip.hidden = true;
  fx.frame(dt, sim, p && sim ? { a: sim.predict(p.angle, p.power), ...p } : null, hover);
}
let last = performance.now();
function loop(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!(window as unknown as { __held?: boolean }).__held) { tick(dt); stage.render(); }
  requestAnimationFrame(loop);
}
// Used by the play-test script to step the clock by hand.
Object.assign(window, { __game: { get sim() { return sim; }, get run() { return run; }, get shop() { return shop; }, tick, render: () => stage.render(), stage, begin, over } });

await document.fonts.load('800 40px "Grenze Gotisch"', "Old Scratch 8");
await document.fonts.load("500 18px Grenze", "abc");
resize(); title(); requestAnimationFrame(loop);
