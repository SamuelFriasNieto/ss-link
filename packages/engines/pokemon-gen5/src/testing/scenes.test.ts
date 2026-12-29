import { expect, test } from 'vitest';
import { program } from '../game';
import { BOSSES } from '../story/bosses';
import { SCENES } from './scenes';

test('cada jefe tiene dónde comprobarlo en el juego', () => {
  expect(SCENES.map((c) => c.boss)).toEqual(BOSSES.map((b) => b.key));
});

test('estando en un sitio donde se nota, no se da', () => {
  for (const { boss, visits } of SCENES) {
    const { awayFrom } = BOSSES.find((b) => b.key === boss)!;
    for (const { map } of visits) {
      expect(map).toBeLessThan(program.maps);
      expect(awayFrom, boss).toContain(map);
    }
  }
});
