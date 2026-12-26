// Uno de los dos juegos de bw-link-battle.ts, en su propio proceso (ADR 0005). Mete en el juego el conector del combate
// por conexión y obedece al coordinador. Es un prototipo de investigación: el conector definitivo irá en el motor.
import { JOYPAD, LibretroEmulator } from '@ss-link/adapter-libretro-desktop';
import { identifyRom, type VideoFrame } from '@ss-link/core';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { assemble, ndsSystem } from '@ss-link/system-nds';
import { crypt, shuffle } from '../../packages/families/pokemon/src/pk45';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { plugins } from '../../apps/desktop/src/plugins';
import { testing } from '../engines';
import { png } from '../headless/png';
import { toTheMap } from '../story/save-game';
import versions from './bw-link.json';

/** Las direcciones de cada versión, que son datos (ADR 0008): el motor las buscará por su huella. */
export type Places = Record<Exclude<keyof typeof versions.IRAS, 'battleCode'>, number> & { battleCode: number[] };
/** Lo de cada Pokémon que se pregunta al juego con su función. */
const PARAM = { species: 5, exp: 8, level: 158, hp: 160, maxHp: 161 };

const CODE = `
sendTo:
  movs r0, r1
  movs r1, r2
  movs r2, r3
  ldr r3, [sp, #0]
  b queue
send:
  movs r0, #255
queue:
  push {r4, r5, r6, r7, lr}
  ldr r4, =OUT
  ldr r5, [r4, #0]
  adds r6, r4, r5
  adds r6, #4
  strh r0, [r6, #0]
  strh r1, [r6, #2]
  strh r2, [r6, #4]
  adds r6, #8
  movs r7, #0
copy:
  cmp r7, r2
  bhs copied
  ldrb r0, [r3, r7]
  strb r0, [r6, r7]
  adds r7, #1
  b copy
copied:
  adds r2, #3
  lsrs r2, r2, #2
  lsls r2, r2, #2
  adds r5, r5, r2
  adds r5, #8
  str r5, [r4, #0]
  movs r0, #1
  pop {r4, r5, r6, r7, pc}
pump:
  push {r4, r5, r6, r7, lr}
  ldr r4, =NET_MAIN
  blx r4
  movs r4, r0
  ldr r5, =CALL
  ldr r6, [r5, #0]
  cmp r6, #0
  beq called
  sub sp, #16
  ldr r0, [r5, #20]
  str r0, [sp, #0]
  ldr r0, [r5, #24]
  str r0, [sp, #4]
  ldr r0, [r5, #28]
  str r0, [sp, #8]
  ldr r0, [r5, #32]
  str r0, [sp, #12]
  ldr r0, [r5, #4]
  ldr r1, [r5, #8]
  ldr r2, [r5, #12]
  ldr r3, [r5, #16]
  blx r6
  add sp, #16
  str r0, [r5, #36]
  movs r0, #0
  str r0, [r5, #0]
called:
  ldr r5, =IN
  ldr r6, [r5, #0]
  movs r0, #0
  str r0, [r5, #0]
  adds r5, #4
  adds r6, r5, r6
next:
  cmp r5, r6
  bhs end
  ldrh r0, [r5, #2]
  ldr r1, =FIRST
  subs r0, r0, r1
  lsls r0, r0, #3
  ldr r1, =TABLE
  adds r7, r1, r0
  ldr r3, [r7, #4]
  cmp r3, #0
  beq inPlace
  ldrh r0, [r5, #0]
  movs r1, #0
  ldrh r2, [r5, #4]
  blx r3
  cmp r0, #0
  beq inPlace
  movs r1, #0
  ldrh r2, [r5, #4]
  push {r4, r5}
  adds r5, #8
fill:
  cmp r1, r2
  bhs filled
  ldrb r3, [r5, r1]
  strb r3, [r0, r1]
  adds r1, #1
  b fill
filled:
  pop {r4, r5}
  movs r2, r0
  b deliver
inPlace:
  movs r2, r5
  adds r2, #8
deliver:
  sub sp, #8
  ldr r0, =HANDLE
  str r0, [sp, #0]
  ldrh r0, [r5, #0]
  ldrh r1, [r5, #4]
  movs r3, #0
  ldr r7, [r7, #0]
  blx r7
  add sp, #8
  ldrh r0, [r5, #4]
  adds r0, #11
  lsrs r0, r0, #2
  lsls r0, r0, #2
  adds r5, r5, r0
  b next
end:
  movs r0, r4
  pop {r4, r5, r6, r7, pc}
`;

