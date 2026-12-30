// Lo que el motor saca de la ROM de Esmeralda: que esté todo, y que los iconos sean los que pinta el juego.
import type { Memory, VideoFrame } from '@ss-link/core';
import {
  type GameNames,
  gameNames,
  type GameText,
  type Learnsets,
  lookOf,
  MAX_SPECIES_GEN3,
  type MonLook,
  type NameKind,
  type PartyMon,
  speciesName,
  type Sprite,
  type SpriteReader,
} from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { join } from 'node:path';
import { setEmeraldTeam } from '../engines';
import { png } from '../headless/png';
import { findSprite } from '../sprites/compare';
import type { Player } from './player';

const SIZE = 32;
const COLUMNS = 25;
/** Torchic. */
const SAMPLE = 255;
/** Los números que Esmeralda no usa se quedan sin nombre: solo hay en los objetos. */
const COUNT: Record<NameKind, { last: number; named: number }> = {
  move: { last: 354, named: 354 },
  ability: { last: 76, named: 76 },
  item: { last: 376, named: 309 },
};
/** Los iconos se mueven: se mira un rato, hasta ver cada uno en su primer fotograma. */
const LOOKS = 40;

const mon = (species: number, over: Partial<PartyMon> = {}) =>
  partyMon({ pid: 0x0100_0000 * (species & 7), species, nickname: 'PRUEBA', level: 20, hp: 50, maxHp: 50, ...over });
/** Equipos para buscar sus iconos en el menú: con las tres paletas, el huevo, letras de Unown y Deoxys. La letra sale del PID. */
const TEAMS: readonly PartyMon[][] = [
  [
    mon(201, { pid: 0, form: 0 }),
    mon(201, { pid: 1, form: 1 }),
    mon(201, { pid: 0x1_0203, form: 27 }),
    mon(386, { form: 3 }),
    mon(252, { egg: true }),
    mon(382),
  ],
  [mon(1), mon(252), mon(277), mon(351), mon(358), mon(385)],
];
/** Las especies con más de un icono, y cuántos. */
const FORMS: readonly (readonly [species: number, forms: number])[] = [
  [201, 28],
  [386, 4],
];

function check(what: string, ok: boolean): void {
  if (!ok) throw new Error(`Mal: ${what}`);
}

/** Todos los nombres, los sitios de esos mapas, las listas por nivel y los iconos. Las hojas, para mirarlas, llevan dibujos del juego. */
export async function checkRom(
  from: { text: GameText; sprites: SpriteReader; learnsets: Learnsets },
  maps: readonly number[],
  outDir: string,
): Promise<{ names: GameNames; places: Map<number, string> }> {
  const { text, sprites, learnsets } = from;
  const list = async (kind: NameKind) => {
    const names = await text.names(kind);
    const { last, named } = COUNT[kind];
    const some = names?.slice(1).filter(Boolean) ?? [];
    check(`los nombres (${kind}): ${names?.length} con ${some.length} escritos`, names?.length === last + 1 && some.length === named);
    check(`letras desconocidas (${kind}): ${some.filter((n) => n.includes('?')).join(', ')}`, !some.some((n) => n.includes('?')));
    console.log(`${kind}: ${some.length} nombres, de «${some[0]}» a «${some.at(-1)}»`);
    return names;
  };
  const names = gameNames({ moves: await list('move'), abilities: await list('ability'), items: await list('item'), generation: text.generation });

  const places = new Map<number, string>();
  for (const map of maps) places.set(map, (await text.place!(map)) ?? '');
  check(
    `sitios sin nombre: ${JSON.stringify([...places])}`,
    [...places.values()].every((p) => p && !p.includes('?')),
  );
  console.log(`sitios: ${[...new Set(places.values())].join(', ')}`);

  const species = Array.from({ length: MAX_SPECIES_GEN3 }, (_, i) => i + 1);
  const learned = await Promise.all(species.map((s) => learnsets.of(s, 0)));
  const bad = species.filter((_, i) => !learned[i]?.every((m) => m.description && m.level >= 1 && m.level <= 100 && m.pp > 0 && names.move(m.id)));
  check(`sin movimientos por nivel, o con alguno sin datos: ${bad.map((s) => speciesName(s)).join(', ')}`, !bad.length);
  console.log(
    `${speciesName(SAMPLE)}: ${learned[SAMPLE - 1]!.map((m) => `${m.level} ${names.move(m.id)} (${m.type}, ${m.category}, ${m.power ?? '-'}/${m.accuracy ?? '-'}/${m.pp})`).join(' · ')}`,
  );
  console.log(`  ${learned[SAMPLE - 1]![0].description}`);

  const looks: MonLook[] = [
    ...species.map((s) => ({ species: s, form: 0, egg: false })),
    ...FORMS.flatMap(([s, forms]) => Array.from({ length: forms }, (_, form) => ({ species: s, form, egg: false }))),
    { species: 1, form: 0, egg: true },
  ];
  const icons = await Promise.all(looks.map((l) => sprites.icon(l)));
  const missing = looks.filter((_, i) => !icons[i]?.rgba.some(Boolean));
  sheet(join(outDir, 'iconos.png'), icons);
  check(`sin icono: ${missing.map((l) => `${speciesName(l.species)} ${l.form}`).join(', ')}`, !missing.length);
  console.log(`iconos: ${icons.length}`);
  return { names, places };
}

