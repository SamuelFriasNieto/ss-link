import type { Memory } from '@ss-link/core';
import type { MapProgram, StoryProgram } from '../game';
import { watchField } from '../overworld/field-watch';
import { storyTables } from '../story/tables';
import { texts } from '../texts';

/** `layout`: las posiciones de los datos de prueba, escritas aparte de las del motor para no repetir sus errores. */
export function sceneChecks(emu: Memory, program: MapProgram & StoryProgram, layout: { VARS: number; FLAGS: number; NOWHERE: number }) {
  const { VARS, FLAGS, NOWHERE } = layout;
  const { field: at, manager, object, profile, badges, version, saveLayout } = program;
  const view = () => emu.read('main')!;
  const field = watchField(emu, 'main', program).read()?.at;
  if (!field) throw new Error('No encuentro el mapa en marcha');
  /** Dónde está el jugador, en la partida: el mapa en marcha lo lleva apuntado. */
  const locationAt = () => view().u32(field + at.location)!;
  const block = () => locationAt() - saveLayout.location;
  const busy = () => view().u32(field + at.taskman) !== 0;
  const write32 = (address: number, value: number) => emu.write('main', address, new Uint8Array(Uint32Array.of(value).buffer));
  const setVar = (id: number, value: number) => emu.write('main', block() + VARS + 2 * (id - 0x4000), new Uint8Array(Uint16Array.of(value).buffer));
  const setBit = (address: number, bit: number, on: boolean) => {
    const value = view().u8(address)!;
    emu.write('main', address, Uint8Array.of(on ? value | (1 << bit) : value & ~(1 << bit)));
  };
  const setFlag = (flag: number, on = true) => setBit(block() + FLAGS + (flag >> 3), flag & 7, on);
  const people = (): number[] => {
    const v = view();
    const objects = v.u32(field + at.objects)!;
    const [count, first] = [v.u32(objects + manager.count)!, v.u32(objects + manager.objects)!];
    return Array.from({ length: count }, (_, i) => first + i * object.size)
      .filter((o) => v.u32(o)! & 1)
      .map((o) => v.u32(o + object.id)!);
  };

  const variable = (id: number) => view().u16(block() + VARS + 2 * (id - 0x4000))!;
  /** De qué juego del programa es la partida, por su orden en los datos. */
  const edition = () => Object.values(version).indexOf(view().u8(block() + profile.at + profile.version)!);
  const away = (give: () => void) => {
    const map = view().u32(locationAt())!;
    write32(locationAt(), NOWHERE);
    try {
      give();
    } finally {
      write32(locationAt(), map);
    }
  };
  /** Deshace en RAM la condición de victoria y prepara los requisitos de la entrega. */
  const reset = (key: string) => {
    const boss = storyTables(program, texts.es)?.bosses.find((b) => b.key === key);
    if (!boss) return;
    const badge = (bit: number, on: boolean) => setBit(block() + profile.at + badges[bit >> 3], bit & 7, on);
    if (boss.badge) badge(boss.badge.bit, false);
    if (boss.done && 'flag' in boss.done) setFlag(boss.done.flag, false);
    if (boss.done && 'var' in boss.done) setVar(boss.done.var, 0);
    for (const condition of boss.ready ?? []) {
      if ('flag' in condition) setFlag(condition.flag);
      else if ('badge' in condition) badge(condition.badge, true);
      else if ('var' in condition) setVar(condition.var, condition.min);
    }
  };
  const resetTrainer = (id: number) => setFlag(program.trainerFlagBase + id, false);
  return { reset, resetTrainer, setVar, setFlag, variable, busy, people, edition, away };
}
