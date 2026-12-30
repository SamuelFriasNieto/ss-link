import { type Storage, unavailable } from '@ss-link/core';
import type { Story, StoryBoss, StoryGift, StoryRun } from '@ss-link/family-pokemon';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Duo } from './duo';
import { DUO_VERSION } from './wire';

const NAMES: Record<string, string> = {
  'gym-falkner': 'Pegaso',
  'gym-bugsy': 'Antón',
  'gym-whitney': 'Blanca',
  'rival-azalea': 'vuestro rival en Pueblo Azalea',
};
const GOT: Record<string, string[]> = { 'gym-falkner': ['la Medalla Céfiro', 'la MT51'], 'gym-bugsy': ['la Medalla Colmena', 'la MT89'] };

/** Una partida de mentira: los jefes que tiene, y los que se le dan cuando se le pide alcanzar a otra. */
class FakeStory implements Story {
  beatenKeys: string[] = [];
  beatenTrainers: number[] = [];
  /** Si es false, el juego no está libre: no se da nada. */
  free = true;
  asked: string[][] = [];
  /** Los sitios a los que hay que ir para que siga la historia. */
  places: string[] = [];
  pending = () => (this.who ? this.places.map((place) => ({ boss: this.boss('gym-falkner')!, place })) : unavailable('Sin partida'));
  /** Lo que hay guardado en la partida; null, si el motor no lo sabe. */
  inSave: { keys: string[]; trainers: number[] } | null = { keys: [], trainers: [] };
  constructor(public who: StoryRun | null) {}
  /** Guarda dentro del juego. */
  save = () => void (this.inSave = { keys: [...this.beatenKeys], trainers: [...this.beatenTrainers] });
  /** Vuelve a lo último guardado: se cierra sin guardar, o se carga un estado de entonces. */
  goBack = () => {
    this.beatenKeys = [...this.inSave!.keys];
    this.beatenTrainers = [...this.inSave!.trainers];
  };
  saved = () => (this.who && this.inSave ? { beaten: this.inSave.keys.map((k) => this.boss(k)!), trainers: this.inSave.trainers } : unavailable('No se sabe'));
  run = () => this.who ?? unavailable('Sin partida');
  boss = (key: string): StoryBoss | null => (NAMES[key] ? { key, name: NAMES[key] } : null);
  beaten = () => (this.who ? this.beatenKeys.map((k) => this.boss(k)!) : unavailable('Sin partida'));
  trainers = () => (this.who ? this.beatenTrainers : unavailable('Sin partida'));
  catchUp(keys: readonly string[], trainers: readonly number[] = []): StoryGift[] {
    this.asked.push([...keys]);
    if (!this.free) return [];
    this.beatenTrainers = [...new Set([...this.beatenTrainers, ...trainers])].sort((a, b) => a - b);
    const gifts = keys.filter((k) => NAMES[k] && !this.beatenKeys.includes(k)).map((k) => ({ boss: this.boss(k)!, got: GOT[k] ?? [] }));
    this.beatenKeys.push(...gifts.map((g) => g.boss.key));
    return gifts;
  }
}

class MemoryStorage implements Storage {
  files = new Map<string, Uint8Array>();
  get = async (key: string) => this.files.get(key) ?? null;
  put = async (key: string, data: Uint8Array) => void this.files.set(key, data);
  savedAt = async () => null;
}

const lira: StoryRun = { story: 'hgss', name: 'Lira', trainerId: 1 };
const eco: StoryRun = { story: 'hgss', name: 'Eco', trainerId: 2 };
const kris: StoryRun = { story: 'hgss', name: 'Kris', trainerId: 3 };

interface Player {
  id: string;
  name: string;
  story: FakeStory;
  storage: MemoryStorage;
  duo: Duo;
  /** Lo que se le ha notificado. */
  notices: string[];
}

