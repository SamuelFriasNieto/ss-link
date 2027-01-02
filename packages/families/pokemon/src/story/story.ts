// Las reglas para alcanzar a otra partida, comunes a los motores (ADR 0030 y 0053): cuándo se da un jefe, qué se le cambia a la
// partida y qué espera a que el jugador entre en un sitio. Dónde está cada dato lo sabe el motor (`StorySave`).
import { isUnavailable, type Unavailable } from '@ss-link/core';
import type { Story, StoryBoss, StoryGift, StoryRun } from '../capabilities';
import { sameRun } from '../wire';
import type { Boss, Changes, Condition } from './bosses';

/** Lo que se lee de una partida. */
export interface StoryReading {
  /** De quién es, o null si no hay partida empezada o no es de este juego. */
  run(): StoryRun | null;
  /** Un bit por medalla. */
  badges(): number;
  flag(flag: number): boolean;
  /** La marca de entrenador vencido. */
  hasBeaten(trainer: number): boolean;
  variable(id: number): number;
  /** Objetos clave y MO: lo que hace falta para seguir. */
  hasItem(item: number): boolean;
}

/** Una copia de la partida. Los cambios se quedan en ella hasta `commit`, que lleva al juego solo los trozos que cambian. */
export interface StorySave extends StoryReading {
  /** De qué juego del programa es, con la clave de `Boss.editions`. */
  edition(): string | undefined;
  giveBadge(bit: number): void;
  setFlag(flag: number, on?: boolean): void;
  beat(trainer: number, on?: boolean): void;
  setVar(id: number, value: number): void;
  /** Caben todos: ninguno está ya, así que cada uno pide un hueco. */
  fitsItems(items: number[]): boolean;
  addItem(item: number): void;
  /** Para `Changes.take`: solo lo tiene el motor cuyas tablas lo usan. */
  removeItem?(item: number): void;
  /** False si no la mete: no cabe o, en un juego donde solo se tiene una, ya está. */
  addTm(item: number): boolean;
  /** False si no cabe. */
  addBonus(item: number, quantity: number): boolean;
  /** En cada bolsillo hay lo que tiene que haber. Si no, es que no están donde creemos, y no se da nada. */
  bagLooksRight(): boolean;
  commit(): void;
}

/** La partida del juego en marcha, vista por su motor. */
export interface StoryGame {
  /** Una copia nueva de la partida, y en qué mapa está el jugador. */
  open(): { save: StorySave; map: number | null } | Unavailable;
  /** Lo último guardado dentro del juego (ADR 0043), o null si no hay nada que valga. */
  saved(): StorySave | null | Unavailable;
  /** El mapa está en marcha y el juego no está en una escena ni guardando: se puede escribir. */
  free(): boolean;
  /** Lo que haya que arreglar en la partida antes de dar nada. */
  repair?(save: StorySave): void;
}

export interface BossTables {
  /** En el orden de la historia, que es en el que se dan. */
  bosses: readonly Boss[];
  /** Los entrenadores corrientes que se comparten (ADR 0033). */
  trainers: ReadonlySet<number>;
}

/** Los números de unos tramos seguidos: [primero, último]. */
export const numbersIn = (ranges: readonly (readonly [number, number])[]): ReadonlySet<number> =>
  new Set(ranges.flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, i) => from + i)));

function holds(save: StoryReading, c: Condition): boolean {
  if ('badge' in c) return ((save.badges() >> c.badge) & 1) === 1;
  if ('item' in c) return save.hasItem(c.item);
  return 'flag' in c ? save.flag(c.flag) : save.variable(c.var) >= c.min;
}

/** De un jefe, lo que hace falta para saber si está vencido. */
export type KnownBoss = Pick<Boss, 'key' | 'name' | 'done'> & { badge?: { bit: number } };

const bossOf = (b: KnownBoss): StoryBoss => ({ key: b.key, name: b.name });

/**
 * Cuenta como vencido en esta partida. Un líder, solo cuando tiene la medalla: Blanca y Débora la dan más tarde, y una
 * victoria a medias no debe llegar a la pareja (ni volver de ella adelantando la medalla).
 */
const beatenIn = (save: StoryReading, b: KnownBoss) => holds(save, b.badge ? { badge: b.badge.bit } : b.done!);

/** Los cambios que le tocan a esta partida: los pasos que le falten, lo del jefe y lo de su juego. */
const changesFor = (save: StorySave, b: Boss): Changes[] => [
  ...(b.steps ?? []).filter((step) => !holds(save, step.unless) && (!step.when || holds(save, step.when))),
  b,
  b.editions?.[save.edition()!] ?? {},
];
const newItems = (save: StorySave, b: Boss) =>
  changesFor(save, b)
    .flatMap((c) => c.items ?? [])
    .filter(({ item }) => !save.hasItem(item));

/** ¿Se le puede dar ya? Los objetos clave y las MO tienen que caber: sin ellos, la historia se atascaría. */
const readyIn = (save: StorySave, b: Boss, map: number | null) =>
  save.bagLooksRight() &&
  (b.ready ?? []).every((c) => holds(save, c)) &&
  !(map !== null && b.awayFrom.includes(map)) &&
  save.fitsItems(newItems(save, b).map((i) => i.item));

