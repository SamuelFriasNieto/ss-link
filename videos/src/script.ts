/** Una palabra del guion y los segundos en los que está entrando en el subtítulo. */
export interface Word { readonly text: string; readonly start: number; readonly end: number }

/** Segundos de descanso detrás de una palabra, según cómo acaba. */
const pause = (word: string): number => (/[.?!]$/.test(word) ? 0.38 : /,$/.test(word) ? 0.2 : 0.04);

/** Los tiempos del guion: los vídeos no llevan voz, así que cada palabra dura lo que se tarda en leerla. */
export function estimate(text: string): Word[] {
  let now = 0;
  return text.split(/\s+/).filter(Boolean).map((word) => {
    const start = now;
    const end = start + 0.11 + 0.036 * word.replace(/[^\p{L}\p{N}]/gu, '').length;
    now = end + pause(word);
    return { text: word, start, end };
  });
}

/** Las frases del subtítulo: se parte en cada signo de puntuación. */
export function phrases(words: readonly Word[]): Word[][] {
  const out: Word[][] = [[]];
  for (const word of words) {
    out.at(-1)!.push(word);
    if (/[.,?!]$/.test(word.text)) out.push([]);
  }
  return out.filter((p) => p.length);
}

/** Segundos sin texto detrás de una palabra (`{ in: 3 }`, sin puntuación; la última que haya), para que se vea lo que pasa en el juego. */
export function hold(words: readonly Word[], pauses: Readonly<Record<string, number>>): Word[] {
  const after = new Map(Object.entries(pauses).map(([key, seconds]) => {
    const i = words.findLastIndex((w) => w.text.replace(/[.,?!]/g, '') === key);
    if (i < 0) throw new Error(`«${key}» no está en el guion`);
    return [i, seconds] as const;
  }));
  let late = 0;
  return words.map((word, i) => {
    const moved = late ? { ...word, start: word.start + late, end: word.end + late } : word;
    late += after.get(i) ?? 0;
    return moved;
  });
}
