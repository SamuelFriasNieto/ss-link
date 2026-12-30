import { expect, test } from 'vitest';
import { battleTeam, sharingTeam } from './team';

test('prepara dos combatientes y cuatro movimientos para probar la evolución', () => {
  expect(battleTeam(false).map((m) => m.species)).toEqual([74, 158]);
  const [lead] = battleTeam(true);
  expect(lead.species).toBe(152);
  expect(lead.moves).toHaveLength(4);
});

test('el reparto usa un equipo que no sube de nivel ni pide aprender un movimiento durante las seis rondas', () => {
  const members = sharingTeam();
  expect(members).toHaveLength(6);
  expect(members.every((m) => m.exp === 56660 && m.level === 40)).toBe(true);
  expect(new Set(members.map((m) => m.pid)).size).toBe(6);
});

test('el primer ataque de la prueba de BATTLE acierta y tiene ventaja contra los Pokémon de tipo Planta', () => {
  expect(battleTeam(false, true)[0].moves[0]).toEqual({ id: 332, pp: 20 });
});
