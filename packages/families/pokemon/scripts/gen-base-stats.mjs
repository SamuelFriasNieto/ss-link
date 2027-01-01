// Genera, de la 3.ª a la 6.ª generación, data/base-stats-gen<n>.json (stats base, con formas), data/ev-yield-gen<n>.json (los puntos
// de esfuerzo que da cada especie al derrotarla, con formas) y data/types-gen<n>.json (sus tipos, con formas) desde las tablas
// personales de Esmeralda, HG/SS, Blanco y Negro y Rubí Omega y Zafiro Alfa (las de X e Y con más formas) de PKHeX, y data/abilities-gen3.json (las dos habilidades de cada especie,
// repetida si solo tiene una: en la 3.ª el Pokémon solo lleva un bit que dice cuál). La de Blanco y Negro es la de las ROMs de España (comprobado en #344).
// Se usa PKHeX y no PokeAPI porque PokeAPI da los datos actuales, y algunas especies cambiaron en Gen 6 o después.
import { writeFileSync } from 'node:fs';

const URL = 'https://raw.githubusercontent.com/kwsch/PKHeX/master/PKHeX.Core/Resources/byte/personal';
/** `size`: lo que ocupa una fila (PersonalInfo3, PersonalInfo4, PersonalInfo5BW y PersonalInfo6AO); `count` y `index`: cuántas formas y la fila de la primera (la 3.ª no las tiene: Deoxys lleva los de Velocidad, la única de Esmeralda). */
const GAMES = [
  { gen: 3, table: 'personal_e', max: 386, size: 0x1c },
  { gen: 4, table: 'personal_hgss', max: 493, size: 0x2c, count: 0x29, index: 0x2a },
  { gen: 5, table: 'personal_bw', max: 649, size: 0x3c, count: 0x20, index: 0x1c },
  { gen: 6, table: 'personal_ao', max: 721, size: 0x50, count: 0x20, index: 0x1c },
];
/** En la tabla: PS, Ataque, Defensa, Velocidad, At. Esp., Def. Esp. En el JSON, el orden de StatSet. */
const toStatSet = ([hp, atk, def, spe, spa, spd]) => [hp, atk, def, spa, spd, spe];

/** Los tipos, en 0x06 y 0x07 (el mismo dos veces si solo tiene uno), con la numeración de PKHeX, que no tiene «???». */
const TYPES = [
  'normal',
  'fighting',
  'flying',
  'poison',
  'ground',
  'rock',
  'bug',
  'ghost',
  'steel',
  'fire',
  'water',
  'grass',
  'electric',
  'psychic',
  'ice',
  'dragon',
  'dark',
  'fairy',
];
const ARCEUS = 493;

for (const game of GAMES) {
  const res = await fetch(`${URL}/${game.table}`);
  if (!res.ok) throw new Error(`PKHeX respondió ${res.status}`);
  const raw = new Uint8Array(await res.arrayBuffer());
  if (raw.length % game.size !== 0 || raw.length / game.size <= game.max) throw new Error(`Tabla inesperada: ${raw.length} bytes`);
  const u16 = (at) => raw[at] | (raw[at + 1] << 8);
  const stats = (i) => toStatSet([...raw.subarray(i * game.size, i * game.size + 6)]);
  /** Los puntos de esfuerzo van en 0x0A, 16 bits con 2 por estadística, en el mismo orden que las stats. */
  const evs = (i) => toStatSet([0, 1, 2, 3, 4, 5].map((k) => (u16(i * game.size + 0x0a) >> (k * 2)) & 3));
  const types = (i) => {
    const both = [raw[i * game.size + 6], raw[i * game.size + 7]].map((t) => TYPES[t]);
    if (both.includes(undefined)) throw new Error(`Tipo inesperado en la fila ${i}`);
    return [...new Set(both)];
  };

  /** Una tabla por especie y, solo para las formas con datos propios, especie -> datos de las formas 1, 2… */
  const table = (entry) => {
    const species = [null];
    const forms = {};
    for (let id = 1; id <= game.max; id++) {
      species.push(entry(id));
      if (game.count === undefined) continue;
      const count = raw[id * game.size + game.count];
      const index = u16(id * game.size + game.index);
      if (count > 1 && index > 0) forms[id] = Array.from({ length: count - 1 }, (_, f) => entry(index + f));
    }
    return { species, forms };
  };

  for (const [name, entry] of [
    ['base-stats', stats],
    ['ev-yield', evs],
    ['types', types],
  ]) {
    const file = `data/${name}-gen${game.gen}.json`;
    const t = table(entry);
    // La tabla no da los de las formas de Arceus: cada una es de un tipo, con la numeración del juego (en Gen 4, «???» en el 9).
    if (entry === types && game.gen > 3)
      t.forms[ARCEUS] = [...TYPES.slice(1, 9), ...(game.gen === 4 ? ['unknown'] : []), ...TYPES.slice(9, game.gen === 6 ? 18 : 17)].map((type) => [type]);
    writeFileSync(file, JSON.stringify(t) + '\n');
    console.log(`${file}: ${game.max} especies y ${Object.keys(t.forms).length} con formas propias`);
  }

  if (game.gen === 3) {
    const pairs = Array.from({ length: game.max + 1 }, (_, id) => (id ? [...raw.subarray(id * game.size + 0x16, id * game.size + 0x18)] : null));
    writeFileSync('data/abilities-gen3.json', JSON.stringify(pairs) + '\n');
  }
}
