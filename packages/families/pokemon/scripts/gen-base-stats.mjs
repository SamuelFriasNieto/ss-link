// Genera data/base-stats-gen4.json (stats base de Gen 4, con formas) y data/ev-yield-gen4.json (los puntos de esfuerzo
// que da cada especie al derrotarla, con formas) desde la tabla personal de HG/SS de PKHeX.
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
const stats = (i) => toStatSet([...raw.subarray(i * SIZE, i * SIZE + 6)]);
/** Los puntos de esfuerzo van en 0x0A, 16 bits con 2 por estadística, en el mismo orden que las stats. */
const evs = (i) => {
  const v = raw[i * SIZE + 0x0a] | (raw[i * SIZE + 0x0b] << 8);
  return toStatSet([0, 1, 2, 3, 4, 5].map((k) => (v >> (k * 2)) & 3));
};

/** Una tabla por especie y, solo para las formas con datos propios, especie -> datos de las formas 1, 2… */
function table(entry) {
  const species = [null];
  const forms = {};
  for (let id = 1; id <= MAX; id++) {
    species.push(entry(id));
    const o = id * SIZE;
    const count = raw[o + 0x29];
    const index = raw[o + 0x2a] | (raw[o + 0x2b] << 8);
    if (count > 1 && index > 0) forms[id] = Array.from({ length: count - 1 }, (_, f) => entry(index + f));
  }
  return { species, forms };
}

for (const [file, entry] of [
  ['data/base-stats-gen4.json', stats],
  ['data/ev-yield-gen4.json', evs],
]) {
  const t = table(entry);
  writeFileSync(file, JSON.stringify(t) + '\n');
  console.log(`${file}: ${MAX} especies y ${Object.keys(t.forms).length} con formas propias`);
}
