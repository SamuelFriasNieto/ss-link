import { CapabilityRegistry, EventBus, isUnavailable, MemoryView, peerHello, PortRegistry, type CoreEvents, type SessionContext } from '@ss-link/core';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { BATTLE, PARTY } from './capabilities';
import { pokemonFamily } from './family';
import { encodePartyPk4, PK4_PARTY_SIZE } from './gen4/pk4';
import { encodePartyPk5 } from './gen5/pk5';
import { partyMon } from './testing';
import { fromWire, parseWirePokemon, sameWorld, toWire, WIRE_PROTOCOL, type WirePosition } from './wire';

const MAIN = { name: 'main', base: 0x02000000, size: 0x10000 };

function ctxWith(view: MemoryView | null, gameCode = 'IPGS'): SessionContext {
  return {
    locale: 'es',
    rom: { sha1: 'x', header: { title: 'T', gameCode }, systemId: 'nds' },
    match: null,
    capabilities: new CapabilityRegistry(),
    ports: new PortRegistry(),
    events: new EventBus<CoreEvents>(),
    memory: () => view,
  };
}

function ramWithParty(): MemoryView {
  const buf = new Uint8Array(MAIN.size);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0x2000, 6, true);
  dv.setUint32(0x2004, 1, true);
  buf.set(encodePartyPk4(partyMon({ pid: 7, species: 152, nickname: 'CHIKORITA', level: 5, hp: 20, maxHp: 20 })), 0x2008);
  return new MemoryView(MAIN, buf);
}

describe('pokemonFamily', () => {
  test('se aplica a las ROMs de DS', () => {
    expect(pokemonFamily.appliesTo({ sha1: 'x', header: { title: 'T', gameCode: 'IPGS' }, systemId: 'nds' })).toBe(true);
    expect(pokemonFamily.appliesTo({ sha1: 'x', header: { title: 'T', gameCode: 'BPEE' }, systemId: 'gba' })).toBe(false);
  });

  test('ofrece el equipo buscándolo en la memoria (sin datos de versión)', () => {
    const ctx = ctxWith(ramWithParty());
    pokemonFamily.activate(ctx);
    const party = ctx.capabilities.get(PARTY);
    expect(isUnavailable(party)).toBe(false);
    if (isUnavailable(party)) return;
    expect(party.read()).toMatchObject({ source: 'scan', mons: [{ species: 152, nickname: 'CHIKORITA', level: 5 }] });
  });

  test('un Pokémon que el juego tiene a medio descifrar sigue en el equipo', () => {
    const view = ramWithParty();
    const ctx = ctxWith(view);
    pokemonFamily.activate(ctx);
    const party = ctx.capabilities.get(PARTY);
    const before = !isUnavailable(party) && party.read();
    view.raw[0x2008 + 0x20] ^= 0xff;
    expect(before).toMatchObject({ mons: [{ species: 152 }] });
    expect(!isUnavailable(party) && party.read()).toEqual(before);
  });

  // Un equipo de un solo Pokémon tiene la misma forma en las dos generaciones: solo la ROM dice cuál es.
  describe('la generación la dice el código de la ROM', () => {
    const mon = partyMon({ generation: 5, pid: 7, species: 25, nickname: 'Pikachu', level: 5, hp: 20, maxHp: 20, nature: 3 });
    const ram5 = () => {
      const view = ramWithParty();
      view.raw.fill(0, 0x2008);
      view.raw.set(encodePartyPk5(mon), 0x2008);
      return view;
    };
    const read = (view: MemoryView, gameCode: string) => {
      const ctx = ctxWith(view, gameCode);
      pokemonFamily.activate(ctx);
      const party = ctx.capabilities.get(PARTY);
      return isUnavailable(party) ? party : party.read();
    };

    test.each(['IRBS', 'IRAS', 'IREO', 'IRDO'])('%s es de la 5.ª', (code) => {
      expect(read(ram5(), code)).toEqual({ source: 'scan', mons: [mon] });
    });

    test.each(['IPKS', 'CPUS', 'ADAS', 'XXXX'])('%s se lee como siempre, de la 4.ª', (code) => {
      expect(read(ramWithParty(), code)).toMatchObject({ mons: [{ species: 152, nickname: 'CHIKORITA' }] });
    });
  });

  test('sin memoria o sin equipo, el equipo no está disponible con un motivo', () => {
    const noMemory = ctxWith(null);
    pokemonFamily.activate(noMemory);
    const party = noMemory.capabilities.get(PARTY);
    expect(!isUnavailable(party) && isUnavailable(party.read())).toBe(true);

    const empty = ctxWith(new MemoryView(MAIN, new Uint8Array(MAIN.size)));
    pokemonFamily.activate(empty);
    const p2 = empty.capabilities.get(PARTY);
    expect(!isUnavailable(p2) && p2.read()).toMatchObject({ unavailable: true });
  });
});

