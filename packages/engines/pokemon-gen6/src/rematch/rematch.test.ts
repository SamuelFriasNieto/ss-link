import { isUnavailable, unavailable } from '@ss-link/core';
import { rawPk6 } from '@ss-link/family-pokemon/testing';
import { beforeEach, describe, expect, test } from 'vitest';
import { EVENTS } from '../duo-battle/functions';
import { EVENT } from '../duo-battle/program';
import { GAME_DATA, ORAS, XY } from '../test/fake-game';
import { BLOCK, FakeMap } from '../test/fake-map';
import { readField } from '../overworld/field';
import { started } from '../readers';
import { texts } from '../texts';
import { GameRematch } from './rematch';

const [ROUTE, VIOLA_GYM] = [259, 56];
const [ALONE, PAIR, VIOLA] = [37, 88, 6];
const TRAINER_EVENT = 0x0042_4000;
const BATTLE = 0x0a00_0000;
const MANAGER = 0x08c6_1a78;

/** El mapa, con la función que crea el combate de un entrenador. El combate dura hasta que lo dice la prueba. */
class FakeRematch extends FakeMap {
  /** Con qué datos se ha creado cada combate. */
  readonly fought: { rule: number; trainer: number; other: number; flags: number; scene: number[]; parent: number }[] = [];
  private readonly misc = GAME_DATA + this.version.program.story.blocks.misc.memory;
  constructor(version = XY) {
    super(version);
    EVENTS[version.programId].make.forEach(({ value }, i) => this.w32(TRAINER_EVENT + i * 4, value));
    this.put(this.misc, new Uint8Array(0x130));
    this.put(BATTLE, new Uint8Array(0x300));
    this.calls.set(TRAINER_EVENT, ([manager, data]) => {
      expect(manager).toBe(MANAGER);
      const parent = this.currentEvent;
      this.put(BATTLE, new Uint8Array(0x300));
      this.startEvent(BATTLE);
      this.w32(BATTLE + 4, parent);
      this.fought.push({
        rule: this.bytes(data, 1)[0],
        trainer: this.r16(data + 4),
        other: this.r16(data + 6),
        flags: this.r32(data + 8),
        scene: [...this.bytes(data + 0x0c, 2)],
        parent,
      });
      return BATTLE;
    });
  }
  protected override isTheirs = (event: number): boolean => event === BATTLE || (event >= 0x0849_0000 && event < 0x0849_0200);
  /** El guion en marcha abre un combate suyo, como el de una revancha del PokéNav. */
  scriptFights() {
    const script = this.currentEvent;
    this.put(BATTLE, new Uint8Array(0x300));
    this.startEvent(BATTLE);
    this.w32(BATTLE + 4, script);
    this.modules('DllBattle');
  }
  battleEnds = () => this.startEvent(this.r32(BATTLE + 4));
  beat = (trainer: number) => this.flag(1740 + trainer);
  badge = (bit: number) => this.put(this.misc + 0x0c, [1 << bit]);
}

let game: FakeRematch;
let rematch: GameRematch;
let rules: Record<number, number | null | undefined>;

const make = () => {
  const deps = { memory: game.memory, region: 'main', version: game.version, texts: texts.es };
  return new GameRematch(deps, {
    end: () => BLOCK,
    field: () => (typeof started(deps) === 'number' ? readField(deps) : null),
    rule: (trainer) => rules[trainer],
    fighting: () => game.currentEvent === BATTLE,
  });
};
/** Fotogramas del juego y de la app. `every`: acelerado, la app solo ve uno de cada tantos. */
const run = (frames: number, { on = true, every = 1 } = {}) => {
  let last: ReturnType<GameRematch['update']> = null;
  for (let i = 0; i < frames; i++) {
    if (i % every === 0) last = rematch.update(on);
    game.tick();
  }
  return last;
};
/** Le habla y oye su frase hasta el final. */
const talk = (script: number, common = true) => {
  game.script(script, common);
  run(10);
  game.scriptEnds();
  return run(3);
};
const mon = (hp = 18) => rawPk6({ egg: false, hp });
const free = () => game.currentEvent === 0;

