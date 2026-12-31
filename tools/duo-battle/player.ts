import { testing } from '../engines';
import { UnavailableTest } from '../game';
import { plugins } from '../../apps/desktop/src/plugins';
// Uno de los dos juegos de tools/duo-battle, en su propio proceso (ADR 0005). Usa el motor tal como la app: la capacidad
// DUO_BATTLE. Obedece al coordinador (cli.ts), que hace de jugadores y de sala.
import { JOYPAD, LibretroEmulator } from '@ss-link/adapter-libretro-desktop';
import {
  CapabilityRegistry,
  EventBus,
  identifyRom,
  isUnavailable,
  MEMORY,
  PortRegistry,
  ROM,
  type CoreEvents,
  type MemoryPart,
  type VideoFrame,
  romBytes,
} from '@ss-link/core';
import { moveName, BATTLE, DUO_BATTLE, PLAYER_BATTLE, type DuoPacket, EXP_SHARE, INSTANT_TEXT, LEVEL_CAP, PARTY, STORY } from '@ss-link/family-pokemon';
import { ndsSystem } from '@ss-link/system-nds';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { png } from '../headless/png';
import { findSaveButton, saveGame } from '../story/save-game';
import { type App, openApp } from './app';
import type { Answer, Order, WirePacket } from './orders';

/**
 * `speed`: como la app acelerada, el motor solo se entera de uno de cada tantos fotogramas (ADR 0021).
 * `typing`: `instant`, con el texto instantáneo (ADR 0068), como lo pide la app.
 * `drawing`: `no` si no se va a pedir ninguna captura; sin dibujar, el juego va más deprisa.
 */
