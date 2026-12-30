import { runFrames } from '../frames';
import { testing } from '../engines';
import { required, UnavailableTest } from '../game';
import { plugins } from '../../apps/desktop/src/plugins';
// Comprueba dentro del juego que un jefe con escena, una vez dado (ADR 0053), ya no te enfrenta y la historia sigue.
// No hacen falta partidas de cada momento: pone a la copia en el punto de la historia en el que toca y la lleva al sitio.
// Cada prueba se hace dos veces: sin dar al jefe, la escena tiene que saltar (si no, la prueba no prueba nada), y dado, no.
// Uso (desde la raíz): pnpm --filter @ss-link/tools story-scenes -- <rom> <copia.sav> [jefe…] [--capturas <carpeta>]
// Basta una copia pasada la introducción. Nunca se escribe en el .sav. Las de X e Y, en `xy-scenes.ts`; las de Esmeralda, en `../emerald/story.ts`.
import { JOYPAD, LibretroEmulator } from '@ss-link/adapter-libretro-desktop';
import {
  CapabilityRegistry,
  EventBus,
  identifyRom,
  isUnavailable,
  MEMORY,
  PortRegistry,
  systemFor,
  type CoreEvents,
  type VideoFrame,
  romBytes,
} from '@ss-link/core';
import { POSITION, STORY } from '@ss-link/family-pokemon';
import { n3dsSystem } from '@ss-link/system-3ds';
import { gbaSystem } from '@ss-link/system-gba';
import { ndsSystem } from '@ss-link/system-nds';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { storyEmerald } from '../emerald/story';
import { png } from '../headless/png';
import { toTheMap } from './save-game';
import { scenesInXY } from './xy-scenes';

const from = process.env.INIT_CWD ?? process.cwd();
const args = process.argv.slice(2).filter((a) => a !== '--');
const at = args.indexOf('--capturas');
const shotsDir = at < 0 ? '' : resolve(from, args.splice(at, 2)[1] ?? 'capturas');
const [romArg, savArg, ...only] = args;
if (!savArg) {
  console.error('Uso: pnpm --filter @ss-link/tools story-scenes -- <rom> <copia.sav> [jefe…] [--capturas <carpeta>]');
  process.exit(1);
}
const [romPath, savPath] = [romArg, savArg].map((a) => resolve(from, a));
if (shotsDir) mkdirSync(shotsDir, { recursive: true });

