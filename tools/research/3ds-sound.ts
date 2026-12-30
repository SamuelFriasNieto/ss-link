// Investigación (#505): graba el sonido de Pokémon X con el juego a una velocidad y el sonido frenado otro tanto, y cuenta
// los fotogramas que tarda. Uso (desde tools/): tsx research/3ds-sound.ts <rom> <copia de main> <salida> <mapa|menu|combate|cambio> <velocidad> <freno> [segundos]
// Con un freno distinto de 1 hace falta el núcleo compilado con docs/research/3ds-sonido.patch; sin compilar, 3ds-hold.ts.
// La velocidad solo decide cuántos fotogramas del juego caben en un segundo de los del jugador.
import { isUnavailable } from '@ss-link/core';
import { BATTLE } from '@ss-link/family-pokemon';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { editTeamXY } from '../engines';
import { inputState } from '../headless/input';
import { SoundSpeed } from '../../apps/desktop/src/engine/sound-speed';
import { closeGame, play } from '../n3ds/play';
import { RATE, wav } from './3ds-wav';

const [romPath, savPath, outDir, what, speedText, slowText, secondsText] = process.argv.slice(2);
const [speed, slow, seconds] = [Number(speedText), Number(slowText), Number(secondsText ?? 12)];
const FPS = 59.83;
/** Fotogramas entre pulsaciones. */
const GAP = Number(process.env.GAP ?? 14);
const SURF = 57;
const name = `${what}-${speed}x-freno${slow}`;

/** Le dice al núcleo cuánto frenar el sonido. El de la app todavía no sabe: entonces solo vale 1. */
function slowDown(by: number, always = false): void {
  if (by === 1 && !always) return;
  const koffi = createRequire(resolve(__dirname, '../../packages/adapters/libretro-desktop/package.json'))('koffi');
  const set = koffi.load(resolve(__dirname, '../../cores/azahar_libretro.dll')).func('bool sslink_set_sound_slowdown(double slowdown)');
  if (!set(by)) throw new Error('el núcleo no acepta ese freno');
}

