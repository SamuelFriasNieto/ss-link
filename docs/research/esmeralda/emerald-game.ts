// Esmeralda con código nuestro dentro: cómo se le pide que ejecute una de sus funciones y cómo se ponen amigos en el mapa.
import { assemble } from '../../../packages/systems/nds/src';
import { readFileSync } from 'node:fs';
import { openGame } from '../../../tools/emerald/game';
import { Player } from '../../../tools/emerald/player';
import { find, FUNCTIONS, type Name, open, ROM, withSymbols } from './emerald-functions';

/** En la RAM, igual en las dos versiones. */
export const RAM = {
  main: 0x030022c0, block1: 0x03005d8c, objects: 0x02037350, avatar: 0x02037590, sprites: 0x02020630, locked: 0x03000f2c,
  script: 0x03000e38, fade: 0x02037fd4, freeFrom: 0x0203cf64, freeTo: 0x02040000, palettes: 0x02037714, paletteTags: 0x03000cf0,
} as const;
/** Donde acaba lo del juego en la ROM, relleno con 0xFF en las dos, y donde va lo nuestro. */
export const FREE_ROM = 0x08e3cf64;
const CODE = 0x08f00000;
const INFOS = 0x08f01000;
/** El buzón, en lo que el juego no usa de la RAM. */
const BOX = 0x0203f000;
const BOX_AT = { state: 0, func: 4, args: 8, ifAddress: 36, ifValue: 40, result: 44, done: 48 };

/** Los números de los amigos entre los personajes del mapa. */
export const FIRST = 200;
export const FRIENDS = 7;
const OBJECT = { size: 0x24, count: 16 };
const SPRITE = { size: 0x44, data: 0x2e, palette: 5 };
/** Los dibujos que el juego no usa (seis muñecos), y los de cada uno: a pie, en las dos bicis y con Surf. */
export const UNUSED_GFX = 76;
export const LOOKS = { boy: [0, 1, 63, 2], girl: [89, 90, 91, 92] };
export const SLOT = 11;