async function main(): Promise<number> {
  if (systemFor(romPath, plugins) === gbaSystem) return (await storyEmerald('escenas', romPath, savPath, only, shotsDir || null)) ? 0 : 1;
  if (systemFor(romPath, plugins) === n3dsSystem) return (await scenesInXY(romPath, savPath, only, shotsDir || null)) ? 0 : 1;
  const work = mkdtempSync(join(tmpdir(), 'sslink-escenas-'));
  process.on('exit', () => rmSync(work, { recursive: true, force: true }));
  const rom = new Uint8Array(readFileSync(romPath));
  const id = await identifyRom(romBytes(rom), romPath, plugins);
  if (!id?.match) throw new Error('Ningún motor reconoce la ROM');
  const kit = testing(id.match, 'storyTest').storyTest(id.match);
  const CASES = required(kit.scenes);
  const unknown = only.filter((b) => !CASES.some((c) => c.boss === b));
  if (unknown.length) throw new Error(`Sin escena que probar: ${unknown.join(', ')}. Hay: ${CASES.map((c) => c.boss).join(', ')}`);
  const emu = new LibretroEmulator(resolve(__dirname, '..', '..', 'cores', 'melondsds_libretro.dll'), { system: work, save: work }, ndsSystem.memoryMap);
  let image: VideoFrame | null = null;
  emu.onVideo((f) => (image = { ...f, rgba: f.rgba.slice() }));
  emu.load(rom, romPath);
  emu.writeSaveRam(new Uint8Array(readFileSync(savPath)));
  const ports = new PortRegistry();
  ports.set(MEMORY, emu);
  const capabilities = new CapabilityRegistry();
  const engine = plugins.engines.find((e) => e.id === id.match?.engineId);
  if (!engine) throw new Error('No hay motor para esta ROM');
  engine.activate(
    {
      ...id,
      match: id.match,
      locale: 'es',
      capabilities,
      ports,
      events: new EventBus<CoreEvents>(),
      memory: (region, part) => emu.read(region ?? 'main', part),
    },
    id.match,
  );
  const story = capabilities.get(STORY);
  const position = capabilities.get(POSITION);
  if (isUnavailable(story) || isUnavailable(position)) throw new Error('El motor no ofrece la historia');

  const still = { x: 0, y: 0, pressed: false };
  const run = (n: number) => {
    runFrames(emu, n);
  };
  const touch = (x: number, y: number) => ({ x: Math.round((x / 256) * 0xfffe - 0x7fff), y: Math.round(((y + 192) / 384) * 0xfffe - 0x7fff), pressed: true });
  const press = (button: keyof typeof JOYPAD, frames: number, after: number) => {
    emu.setInput({ buttons: 1 << JOYPAD[button], pointer: still });
    run(frames);
    emu.setInput({ buttons: 0, pointer: still });
    run(after);
  };
  const shot = (name: string) => {
    if (shotsDir && image) png(join(shotsDir, `${name}.png`), image);
  };

  toTheMap(emu, kit.toTheMap);

  const where = () => {
    const p = position.read();
    return isUnavailable(p) ? null : p;
  };
  const here = where();
  if (!here) throw new Error('El juego no ha llegado al mapa');

  const { reset, resetTrainer, busy, people, setVar, setFlag, variable, edition, away } = kit.checks(emu);
  const start = emu.saveState()!;
  const goTo = (to: { map: number; x: number; y: number; height?: number }): boolean => {
    kit.travel(emu, to);
    run(330);
    return where()?.mapId === to.map;
  };

  /** Deja que el juego acabe lo que esté haciendo solo. Si no acaba, es una escena: espera a que pulses. */
  const inScene = (): boolean => {
    let free = 0;
    for (let i = 0; i < 900; i++) {
      emu.runFrame();
      free = busy() ? 0 : free + 1;
      if (free >= 40) return false;
    }
    return true;
  };

  let failures = 0;
  const check = (ok: boolean, what: string) => {
    console.log(`\n${ok ? 'OK   ' : 'FALLO'} ${what}`);
    if (!ok) failures++;
  };
  for (const c of CASES.filter((s) => !only.length || only.includes(s.boss))) {
    for (const [n, v] of c.visits.entries()) {
      const present: number[][] = [];
      for (const given of [false, true]) {
        const when = given ? 'dado' : 'sin darlo';
        const name = `${c.boss}: ${v.what}`;
        emu.loadState(start);
        run(5);
        reset(c.boss);
        for (const trainer of c.trainers ?? []) resetTrainer(trainer);
        for (const [id, x] of c.vars ?? []) setVar(id, x);
        for (const f of c.flags ?? []) setFlag(f);
        for (const f of c.clear ?? []) setFlag(f, false);
        if (given) {
          let gifts = 0;
          for (let i = 0; i < 300 && !gifts; i++) {
            // Como si estuviera en otro sitio: donde está guardada la copia podría ser uno en el que ese jefe espera.
            away(() => {
              if (c.trainers) {
                story.catchUp([], c.trainers);
                const now = story.trainers();
                gifts = !isUnavailable(now) && c.trainers.every((t) => now.includes(t)) ? 1 : 0;
              } else gifts = story.catchUp([c.boss]).length;
            });
            emu.runFrame();
          }
          if (!gifts) check(false, `${name}: no se da`);
          if (c.items && n === 0) {
            emu.setInput({ buttons: 0, pointer: touch(45, 106) });
            run(6);
            emu.setInput({ buttons: 0, pointer: still });
            run(260);
            const key = kit.bag?.(emu)?.key ?? [];
            const game = edition();
            check(
              c.items.every((item) => key.includes(item[game])),
              `${c.boss}: el juego enseña sus objetos clave en la mochila (${key.join(', ')})`,
            );
            for (let i = 0; i < 4; i++) press('B', 6, 90);
          }
        }
        /** Como la app, que no deja de pedirlo: lo que espere en este mapa se pone, y lo de otro, no. */
        const keepAsking = () => {
          for (let i = 0; given && i < 60; i++) {
            story.catchUp(c.trainers ? [] : [c.boss]);
            emu.runFrame();
          }
        };
        if (v.enter) {
          const inside = goTo(v.enter);
          keepAsking();
          for (let i = 0; i < 8 && inside && where()?.mapId === v.enter.map; i++) press('DOWN', 16, 40);
          run(60);
        } else {
          if (v.first) {
            goTo(v.first);
            keepAsking();
          }
          goTo(v);
        }
        if (where()?.mapId !== v.map) {
          check(false, `${name}: no llega (${JSON.stringify(where())})`);
          continue;
        }
        if (!v.enter) keepAsking();
        let scene = inScene();
        present.push(people());
        if (!given && !scene && !v.open && !c.trainers) {
          let gifts = 0;
          for (let i = 0; i < 60; i++) {
            gifts += story.catchUp([c.boss]).length;
            emu.runFrame();
          }
          check(gifts === 0, `${name}: estando ya allí, no se da`);
        } else if (!given && !v.open && !c.trainers) console.log(`\n      ${name}: la escena salta al entrar; no se puede mirar si, estando ya allí, se da`);
        for (let i = 0; i < (v.walk?.[1] ?? 0) && !scene; i++) {
          press(v.walk![0], 16, 2);
          scene = inScene();
        }
        if (v.talk && !scene) {
          press('UP', 2, 20);
          press('A', 4, 10);
          scene = inScene();
        }
        shot(`${c.boss}-${n + 1}-${given ? 'dado' : 'sin-dar'}`);
        const p = where();
        console.log(
          `\n      ${when}: (${p?.x}, ${p?.y}) del mapa ${p?.mapId}, ${scene ? 'con escena' : 'tranquilo'}; personajes: ${present.at(-1)!.join(' ')}`,
        );
        const expected = given ? v.scene.after : v.scene.before;
        check(scene === expected, `${name}, ${when}: ${expected ? 'salta la escena' : 'no salta nada'}`);
        if (given && v.ends) {
          for (let i = 0; i < 600 && (busy() || i < 5); i++) press(v.with ?? 'A', 2, 14);
          run(60);
          check(!busy() && variable(v.ends[0]) >= v.ends[1], `${name}: la escena acaba bien`);
          shot(`${c.boss}-${n + 1}-acabada`);
        }
      }
      if (present.length < 2) continue;
      const [before, after] = present;
      if (v.gone)
        check(
          v.gone.every((x) => before.includes(x) && !after.includes(x)),
          `${c.boss}: ${v.what}: se van los que tienen que irse`,
        );
      if (v.arrives?.length)
        check(
          v.arrives.every((x) => after.includes(x)),
          `${c.boss}: ${v.what}: están los que tienen que estar`,
        );
    }
  }
  emu.unload();
  return failures;
}

void main().then(
  (failures) => process.exit(failures ? 1 : 0),
  (err) => {
    if (err instanceof UnavailableTest) {
      console.log('No disponible en este juego:', err.message);
      process.exit(0);
    }
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