function sheet(file: string, sprites: readonly (Sprite | null)[]): void {
  const width = COLUMNS * SIZE;
  const height = Math.ceil(sprites.length / COLUMNS) * SIZE;
  const rgba = new Uint8ClampedArray(width * height * 4).fill(255);
  sprites.forEach((sprite, n) => {
    for (let i = 0; sprite && i < SIZE * SIZE; i++) {
      const at = ((Math.floor(n / COLUMNS) * SIZE + Math.floor(i / SIZE)) * width + (n % COLUMNS) * SIZE + (i % SIZE)) * 4;
      if (sprite.rgba[i * 4 + 3]) rgba.set(sprite.rgba.subarray(i * 4, i * 4 + 4), at);
    }
  });
  png(file, { rgba, width, height });
}

/** Con otro equipo en la memoria, busca el icono de cada uno, píxel a píxel, en el menú. Se llama desde la ficha de un Pokémon. */
export async function checkIcons(
  player: Player,
  emu: Memory,
  sprites: SpriteReader,
  frame: () => VideoFrame | null,
  shot: (name: string) => void,
): Promise<void> {
  for (const [t, team] of TEAMS.entries()) {
    player.until('el mapa', () => player.onField, ['B'], 1_000);
    player.talk(3); // y cierra el menú de Start, que sale encima del mapa
    setEmeraldTeam(emu, team);
    player.tap('START', 30);
    player.until('Pokémon, en el menú', () => player.menu === 1, ['UP'], 1_000);
    player.tap('A', 120);
    const icons = await Promise.all(team.map((m) => sprites.icon(lookOf(m))));
    const missed = team.map(() => Infinity);
    for (let n = 0; n < LOOKS && missed.some(Boolean); n++, player.run(3)) {
      const now = frame();
      if (now) icons.forEach((icon, i) => icon && missed[i] && (missed[i] = Math.min(missed[i], findSprite(now, icon).missed)));
    }
    shot(`equipo-${t + 1}`);
    const wrong = team.flatMap((m, i) => (missed[i] ? [`${speciesName(m.species)} ${m.form}: le faltan ${missed[i]} píxeles`] : []));
    check(`los iconos del equipo ${t + 1} no son los del menú (${wrong.join(' · ')})`, !wrong.length);
    console.log(`equipo ${t + 1}: los ${team.length} iconos son los del menú`);
  }
}