export type Order =
  | { op: 'boot'; species: { species: number; level: number; moves: number[]; ability: number; item?: number; hp?: number }[] }
  | { op: 'install'; id: number }
  | { op: 'call'; func: number; args: number[] }
  | { op: 'step'; frames: number; keys?: string[]; touch?: [number, number]; packets?: string[]; synced?: number }
  | { op: 'read'; at: number; length: number }
  | { op: 'write'; at: number; hex: string }
  | { op: 'code'; pieces: { address: number; hex: string }[] }
  | { op: 'party'; at?: number }
  /** Lo mismo sin llamar al juego, para mirarlo durante el combate. */
  | { op: 'raw'; at?: number }
  | { op: 'save' }
  | { op: 'load' }
  | { op: 'shot'; file: string };
export interface Step {
  /** Lo que ha mandado: `[para quién][orden][tamaño]…`, en hexadecimal. */
  out: string[];
  asked: number;
  battling: boolean;
  event: number;
  frames: number;
}

const [romPath, savPath] = process.argv.slice(2);
const work = mkdtempSync(join(tmpdir(), 'sslink-bw-'));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
const raw = (h: string) => new Uint8Array(Buffer.from(h, 'hex'));
const words = (...v: number[]) => new Uint8Array(Uint32Array.from(v.map((x) => x >>> 0)).buffer);
const still = { x: 0, y: 0, pressed: false };