function apply(save: StorySave, c: Changes): void {
  for (const f of c.set ?? []) save.setFlag(f);
  for (const f of c.clear ?? []) save.setFlag(f, false);
  for (const [id, value] of c.vars ?? []) if (save.variable(id) < value) save.setVar(id, value);
  for (const id of c.add ?? []) save.setVar(id, save.variable(id) + 1);
  for (const item of c.take ?? []) save.removeItem?.(item);
  if (c.then && save.variable(c.then.if[0]) === c.then.if[1]) save.setVar(...c.then.set);
}

/** Lo que falta por preparar de un jefe dado: la escena de la puerta de su sitio, si aún no se ha entrado en él. */
const pendingIn = (save: StorySave, b: Boss) => (b.exit && beatenIn(save, b) && save.hasBeaten(b.exit.leader) ? b.exit : null);

/** Le da a la partida lo que trae haber vencido al jefe, y dice qué. */
function grant(save: StorySave, b: Boss): string[] {
  const got: string[] = [];
  if (b.badge) {
    save.giveBadge(b.badge.bit);
    got.push(`la ${b.badge.name}`);
  }
  for (const t of b.gym ?? []) save.beat(t);
  if (b.exit) save.beat(b.exit.leader);
  const items = newItems(save, b);
  for (const c of changesFor(save, b)) apply(save, c);
  for (const { item, name } of items) {
    save.addItem(item);
    got.push(name);
  }
  if (b.tm && !(b.tm.flag !== undefined && save.flag(b.tm.flag)) && save.addTm(b.tm.item)) {
    if (b.tm.flag !== undefined) save.setFlag(b.tm.flag);
    got.push(`la ${b.tm.name}`);
  }
  for (const { item, quantity = 1, name } of b.bonus ?? []) if (save.addBonus(item, quantity)) got.push(name);
  return got;
}

/** La partida en marcha y la guardada, solo para leerlas: `StoryGame`, sin lo de escribir. */
export interface ReadableGame {
  open(): { save: StoryReading } | Unavailable;
  saved(): StoryReading | null | Unavailable;
}

/** La mitad de `Story` que solo lee: de quién es la partida y qué ha vencido, en marcha y en lo guardado. */
export function storyReader(
  { bosses, trainers: shared }: { bosses: readonly KnownBoss[]; trainers: ReadonlySet<number> },
  game: ReadableGame,
): Pick<Story, 'run' | 'beaten' | 'trainers' | 'saved'> {
  const trainersIn = (save: StoryReading) => [...shared].filter((t) => save.hasBeaten(t));
  const bossesIn = (save: StoryReading) => bosses.filter((b) => beatenIn(save, b)).map(bossOf);
  const reading = <T>(read: (save: StoryReading) => T): T | Unavailable => {
    const opened = game.open();
    return isUnavailable(opened) ? opened : read(opened.save);
  };

  return {
    run: () => reading((save) => save.run()!),
    beaten: () => reading(bossesIn),
    trainers: () => reading(trainersIn),
    saved() {
      const opened = game.open();
      if (isUnavailable(opened)) return opened;
      const save = game.saved();
      if (isUnavailable(save)) return save;
      const run = save?.run();
      // Una partida nueva sin guardar: lo que hay en el cartucho es de otra.
      if (!save || !run || !sameRun(run, opened.save.run()!)) return { beaten: [], trainers: [] };
      return { beaten: bossesIn(save), trainers: trainersIn(save) };
    },
  };
}

export function gameStory(tables: BossTables, game: StoryGame): Story {
  const { bosses, trainers: shared } = tables;
  return {
    ...storyReader(tables, game),
    pending() {
      const opened = game.open();
      if (isUnavailable(opened)) return opened;
      return bosses.flatMap((b) => {
        const exit = pendingIn(opened.save, b);
        return exit ? [{ boss: bossOf(b), place: exit.place }] : [];
      });
    },
    boss(key) {
      const b = bosses.find((x) => x.key === key);
      return b ? bossOf(b) : null;
    },
    catchUp(keys, trainers = []) {
      if (!game.free()) return [];
      const opened = game.open();
      if (isUnavailable(opened)) return [];
      const { save, map } = opened;
      game.repair?.(save);
      for (const t of trainers) if (shared.has(t)) save.beat(t);
      const gifts: StoryGift[] = [];
      for (const b of bosses) {
        if (!keys.includes(b.key) || beatenIn(save, b) || !readyIn(save, b, map)) continue;
        gifts.push({ boss: bossOf(b), got: grant(save, b) });
      }
      for (const b of bosses) {
        const exit = pendingIn(save, b);
        if (!exit || map === null || (exit.map !== map && exit.room !== map)) continue;
        apply(save, exit);
        save.beat(exit.leader, false);
      }
      save.commit();
      return gifts;
    },
  };
}
