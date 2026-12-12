// Genera data/abilities-es.json (habilidades 1-123, las de Gen 3-4, en español) desde los CSV de PokeAPI.
import { writeFileSync } from 'node:fs';

const URL = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/ability_names.csv';
const ES = '7';
const MAX = 123;

const csv = await (await fetch(URL)).text();
const names = new Array(MAX + 1).fill('');
for (const line of csv.split(/\r?\n/).slice(1)) {
  const [id, lang, name] = line.split(',');
  if (lang === ES && Number(id) >= 1 && Number(id) <= MAX) names[Number(id)] = name;
}
const missing = names.slice(1).filter((n) => !n).length;
if (missing) throw new Error(`Faltan ${missing} nombres`);
writeFileSync('data/abilities-es.json', JSON.stringify(names) + '\n');
console.log(`data/abilities-es.json: ${MAX} habilidades`);