const [romPath, savPath, speedText = '1', drawing = 'yes', typing = 'typed'] = process.argv.slice(2);
const speed = Math.max(1, Number(speedText));
let ticks = 0;
const received: DuoPacket[] = [];
async function main(): Promise<void> {
  if (process.env.SKIP_DEX) (globalThis as { SKIP_DEX?: boolean }).SKIP_DEX = true;
  if (process.env.SKIP_ADD) (globalThis as { SKIP_ADD?: boolean }).SKIP_ADD = true;
  const work = mkdtempSync(join(tmpdir(), 'sslink-duo-'));
  process.on('exit', () => rmSync(work, { recursive: true, force: true }));
  const rom = new Uint8Array(readFileSync(romPath));
  const id = await identifyRom(romBytes(rom), romPath, plugins);
  if (!id?.match) throw new Error('Ningún motor reconoce la ROM');
  const { gameCommands, testData } = testing(id.match, 'gameCommands', 'testData');
  const emu = new LibretroEmulator(resolve(__dirname, '..', '..', 'cores', 'melondsds_libretro.dll'), { system: work, save: work }, ndsSystem.memoryMap);
  let image: VideoFrame | null = null;
  emu.onVideo((f) => (image = { ...f, rgba: f.rgba.slice() }));
  emu.load(rom, romPath);
  emu.writeSaveRam(new Uint8Array(readFileSync(savPath)));
  const ports = new PortRegistry();
  ports.set(MEMORY, emu);
  ports.set(ROM, { read: async (offset, length) => rom.slice(offset, offset + length) });
  const capabilities = new CapabilityRegistry();
  const ctx = {
    ...id,
    match: id.match,
    locale: 'es' as const,
    capabilities,
    ports,
    events: new EventBus<CoreEvents>(),
    memory: (region?: string, part?: MemoryPart) => emu.read(region ?? 'main', part),
  };
  const engine = plugins.engines.find((e) => e.id === id.match?.engineId);
  if (!engine) throw new Error('No hay motor para esta ROM');
  engine.activate(ctx, id.match);
  let app: App | null = null;
  const [duel, party, story, expShare] = [capabilities.get(DUO_BATTLE), capabilities.get(PARTY), capabilities.get(STORY), capabilities.get(EXP_SHARE)];
  const player = capabilities.get(PLAYER_BATTLE);
  let contest = false;
  const cap = capabilities.get(LEVEL_CAP);
  const text = capabilities.get(INSTANT_TEXT);
  let offset: number | null | undefined;
  let percent: number | null = null;
  let nextFoes: { trainer: number; second?: number } | null = null;
  let state: Uint8Array | null = null;
  if (isUnavailable(party) || isUnavailable(story)) throw new UnavailableTest('Falta el equipo o la historia');
  /** Los casos a solas (`reparto`, `tope`) no lo usan: valen también donde aún no se ofrece. */
  const pair = () => {
    if (isUnavailable(duel)) throw new UnavailableTest(duel.reason);
    return duel;
  };
  const opponent = () => {
    if (isUnavailable(player)) throw new UnavailableTest(player.reason);
    return player;
  };

  const still = { x: 0, y: 0, pressed: false };
  const point = ([x, y]: [number, number]) => ({
    x: Math.round((x / 256) * 0xfffe - 0x7fff),
    y: Math.round(((y + 192) / 384) * 0xfffe - 0x7fff),
    pressed: true,
  });

  const commands = gameCommands(emu, capabilities, id.match);
  const obey = (o: Order): unknown => {
    switch (o.op) {
      case 'status':
        return commands.status();
      case 'reserve':
        return opponent().reserve();
      case 'leave':
        return opponent().surrender();
      case 'left':
        return opponent().opponentLeft();
      case 'challenge': {
        if (!opponent().prepare(o.side, { double: o.double, wager: o.wager, exp: !!o.exp }, o.team)) throw new Error('No se pudo preparar');
        contest = true;
        return opponent().start();
      }
      case 'run': {
        emu.setInput({ buttons: (o.keys ?? []).reduce((m, k) => m | (1 << JOYPAD[k as keyof typeof JOYPAD]), 0), pointer: o.touch ? point(o.touch) : still });
        const out: WirePacket[] = [];
        // Lo que llega espera al siguiente fotograma que oiga el motor, como en la sala.
        received.push(...(o.packets ?? []).map(([from, type, data]) => ({ from, type, data: new Uint8Array(Buffer.from(data, 'base64')) })));
        for (let i = 0; i < o.frames; i++) {
          const heard = ticks++ % speed === 0;
          if (heard && offset !== undefined && !isUnavailable(cap)) {
            const result = cap.apply(offset);
            if (isUnavailable(result)) throw new Error(result.reason);
          }
          if (heard && typing === 'instant') {
            const can = isUnavailable(text) ? text : text.apply(true);
            if (can !== true) throw new Error(can.reason);
          }
          if (heard && percent !== null && !isUnavailable(expShare)) expShare.share(percent);
          if (app && heard) app.frame();
          else if (!app && heard && o.engine !== false && !isUnavailable(duel))
            for (const p of (contest ? opponent() : duel).exchange(received.splice(0))) out.push([p.from, p.type, Buffer.from(p.data).toString('base64')]);
          if (contest) commands.trace(ticks);
          emu.runFrame(drawing !== 'no' && i === o.frames - 1);
          if (nextFoes && !isUnavailable(duel) && duel.phase() === 'challenged') {
            commands.obey({ op: 'foes', ...nextFoes });
            nextFoes = null;
          }
        }
        return isUnavailable(duel)
          ? { out, phase: 'idle', challenge: null, outcome: null }
          : { out, phase: duel.phase(), challenge: duel.challenge(), outcome: app ? null : duel.outcome() };
      }
      case 'next-foes':
        nextFoes = { trainer: o.trainer, second: o.second };
        return null;
      case 'expect':
        return pair().expect(o.partner, o.wild);
      case 'alone':
        return pair().fightAlone();
      case 'together':
        return pair().fightTogether(o.settings, o.level);
      case 'solo': {
        const alone = pair();
        if (!alone.soloSettings) throw new UnavailableTest('Sin ajustes a solas');
        return alone.soloSettings(o.settings);
      }
      case 'join':
        return pair().join(o.challenge);
      case 'beside': {
        const two = pair();
        if (!two.fightBeside) throw new UnavailableTest('Sin compañero retenido');
        return two.fightBeside(o.challenge);
      }
      case 'drop':
        return pair().drop?.();
      case 'gone':
        return pair().partnerGone();
      case 'available': {
        const a = pair().available();
        return a === true ? true : a.reason;
      }
      case 'story': {
        const run = story.run();
        return isUnavailable(run) ? run.reason : run && `${run.name} ${run.trainerId}`;
      }
      case 'saved': {
        let hash = 0x811c9dc5;
        for (const b of emu.saveRam()!) hash = Math.imul(hash ^ b, 0x01000193) >>> 0;
        return hash;
      }
      case 'cap': {
        if (isUnavailable(cap)) throw new UnavailableTest(cap.reason);
        const info = cap.apply(0);
        if (isUnavailable(info) || !info.limit) throw new Error('No hay tope');
        offset = o.level === null ? null : o.level - info.limit;
        return cap.apply(offset);
      }
      case 'share': {
        if (isUnavailable(expShare)) throw new UnavailableTest(expShare.reason);
        const can = expShare.share((percent = o.percent));
        return can === true ? true : can.reason;
      }
      case 'save-game': {
        const inMap = () => commands.obey({ op: 'where' }) !== null;
        return saveGame(emu, findSaveButton(emu, testData(id.match!).saveTouch, inMap));
      }
      case 'state':
        if (o.load) return emu.loadState(state!);
        return (state = emu.saveState()) !== null;
      case 'moves':
        return pair()
          .moves()
          .map((m) => ({ ...m, named: moveName(m.move), known: m.knows.map((id) => moveName(id)) }));
      case 'learn': {
        const [m] = pair().moves();
        return m && pair().learn(m.pid, m.move, o.instead);
      }
      case 'app':
        pair();
        app = openApp(ctx, o.url, o.name, id.match!.label, o.onMap);
        return null;
      case 'enter':
        return app!.join(o.code);
      case 'exit':
        return app!.leave();
      case 'click':
        return app!.click(o.request);
      case 'panel':
        return { panel: app!.panel(), news: app!.news(), busiest: app!.busiest(), packets: app!.packets() };
      case 'shot':
        if (drawing === 'no') throw new Error('Este juego no dibuja: no puede haber capturas');
        if (image) png(o.file, image);
        return null;
      case 'sav':
        writeFileSync(o.file, emu.saveRam()!);
        return null;
      case 'battle': {
        const battle = capabilities.get(BATTLE);
        return isUnavailable(battle) ? battle : battle.read();
      }
      case 'party':
        return isUnavailable(party) ? party : party.read();

      default:
        return commands.obey(o);
    }
  };
  process.on('disconnect', () => process.exit(0)); // quien lo mueve ya no está
  process.on('message', ({ id: n, order }: { id: number; order: Order }) => {
    let answer: Answer;
    try {
      answer = { id: n, result: obey(order) };
    } catch (err) {
      answer = { id: n, error: String((err as Error).message ?? err), skipped: err instanceof UnavailableTest };
    }
    process.send!(answer);
  });
  process.send!({ id: 0, result: id.match.label });
}

main().catch((err: Error) => {
  process.send!({ id: 0, error: err.message, skipped: err instanceof UnavailableTest });
});
