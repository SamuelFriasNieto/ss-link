import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { gameCodeFromRom, loadAddressTable, parseAddressTable, AddressTable } from '../../src/game/addresses';
import { GameStateReader } from '../../src/game/state';
import { encodePartyPk4 } from '../../src/game/pk4';
import { Ram, RAM_BASE } from '../../src/game/ram';

describe('tabla de direcciones', () => {
  test('código del juego desde la cabecera de la ROM', () => {
    const rom = new Uint8Array(0x200);
    rom.set([...'IPGS'].map((c) => c.charCodeAt(0)), 0x0c);
    expect(gameCodeFromRom(rom)).toBe('IPGS');
  });

  test('sin archivo para ese juego devuelve null', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sslink-'));
    expect(loadAddressTable(dir, 'XXXX')).toBeNull();
  });

  test('carga el archivo del juego', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sslink-'));
    mkdirSync(join(dir, 'roms'));
    writeFileSync(join(dir, 'roms', 'IPGS.json'), JSON.stringify({ game: 'IPGS', fields: {} }));
    expect(loadAddressTable(dir, 'IPGS')).toEqual({ game: 'IPGS', fields: {} });
  });

  test('acepta números en hexadecimal como texto', () => {
    const t = parseAddressTable({ game: 'IPGS', fields: { x: { base: '0x02000010', offsets: ['0x4'], type: 'u16' } } });
    expect(t.fields.x).toEqual({ base: 0x02000010, offsets: [4], type: 'u16' });
  });

  test('formato inválido da un error que nombra el campo', () => {
    expect(() => parseAddressTable({ game: 'IPGS', fields: { x: { base: 'hola' } } })).toThrow(/x/);
  });
});

const PARTY_AT = 0x02002000;

function ram(opts: { coords?: boolean; party?: boolean } = {}): Ram {
  const buf = new Uint8Array(0x10000);
  const dv = new DataView(buf.buffer);
  if (opts.coords) {
    dv.setUint32(0x10, 0x02000100, true); // puntero
    dv.setUint16(0x100 + 4, 12, true); // x
    dv.setUint16(0x100 + 8, 7, true); // y
    dv.setUint16(0x20, 41, true); // mapa (fijo)
  }
  if (opts.party) {
    const off = PARTY_AT - RAM_BASE;
    dv.setUint32(off, 6, true);
    dv.setUint32(off + 4, 1, true);
    buf.set(encodePartyPk4({ pid: 7, species: 155, nickname: 'Fuego', level: 5, hp: 18, maxHp: 20 }), off + 8);
    dv.setUint32(0x30, PARTY_AT, true); // puntero al equipo
  }
  return new Ram(buf);
}

const TABLE: AddressTable = {
  game: 'IPGS',
  fields: {
    mapId: { base: 0x02000020, offsets: [], type: 'u16' },
    x: { base: 0x02000010, offsets: [4], type: 'u16' },
    y: { base: 0x02000010, offsets: [8], type: 'u16' },
  },
};

describe('GameStateReader', () => {
  test('RAM vacía: todo null y sin excepciones', () => {
    const s = new GameStateReader(TABLE).read(ram());
    expect(s).toEqual({ mapId: 0, x: null, y: null, party: [], partySource: 'none' });
  });

  test('sin tabla: coordenadas null y equipo automático', () => {
    const s = new GameStateReader(null).read(ram({ party: true }));
    expect(s.x).toBeNull();
    expect(s.partySource).toBe('auto');
    expect(s.party.map((m) => m.nickname)).toEqual(['Fuego']);
  });

  test('con tabla: mapa y coordenadas vía punteros', () => {
    const s = new GameStateReader(TABLE).read(ram({ coords: true, party: true }));
    expect([s.mapId, s.x, s.y]).toEqual([41, 12, 7]);
    expect(s.partySource).toBe('auto');
  });

  test('equipo desde la tabla', () => {
    const t: AddressTable = { ...TABLE, fields: { ...TABLE.fields, party: { base: 0x02000030, offsets: [0] } } };
    const s = new GameStateReader(t).read(ram({ coords: true, party: true }));
    expect(s.partySource).toBe('table');
    expect(s.party[0].species).toBe(155);
  });
});