async function main(): Promise<void> {
  if (!['mapa', 'menu', 'combate', 'cambio'].includes(what)) throw new Error('Qué grabar: mapa, menu, combate o cambio');
  mkdirSync(outDir, { recursive: true });
  const { cap, emu, onFrame, party, position, press, run, shot } = await play(romPath, readFileSync(savPath), outDir);
  const parts: Int16Array[] = [];
  let frames = 0;
  onFrame(() => frames++);
  console.log(name, 'sitio', JSON.stringify(position()), 'equipo', party().map((m) => `${m.species}:${m.level}`).join(' '));
  shot(`${name}-inicio`);
  slowDown(slow);
  // Acelerado y sin frenar, lo que suena hoy en la app: comprimido en el tiempo.
  const today = new SoundSpeed();
  emu.onAudio((s) => void parts.push(slow === 1 && what !== 'cambio' ? today.process(s, speed, false).slice() : s.slice()));
  const heard = () => parts.reduce((n, p) => n + p.length / 2, 0);
  const cut = (label: string, from: number, to: number) => {
    const all = Int16Array.from(parts.flatMap((p) => [...p]));
    wav(join(outDir, `${name}-${label}.wav`), [all.slice(Math.max(0, Math.round(from)) * 2, Math.round(to) * 2)], RATE);
  };
  frames = 0;
  if (what === 'combate' || what === 'menu') {
    const battle = cap.get(BATTLE);
    if (isUnavailable(battle)) throw new Error(battle.reason);
    editTeamXY(emu, (mon, i) => void (i === 0 && mon.strong(SURF)));
    const level = () => party().map((m) => m.level).join();
    const before = level();
    // Con la copia guardada al sur de la Ruta 3, hacia el norte hay un combate.
    const hold = async (key: string, most: number) => {
      emu.setInput(inputState([key, 'B']));
      for (let i = 0; i < most && isUnavailable(battle.read()); i++) await run(1);
      emu.setInput(inputState([]));
      await run(20);
    };
    for (const [key, n] of [['UP', 200], ['LEFT', 150], ['UP', 200]] as const) await hold(key, n);
    for (let i = 0; i < 40 && isUnavailable(battle.read()); i++) await press('A', 14);
    const fight = battle.read();
    if (!isUnavailable(fight)) console.log(name, fight.kind, fight.foes.map((f) => `${f.trainer} ${f.mons.map((m) => `${m.species}:${m.level}`)}`).join());
    if (isUnavailable(battle.read())) {
      shot(`${name}-parado`);
      throw new Error('SIN COMBATE');
    }
    if (what === 'menu') {
      await run(Math.round((1500 + Number(process.env.LATER ?? 0)) * slow)); // la entrada; y que todas vayan por el mismo punto de la canción
      parts.length = 0;
      frames = 0;
      await run(Math.round(seconds * FPS * speed));
      shot(`${name}-fin`);
      return wav(join(outDir, `${name}.wav`), parts, RATE);
    }
    parts.length = 0;
    frames = 0;
    const mine = () => {
      const now = battle.read();
      return isUnavailable(now) ? null : now.player?.mons[0].level;
    };
    const first = mine();
    let up = 0;
    let rested = false;
    onFrame(() => {
      const now = mine();
      if (up || !now || !first || now <= first) return;
      up = heard();
      console.log(name, 'sube en el fotograma', frames);
    });
    let out = 0;
    // Pulsa siempre en los mismos fotogramas de juego: si el juego espera a un sonido, tarda más.
    for (let i = 0; i < 260 && out < 12; i++) {
      await press('A', GAP);
      // Al subir, deja sonar la melodía entera sin pulsar nada.
      if (up && !rested && !process.env.SIN_PAUSA) {
        rested = true;
        await run(Math.round(6 * FPS * speed));
        shot(`${name}-subida`);
      }
      out = isUnavailable(battle.read()) ? out + 1 : 0;
      if (i % 12 === 0) shot(`${name}-${String(i).padStart(3, '0')}`);
    }
    console.log(name, out < 12 ? 'NO TERMINA' : 'termina', 'fotogramas', frames, 'niveles', before, '->', level());
    await run(Math.round(3 * FPS * speed));
    if (up) {
      cut('subida', up, up + 5 * RATE);
      cut('subida-larga', up - 3 * RATE, up + 7 * RATE);
    }
  } else if (what === 'cambio') {
    // De una velocidad a otra cada 2 s del jugador, y a mitad, a un estado guardado a 1×.
    const state = emu.saveState()!;
    for (const [i, now] of [1, 3, 1, 5, 2, 3].entries()) {
      slowDown(now, true);
      if (i === 3) console.log(name, 'estado', emu.loadState(state));
      const from = heard();
      await run(Math.round(2 * FPS * now));
      console.log(name, `${now}×`, 'segundos oídos', ((heard() - from) / RATE).toFixed(3));
    }
  } else if (what === 'mapa') await run(Math.round(seconds * FPS * speed));
  const samples = parts.reduce((n, p) => n + p.length / 2, 0);
  let peak = 0;
  for (const p of parts) for (const v of p) peak = Math.max(peak, Math.abs(v));
  console.log(name, 'fotogramas', frames, 'muestras por fotograma', (samples / frames).toFixed(2), 'por segundo del jugador', Math.round((samples / frames) * FPS * speed), 'pico', peak);
  wav(join(outDir, `${name}.wav`), parts, 32728);
}
const start = Date.now();
main()
  .then(() => console.log(name, `${Math.round((Date.now() - start) / 1000)} s de reloj`))
  .catch((e) => (console.error(name, e), (process.exitCode = 1)))
  .finally(() => (closeGame(), process.exit()));
