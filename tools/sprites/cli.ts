import { plugins } from '../../apps/desktop/src/plugins';
// Comprueba los iconos de los Pokémon (ADR 0035) con el juego real. Saca de la ROM los de todas las especies, formas y
// huevos, en hojas PNG para mirarlos; y, en una COPIA de una partida, cambia el equipo en la memoria por otros
// inventados, abre el menú de equipo y busca el icono de cada uno, píxel a píxel, en lo que pinta el juego.
// Uso (desde la raíz): pnpm --filter @ss-link/tools sprites -- <rom> <copia.sav> <carpeta-salida>
// Las hojas llevan dibujos del juego: no las subas al repositorio.
import { JOYPAD, LibretroEmulator } from '@ss-link/adapter-libretro-desktop';
import { type CoreEvents, EventBus, CapabilityRegistry, identifyRom, isUnavailable, MEMORY, PortRegistry, ROM, type VideoFrame } from '@ss-link/core';
import { loadVersions } from '@ss-link/engine-pokemon-gen4';
import { encodePartyPk4, lookOf, type MonLook, type PartyMon, PK4_PARTY_SIZE, readParty, type Sprite, speciesName, SPRITES } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { ndsSystem } from '@ss-link/system-nds';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { png } from '../headless/png';
import type { Button } from '../headless/plan';
import { findSprite } from './compare';

const from = process.env.INIT_CWD ?? process.cwd();
const [romPath, savPath, outDir] = process.argv.slice(2).filter((a) => a !== '--').map((a) => resolve(from, a));
if (!outDir) {
  console.error('Uso: pnpm --filter @ss-link/tools sprites -- <rom> <copia.sav> <carpeta-salida>');
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });
const work = mkdtempSync(join(outDir, 'core-'));

const look = (species: number, over: Partial<MonLook> = {}): MonLook => ({ species, form: 0, egg: false, ...over });
const FORMS: [number, number][] = [[201, 28], [386, 4], [412, 3], [413, 3], [422, 2], [423, 2], [492, 2], [479, 6], [487, 2]];

const mon = (species: number, over: Partial<PartyMon> = {}) =>
  partyMon({ pid: 0x12000000 + species * 0x100 + 0xf0, species, nickname: 'PRUEBA', level: 20, hp: 50, maxHp: 50, ...over });
/** Equipos con algo de cada: las tres paletas, formas y huevos. */
const TEAMS: PartyMon[][] = [
  [mon(152), mon(25), mon(249), mon(130), mon(201, { form: 27 }), mon(152, { egg: true })],
  [mon(386, { form: 3 }), mon(412, { form: 2 }), mon(413, { form: 1 }), mon(422, { form: 1 }), mon(479, { form: 5 }), mon(490, { egg: true })],
  [mon(157), mon(423, { form: 1 }), mon(492, { form: 1 }), mon(6), mon(23), mon(175)],
];
/** Los iconos se mueven: se mira un rato, hasta ver cada uno en su primer fotograma. */
const LOOKS = 40;

const SIZE = 32;

/** Una hoja con los sprites en filas de `columns`. */
function sheet(file: string, sprites: (Sprite | null)[], columns: number): void {
  const width = columns * SIZE;
  const height = Math.ceil(sprites.length / columns) * SIZE;
  const rgba = new Uint8ClampedArray(width * height * 4).fill(255);
  sprites.forEach((s, n) => {
    for (let i = 0; s && i < SIZE * SIZE; i++) {
      const at = ((Math.floor(n / columns) * SIZE + Math.floor(i / SIZE)) * width + (n % columns) * SIZE + (i % SIZE)) * 4;
      if (s.rgba[i * 4 + 3]) rgba.set(s.rgba.subarray(i * 4, i * 4 + 4), at);
    }
  });
  png(join(outDir, file), { rgba, width, height });
}

