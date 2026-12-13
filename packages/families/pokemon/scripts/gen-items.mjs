// Genera data/items-es.json (objetos de HeartGold y SoulSilver, 1-536, en español) desde los CSV de PokeAPI. El índice es
// el número del objeto en los juegos de la cuarta generación. Los números que el juego no usa quedan vacíos.
import { writeFileSync } from 'node:fs';

const BASE = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv';
const ES = '7';
const GEN = '4';
const MAX = 536;

const rows = async (file) => (await (await fetch(`${BASE}/${file}`)).text()).split(/\r?\n/).slice(1).filter(Boolean);
const spanish = new Map();
for (const line of await rows('item_names.csv')) {
  const [, id, lang, name] = line.match(/^(\d+),(\d+),(.*)$/) ?? [];
  if (lang === ES) spanish.set(id, name.replace(/^"(.*)"$/, '$1').replaceAll('""', '"'));
}
const names = new Array(MAX + 1).fill('');
const unnamed = [];
for (const line of await rows('item_game_indices.csv')) {
  const [id, gen, index] = line.split(',');
  if (gen !== GEN || Number(index) < 1 || Number(index) > MAX) continue;
  if (spanish.has(id)) names[Number(index)] = spanish.get(id);
  else unnamed.push(index);
}
writeFileSync('data/items-es.json', JSON.stringify(names) + '\n');
console.log(`data/items-es.json: ${names.filter(Boolean).length} objetos; sin nombre en español: ${unnamed.join(', ') || 'ninguno'}`);