beforeEach(() => {
  game = new FakeRematch();
  game.enter({ map: ROUTE, x: 459, y: 467 });
  rules = { [ALONE]: 0, [PAIR]: 1, [VIOLA]: 0 };
  rematch = make();
});

describe('a quién se le pregunta', () => {
  test('a un entrenador vencido, al acabar su frase y no antes; mientras, el jugador no se mueve', () => {
    game.beat(ALONE);
    game.script(3000 + ALONE, true);
    expect(run(30)).toBeNull();
    game.scriptEnds();
    expect(run(200)).toEqual({ trainer: ALONE, leader: false });
    expect(free()).toBe(false);
    expect(game.fought).toEqual([]);
  });

  test('aunque su guion haya abierto otro evento a medias', () => {
    game.beat(ALONE);
    game.script(3000 + ALONE, true, true);
    run(10);
    game.scriptEnds();
    expect(run(3)).toEqual({ trainer: ALONE, leader: false });
  });

  test('a los dos de una pareja, que son un solo entrenador', () => {
    game.beat(PAIR);
    game.party([mon(), mon()]);
    expect(talk(3000 + PAIR)).toEqual({ trainer: PAIR, leader: false });
    rematch.answer(false);
    run(3);
    expect(talk(5000 + PAIR)).toEqual({ trainer: PAIR, leader: false });
  });

  test('a un líder, por su medalla y no por su marca', () => {
    game.enter({ map: VIOLA_GYM, x: 20, y: 43 });
    game.beat(VIOLA);
    expect(talk(2, false)).toBeNull();
    expect(free()).toBe(true);
    game.badge(0);
    expect(talk(2, false)).toEqual({ trainer: VIOLA, leader: true });
  });

  test.each([
    ['al que no se ha vencido', 3000 + ALONE + 1, true],
    ['a quien no es un entrenador', 2000, true],
    ['a quien lleva ese número en los guiones del mapa', 3000 + ALONE, false],
    ['al líder de otro mapa', 2, false],
  ])('no %s', (_, script, common) => {
    game.beat(ALONE);
    game.badge(0);
    expect(talk(script, common)).toBeNull();
    expect(free()).toBe(true);
  });

  test('tras vencerle por primera vez, no: se mira cómo estaba al empezar a hablar', () => {
    game.script(3000 + ALONE, true);
    run(5);
    game.beat(ALONE);
    run(5);
    game.scriptEnds();
    expect(run(3)).toBeNull();
    expect(free()).toBe(true);
    expect(talk(3000 + ALONE)).toEqual({ trainer: ALONE, leader: false }); // la siguiente vez, sí
  });

  test('apagado, no se toca nada del juego', () => {
    game.beat(ALONE);
    game.script(3000 + ALONE, true);
    run(20, { on: false });
    game.scriptEnds();
    run(3, { on: false });
    expect(free()).toBe(true);
    expect(game.codeWrites).toBe(0);
    expect(game.memory.read('main', { address: 0x0f20_0000, length: 4 })).toBeNull();
  });

  test('una pareja no, si solo queda uno que pueda luchar', () => {
    game.beat(PAIR);
    game.party([mon(), mon(0), rawPk6({ egg: true })]);
    expect(talk(3000 + PAIR)).toBeNull();
    run(3);
    expect(free()).toBe(true);
    game.party([mon(), mon()]);
    expect(talk(3000 + PAIR)).toEqual({ trainer: PAIR, leader: false });
  });

  test('sin saber qué combate es, no: ni mientras se lee la ROM', () => {
    game.beat(ALONE);
    for (const rule of [undefined, null, 2]) {
      rules[ALONE] = rule;
      expect(talk(3000 + ALONE)).toBeNull();
      expect(free()).toBe(true);
    }
  });
});

