import { CapabilityRegistry, EventBus, type CoreEvents, type Locale, PortRegistry, type SessionContext } from '@ss-link/core';
import { expect, test } from 'vitest';
import { evYieldSentence } from '../ev-yield';
import { scanParty } from '../family';
import { natureInfo } from '../nature';
import { GameRepel, type GameRepelDeps } from '../repel';

const evs = (atk: number, def: number, spe: number) => ({ hp: 0, atk, def, spa: 0, spd: 0, spe });

test('las naturalezas y los puntos de esfuerzo, en inglés', () => {
  expect(natureInfo(22, 'en')).toEqual({ name: 'Sassy', up: 'spd', down: 'spe' });
  expect(new Set(Array.from({ length: 25 }, (_, n) => natureInfo(n, 'en')!.name)).size).toBe(25);
  expect(evYieldSentence(evs(0, 0, 2), 'en')).toBe('2 Speed');
  expect(evYieldSentence(evs(1, 1, 1), 'en')).toBe('1 Attack, 1 Defense and 1 Speed');
  expect(evYieldSentence(evs(1, 1, 1), 'pt-BR')).toBe('1 de Ataque, 1 de Defesa e 1 de Velocidade');
  expect(evYieldSentence(evs(1, 1, 1), 'es')).toBe('1 PE de Ataque y 1 de Defensa y 1 de Velocidad');
});

test('lo que no se puede, dicho en el idioma de la sesión', () => {
  const party = (locale: Locale) =>
    scanParty({
      locale,
      rom: { sha1: 'x', header: { title: 'T', gameCode: 'IPGS' }, systemId: 'nds' },
      match: null,
      capabilities: new CapabilityRegistry(),
      ports: new PortRegistry(),
      events: new EventBus<CoreEvents>(),
      memory: () => null,
    } satisfies SessionContext).read();
  expect(party('es')).toMatchObject({ reason: 'No hay memoria del juego' });
  expect(party('en')).toMatchObject({ reason: "The game's memory isn't available" });

  const repel = (locale: Locale) => new GameRepel({ size: 1, rates: [], width: 1, same: [] }, { locale, unknown: () => true } as GameRepelDeps).apply('all');
  expect(repel('es')).toMatchObject({ reason: 'Esta versión del juego no permite el repelente constante' });
  expect(repel('en')).toMatchObject({ reason: "This version of the game doesn't support the constant Repel" });
});
