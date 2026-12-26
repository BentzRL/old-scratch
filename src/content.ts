// Everything that is data: who is on the table, what the charms do, what each rack holds.

export type EnemyKind =
  | "imp" | "spitter" | "keg" | "lump" | "bouncer" | "tender" | "twin"
  | "landlord" | "croupier" | "scratch";
export type Kind = EnemyKind | "cue" | "spare";

export interface EnemySpec {
  name: string; hp: number; r: number; m: number;
  /** Acts once every this many enemy turns. */
  every: number;
  boss?: true;
  blurb: string;
}

export const ENEMIES: Record<EnemyKind, EnemySpec> = {
  imp:      { name: "Imp",         hp: 3, r: 0.42, m: 1,   every: 2, blurb: "Throws itself at you." },
  spitter:  { name: "Spitter",     hp: 3, r: 0.42, m: 1,   every: 2, blurb: "Spits fire at you. Keep another ball in the way and that one burns instead." },
  keg:      { name: "Powder Keg",  hp: 1, r: 0.42, m: 1,   every: 3, blurb: "Blows up when hit, or when its fuse runs out. Hurts everything nearby, you included." },
  lump:     { name: "Lump",        hp: 6, r: 0.6,  m: 2.4, every: 3, blurb: "Heavy. Slams the table and hurts you if you are inside its circle." },
  bouncer:  { name: "Bouncer",     hp: 4, r: 0.46, m: 1.3, every: 2, blurb: "Hits on his shield do nothing. Come off a cushion and get behind him." },
  tender:   { name: "Bartender",   hp: 3, r: 0.42, m: 1,   every: 2, blurb: "Patches up every other ball by 1. Get rid of this one early." },
  twin:     { name: "Twin",        hp: 3, r: 0.46, m: 1.1, every: 2, blurb: "Knock it out and it splits into two imps. Sink it and it goes down whole." },
  landlord: { name: "The Landlord", hp: 12, r: 0.8, m: 3.6, every: 2, boss: true, blurb: "Charges you, then calls in more imps. Sinking him deals 5." },
  croupier: { name: "The Croupier", hp: 28, r: 0.72, m: 2.8, every: 2, boss: true, blurb: "Deals fire in eight directions, then spins the whole table. Sinking him deals 5." },
  scratch:  { name: "Old Scratch", hp: 60, r: 0.8, m: 3.2, every: 2, boss: true, blurb: "The eight ball, and the owner. Below half health he moves every turn. Sinking him deals 5." },
};

export type CharmId =
  | "brass" | "break" | "bank" | "rubber" | "powder" | "spare" | "wax" | "static"
  | "cork" | "dice" | "magnet" | "net" | "iron" | "coat" | "tips" | "domino"
  | "barbed" | "chill" | "fireproof" | "volatile" | "elbow" | "eye" | "cigarette" | "wind";

export interface Charm { name: string; price: number; text: string }

