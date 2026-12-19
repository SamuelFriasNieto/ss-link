import { describe, expect, test } from 'vitest';
import { CATCH_FUNCTIONS, catchPatches, findCatchSites } from './catch';

const BASE = 0x02237900;
const SIZE = 0x40000;
/** Dónde va cada función en el trozo de mentira. */
const AT = { selection: 0x02248888, itemInput: 0x0224ab30, getPokemon: 0x022465e8 };

/** El trozo 12 de mentira: cada función con su huella y, en cada sitio, lo que tiene el juego. */
function overlay({ skip = null as keyof typeof AT | null, wrong = false } = {}) {
  const code = new Uint8Array(SIZE);
  const dv = new DataView(code.buffer);
  const put = (address: number, halves: number[]) => halves.forEach((h, i) => dv.setUint16(address - BASE + i * 2, h, true));
  const call = (at: number, to: number) => {
    const off = (to - (at + 4)) >> 1;
    put(at, [0xf000 | ((off >> 11) & 0x7ff), 0xf800 | (off & 0x7ff)]);
  };
  for (const [name, fn] of Object.entries(CATCH_FUNCTIONS) as [keyof typeof AT, (typeof CATCH_FUNCTIONS)[keyof typeof AT]][]) {
    if (name === skip) continue;
    put(
      AT[name],
      fn.print.split(' ').map((h) => (h === '....' ? 0 : parseInt(h, 16))),
    );
    for (const site of Object.values(fn.sites)) if ('game' in site) put(AT[name] + site.at, site.game);
  }
  call(AT.selection + CATCH_FUNCTIONS.selection.sites.targetMenu.at, 0x0226303c);
  call(AT.itemInput + CATCH_FUNCTIONS.itemInput.sites.aim.at, 0x02253de0);
  call(AT.getPokemon + CATCH_FUNCTIONS.getPokemon.sites.deleteBall.at, 0x02233f0c);
  if (wrong) put(AT.getPokemon + CATCH_FUNCTIONS.getPokemon.sites.caught.at, [0x4770]);
  return { base: BASE, code };
}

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
    });
  });

  test.each(Object.keys(AT) as (keyof typeof AT)[])('sin %s no se puede capturar', (skip) => {
    expect(findCatchSites(overlay({ skip }))).toBeNull();
  });

  test('si en un sitio no está lo que se espera, no se toca nada', () => {
    expect(findCatchSites(overlay({ wrong: true }))).toBeNull();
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
});