/** Una sala de mentira: lo que manda uno le llega al otro al hacer `deliver`. */
function room() {
  const players = new Map<string, Player>();
  const queue: { from: string; to: string; msg: unknown }[] = [];
  const add = (id: string, name: string, run: StoryRun | null, storage = new MemoryStorage()): Player => {
    const story = new FakeStory(run);
    const notices: string[] = [];
    const duo = new Duo({
      locale: 'es',
      story: () => story,
      storage,
      notify: (text) => void notices.push(text),
      send: (to, msg) => {
        for (const other of players.values()) if (other.id !== id && (to === '*' || to === other.id)) queue.push({ from: id, to: other.id, msg });
      },
    });
    const p = { id, name, story, storage, duo, notices };
    players.set(id, p);
    return p;
  };
  /** Todos ven a todos los demás. */
  const meet = () => {
    for (const p of players.values()) p.duo.peers([...players.values()].filter((o) => o !== p).map((o) => ({ id: o.id, name: o.name })));
  };
  const leave = (id: string) => {
    players.delete(id);
    meet();
  };
  const deliver = () => {
    while (queue.length) {
      const { from, to, msg } = queue.shift()!;
      players.get(to)?.duo.receive(from, JSON.parse(JSON.stringify(msg)));
    }
  };
  /** Pasa un poco de tiempo: cada uno mira su partida, y se entrega lo que se manden. */
  const tick = async (times = 1) => {
    for (let i = 0; i < times; i++) {
      for (const p of players.values()) p.duo.tick();
      await vi.advanceTimersByTimeAsync(10);
      deliver();
    }
  };
  return { add, meet, leave, deliver, tick, queue };
}

/** Lira y Eco en la misma sala, ya presentados. */
async function pair() {
  const r = room();
  const a = r.add('a', 'Ana', lira);
  const b = r.add('b', 'Bea', eco);
  r.meet();
  await r.tick(2);
  return { r, a, b };
}

