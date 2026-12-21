import { expect, test } from 'vitest';
import { battleTeam } from './team';

test('prepara dos combatientes y cuatro movimientos para probar la evolución', () => {
  expect(battleTeam(false).map(m => m.species)).toEqual([74, 158]);
  const [lead] = battleTeam(true);
  expect(lead.species).toBe(152);
  expect(lead.moves).toHaveLength(4);
});
