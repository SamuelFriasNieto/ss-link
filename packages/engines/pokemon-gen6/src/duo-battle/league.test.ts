import { expect, test } from 'vitest';
import { aheadOf, clearedFlag, seatOf } from './league';

const [MALVA, NARCISO, TILEO, DRACENA, DIANTA] = ['league-malva', 'league-siebold', 'league-wikstrom', 'league-drasna', 'league-diantha'];
const [SIXTO, FATIMA, NIVEA, DRACON, MAXIMO] = ['league-sidney', 'league-phoebe', 'league-glacia', 'league-drake', 'league-steven'];
/** Una partida: dónde está, las marcas puestas, las variables (las demás, a 0) y si la jugadora es chica. */
const progress = (map: number, flags: number[] = [], vars: Record<number, number> = {}, girl = false) => ({
  map,
  flag: (id: number) => flags.includes(id),
  variable: (id: number) => vars[id] ?? 0,
  girl,
});
const beaten = (...trainers: number[]) => trainers.map((t) => 1740 + t);

test('cada miembro, por su número: retan de uno en uno', () => {
  expect([269, 271, 187, 270, 276].map((id) => seatOf('xy', [id]))).toEqual([MALVA, NARCISO, TILEO, DRACENA, DIANTA]);
  expect(seatOf('xy', [573])).toBeUndefined();
  expect(seatOf('xy', [269, 271])).toBeUndefined();
});

test('en Rubí Omega y Zafiro Alfa, también los de la segunda vuelta; y ninguno de los de X e Y', () => {
  const all = [SIXTO, FATIMA, NIVEA, DRACON, MAXIMO];
  expect([553, 554, 555, 556, 557].map((id) => seatOf('oras', [id]))).toEqual(all);
  expect([909, 910, 911, 912, 913].map((id) => seatOf('oras', [id]))).toEqual(all);
  expect([seatOf('oras', [269]), seatOf('xy', [553])]).toEqual([undefined, undefined]);
});

test('en la Liga, el Alto Mando que falte en este intento, en cualquier orden, y siempre Dianta', () => {
  const at = (map: number, ...flags: number[]) => aheadOf('xy', progress(map, flags));
  expect(at(245)).toEqual([MALVA, NARCISO, TILEO, DRACENA, DIANTA]);
  expect(at(246, 376, 378)).toEqual([MALVA, TILEO, DIANTA]);
  expect(at(256, 375, 376, 377, 378)).toEqual([DIANTA]);
  expect([244, 257, 0].map((map) => at(map))).toEqual([[], [], []]);
});

test('en la primera vuelta de Rubí Omega y Zafiro Alfa, los que falten hasta Máximo', () => {
  const at = (map: number, ...trainers: number[]) => aheadOf('oras', progress(map, beaten(...trainers)));
  expect(at(364)).toEqual([SIXTO, FATIMA, NIVEA, DRACON, MAXIMO]);
  expect(at(356, 553, 554)).toEqual([NIVEA, DRACON, MAXIMO]);
  expect(at(358, 553, 554, 555, 556)).toEqual([MAXIMO]);
  expect([22, 353, 365].map((map) => at(map))).toEqual([[], [], []]);
});

test('ganada la primera vuelta, no queda nadie hasta que la historia abre la segunda', () => {
  const won = beaten(553, 554, 555, 556, 557);
  expect(aheadOf('oras', progress(364, won, { 16498: 5, 16500: 5 }))).toEqual([]);
  expect(aheadOf('oras', progress(364, won, { 16498: 6 }))).toEqual([SIXTO, FATIMA, NIVEA, DRACON, MAXIMO]);
});

test('en la segunda vuelta valen sus marcas, y Máximo siempre vuelve a luchar', () => {
  const at = (...trainers: number[]) => aheadOf('oras', progress(355, beaten(553, 554, 555, 556, 557, ...trainers), { 16498: 6 }));
  expect(at(909)).toEqual([FATIMA, NIVEA, DRACON, MAXIMO]);
  expect(at(909, 910, 911, 912, 913)).toEqual([MAXIMO]);
});

test('cada protagonista lleva la cuenta en su variable', () => {
  const won = beaten(553, 554, 555, 556, 557);
  expect(aheadOf('oras', progress(364, won, { 16498: 6 }, true))).toEqual([]);
  expect(aheadOf('oras', progress(364, won, { 16500: 6 }, true))).toHaveLength(5);
});

test('la marca de haber ganado la Liga es de cada programa', () => {
  expect([clearedFlag('xy'), clearedFlag('oras')]).toEqual([2640, 2720]);
});
