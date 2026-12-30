// Genera data/items-es.json (objetos de HeartGold y SoulSilver, 1-536, en español) y data/items-gen5-es.json (los de Blanco y Negro,
// 1-626, que tienen otro nombre que en el primero o que no están en él; vacío, si ese número ya no se usa) desde los CSV de
// PokeAPI. El índice es el número del objeto en los juegos de su generación. Los números que el juego no usa quedan vacíos.
import { writeFileSync } from 'node:fs';

const BASE = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv';
const ES = '7';
const MAX = 536;
/** El último de los textos y de los datos de las ROMs de España (comprobado en #344). */
const MAX_GEN5 = 626;
const MAX_XY = 717;

const rows = async (file) => (await (await fetch(`${BASE}/${file}`)).text()).split(/\r?\n/).slice(1).filter(Boolean);
const spanish = new Map();
for (const line of await rows('item_names.csv')) {
  const [, id, lang, name] = line.match(/^(\d+),(\d+),(.*)$/) ?? [];
  if (lang === ES) spanish.set(id, name.replace(/^"(.*)"$/, '$1').replaceAll('""', '"'));
}
/** Número en el juego -> los ids de PokeAPI que lo tienen, que en Gen 5 a veces son varios. */
const indices = { 4: new Map(), 5: new Map(), 6: new Map() };
for (const line of await rows('item_game_indices.csv')) {
  const [id, gen, index] = line.split(',');
  indices[gen]?.set(Number(index), [...(indices[gen].get(Number(index)) ?? []), id]);
}

const unnamed = [];
const names = Array.from({ length: MAX + 1 }, (_, i) => {
  const id = i > 0 && indices[4].get(i)?.at(-1);
  if (id && !spanish.has(id)) unnamed.push(i);
  return (id && spanish.get(id)) || '';
});
writeFileSync('data/items-es.json', JSON.stringify(names) + '\n');
console.log(`data/items-es.json: ${names.filter(Boolean).length} objetos; sin nombre en español: ${unnamed.join(', ') || 'ninguno'}`);

const changed = {};
for (let i = 1; i <= MAX_GEN5; i++) {
  const named = (indices[5].get(i) ?? []).map((id) => spanish.get(id)).filter(Boolean);
  if (named.includes(names[i])) continue;
  if (named.length || names[i]) changed[i] = named[0] ?? '';
}
writeFileSync('data/items-gen5-es.json', JSON.stringify(changed) + '\n');
console.log(`data/items-gen5-es.json: ${Object.keys(changed).length} objetos`);

// Una tabla independiente: hay números de DS que X e Y dejan de usar o reutilizan.
const xy = Array.from({ length: MAX_XY + 1 }, (_, i) => {
  const id = indices[6].get(i)?.at(-1);
  return id ? (spanish.get(id) ?? '') : '';
});
writeFileSync('data/items-gen6-es.json', JSON.stringify(xy) + '\n');
console.log(`data/items-gen6-es.json: ${xy.filter(Boolean).length} objetos`);

// Esmeralda, de la lista de PKHeX: lleva los nombres del propio juego, y a PokeAPI le faltan algunos. «???» es un número sin usar.
const MAX_GEN3 = 376;
const text = await (await fetch('https://raw.githubusercontent.com/kwsch/PKHeX/master/PKHeX.Core/Resources/text/items/gen3/text_ItemsG3_es.txt')).text();
const emerald = text
  .replace(/^\uFEFF/, '')
  .split(/\r?\n/)
  .slice(0, MAX_GEN3 + 1)
  .map((name, i) => (i === 0 || name === '???' ? '' : name));
writeFileSync('data/items-gen3-es.json', JSON.stringify(emerald) + '\n');
console.log(`data/items-gen3-es.json: ${emerald.filter(Boolean).length} objetos`);
