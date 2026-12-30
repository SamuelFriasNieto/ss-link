// Lo que `tools/story` necesita para probar la historia compartida y los guardados, con la misma forma que los demás motores.
import type { Emulator, EngineMatch, Memory } from '@ss-link/core';
import { program } from '../game';
import { PLAYER_ID } from '../overworld/field';
import { saveAt } from '../readers';
import { BOSSES as TABLE } from '../story/bosses';
import { copyIsValid, lastCopy, lastSaved } from '../story/cartridge';
import { compareSaves, LAYOUT } from './save-diff';
import { SCENES } from './scenes';
import { fieldOf, type Place, travelTo, versionOf } from './travel';
import { texts } from '../texts';
import { nameBosses } from '@ss-link/family-pokemon';

const BOSSES = nameBosses(TABLE, texts.es.story);

const playing = {
  toTheMap: [{ wait: 900 }, { press: 'START', after: 150 }, ...Array.from({ length: 5 }, () => ({ press: 'A', after: 150 })), { wait: 200 }],
  saveTouch: { x: 60, y: 140, menu: true },
  /** La bolsa y, con su flecha, los bolsillos de medicinas, de MT y MO y de bayas. */
  bagTouch: [{ x: 60, y: 92, after: 260 }, ...Array.from({ length: 3 }, () => ({ x: 131, y: 180, after: 90 }))],
};

/** Las dos copias, y dónde lleva cada una cuántas veces se ha guardado. */
const COPIES = [0, 0x24000];
const COUNT = 0x23f8c;
/** Dónde se guardó: el mapa y, detrás, X, altura y Z, con una casilla en los 16 bits altos. */
const PLACE = 0x19580;

export function savesTest(match: EngineMatch) {
  versionOf(match);
  const u32 = (bytes: Uint8Array, at: number) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(at, true);
  return {
    ...playing,
    copies: COPIES,
    alternates: false,
    isValid: copyIsValid,
    last: lastCopy,
    place(sram: Uint8Array) {
      const save = lastSaved(sram);
      return save && `${u32(save, PLACE)}: ${u32(save, PLACE + 4) >> 16}, ${u32(save, PLACE + 12) >> 16}`;
    },
    counters: (sram: Uint8Array) => COPIES.map((at) => u32(sram, at + COUNT)).join(' y '),
  };
}

/** Los pasos que quedan de Repelente. */
const REPEL = 0x21b31;
/** Un mapa en el que no espera ningún jefe. */
const NOWHERE = 0;

function storyChecks(emu: Emulator & Memory, version: ReturnType<typeof versionOf>) {
  const save = saveAt(emu.read('main')!, version);
  const field = fieldOf(emu, version.gamePointer);
  if (save === null || !field) throw new Error('No encuentro la partida ni el mapa en marcha');
  const view = () => emu.read('main')!;
  const half = (at: number, value: number) => emu.write('main', at, new Uint8Array(Uint16Array.of(value).buffer));
  const word = (at: number, value: number) => emu.write('main', at, new Uint8Array(Uint32Array.of(value).buffer));
  const varAt = (id: number) => save + LAYOUT.VARS + 2 * (id - LAYOUT.FIRST_VAR);
  const setBit = (at: number, bit: number, on: boolean) => {
    const value = view().u8(at)!;
    emu.write('main', at, Uint8Array.of(on ? value | (1 << bit) : value & ~(1 << bit)));
  };

  const setVar = (id: number, value: number) => half(varAt(id), value);
  const variable = (id: number) => view().u16(varAt(id))!;
  const setFlag = (flag: number, on = true) => setBit(save + LAYOUT.FLAGS + (flag >> 3), flag & 7, on);
  const setBadge = (bit: number, on: boolean) => setBit(save + LAYOUT.BADGES, bit, on);
  return {
    setVar,
    variable,
    setFlag,
    /** Mientras carga el mapa no hay ninguno: también está ocupado. */
    busy: () => fieldOf(emu, version.gamePointer)?.busy ?? true,
    people: () => (fieldOf(emu, version.gamePointer)?.characters ?? []).map((c) => c.uid).filter((id) => id !== PLAYER_ID),
    /** Blanco o Negro, en ese orden. */
    edition: () => (version.gameId === 'white' ? 0 : 1),
    away(give: () => void) {
      const at = field.game + program.location;
      const map = view().u32(at)!;
      word(at, NOWHERE);
      try {
        give();
      } finally {
        word(at, map);
      }
    },
    /** Deja la partida justo antes de vencer al jefe: ni medalla ni nada de lo que él cambia, y con lo que pide. */
    reset(key: string) {
      const boss = BOSSES.find((b) => b.key === key);
      if (!boss) return;
      // Un Repelente: en una cueva saltaría un salvaje antes que la escena.
      emu.write('main', save + REPEL, Uint8Array.of(250));
      if (boss.badge) setBadge(boss.badge.bit, false);
      for (const f of boss.set ?? []) setFlag(f, false);
      for (const f of boss.clear ?? []) setFlag(f);
      for (const [id] of boss.vars ?? []) setVar(id, 0);
      if (boss.done && 'flag' in boss.done) setFlag(boss.done.flag, false);
      if (boss.done && 'var' in boss.done) setVar(boss.done.var, 0);
      for (const c of boss.ready ?? []) {
        if ('flag' in c) setFlag(c.flag);
        else if ('badge' in c) setBadge(c.badge, true);
        else if ('var' in c) setVar(c.var, c.min);
      }
    },
    resetTrainer: (id: number) => setFlag(LAYOUT.TRAINER_FLAG + id, false),
  };
}

export function storyTest(engineMatch: EngineMatch) {
  const version = versionOf(engineMatch);
  return {
    ...playing,
    program: 'bw',
    storyBoss: { key: 'gym-striaton' },
    /** Uno corriente cualquiera. */
    trainer: { trainer: 106 },
    outside: { map: 317, x: 787, y: 725 },
    scenes: SCENES,
    travel(emu: Emulator & Memory, to: Place) {
      travelTo(emu, version.gamePointer, to);
    },
    checks: (emu: Emulator & Memory) => storyChecks(emu, version),
    compareSaves: (without: Uint8Array, given: Uint8Array, keys: readonly string[]) =>
      compareSaves(
        without,
        given,
        BOSSES.filter((b) => keys.includes(b.key)),
      ),
  };
}
