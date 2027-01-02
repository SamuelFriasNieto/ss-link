// Juega Pokémon Esmeralda desde una partida nueva hasta la Ruta 102, sin ventana y solo, y comprueba lo que lee el motor: el
// equipo y la Pokédex (que esté Torchic) y la posición, contra la memoria del juego y sin saltos en ningún fotograma. También,
// que los datos con los que se confirma una ROM modificada (`usedAt`) son los de esta. Por el camino deja
// tres partidas de prueba: `inicial.sav` (recién elegido el inicial), `hierba.sav` y `entrenador.sav` (sin que la haya visto).
// Con la última comprueba después los combates (`battle.ts`) y la experiencia (`exp.ts`); con `hierba.sav`, el texto instantáneo (`text.ts`), los salvajes (`wild.ts`), los objetos (`items.ts`), las ayudas (`care.ts`), la historia (`story.ts`) y la revancha (`rematch.ts`), y con la primera, los amigos en el mapa
// (`../overworld/gba.ts`).
// Con `camino`, solo esas tres partidas. Lo demás,
// en dos partes, que juegan cada una el camino, para que `pnpm ready` las corra a la vez: `historia` son la historia y la revancha, y
// `equipo`, lo demás. Sin decirla, todo.
// Uso (desde la raíz): pnpm --filter @ss-link/tools emerald -- <rom> <carpeta-salida> [equipo|historia|camino]
// Las capturas `ficha-*.png` son para comparar a ojo lo que se imprime con lo que enseña el juego.
import { isUnavailable } from '@ss-link/core';
import { type GameNames, natureInfo, PARTY, type PartyMon, GAME_TEXT, LEARNSETS, POKEDEX, POSITION, speciesName, SPRITES } from '@ss-link/family-pokemon';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { overworldGba } from '../overworld/gba';
import { plugins } from '../../apps/desktop/src/plugins';
import { checkBattles } from './battle';
import { checkCare } from './care';
import { check, openGame, ready } from './game';
import { checkExp } from './exp';
import { checkItems } from './items';
import { Player } from './player';
import { checkRematch } from './rematch';
import { checkIcons, checkRom } from './rom';
import { checkStory } from './story';
import { checkText } from './text';
import { checkWild } from './wild';

/** Los mapas del camino, por su grupo y su número. */
const MAP = {
  town: 0x0009,
  oldale: 0x000a,
  route101: 0x0010,
  route102: 0x0011,
  route103: 0x0012,
  brendan: 0x0100,
  brendanRoom: 0x0101,
  may: 0x0102,
  mayRoom: 0x0103,
  lab: 0x0104,
  center: 0x0202,
  truck: 0x1928,
};
const CLOCK = { x: 5, y: 1 };
const BAG = { x: 7, y: 14 };
const RIVAL = { x: 10, y: 3 };
const NURSE = { x: 7, y: 4 };
/** Torchic sale en el centro de la bolsa. */
const STARTER = 255;
const FIGHTS = 5;
/** Fotogramas: en ningún mapa se está menos. */
const SHORTEST_STAY = 60;

const from = process.env.INIT_CWD ?? process.cwd();
const [romArg, outArg, part] = process.argv.slice(2).filter((a) => a !== '--');
if (!outArg || (part && !['equipo', 'historia', 'camino'].includes(part))) {
  console.error('Uso: pnpm --filter @ss-link/tools emerald -- <rom> <carpeta-salida> [equipo|historia|camino]');
  process.exit(1);
}
const [romPath, outDir] = [resolve(from, romArg), resolve(from, outArg)];

const describe = (m: PartyMon, names: GameNames) =>
  `${m.nickname} (${speciesName(m.species)}) Nv. ${m.level} PS ${m.hp}/${m.maxHp} · ${natureInfo(m.nature, 'es')?.name} · ${names.ability(m.ability)} · ${m.moves.map((move) => `${names.move(move.id)} ${move.pp}`).join(', ')}`;

