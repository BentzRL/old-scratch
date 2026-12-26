// What the bar sells between racks.
import { CHARMS, CHARM_IDS, CharmId, roomOf } from "./content";
import { Run } from "./sim";

export interface Shop { offers: (CharmId | null)[]; rerolls: number; drinks: number }
export const CLEAR_PAY = 6, BOSS_PAY = 10;

export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const deal = (run: Run, rerolls: number): CharmId[] => {
  const rnd = mulberry(run.seed * 31 + run.rack * 977 + rerolls * 13 + 5);
  const pool = CHARM_IDS.filter(c => !run.charms.includes(c));
  const out: CharmId[] = [];
  while (out.length < 3 && pool.length) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  return out;
};
export const openShop = (run: Run): Shop => ({ offers: deal(run, 0), rerolls: 0, drinks: 0 });
export const priceOf = (run: Run, id: CharmId) => CHARMS[id].price + roomOf(run.rack) * 3;
export const rerollCost = (s: Shop) => 2 + s.rerolls * 2;
export const drinkCost = (s: Shop) => 4 + s.drinks * 2;

const spend = (run: Run, n: number) => {
  if (run.chips < n) throw new Error(`Needs ${n} chips, has ${run.chips}`);
  run.chips -= n;
};
export function buy(run: Run, s: Shop, i: number) {
  const id = s.offers[i];
  if (!id) throw new Error("That charm is already sold");
  spend(run, priceOf(run, id));
  run.charms.push(id);
  s.offers[i] = null;
  if (id === "cigarette") { run.maxSoul = Math.max(1, run.maxSoul - 2); run.soul = Math.min(run.soul, run.maxSoul); }
  if (id === "wind") { run.maxSoul += 2; run.soul += 2; }
}
export function reroll(run: Run, s: Shop) { spend(run, rerollCost(s)); s.rerolls++; s.offers = deal(run, s.rerolls); }
export function drink(run: Run, s: Shop) {
  if (run.soul >= run.maxSoul) throw new Error("Already at full soul");
  spend(run, drinkCost(s)); s.drinks++; run.soul++;
}
