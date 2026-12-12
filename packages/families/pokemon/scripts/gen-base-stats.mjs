// Genera data/base-stats-gen4.json (stats base de Gen 4, con formas) desde la tabla personal de HG/SS de PKHeX.
// Se usa PKHeX y no PokeAPI porque PokeAPI da las stats actuales, y algunas especies cambiaron en Gen 6 o después.
import { writeFileSync } from 'node:fs';

const URL = 'https://raw.githubusercontent.com/kwsch/PKHeX/master/PKHeX.Core/Resources/byte/personal/personal_hgss';
const SIZE = 0x2c; // PersonalInfo4
const MAX = 493;
/** En la tabla: PS, Ataque, Defensa, Velocidad, At. Esp., Def. Esp. En el JSON, el orden de StatSet. */
const toStatSet = ([hp, atk, def, spe, spa, spd]) => [hp, atk, def, spa, spd, spe];

const res = await fetch(URL);
if (!res.ok) throw new Error(`PKHeX respondió ${res.status}`);
const raw = new Uint8Array(await res.arrayBuffer());
if (raw.length % SIZE !== 0 || raw.length / SIZE <= MAX) throw new Error(`Tabla inesperada: ${raw.length} bytes`);
const entry = (i) => toStatSet([...raw.subarray(i * SIZE, i * SIZE + 6)]);

const species = [null];
/** Solo las formas con stats propias: especie -> stats de las formas 1, 2… */
const forms = {};
for (let id = 1; id <= MAX; id++) {
  species.push(entry(id));
  const o = id * SIZE;
  const count = raw[o + 0x29];
  const index = raw[o + 0x2a] | (raw[o + 0x2b] << 8);
  if (count > 1 && index > 0) forms[id] = Array.from({ length: count - 1 }, (_, f) => entry(index + f));
}

writeFileSync('data/base-stats-gen4.json', JSON.stringify({ species, forms }) + '\n');
console.log(`data/base-stats-gen4.json: ${MAX} especies y ${Object.keys(forms).length} con formas propias`);
