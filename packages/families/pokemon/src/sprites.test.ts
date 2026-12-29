import { unavailable } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import type { MonLook, Sprite, SpriteReader } from './capabilities';
import { lookOf, MAX_SPRITE_LOOKS, serveSprites, spriteKey, type SpriteMsg } from './sprites';
import { partyMon } from './testing';
import { toWirePartyMon } from './wire';

const look = (over: Partial<MonLook> = {}): MonLook => ({ species: 152, form: 0, egg: false, ...over });
const image = (n: number): Sprite => ({ width: 1, height: 1, rgba: new Uint8Array([n, n, n, 255]) });

describe('cómo se ve un Pokémon', () => {
  const mon = partyMon({ pid: 1, species: 201, nickname: 'UNOWN', level: 5, hp: 20, maxHp: 20, form: 3 });

  test('de uno propio', () => {
    expect(lookOf(mon)).toEqual({ species: 201, form: 3, egg: false });
  });

  test('de uno de un amigo, lo mismo que ve él', () => {
    expect(lookOf(toWirePartyMon(mon))).toEqual(lookOf(mon));
    expect(lookOf(toWirePartyMon({ ...mon, egg: true }))).toMatchObject({ species: 201, egg: true });
  });

  test('de un amigo con una versión anterior de la app, el normal', () => {
    expect(lookOf({ pid: 1, species: 25, nickname: 'PIKACHU', level: 5, hp: 20, maxHp: 20 })).toEqual(look({ species: 25 }));
  });

  // En la 6.ª generación el sexo es un dato suyo: el PID ya no lo dice. Pyroar se suma a las tres de la 5.ª.
  test('en la 6.ª generación, lo que diga el Pokémon; el de un amigo no lo dice, y lleva el normal', () => {
    const pyroar = { ...mon, generation: 6 as const, species: 668, form: 0, pid: 0x7e };
    expect(lookOf(pyroar)).toEqual({ species: 668, form: 0, egg: false });
    expect(lookOf({ ...pyroar, female: true as const })).toEqual({ species: 668, form: 0, egg: false, female: true });
    expect(lookOf({ ...pyroar, female: true as const, egg: true })).toEqual({ species: 668, form: 0, egg: true });
    expect(lookOf({ ...pyroar, species: 25, female: true as const })).toEqual({ species: 25, form: 0, egg: false });
    expect(lookOf({ ...pyroar, species: 521 })).toEqual({ species: 521, form: 0, egg: false });
    expect(lookOf(toWirePartyMon({ ...pyroar, species: 521, female: true }))).toEqual({ species: 521, form: 0, egg: false });
  });

  // Unfezant, Frillish y Jellicent: la mitad son hembra, y lo dice el byte bajo del PID.
  test.each([521, 592, 593])('la hembra de la especie %i tiene su icono, también la de un amigo', (species) => {
    const female = { ...mon, generation: 5 as const, species, form: 0, pid: 0xffffff7e };
    expect(lookOf(female)).toEqual({ species, form: 0, egg: false, female: true });
    expect(lookOf(toWirePartyMon(female))).toEqual(lookOf(female));
    expect(lookOf({ ...female, pid: 0x7f })).toEqual({ species, form: 0, egg: false });
    expect(lookOf({ ...female, egg: true })).toEqual({ species, form: 0, egg: true });
  });

  test('dos que se ven distinto tienen claves distintas', () => {
    const looks = [look(), look({ species: 153 }), look({ form: 1 }), look({ egg: true }), look({ female: true })];
    expect(new Set(looks.map(spriteKey)).size).toBe(looks.length);
    expect(spriteKey(look())).toBe(spriteKey(look()));
  });
});

describe('serveSprites', () => {
  /** Lo que contesta la lógica a una petición de la interfaz. */
  async function ask(reader: SpriteReader | ReturnType<typeof unavailable>, looks: unknown) {
    const posted: SpriteMsg[] = [];
    await serveSprites(reader, looks, (m) => posted.push(m));
    return posted;
  }

  test('contesta cada uno con su imagen y su clave', async () => {
    const reader: SpriteReader = { icon: async (l) => image(l.species) };
    expect(await ask(reader, [look(), look({ species: 25 })])).toEqual([
      { t: 'sprite', key: spriteKey(look()), sprite: image(152) },
      { t: 'sprite', key: spriteKey(look({ species: 25 })), sprite: image(25) },
    ]);
  });

  test('si el motor no sabe, o uno falla, contesta que no hay: la interfaz no se queda esperando', async () => {
    expect(await ask(unavailable('Este juego no tiene sprites'), [look()])).toEqual([{ t: 'sprite', key: spriteKey(look()), sprite: null }]);
    const broken: SpriteReader = {
      icon: async (l) => {
        if (l.species === 25) throw new Error('archivo roto');
        return image(1);
      },
    };
    expect(await ask(broken, [look({ species: 25 }), look()])).toEqual([
      { t: 'sprite', key: spriteKey(look({ species: 25 })), sprite: null },
      { t: 'sprite', key: spriteKey(look()), sprite: image(1) },
    ]);
  });

  test('lo que no se entiende no se contesta, y una lista desmedida se corta', async () => {
    const reader: SpriteReader = { icon: async () => image(1) };
    expect(await ask(reader, [look({ species: 721 }), look({ species: 722 })])).toHaveLength(1);
    expect(await ask(reader, 'todos')).toEqual([]);
    expect(await ask(reader, [null, { species: 'x' }, look({ species: 0 }), look({ form: -1 })])).toEqual([]);
    const many = Array.from({ length: MAX_SPRITE_LOOKS + 5 }, (_, i) => look({ species: 1 + i }));
    expect(await ask(reader, many)).toHaveLength(MAX_SPRITE_LOOKS);
  });
});
