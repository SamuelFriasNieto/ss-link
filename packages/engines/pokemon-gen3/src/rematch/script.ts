// El guion que pregunta si se vuelve a combatir (ADR 0071), con las órdenes de los guiones de Esmeralda. Es como los de las
// demás generaciones: datos que lee el intérprete del juego, no código. Va en la memoria libre y espera a la app.

/** Sus números, los de la tabla de órdenes del juego (los nombres, de `data/script_cmd_table.inc` de pokeemerald). */
export const OP = {
  end: 0x02,
  back: 0x03,
  goTo: 0x05,
  goToIf: 0x06,
  setByte: 0x11,
  setVar: 0x16,
  subVar: 0x18,
  copyVar: 0x19,
  compareByte: 0x1f,
  compareVar: 0x21,
  wait: 0x28,
  faceplayer: 0x5a,
  trainerBattle: 0x5c,
  waitText: 0x66,
  showText: 0x67,
  closeText: 0x68,
  releaseAll: 0x6b,
  release: 0x6c,
  lock: 0x6a,
  waitButton: 0x6d,
};
/** Las clases de combate: sin frase de antes, y las de dos contra dos. De la pirámide en adelante, el rival sale de otro sitio. */
export const BATTLE = { noIntro: 3, doubles: [4, 6, 8], ordinary: [0, 1, 2, 4, 6, 8] };
/** Dentro de la orden de combate: la clase, el entrenador, su número en el mapa, y las frases de antes y de perder. */
export const FIGHT = { size: 0x0e, mode: 1, trainer: 2, person: 4, intro: 6, defeat: 10 };

/** En lo que el juego no usa de su memoria, detrás del buzón de los amigos (`overworld/code.ts`). Un estado guardado lo lleva. */
export const BLOCK_AT = 0x0203_f400;
/** Delante del guion: la marca, a quién se pregunta, dónde espera, lo que contesta la app y si sigue ahí. */
export const HEADER = { mark: 0x00, trainer: 0x04, leader: 0x06, from: 0x08, to: 0x0a, answer: 0x0c, beat: 0x0d, size: 0x10 };
export const BLOCK_SIZE = 0xa0;
export const MARK = 0x3354_4d52; // RMT3

/** Una variable suelta, que no va en la partida: las vueltas que quedan. Ningún final de una conversación la lee. */
const LEFT = 0x8007;
/** Vueltas de cuatro fotogramas que espera sin noticias de la app: algo más de un segundo. */
export const PATIENCE = 18;
const WAIT = 4;
export const ANSWER = { yes: 1, no: 2 };
const WHEN = { equal: 1, notEqual: 5 };

export interface Fight {
  trainer: number;
  leader: boolean;
  /** Su número en el mapa, como lo da su guion: con un cero, a quien se habla. */
  person: number;
  /** Sus frases. La de antes no se repite en un líder. */
  intro: number;
  defeat: number;
  double: boolean;
}

/** Lo nuestro, entero. `next`: por dónde sigue el guion del juego, con el «esperar botón» justo delante. */
export function askBlock(next: number, { trainer, leader, person, intro, defeat }: Fight): Uint8Array {
  const bytes: number[] = new Array(HEADER.size).fill(0);
  const labels = new Map<string, number>();
  const jumps: [at: number, to: string][] = [];
  const add = (...values: number[]) => void bytes.push(...values);
  const half = (n: number) => [n & 0xff, n >> 8];
  const word = (n: number) => [...half(n & 0xffff), ...half(n >>> 16)];
  const label = (name: string) => void labels.set(name, bytes.length);
  const to = (where: number | string) => {
    if (typeof where === 'string') jumps.push([bytes.length, where]);
    add(...word(typeof where === 'string' ? 0 : where));
  };
  const goTo = (where: number | string) => {
    add(OP.goTo);
    to(where);
  };
  const goToIf = (when: number, where: number | string) => {
    add(OP.goToIf, when);
    to(where);
  };
  const compareByte = (at: number, value: number) => add(OP.compareByte, ...word(BLOCK_AT + at), value);

  label('ask');
  add(OP.setVar, ...half(LEFT), ...half(PATIENCE));
  label('loop');
  add(OP.wait, ...half(WAIT));
  compareByte(HEADER.answer, 0);
  goToIf(WHEN.notEqual, 'answered');
  compareByte(HEADER.beat, 0);
  goToIf(WHEN.equal, 'alone');
  add(OP.setByte, 0, ...word(BLOCK_AT + HEADER.beat));
  goTo('ask');
  label('alone');
  add(OP.subVar, ...half(LEFT), ...half(1), OP.compareVar, ...half(LEFT), ...half(0));
  goToIf(WHEN.notEqual, 'loop');
  goTo(next - 1); // sin la app, la frase se queda como en el juego
  label('answered');
  compareByte(HEADER.answer, ANSWER.yes);
  goToIf(WHEN.notEqual, next);
  add(OP.closeText);
  if (!leader) add(OP.showText, ...word(intro), OP.waitText, OP.waitButton);
  // Al ganar vuelve aquí detrás; al perder, el juego lleva al Centro Pokémon como siempre.
  add(OP.trainerBattle, BATTLE.noIntro, ...half(trainer), ...half(person), ...word(defeat));
  goTo(next);

  const out = Uint8Array.from(bytes);
  const dv = new DataView(out.buffer);
  for (const [at, name] of jumps) dv.setUint32(at, BLOCK_AT + labels.get(name)!, true);
  dv.setUint32(HEADER.mark, MARK, true);
  dv.setUint16(HEADER.trainer, trainer, true);
  dv.setUint16(HEADER.leader, +leader, true);
  dv.setUint16(HEADER.from, HEADER.size, true);
  dv.setUint16(HEADER.to, labels.get('answered')!, true);
  return out;
}
