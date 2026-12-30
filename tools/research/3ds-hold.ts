// Investigación (#505): mantiene un juego de 3DS abierto, sin ventana, y obedece órdenes que llegan por HTTP (solo desde este
// PC). Para jugar hasta un punto mirando capturas, y para grabar el sonido frenado o no.
// Uso (desde tools/): tsx research/3ds-hold.ts <rom> <copia de main, o - para empezar de cero> <salida> [puerto]
// Después: curl -s --data "A:5 UP+B:60 wait:120 shot:casa" localhost:5505
//   BOTÓN[+BOTÓN]:n     lo pulsa n veces (direcciones: lo mantiene n fotogramas)     touch:x,y[,n]   toca y espera n
//   wait:n              n fotogramas                                                  shot:nombre     captura
//   state:n  load:n     guarda o carga un estado (en <salida>/estados)                 main:nombre     copia la partida guardada
//   slow:n              frena el sonido n veces                                        gap:n           fotogramas entre pulsaciones
//   rec:nombre[,n]      empieza a grabar, y con n, además, una miniatura de la imagen cada n fotogramas
//   film:nombre,velocidad  graba imagen y sonido en un .mp4, como lo vería el jugador a esa velocidad (hace falta ffmpeg)
//   now:n               a partir de aquí, el sonido como lo da hoy la app a n×: sin frenar y comprimido (0 lo quita)
//   stop                escribe el .wav (y las miniaturas, en un .json) y dice fotogramas y muestras
//   to:x,y              anda en línea recta, primero a lo ancho y después a lo alto; toy:x,y, al revés
//   fight:TECLA         la pulsa cada `gap` hasta que acaba el combate; dice en qué fotograma sube de nivel y en cuál acaba
//   door:mapa           las puertas de aquí llevan a ese mapa                          map:mapa,tecla  mantiene la tecla hasta cambiar a otro mapa
//   quit                cierra el juego (los nombres de las órdenes son solo eso, nombres: nunca salen de <salida>)
import { openEmulator } from '@ss-link/adapter-libretro-desktop';
import { EMULATOR, identifyRom, isUnavailable, type Key, MEMORY, PortRegistry, ROM, startSession, type Unavailable, type VideoFrame } from '@ss-link/core';
import { BATTLE, PARTY, POSITION } from '@ss-link/family-pokemon';
import { n3dsSystem } from '@ss-link/system-3ds';
import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { basename, join, resolve } from 'node:path';
import { plugins } from '../../apps/desktop/src/plugins';
import { romFile } from '../../apps/desktop/src/engine/rom-file';
import { SoundSpeed } from '../../apps/desktop/src/engine/sound-speed';
import { scenesXY } from '../engines';
import { inputState } from '../headless/input';
import { png } from '../headless/png';
import { publishedSlowdown } from './3ds-slow-published';
import { wav } from './3ds-wav';

const [romPath, savPath, outDir, port] = process.argv.slice(2);
const FPS = 59.83;
const DIRECTIONS = ['UP', 'DOWN', 'LEFT', 'RIGHT'];

