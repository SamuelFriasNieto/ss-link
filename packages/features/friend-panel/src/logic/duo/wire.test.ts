import { describe, expect, test } from 'vitest';
import { DUO_VERSION, parseBattleMsg, parseDuoMsg } from './wire';

const lira = { story: 'hgss', name: 'Lira', trainerId: 0x374cacc9 };
const eco = { story: 'hgss', name: 'Eco', trainerId: 7 };

describe('los mensajes de la pareja (ADR 0031)', () => {
  test.each([
    ['el estado, con partida, pareja y jefes', { v: DUO_VERSION, t: 'state', run: lira, partner: eco, beaten: ['gym-falkner'], trainers: [8, 52] }],
    [
      'el estado con lo que hay guardado',
      { v: DUO_VERSION, t: 'state', run: lira, partner: eco, beaten: ['gym-falkner'], trainers: [8, 52], saved: { beaten: ['gym-falkner'], trainers: [8] } },
    ],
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
    [
      'un estado con algo guardado que no cuadra',
      { v: DUO_VERSION, t: 'state', run: lira, partner: null, beaten: [], trainers: [], saved: { beaten: ['Pegaso!'], trainers: [] } },
    ],
    ['un estado con lo guardado a medias', { v: DUO_VERSION, t: 'state', run: lira, partner: null, beaten: [], trainers: [], saved: { beaten: [] } }],
    ['un estado sin jefes', { v: DUO_VERSION, t: 'state', run: lira, partner: null }],
    ['una respuesta sin decir sí o no', { v: DUO_VERSION, t: 'answer', taken: false }],
    ['algo que no es un objeto', 'ask'],
  ])('se descarta con %s', (_what, msg) => {
    expect(parseDuoMsg(msg)).toBeNull();
  });
});

describe('los mensajes de los combates (ADR 0057)', () => {
  const ok = [
    { v: 1, t: 'ready', able: true, battle: null },
    { v: 1, t: 'ready', able: false, battle: 'ab12' },
    { v: 1, t: 'ready', able: false, battle: null, why: 'Esta versión del juego no permite los combates en pareja' },
    { v: 1, t: 'invite', battle: 'ab12', trainers: [51], names: ['Roque'] },
    { v: 1, t: 'invite', battle: 'ab12', trainers: [51], names: ['Roque'], scene: 0x0207 },
    { v: 1, t: 'answer', battle: 'ab12', yes: true },
    { v: 1, t: 'here', battle: 'ab12' },
    { v: 1, t: 'over', battle: 'ab12' },
    {
      v: 1,
      t: 'data',
      battle: 'ab12',
      n: 3,
      ack: 2,
      p: [
        [0, 23, 'AQID'],
        [1, 17, 'Mg=='],
        [0, 22, ''],
      ],
    },
  ];

  test.each(ok)('$t se entiende, y solo con sus campos', (msg) => {
    expect(parseBattleMsg({ ...msg, otro: 1 })).toEqual(msg);
  });

  test.each([
    ['otra versión', { ...ok[0], v: 2 }],
    ['un motivo larguísimo', { ...ok[0], able: false, why: 'x'.repeat(81) }],
    ['un motivo con caracteres ocultos', { ...ok[0], able: false, why: 'a\u202eb' }],
    ['un combate sin número', { v: 1, t: 'over', battle: '' }],
    ['un número de combate raro', { v: 1, t: 'over', battle: '../x' }],
    ['tres entrenadores', { ...ok[3], trainers: [1, 2, 3] }],
    ['ningún entrenador', { ...ok[3], trainers: [] }],
    ['un entrenador imposible', { ...ok[3], trainers: [70000] }],
    ['un escenario imposible', { v: 1, t: 'invite', battle: 'ab12', trainers: [51], names: [], scene: 0x10000 }],
    ['un nombre larguísimo', { ...ok[3], names: ['x'.repeat(17)] }],
    ['un paquete de un tercero', { ...ok[8], p: [[2, 23, '']] }],
    ['un tipo que no cabe en un byte', { ...ok[8], p: [[0, 256, '']] }],
    ['algo que no es base64', { ...ok[8], p: [[0, 23, 'A*==']] }],
    ['un paquete enorme', { ...ok[8], p: [[0, 23, 'AAAA'.repeat(600)]] }],
    ['un número de mensaje negativo', { ...ok[8], n: -1 }],
    ['algo que no es un mensaje', 'hola'],
  ])('%s se descarta entero', (_what, msg) => {
    expect(parseBattleMsg(msg)).toBeNull();
  });
});

test('valida nivel y ajustes de la pareja', () => {
  const here = { v: 1, t: 'here', battle: 'a', level: 100 };
  expect(parseBattleMsg(here)).toEqual(here);
  for (const level of [0, 101, 2.5, '20']) expect(parseBattleMsg({ ...here, level })).toBeNull();
  const settings = { difficulty: 'Harder', trainers: null, bosses: -50, at: 1 };
  const msg = { v: 1, t: 'state', run: lira, partner: eco, beaten: [], trainers: [], settings };
  expect(parseDuoMsg(msg)).toEqual(msg);
  for (const bad of [{ difficulty: 'hard' }, { at: Infinity }, { trainers: 51 }, { bosses: -50.5 }])
    expect(parseDuoMsg({ ...msg, settings: { ...settings, ...bad } })).toBeNull();
});

