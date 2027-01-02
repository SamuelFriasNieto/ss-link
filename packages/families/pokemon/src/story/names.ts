// Los nombres de los jefes y de lo que dan (ADR 0075). Las tablas de los motores son datos, iguales en todos los idiomas:
// llevan la clave de cada texto, y aquí se les pone el texto.
import type { Boss, Changes } from './bosses';

/** Los textos que un motor tiene de sus jefes, por su clave en la tabla. */
export interface BossTexts {
  /** Por la clave del jefe. */
  bosses: Record<string, string>;
  badges: Record<string, string>;
  /** Objetos clave, MO y regalos, con su artículo: «la Llave Magnética». */
  items: Record<string, string>;
  places: Record<string, string>;
  /** `number`, con dos cifras: «51». */
  tm(number: string): string;
}

type KeyOf<T> = Extract<keyof T, string>;
type ChangesData<T extends BossTexts> = Omit<Changes, 'items'> & { items?: { item: number; name: KeyOf<T['items']> }[] };

/** Un `Boss` con la clave de cada texto en lugar del texto. Su nombre es el de su `key`, y el de la MT sale del objeto. */
export type BossData<T extends BossTexts> = Omit<Boss, 'key' | 'name' | 'badge' | 'tm' | 'bonus' | 'items' | 'steps' | 'editions' | 'exit'> &
  ChangesData<T> & {
    key: KeyOf<T['bosses']>;
    badge?: { bit: number; name: KeyOf<T['badges']> };
    tm?: Omit<NonNullable<Boss['tm']>, 'name'>;
    bonus?: (Omit<NonNullable<Boss['bonus']>[number], 'name'> & { name: KeyOf<T['items']> })[];
    steps?: (Omit<NonNullable<Boss['steps']>[number], 'items'> & ChangesData<T>)[];
    editions?: Record<string, ChangesData<T>>;
    exit?: Omit<NonNullable<Boss['exit']>, 'items' | 'place'> & ChangesData<T> & { place: KeyOf<T['places']> };
  };

/** Los tramos de las MT entre los objetos, del último al primero: dónde empieza cada uno y con qué número. Los dos primeros llegaron en la 6.ª y la 5.ª generación. */
const TMS: Tms = [
  { item: 690, number: 96 },
  { item: 618, number: 93 },
  { item: 328, number: 1 },
];
type Tms = readonly { item: number; number: number }[];
/** En la 3.ª los objetos son otros: las MT van seguidas desde este. */
export const TMS_GEN3: Tms = [{ item: 289, number: 1 }];
function tmNumber(item: number, tms: Tms): string {
  const from = tms.find((t) => item >= t.item)!;
  return String(item - from.item + from.number).padStart(2, '0');
}

export function nameBosses<T extends BossTexts>(table: readonly BossData<T>[], texts: T, tms = TMS): Boss[] {
  const named = <C extends ChangesData<T>>({ items, ...rest }: C) => ({
    ...rest,
    ...(items && { items: items.map((i) => ({ ...i, name: texts.items[i.name] })) }),
  });
  return table.map(({ badge, tm, bonus, steps, editions, exit, ...boss }) => ({
    ...named(boss),
    key: boss.key,
    awayFrom: boss.awayFrom,
    name: texts.bosses[boss.key],
    ...(badge && { badge: { ...badge, name: texts.badges[badge.name] } }),
    ...(tm && { tm: { ...tm, name: texts.tm(tmNumber(tm.item, tms)) } }),
    ...(bonus && { bonus: bonus.map((b) => ({ ...b, name: texts.items[b.name] })) }),
    ...(steps && { steps: steps.map((s) => ({ ...named(s), unless: s.unless })) }),
    ...(editions && { editions: Object.fromEntries(Object.entries(editions).map(([k, c]) => [k, named(c)])) }),
    ...(exit && {
      exit: { ...named(exit), map: exit.map, ...(exit.room !== undefined && { room: exit.room }), leader: exit.leader, place: texts.places[exit.place] },
    }),
  }));
}
