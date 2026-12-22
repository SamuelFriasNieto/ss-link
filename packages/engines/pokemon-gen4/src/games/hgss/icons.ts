/**
 * La paleta (0 a 2) de cada especie, por su número; después, las de los huevos y las formas
 * (`sPokemonPalNoBySpeciesAndForm`).
 */
export const PALETTES =
  '0111000022110122000210022202222222200210022100000222111212000002220201112211100000012222222222222122' +
  '0001112212211001000022012102200222000000220100000220111111222222200102200012200200122111122111002220' +
  '0001022200200120020022000020000000212211111020101011101000000222202021111110220011120112211110222120' +
  '0222222001000020120020101021111110002100000102000200100001000202200001022000022002201001111002200002' +
  '2000001000111100000010002222201020220010000000222110200100011001021021102201022000022000000010120000' +
  '00000000000000000000000000010100001000000001';

/** Los primeros archivos son la paleta y las animaciones: el icono de la especie n es el n + 7. */
export const FIRST = 7;
export const MANAPHY = 490;
export const EGG = { image: 501, palette: 494 };
export const MANAPHY_EGG = { image: 502, palette: 495 };

/** Especies con un icono por forma: cuántas tienen, y dónde están el icono y la paleta de la forma 1. La 0 es la normal. */
export const FORMS: Record<number, { forms: number; image: number; palette: number }> = {
  386: { forms: 4, image: 503, palette: 496 }, // Deoxys
  201: { forms: 28, image: 507, palette: 499 }, // Unown
  412: { forms: 3, image: 534, palette: 527 }, // Burmy
  413: { forms: 3, image: 536, palette: 529 }, // Wormadam
  422: { forms: 2, image: 538, palette: 531 }, // Shellos
  423: { forms: 2, image: 539, palette: 532 }, // Gastrodon
  487: { forms: 2, image: 540, palette: 533 }, // Giratina
  492: { forms: 2, image: 541, palette: 534 }, // Shaymin
  479: { forms: 6, image: 542, palette: 535 }, // Rotom
};

/** `image`: el número de archivo en el paquete de iconos. `palette`: cuál de las paletas del paquete. */
