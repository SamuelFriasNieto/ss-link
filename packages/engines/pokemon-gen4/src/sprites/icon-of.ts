// Qué icono del menú de equipo es el de cada Pokémon, y con qué paleta (ADR 0035). Son números del juego, iguales en todas
// sus versiones: de `GetMonIconNaixEx` y `GetMonIconPaletteEx`, en pret/pokeheartgold.
import type { MonLook } from '@ss-link/family-pokemon';

import { EGG, FIRST, FORMS, MANAPHY, MANAPHY_EGG, PALETTES } from '../tables';

export interface Icon {
  image: number;
  palette: number;
}

export function iconOf({ species, form, egg }: MonLook): Icon {
  const at = (image: number, palette: number): Icon => ({ image, palette: Number(PALETTES[palette] ?? 0) });
  if (egg) {
    const which = species === MANAPHY ? MANAPHY_EGG : EGG;
    return at(which.image, which.palette);
  }
  const own = FORMS[species];
  // Como el juego: una forma sin icono propio, o que no conoce, lleva el normal.
  return own && form > 0 && form < own.forms ? at(own.image + form - 1, own.palette + form - 1) : at(species + FIRST, species);
}
