// Comprueba con Pokémon Esmeralda la partida guardada de la GBA, con el motor de la app, el núcleo y el disco de verdad: se
// guarda dentro del juego, se cierra, se vuelve a abrir y sigue donde estaba, con su copia de seguridad. Entre medias, a la
// partida se le añaden 16 bytes, como hacen los emuladores que guardan ahí la hora del reloj: tienen que seguir igual.
// Uso (desde la raíz): pnpm --filter @ss-link/tools gba-save -- <rom> <carpeta-salida>
// Empieza una partida nueva: no usa ninguna tuya. Cada vez que se abre el juego es un proceso (ADR 0005).
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { answer, inOwnProcess, LOOP, openEmerald, PLACE, saveName } from './game';

const EXTRA = Uint8Array.from({ length: 16 }, (_, i) => 0xa0 + i);
/** La primera vez que se abre, la segunda y la tercera. */
const VISITS = ['nueva', 'otra-vez', 'final'] as const;
type Visit = (typeof VISITS)[number];

const from = process.env.INIT_CWD ?? process.cwd();
const [romArg, outArg, visit, dataArg, loopArg] = process.argv.slice(2).filter((a) => a !== '--');
if (!outArg) {
  console.error('Uso: pnpm --filter @ss-link/tools gba-save -- <rom> <carpeta-salida>');
  process.exit(1);
}
const [romPath, outDir] = [resolve(from, romArg), resolve(from, outArg)];

/** `mapLoop`: la rutina del mapa, para saber que ya se está en él. La dice la primera vez. */
async function open(data: string, visit: Visit, mapLoop: string): Promise<void> {
  const game = await openEmerald(romPath, data, outDir);
  try {
    if (visit === 'nueva') await game.newGame();
    else await game.resume(mapLoop);
    const opened = game.bytes(PLACE);
    if (visit === 'otra-vez') {
      // Para guardar en otra casilla. El primer toque puede que solo lo gire.
      await game.press('UP', 60);
      await game.run(24, ['UP']);
      await game.run(60);
    }
    if (visit !== 'final') await game.save(visit);
    game.shoot(visit);
    answer([opened, game.bytes(PLACE), game.bytes(LOOP)]);
  } catch (err) {
    game.shoot(`parado-${visit}`);
    throw new Error(`${visit}: ${(err as Error).message}. Mira parado-${visit}.png`, { cause: err });
  }
  await game.host.stop();
}

let failed = false;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'OK   ' : 'FALLO'} ${what}`);
  failed ||= !ok;
};

function all(data: string): void {
  const sav = join(data, 'saves', `${saveName(romPath)}.sav`);
  const read = (path: string) => (existsSync(path) ? readFileSync(path) : Buffer.alloc(0));
  /** Dónde aparece el jugador, dónde queda y la rutina del mapa. */
  const play = (visit: Visit, mapLoop = '') =>
    inOwnProcess<[opened: string, closed: string, mapLoop: string]>(__filename, romPath, outDir, visit, data, mapLoop);

  const [, left, mapLoop] = play('nueva');
  const first = read(sav);
  check(first.length === 0x2_0000, `la partida nueva mide 128 KB (${first.length} bytes)`);

  appendFileSync(sav, EXTRA);
  const given = read(sav);
  const [back, moved] = play('otra-vez', mapLoop);
  check(back === left, `se sigue donde se guardó (${left}; ahora, ${back})`);
  check(moved !== left, `el jugador anda antes de volver a guardar (${moved})`);
  const second = read(sav);
  check(second.length === given.length && !second.subarray(0, first.length).equals(first), `lo guardado después está en el disco (${second.length} bytes)`);
  check(second.subarray(first.length).equals(EXTRA), 'los 16 bytes de más siguen igual');
  check(read(`${sav}.bak`).equals(given), 'la copia de seguridad es la partida de antes, entera');

  const [last] = play('final', mapLoop);
  check(last === moved, `se sigue donde se guardó la segunda vez (${last})`);
  check(read(sav).equals(second), 'abrir y cerrar sin guardar no cambia la partida');
}

async function main(): Promise<void> {
  mkdirSync(outDir, { recursive: true });
  if (VISITS.includes(visit as Visit)) return open(dataArg, visit as Visit, loopArg);
  const data = mkdtempSync(join(tmpdir(), 'sslink-gba-save-'));
  try {
    all(data);
  } finally {
    rmSync(data, { recursive: true, force: true, maxRetries: 5 });
  }
}

main()
  .catch((err) => {
    console.error(err);
    failed = true;
  })
  .finally(() => process.exit(failed ? 1 : 0));