describe('formato de red', () => {
  test('un Pokémon va y vuelve igual', () => {
    const raw = encodePartyPk4(partyMon({ pid: 1, species: 155, nickname: 'Fuego', level: 5, hp: 18, maxHp: 20 }));
    expect(raw.length).toBe(PK4_PARTY_SIZE);
    expect(fromWire(toWire(raw))).toEqual(raw);
    expect(toWire(raw)).toMatchObject({ protocol: 1, format: 'pk4' });
  });

  test('uno de la 5.ª generación, con su formato, también', () => {
    const raw = encodePartyPk5(partyMon({ pid: 1, species: 649, nickname: 'Genesect', level: 5, hp: 18, maxHp: 20, item: 626 }));
    const wire = toWire(raw, 'pk5');
    expect(wire).toMatchObject({ protocol: 1, format: 'pk5' });
    expect(fromWire(wire)).toEqual(raw);
    expect(parseWirePokemon(JSON.parse(JSON.stringify(wire)))).toEqual(wire);
  });

  test('un Pokémon no pasa por ser del otro formato, ni fuera de los límites del suyo', () => {
    const mon = partyMon({ pid: 1, species: 25, nickname: 'Pika', level: 5, hp: 18, maxHp: 20 });
    expect(parseWirePokemon({ ...toWire(encodePartyPk5(mon), 'pk5'), format: 'pk4' })).toBeNull();
    expect(parseWirePokemon({ ...toWire(encodePartyPk4(mon)), format: 'pk5' })).toBeNull();
    expect(parseWirePokemon(toWire(encodePartyPk5({ ...mon, species: 650 }), 'pk5'))).toBeNull();
    expect(parseWirePokemon(toWire(encodePartyPk5({ ...mon, item: 627 }), 'pk5'))).toBeNull();
    expect(parseWirePokemon(toWire(encodePartyPk4({ ...mon, item: 537 })))).toBeNull();
  });

  test('rechaza un protocolo o un formato desconocidos', () => {
    const w = toWire(new Uint8Array(PK4_PARTY_SIZE));
    expect(() => fromWire({ ...w, protocol: 2 } as never)).toThrow();
    expect(() => fromWire({ ...w, format: 'pk7' } as never)).toThrow();
  });

  test('el anuncio de juego de una ROM Pokémon lleva la versión del formato de red de la familia', () => {
    const id = { rom: { sha1: 'x', header: { title: 'T', gameCode: 'IPGS' }, systemId: 'nds' }, match: null };
    const hello = peerHello(id, { systems: [], families: [pokemonFamily], engines: [], features: [] }, []);
    expect(hello.familyId).toBe('pokemon');
    expect(hello.familyWire).toBe(WIRE_PROTOCOL);
  });

  test('la presencia en el mapa solo se muestra en el mismo mundo', () => {
    const at = (world: string): WirePosition => ({ protocol: 1, world, mapId: 1, x: 0, y: 0 });
    expect(sameWorld(at('johto'), at('johto'))).toBe(true);
    expect(sameWorld(at('johto'), at('sinnoh'))).toBe(false);
  });
});

