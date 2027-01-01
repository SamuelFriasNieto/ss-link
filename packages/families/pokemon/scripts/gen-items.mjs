// Genera data/items-<idioma>.json (objetos de HeartGold y SoulSilver, 1-536) y data/items-gen5-<idioma>.json (los de Blanco y Negro,
// 1-626, que tienen otro nombre que en el primero o que no están en él; vacío, si ese número ya no se usa) desde los CSV de
// PokeAPI. El índice es el número del objeto en los juegos de su generación. Los números que el juego no usa quedan vacíos.
// En inglés salen los españoles (ADR 0042).
import { writeFileSync } from 'node:fs';

const BASE = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv';
/** Cada idioma, con su número en PokeAPI. */
const LANGUAGES = { es: '7', fr: '5' };
const MAX = 536;
/** El último de los textos y de los datos de las ROMs de España (comprobado en #344). */
const MAX_GEN5 = 626;
/** El de Rubí Omega y Zafiro Alfa, que siguen la numeración de X e Y (717). */
const MAX_GEN6 = 775;
const MAX_GEN3 = 376;

const rows = async (file) => (await (await fetch(`${BASE}/${file}`)).text()).split(/\r?\n/).slice(1).filter(Boolean);
/** De cada idioma, cómo se llama cada objeto, por su id de PokeAPI. */
const namesIn = Object.fromEntries(Object.keys(LANGUAGES).map((locale) => [locale, new Map()]));
for (const line of await rows('item_names.csv')) {
  const [, id, lang, name] = line.match(/^(\d+),(\d+),(.*)$/) ?? [];
  const locale = Object.keys(LANGUAGES).find((l) => LANGUAGES[l] === lang);
  if (locale) namesIn[locale].set(id, name.replace(/^"(.*)"$/, '$1').replaceAll('""', '"'));
}
/** Número en el juego -> los ids de PokeAPI que lo tienen, que en Gen 5 a veces son varios. */
const indices = { 4: new Map(), 5: new Map(), 6: new Map() };
for (const line of await rows('item_game_indices.csv')) {
  const [id, gen, index] = line.split(',');
  indices[gen]?.set(Number(index), [...(indices[gen].get(Number(index)) ?? []), id]);
}

for (const [locale, named] of Object.entries(namesIn)) {
  const unnamed = [];
  const names = Array.from({ length: MAX + 1 }, (_, i) => {
    const id = i > 0 && indices[4].get(i)?.at(-1);
    if (id && !named.has(id)) unnamed.push(i);
    return (id && named.get(id)) || '';
  });
  writeFileSync(`data/items-${locale}.json`, JSON.stringify(names) + '\n');
  console.log(`data/items-${locale}.json: ${names.filter(Boolean).length} objetos; sin nombre: ${unnamed.join(', ') || 'ninguno'}`);

  const changed = {};
  for (let i = 1; i <= MAX_GEN5; i++) {
    const own = (indices[5].get(i) ?? []).map((id) => named.get(id)).filter(Boolean);
    if (own.includes(names[i])) continue;
    if (own.length || names[i]) changed[i] = own[0] ?? '';
  }
  writeFileSync(`data/items-gen5-${locale}.json`, JSON.stringify(changed) + '\n');
  console.log(`data/items-gen5-${locale}.json: ${Object.keys(changed).length} objetos`);

  // Una tabla independiente: hay números de DS que X e Y dejan de usar o reutilizan.
  const gen6 = Array.from({ length: MAX_GEN6 + 1 }, (_, i) => {
    const id = indices[6].get(i)?.at(-1);
    return id ? (named.get(id) ?? '') : '';
  });
  writeFileSync(`data/items-gen6-${locale}.json`, JSON.stringify(gen6) + '\n');
  console.log(`data/items-gen6-${locale}.json: ${gen6.filter(Boolean).length} objetos`);

  // Esmeralda, de la lista de PKHeX: lleva los nombres del propio juego, y a PokeAPI le faltan algunos. Uno sin usar es todo «?».
  const text = await (
    await fetch(`https://raw.githubusercontent.com/kwsch/PKHeX/master/PKHeX.Core/Resources/text/items/gen3/text_ItemsG3_${locale}.txt`)
  ).text();
  const emerald = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .slice(0, MAX_GEN3 + 1)
    .map((name, i) => (i === 0 || /^\?+$/.test(name) ? '' : name));
  writeFileSync(`data/items-gen3-${locale}.json`, JSON.stringify(emerald) + '\n');
  console.log(`data/items-gen3-${locale}.json: ${emerald.filter(Boolean).length} objetos`);
}
