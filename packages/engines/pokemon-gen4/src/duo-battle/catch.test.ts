import { describe, expect, test } from 'vitest';
import { CATCH_AT as AT, fakeBattleOverlay as overlay } from '../test/fake-code';
import { catchPatches, findCatchSites, findRoomSite, ROOM } from './catch';

describe('los sitios del código de combate para capturar', () => {
  test('se encuentran por su huella, con las funciones del juego a las que llaman', () => {
    expect(findCatchSites(overlay())).toEqual({
      bagBlock: 0x02248c20,
      bagResult: 0x02248e6a,
      aim: 0x0224ab44,
      battler: 0x02246616,
      start: 0x02246676,
      caught: 0x022468fa,
      freeTail: 0x02247202,
      exit: 0x02247256,
      targetMenu: 0x0226303c,
      randomTarget: 0x02253de0,
      deleteBall: 0x02233f0c,
      memoInBattle: 0x02256814,
      partyAdd: 0x02074524,
      findBox: 0x02073d54,
      placeInBox: 0x02073bfc,
      dexCaughtInBattle: 0x0223c330,
      memo: 0x020720fc,
      caughtFlag: 0x0202a434,
      seenFlag: 0x0202a36c,
      bagShut: 0xd01d,
      act: 13,
      pickTarget: 6,
    });
  });

  test('los de Platino: los mismos bytes en otros sitios, y la Ball leída de un dato (#226)', () => {
    const [hgss, pt] = [findCatchSites(overlay())!, findCatchSites(overlay({ form: 1 }))!];
    expect(pt).toMatchObject({
      bagBlock: AT.selection + 0x378,
      bagResult: AT.selection + 0x5c0,
      aim: AT.itemInput + 0x14,
      battler: AT.getPokemon + 0x2e,
      start: AT.getPokemon + 0x8c,
      caught: AT.getPokemon + 0x30e,
      freeTail: AT.getPokemon + 0xb3a,
      exit: AT.getPokemon + 0xb96,
    });
    for (const name of [
      'targetMenu',
      'deleteBall',
      'memoInBattle',
      'partyAdd',
      'findBox',
      'placeInBox',
      'dexCaughtInBattle',
      'memo',
      'caughtFlag',
      'seenFlag',
    ] as const)
      expect(pt[name], name).toBe(hgss[name]);
    expect(findCatchSites(overlay({ form: 1, wrong: true }))).toBeNull();
  });

  test('los de Diamante: otra función para elegir, con sus pasos uno antes (#275)', () => {
    const [hgss, dp] = [findCatchSites(overlay())!, findCatchSites(overlay({ form: 2 }))!];
    expect(dp).toMatchObject({
      bagBlock: AT.selection + 0x28e,
      bagResult: AT.selection + 0x4c6,
      bagShut: 0xd020,
      act: 12,
      pickTarget: 5,
      aim: AT.itemInput + 0x14,
      battler: AT.getPokemon + 0x2e,
      start: AT.getPokemon + 0x8c,
      caught: AT.getPokemon + 0x30e,
      freeTail: AT.getPokemon + 0xad8,
      exit: AT.getPokemon + 0xb34,
    });
    for (const name of [
      'targetMenu',
      'deleteBall',
      'memoInBattle',
      'partyAdd',
      'findBox',
      'placeInBox',
      'dexCaughtInBattle',
      'memo',
      'caughtFlag',
      'seenFlag',
    ] as const)
      expect(dp[name], name).toBe(hgss[name]);
    expect(findCatchSites(overlay({ form: 2, wrong: true }))).toBeNull();
  });

  test.each(Object.keys(AT) as (keyof typeof AT)[])('sin %s no se puede capturar', (skip) => {
    expect(findCatchSites(overlay({ skip }))).toBeNull();
  });

  test('si en un sitio no está lo que se espera, no se toca nada', () => {
    expect(findCatchSites(overlay({ wrong: true }))).toBeNull();
  });
});

describe('la mochila (trozo 8): «sin sitio, no se lanza»', () => {
  const BAG_BASE = 0x0221be60;
  const bag = (print: string = ROOM[0].print) => {
    const code = new Uint8Array(0x10000);
    const dv = new DataView(code.buffer);
    print.split(' ').forEach((h, i) => dv.setUint16(0x6f06 + i * 2, h === '....' ? 0xf000 : parseInt(h, 16), true));
    return { base: BAG_BASE, code };
  };

  test('el sitio es la llamada que cuenta el equipo, con lo que tiene el juego ahí', () => {
    expect(findRoomSite(bag())).toEqual({ at: BAG_BASE + 0x6f06 + ROOM[0].reads, game: bag().code.slice(0x6f06 + ROOM[0].reads, 0x6f06 + ROOM[0].reads + 8) });
  });

  test('si no está, no se toca', () => {
    expect(findRoomSite(bag(ROOM[0].print.replace('2806', '2807')))).toBeNull();
  });
});

describe('lo que se escribe en el código de combate', () => {
  const sites = findCatchSites(overlay())!;
  const labels = { target: 0x023d9101, aim: 0x023d9201, start: 0x023d9301, caught: 0x023d9401 };
  const halves = (bytes: Uint8Array) => [...new Uint16Array(bytes.slice().buffer)];
  const bl = (at: number, to: number) => {
    const off = ((to & ~1) - (at + 4)) >> 1;
    return [0xf000 | ((off >> 11) & 0x7ff), 0xf800 | (off & 0x7ff)];
  };

  test('la mochila se abre, y cada sitio salta a lo nuestro', () => {
    const pieces = new Map(catchPatches(sites, labels).map((p) => [p.address, halves(p.bytes)]));
    expect(pieces.get(sites.bagBlock)).toEqual([0xe01d]);
    expect(pieces.get(sites.bagResult)).toEqual(bl(sites.bagResult, labels.target));
    expect(pieces.get(sites.aim)).toEqual(bl(sites.aim, labels.aim));
    expect(pieces.get(sites.start)).toEqual(bl(sites.start, labels.start));
    expect(pieces.get(sites.caught)).toEqual(bl(sites.caught, labels.caught));
    // El blanco de la Ball es el elegido (`ctx->battlerIdTarget`), no el primero que quede.
    expect(pieces.get(sites.battler)).toEqual([0x6ef7, 0x46c0, 0x46c0]);
  });

  test('el salto que abre la mochila va adonde iba el del juego', () => {
    const dp = findCatchSites(overlay({ form: 2 }))!;
    expect(
      catchPatches(dp, labels)
        .filter((p) => p.address === dp.bagBlock)
        .map((p) => halves(p.bytes)),
    ).toEqual([[0xe020]]);
  });
});