async function main() {
  const rom = new Uint8Array(readFileSync(romPath));
  const id = (await identifyRom(rom, romPath, plugins))!;
  const { iconTest, friendsTest } = testing(id.match!, 'iconTest', 'friendsTest');
  const found = versions[id.rom.header.gameCode as keyof typeof versions];
  if (!found) throw new Error(`No hay direcciones de ${id.rom.header.gameCode}`);
  const places = Object.fromEntries(Object.entries(found).map(([name, v]) => [name, Array.isArray(v) ? v.map(Number) : Number(v)])) as Places;
  const emu = new LibretroEmulator(resolve(__dirname, '..', '..', 'cores', 'melondsds_libretro.dll'), { system: work, save: work }, ndsSystem.memoryMap);
  let image: VideoFrame | null = null;
  emu.onVideo((f) => (image = { ...f, rgba: f.rgba.slice() }));
  emu.load(rom, romPath);
  emu.writeSaveRam(new Uint8Array(readFileSync(savPath)));
  const u32 = (at: number) => emu.read('main', { address: at, length: 4 })?.u32(at) ?? 0;
  const put = (at: number, bytes: Uint8Array) => {
    if (!emu.write('main', at, bytes)) throw new Error(`No se puede escribir en ${at.toString(16)}`);
  };
  let at = { code: 0, call: 0, handle: 0, out: 0, in: 0, spare: 0 };
  let waiting: string[] = [];
  let state: Uint8Array | null = null;
  let frames = 0;
  const run = (n: number) => {
    for (let i = 0; i < n; i++) emu.runFrame(i === n - 1);
    frames += n;
  };
  /** El trozo 93 está cargado y su módulo de red tiene ya dónde dejar lo que llegue. */
  const battling = () => {
    const [first, from, to] = [u32(places.table), ...places.battleCode];
    return first > from && first < to && u32(places.battleNet) >>> 24 === 2;
  };
  const call = (func: number, ...args: number[]) => {
    put(at.call + 4, words(...Array.from({ length: 8 }, (_, i) => args[i] ?? 0)));
    put(at.call, words(func | 1));
    for (let i = 0; i < 60 && u32(at.call); i++) run(1);
    if (u32(at.call)) throw new Error(`El juego no ha hecho la llamada ${func.toString(16)}`);
    return u32(at.call + 36);
  };
  const partyAt = () => u32(u32(places.save) + 0x98) + 0x18e00;
  const obey = (o: Order): unknown => {
    switch (o.op) {
      case 'boot': {
        const map = friendsTest(id.match!);
        toTheMap(emu, map.toTheMap);
        run(300);
        const team = o.species.map((s, i) => partyMon({ generation: 5, pid: 0x12345600 + i * 0x101, nickname: `P${s.species}`, maxHp: 150, stats: { hp: 150, atk: 90, def: 80, spa: 90, spd: 80, spe: 80 }, item: 0, ...s, hp: s.hp ?? 150, moves: s.moves.map((m) => ({ id: m, pp: 15 })) } as never));
        iconTest(id.match!).setTeam(emu, team);
        return { event: u32(u32(places.game) + 0x18), map: u32(places.game) };
      }
      case 'install': {
        const base = u32(places.free) + 0x100;
        at = { call: base, handle: base + 0x40, spare: base + 0x200, out: base + 0x400, in: base + 0x4400, code: base + 0x8400 };
        put(base, new Uint8Array(0x8400));
        const code = assemble(CODE, at.code, { NET_MAIN: places.netMain | 1, CALL: at.call, OUT: at.out, IN: at.in, TABLE: places.table, FIRST: 256, HANDLE: at.handle });
        const far = (to: number) => words(0xe59fc000, 0xe12fff1c, to | 1);
        const jump = code.labels.pump - (places.netCall + 4);
        const bl = new Uint8Array(Uint16Array.of(0xf000 | ((jump >> 12) & 0x7ff), 0xf800 | ((jump >> 1) & 0x7ff)).buffer);
        const ok = emu.writeCode('main', [
          { address: at.code, bytes: code.bytes },
          { address: places.netCall, bytes: bl },
          { address: places.send, bytes: far(code.labels.send) },
          { address: places.sendTo, bytes: far(code.labels.sendTo) },
          { address: places.idOf, bytes: words(0xe3a00000 | o.id, 0xe12fff1e) },
          { address: places.connected, bytes: words(0xe3a00002, 0xe12fff1e) },
        ]);
        if (!ok) throw new Error('No se ha podido escribir el conector');
        // Las ayudas de prueba escriben el nivel, pero no la experiencia que le toca.
        for (let i = 0; i < u32(partyAt() + 4); i++) {
          const mon = partyAt() + 8 + i * 220;
          const exp = call(places.levelExp, call(places.get, mon, PARAM.species, 0), 0, call(places.get, mon, PARAM.level, 0));
          call(places.set, mon, PARAM.exp, exp + 1);
          call(places.recalc, mon);
        }
        return at;
      }
      case 'call': return call(o.func, ...o.args);
      case 'party': {
        const from = o.at ?? partyAt();
        return Array.from({ length: Math.min(6, u32(from + 4)) }, (_, i) =>
          Object.fromEntries(Object.entries(PARAM).map(([name, n]) => [name, call(places.get, from + 8 + i * 220, n, 0)])));
      }
      case 'raw': {
        const from = o.at ?? partyAt();
        return Array.from({ length: Math.min(6, u32(from + 4)) }, (_, i) => {
          const bytes = emu.read('main', { address: from + 8 + i * 220, length: 220 })!.raw.slice();
          const dv = new DataView(bytes.buffer);
          const pid = dv.getUint32(0, true);
          crypt(bytes, 8, 0x88, dv.getUint16(6, true));
          shuffle(bytes, pid, true);
          return { species: dv.getUint16(8, true), exp: dv.getUint32(0x10, true) };
        });
      }
      case 'step': {
        if (o.synced !== undefined) put(at.handle + 0x44, new Uint8Array(Uint16Array.of(o.synced).buffer));
        waiting.push(...(o.packets ?? []));
        if (waiting.length && battling() && !u32(at.in)) {
          const all = raw(waiting.join(''));
          if (all.length > 0x3f00) throw new Error('Demasiado para una vez');
          put(at.in + 4, all);
          put(at.in, words(all.length));
          waiting = [];
        }
        emu.setInput({ buttons: (o.keys ?? []).reduce((m, k) => m | (1 << JOYPAD[k as 'A']), 0), pointer: o.touch ? { x: Math.round((o.touch[0] / 256) * 0xfffe - 0x7fff), y: Math.round(((o.touch[1] + 192) / 384) * 0xfffe - 0x7fff), pressed: true } : still });
        run(o.frames);
        const used = u32(at.out);
        const out: string[] = [];
        if (used) {
          const all = emu.read('main', { address: at.out + 4, length: used })!.raw.slice();
          const dv = new DataView(all.buffer, all.byteOffset);
          for (let i = 0; i < used; ) {
            const size = 8 + ((dv.getUint16(i + 4, true) + 3) & ~3);
            out.push(hex(all.subarray(i, i + size)));
            i += size;
          }
          put(at.out, words(0));
        }
        return { out, asked: u32(at.handle + 0x44) >>> 16, battling: battling(), event: u32(u32(places.game) + 0x18), frames } satisfies Step;
      }
      case 'read': return hex(emu.read('main', { address: o.at, length: o.length })?.raw ?? new Uint8Array());
      case 'write': return put(o.at, raw(o.hex));
      case 'code': return emu.writeCode('main', o.pieces.map((p) => ({ address: p.address, bytes: raw(p.hex) })));
      case 'save': return void (state = emu.saveState());
      case 'load': return emu.loadState(state!);
      case 'shot': {
        run(1);
        if (image) png(o.file, image);
      }
    }
  };
  process.on('message', ({ id: n, order }: { id: number; order: Order }) => {
    try {
      process.send!({ id: n, result: obey(order) });
    } catch (e) {
      process.send!({ id: n, error: (e as Error).message });
    }
  });
  process.send!({ id: 0, result: { places: places, label: id.match!.label } });
}
void main().catch((e: Error) => process.send!({ id: 0, error: e.stack }));
