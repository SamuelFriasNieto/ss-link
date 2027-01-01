// Genera data/abilities-<idioma>.json (habilidades 1-191, hasta la 6.ª generación) desde los CSV de PokeAPI. En inglés salen las españolas (ADR 0042).
import { writeFileSync } from 'node:fs';

const URL = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/ability_names.csv';
/** Cada idioma, con su número en PokeAPI. */
const LANGUAGES = { es: '7', fr: '5' };
const MAX = 191;

const csv = await (await fetch(URL)).text();
for (const [locale, language] of Object.entries(LANGUAGES)) {
  const names = new Array(MAX + 1).fill('');
  for (const line of csv.split(/\r?\n/).slice(1)) {
    const [id, lang, name] = line.split(',');
    if (lang === language && Number(id) >= 1 && Number(id) <= MAX) names[Number(id)] = name;
  }
  const missing = names.slice(1).filter((n) => !n).length;
  if (missing) throw new Error(`Faltan ${missing} nombres (${locale})`);
  writeFileSync(`data/abilities-${locale}.json`, JSON.stringify(names) + '\n');
  console.log(`data/abilities-${locale}.json: ${MAX} habilidades`);
}