async function main() {
  mkdirSync(outDir, { recursive: true });
  const { emu, rom, match, capability, image, shot } = await openGame(romPath, outDir);
  if (match.level !== 'exact') throw new Error('No es una versión conocida de Pokémon Esmeralda');
  // Con la huella exacta, `identifyRom` no lo pregunta.
  check(
    'el programa no nombra las direcciones donde dicen los datos (usedAt)',
    (await plugins.engines.find((e) => e.id === match.engineId)?.confirm?.(match, rom)) === true,
  );
  console.log(`${match.label} (${match.level})`);
  const [party, position, dex] = [capability(PARTY), capability(POSITION), capability(POKEDEX)];
  const [text, sprites] = [capability(GAME_TEXT), capability(SPRITES)];
  const { names, places } = await checkRom({ text, sprites, learnsets: capability(LEARNSETS) }, Object.values(MAP), outDir);

  const read = { total: 0, none: 0 };
  /** Lo último que se leyó, y desde qué fotograma se está en ese mapa. */
  let last: { mapId: number; x: number; y: number; since: number } | null = null;
  const player = new Player(emu, () => {
    const now = position.read();
    read.total++;
    if (isUnavailable(now)) {
      read.none++;
      check(`la posición se pierde con la partida empezada, tras ${read.total} fotogramas: ${now.reason}`, last === null);
      return;
    }
    // Un bloque leído a medias daría la posición de hace un rato: un mapa que dura un suspiro, o un salto dentro del mismo.
    const moved = last && last.mapId === now.mapId ? Math.abs(now.x - last.x) + Math.abs(now.y - last.y) : 0;
    const left = last && last.mapId !== now.mapId ? read.total - last.since : Infinity;
    check(
      `la posición salta de ${JSON.stringify(last)} a ${JSON.stringify(now)}`,
      moved <= 2 && left >= SHORTEST_STAY && Object.values(MAP).includes(now.mapId),
    );
    last = { ...now, since: last?.mapId === now.mapId ? last.since : read.total };
  });

  /** Lo que lee el motor ahora, contra la memoria; y la partida, guardada en el juego. */
  const milestone = (name: string) => {
    const { map, x, y } = player.place;
    const at = ready(position.read());
    check(`la posición es ${JSON.stringify(at)} y no ${map} (${x}, ${y})`, at.mapId === map && at.x === x && at.y === y);
    const { mons } = ready(party.read());
    check(`el equipo es ${mons.map((m) => m.species).join(', ')}`, mons.length === 1 && mons[0].species === STARTER);
    const [caught, seen] = [ready(dex.caught()), ready(dex.seen())];
    check(`capturados: ${[...caught].join(', ')}`, caught.size === 1 && caught.has(STARTER));
    check(`vistos: ${[...seen].join(', ')}`, seen.has(STARTER));
    writeFileSync(join(outDir, `${name}.sav`), player.save());
    shot(name);
    console.log(
      `${name}: mapa ${at.mapId} (${places.get(at.mapId)}) · X ${at.x} · Y ${at.y} | ${describe(mons[0], names)} | vistos: ${[...seen].map((n) => speciesName(n)).join(', ')}`,
    );
  };

  try {
    play(player, milestone, emu, () => {
      const { mons } = ready(party.read());
      return mons.every((m) => m.hp === m.maxHp);
    });
    if (part === 'camino') return;
    summary(player, shot);
    await checkIcons(player, emu, sprites, image, shot);
  } catch (err) {
    shot('parado');
    throw new Error(`${(err as Error).message}. Mira parado.png`, { cause: err });
  }
  if (part !== 'equipo') {
    await checkStory(romPath, outDir);
    await checkRematch(romPath, outDir);
  }
  if (part === 'historia') return;
  await checkBattles(romPath, outDir);
  await checkText(romPath, outDir);
  const [, , , , onMap] = await Promise.all([
    checkWild(romPath, outDir),
    checkItems(romPath, outDir),
    checkCare(romPath, outDir),
    checkExp(romPath, outDir),
    overworldGba(romPath, join(outDir, 'inicial.sav'), outDir),
  ]);
  check('los amigos en el mapa', onMap);
  console.log(`fotogramas: ${read.total} · sin posición, antes de empezar: ${read.none}`);
}

