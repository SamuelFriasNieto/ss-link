import { type Locale, unavailable } from '@ss-link/core';
import { type DuoBattle, type PlayerBattle, type PlayerStatus } from '@ss-link/family-pokemon';
import { describe, expect, test } from 'vitest';
import { Challenges } from './challenge/challenges';
import { type ChallengeMsg, parseChallenge } from './challenge/wire';
import { DuoBattles } from './duo/battles';
import { type BattleMsg, parseBattleMsg } from './duo/wire';

/** Los motivos que un juego le cuenta a otro viajan ya escritos, con el idioma en el que están (ADR 0075). */
describe('un motivo de otro jugador', () => {
  const status = (busy: string | null): PlayerStatus => ({ rules: 'hgss', format: 'pk4', fighters: 2, money: 500, busy });
  const challenges = (locale: Locale, busy: string | null = null) => {
    const sent: ChallengeMsg[] = [];
    const panel = new Challenges({
      locale,
      game: { status: () => status(busy) } as PlayerBattle,
      name: () => 'Ana',
      send: (_to, msg) => void sent.push(msg),
      elsewhere: () => null,
      now: () => 0,
    });
    panel.peers([{ id: 'ana', game: 'hgss' }]);
    return { panel, sent };
  };
  const hello = (more: object) => ({ v: 1, t: 'ready', source: 'other', you: 'me', revision: 1, status: status('Menú abierto'), ...more });

  test.each<[string, Locale, object, string]>([
    ['en tu idioma, tal cual', 'es', { lang: 'es' }, 'Menú abierto'],
    ['de una app anterior, que solo habla español, tal cual', 'es', {}, 'Menú abierto'],
    ['de una app anterior, si la tuya está en inglés, uno general', 'en', {}, "Ana can't battle right now"],
    ['en otro idioma, uno general en el tuyo', 'es', { lang: 'en' }, 'Ahora mismo, Ana no puede combatir'],
    ['en un idioma que tu app no conoce, también', 'es', { lang: 'it' }, 'Ahora mismo, Ana no puede combatir'],
  ])('en un reto, %s', (_, locale, lang, reason) => {
    const { panel } = challenges(locale);
    panel.receive('ana', hello(lang));
    expect(panel.reason('ana')).toBe(reason);
  });

  test('en un reto, el propio motivo va delante y sin cambiar', () => {
    const { panel } = challenges('en', 'In a menu');
    panel.receive('ana', hello({}));
    expect(panel.reason('ana')).toBe('In a menu');
  });

  test('en un reto, el idioma solo va con un motivo', () => {
    expect(challenges('en', 'In a menu').sent[0]).toMatchObject({ t: 'ready', lang: 'en', status: { busy: 'In a menu' } });
    expect(challenges('en').sent[0]).not.toHaveProperty('lang');
  });

  const battles = (locale: Locale, why?: string) => {
    const sent: BattleMsg[] = [];
    const duel = {
      available: () => (why ? unavailable(why) : true),
      phase: () => 'idle',
      expect() {},
      challenge: () => null,
      exchange: () => [],
      outcome: () => null,
      moves: () => [],
      alone: () => false,
    } as unknown as DuoBattle;
    const duo = new DuoBattles({
      locale,
      duel: () => duel,
      settings: () => ({ difficulty: 'Normal', trainers: null, bosses: null }),
      partner: () => ({ id: 'a1', name: 'Ana' }),
      send: (_to, msg) => void sent.push(msg),
      always: { get: () => false, set() {} },
      tell() {},
      now: () => 0,
    });
    duo.frame();
    return { duo, sent };
  };
  const ready = (more: object) => ({ v: 1, t: 'ready', able: false, battle: null, why: 'Todavía no hay partida', ...more });

  test.each<[string, Locale, object, string]>([
    ['en tu idioma, tal cual', 'es', { lang: 'es' }, 'Ana: Todavía no hay partida'],
    ['de una app anterior, tal cual', 'es', {}, 'Ana: Todavía no hay partida'],
    ['en otro idioma, uno general en el tuyo', 'en', {}, "Ana can't join right now."],
    ['en un idioma que tu app no conoce, también', 'es', { lang: 'it' }, 'Ahora mismo, Ana no puede.'],
  ])('en un combate en pareja, %s', (_, locale, lang, reason) => {
    const { duo } = battles(locale);
    duo.receive('a1', ready(lang));
    expect(duo.reason()).toBe(reason);
  });

  test('en un combate en pareja, el idioma solo va con un motivo', () => {
    expect(battles('en', 'No save yet').sent[0]).toMatchObject({ t: 'ready', why: 'No save yet', lang: 'en' });
    expect(battles('en').sent[0]).not.toHaveProperty('lang');
  });

  test('un idioma que no lo parece descarta el mensaje, como cualquier campo que no cuadra', () => {
    for (const lang of [3, null, '', 'x'.repeat(20), 'e\u202en']) {
      expect(parseChallenge(hello({ lang }))).toBeNull();
      expect(parseBattleMsg(ready({ lang }))).toBeNull();
    }
    expect(parseChallenge(hello({ lang: 'pt-BR' }))).toMatchObject({ lang: 'pt-BR' });
    expect(parseBattleMsg(ready({ lang: 'pt-BR' }))).toMatchObject({ lang: 'pt-BR' });
  });
});
