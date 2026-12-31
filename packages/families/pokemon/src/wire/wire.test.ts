import { describe, expect, test } from 'vitest';
import type { Actor, Follower } from '../capabilities';
import type { PartyMon } from '../mon';
import { partyMon } from '../testing';
import {
  parseStoryKeys,
  parseTrainerNumbers,
  parseWireActor,
  parseWirePartyMon,
  parseWirePosition,
  parseWireRun,
  sameRun,
  STORY_KEYS_MAX,
  TRAINERS_MAX,
  toWireActor,
  toWirePartyMon,
  toWireRun,
  WIRE_PROTOCOL,
  type WirePartyMon,
  type WirePosition,
} from './index';

const chikorita: PartyMon = partyMon({ pid: 0xdeadbeef, species: 152, nickname: 'CHIKORITA', level: 5, hp: 20, maxHp: 20 });

describe('resumen de un Pokémon del equipo (WirePartyMon)', () => {
  test('lleva lo que muestran los paneles, con el detalle de la tarjeta (ADR 0051), y vuelve igual', () => {
    const w = toWirePartyMon({ ...chikorita, extra: 'no viaja' } as PartyMon);
    expect(w).toEqual({
      pid: 0xdeadbeef,
      species: 152,
      nickname: 'CHIKORITA',
      level: 5,
      hp: 20,
      maxHp: 20,
      details: { nature: chikorita.nature, form: 0, stats: chikorita.stats, ivs: chikorita.ivs, evs: chikorita.evs },
    });
    expect(parseWirePartyMon(JSON.parse(JSON.stringify(w)))).toEqual(w);
  });

  // Para dibujar su icono (ADR 0035): sin esto, el de un huevo sería el del Pokémon que lleva dentro.
  test('que es un huevo viaja solo si lo es, y vuelve igual', () => {
    const w = toWirePartyMon({ ...chikorita, egg: true });
    expect(w).toMatchObject({ egg: true });
    expect(parseWirePartyMon(JSON.parse(JSON.stringify(w)))).toEqual(w);
    const plain = toWirePartyMon(chikorita);
    expect(plain).not.toHaveProperty('egg');
    for (const bad of [false, 'sí', 1, null]) expect(parseWirePartyMon({ ...plain, egg: bad })).toEqual(plain);
  });

  test('el objeto que lleva viaja solo si lleva uno, y vuelve igual', () => {
    const w = toWirePartyMon({ ...chikorita, item: 249 });
    expect(w).toMatchObject({ item: 249 });
    expect(parseWirePartyMon(JSON.parse(JSON.stringify(w)))).toEqual(w);
    expect(toWirePartyMon(chikorita)).not.toHaveProperty('item');
    expect(toWirePartyMon({ ...chikorita, item: 249, egg: true })).not.toHaveProperty('item');
  });

  test.each([0, -1, 537, 1.5, '249', null])('un objeto que no existe (%j) se descarta solo él', (item) => {
    const w = toWirePartyMon(chikorita);
    expect(parseWirePartyMon({ ...w, item })).toEqual(w);
  });

  test('de un huevo no viaja el detalle, como en el juego', () => {
    expect(toWirePartyMon({ ...chikorita, egg: true })).not.toHaveProperty('details');
  });

  test('sin detalle (lo manda una versión anterior de la app) también vale', () => {
    const old = toWirePartyMon(chikorita);
    delete old.details;
    expect(parseWirePartyMon(old)).toEqual(old);
  });

  test('acepta el detalle en sus extremos', () => {
    const max = { hp: 999, atk: 999, def: 999, spa: 999, spd: 999, spe: 999 };
    const details = {
      nature: 24,
      form: 31,
      stats: max,
      ivs: { ...max, hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
      evs: { ...max, hp: 255, atk: 255, def: 0, spa: 0, spd: 0, spe: 0 },
    };
    const w = { ...toWirePartyMon(chikorita), hp: 999, maxHp: 999, details };
    expect(parseWirePartyMon(w)).toEqual(w);
  });

  const wire = toWirePartyMon(chikorita);
  const d = wire.details!;
  test.each([
    ['no es un objeto', 'basura'],
    ['naturaleza 25', { ...d, nature: 25 }],
    ['forma 32', { ...d, form: 32 }],
    ['un IV de 32', { ...d, ivs: { ...d.ivs, spe: 32 } }],
    ['un EV de 256', { ...d, evs: { ...d.evs, atk: 256 } }],
    ['un EV negativo', { ...d, evs: { ...d.evs, atk: -1 } }],
    ['una estadística 0', { ...d, stats: { ...d.stats, def: 0 } }],
    ['una estadística de 1000', { ...d, stats: { ...d.stats, def: 1000 } }],
    ['PS distintos del máximo del resumen', { ...d, stats: { ...d.stats, hp: 21 } }],
    ['le falta una estadística', { ...d, ivs: { hp: 1, atk: 1, def: 1, spa: 1, spd: 1 } }],
  ])('un detalle con %s se descarta, pero el Pokémon se queda', (_why, details) => {
    expect(parseWirePartyMon({ ...wire, details })).toEqual({ ...wire, details: undefined });
  });

  test.each([1, 123, 255])('la habilidad viaja en el detalle, por su número (%i), y vuelve igual', (ability) => {
    const w = toWirePartyMon({ ...chikorita, ability });
    expect(w.details).toEqual({ ...d, ability });
    expect(parseWirePartyMon(JSON.parse(JSON.stringify(w)))).toEqual(w);
  });

  test('sin habilidad (el 0 del juego) no se manda', () => {
    expect(toWirePartyMon({ ...chikorita, ability: 0 }).details).not.toHaveProperty('ability');
  });

  test.each([0, -1, 256, 1.5, '65', null])('una habilidad que no cuadra (%j) se descarta solo ella, y la tarjeta se queda', (ability) => {
    const parsed = parseWirePartyMon({ ...wire, details: { ...d, ability } });
    expect(parsed).toEqual(wire);
    expect(parsed?.details).not.toHaveProperty('ability');
  });

  test('del detalle solo se quedan los campos conocidos', () => {
    const parsed = parseWirePartyMon({ ...wire, details: { ...d, extra: 1, ivs: { ...d.ivs, extra: 2 } } });
    expect(parsed?.details).toEqual(d);
  });

  test('acepta los extremos válidos', () => {
    const ok: WirePartyMon[] = [
      { pid: 0, species: 1, nickname: 'A', level: 1, hp: 0, maxHp: 1 },
      { pid: 0xffffffff, species: 493, nickname: 'Ñ'.repeat(12), level: 100, hp: 999, maxHp: 999 },
    ];
    for (const w of ok) expect(parseWirePartyMon(w)).toEqual(w);
  });

  test.each([
    ['no es un objeto', 'basura'],
    ['pid negativo', { ...chikorita, pid: -1 }],
    ['pid de más de 32 bits', { ...chikorita, pid: 2 ** 32 }],
    ['especie 0', { ...chikorita, species: 0 }],
    ['especie que no existe en Gen 4', { ...chikorita, species: 494 }],
    ['nivel 0', { ...chikorita, level: 0 }],
    ['nivel 101', { ...chikorita, level: 101 }],
    ['nivel con decimales', { ...chikorita, level: 5.5 }],
    ['PS por encima del máximo', { ...chikorita, hp: 21 }],
    ['PS máximos 0', { ...chikorita, hp: 0, maxHp: 0 }],
    ['PS máximos desmesurados', { ...chikorita, hp: 1000, maxHp: 1000 }],
    ['mote vacío', { ...chikorita, nickname: '' }],
    ['mote demasiado largo', { ...chikorita, nickname: 'x'.repeat(13) }],
    ['mote con caracteres ocultos', { ...chikorita, nickname: 'CHIKO‮RITA' }],
    ['mote que no es texto', { ...chikorita, nickname: 7 }],
  ])('rechaza %s', (_why, x) => {
    expect(parseWirePartyMon(x)).toBeNull();
  });
});

describe('un Pokémon de la 5.ª generación en el resumen', () => {
  const snivy = partyMon({
    generation: 5,
    pid: 9,
    species: 495,
    nickname: 'Snivy',
    level: 5,
    hp: 18,
    maxHp: 20,
    item: 571,
    ability: 65,
    nature: 3,
    hiddenAbility: true,
  });

  test('va y vuelve igual, y dice de qué generación es', () => {
    const w = toWirePartyMon(snivy);
    expect(w).toEqual({
      generation: 5,
      pid: 9,
      species: 495,
      nickname: 'Snivy',
      level: 5,
      hp: 18,
      maxHp: 20,
      item: 571,
      details: { nature: 3, form: 0, stats: snivy.stats, ivs: snivy.ivs, evs: snivy.evs, ability: 65 },
    });
    expect(parseWirePartyMon(JSON.parse(JSON.stringify(w)))).toEqual(w);
  });

  test('también uno de una especie antigua', () => {
    const w = toWirePartyMon({ ...snivy, species: 25 });
    expect(parseWirePartyMon(w)).toEqual(w);
    expect(w.generation).toBe(5);
  });

  test('con los límites de su generación', () => {
    const w = toWirePartyMon(snivy);
    expect(parseWirePartyMon({ ...w, species: 649 })).not.toBeNull();
    expect(parseWirePartyMon({ ...w, species: 650 })).toBeNull();
    expect(parseWirePartyMon({ ...w, item: 626 })?.item).toBe(626);
    expect(parseWirePartyMon({ ...w, item: 627 })).not.toHaveProperty('item');
  });

  test.each([4, 7, '5', null])('una generación que no se conoce (%j) no se da por buena', (generation) => {
    expect(parseWirePartyMon({ ...toWirePartyMon(chikorita), generation })).toBeNull();
  });
});

// Las versiones anteriores de la app leen esto: no puede cambiar ni un byte (#344).
test('lo que se manda de uno de la 4.ª generación es lo de siempre', () => {
  const mon = partyMon({ pid: 7, species: 152, nickname: 'CHIKORITA', level: 5, hp: 20, maxHp: 20, item: 249, ability: 65 });
  const six = (n: number) => `{"hp":${n},"atk":${n},"def":${n},"spa":${n},"spd":${n},"spe":${n}}`;
  expect(JSON.stringify(toWirePartyMon(mon))).toBe(
    `{"pid":7,"species":152,"nickname":"CHIKORITA","level":5,"hp":20,"maxHp":20,"details":{"nature":7,"form":0,"stats":${six(10).replace('10', '20')},"ivs":${six(0)},"evs":${six(0)},"ability":65},"item":249}`,
  );
});

describe('posición en la red (WirePosition)', () => {
  const at: WirePosition = { protocol: WIRE_PROTOCOL, world: 'johto', mapId: 61, x: 4, y: 8 };

  test('una posición válida vuelve igual, solo con los campos conocidos', () => {
    expect(parseWirePosition({ ...at, extra: 1 })).toEqual(at);
    expect(parseWirePosition({ ...at, mapId: 65535, x: 65535, y: 0 })).toEqual({ ...at, mapId: 65535, x: 65535, y: 0 });
  });

  test.each([
    ['otro protocolo', { ...at, protocol: 2 }],
    ['sin mundo', { ...at, world: '' }],
    ['mundo con caracteres ocultos', { ...at, world: 'jo‮hto' }],
    ['mapa negativo', { ...at, mapId: -1 }],
    ['coordenada desmesurada', { ...at, x: 65536 }],
    ['coordenada con decimales', { ...at, y: 1.5 }],
    ['no es un objeto', null],
  ])('rechaza %s', (_why, x) => {
    expect(parseWirePosition(x)).toBeNull();
  });
});

describe('WireActor: cómo se ve un jugador en el mapa de los demás (ADR 0029)', () => {
  const actor: Actor = { world: 'johto', mapId: 33, x: 654, y: 408, outdoors: true, facing: 'left', look: 'girl', pace: 'run' };

  test('lo que se manda se entiende al otro lado', () => {
    expect(parseWireActor(JSON.parse(JSON.stringify(toWireActor(actor))))).toEqual({ protocol: 1, ...actor });
  });

  test('con Surf, el paso es `surf` (ADR 0029): una app anterior lo toma por «no me dibujes»', () => {
    const surfing: Actor = { ...actor, pace: 'surf' };
    expect(parseWireActor(JSON.parse(JSON.stringify(toWireActor(surfing))))).toEqual({ protocol: 1, ...surfing });
  });

  test.each(['skate', 'ride'] as const)('en patines y montado, el paso es `%s`', (pace) => {
    expect(parseWireActor(JSON.parse(JSON.stringify(toWireActor({ ...actor, pace }))))).toEqual({ protocol: 1, ...actor, pace });
  });

  describe('con la zona de coordenadas, en los juegos con varios exteriores (ADR 0029)', () => {
    test('viaja y se entiende al otro lado; sin ella, el mensaje es el de siempre', () => {
      expect(parseWireActor(JSON.parse(JSON.stringify(toWireActor({ ...actor, area: 0 }))))).toEqual({ protocol: 1, ...actor, area: 0 });
      expect(toWireActor(actor)).not.toHaveProperty('area');
      expect(parseWireActor(toWireActor(actor))).not.toHaveProperty('area');
    });

    test.each([-1, 1.5, 65536, 'x', null])('con %j se descarta entero: se le vería donde no está', (area) => {
      expect(parseWireActor({ ...toWireActor(actor), area })).toBeNull();
    });
  });

  test('solo con los campos conocidos', () => {
    expect(parseWireActor({ ...toWireActor(actor), otra: 'cosa' })).toEqual(toWireActor(actor));
    expect(toWireActor({ ...actor, otra: 'cosa' } as Actor)).toEqual(toWireActor(actor));
  });

  test.each([
    ['otro protocolo', { protocol: 2 }],
    ['un mundo vacío', { world: '' }],
    ['una casilla fuera de rango', { x: 70000 }],
    ['una casilla con decimales', { y: 1.5 }],
    ['exterior que no es sí o no', { outdoors: 1 }],
    ['una dirección que no existe', { facing: 'norte' }],
    ['un aspecto que no existe', { look: 'toString' }],
    ['un paso que no existe', { pace: 'fly' }],
    ['un paso que falta', { pace: undefined }],
  ])('con %s se descarta entero', (_name, change) => {
    expect(parseWireActor({ ...toWireActor(actor), ...change })).toBeNull();
  });

  test.each([null, undefined, 'x', 3, []])('%j no es un personaje', (x) => {
    expect(parseWireActor(x)).toBeNull();
  });

  describe('con la ropa que lleva (ADR 0029)', () => {
    const outfit = '88b91905d00932031100000000000000';

    test('va y vuelve; sin ella, no viaja', () => {
      expect(parseWireActor(JSON.parse(JSON.stringify(toWireActor({ ...actor, outfit }))))).toEqual({ protocol: 1, ...actor, outfit });
      expect(toWireActor(actor)).not.toHaveProperty('outfit');
      expect(parseWireActor(toWireActor(actor))).not.toHaveProperty('outfit');
    });

    test.each([null, 3, '', outfit.slice(1), `${outfit}0`, outfit.toUpperCase().replace('0', 'G'), `${outfit}\n`, [outfit]])(
      'si no cuadra (%j) se descarta solo ella',
      (x) => {
        expect(parseWireActor({ ...toWireActor(actor), outfit: x })).toEqual(toWireActor(actor));
      },
    );
  });

  describe('con el sitio exacto, para los mapas con altura o sin casillas (ADR 0029)', () => {
    const exact = { x: 654 * 16 + 11, y: 408 * 16 + 8, height: -24 };
    const placed: Actor = { ...actor, exact };

    test('viaja y se entiende al otro lado', () => {
      expect(parseWireActor(JSON.parse(JSON.stringify(toWireActor(placed))))).toEqual({ protocol: 1, ...placed });
    });

    test('sin él, el mensaje es el de siempre', () => {
      expect(toWireActor(actor)).not.toHaveProperty('exact');
      expect(parseWireActor(toWireActor(actor))).not.toHaveProperty('exact');
    });

    test('solo con los campos conocidos', () => {
      const sent = toWireActor({ ...actor, exact: { ...exact, otra: 'cosa' } as Actor['exact'] });
      expect(sent.exact).toEqual(exact);
      expect(parseWireActor({ ...sent, exact: { ...exact, otra: 'cosa' } })?.exact).toEqual(exact);
    });

    test.each([
      ['que no es de su casilla', { x: 700 * 16 }],
      ['con decimales', { y: 408.5 }],
      ['con una altura desmesurada', { height: 1e6 }],
      ['sin altura', { height: undefined }],
    ])('uno %s se descarta solo él: el jugador se sigue viendo', (_name, change) => {
      expect(parseWireActor({ ...toWireActor(placed), exact: { ...exact, ...change } })).toEqual(toWireActor(actor));
    });

    test.each([null, 'x', 3, []])('%j no es un sitio exacto', (x) => {
      expect(parseWireActor({ ...toWireActor(actor), exact: x })).toEqual(toWireActor(actor));
    });
  });

  describe('con el Pokémon que le sigue (ADR 0049)', () => {
    const follower: Follower = { species: 158, form: 0, female: true, shiny: true, x: 655, y: 408, facing: 'left' };
    const withMon: Actor = { ...actor, follower };

    test('viaja y se entiende al otro lado', () => {
      expect(parseWireActor(JSON.parse(JSON.stringify(toWireActor(withMon))))).toEqual({ protocol: 1, ...withMon });
    });

    test('sin él, el mensaje es el de siempre', () => {
      expect(toWireActor(actor)).not.toHaveProperty('follower');
      expect(parseWireActor(toWireActor(actor))).not.toHaveProperty('follower');
    });

    test('solo con los campos conocidos', () => {
      const sent = toWireActor({ ...actor, follower: { ...follower, otra: 'cosa' } as Follower });
      expect(sent.follower).toEqual(follower);
      expect(parseWireActor({ ...sent, follower: { ...follower, otra: 'cosa' } })?.follower).toEqual(follower);
    });

    test.each([
      ['una especie que no existe', { species: 0 }],
      ['una especie fuera de rango', { species: 100000 }],
      ['una forma rara', { form: -1 }],
      ['hembra que no es sí o no', { female: 'sí' }],
      ['variocolor que falta', { shiny: undefined }],
      ['una casilla fuera de rango', { x: 70000 }],
      ['una dirección que no existe', { facing: 'norte' }],
    ])('con %s se descarta solo él: el jugador se sigue viendo', (_name, change) => {
      expect(parseWireActor({ ...toWireActor(withMon), follower: { ...follower, ...change } })).toEqual(toWireActor(actor));
    });

    test.each([null, 'x', 3, []])('%j no es un Pokémon que sigue', (x) => {
      expect(parseWireActor({ ...toWireActor(actor), follower: x })).toEqual(toWireActor(actor));
    });
  });
});

describe('de quién es una partida (WireRun, ADR 0031)', () => {
  const run = { story: 'hgss', name: 'Lira', trainerId: 0x374cacc9 };

  test('viaja tal cual y vuelve igual, solo con los campos conocidos', () => {
    expect(parseWireRun(JSON.parse(JSON.stringify(toWireRun(run))))).toEqual(run);
    expect(parseWireRun({ ...run, otra: 'cosa' })).toEqual(run);
    expect(toWireRun({ ...run, otra: 'cosa' } as typeof run)).toEqual(run);
  });

  test('un nombre de Gen 4 con letras de otros idiomas vale', () => {
    expect(parseWireRun({ ...run, name: 'Ñandú' })).toEqual({ ...run, name: 'Ñandú' });
  });

  test.each([
    ['sin historia', { story: '' }],
    ['una historia con mayúsculas', { story: 'HGSS' }],
    ['un nombre vacío', { name: '' }],
    ['un nombre demasiado largo', { name: 'Abcdefghijklm' }],
    ['un nombre con caracteres invisibles', { name: 'Li​ra' }],
    ['un ID negativo', { trainerId: -1 }],
    ['un ID de más de 32 bits', { trainerId: 2 ** 32 }],
    ['un ID con decimales', { trainerId: 1.5 }],
  ])('se descarta con %s', (_what, change) => {
    expect(parseWireRun({ ...run, ...change })).toBeNull();
  });

  test('dos partidas son la misma si coinciden historia, nombre e ID', () => {
    expect(sameRun(run, { ...run })).toBe(true);
    expect(sameRun(run, { ...run, name: 'Eco' })).toBe(false);
    expect(sameRun(run, { ...run, trainerId: 1 })).toBe(false);
    expect(sameRun(run, { ...run, story: 'pt' })).toBe(false);
  });
});

describe('las claves de los jefes vencidos (ADR 0031)', () => {
  test('una lista de claves cortas vale, sin repetidas', () => {
    expect(parseStoryKeys(['gym-falkner', 'rival-azalea', 'gym-falkner'])).toEqual(['gym-falkner', 'rival-azalea']);
    expect(parseStoryKeys([])).toEqual([]);
  });

  test.each([
    ['algo que no es una lista', 'gym-falkner'],
    ['una clave vacía', ['']],
    ['una clave con mayúsculas', ['Gym-Falkner']],
    ['una clave larguísima', ['a'.repeat(33)]],
    ['algo que no es texto', [1]],
    ['demasiadas claves', Array.from({ length: STORY_KEYS_MAX + 1 }, (_, i) => `jefe-${i}`)],
  ])('se descarta con %s', (_what, x) => {
    expect(parseStoryKeys(x)).toBeNull();
  });
});

describe('los entrenadores corrientes vencidos (ADR 0033)', () => {
  test('una lista de números vale, ordenada y sin repetidos', () => {
    expect(parseTrainerNumbers([52, 8, 52])).toEqual([8, 52]);
    expect(parseTrainerNumbers([])).toEqual([]);
  });

  test.each([
    ['algo que no es una lista', '52'],
    ['el número 0, que no es de nadie', [0]],
    ['un número disparatado', [5000]],
    ['decimales', [1.5]],
    ['texto', ['52']],
    ['demasiados', Array.from({ length: TRAINERS_MAX + 1 }, () => 1)],
  ])('se descarta con %s', (_what, x) => {
    expect(parseTrainerNumbers(x)).toBeNull();
  });
});