async function main() {
  mkdirSync(join(outDir, 'estados'), { recursive: true });
  const work = mkdtempSync(join(outDir, 'core-'));
  const plain = { ...plugins, features: [] };
  const rom = romFile(romPath);
  const id = await identifyRom(rom, romPath, plain);
  if (!id?.match) throw new Error('Ningún motor reconoce la ROM');
  const emu = openEmulator(n3dsSystem, resolve(__dirname, '../../cores'), { system: work, save: work });
  const slow = publishedSlowdown();
  let frame: VideoFrame | null = null;
  emu.onVideo((f) => (frame = { ...f, rgba: f.rgba.slice() }));
  let parts: Int16Array[] | null = null;
  let [recorded, name, every] = [0, '', 0];
  /** Lo que se ve, en 20 × 24 grises, con cuántas muestras de sonido iban ya. */
  let seen: { frame: number; samples: number; grey: number[] }[] = [];
  let heard = 0;
  /** La velocidad a la que se comprime el sonido, como hoy en la app; 0 si no se toca. */
  let now3ds = 0;
  let squeeze = new SoundSpeed();
  let film: ChildProcess | null = null;
  const thumbnail = ({ width, height, rgba }: VideoFrame) => {
    const grey: number[] = [];
    for (let y = 0; y < 24; y++)
      for (let x = 0; x < 20; x++) {
        let sum = 0;
        for (let k = 0; k < 16; k++) {
          const at = (Math.floor(((y + ((k >> 2) + 0.5) / 4) * height) / 24) * width + Math.floor(((x + ((k & 3) + 0.5) / 4) * width) / 20)) * 4;
          sum += rgba[at] + rgba[at + 1] + rgba[at + 2];
        }
        grey.push(Math.round(sum / 48));
      }
    return grey;
  };
  emu.onAudio((s) => {
    parts?.push(now3ds ? squeeze.process(s, now3ds, false).slice() : s.slice());
    heard += s.length / 2;
  });
  emu.load(null, romPath);
  if (savPath !== '-' && !emu.writeSaveRam(readFileSync(savPath))) throw new Error('El emulador no aceptó la partida');
  const ports = new PortRegistry();
  ports.set(MEMORY, emu);
  ports.set(EMULATOR, emu);
  ports.set(ROM, rom);
  const session = startSession(id, plain, ports);
  const cap = session.ctx.capabilities;
  /** Lo que lee el motor ahora, o null. */
  const look = <T,>(what: Key<{ read(): T | Unavailable }>): T | null => {
    const reader = cap.get(what);
    const now = isUnavailable(reader) ? reader : reader.read();
    return isUnavailable(now) ? null : now;
  };
  let frames = 0;
  let gap = 24;
  const run = async (n: number, until?: () => boolean) => {
    for (let i = 0; i < n && !until?.(); i++) {
      const look = parts && every && recorded % every === 0;
      emu.runFrame(i === n - 1 || !!until || !!look);
      session.ctx.events.emit('frame', ++frames);
      if (look && frame && film) {
        if (!film.stdin!.write(frame.rgba)) await once(film.stdin!, 'drain');
      } else if (look && frame) seen.push({ frame: recorded, samples: heard, grey: thumbnail(frame) });
      if (parts) recorded++;
      if (i % 120 === 119) await new Promise((r) => setImmediate(r));
    }
  };
  const hold = (keys: string[], point?: [number, number]) => emu.setInput(inputState(keys, point, n3dsSystem.screens));
  const where = () => {
    const [at, fight, party] = [look(POSITION), look(BATTLE), look(PARTY)];
    return `f${frames} ${at ? `mapa ${at.mapId} (${at.x},${at.y})` : 'sin mapa'}${fight ? ` COMBATE ${fight.kind} ${fight.foes.map((f) => f.mons.map((m) => `${m.species}:${m.level}`)).join()}` : ''} equipo ${party?.mons.map((m) => `${m.species}:${m.level}`).join(' ') ?? '-'}`;
  };

  const obey = async (order: string): Promise<string> => {
    const [what, rest = ''] = order.split(/:(.*)/s);
    const n = Number(rest || 1);
    if (['shot', 'state', 'load', 'main', 'rec', 'film'].includes(what) && basename(rest) !== rest) return `nombre no válido: ${rest}`;
    if (what === 'wait') await run(n);
    else if (what === 'gap') gap = n;
    else if (what === 'slow') slow(n);
    else if (what === 'touch') {
      const [x, y, after = 60] = rest.split(',').map(Number);
      hold([], [x, y]);
      await run(6);
      hold([]);
      await run(after);
    } else if (what === 'shot') {
      if (frame) png(join(outDir, `${rest}.png`), frame);
    } else if (what === 'state') {
      const state = emu.saveState();
      if (!state) return 'SIN ESTADO';
      writeFileSync(join(outDir, 'estados', rest), state);
    } else if (what === 'load') {
      if (!emu.loadState(readFileSync(join(outDir, 'estados', rest)))) return 'NO CARGA';
      await run(2);
    } else if (what === 'main') {
      await run(60);
      const saved = emu.saveRam();
      if (!saved) return 'SIN PARTIDA';
      writeFileSync(join(outDir, `${rest}.main`), saved);
    } else if (what === 'now') [now3ds, squeeze] = [Number(rest), new SoundSpeed()];
    else if (what === 'film') {
      const [as, speed] = rest.split(',');
      // Si falta ffmpeg, que falle aquí y no a mitad de la grabación, que se llevaría por delante el juego abierto.
      execFileSync('ffmpeg', ['-version']);
      // Dos fotogramas del jugador por imagen: 30 por segundo.
      every = Math.round(Number(speed) * 2);
      emu.runFrame(true);
      if (!frame) return 'sin imagen';
      const { width, height } = frame as VideoFrame;
      const args = ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-r', String(FPS / 2), '-i', '-', '-c:v', 'libx264', '-crf', '20', '-threads', '2', '-pix_fmt', 'yuv420p'];
      film = spawn('ffmpeg', [...args, join(outDir, `${as}.imagen.mp4`)], { stdio: ['pipe', 'inherit', 'inherit'] });
      [parts, recorded, name, heard, seen] = [[], 0, as, 0, []];
    } else if (what === 'rec') {
      const [as, n = '0'] = rest.split(',');
      [parts, recorded, name, every, heard, seen] = [[], 0, as, Number(n), 0, []];
    }
    else if (what === 'stop') {
      if (!parts) return 'no estaba grabando';
      const samples = parts.reduce((sum, p) => sum + p.length / 2, 0);
      wav(join(outDir, `${name}.wav`), parts);
      parts = null;
      if (film) {
        const done = once(film, 'close');
        film.stdin!.end();
        await done;
        film = null;
        const [image, sound] = [join(outDir, `${name}.imagen.mp4`), join(outDir, `${name}.wav`)];
        execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', image, '-i', sound, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', join(outDir, `${name}.mp4`)]);
        for (const file of [image, sound]) rmSync(file);
      }
      if (seen.length) writeFileSync(join(outDir, `${name}.json`), JSON.stringify(seen));
      return `${name}: ${recorded} fotogramas, ${samples} muestras, ${(samples / recorded).toFixed(2)} por fotograma`;
    } else if (what === 'to' || what === 'toy') {
      const [x, y] = rest.split(',').map(Number);
      const start = look(POSITION)?.mapId;
      const walk = async (axis: 'x' | 'y', goal: number, [less, more]: [string, string]) => {
        const at = look(POSITION);
        if (!at || at[axis] === goal) return;
        hold([at[axis] > goal ? less : more, 'B']);
        const side = Math.sign(at[axis] - goal);
        await run(40 + 20 * Math.abs(at[axis] - goal), () => {
          const now = look(POSITION);
          return !now || now.mapId !== start || Math.sign(now[axis] - goal) !== side || !!look(BATTLE);
        });
        hold([]);
        await run(12);
      };
      const ways = [() => walk('x', x, ['LEFT', 'RIGHT']), () => walk('y', y, ['UP', 'DOWN'])];
      if (what === 'toy') ways.reverse();
      for (const way of ways) await way();
      const at = look(POSITION);
      if (at?.x !== x || at?.y !== y) return `no llega a (${x},${y})`;
    } else if (what === 'fight') {
      const [from, level] = [frames, () => look(BATTLE)?.player?.mons[0].level];
      const first = level();
      let [up, out] = [0, 0];
      while (out < 60 && frames - from < 6000)
        for (let i = 0; i < gap + 6; i++) {
          hold(i < 6 ? [rest] : []);
          await run(1);
          const now = level();
          if (!up && now && first && now > first) up = frames - from;
          out = look(BATTLE) ? 0 : out + 1;
        }
      return `sube en ${up}, acaba en ${frames - from - out}`;
    } else if (what === 'door') return `puertas ${JSON.stringify(scenesXY(emu).doorsTo(n))}`;
    else if (what === 'map') {
      const [map, keys] = rest.split(',');
      const from = look(POSITION)?.mapId;
      hold(keys.split('+'));
      await run(1200, () => (map === '*' ? look(POSITION)?.mapId !== from : look(POSITION)?.mapId === Number(map)));
      hold([]);
      await run(30);
    } else {
      const keys = what.split('+');
      if (keys.some((k) => DIRECTIONS.includes(k))) {
        hold(keys);
        await run(n);
        hold([]);
        await run(8);
      } else
        for (let i = 0; i < n; i++) {
          hold(keys);
          await run(6);
          hold([]);
          await run(gap);
        }
    }
    return '';
  };

  let busy = Promise.resolve();
  const server = createServer((req, res) => {
    // Un navegador siempre dice de qué página viene; curl, no. Así una web abierta no puede dar órdenes.
    if (req.headers.origin) return void res.writeHead(403).end();
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      busy = busy.then(async () => {
        const said: string[] = [];
        const start = Date.now();
        const before = frames;
        try {
          for (const order of body.split(/\s+/).filter(Boolean)) {
            if (order === 'quit') {
              res.end('adiós\n');
              session.dispose();
              emu.unload();
              rmSync(work, { recursive: true, force: true, maxRetries: 5 });
              process.exit(0);
            }
            const out = await obey(order);
            if (out) said.push(out);
          }
        } catch (e) {
          said.push(`FALLO ${(e as Error).stack}`);
        }
        await run(1);
        res.end(`${said.map((s) => `${s}\n`).join('')}${where()} · ${((frames - before) / (Math.max(1, Date.now() - start) / 1000) / FPS).toFixed(1)}×\n`);
      });
    });
  });
  server.listen(Number(port ?? 5505), '127.0.0.1', () => console.log('listo'));
}
main().catch((e) => (console.error(e), process.exit(1)));