describe('la respuesta', () => {
  beforeEach(() => {
    game.beat(ALONE);
    talk(3000 + ALONE);
  });

  test('no: el jugador sigue, y puede volver a hablarle', () => {
    rematch.answer(false);
    expect(run(3)).toBeNull();
    expect(free()).toBe(true);
    expect(game.fought).toEqual([]);
    expect(talk(3000 + ALONE)).toEqual({ trainer: ALONE, leader: false });
  });

  test('sí: el combate del juego, una vez, que acaba solo; al volver, el jugador sigue', () => {
    rematch.answer(true);
    expect(run(5)).toBeNull();
    expect(game.fought).toEqual([{ rule: 0, trainer: ALONE, other: 0, flags: 0, scene: [0, 0], parent: 0x0f20_0040 }]);
    expect(game.currentEvent).toBe(BATTLE);
    expect(game.bytes(BATTLE + EVENT.goesHome, 1)[0]).toBe(1);
    game.battleEnds();
    expect(run(3)).toBeNull();
    expect(free()).toBe(true);
    expect(game.fought).toHaveLength(1);
  });

  test('sin nadie esperando, contestar no hace nada', () => {
    rematch.answer(false);
    run(3);
    rematch.answer(true);
    run(3);
    expect(game.fought).toEqual([]);
  });

  test('si se apaga mientras pregunta, el jugador sigue', () => {
    expect(run(3, { on: false })).toBeNull();
    expect(free()).toBe(true);
  });

  test('si la app deja de atender, el jugador se suelta solo', () => {
    for (let i = 0; i < 80; i++) game.tick();
    expect(free()).toBe(true);
  });
});

test('la pareja, con su regla, y el líder, con su escena', () => {
  game.beat(PAIR);
  game.party([mon(), mon()]);
  talk(5000 + PAIR);
  rematch.answer(true);
  run(3);
  game.battleEnds();
  run(3);
  game.enter({ map: VIOLA_GYM, x: 20, y: 43 });
  game.badge(0);
  talk(2, false);
  rematch.answer(true);
  run(3);
  expect(game.fought).toMatchObject([
    { rule: 1, trainer: PAIR, scene: [0, 0] },
    { rule: 0, trainer: VIOLA, scene: [48, 48] },
  ]);
});

test('acelerado, viendo uno de cada cinco fotogramas, no se escapa ninguna', () => {
  game.beat(ALONE);
  for (let i = 0; i < 5; i++) {
    game.script(3000 + ALONE, true);
    run(20 + i, { every: 5 });
    game.scriptEnds();
    game.tick(); // entre que acaba y el siguiente aviso, el jugador tampoco se mueve
    expect(free()).toBe(false);
    expect(run(10, { every: 5 })).toEqual({ trainer: ALONE, leader: false });
    rematch.answer(false);
    run(3);
    expect(free()).toBe(true);
  }
});

test('si su guion lleva al jugador a otro mapa, no se pregunta', () => {
  game.beat(ALONE);
  game.script(3000 + ALONE, true);
  run(10);
  game.place({ map: ROUTE + 1, x: 10, y: 10 });
  game.scriptEnds();
  expect(run(3)).toBeNull();
  expect(free()).toBe(true);
});

describe('los estados guardados', () => {
  test('uno de mientras preguntaba vuelve a preguntar; en otra sesión, también', () => {
    game.beat(ALONE);
    talk(3000 + ALONE);
    const back = game.save();
    rematch.answer(false);
    run(3);
    back();
    rematch = make();
    expect(run(3)).toEqual({ trainer: ALONE, leader: false });
    rematch.answer(true);
    run(3);
    expect(game.fought).toHaveLength(1);
  });

  test('uno de mientras hablaba, con lo nuestro puesto o sin poner, pregunta al acabar', () => {
    game.beat(ALONE);
    game.script(3000 + ALONE, true);
    const before = game.save();
    run(10);
    const during = game.save();
    game.scriptEnds();
    run(3);
    for (const back of [during, before]) {
      back();
      rematch = make();
      run(10);
      game.scriptEnds();
      expect(run(3)).toEqual({ trainer: ALONE, leader: false });
      rematch.answer(false);
      run(3);
    }
  });
});

