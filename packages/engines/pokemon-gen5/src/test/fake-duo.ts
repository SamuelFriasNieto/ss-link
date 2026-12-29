// Las direcciones de Blanco, para probar el código de los combates en pareja sin la ROM.
import type { DuoCode } from '../duo-battle/functions';

export const DUO_CODE: DuoCode = {
  send: 0x0203d390, sendTo: 0x0203d3e0, idOf: 0x020395d4, connected: 0x020399d4, getMon: 0x02017e38, calcStats: 0x020185e0, levelExp: 0x020185a0,
  levelMove: 0x02018344, setMove: 0x02018218, createMon: 0x020175a4, initMoves: 0x02017fcc, emptySetup: 0x020130dc, fillDuo: 0x02013810, recorder: 0x02013980, loadTrainer: 0x02013284, startEvent: 0x02012108,
  idOfMon: 0x021d5400, sideOf: 0x021b9a00, teamOf: 0x021b9aac, count: 0x021cb294,
  netCall: { at: 0x020052f6, to: 0x0200f734 }, trainerEvent: 0x0216e7c8, event: { at: 0x0216e878, func: 0x0216eb49 }, giveExp: { at: 0x021c525c, to: 0x021c52c8 },
  setMon: 0x02017e5c, createSetup: 0x02013090, freeSetup: 0x020130b4, wildEvent: 0x0216e778, wild: { at: 0x0216e7c4, func: 0x0216e63d },
  catches: { thrown: { at: 0x021cb7a2, to: 0x021b9050 }, caught: { at: 0x021badd6, to: 0x021b90e0 }, foe: { at: 0x021ba3be, to: 0x021b9024 } },
  fillVersus: 0x02013528, versusEvent: 0x0216e87c, expChecks: { allowed: 0x021c51cc, trainer: 0x021cb2b6 },
  foeMaker: { at: 0x021b7edc, to: 0x021cd6b0, seats: 0x021b7eec },
  removeItem: 0x02007f1c, orders: 0x021f0384, battleNet: 0x021f3b48,
};