function play(player: Player, milestone: (name: string) => void, emu: Awaited<ReturnType<typeof openGame>>['emu'], healed: () => boolean): void {
  const heal = () => {
    player.enter(MAP.center, 'UP');
    player.to(NURSE.x, NURSE.y);
    player.run(4, 'UP');
    player.run(16);
    player.talk(4, 'A'); // aunque llegue sano, para que la enfermera no se quede a medias
    player.until('curarse', healed, ['A'], 4_000);
    player.talk(20);
    player.enter(MAP.oldale, 'DOWN');
  };
  player.until('el camión', () => player.place.map === MAP.truck, ['A', 'START']);
  player.run(300);
  player.knowField();
  player.until('Villa Raíz', () => player.place.map === MAP.town, ['RIGHT']);
  // Con A a todo se elige al chico: su casa es la de Bruno, y la rival es Aura.
  player.until('la casa', () => player.place.map === MAP.brendan, ['B']);
  player.run(200);

  // El reloj, y mamá, que sube y luego enseña la tele.
  player.enter(MAP.brendanRoom, 'UP');
  player.nextTo(CLOCK);
  player.until('el reloj', () => !player.onField, ['A'], 3_000);
  player.until('ponerlo en hora', () => player.onField, ['A', 'UP'], 3_000);
  player.talk(25);
  player.enter(MAP.brendan, 'UP');
  player.talk(40);

  // El rival, en su cuarto.
  player.enter(MAP.town, 'DOWN');
  player.enter(MAP.may, 'UP');
  player.talk(40);
  player.enter(MAP.mayRoom, 'UP');
  player.nextTo(player.people()[0]);
  player.talk(1, 'A');
  player.talk(40);
  player.enter(MAP.may, 'UP');
  player.enter(MAP.town, 'DOWN');

  // Abedul, la bolsa y el primer combate.
  player.cross(MAP.route101, 'UP');
  player.talk(30);
  player.nextTo(BAG);
  player.until('elegir', () => !player.onField, ['A'], 2_000);
  player.until('el laboratorio', () => player.place.map === MAP.lab, ['A']);
  player.talk(60); // con B, sin mote
  player.talk(12, 'A'); // y sí, va a ver al rival
  player.talk(10);
  player.enter(MAP.town, 'DOWN');
  milestone('inicial');

  // El rival, en la Ruta 103. Si pierde, otra vez con otra suerte.
  player.cross(MAP.route101, 'UP');
  player.cross(MAP.oldale, 'UP');
  heal();
  player.cross(MAP.route103, 'UP');
  player.nextTo(RIVAL);
  const before = emu.saveState()!;
  for (let i = 1; ; i++) {
    player.run(i * 7);
    player.until('el combate', () => !player.onField, ['A'], 6_000);
    player.until('acabarlo', () => player.onField, ['A']);
    player.run(120);
    if (player.place.map === MAP.route103) break;
    if (i === FIGHTS) throw new Error('El rival gana siempre');
    emu.loadState(before);
  }
  player.talk(30);

  // La Pokédex, y a la Ruta 102, que sin ella está cerrada.
  player.cross(MAP.oldale, 'DOWN');
  heal();
  player.cross(MAP.route101, 'DOWN');
  player.cross(MAP.town, 'DOWN');
  player.enter(MAP.lab, 'UP');
  player.talk(90);
  player.enter(MAP.town, 'DOWN');
  player.cross(MAP.route101, 'UP');
  player.cross(MAP.oldale, 'UP');
  heal();
  player.cross(MAP.route102, 'LEFT');
  player.toGrass();
  milestone('hierba');
  player.to(38, 14);
  milestone('entrenador');
}

/** Las páginas de la ficha del inicial: naturaleza y habilidad, y los stats. */
function summary(player: Player, shot: (name: string) => void): void {
  player.tap('START', 30);
  player.until('el menú', () => player.menu === 1, ['UP'], 1_000);
  player.tap('A', 120);
  player.tap('A', 30);
  player.tap('A', 120);
  shot('ficha-1');
  player.tap('RIGHT', 60);
  shot('ficha-2');
  player.tap('RIGHT', 60);
  shot('ficha-3');
}

main().catch((err: Error) => {
  console.error(err.message);
  process.exit(1);
});