export const CHARMS: Record<CharmId, Charm> = {
  brass:     { name: "Brass Tip",       price: 19, text: "Your hits deal 1 more damage." },
  break:     { name: "Big Break",       price: 9,  text: "Your first shot on every rack deals 2 more damage." },
  bank:      { name: "Bank Job",        price: 11,  text: "Each cushion you touch adds 1 damage to your next hit, up to 3." },
  rubber:    { name: "Rubber Rails",    price: 9,  text: "You speed up off cushions instead of slowing down." },
  powder:    { name: "Powder Pockets",  price: 14, text: "Sinking a ball blasts everything near that pocket for 2." },
  spare:     { name: "Spare Cue",       price: 18, text: "Your first hit each shot splits off a second cue ball." },
  wax:       { name: "Burning Wax",     price: 12,  text: "You leave a trail of fire. Balls that cross it take 1 damage." },
  static:    { name: "Bad Wiring",      price: 16, text: "Each hit zaps the nearest other ball for 1." },
  cork:      { name: "Red Cork",        price: 12,  text: "Sink 2 or more balls in one shot to win back 1 soul." },
  dice:      { name: "Loaded Dice",     price: 11,  text: "One hit in four deals triple damage." },
  magnet:    { name: "Greedy Pockets",  price: 15, text: "Pockets pull in nearby balls. Never you." },
  net:       { name: "Safety Net",      price: 8,  text: "Your first scratch on every rack costs nothing." },
  iron:      { name: "Iron Heart",      price: 9,  text: "You weigh twice as much and plough through the pack." },
  coat:      { name: "Thick Coat",      price: 14, text: "Start every rack with a shield that soaks up one hit." },
  tips:      { name: "Tip Jar",         price: 8,  text: "Earn half as many chips again." },
  domino:    { name: "Dominoes",        price: 12,  text: "Balls you knock into each other deal 1 more damage." },
  barbed:    { name: "Barbed Cushions", price: 14, text: "Balls that slam into a cushion take 1 damage." },
  chill:     { name: "Cold Chalk",      price: 11,  text: "Balls you hit miss two turns instead of one." },
  fireproof: { name: "Fireproof",       price: 9,  text: "Explosions never hurt you, and they reach further." },
  volatile:  { name: "Short Fuse",      price: 16, text: "Balls you knock out explode for 1." },
  elbow:     { name: "Devil's Elbow",   price: 15, text: "Once per shot, tap while rolling to fling yourself that way." },
  eye:       { name: "Sharp Eye",       price: 7,  text: "Your aiming line reaches much further." },
  cigarette: { name: "Last Cigarette",  price: 11,  text: "Hits deal 2 more damage. Lose 2 maximum soul." },
  wind:      { name: "Second Wind",     price: 12,  text: "Gain 2 maximum soul and heal 2." },
};
export const CHARM_IDS = Object.keys(CHARMS) as CharmId[];

export interface Obstacle { type: "bumper" | "beer" | "hole"; x: number; y: number; r: number }
export interface RackSpec { enemies: EnemyKind[]; layout: "triangle" | "scatter"; obstacles: Obstacle[] }

const B = (x: number, y: number): Obstacle => ({ type: "bumper", x, y, r: 0.5 });
const P = (x: number, y: number, r = 1.4): Obstacle => ({ type: "beer", x, y, r });
const O = (x: number, y: number): Obstacle => ({ type: "hole", x, y, r: 0.62 });

export const RACKS: RackSpec[] = [
  { layout: "triangle", enemies: ["imp", "imp", "imp"], obstacles: [] },
  { layout: "scatter",  enemies: ["imp", "imp", "imp", "keg"], obstacles: [] },
  { layout: "scatter",  enemies: ["imp", "imp", "spitter", "spitter", "keg"], obstacles: [P(10, 5)] },
  { layout: "scatter",  enemies: ["landlord", "imp", "imp"], obstacles: [] },
  { layout: "triangle", enemies: ["imp", "imp", "bouncer", "spitter", "keg", "imp"], obstacles: [B(10, 2.5), B(10, 7.5)] },
  { layout: "scatter",  enemies: ["lump", "twin", "twin", "imp", "tender"], obstacles: [O(10, 5)] },
  { layout: "scatter",  enemies: ["spitter", "spitter", "bouncer", "keg", "keg", "twin"], obstacles: [B(7.5, 5), P(13, 2.6), P(13, 7.4)] },
  { layout: "scatter",  enemies: ["croupier", "spitter", "spitter", "keg", "imp"], obstacles: [B(6, 2.5), B(6, 7.5)] },
  { layout: "scatter",  enemies: ["lump", "tender", "twin", "twin", "spitter", "spitter", "spitter"], obstacles: [O(7, 5), O(13, 5)] },
  { layout: "triangle", enemies: ["bouncer", "spitter", "bouncer", "lump", "tender", "lump", "spitter", "twin"], obstacles: [B(8, 5), B(11, 2), B(11, 8)] },
  { layout: "scatter",  enemies: ["lump", "lump", "twin", "twin", "tender", "spitter", "spitter", "bouncer", "keg", "keg", "imp"], obstacles: [O(10, 5), B(6.5, 2.2), B(6.5, 7.8)] },
  { layout: "scatter",  enemies: ["scratch", "spitter", "spitter", "twin", "tender"], obstacles: [B(10, 2.2), B(10, 7.8)] },
];

export const ROOMS = ["The Taproom", "The Cellar", "The Furnace"];
export const roomOf = (rack: number) => Math.floor(rack / 4);
