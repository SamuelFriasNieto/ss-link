import { callTo } from '@ss-link/system-nds';
import { describe, expect, test } from 'vitest';
import { DUO_CODE as C } from '../test/fake-duo';
import { BATTLE, FIXED, findDuoCode, originalIn, TRAINER_EVENT, VERSUS_EVENT, WILD_EVENT } from './functions';

/** Un trozo de código con esas huellas en su sitio. Lo que cambia de una versión a otra va a cero. */
function part(base: number, size: number, prints: (readonly [number, string])[]) {
  const code = new Uint8Array(size);
  const dv = new DataView(code.buffer);
  for (const [at, print] of prints)
    print
      .trim()
      .split(' ')
      .forEach((half, i) => half !== '....' && dv.setUint16(at - base + i * 2, parseInt(half, 16), true));
  const word = (at: number, value: number) => dv.setUint32(at - base, value, true);
  const call = (at: number, to: number) => code.set(callTo(at, to), at - base);
  return { base, code, word, call };
}

const LOOP = 0x020052ec;
const FIRST = 0x021d7000;
function rom() {
  const { loop, ...prints } = FIXED;
  const fixed = part(0x02004000, 0x40000, [...Object.entries(prints).map(([name, print]) => [C[name as keyof typeof prints], print] as const), [LOOP, loop]]);
  fixed.call(C.netCall.at, C.netCall.to);
  fixed.call(C.fillDuo + 0x1c, C.fillVersus);
  const events = part(0x0216e000, 0x1000, [
    [C.trainerEvent, TRAINER_EVENT],
    [C.wildEvent, WILD_EVENT],
    [C.versusEvent, VERSUS_EVENT],
  ]);
  events.word(C.event.at, C.event.func);
  events.word(C.wild.at, C.wild.func);
  const battle = part(0x021b60c0, 0x40000, [
    [C.giveExp.to, BATTLE.giveExp],
    [C.giveExp.at - 4, BATTLE.giveExpCall],
    [FIRST, BATTLE.firstOrder],
    [C.expChecks.allowed - 0x0c, BATTLE.expAllowed],
    [C.expChecks.trainer - 0x02, BATTLE.trainerBonus],
    [C.catches.thrown.at - 0x0a, BATTLE.thrown],
    [C.catches.caught.at - 0x0a, BATTLE.caught],
    [C.catches.foe.at - 0x0c, BATTLE.foe],
    [C.foeMaker.at - 0x2c, BATTLE.foeMaker],
  ]);
  for (const { at, to } of Object.values(C.catches)) battle.call(at, to);
  battle.call(C.foeMaker.at, C.foeMaker.to);
  battle.call(C.catches.thrown.to + 0x22, C.removeItem);
  battle.call(C.giveExp.at, C.giveExp.to);
  battle.call(C.giveExp.to + 0x08, C.idOfMon);
  battle.call(C.giveExp.to + 0x0c, C.sideOf);
  battle.call(C.giveExp.to + 0x1e, C.teamOf);
  battle.call(C.giveExp.to + 0x2e, C.count);
  battle.word(C.orders, FIRST | 1);
  // La constante que lee la primera orden: el puntero a lo suyo.
  new DataView(battle.code.buffer).setUint16(FIRST + 2 - battle.base, 0x4900 | 0x10, true);
  battle.word(((FIRST + 2 + 4) & ~3) + 0x40, C.battleNet);
  return { fixed, events, battle };
}
const find = ({ fixed, events, battle }: ReturnType<typeof rom>) => findDuoCode(fixed, events, battle);

describe('las funciones de los combates en pareja', () => {
  test('salen todas de sus huellas', () => {
    expect(find(rom())).toEqual(C);
  });

  test('lo que hay en cada sitio que se cambia sale de su trozo, aunque se solapen', () => {
    const parts = rom();
    const at = (address: number) => originalIn(C, parts.fixed, parts.events, parts.battle)({ address, bytes: new Uint8Array(4) }).bytes;
    const inBattle = [C.giveExp.at, ...Object.values(C.catches).map((c) => c.at), ...Object.values(C.expChecks), C.foeMaker.at, C.foeMaker.seats];
    inBattle.forEach((address, i) => parts.battle.word(address & ~3, 0x11111111 + i));
    for (const address of inBattle)
      expect(at(address), address.toString(16)).toEqual(parts.battle.code.slice(address - parts.battle.base, address - parts.battle.base + 4));
    expect(new DataView(at(C.event.at).buffer).getUint32(0, true)).toBe(C.event.func);
    expect(at(C.netCall.at)).toEqual(callTo(C.netCall.at, C.netCall.to));
  });

  test('si falta una, ninguna', () => {
    const parts = rom();
    parts.fixed.word(C.fillDuo, 0);
    expect(find(parts)).toBeNull();
  });

  test('si la llamada que da la experiencia va a otro sitio, tampoco', () => {
    const parts = rom();
    parts.battle.call(C.giveExp.at, C.giveExp.to + 0x40);
    expect(find(parts)).toBeNull();
  });

  test('si el evento no lleva una función donde debe, tampoco', () => {
    const parts = rom();
    parts.events.word(C.event.at, 0);
    expect(find(parts)).toBeNull();
  });

  test('sin las de los retos, tampoco', () => {
    const [fill, event, allowed, bonus] = [rom(), rom(), rom(), rom()];
    fill.fixed.word(C.fillDuo + 0x1c, 0);
    event.events.word(C.versusEvent, 0);
    allowed.battle.word((C.expChecks.allowed & ~3) + 4, 0);
    bonus.battle.word((C.expChecks.trainer & ~3) + 4, 0);
    expect([find(fill), find(event), find(allowed), find(bonus)]).toEqual([null, null, null, null]);
  });

  test('sin la que crea al participante del primer rival, tampoco: contra uno solo, el segundo no haría nada', () => {
    const [print, call] = [rom(), rom()];
    print.battle.word(C.foeMaker.at - 0x2c, 0);
    call.battle.word(C.foeMaker.at, 0);
    expect([find(print), find(call)]).toEqual([null, null]);
  });

  test('sin las de los salvajes, ninguna: los dos juegos tienen que poder lo mismo', () => {
    const [wild, caught, spent] = [rom(), rom(), rom()];
    spent.battle.word((C.catches.thrown.to + 0x22) & ~3, 0);
    wild.events.word(C.wild.at, 0);
    caught.battle.word(C.catches.foe.at & ~3, 0);
    expect([find(wild), find(caught), find(spent)]).toEqual([null, null, null]);
  });
});
