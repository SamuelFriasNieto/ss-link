import type { Memory } from '@ss-link/core';
import { game } from '../game';
import { watchField } from '../overworld/field-watch';
import { BOSSES } from '../story/bosses';

export function sceneChecks(emu: Memory, layout: { VARS: number; FLAGS: number; NOWHERE: number }) {
  const { VARS, FLAGS, NOWHERE } = layout;
  const view = () => emu.read('main')!;
  const field = watchField(emu, 'main', game).read()?.at;
  if (!field) throw new Error('No encuentro el mapa en marcha');
  const locationAt = () => view().u32(field + 0x20)!;
  const block = () => locationAt() - 0x1244;
  const busy = () => view().u32(field + 0x10) !== 0;
  const write32 = (address: number, value: number) => emu.write('main', address, new Uint8Array(Uint32Array.of(value).buffer));
  const setVar = (id: number, value: number) => emu.write('main', block() + VARS + 2 * (id - 0x4000), new Uint8Array(Uint16Array.of(value).buffer));
  const setFlag = (flag: number, on = true) => {
    const a = block() + FLAGS + (flag >> 3);
    const bit = 1 << (flag & 7);
    emu.write('main', a, Uint8Array.of(on ? view().u8(a)! | bit : view().u8(a)! & ~bit));
  };
  const people = (): number[] => {
    const v = view();
    const manager = v.u32(field + 0x3c)!;
    const [count, first] = [v.u32(manager + 4)!, v.u32(manager + 0x124)!];
    return Array.from({ length: count }, (_, i) => first + i * 300).filter((o) => v.u32(o)! & 1).map((o) => v.u32(o + 8)!);
  };

  const variable = (id: number) => view().u16(block() + VARS + 2 * (id - 0x4000))!;
  const edition = () => view().u8(block() + 0x74 + 28) === 7 ? 0 : 1;
  const away = (give: () => void) => {
    const map = view().u32(locationAt())!;
    write32(locationAt(), NOWHERE);
    try { give(); } finally { write32(locationAt(), map); }
  };
  /** Deshace en RAM la condición de victoria y prepara los requisitos de la entrega. */
  const reset = (key: string) => {
    const boss = BOSSES.find(b => b.key === key);
    if (!boss) return;
    const badge = (bit: number, on: boolean) => {
      const address = block() + 0x74 + (bit < 8 ? 26 : 31);
      const mask = 1 << (bit % 8);
      const value = view().u8(address)!;
      emu.write('main', address, Uint8Array.of(on ? value | mask : value & ~mask));
    };
    if (boss.badge) badge(boss.badge.bit, false);
    if (boss.done && 'flag' in boss.done) setFlag(boss.done.flag, false);
    if (boss.done && 'var' in boss.done) setVar(boss.done.var, 0);
    for (const condition of boss.ready ?? []) {
      if ('flag' in condition) setFlag(condition.flag);
      else if ('badge' in condition) badge(condition.badge, true);
      else setVar(condition.var, condition.min);
    }
  };
  const resetTrainer = (id: number) => setFlag(1360 + id, false);
  return { reset, resetTrainer, setVar, setFlag, variable, busy, people, edition, away };
}
