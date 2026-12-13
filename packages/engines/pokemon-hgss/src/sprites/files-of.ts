// Qué archivos de la ROM de HeartGold y SoulSilver son el sprite de cada Pokémon (ADR 0035). Son números del juego,
// iguales en todas sus versiones: de `GetMonSpriteCharAndPlttNarcIdsEx`, en pret/pokeheartgold, mirando al frente.
import type { MonLook } from '@ss-link/family-pokemon';

/** Todas las especies, seis archivos cada una: espalda y frente (hembra y macho) y las paletas normal y variocolor. */
const SPECIES = 'a/0/0/4';
/** Los huevos y las especies con varias formas (`otherpoke`). */
const FORMS = 'a/1/1/4';

export interface SpriteFiles {
  /** La ruta del NARC en la ROM. */
  archive: string;
  image: number;
  /** El del otro sexo, por si el suyo está vacío (las especies de un solo sexo). Donde no hay dos, el mismo. */
  otherImage: number;
  palette: number;
}

/** Los archivos de una especie con formas, por su número de forma. `shiny` es 0 o 1. */
interface FormFiles {
  forms: number;
  image(form: number): number;
  palette(form: number, shiny: number): number;
}

/** Espalda y frente seguidos por cada forma. La paleta, la normal y la variocolor de cada forma, o una para todas. */
const pairs = (forms: number, image: number, palette: number, ownPalette = true): FormFiles => ({
  forms,
  image: (form) => image + 1 + form * 2,
  palette: (form, shiny) => palette + shiny + (ownPalette ? form * 2 : 0),
});

const MANAPHY = 490;

const WITH_FORMS: Record<number, FormFiles> = {
  386: pairs(4, 0x00, 0x9e, false), // Deoxys
  201: pairs(28, 0x08, 0xa0, false), // Unown
  351: { forms: 4, image: (f) => 0x44 + f, palette: (f, s) => 0xa2 + s * 4 + f }, // Castform
  412: pairs(3, 0x48, 0xaa), // Burmy
  413: pairs(3, 0x4e, 0xb0), // Wormadam
  422: { forms: 2, image: (f) => 0x56 + f, palette: (f, s) => 0xb6 + s + f * 2 }, // Shellos
  423: { forms: 2, image: (f) => 0x5a + f, palette: (f, s) => 0xba + s + f * 2 }, // Gastrodon
  421: { forms: 2, image: (f) => 0x5e + f, palette: (f, s) => 0xbe + s * 2 + f }, // Cherrim
  493: pairs(18, 0x60, 0xc2), // Arceus
  492: pairs(2, 0x86, 0xe8), // Shaymin
  479: pairs(6, 0x8a, 0xec), // Rotom
  487: pairs(2, 0x96, 0xf8), // Giratina
  172: pairs(2, 0x9a, 0xfc), // Pichu
};

const EGG = { image: 0x84, palette: 0xe6 };

export function filesOf({ species, form, female, shiny, egg }: MonLook): SpriteFiles {
  if (egg) {
    const which = species === MANAPHY ? 1 : 0;
    return { archive: FORMS, image: EGG.image + which, otherImage: EGG.image + which, palette: EGG.palette + which };
  }
  const tint = shiny ? 1 : 0;
  const forms = WITH_FORMS[species];
  if (forms) {
    const known = form < forms.forms ? form : 0; // como el juego: una forma que no conoce es la normal
    return { archive: FORMS, image: forms.image(known), otherImage: forms.image(known), palette: forms.palette(known, tint) };
  }
  const [femaleFront, maleFront] = [species * 6 + 2, species * 6 + 3];
  return {
    archive: SPECIES,
    image: female ? femaleFront : maleFront,
    otherImage: female ? maleFront : femaleFront,
    palette: species * 6 + 4 + tint,
  };
}
