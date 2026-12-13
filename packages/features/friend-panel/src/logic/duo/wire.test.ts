import { describe, expect, test } from 'vitest';
import { DUO_VERSION, parseDuoMsg } from './wire';

const lira = { story: 'hgss', name: 'Lira', trainerId: 0x374cacc9 };
const eco = { story: 'hgss', name: 'Eco', trainerId: 7 };

describe('los mensajes de la pareja (ADR 0031)', () => {
  test.each([
    ['el estado, con partida, pareja y jefes', { v: DUO_VERSION, t: 'state', run: lira, partner: eco, beaten: ['gym-falkner'], trainers: [8, 52] }],
    ['el estado sin partida ni pareja', { v: DUO_VERSION, t: 'state', run: null, partner: null, beaten: [], trainers: [] }],
    ['pedir', { v: DUO_VERSION, t: 'ask' }],
    ['retirar la petición', { v: DUO_VERSION, t: 'cancel' }],
    ['contestar que sí', { v: DUO_VERSION, t: 'answer', yes: true, taken: false }],
    ['contestar que ya tiene pareja', { v: DUO_VERSION, t: 'answer', yes: false, taken: true }],
    ['deshacer', { v: DUO_VERSION, t: 'end' }],
  ])('%s viaja y vuelve igual', (_what, msg) => {
    expect(parseDuoMsg(JSON.parse(JSON.stringify(msg)))).toEqual(msg);
  });

  test('una app anterior no manda entrenadores: cuenta como ninguno', () => {
    expect(parseDuoMsg({ v: DUO_VERSION, t: 'state', run: lira, partner: null, beaten: [] })).toEqual({
      v: DUO_VERSION,
      t: 'state',
      run: lira,
      partner: null,
      beaten: [],
      trainers: [],
    });
  });

  test('solo con los campos conocidos', () => {
    expect(parseDuoMsg({ v: DUO_VERSION, t: 'ask', otra: 'cosa' })).toEqual({ v: DUO_VERSION, t: 'ask' });
  });

  test.each([
    ['otra versión', { v: 2, t: 'ask' }],
    ['un tipo desconocido', { v: DUO_VERSION, t: 'hola' }],
    ['un estado con una partida que no cuadra', { v: DUO_VERSION, t: 'state', run: { ...lira, trainerId: -1 }, partner: null, beaten: [] }],
    ['un estado con una pareja que no cuadra', { v: DUO_VERSION, t: 'state', run: lira, partner: { name: 'x' }, beaten: [] }],
    ['un estado con jefes que no cuadran', { v: DUO_VERSION, t: 'state', run: lira, partner: null, beaten: ['Pegaso!'] }],
    ['un estado con entrenadores que no cuadran', { v: DUO_VERSION, t: 'state', run: lira, partner: null, beaten: [], trainers: ['Joey'] }],
    ['un estado sin jefes', { v: DUO_VERSION, t: 'state', run: lira, partner: null }],
    ['una respuesta sin decir sí o no', { v: DUO_VERSION, t: 'answer', taken: false }],
    ['algo que no es un objeto', 'ask'],
  ])('se descarta con %s', (_what, msg) => {
    expect(parseDuoMsg(msg)).toBeNull();
  });
});
