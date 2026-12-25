// Genera data/moves-es.json (movimientos 1-559, hasta la 5.ª generación, en español) desde los CSV de PokeAPI.
import { writeFileSync } from 'node:fs';

const URL = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/move_names.csv';
const ES = '7';
const MAX = 559;

const csv = await (await fetch(URL)).text();
const names = new Array(MAX + 1).fill('');
for (const line of csv.split(/\r?\n/).slice(1)) {
  const [id, lang, name] = line.split(',');
  if (lang === ES && Number(id) >= 1 && Number(id) <= MAX) names[Number(id)] = name;
}
const missing = names.slice(1).filter((n) => !n).length;
if (missing) throw new Error(`Faltan ${missing} nombres`);
writeFileSync('data/moves-es.json', JSON.stringify(names) + '\n');
console.log(`data/moves-es.json: ${MAX} movimientos`);