describe('en otro programa', () => {
  test('se dice que no se sabe leer, y no se toca nada', () => {
    game.otherProgram();
    expect(rematch.update(true)).toEqual(unavailable(texts.es.cannotRead));
  });

  test('sin la función del combate, tampoco se puede', () => {
    game.w32(TRAINER_EVENT, 0);
    game.beat(ALONE);
    game.script(3000 + ALONE, true);
    expect(isUnavailable(run(5) ?? {})).toBe(true);
    game.scriptEnds();
    run(1);
    expect(free()).toBe(true);
  });
});

describe('en Rubí Omega y Zafiro Alfa', () => {
  const [ROUTE_102, WALLY] = [24, 944];
  // Mapa, guion, entrenador y medalla.
  const LEADERS = [
    ['Petra', 441, 2, 561, 0],
    ['Marcial', 428, 1, 563, 1],
    ['Erico', 440, 1, 567, 2],
    ['Candela', 429, 2, 569, 3],
    ['Norman', 439, 2, 570, 4],
    ['Alana', 442, 2, 571, 5],
    ['Vito y Leti', 443, 16, 552, 6],
    ['Plubio', 444, 1, 572, 7],
  ] as const;

  beforeEach(() => {
    game = new FakeRematch(ORAS);
    game.enter({ map: ROUTE_102, x: 100, y: 149 });
    game.party([mon(), mon()]);
    rules = { [ALONE]: 0, [WALLY]: 0 };
    rematch = make();
  });

  test('a un vencido se le pregunta, y el combate es el del juego', () => {
    game.beat(ALONE);
    expect(talk(3000 + ALONE)).toEqual({ trainer: ALONE, leader: false });
    rematch.answer(true);
    run(3);
    expect(game.fought).toMatchObject([{ rule: 0, trainer: ALONE, scene: [0, 0] }]);
    game.battleEnds();
    run(3);
    expect(free()).toBe(true);
  });

  test.each(LEADERS)('a %s, por su medalla, con su escena y su música', (_, map, script, trainer, badge) => {
    rules = { [trainer]: trainer === 552 ? 1 : 0 };
    game.enter({ map, x: 20, y: 43 });
    game.beat(trainer);
    expect(talk(script, false)).toBeNull();
    game.badge(badge);
    expect(talk(script, false)).toEqual({ trainer, leader: true });
    rematch.answer(true);
    run(3);
    expect(game.fought).toMatchObject([{ rule: rules[trainer], trainer, scene: [32 + badge, 32 + badge] }]);
  });

  test('si en la conversación ya ha habido una revancha del PokéNav, no se pregunta; la siguiente vez, sí', () => {
    game.beat(ALONE);
    game.script(3000 + ALONE, true);
    run(10);
    game.scriptFights();
    run(50);
    game.modules('DllField');
    game.battleEnds();
    run(10);
    game.scriptEnds();
    expect(run(3)).toBeNull();
    expect(free()).toBe(true);
    expect(game.fought).toEqual([]);
    expect(talk(3000 + ALONE)).toEqual({ trainer: ALONE, leader: false });
  });

  test('tampoco con un estado guardado a mitad de ese combate, en otra sesión', () => {
    game.beat(ALONE);
    game.script(3000 + ALONE, true);
    run(10);
    game.scriptFights();
    rematch = make();
    run(5);
    game.modules('DllField');
    game.battleEnds();
    run(10);
    game.scriptEnds();
    expect(run(3)).toBeNull();
    expect(free()).toBe(true);
  });

  test('a Blasco, en el Área de Combate, no: es de la historia, aunque su guion sea de los corrientes', () => {
    game.beat(WALLY);
    expect(talk(3000 + WALLY)).toBeNull();
    expect(free()).toBe(true);
  });
});
