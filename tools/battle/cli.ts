// Comprueba con un HeartGold o SoulSilver real lo que lee `BATTLE` (ADR 0024) en un combate de entrenador: el sabio Nico
// de la Torre Bellsprout, con tres Pokémon. Mira que sea de entrenador, con un bando, su nombre, su equipo entero y el
// primero en el campo; y que, al caer ese, el campo pase al segundo. Usa el jugador de `tools/duo-battle`, sin retener el
// combate: el juego pelea como siempre. Nunca se escribe en el .sav.
// Uso (desde la raíz): pnpm --filter @ss-link/tools battle -- <rom> <copia.sav>
import { isUnavailable, type Unavailable } from '@ss-link/core';
import type { BattleSide, PartyMon } from '@ss-link/family-pokemon';
import { resolve } from 'node:path';
import { describeBattle } from '../headless/report';
import { Player } from '../duo-battle/remote';

type Battle = { kind: 'wild' | 'trainer'; foes: BattleSide[]; source: 'engine' | 'scan' } | Unavailable;

const from = process.env.INIT_CWD ?? process.cwd();
const [rom, sav] = process.argv
  .slice(2)
  .filter((a) => a !== '--')
  .map((a) => resolve(from, a));
if (!sav) {
  console.error('Uso: pnpm --filter @ss-link/tools battle -- <rom> <copia.sav>');
  process.exit(1);
}

/** Un entrenador de la Torre Bellsprout con tres Pokémon, y dónde ponerse para que rete. */
const SAGE = { trainer: 51, map: 155, x: 20, y: 17 };
let failed = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'bien' : 'MAL '}  ${what}`);
  if (!ok) failed++;
};

async function main() {
  const p = new Player('A', rom, sav);
  console.log(`juego: ${await p.label}`);
  await p.boot();
  const battle = () => p.ask<Battle>({ op: 'battle' });
  check(isUnavailable(await battle()), 'fuera de combate no hay combate');
  await p.ask({ op: 'unbeat', trainers: [SAGE.trainer] });
  await p.ask({ op: 'travel', map: SAGE.map, x: SAGE.x, y: SAGE.y, facing: 0 });
  await p.ask({ op: 'run', frames: 420 });
  for (let i = 0; i < 4; i++) await p.ask({ op: 'run', frames: 16, keys: ['UP'] });
  let start: Battle = await battle();
  for (let i = 0; i < 200 && isUnavailable(start); i++) {
    await p.ask({ op: 'run', frames: 6, keys: ['A'] });
    await p.ask({ op: 'run', frames: 16 });
    start = await battle();
  }
  console.log(`al empezar: ${describeBattle(start)}`);
  if (isUnavailable(start)) return check(false, 'empieza el combate contra el sabio');
  const side = start.foes[0];
  check(start.kind === 'trainer', 'es un combate de entrenador');
  check(start.foes.length === 1, 'con un solo bando rival');
  check(side?.trainer !== null && side?.trainer !== undefined, `con el nombre del entrenador (${side?.trainer})`);
  check(side?.mons.length === 3, 'con su equipo entero (3)');
  check(JSON.stringify(side?.active) === '[0]', 'con el primero en el campo');
  // Pulsa A (el primer movimiento) hasta que el primero caiga, y B para no cambiar el propio cuando lo pregunte el juego.
  // Los PP de tu primer Pokémon según `PARTY` (lo que enseña «Tu equipo»): ¿bajan en pleno combate o al acabar?
  const pp = async () => {
    const own = await p.ask<{ mons: PartyMon[] } | Unavailable>({ op: 'party' });
    return isUnavailable(own) ? '?' : own.mons[0].moves.map((m) => m.pp).join('/');
  };
  const ppBefore = await pp();
  // Cuenta las lecturas sin combate en pleno combate: el juego descifra cada Pokémon en su sitio mientras lo usa.
  let now: Battle = start;
  let reads = 0;
  let lost = 0;
  const step = async (key: string) => {
    await p.ask({ op: 'run', frames: 8, keys: [key] });
    await p.ask({ op: 'run', frames: 8 });
    now = await battle();
    reads++;
    if (isUnavailable(now)) lost++;
  };
  const fallen = (b: Battle) => !isUnavailable(b) && b.foes[0].mons[0].hp === 0;
  const second = (b: Battle) => !isUnavailable(b) && JSON.stringify(b.foes[0].active) === '[1]';
  for (let i = 0; i < 400 && !fallen(now); i++) await step('A');
  for (let i = 0; i < 240 && !second(now); i++) await step(i % 4 === 3 ? 'A' : 'B');
  console.log(`tras caer el primero: ${describeBattle(now)}`);
  console.log(`lecturas en pleno combate: ${reads}, sin combate: ${lost}`);
  console.log(`PP de tu primer Pokémon según PARTY: al empezar ${ppBefore}, en pleno combate ${await pp()}`);
  check(lost <= reads / 10, 'casi ninguna lectura se pierde en pleno combate');
  check(!isUnavailable(now) && now.foes[0].mons[0].hp === 0, 'el primero del rival cae');
  check(!isUnavailable(now) && JSON.stringify(now.foes[0].active) === '[1]', 'y el campo pasa al segundo');
}

main()
  .then(() => {
    console.log(failed ? `${failed} comprobaciones mal` : 'todo bien');
    process.exit(failed ? 1 : 0);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
