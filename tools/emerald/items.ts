// Los objetos del mapa de Pokémon Esmeralda (`MAP_ITEMS`), cogiéndolos: en la Ruta 104, que los tiene de todas las clases, coge
// uno del suelo, uno oculto, un regalo y una baya, y mira que el motor dé por cogido ese y ninguno más. Después guarda, reabre
// la partida y mira que siga igual. Va en su proceso, desde la `hierba.sav` de `cli.ts`.
import { GAME_TEXT, MAP_ITEMS, type MapItem, type MapItemKind } from '@ss-link/family-pokemon';
import { isUnavailable } from '@ss-link/core';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { check, ready } from './game';
import type { Tile } from './player';
import { openSave } from './travel';

const [ROUTE_102, ROUTE_104] = [0x0011, 0x0013];
const KINDS: readonly MapItemKind[] = ['ball', 'hidden', 'gift', 'berry'];
const SIDES = [
  ['UP', 0, 1],
  ['DOWN', 0, -1],
  ['LEFT', 1, 0],
  ['RIGHT', -1, 0],
] as const;
const keyOf = ({ kind, item, x, y }: MapItem) => `${kind} ${item} ${x},${y}`;

async function take(romPath: string, outDir: string): Promise<void> {
  const { game, player, arrive, restart, go } = await openSave(romPath, outDir, 'hierba.sav');
  const cap = game.capability(MAP_ITEMS);
  const names = await game.capability(GAME_TEXT).names('item');
  /** Los del motor, cuando ya ha leído la ROM. */
  const items = async (): Promise<MapItem[]> => {
    for (let i = 0; i < 200 && isUnavailable(cap.here()); i++) await new Promise((done) => setTimeout(done, 10));
    return ready(cap.here());
  };
  const taken = async () => (await items()).filter((i) => i.taken).map(keyOf);
  let doing = 'empezar';
  try {
    arrive(ROUTE_102);
    player.knowField();
    go(ROUTE_104);
    const all = await items();
    const before = await taken();
    check(`cogidos al empezar: ${before.join('; ')}`, !before.length);
    const mine: string[] = [];
    for (const kind of KINDS) {
      doing = kind;
      const { walkable } = player.ground();
      const busy = player.people();
      const free = (t: Tile) => walkable(t) && !busy.some((p) => p.x === t.x && p.y === t.y);
      const spot = all
        .filter((i) => i.kind === kind && i.x !== null)
        .flatMap((item) => {
          const side = SIDES.find(([, x, y]) => free({ x: item.x! + x, y: item.y! + y }));
          return side ? [{ item, look: side[0], from: { x: item.x! + side[1], y: item.y! + side[2] } }] : [];
        })[0];
      if (!spot) throw new Error('No hay ninguno al que llegar');
      go(ROUTE_104, spot.from);
      // Al aparecer mira hacia abajo: pulsar hacia donde ya se mira es andar.
      if (spot.look !== 'DOWN') player.run(4, spot.look);
      player.run(16);
      game.shot(`objetos-${kind}-antes`);
      const has = () => ready(cap.here()).some((i) => i.taken && keyOf(i) === keyOf(spot.item));
      player.until('cogerlo', has, ['A'], 3_000);
      game.shot(`objetos-${kind}`);
      player.talk(20);
      mine.push(keyOf(spot.item));
      const now = await taken();
      check(`cogidos: ${now.join('; ')}, y no ${mine.join('; ')}`, now.length === mine.length && mine.every((m) => now.includes(m)));
      console.log(`${kind}: ${names?.[spot.item.item]} ×${spot.item.count} en ${spot.item.x},${spot.item.y}`);
    }
    doing = 'reabrir';
    restart(ROUTE_104);
    writeFileSync(join(outDir, 'objetos.sav'), game.emu.saveRam()!);
    const after = await taken();
    check(`al reabrir, cogidos: ${after.join('; ')}, y no ${mine.join('; ')}`, after.length === mine.length && mine.every((m) => after.includes(m)));
    console.log(`Al reabrir siguen cogidos, de ${all.length} (${player.frames} fotogramas)`);
  } catch (err) {
    game.shot('parado-objetos');
    throw new Error(`objetos, ${doing}: ${(err as Error).message}. Mira parado-objetos.png`, { cause: err });
  }
}

/** En otro proceso: cada uno solo puede abrir el juego una vez. `outDir` tiene ya `hierba.sav`. */
export async function checkItems(romPath: string, outDir: string): Promise<void> {
  const child = spawn(process.execPath, [...process.execArgv, __filename, romPath, outDir], { stdio: 'inherit' });
  check('los objetos', (await new Promise((done) => child.on('close', done))) === 0);
}

if (require.main === module) {
  const [romPath, outDir] = process.argv.slice(2);
  take(romPath, outDir).then(
    () => process.exit(0),
    (err: Error) => {
      console.error(err.message);
      process.exit(1);
    },
  );
}