async function main(): Promise<number> {
  const rom = new Uint8Array(readFileSync(romPath));
  const id = await identifyRom(rom, romPath, plugins);
  const version = loadVersions().find((v) => v.id === id?.match?.versionId);
  if (!id?.match || !version) throw new Error('Hace falta una versión de HeartGold o SoulSilver con datos (versions/*.json)');

  const ports = new PortRegistry();
  ports.set(ROM, { read: async (offset, length) => rom.slice(offset, offset + length) });
  const emu = new LibretroEmulator(resolve(__dirname, '..', '..', 'cores', 'melondsds_libretro.dll'), { system: work, save: work }, ndsSystem.memoryMap);
  ports.set(MEMORY, emu);
  const capabilities = new CapabilityRegistry();
  const engine = plugins.engines.find((e) => e.id === id.match?.engineId);
  if (!engine) throw new Error('No hay motor para esta ROM');
  engine.activate({ ...id, match: id.match, capabilities, ports, events: new EventBus<CoreEvents>(), memory: (region, part) => emu.read(region ?? 'main', part) }, id.match);
  const sprites = capabilities.get(SPRITES);
  if (isUnavailable(sprites)) throw new Error(sprites.reason);

  let failures = 0;
  const all = (looks: MonLook[]) => Promise.all(looks.map((l) => sprites.icon(l)));
  const species = Array.from({ length: 493 }, (_, i) => i + 1);
  for (const [name, looks, columns] of [
    ['especies', species.map((s) => look(s)), 25],
    ['formas-y-huevos', [...FORMS.flatMap(([s, n]) => Array.from({ length: n }, (_, form) => look(s, { form }))), look(1, { egg: true }), look(490, { egg: true })], 14],
  ] as const) {
    const found = await all([...looks]);
    const missing = looks.filter((_, i) => !found[i]);
    failures += missing.length;
    sheet(`${name}.png`, found, columns);
    console.log(`${name}: ${found.length - missing.length} de ${found.length}${missing.length ? ` · faltan ${missing.map((l) => `${speciesName(l.species)} ${l.form}`).join(', ')}` : ''}`);
  }

  let frame: VideoFrame | null = null;
  emu.onVideo((f) => (frame = { ...f, rgba: f.rgba.slice() }));
  const run = (n: number) => {
    for (let i = 0; i < n; i++) emu.runFrame();
  };
  const press = (button: Button, after: number) => {
    const idle = { x: 0, y: 0, pressed: false };
    emu.setInput({ buttons: 1 << JOYPAD[button], pointer: idle });
    run(6);
    emu.setInput({ buttons: 0, pointer: idle });
    run(after);
  };
  emu.load(rom, romPath);
  emu.writeSaveRam(new Uint8Array(readFileSync(savPath)));
  run(400);
  for (const [b, after] of [['START', 120], ['A', 120], ['A', 120], ['A', 200], ['A', 300], ['B', 60]] as const) press(b, after);

  /** Dónde está el equipo, cuando ningún hueco está a medio descifrar: escribir encima de uno lo rompería. */
  const partyAt = (): number => {
    for (let tries = 0; tries < 600; tries++, run(1)) {
      const view = emu.read('main');
      const block = view?.u32(version.saveBlockPointer);
      if (!view || !block) continue;
      const at = block + version.saveBlock.party;
      if (readParty(view, at)?.length === view.u32(at + 4)) return at;
    }
    throw new Error('No se encuentra el equipo: la partida no ha llegado al mapa');
  };
  const setTeam = (team: PartyMon[]) => {
    const party = new Uint8Array(8 + 6 * PK4_PARTY_SIZE);
    new DataView(party.buffer).setUint32(0, 6, true);
    new DataView(party.buffer).setUint32(4, team.length, true);
    team.forEach((m, i) => party.set(encodePartyPk4(m), 8 + i * PK4_PARTY_SIZE));
    emu.write('main', partyAt(), party);
  };

  for (const [t, team] of TEAMS.entries()) {
    setTeam(team);
    press('X', 60); // menú: la Pokédex, y debajo el equipo. La segunda vez el cursor ya está en él.
    if (t === 0) press('DOWN', 20);
    press('A', 150);
    const best = team.map(() => Infinity);
    const icons = await Promise.all(team.map((m) => sprites.icon(lookOf(m))));
    if (frame) png(join(outDir, `equipo-${t + 1}.png`), frame);
    for (let n = 0; n < LOOKS && best.some((b) => b > 0); n++, run(3)) {
      const now = frame;
      if (now) icons.forEach((icon, i) => icon && best[i] > 0 && (best[i] = Math.min(best[i], findSprite(now, icon).missed)));
    }
    team.forEach((m, i) => {
      const ok = best[i] === 0;
      if (!ok) failures++;
      console.log(`${ok ? 'bien' : 'MAL '} ${t + 1}-${i + 1} ${m.egg ? 'huevo de ' : ''}${speciesName(m.species)} forma ${m.form}${ok ? '' : `: le faltan ${best[i]} píxeles`}`);
    });
    press('B', 150);
    press('B', 60);
  }
  emu.unload();
  return failures;
}

main()
  .then((failures) => {
    console.log(failures ? `${failures} no coinciden` : 'todo coincide');
    process.exitCode = failures ? 1 : 0;
  })
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => rmSync(work, { recursive: true, force: true }));
