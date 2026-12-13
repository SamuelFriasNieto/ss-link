// Comprueba los sprites (ADR 0035) con el juego real. Saca de la ROM todas las especies, formas y huevos, en hojas PNG
// para mirarlas; y, en una COPIA de una partida, cambia el equipo en la memoria por uno inventado, abre la pantalla de
// datos de cada uno y busca su sprite, píxel a píxel, en lo que pinta el juego.
// Uso (desde la raíz): pnpm --filter @ss-link/tools sprites -- <rom> <copia.sav> <carpeta-salida>
// Las hojas llevan dibujos del juego: no las subas al repositorio.
import { JOYPAD, LibretroEmulator } from '@ss-link/adapter-libretro-desktop';
import { type CoreEvents, EventBus, CapabilityRegistry, identifyRom, isUnavailable, MEMORY, PortRegistry, ROM, type VideoFrame } from '@ss-link/core';
import { hgssEngine, loadVersions } from '@ss-link/engine-pokemon-hgss';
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

const look = (species: number, over: Partial<MonLook> = {}): MonLook => ({ species, form: 0, female: false, shiny: false, egg: false, ...over });
const FORMS: [number, number][] = [[201, 28], [386, 4], [351, 4], [412, 3], [413, 3], [422, 2], [423, 2], [421, 2], [493, 18], [492, 2], [479, 6], [487, 2], [172, 2]];

/** El juego saca el sexo del byte bajo del PID (cuanto más alto, macho): tiene que cuadrar con `female`. */
const mon = (species: number, over: Partial<PartyMon> = {}) =>
  partyMon({ pid: 0x12000000 + species * 0x100 + (over.female ? 0x10 : 0xf0), species, nickname: 'PRUEBA', level: 20, hp: 30, maxHp: 50, ...over });
/** Dos equipos con algo de cada: normal, hembra, variocolor, un solo sexo, formas y huevos. */
const TEAMS: PartyMon[][] = [
  [mon(152), mon(25, { female: true }), mon(25, { shiny: true }), mon(113, { female: true }), mon(201, { form: 27 }), mon(152, { egg: true })],
  [mon(386, { form: 3, shiny: true }), mon(412, { form: 2 }), mon(413, { form: 1, female: true, shiny: true }), mon(422, { form: 1 }), mon(479, { form: 5 }), mon(490, { egg: true })],
];

/** Una hoja con los sprites en filas de `columns`. */
function sheet(file: string, sprites: (Sprite | null)[], columns: number): void {
  const width = columns * 80;
  const height = Math.ceil(sprites.length / columns) * 80;
  const rgba = new Uint8ClampedArray(width * height * 4).fill(255);
  sprites.forEach((s, n) => {
    for (let i = 0; s && i < 80 * 80; i++) {
      const at = ((Math.floor(n / columns) * 80 + Math.floor(i / 80)) * width + (n % columns) * 80 + (i % 80)) * 4;
      if (s.rgba[i * 4 + 3]) rgba.set(s.rgba.subarray(i * 4, i * 4 + 4), at);
    }
  });
  png(join(outDir, file), { rgba, width, height });
}

async function main(): Promise<number> {
  const rom = new Uint8Array(readFileSync(romPath));
  const id = await identifyRom(rom, romPath, { systems: [ndsSystem], families: [], engines: [hgssEngine], features: [] });
  const version = loadVersions().find((v) => v.id === id?.match?.versionId);
  if (!id?.match || !version) throw new Error('Hace falta una versión de HeartGold o SoulSilver con datos (versions/*.json)');

  const ports = new PortRegistry();
  ports.set(ROM, { read: async (offset, length) => rom.slice(offset, offset + length) });
  const emu = new LibretroEmulator(resolve(__dirname, '..', '..', 'cores', 'melondsds_libretro.dll'), { system: work, save: work }, ndsSystem.memoryMap);
  ports.set(MEMORY, emu);
  const capabilities = new CapabilityRegistry();
  hgssEngine.activate({ ...id, match: id.match, capabilities, ports, events: new EventBus<CoreEvents>(), memory: (region, part) => emu.read(region ?? 'main', part) }, id.match);
  const sprites = capabilities.get(SPRITES);
  if (isUnavailable(sprites)) throw new Error(sprites.reason);

  let failures = 0;
  const all = (looks: MonLook[]) => Promise.all(looks.map((l) => sprites.front(l)));
  const species = Array.from({ length: 493 }, (_, i) => i + 1);
  for (const [name, looks, columns] of [
    ['especies', species.map((s) => look(s)), 25],
    ['especies-hembra-variocolor', species.map((s) => look(s, { female: true, shiny: true })), 25],
    ['formas-y-huevos', [...FORMS.flatMap(([s, n]) => Array.from({ length: n }, (_, form) => look(s, { form }))), look(1, { egg: true }), look(490, { egg: true })], 14],
    ['formas-variocolor', FORMS.flatMap(([s, n]) => Array.from({ length: n }, (_, form) => look(s, { form, shiny: true }))), 14],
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
    press('A', 40);
    press('A', 200); // Datos
    for (const [i, m] of team.entries()) {
      if (i > 0) press('DOWN', 150);
      const name = `${t + 1}-${i + 1}-${m.egg ? 'huevo-' : ''}${m.species}`;
      if (frame) png(join(outDir, `${name}.png`), frame);
      const sprite = await sprites.front(lookOf(m));
      const at = sprite && frame ? findSprite(frame, sprite) : null;
      const ok = at !== null && at.missed === 0 && at.visible > 0;
      if (!ok) failures++;
      console.log(`${ok ? 'bien' : 'MAL '} ${name} ${speciesName(m.species)} forma ${m.form}${m.female ? ' hembra' : ''}${m.shiny ? ' variocolor' : ''}: ${at ? `${at.visible - at.missed} de ${at.visible} píxeles en (${at.x}, ${at.y})` : 'sin sprite'}`);
    }
    press('B', 150);
    press('B', 150);
    press('B', 90);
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
