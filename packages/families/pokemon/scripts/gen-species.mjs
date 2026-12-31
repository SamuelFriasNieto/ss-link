// Genera data/species-<idioma>.json (nombres de especies 1-721, hasta la 6.ª generación) desde los CSV de PokeAPI. En inglés se llaman como en español.
import { writeFileSync } from 'node:fs';

const URL = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/pokemon_species_names.csv';
/** Cada idioma, con su número en PokeAPI. */
const LANGUAGES = { es: '7', fr: '5' };
const MAX = 721;

const csv = await (await fetch(URL)).text();
for (const [locale, language] of Object.entries(LANGUAGES)) {
  const names = new Array(MAX + 1).fill('');
  for (const line of csv.split(/\r?\n/).slice(1)) {
    const [id, lang, name] = line.split(',');
    if (lang === language && Number(id) >= 1 && Number(id) <= MAX) names[Number(id)] = name;
  }
  const missing = names.slice(1).filter((n) => !n).length;
  if (missing) throw new Error(`Faltan ${missing} nombres (${locale})`);
  writeFileSync(`data/species-${locale}.json`, JSON.stringify(names) + '\n');
  console.log(`data/species-${locale}.json: ${MAX} especies`);
}