/** Lira pide y Eco acepta. */
async function paired() {
  const s = await pair();
  s.a.duo.ask('b');
  await s.r.tick();
  s.b.duo.answer(true);
  await s.r.tick(2);
  return s;
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('quién puede emparejarse', () => {
  test('cada uno manda su partida y sus jefes a toda la sala', async () => {
    const r = room();
    const a = r.add('a', 'Ana', lira);
    a.story.beatenKeys = ['gym-falkner'];
    const sent: unknown[] = [];
    r.add('b', 'Bea', eco).duo.receive = (_from, msg) => void sent.push(msg);
    r.meet();
    await r.tick();
    expect(sent).toContainEqual({
      v: DUO_VERSION,
      t: 'state',
      run: lira,
      partner: null,
      beaten: ['gym-falkner'],
      trainers: [],
      saved: { beaten: [], trainers: [] },
    });
  });

  test('sale el botón junto a quien tiene una partida de la misma historia', async () => {
    const { a } = await pair();
    expect(a.duo.view('b')).toEqual({ state: 'none' });
  });

  test.each([
    ['él no tiene partida', null, lira],
    ['tú no tienes partida', lira, null],
    ['su partida es de otra historia', { ...eco, story: 'pt' }, lira],
  ])('no sale si %s', async (_what, theirs, mine) => {
    const r = room();
    const a = r.add('a', 'Ana', mine);
    r.add('b', 'Bea', theirs);
    r.meet();
    await r.tick(2);
    expect(a.duo.view('b')).toBeNull();
  });

  test('no sale junto a quien no ha mandado su partida (una app sin pareja)', () => {
    const r = room();
    const a = r.add('a', 'Ana', lira);
    a.duo.peers([{ id: 'c', name: 'Carla' }]);
    expect(a.duo.view('c')).toBeNull();
  });
});

describe('emparejarse', () => {
  test('al pedirlo, el otro recibe la pregunta y quien pide espera', async () => {
    const { r, a, b } = await pair();
    a.duo.ask('b');
    await r.tick();
    expect(a.duo.view('b')).toEqual({ state: 'asking' });
    expect(b.duo.panel().asked).toEqual({ id: 'a', name: 'Ana' });
  });

  test('si acepta, los dos son pareja en esta partida', async () => {
    const { a, b } = await paired();
    expect(a.duo.view('b')).toEqual({ state: 'partner' });
    expect(b.duo.view('a')).toEqual({ state: 'partner' });
    expect(b.duo.panel().asked).toBeNull();
    expect(a.duo.panel().partner).toEqual({ name: 'Bea', here: true });
  });

  test('si rechaza, se le dice a quien pidió', async () => {
    const { r, a, b } = await pair();
    a.duo.ask('b');
    await r.tick();
    b.duo.answer(false);
    await r.tick();
    expect(a.duo.view('b')).toEqual({ state: 'none' });
    expect(a.notices).toEqual(['Bea no ha aceptado']);
    expect(a.duo.panel().partner).toBeNull();
  });

  test('si el otro ya tiene pareja en su partida, no le sale nada y se le dice a quien pidió', async () => {
    const { r, a, b } = await paired();
    const c = r.add('c', 'Carla', kris);
    r.meet();
    await r.tick(2);
    c.duo.ask('b');
    await r.tick();
    expect(b.duo.panel().asked).toBeNull();
    expect(c.duo.view('b')).toEqual({ state: 'none' });
    expect(c.notices).toEqual(['Bea ya tiene pareja en su partida']);
    expect(a.duo.view('b')).toEqual({ state: 'partner' });
  });

  test('sin contestar en un minuto, la pregunta se cierra y quien pidió lo sabe', async () => {
    const { r, a, b } = await pair();
    a.duo.ask('b');
    await r.tick();
    await vi.advanceTimersByTimeAsync(60_000);
    await r.tick();
    expect(b.duo.panel().asked).toBeNull();
    expect(a.duo.view('b')).toEqual({ state: 'none' });
    expect(a.notices).toEqual(['Bea no ha aceptado']);
  });

  test('si quien pidió cancela, la pregunta se cierra', async () => {
    const { r, a, b } = await pair();
    a.duo.ask('b');
    await r.tick();
    a.duo.cancel();
    await r.tick();
    expect(b.duo.panel().asked).toBeNull();
    expect(a.duo.view('b')).toEqual({ state: 'none' });
  });

  test('si quien pidió se va de la sala, la pregunta se cierra', async () => {
    const { r, a, b } = await pair();
    a.duo.ask('b');
    await r.tick();
    r.leave('a');
    expect(b.duo.panel().asked).toBeNull();
  });

  test('aceptar tarde, cuando quien pidió ya se cansó de esperar, también empareja', async () => {
    const { r, a, b } = await pair();
    a.duo.ask('b');
    await r.tick();
    vi.advanceTimersByTime(59_000);
    b.duo.answer(true);
    await vi.advanceTimersByTimeAsync(2_000);
    a.duo.tick();
    await r.tick(2);
    expect(a.duo.view('b')).toEqual({ state: 'partner' });
    expect(b.duo.view('a')).toEqual({ state: 'partner' });
  });
});

describe('nadie se empareja sin pedirlo o aceptarlo', () => {
  test('una respuesta que nadie ha pedido no empareja ni da nada', async () => {
    const { r, a } = await pair();
    a.duo.receive('b', { v: DUO_VERSION, t: 'state', run: eco, partner: lira, beaten: ['gym-falkner'] });
    a.duo.receive('b', { v: DUO_VERSION, t: 'answer', yes: true, taken: false });
    await r.tick(3);
    expect(a.duo.panel().partner).toBeNull();
    expect(a.story.beatenKeys).toEqual([]);
    expect(a.story.asked.flat()).not.toContain('gym-falkner');
  });

  test('tras cancelar, una respuesta que se cruza no empareja a ninguno de los dos', async () => {
    const { r, a, b } = await pair();
    a.duo.ask('b');
    await r.tick();
    a.duo.cancel();
    b.duo.answer(true); // ya había pulsado «Aceptar»
    await r.tick(3);
    expect(a.duo.panel().partner).toBeNull();
    expect(b.duo.panel().partner).toBeNull();
  });

  test('si los dos se lo piden a la vez y uno acepta, al otro se le cierra la pregunta', async () => {
    const { r, a, b } = await pair();
    a.duo.ask('b');
    b.duo.ask('a');
    await r.tick();
    b.duo.answer(true);
    await r.tick(2);
    expect(a.duo.view('b')).toEqual({ state: 'partner' });
    expect(a.duo.panel().asked).toBeNull();
  });

  test('al emparejarte, a quien te lo estaba pidiendo se le dice que ya tienes pareja', async () => {
    const { r, a, b } = await pair();
    const c = r.add('c', 'Carla', kris);
    r.meet();
    await r.tick(2);
    c.duo.ask('a');
    a.duo.ask('b');
    await r.tick();
    b.duo.answer(true);
    await r.tick(2);
    expect(a.duo.panel().asked).toBeNull();
    expect(c.duo.view('a')).toEqual({ state: 'none' });
    expect(c.notices).toEqual(['Ana ya tiene pareja en su partida']);
  });

  test('si aceptas a otro mientras esperas una respuesta, tu petición se retira', async () => {
    const { r, a, b } = await pair();
    const c = r.add('c', 'Carla', kris);
    r.meet();
    await r.tick(2);
    a.duo.ask('b');
    c.duo.ask('a');
    await r.tick();
    a.duo.answer(true);
    await r.tick(2);
    expect(a.duo.view('c')).toEqual({ state: 'partner' });
    expect(b.duo.panel().asked).toBeNull();
  });

  test('un sí que llega mucho después de pedirlo ya no empareja', async () => {
    const { r, a } = await pair();
    a.duo.ask('b');
    await r.tick();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await r.tick();
    a.duo.receive('b', { v: DUO_VERSION, t: 'answer', yes: true, taken: false });
    await r.tick(2);
    expect(a.duo.panel().partner).toBeNull();
  });

  test('tras cargar otra partida, un sí a lo que se pidió con la anterior no empareja', async () => {
    const { r, a } = await pair();
    a.duo.ask('b');
    await r.tick();
    a.story.who = kris;
    await r.tick(2);
    a.duo.receive('b', { v: DUO_VERSION, t: 'answer', yes: true, taken: false });
    await r.tick(2);
    expect(a.duo.panel().partner).toBeNull();
  });

  test('si quien recibe la pregunta cambia de partida, se cierra y a quien pidió le llega que no', async () => {
    const { r, a, b } = await pair();
    a.duo.ask('b');
    await r.tick();
    b.story.who = null;
    await r.tick(2);
    expect(b.duo.panel().asked).toBeNull();
    b.story.who = eco;
    await r.tick(3);
    expect(a.duo.view('b')).toEqual({ state: 'none' });
    expect(a.notices).toEqual(['Bea no ha aceptado']);
  });

  test('si quien pidió cambia de partida, al otro se le cierra la pregunta', async () => {
    const { r, a, b } = await pair();
    a.duo.ask('b');
    await r.tick();
    a.story.who = kris;
    await r.tick(2);
    expect(b.duo.panel().asked).toBeNull();
    expect(a.duo.view('b')).toEqual({ state: 'none' });
  });

  test('si no se puede leer la pareja guardada, la ventana también se entera de que ya se puede emparejar', async () => {
    const storage = new MemoryStorage();
    storage.get = () => Promise.reject(new Error('disco'));
    const duo = new Duo({ locale: 'es', story: () => new FakeStory(lira), storage, send: () => {}, notify: () => {} });
    duo.peers([{ id: 'b', name: 'Bea' }]);
    duo.receive('b', { v: DUO_VERSION, t: 'state', run: eco, partner: null, beaten: [] });
    let seen: unknown;
    duo.onChange(() => (seen = duo.view('b')));
    duo.tick();
    await vi.advanceTimersByTimeAsync(10);
    expect(seen).toEqual({ state: 'none' });
  });

  test('un archivo de pareja dañado cuenta como sin pareja', async () => {
    const storage = new MemoryStorage();
    storage.files.set('duo/hgss-1-4c697261.json', new TextEncoder().encode('{ esto no es'));
    const r = room();
    const a = r.add('a', 'Ana', lira, storage);
    r.add('b', 'Bea', eco);
    r.meet();
    await r.tick(2);
    expect(a.duo.panel().partner).toBeNull();
    expect(a.duo.view('b')).toEqual({ state: 'none' });
  });
});

describe('compartir la historia', () => {
  test('lo que vence tu pareja llega a tu partida, y se cuenta', async () => {
    const { r, a, b } = await paired();
    b.story.beatenKeys = ['gym-falkner'];
    await r.tick(2);
    expect(a.story.beatenKeys).toEqual(['gym-falkner']);
    expect(a.notices).toEqual(['Bea ha vencido a Pegaso: tienes la Medalla Céfiro y la MT51. Guarda la partida para conservarlo.']);
  });

  test.each([
    [['rival-azalea'], 'Bea ha vencido a vuestro rival en Pueblo Azalea: ya cuenta también en tu partida. Guarda la partida para conservarlo.'],
    [
      ['gym-bugsy', 'rival-azalea'],
      'Bea ha vencido a Antón y a vuestro rival en Pueblo Azalea: tienes la Medalla Colmena y la MT89. Guarda la partida para conservarlo.',
    ],
  ])('un jefe que no da nada, o varios a la vez, también se cuentan bien: %j', async (beaten, news) => {
    const { r, a, b } = await paired();
    b.story.beatenKeys = beaten;
    await r.tick(2);
    expect(a.notices).toEqual([news]);
  });

  test('dice a dónde hay que ir mientras algo recibido espera, también sin pareja', async () => {
    const { r, a } = await paired();
    expect(a.duo.panel()).not.toHaveProperty('pending');
    let changes = 0;
    a.duo.onChange(() => void changes++);
    a.story.places = ['el gimnasio de Ciudad Canal'];
    await r.tick();
    expect(a.duo.panel().pending).toEqual(['el gimnasio de Ciudad Canal']);
    expect(changes).toBe(1);
    await r.tick();
    expect(changes).toBe(1);
    a.duo.end();
    await r.tick();
    expect(a.duo.panel()).toEqual({ asked: null, partner: null, pending: ['el gimnasio de Ciudad Canal'] });
    a.story.places = [];
    await r.tick();
    expect(a.duo.panel()).not.toHaveProperty('pending');
  });

  test('un sitio nuevo al que ir también se notifica, una sola vez por partida', async () => {
    const { r, a } = await paired();
    a.story.places = ['el gimnasio de Ciudad Canal'];
    await r.tick(2);
    a.story.places = []; // el juego no se puede leer un momento
    await r.tick();
    a.story.places = ['el gimnasio de Ciudad Canal'];
    await r.tick();
    expect(a.notices).toEqual(['Para seguir la historia, entra en el gimnasio de Ciudad Canal y vuelve a salir.']);
  });

  test('sin partida, ya no se dice', async () => {
    const { r, a } = await paired();
    a.story.places = ['el gimnasio de Ciudad Canal'];
    await r.tick();
    a.story.who = null;
    await r.tick();
    expect(a.duo.panel()).not.toHaveProperty('pending');
  });

  test('y al revés', async () => {
    const { r, a, b } = await paired();
    a.story.beatenKeys = ['gym-bugsy'];
    await r.tick(2);
    expect(b.story.beatenKeys).toEqual(['gym-bugsy']);
  });

  test('sin pareja también se llama al motor, sin pedirle nada: así puede arreglar lo que una versión anterior dejó mal', async () => {
    const { r, a } = await pair();
    a.story.asked = [];
    await r.tick(2);
    expect(a.story.asked).toEqual([[], []]);
  });

  test('sin pareja no se comparte nada', async () => {
    const { r, a, b } = await pair();
    b.story.beatenKeys = ['gym-falkner'];
    await r.tick(3);
    expect(a.story.beatenKeys).toEqual([]);
  });

  test('los entrenadores corrientes que vence tu pareja también, sin contarlos uno a uno', async () => {
    const { r, a, b } = await paired();
    b.story.beatenTrainers = [8, 52];
    a.story.beatenTrainers = [47];
    await r.tick(3);
    expect(a.story.beatenTrainers).toEqual([8, 47, 52]);
    expect(b.story.beatenTrainers).toEqual([8, 47, 52]);
    expect(a.notices).toEqual([]);
  });

  test('con el juego ocupado espera, y llega al quedar libre', async () => {
    const { r, a, b } = await paired();
    a.story.free = false;
    b.story.beatenKeys = ['gym-falkner'];
    await r.tick(2);
    expect(a.story.beatenKeys).toEqual([]);
    a.story.free = true;
    await r.tick();
    expect(a.story.beatenKeys).toEqual(['gym-falkner']);
  });

  test('con otra partida cargada no hay pareja ni se comparte', async () => {
    const { r, a, b } = await paired();
    a.story.who = kris;
    b.story.beatenKeys = ['gym-falkner'];
    await r.tick(3);
    expect(a.story.beatenKeys).toEqual([]);
    expect(a.duo.panel().partner).toBeNull();
  });
});

describe('otro día', () => {
  test('la pareja se recuerda, y lo que había vencido llega aunque no esté', async () => {
    const { r, a, b } = await paired();
    b.story.beatenKeys = ['gym-falkner', 'gym-bugsy'];
    b.story.save();
    await r.tick(2);
    // Lira carga una partida anterior en otro momento, sola.
    const later = room();
    const again = later.add('a2', 'Ana', lira, a.storage);
    later.meet();
    await later.tick(3);
    expect(again.duo.panel().partner).toMatchObject({ name: 'Bea', here: false });
    expect(again.story.beatenKeys).toEqual(['gym-falkner', 'gym-bugsy']);
  });

  test('los entrenadores que había vencido también llegan aunque no esté', async () => {
    const { r, a, b } = await paired();
    b.story.beatenTrainers = [8];
    b.story.save();
    await r.tick(2);
    const later = room();
    const again = later.add('a2', 'Ana', lira, a.storage);
    later.meet();
    await later.tick(3);
    expect(again.story.beatenTrainers).toEqual([8]);
  });

  test('una pareja guardada por una versión anterior, sin entrenadores, sigue valiendo', async () => {
    const { a } = await paired();
    const [[key, data]] = [...a.storage.files];
    const old = JSON.parse(new TextDecoder().decode(data)) as Record<string, unknown>;
    delete old.trainers;
    a.storage.files.set(key, new TextEncoder().encode(JSON.stringify(old)));
    const later = room();
    const again = later.add('a2', 'Ana', lira, a.storage);
    later.meet();
    await later.tick(3);
    expect(again.duo.panel().partner).toMatchObject({ name: 'Bea' });
  });

  test('aunque la pareja mande muchísimos números, la pareja guardada sigue valiendo', async () => {
    const { r, a } = await paired();
    // Cada mensaje cabe, pero juntos pasan de mil números distintos.
    for (const [from, count] of [
      [1, 600],
      [500, 524],
    ]) {
      const trainers = Array.from({ length: count }, (_, i) => from + i);
      a.duo.receive('b', { v: DUO_VERSION, t: 'state', run: eco, partner: lira, beaten: [], trainers, saved: { beaten: [], trainers } });
      await r.tick();
    }
    const later = room();
    const again = later.add('a2', 'Ana', lira, a.storage);
    later.meet();
    await later.tick(3);
    expect(again.duo.panel().partner).toMatchObject({ name: 'Bea' });
  });

  test('al volver a coincidir, sigue siendo tu pareja', async () => {
    const { a, b } = await paired();
    const later = room();
    const a2 = later.add('a2', 'Ana', lira, a.storage);
    const b2 = later.add('b2', 'Bea', eco, b.storage);
    later.meet();
    await later.tick(3);
    expect(a2.duo.view('b2')).toEqual({ state: 'partner' });
    expect(b2.duo.view('a2')).toEqual({ state: 'partner' });
  });
});

describe('salir sin guardar (issue 37)', () => {
  /** Otro día, en otra sala: cada uno abre su partida por donde la guardó. */
  const reopen = (r: ReturnType<typeof room>, id: string, p: Player) => {
    p.story.goBack();
    const again = r.add(id, p.name, p.story.who, p.storage);
    again.story.inSave = p.story.inSave;
    again.story.goBack();
    return again;
  };

  test('si ninguno de los dos guarda, al volver el entrenador y el jefe siguen sin vencer', async () => {
    const { r, a, b } = await paired();
    a.story.beatenTrainers = [8];
    b.story.beatenKeys = ['gym-falkner'];
    await r.tick(3);
    expect([a, b].map((p) => [p.story.beatenKeys, p.story.beatenTrainers])).toEqual([
      [['gym-falkner'], [8]],
      [['gym-falkner'], [8]],
    ]);
    const later = room();
    const again = [reopen(later, 'a2', a), reopen(later, 'b2', b)];
    later.meet();
    await later.tick(5);
    expect(again.map((p) => [p.story.beatenKeys, p.story.beatenTrainers])).toEqual([
      [[], []],
      [[], []],
    ]);
    expect(again[0].duo.view('b2')).toEqual({ state: 'partner' });
  });

  test('tampoco si uno vuelve antes de que el otro haya salido', async () => {
    const { r, a, b } = await paired();
    a.story.beatenTrainers = [8];
    await r.tick(3);
    r.leave('a');
    const a2 = reopen(r, 'a2', a);
    r.meet();
    await r.tick(3);
    expect(b.story.beatenTrainers).toEqual([8]); // aún no ha salido
    expect(a2.story.beatenTrainers).toEqual([]);
    r.leave('b');
    const b2 = reopen(r, 'b2', b);
    r.meet();
    await r.tick(5);
    expect([a2, b2].map((p) => p.story.beatenTrainers)).toEqual([[], []]);
  });

  test('ni si los dos cargan un estado anterior, primero uno y luego otro, sin salir de la sala', async () => {
    const { r, a, b } = await paired();
    a.story.beatenTrainers = [8];
    b.story.beatenKeys = ['gym-falkner'];
    await r.tick(3);
    a.story.goBack();
    await r.tick(3);
    b.story.goBack();
    await r.tick(3);
    expect([a, b].map((p) => [p.story.beatenKeys, p.story.beatenTrainers])).toEqual([
      [[], []],
      [[], []],
    ]);
  });

  test('lo que los dos han deshecho se vuelve a compartir en cuanto uno lo vence otra vez', async () => {
    const { r, a, b } = await paired();
    a.story.beatenTrainers = [8];
    await r.tick(3);
    a.story.goBack();
    await r.tick(3);
    b.story.goBack();
    await r.tick(3);
    b.story.beatenTrainers = [8];
    await r.tick(2);
    expect(a.story.beatenTrainers).toEqual([8]);
  });

  test('si tu pareja lo guarda, a ti te vuelve aunque salieras sin guardar', async () => {
    const { r, a, b } = await paired();
    a.story.beatenTrainers = [8];
    await r.tick(3);
    a.story.goBack();
    await r.tick(3);
    expect(a.story.beatenTrainers).toEqual([]);
    b.story.save();
    await r.tick(2);
    expect(a.story.beatenTrainers).toEqual([8]);
  });

  test('lo que tu pareja tenía sin guardar te llega aunque entres después', async () => {
    const { r, a, b } = await paired();
    r.leave('a');
    b.story.beatenTrainers = [8];
    await r.tick(2);
    const a2 = reopen(r, 'a2', a);
    r.meet();
    await r.tick(3);
    expect(a2.story.beatenTrainers).toEqual([8]);
  });

  test('si tu pareja vuelve a una partida guardada anterior, se olvida lo que había guardado de más', async () => {
    const { r, a, b } = await paired();
    b.story.beatenTrainers = [8];
    b.story.save();
    a.story.free = false; // a ella aún no le ha llegado
    await r.tick(2);
    b.story.beatenTrainers = [];
    b.story.save();
    await r.tick(2);
    const later = room();
    const a2 = reopen(later, 'a2', a);
    await later.tick(3);
    expect(a2.story.beatenTrainers).toEqual([]);
  });

  test.each([
    ['una app anterior, que no dice qué tiene guardado', undefined],
    ['un motor que no lo sabe', null],
  ])('con %s, todo cuenta como guardado, como antes', async (_what, how) => {
    const { r, a, b } = await paired();
    if (how === null) {
      b.story.inSave = null;
      b.story.beatenTrainers = [8];
      await r.tick(2);
    } else a.duo.receive('b', { v: DUO_VERSION, t: 'state', run: eco, partner: lira, beaten: [], trainers: [8] });
    if (how === undefined) a.duo.tick();
    const later = room();
    const a2 = reopen(later, 'a2', a);
    await later.tick(3);
    expect(a2.story.beatenTrainers).toEqual([8]);
  });

  test('lo que guardó una versión anterior de la app no se da: puede ser de antes de salir sin guardar', async () => {
    const { a } = await paired();
    const [[key, data]] = [...a.storage.files];
    const old = JSON.parse(new TextDecoder().decode(data)) as { partner: unknown; name: string };
    const file = { v: 1, partner: old.partner, name: old.name, beaten: ['gym-falkner'], trainers: [8], always: true };
    a.storage.files.set(key, new TextEncoder().encode(JSON.stringify(file)));
    const later = room();
    const a2 = reopen(later, 'a2', a);
    await later.tick(3);
    expect(a2.duo.panel().partner).toMatchObject({ name: 'Bea', always: true });
    expect([a2.story.beatenKeys, a2.story.beatenTrainers]).toEqual([[], []]);
  });

  test('«Unirme a los salvajes de mi pareja» viene encendida, y apagada se recuerda con la pareja', async () => {
    const { a } = await paired();
    expect([a.duo.joinWild, a.duo.panel().partner?.joinWild]).toEqual([true, undefined]);
    a.duo.joinWild = false;
    expect(a.duo.panel().partner?.joinWild).toBe(false);
    const later = room();
    const a2 = reopen(later, 'a2', a);
    await later.tick(3);
    expect(a2.duo.joinWild).toBe(false);
  });
});

describe('deshacer la pareja', () => {
  test('con los dos en la sala, se deshace para los dos y se avisa al otro', async () => {
    const { r, a, b } = await paired();
    a.duo.end();
    await r.tick();
    expect(a.duo.view('b')).toEqual({ state: 'none' });
    expect(b.duo.view('a')).toEqual({ state: 'none' });
    expect(b.notices).toEqual(['Ana ha deshecho la pareja']);
    b.story.beatenKeys = ['gym-falkner'];
    await r.tick(2);
    expect(a.story.beatenKeys).toEqual([]);
  });

  test('sin el otro delante, se entera al volver a coincidir', async () => {
    const { a, b } = await paired();
    const alone = room();
    const a2 = alone.add('a2', 'Ana', lira, a.storage);
    alone.meet();
    await alone.tick(2);
    a2.duo.end();
    await alone.tick(2);
    const later = room();
    const a3 = later.add('a3', 'Ana', lira, a.storage);
    const b3 = later.add('b3', 'Bea', eco, b.storage);
    later.meet();
    await vi.advanceTimersByTimeAsync(15_000);
    await later.tick(3);
    expect(b3.duo.view('a3')).toEqual({ state: 'none' });
    expect(b3.notices).toEqual(['Ana ha deshecho la pareja']);
    expect(b3.duo.panel().partner).toBeNull();
    expect(a3.duo.panel().partner).toBeNull();
  });
});

describe('volver a la sala', () => {
  test('si su estado llega antes de que se sepa qué juego tiene, se pide otra vez y la pareja sigue', async () => {
    const { r, a, b } = await paired();
    // Bea pierde la conexión y vuelve con otro número. Ella ya ve a Ana, pero Ana aún no sabe qué juego tiene Bea.
    r.leave('b');
    const back = r.add('b2', 'Bea', eco, b.storage);
    back.story = b.story;
    back.duo.peers([{ id: 'a', name: 'Ana' }]);
    await r.tick(3);
    a.duo.peers([{ id: 'b2', name: 'Bea' }]);
    await r.tick(3);
    expect(a.duo.partner()).toEqual({ id: 'b2', name: 'Bea' });
    expect(back.duo.partner()).toEqual({ id: 'a', name: 'Ana' });
  });
});

test('los ajustes que la pareja cambió antes de leerse la partida llegan a la ventana al leerla', async () => {
  const { r, a, b } = await paired();
  const edited = { difficulty: 'Hard', bosses: 5, trainers: 5 };
  r.leave('a');
  b.duo.configure(edited);
  const back = r.add('a', 'Ana', lira, a.storage);
  let seen: unknown;
  back.duo.onChange(() => void (seen = back.duo.settings));
  r.meet();
  r.deliver(); // el estado de Bea llega sin que Ana haya mirado aún su partida
  back.duo.tick(); // empieza a leer la pareja guardada
  await vi.advanceTimersByTimeAsync(0);
  back.duo.tick();
  expect(back.notices).toEqual(['Bea ha cambiado los ajustes del próximo combate en pareja.']);
  expect(seen).toEqual(edited);
});

test('la última edición de la pareja se anuncia y se recupera al volver', async () => {
  const { r, a, b } = await paired();
  expect(a.duo.settings).toEqual({ difficulty: 'Normal', bosses: -2, trainers: -2 });
  const first = { difficulty: 'Hard', bosses: 50, trainers: null };
  a.duo.configure(first);
  await r.tick(2);
  expect(b.duo.settings).toEqual(first);
  expect(b.notices).toEqual(['Ana ha cambiado los ajustes del próximo combate en pareja.']);
  const last = { ...first, difficulty: 'Harder', bosses: -50 };
  b.duo.configure(last);
  await r.tick(2);
  expect(a.duo.settings).toEqual(last);
  r.leave('a');
  r.leave('b'); // la elección tiene que venir del disco
  const back = r.add('a', 'Ana', lira, a.storage);
  await r.tick();
  expect(back.duo.settings).toEqual(last);
});

test('dos cambios simultáneos convergen y una edición posterior gana', async () => {
  const { r, a, b } = await paired();
  a.duo.configure({ ...a.duo.settings, difficulty: 'Hard' });
  b.duo.configure({ ...b.duo.settings, difficulty: 'Harder' });
  await r.tick(3);
  expect(a.duo.settings).toEqual(b.duo.settings);
  a.duo.configure({ ...a.duo.settings, trainers: 0 });
  await r.tick(2);
  expect(b.duo.settings.trainers).toBe(0);
});

test('una marca en el máximo admitido no invalida el estado siguiente', async () => {
  const { r, a, b } = await paired();
  a.duo.receive('b', {
    v: DUO_VERSION,
    t: 'state',
    run: eco,
    partner: lira,
    beaten: [],
    trainers: [],
    settings: { ...a.duo.settings, at: 8640000000000000 },
  });
  a.duo.configure({ ...a.duo.settings, trainers: 1 });
  await r.tick(2);
  expect(b.duo.settings.trainers).toBe(1);
  r.leave('a');
  r.leave('b'); // la elección tiene que venir del disco
  const back = r.add('a', 'Ana', lira, a.storage);
  await r.tick();
  expect(back.duo.settings.trainers).toBe(1);
});