describe('búsqueda genérica del equipo en el tiempo', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date(2026, 11, 7, 12, 0, 0) }));
  afterEach(() => vi.useRealTimers());

  /** Memoria mutable: se puede escribir un equipo en cualquier dirección entre lecturas. */
  function liveCtx() {
    const buf = new Uint8Array(MAIN.size);
    const ctx = ctxWith(null);
    ctx.memory = () => new MemoryView(MAIN, buf);
    const putParty = (off: number, species: number) => {
      const dv = new DataView(buf.buffer);
      dv.setUint32(off, 6, true);
      dv.setUint32(off + 4, 1, true);
      buf.set(encodePartyPk4(partyMon({ pid: species, species, nickname: 'X', level: 5, hp: 1, maxHp: 1 })), off + 8);
    };
    const clear = (off: number) => buf.fill(0, off, off + 8 + PK4_PARTY_SIZE);
    pokemonFamily.activate(ctx);
    const party = ctx.capabilities.get(PARTY);
    if (isUnavailable(party)) throw new Error('la familia no ofrece PARTY');
    return { read: () => party.read(), putParty, clear };
  }
  const species = (r: ReturnType<ReturnType<typeof liveCtx>['read']>) => (isUnavailable(r) ? null : r.mons[0].species);

  test('vuelve a buscar a los 2 s, y no antes, si al principio no había equipo (pantalla de título)', () => {
    const live = liveCtx();
    expect(species(live.read())).toBeNull();
    live.putParty(0x3000, 152);
    vi.advanceTimersByTime(1999);
    expect(species(live.read())).toBeNull();
    vi.advanceTimersByTime(1);
    expect(species(live.read())).toBe(152);
  });

  test('si el equipo cambia de dirección, lo vuelve a encontrar', () => {
    const live = liveCtx();
    live.putParty(0x3000, 152);
    expect(species(live.read())).toBe(152);
    live.clear(0x3000);
    live.putParty(0x5000, 155);
    vi.advanceTimersByTime(2000);
    expect(species(live.read())).toBe(155);
  });

  test('mientras la dirección encontrada siga valiendo, no vuelve a buscar', () => {
    const live = liveCtx();
    live.putParty(0x5000, 155);
    expect(species(live.read())).toBe(155);
    live.putParty(0x1000, 152); // otro equipo válido en una dirección menor: una búsqueda nueva lo elegiría
    vi.advanceTimersByTime(10_000);
    expect(species(live.read())).toBe(155);
  });
});

test('la capacidad de los rivales en combate se llama pokemon.battle', () => {
  expect(BATTLE.id).toBe('pokemon.battle');
});

test('los mensajes completos de DS conservan cada byte de la versión anterior', () => {
  const mon = partyMon({ pid: 7, species: 152, nickname: 'CHIKORITA', level: 5, hp: 20, maxHp: 20 });
  expect(JSON.stringify(toWire(encodePartyPk4(mon)))).toBe(
    '{"protocol":1,"format":"pk4","data":"BwAAAAAAbgsMyP+HlO/xv6m7QmNAq8hBS5ht5RtN1gM30CdjQMNP0Slkjx9URQpQSvikWSKAhKblu+fLZuYqfmEYPoLpOtjlRlopK/6mrtlL0eFBGvaAbXP8ijsnPwTvZfZMSo2hMW5+/WSgK8/OepfgvFxTni0fZsv5/j3Nq1NZgEKIy6c1c2zM8Dvk1cqzv//ZrTDu5hYDbPl4RngsRHrJMVhLq9ZnzhZlBwc3s7l+x9t3G/GryKkJ/ten9JvrWGhTYjEYbOsJTqgnyt1gOmorjEhyQa9MZUYBUrsJUuZcdW+xrX4dcrVK3HM="}',
  );
  expect(JSON.stringify(toWire(encodePartyPk5({ ...mon, generation: 5 }), 'pk5'))).toBe(
    '{"protocol":1,"format":"pk5","data":"BwAAAAAANArAG43MWlX5y9e3/obYS6RLlP+hnC3gDXXqZ09bumVovPxDDlHotzFwCvjbvqTPk7MFDqlzCjwNu2T4qVNfclIve8iDDw0pOtoyl9fRYDNiA/IwLSEAdM4ardJ9ejGOsaCot5+E1IK8YJ+CZp8cAZxv3S0X3BHRconTTlU0g0W0tmzM8Dvk1cqzv//ZrTDu5hYDbPl4RngsRHrJMVhLq9ZnzhZlBwc3s7l+x9t3G/GryKkJ/ten9JvrWGhTYjEYbOsJTqgnyt1gOmorjEhyQa9MZUYBUg=="}',
  );
});
