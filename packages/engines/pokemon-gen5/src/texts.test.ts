// Lo que escribe el motor sale en el idioma de la sesión (ADR 0075).
import { CapabilityRegistry, type CoreEvents, EventBus, isUnavailable, type Key, type Locale, PortRegistry } from '@ss-link/core';
import { DUO_BATTLE, GAME_TEXT, PARTY, POKEDEX, POSITION, REPEL, STORY, nameBosses } from '@ss-link/family-pokemon';
import { expect, test } from 'vitest';
import { gen5Engine } from './index';
import { BOSSES } from './story/bosses';
import { texts } from './texts';

function activate(locale: Locale) {
  const capabilities = new CapabilityRegistry(locale);
  const rom = { sha1: '0', header: { title: 'T', gameCode: 'IRBS' }, systemId: 'nds' };
  const match = gen5Engine.identify(rom)!;
  gen5Engine.activate({ rom, match, locale, capabilities, ports: new PortRegistry(), events: new EventBus<CoreEvents>(), memory: () => null }, match);
  return capabilities;
}
const reason = (x: unknown) => (isUnavailable(x) ? x.reason : null);

test('los motivos salen en el idioma de la sesión', () => {
  const [es, en] = [activate('es'), activate('en')];
  for (const key of [REPEL, STORY, DUO_BATTLE, GAME_TEXT] as Key<unknown>[]) {
    const [spanish, english] = [reason(es.get(key)) ?? '', reason(en.get(key)) ?? ''];
    expect([spanish, english], key.id).not.toContain('');
    expect(english, key.id).not.toBe(spanish);
  }
  const read = (c: CapabilityRegistry) => {
    const [party, position, dex] = [c.get(PARTY), c.get(POSITION), c.get(POKEDEX)];
    if (isUnavailable(party) || isUnavailable(position) || isUnavailable(dex)) throw new Error('tienen que estar');
    return [reason(party.read()), reason(position.read()), reason(dex.caught())];
  };
  expect(read(es)).toEqual(Array(3).fill('No hay memoria del juego'));
  expect(read(en)).toEqual(Array(3).fill(texts.en.noMemory));
});

test('los jefes, en inglés; lo demás de ellos no cambia', () => {
  const [es, en] = [nameBosses(BOSSES, texts.es.story), nameBosses(BOSSES, texts.en.story)];
  expect(en.find((b) => b.key === 'gym-lenora')).toMatchObject({
    name: 'Lenora',
    badge: { name: 'Basic Badge' },
    tm: { name: 'TM67' },
    exit: { place: 'the Nacrene City Gym' },
  });
  const withoutNames = (x: unknown) => JSON.stringify(x, (k, v) => (k === 'name' || k === 'place' ? undefined : v));
  expect(withoutNames(en)).toBe(withoutNames(es));
});

test('los jefes, en francés', () => {
  expect(nameBosses(BOSSES, texts.fr.story).find((b) => b.key === 'gym-lenora')).toMatchObject({
    name: 'Aloé',
    badge: { name: 'Badge Basique' },
    tm: { name: 'CT67' },
    exit: { place: "l'Arène de Maillard" },
  });
});
