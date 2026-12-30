// Las tablas de jefes son datos, sin textos: los nombres se los pone el motor en el idioma de la sesión (ADR 0075).
import { expect, test } from 'vitest';
import { type BossData, nameBosses, TMS_GEN3 } from './names';

const texts = {
  bosses: { 'gym-a': 'Ana', rival: 'your rival' },
  badges: { rock: 'Rock Badge' },
  items: { key: 'the Key', wing: 'the Wing', ball: 'a Ball' },
  places: { gym: 'the Gym' },
  tm: (number: string) => `TM${number}`,
};

const table: BossData<typeof texts>[] = [
  {
    key: 'gym-a',
    badge: { bit: 0, name: 'rock' },
    tm: { item: 334, flag: 9 },
    bonus: [
      { item: 1, quantity: 2, name: 'ball' },
      { item: 5, name: 'key' },
    ],
    steps: [{ unless: { flag: 1 }, items: [{ item: 5, name: 'key' }] }],
    editions: { hg: { items: [{ item: 6, name: 'wing' }] } },
    exit: { map: 3, place: 'gym', leader: 4, set: [8] },
    set: [7],
    awayFrom: [3],
  },
  { key: 'rival', done: { flag: 2 }, items: [{ item: 5, name: 'key' }], awayFrom: [] },
];

test('pone a cada jefe su nombre y el de lo que da, y deja lo demás como está', () => {
  expect(nameBosses(table, texts)).toEqual([
    {
      key: 'gym-a',
      name: 'Ana',
      badge: { bit: 0, name: 'Rock Badge' },
      tm: { item: 334, flag: 9, name: 'TM07' },
      bonus: [
        { item: 1, quantity: 2, name: 'a Ball' },
        { item: 5, name: 'the Key' },
      ],
      steps: [{ unless: { flag: 1 }, items: [{ item: 5, name: 'the Key' }] }],
      editions: { hg: { items: [{ item: 6, name: 'the Wing' }] } },
      exit: { map: 3, place: 'the Gym', leader: 4, set: [8] },
      set: [7],
      awayFrom: [3],
    },
    { key: 'rival', name: 'your rival', done: { flag: 2 }, items: [{ item: 5, name: 'the Key' }], awayFrom: [] },
  ]);
});

test('las MT de la 5.ª y la 6.ª generación no van seguidas de las demás', () => {
  const names = [328, 419, 618, 620, 690, 694].map((item) => nameBosses([{ key: 'gym-a', tm: { item }, awayFrom: [] }], texts)[0].tm?.name);
  expect(names).toEqual(['TM01', 'TM92', 'TM93', 'TM95', 'TM96', 'TM100']);
});

test('en la 3.ª generación las MT son otros objetos', () => {
  const names = [289, 327, 338].map((item) => nameBosses([{ key: 'gym-a', tm: { item }, awayFrom: [] }], texts, TMS_GEN3)[0].tm?.name);
  expect(names).toEqual(['TM01', 'TM39', 'TM50']);
});