describe('salvajes en pareja (ADR 0050)', () => {
  const WILD = { species: [19, 16], transition: 0, music: 1116 };
  test('«puedo unirme a unos salvajes» y la invitación de unos salvajes, sin entrenadores', () => {
    expect(parseBattleMsg({ v: 1, t: 'ready', able: true, battle: null, wild: true })).toEqual({ v: 1, t: 'ready', able: true, battle: null, wild: true });
    expect(parseBattleMsg({ v: 1, t: 'invite', battle: 'ab', trainers: [], names: [], wild: WILD })).toEqual({
      v: 1,
      t: 'invite',
      battle: 'ab',
      trainers: [],
      names: [],
      wild: WILD,
    });
  });

  test.each([
    ['sin especies', { ...WILD, species: [] }],
    ['con una especie imposible', { ...WILD, species: [0] }],
    ['con la música fuera de rango', { ...WILD, music: 0x10000 }],
  ])('unos salvajes que no cuadran (%s) se descartan', (_what, wild) => {
    expect(parseBattleMsg({ v: 1, t: 'invite', battle: 'ab', trainers: [], names: [], wild })).toBeNull();
  });

  test('sin entrenadores y sin salvajes no es una invitación', () => {
    expect(parseBattleMsg({ v: 1, t: 'invite', battle: 'ab', trainers: [], names: [] })).toBeNull();
    expect(parseBattleMsg({ v: 1, t: 'ready', able: true, battle: null, wild: 'sí' })).toBeNull();
  });
});

describe('la entrada y la música de un combate con entrenadores', () => {
  const invite = { v: 1, t: 'invite', battle: 'ab', trainers: [51], names: ['Roque'] };
  test('la invitación las lleva; una app anterior no las manda', () => {
    expect(parseBattleMsg({ ...invite, intro: { transition: 9, music: 1116 } })).toEqual({ ...invite, intro: { transition: 9, music: 1116 } });
    expect(parseBattleMsg(invite)).toEqual(invite);
  });

  test.each([
    ['con la música fuera de rango', { ...invite, intro: { transition: 9, music: 0x10000 } }],
    ['con la entrada negativa', { ...invite, intro: { transition: -1, music: 1 } }],
    ['sin la música', { ...invite, intro: { transition: 9 } }],
    [
      'con unos salvajes, que ya llevan las suyas',
      { ...invite, trainers: [], wild: { species: [19], transition: 0, music: 1 }, intro: { transition: 9, music: 1 } },
    ],
  ])('una invitación %s se descarta entera', (_what, msg) => {
    expect(parseBattleMsg(msg)).toBeNull();
  });
});

describe('los dos ante el mismo rival (ADR 0057)', () => {
  const invite = { v: 1, t: 'invite', battle: 'ab12', trainers: [245], names: ['Mento'] };
  test('la invitación lleva el rival compartido y si esta partida ya lo ha superado', () => {
    expect(parseBattleMsg({ ...invite, seat: 'league-will', cleared: true })).toEqual({ ...invite, seat: 'league-will', cleared: true });
    expect(parseBattleMsg({ ...invite, seat: 'league-will' })).toEqual({ ...invite, seat: 'league-will' });
  });

  test('`cleared: false` es como no decirlo', () => {
    expect(parseBattleMsg({ ...invite, seat: 'league-will', cleared: false })).toEqual({ ...invite, seat: 'league-will' });
  });

  test.each([
    ['un rival vacío', { ...invite, seat: '' }],
    ['un rival larguísimo', { ...invite, seat: 'x'.repeat(17) }],
    ['un rival con caracteres raros', { ...invite, seat: '../liga' }],
    ['un rival que no es texto', { ...invite, seat: 7 }],
    ['un «superado» que no es sí o no', { ...invite, seat: 'league-will', cleared: 'sí' }],
    ['un «superado» sin rival', { ...invite, cleared: true }],
    [
      'unos salvajes con rival',
      { v: 1, t: 'invite', battle: 'ab', trainers: [], names: [], wild: { species: [19], transition: 0, music: 1 }, seat: 'league-will' },
    ],
  ])('%s se descarta entero', (_what, msg) => {
    expect(parseBattleMsg(msg)).toBeNull();
  });
});

describe('la pareja cuenta lo que le queda por delante (ADR 0057)', () => {
  const ready = { v: 1, t: 'ready', able: true, battle: null };
  test('`ready` lleva los rivales compartidos que aún tiene por delante', () => {
    expect(parseBattleMsg({ ...ready, ahead: ['league-koga', 'league-lance'] })).toEqual({ ...ready, ahead: ['league-koga', 'league-lance'] });
  });

  test('una lista vacía es como no decirlo', () => {
    expect(parseBattleMsg({ ...ready, ahead: [] })).toEqual(ready);
    const six = { ...ready, ahead: ['a', 'b', 'c', 'd', 'e', 'f'] };
    expect(parseBattleMsg(six)).toEqual(six);
  });

  test.each([
    ['que no es una lista', { ...ready, ahead: 'league-koga' }],
    ['con un rival que no cuadra', { ...ready, ahead: ['league-koga', '../liga'] }],
    ['con más de seis', { ...ready, ahead: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }],
  ])('una lista %s se descarta entera', (_what, msg) => {
    expect(parseBattleMsg(msg)).toBeNull();
  });
});
