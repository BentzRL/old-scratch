# Old Scratch
Billiards roguelite. You are the cue ball on the Devil's table. One self-contained page, no server.

`index.html` is the built game. Edit `src/`, never `index.html`, then rebuild.

- `npm install`, then `npm run build` checks types and writes `index.html`.
- `src/sim.ts` is all the rules and physics, with no drawing. `src/content.ts` is all the tuning: enemies, charms, racks. `src/shop.ts` is the economy.
- `src/stage.ts` 3D view, `src/fx.ts` flat effects, `src/faces.ts` ball art, `src/audio.ts` sound, `src/main.ts` screens and input.
- `sh tests/balance.sh` plays hundreds of simulated runs at four skill levels. `node tests/run.mjs 1` plays a full run through the real page. `tests/shots.mjs` and `tests/screens.mjs` save pictures.

Built with three.js (MIT) and the Grenze and Grenze Gotisch typefaces (SIL Open Font Licence).