const SOURCE = `
frame:
  push {r4, r5, r6, lr}
  sub sp, #12
  ldr r4, =main
  ldr r0, [r4, #4]
  ldr r1, =CB2
  cmp r0, r1
  bne out
  ldr r5, =box
  ldr r0, [r5, #0]
  cmp r0, #1
  bne game
  movs r0, #2
  str r0, [r5, #0]
  ldr r0, [r5, #36]
  cmp r0, #0
  beq call
  ldr r0, [r0, #0]
  ldr r1, [r5, #40]
  cmp r0, r1
  bne finished
call:
  ldr r0, [r5, #24]
  str r0, [sp, #0]
  ldr r0, [r5, #28]
  str r0, [sp, #4]
  ldr r0, [r5, #32]
  str r0, [sp, #8]
  ldr r0, [r5, #8]
  ldr r1, [r5, #12]
  ldr r2, [r5, #16]
  ldr r3, [r5, #20]
  ldr r6, [r5, #4]
  LINK
  bx r6
  .back
  str r0, [r5, #44]
finished:
  ldr r0, [r5, #48]
  adds r0, #1
  str r0, [r5, #48]
  movs r0, #0
  str r0, [r5, #0]
game:
  movs r2, #46
  ldrh r0, [r4, r2]
  movs r2, #44
  ldrh r1, [r4, r2]
  ldr r6, =DoCB1
  LINK
  bx r6
  .back
out:
  add sp, #12
  pop {r4, r5, r6, pc}
.pool
save:
  push {r4, r5, r6, r7, lr}
  ldr r0, =objects
  ldr r1, =block1
  ldr r1, [r1, #0]
  ldr r2, =savedAt
  adds r1, r1, r2
  movs r2, #16
each:
  ldrb r3, [r0, #0]
  lsls r3, r3, #31
  beq copy
  ldrb r3, [r0, #8]
  subs r3, #200
  cmp r3, #7
  bhs copy
  movs r3, #0
  movs r4, #0
word:
  str r3, [r1, r4]
  adds r4, #4
  cmp r4, #36
  bne word
  movs r3, #255
  strb r3, [r1, #8]
  strb r3, [r1, #9]
  strb r3, [r1, #10]
  strb r3, [r1, #28]
  b next
copy:
  movs r4, #0
copyWord:
  ldr r3, [r0, r4]
  str r3, [r1, r4]
  adds r4, #4
  cmp r4, #36
  bne copyWord
next:
  adds r0, #36
  adds r1, #36
  subs r2, #1
  bne each
  pop {r4, r5, r6, r7, pc}
.pool
collide:
  push {r4, r5, r6, r7, lr}
  lsls r1, r1, #16
  lsrs r1, r1, #16
  lsls r2, r2, #16
  lsrs r2, r2, #16
  ldrb r7, [r0, #11]
  lsls r7, r7, #28
  lsrs r7, r7, #28
  ldr r4, =objects
  movs r5, #16
other:
  cmp r4, r0
  beq skip
  ldrb r3, [r4, #0]
  lsls r3, r3, #31
  beq skip
  ldrb r3, [r4, #8]
  subs r3, #200
  cmp r3, #7
  blo skip
  ldrh r3, [r4, #16]
  cmp r3, r1
  bne before
  ldrh r3, [r4, #18]
  cmp r3, r2
  beq height
before:
  ldrh r3, [r4, #20]
  cmp r3, r1
  bne skip
  ldrh r3, [r4, #22]
  cmp r3, r2
  bne skip
height:
  ldrb r3, [r4, #11]
  lsls r3, r3, #28
  lsrs r3, r3, #28
  beq yes
  cmp r7, #0
  beq yes
  cmp r3, r7
  beq yes
skip:
  adds r4, #36
  subs r5, #1
  bne other
  movs r0, #0
  pop {r4, r5, r6, r7, pc}
yes:
  movs r0, #1
  pop {r4, r5, r6, r7, pc}
.pool
available:
  push {r4, r5, r6, r7, lr}
  sub sp, #4
  str r3, [sp, #0]
  ldr r4, =objects
  movs r5, #0
  movs r6, #16
  movs r7, #16
slot:
  ldrb r3, [r4, #0]
  lsls r3, r3, #31
  bne used
  cmp r6, #16
  bne nextSlot
  adds r6, r5, #0
  b nextSlot
used:
  ldrb r3, [r4, #8]
  cmp r3, r0
  bne different
  ldrb r3, [r4, #9]
  cmp r3, r1
  bne different
  ldrb r3, [r4, #10]
  cmp r3, r2
  beq none
different:
  ldrb r3, [r4, #8]
  subs r3, #200
  cmp r3, #7
  bhs nextSlot
  adds r7, r5, #0
nextSlot:
  adds r4, #36
  adds r5, #1
  cmp r5, #16
  bne slot
  cmp r6, #16
  bne give
  subs r0, #200
  cmp r0, #7
  blo none
  cmp r7, #16
  beq none
  adds r5, r7, #0
  movs r0, #36
  muls r0, r7
  ldr r4, =objects
  adds r0, r0, r4
  ldr r6, =Remove
  LINK
  bx r6
  .back
  adds r6, r5, #0
give:
  ldr r3, [sp, #0]
  strb r6, [r3, #0]
  movs r0, #0
  b done
none:
  movs r0, #1
done:
  add sp, #4
  pop {r4, r5, r6, r7, pc}
`;

/**
 * En la GBA no hay `blx`: se llama con `bl` a un `bx rN`. El ensamblador de la DS no sabe hacer `bl`, así que aquí
 * se llama a mano: `LINK; bx r6` pasa a ser `bl trampolín`, con el trampolín al final.
 */
