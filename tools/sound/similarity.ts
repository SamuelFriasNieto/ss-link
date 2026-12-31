// Cuánto se parecen dos grabaciones: qué notas suenan en cada momento, sin importar el volumen.

const SIZE = 2048;
const HOP = 512;
const BANDS = 79;
const LOWEST_HZ = 55;

/** FFT en el sitio (tamaño potencia de 2). */
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j], im[i], im[j]] = [re[j], re[i], im[j], im[i]];
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const [c, s] = [Math.cos(angle * k), Math.sin(angle * k)];
        const a = i + k;
        const b = a + len / 2;
        const x = re[b] * c - im[b] * s;
        const y = re[b] * s + im[b] * c;
        [re[b], im[b], re[a], im[a]] = [re[a] - x, im[a] - y, re[a] + x, im[a] + y];
      }
    }
  }
}

/** Energía por semitono a lo largo del tiempo, con cada semitono centrado en su media. */
function notes(mono: Float64Array, rate: number): Float64Array[] {
  const rows: Float64Array[] = [];
  for (let at = 0; at + SIZE <= mono.length; at += HOP) {
    const re = Float64Array.from({ length: SIZE }, (_, i) => mono[at + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE)));
    const im = new Float64Array(SIZE);
    fft(re, im);
    const row = new Float64Array(BANDS);
    for (let k = 1; k < SIZE / 2; k++) {
      const band = Math.floor(12 * Math.log2((k * rate) / SIZE / LOWEST_HZ));
      if (band >= 0 && band < BANDS) row[band] += Math.hypot(re[k], im[k]);
    }
    rows.push(row.map((v) => Math.log1p(v / 50)));
  }
  for (let b = 0; b < BANDS; b++) {
    const mean = rows.reduce((s, r) => s + r[b], 0) / rows.length;
    for (const r of rows) r[b] -= mean;
  }
  return rows;
}

/**
 * De 0 (nada que ver) a 1 (iguales): el mejor parecido de los últimos 10 s de `sample` con cualquier tramo de `reference`.
 * Los últimos, para que valga aunque `sample` empiece antes: lo que sobra al principio puede no estar en `reference`.
 */
export function similarity(reference: Float64Array, sample: Float64Array, rate: number): number {
  const ref = notes(reference, rate);
  const all = notes(sample, rate);
  const length = Math.min(all.length, Math.floor((10 * rate) / HOP), ref.length);
  const got = all.slice(all.length - length);
  const flat = (rows: Float64Array[]) => {
    const joined = new Float64Array(rows.length * BANDS);
    rows.forEach((row, i) => joined.set(row, i * BANDS));
    return joined;
  };
  const [a, b] = [flat(ref), flat(got)];
  const energy = (row: Float64Array) => row.reduce((sum, v) => sum + v * v, 0);
  const own = got.reduce((sum, row) => sum + energy(row), 0);
  /** La energía de los tramos de `reference`, que va corriendo: sale lo de una punta y entra lo de la otra. */
  let window = ref.slice(0, length).reduce((sum, row) => sum + energy(row), 0);
  let best = 0;
  for (let from = 0; from + length <= ref.length; from++) {
    let dot = 0;
    for (let i = 0, at = from * BANDS; i < b.length; i++, at++) dot += a[at] * b[i];
    const both = window * own;
    if (both > 0) best = Math.max(best, dot / Math.sqrt(both)); // en silencio no hay nada que comparar
    if (from + length < ref.length) window += energy(ref[from + length]) - energy(ref[from]);
  }
  return best;
}
