import type { Emulator, EngineMatch, Memory } from '@ss-link/core';
import { decodePartyPk5, isSoundPk5, PK5_PARTY_SIZE } from '@ss-link/family-pokemon';
import { program } from '../game';
import { saveAt } from '../readers';
import { versionOf } from './travel';

const [COUNT, FIRST] = [4, 8];
const [KARRABLAST, SHELMET, ACCELGOR] = [588, 616, 617];

/** Lo de `tools/trade`, como en la 4.ª generación. */
export const tradeTest = (match: EngineMatch) => ({
  format: 'pk5' as const,
  prepare(emu: Emulator & Memory, [first, second]: [Uint8Array, Uint8Array], lead?: Uint8Array) {
    const version = versionOf(match);
    for (let tries = 0; tries < 600; tries++, emu.runFrame()) {
      const view = emu.read('main');
      const save = view && saveAt(view, version);
      if (!view || save === null) continue;
      const at = save + program.save.party;
      const count = view.u32(at + COUNT)!;
      const mons = Array.from({ length: count }, (_, i) => view.bytes(at + FIRST + i * PK5_PARTY_SIZE, PK5_PARTY_SIZE)!);
      if (count < 1 || count > 6 || !mons.every(decodePartyPk5)) continue;
      if (lead) mons[0] = lead;
      else if (!isSoundPk5(mons[0])) mons[0] = first;
      if (count === 1) mons.push(second);
      mons.forEach((mon, i) => emu.write('main', at + FIRST + i * PK5_PARTY_SIZE, mon));
      emu.write('main', at + COUNT, Uint8Array.of(mons.length, 0, 0, 0));
      return;
    }
    throw new Error('No se encuentra el equipo: la partida no ha llegado al mapa');
  },
  mates: [KARRABLAST, SHELMET, ACCELGOR] as const,
});