function build(symbols: Record<string, number>) {
  // Los dos huecos de cada llamada se ensamblan como dos «no hacer nada», y luego se escribe el bl encima.
  const source = SOURCE.replace(/LINK\n\s*bx r6\n\s*\.back/g, 'movs r7, r7\n  movs r7, r7') + 'tramp:\n  bx r6\n';
  const out = assemble(source, CODE, symbols);
  const code = new DataView(out.bytes.buffer);
  const nop = 0x003f; // movs r7, r7
  for (let i = 0; i + 4 <= out.bytes.length; i += 2) {
    if (code.getUint16(i, true) !== nop || code.getUint16(i + 2, true) !== nop) continue;
    const offset = (out.labels.tramp - (CODE + i + 4)) >> 1;
    code.setUint16(i, 0xf000 | ((offset >> 11) & 0x7ff), true);
    code.setUint16(i + 2, 0xf800 | (offset & 0x7ff), true);
  }
  return out;
}

export async function start(romPath: string, enRom: string, symbols: string, outDir: string, sav: string, onFrame: () => void = () => {}) {
  const [here, there] = [open(enRom), open(romPath)];
  const all = withSymbols(symbols);
  const at = Object.fromEntries((Object.keys(FUNCTIONS) as Name[]).map((n) => {
    const found = find(here, there, ...all[n]);
    if (found.length !== 1) throw new Error(`${n}: ${found.length} sitios`);
    return [n, found[0]];
  })) as Record<Name, number>;
  const game = await openGame(romPath, outDir);
  const { emu } = game;
  emu.writeSaveRam(new Uint8Array(readFileSync(sav)));
  const view = (address: number, length: number) => {
    const raw = emu.read('main', { address, length })!.raw;
    return new DataView(raw.buffer, raw.byteOffset, length);
  };
  const u8 = (a: number) => view(a, 1).getUint8(0);
  const u16 = (a: number) => view(a, 2).getUint16(0, true);
  const u32 = (a: number) => view(a, 4).getUint32(0, true);
  const words = (...v: number[]) => new Uint8Array(Uint32Array.from(v).buffer);
  const player = new Player(emu, onFrame);

  /** La tabla de dibujos: la segunda constante del final de la función que los busca, en las dos versiones en el mismo sitio. */
  const [infoAt, infoSize] = all.GetObjectEventGraphicsInfo;
  const literals = Array.from({ length: infoSize / 4 }, (_, i) => i * 4).filter((i) => here.getUint32(infoAt - ROM + i, true) === 0x08505620);
  const table = there.getUint32(at.GetObjectEventGraphicsInfo - ROM + literals[0], true);

  const code = build({
    main: RAM.main, CB2: at.CB2_Overworld | 1, box: BOX, DoCB1: at.DoCB1_Overworld | 1, Remove: at.RemoveObjectEvent | 1, objects: RAM.objects, block1: RAM.block1, savedAt: 0xa30,
  });
  const jump = (from: number, label: string) => ({ address: from, bytes: new Uint8Array(Uint16Array.of(0x4b00, 0x4718, (code.labels[label] | 1) & 0xffff, code.labels[label] >>> 16).buffer) });

  /** El mismo salto para una función de cuatro datos, que lleva el último en r3: push {r3}; ldr r3; mov r12, r3; pop {r3}; bx r12. */
  const jump4 = (from: number, label: string) => ({ address: from, bytes: new Uint8Array(Uint16Array.of(0xb408, 0x4b02, 0x469c, 0xbc08, 0x4760, 0x46c0, (code.labels[label] | 1) & 0xffff, code.labels[label] >>> 16).buffer) });

  /** Pone el código y los saltos. `own`: el que no es como el jugador, con dibujos nuestros en la paleta 11. */
  const patch = (other: 'boy' | 'girl' = 'girl') => {
    const infos = LOOKS[other].flatMap((gfx, i) => {
      const info = new Uint8Array(emu.read('main', { address: u32(table + gfx * 4), length: 0x24 })!.raw);
      info[0x0c] = (info[0x0c] & 0x70) | SLOT | 0x80; // su paleta es la 11, y que no cargue la del reflejo
      info.set([0xff, 0x11], 4); // sin paleta de reflejo: buscar la de la 11 deja el juego parado
      return [{ address: INFOS + i * 0x24, bytes: info }, { address: table + (UNUSED_GFX + i) * 4, bytes: words(INFOS + i * 0x24) }];
    });
    return emu.writeCode('main', [
      { address: CODE, bytes: code.bytes }, ...infos,
      jump(at.CB1_Overworld, 'frame'), jump(at.SaveObjectEvents, 'save'), jump(at.DoesObjectCollideWithObjectAt, 'collide'), jump4(at.GetAvailableObjectEventId, 'available'),
    ]);
  };

  const request = (func: number, args: number[], onlyIf?: { address: number; value: number }) => {
    if (u32(BOX + BOX_AT.state) !== 0) throw new Error('hay otra llamada a medias');
    const box = [0, func | 1, ...args, ...new Array(7 - args.length).fill(0), onlyIf?.address ?? 0, onlyIf?.value ?? 0, 0xffffffff];
    emu.write('main', BOX, words(...box));
    emu.write('main', BOX, words(1));
  };
  /** Pide una llamada, y devuelve lo que contesta y cuántos fotogramas ha tardado. */
  const call = (func: number, args: number[], max = 30) => {
    request(func, args);
    let frames = 0;
    while (u32(BOX) !== 0) {
      if (frames++ > max) return { result: null, frames };
      player.run(1);
    }
    return { result: u32(BOX + BOX_AT.result), frames };
  };

  const object = (i: number) => {
    const o = view(RAM.objects + i * OBJECT.size, OBJECT.size);
    return {
      i, at: RAM.objects + i * OBJECT.size, active: (o.getUint8(0) & 1) === 1, held: (o.getUint8(0) & 0x40) !== 0, finished: (o.getUint8(0) & 0x80) !== 0,
      offScreen: (o.getUint8(1) & 0x40) !== 0, isPlayer: (o.getUint8(2) & 1) === 1, sprite: o.getUint8(4), gfx: o.getUint8(5), localId: o.getUint8(8),
      map: (o.getUint8(0xa) << 8) | o.getUint8(9), elevation: o.getUint8(0xb) & 15, x: o.getInt16(0x10, true) - 7, y: o.getInt16(0x12, true) - 7,
      facing: o.getUint8(0x18) & 15, action: o.getUint8(0x1c),
    };
  };
  const objects = () => Array.from({ length: OBJECT.count }, (_, i) => object(i)).filter((o) => o.active);
  const ours = () => objects().filter((o) => o.localId >= FIRST && o.localId < FIRST + FRIENDS);

  /** Mirando hacia abajo, arriba, izquierda o derecha: las clases de movimiento 8, 7, 9 y 10. */
  const spawn = (id: number, gfx: number, x: number, y: number, elevation: number, facing = 8) =>
    call(at.SpawnSpecialObjectEventParameterized, [gfx, facing, FIRST + id, x + 7, y + 7, elevation]);
  const remove = (i: number) => call(at.RemoveObjectEvent, [RAM.objects + i * OBJECT.size]);
  /** Le da una orden sin código: escribiendo en el personaje y en su dibujo. */
  const order = (i: number, action: number) => {
    const o = RAM.objects + i * OBJECT.size;
    emu.write('main', o + 0x1c, Uint8Array.of(action));
    emu.write('main', o, Uint8Array.of((u8(o) | 0x40) & ~0x80));
    emu.write('main', RAM.sprites + u8(o + 4) * SPRITE.size + SPRITE.data + 4, Uint8Array.of(0, 0));
  };

  /** Hasta el mapa, con la partida puesta. */
  const enter = () => {
    player.until('el mapa', () => u32(RAM.main + 4) === (at.CB2_Overworld | 1) && u8(RAM.locked) === 0 && u32(0x02037318) !== 0, ['A', 'START']);
    player.run(60);
    player.knowField();
  };
  const free = () => u32(RAM.main + 4) === (at.CB2_Overworld | 1) && u8(RAM.locked) === 0 && u8(RAM.avatar + 6) === 0 && (u8(RAM.fade + 7) & 0x80) === 0;

  return { ...game, at, player, view, u8, u16, u32, words, patch, call, request, object, objects, ours, spawn, remove, order, enter, free, box: BOX, code };
}
