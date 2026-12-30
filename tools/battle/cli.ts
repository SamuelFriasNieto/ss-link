// Comprueba con el juego real lo que lee `BATTLE` (ADR 0024) en un combate de entrenador: en HeartGold y SoulSilver, el
// sabio Nico de la Torre Bellsprout, con tres Pokémon; en Platino y en Diamante, un joven de la
// Ruta 203, con dos (`reader.ts`), sin las opciones que cambian el juego (`--dificultad`, `--buscar` y `--exp`). Mira que sea de entrenador, con un bando, su nombre, su equipo entero y el
// primero en el campo; y que, al caer ese, el campo pase a otro. En todo el combate, el que está en el campo según
// `BATTLE` tiene que ser el que recibe los golpes (#128, `field.ts`): con `--dificultad Harder`, Pegaso saca fuera de
// orden, que es lo que lo pone a prueba. Con `--buscar`, tu primer Pokémon tumba a cada rival de un golpe y, al acabar,
// se dice qué bytes del contexto del combate siguen al que está en el campo: así se encuentra el campo en otro juego de
// la 4.ª generación (docs/herramientas.md, «Cómo encontrar direcciones»). Mira también tu bando (#127): el equipo de combate,
// que cambia mientras `PARTY` sigue como antes de empezar, y que al acabar `PARTY` tiene lo mismo. Usa el jugador de
// `tools/duo-battle`. Con `--dificultad Hard|Harder`, el combate pasa por la retención de los combates a solas (#119);
// sin ella, el juego pelea como siempre. Nunca se escribe en el .sav.
// En X e Y: battle -- <rom> <copia.sav> [--caso salvaje|horda|entrenador] [--capturas <carpeta>]
// Uso (desde la raíz): pnpm --filter @ss-link/tools battle -- <rom> <copia.sav> [--dificultad Hard|Harder] [--buscar] [--exp <n>] [--capturas <carpeta>]
import { plugins } from '../../apps/desktop/src/plugins';
import { n3dsSystem } from '@ss-link/system-3ds';
import { battleXY } from './xy';
import { systemFor, isUnavailable, type Unavailable } from '@ss-link/core';
import type { BattleSide, DuoSettings, PartyMon } from '@ss-link/family-pokemon';
import { resolve } from 'node:path';
import { game, missingRole, required, UnavailableTest } from '../game';
import { Seen } from '../../packages/features/encounter-panel/src/logic/seen';
import { describeBattle } from '../headless/report';
import { replacement, battleButton, hit, misread, type Reading, slotOffsets, turns } from './field';
import { Player } from '../duo-battle/remote';
import { Reader } from './reader';

type Battle = { kind: 'wild' | 'trainer'; foes: BattleSide[]; player?: BattleSide; source: 'engine' | 'scan' } | Unavailable;
type Party = { mons: PartyMon[] } | Unavailable;

const from = process.env.INIT_CWD ?? process.cwd();
const args = process.argv.slice(2).filter((a) => a !== '--');
const option = (name: string) => {
  const at = args.indexOf(name);
  return at >= 0 ? args.splice(at, 2)[1] : null;
};
const scenario = option('--caso');
const difficulty = option('--dificultad');
const search = args.includes('--buscar');
if (search) args.splice(args.indexOf('--buscar'), 1);
/** Carpeta para las capturas (fuera del repositorio): en pleno combate y, si no termina, dónde se ha quedado. */
const shotsDir = option('--capturas');
/** La experiencia del primer Pokémon antes del combate (solo en la memoria): justo por debajo de su siguiente nivel, para verlo subir. */
const exp = option('--exp');
const shots = shotsDir ? resolve(from, shotsDir) : null;
const [rom, sav] = args.map((a) => resolve(from, a));
if (!sav || (difficulty !== null && difficulty !== 'Hard' && difficulty !== 'Harder') || (exp !== null && !/^\d+$/.test(exp))) {
  console.error('Uso: pnpm --filter @ss-link/tools battle -- <rom> <copia.sav> [--dificultad Hard|Harder] [--buscar] [--exp <n>] [--capturas <carpeta>]');
  process.exit(1);
}

/** Cuánto del contexto del combate se vuelca con `--buscar`: el de HG/SS mide algo más de 0x3000 bytes. */
const CONTEXT_BYTES = 0x3000;
/** El combatiente del rival en un combate de uno contra uno. */
const FOE = 1;
/**
 * Con `--buscar`, tu primer Pokémon (solo en la memoria): Ataque, Defensa y Velocidad al máximo y Golpe Aéreo (332) con
 * 30 PP. Al subir de nivel el juego recalcula sus estadísticas: tumba a unos cuantos, que bastan para encontrar el campo.
 */
const STRONG = [
  [165, 999],
  [166, 999],
  [167, 999],
  [54, 332],
  [58, 30],
] as const;

let failed = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'bien' : 'MAL '}  ${what}`);
  if (!ok) failed++;
};

/** Lo que enseña «Tu equipo» de cada Pokémon, y sus PP: lo que cambia en un combate. */
const shown = (mons: PartyMon[]) => mons.map((m) => `${m.nickname} Nv. ${m.level} PS ${m.hp}/${m.maxHp} PP ${m.moves.map((x) => x.pp).join('/')}`).join(', ');

/** Lo que usa la prueba de cualquiera de los dos: con el motor entero, o solo leyendo. */
type Playing = Pick<Player, 'run' | 'ask' | 'boot' | 'challenge'>;

async function main() {
  if (systemFor(rom, plugins) === n3dsSystem) {
    if (difficulty || search || exp !== null) throw new Error('Las opciones de DS no se admiten en 3DS');
    return battleXY(rom, sav, scenario ?? 'salvaje', shots);
  }
  if (scenario !== null) throw new Error('--caso es para los combates de X e Y');
  const { roles, continueFlag, battleContext } = await game(rom, 'testCommands');
  const reason = missingRole(difficulty ? [roles.approaching, roles.boss] : [roles.approaching]);
  if (reason) return console.log('No disponible en este juego:', reason);
  const SAGE = required(roles.approaching);
  const walk = SAGE.walk ?? 'UP';
  const onlyReads = continueFlag !== undefined;
  if (onlyReads && (search || exp !== null))
    return console.log('No disponible en este juego: --buscar y --exp cambian el equipo con funciones del juego, y aquí el motor solo lee');
  const facing = ['UP', 'DOWN', 'LEFT', 'RIGHT'].indexOf(walk);
  Player.draws = !!shots;
  const opened = onlyReads ? await Reader.open(rom, sav, { ...SAGE, facing, flag: continueFlag }) : new Player('A', rom, sav);
  const p = opened as Playing;
  console.log(`juego: ${await opened.label}${difficulty ? ` · dificultad ${difficulty}, a solas` : ''}`);
  await p.boot();
  if (!onlyReads) await p.ask({ op: 'prepare', evolution: false, solo: true });
  const battle = () => p.ask<Battle>({ op: 'battle' });
  const party = async () => {
    const own = await p.ask<Party>({ op: 'party' });
    return isUnavailable(own) ? [] : own.mons;
  };
  check(isUnavailable(await battle()), 'fuera de combate no hay combate');
  if (!onlyReads) {
    await p.ask({ op: 'unbeat', trainers: [SAGE.trainer] });
    await p.ask({ op: 'travel', map: SAGE.map, x: SAGE.x, y: SAGE.y, facing });
    await p.run(420);
  }
  if (exp !== null) await p.ask({ op: 'exp', exp: Number(exp) });
  // Con el mapa en marcha (`set` llama al juego) y antes de armar la dificultad, que parte del equipo de ese momento.
  if (search) for (const [what, value] of STRONG) await p.ask({ op: 'set', slot: 0, what, value });
  if (difficulty === 'Hard' || difficulty === 'Harder') {
    await p.ask({ op: 'code' });
    await p.ask({ op: 'expect', partner: false });
    await p.ask({ op: 'solo', settings: { difficulty, bosses: null, trainers: null } satisfies DuoSettings });
    await p.run(90);
  }
  const saved = await party();
  for (let i = 0; i < 4; i++) await p.run(16, [walk]);
  let start: Battle = await battle();
  let held = false;
  for (let i = 0; i < 200 && isUnavailable(start); i++) {
    // B avanza el diálogo sin atacar mientras BATTLE busca el puntero del combate.
    await p.run(6, ['B']);
    await p.run(16);
    // Con dificultad, el combate espera a que se suelte. Como en `solo-harder` de `tools/duo-battle`, el sabio pasa a ser
    // Pegaso, que trae Pokémon de más: el combate es más duro y tu bando recibe daño.
    if (p.challenge && !held) {
      held = true;
      await p.ask({ op: 'foes', trainer: required(roles.boss).trainer });
      await p.ask({ op: 'alone' });
    }
    start = await battle();
  }
  console.log(`al empezar: ${describeBattle(start)}`);
  if (isUnavailable(start)) return check(false, 'empieza el combate contra el entrenador');
  const side = start.foes[0];
  check(start.kind === 'trainer', 'es un combate de entrenador');
  check(start.foes.length === 1, 'con un solo bando rival');
  check(side?.trainer !== null && side?.trainer !== undefined, `con el nombre del entrenador (${side?.trainer})`);
  if (difficulty) check(held && (side?.mons.length ?? 0) > 3, `con dificultad, el combate ha esperado y el rival trae más (${side?.mons.length})`);
  else check(side?.mons.length === SAGE.size, 'con su equipo entero');
  check(JSON.stringify(side?.active) === '[0]', 'con el primero en el campo');
  // Tu bando: los mismos que la partida, en su orden, con el primero que puede luchar en el campo.
  const mine = start.player;
  check(mine !== undefined && mine.mons.map((m) => m.pid).join() === saved.map((m) => m.pid).join(), 'tu bando: tu equipo, en el orden de la partida');
  const lead = saved.findIndex((m) => !m.egg && m.hp > 0);
  check(JSON.stringify(mine?.active) === JSON.stringify([lead]), `tu bando: en el campo, el primero que puede luchar (${lead})`);
  // Pulsa A (el primer movimiento) hasta que el primero caiga, y B para no cambiar el propio cuando lo pregunte el juego.
  // Cuenta las lecturas sin combate en pleno combate: el juego descifra cada Pokémon en su sitio mientras lo usa.
  let now: Battle = start;
  let last: BattleSide | undefined = mine;
  // Cada lectura del rival, para saber quién está en el campo por los golpes. El contexto solo se vuelca cuando cambian
  // los PS, que es cuando `turns` lo usa.
  const readings: Reading[] = [];
  // Lo que desvela «Rival en combate» con «Ocultar», con las mismas lecturas que el panel.
  const panel = new Seen();
  let revealed: number[] = [];
  const note = async (b: Battle) => {
    if (isUnavailable(b)) return panel.none();
    if (!b.foes[0]) return;
    revealed = panel.see(b.kind, b.foes)[0] ?? [];
    const hp = b.foes[0].mons.map((m) => m.hp);
    const prev = readings.at(-1);
    const changed = search && prev !== undefined && hit(prev.hp, hp) !== null;
    const raw = changed ? await p.ask<number[] | null>({ op: 'context', length: CONTEXT_BYTES }) : null;
    readings.push({ hp, active: b.foes[0].active, context: raw ? Uint8Array.from(raw) : null });
  };
  await note(start);
  let reads = 0;
  let lost = 0;
  let grew: string | null = null;
  const step = async (key: string, touch?: [number, number]) => {
    await p.run(8, touch ? [] : [key], touch);
    await p.run(8);
    now = await battle();
    await note(now);
    reads++;
    if (isUnavailable(now)) lost++;
    else last = now.player ?? last;
    // La primera vez que tu bando sube de nivel: qué dice entonces PARTY.
    if (exp !== null && grew === null && last && last.mons[0].level > saved[0].level)
      grew = `tu bando Nv. ${last.mons[0].level}, PARTY Nv. ${(await party())[0]?.level}`;
  };
  const fallen = (b: Battle) => !isUnavailable(b) && b.foes[0].mons[0].hp === 0;
  // Al caer el primero sale otro: en orden, el segundo; con dificultad, el que elija la IA.
  const second = (b: Battle) => !isUnavailable(b) && b.foes[0].active.length === 1 && b.foes[0].active[0] !== 0;
  for (let i = 0; i < 400 && !fallen(now); i++) await step('A');
  for (let i = 0; i < 240 && !second(now); i++) await step(i % 4 === 3 ? 'A' : 'B');
  console.log(`tras caer el primero: ${describeBattle(now)}`);
  console.log(`lecturas en pleno combate: ${reads}, sin combate: ${lost}`);
  check(lost <= reads / 10, 'casi ninguna lectura se pierde en pleno combate');
  check(!isUnavailable(now) && now.foes[0].mons[0].hp === 0, 'el primero del rival cae');
  check(second(now), `y el campo pasa a otro (${isUnavailable(now) ? '?' : now.foes[0].active.join()})`);
  // Lo que arregla #127: en pleno combate, tu bando ya ha gastado PP y la partida aún no.
  const during = await party();
  console.log(`en pleno combate, tu bando: ${last ? shown(last.mons) : '?'}`);
  console.log(`en pleno combate, PARTY:     ${shown(during)}`);
  check(last !== undefined && shown(last.mons) !== shown(during), 'en pleno combate tu bando ya ha cambiado y PARTY aún no');
  if (shots) await p.ask({ op: 'shot', file: resolve(shots, `combate${difficulty ? `-${difficulty}` : ''}.png`) });
  const inMap = async () => (await p.ask({ op: 'where' })) !== null;
  // Si cae el nuestro, el juego pide otro y B no sale del menú del equipo.
  const slots: [number, number][] = [
    [64, 24],
    [190, 30],
    [64, 60],
    [190, 68],
    [64, 97],
    [190, 105],
  ];
  let seen = '';
  let still = 0;
  const button = battleButton();
  for (let i = 0; i < 1500 && !(await inMap()); i++) {
    const slot = last
      ? replacement(
          last.mons.map((m) => m.hp),
          last.active,
        )
      : -1;
    await step(slot >= 0 || isUnavailable(now) ? 'B' : button(now.foes[0].mons.map((m) => m.hp)));
    const state = JSON.stringify(now);
    still = state === seen ? still + 1 : 0;
    seen = state;
    if (still >= 12 && slot >= 0) {
      for (const t of [slots[slot], [128, 110]] as [number, number][]) await step('B', t);
      still = 0;
    }
  }
  await p.run(120);
  if (shots && !(await inMap())) await p.ask({ op: 'shot', file: resolve(shots, 'atasco.png') });
  const after = await party();
  reportField(readings, revealed, battleContext?.selected);
  console.log(`tu bando, en la última lectura: ${last ? shown(last.mons) : '?'}`);
  console.log(`PARTY, al acabar:               ${shown(after)}`);
  check(isUnavailable(await battle()), 'al acabar no hay combate');
  if (exp !== null) {
    check(grew !== null && grew.endsWith(`PARTY Nv. ${saved[0].level}`), `al subir de nivel en pleno combate, tu bando lo enseña y PARTY aún no (${grew})`);
    check(after[0]?.level === last?.mons[0].level, `al acabar, PARTY tiene el nivel nuevo (${after[0]?.level})`);
  }
  // Al perder, el Centro Pokémon cura el equipo: no se compara. El orden puede volver al de la partida: se compara por PID.
  const byPid = (mons: PartyMon[]) => shown([...mons].sort((a, b) => a.pid - b.pid));
  if (last?.mons.every((m) => m.egg || m.hp === 0)) console.log('(has perdido: el Centro Pokémon cura el equipo y no se compara)');
  else check(last !== undefined && byPid(last.mons) === byPid(after), 'al acabar, PARTY tiene lo mismo que tu bando en combate');
}

/**
 * Quién estuvo en el campo según los golpes, frente a lo que dijo `BATTLE` y a lo que desveló el panel (`revealed`); con
 * `--buscar`, qué bytes lo siguen.
 */
function reportField(readings: Reading[], revealed: number[], selected = -1) {
  const list = turns(readings);
  const slots = list.map((t) => t.slot);
  check(
    slots.every((s) => revealed.includes(s)),
    `con «Ocultar», «Rival en combate» ha desvelado a todos los que han salido (${revealed.join(', ')})`,
  );
  console.log(`en el campo, según los golpes: ${slots.join(', ')}; según BATTLE: ${list.map((t) => t.active.join('+') || '?').join(', ')}`);
  const wrong = misread(list);
  check(list.length >= 2 && wrong.length === 0, `en cada cambio, BATTLE dice el que recibe los golpes (${list.length - wrong.length} de ${list.length})`);
  const outOfOrder = slots.some((s, i) => s !== i);
  if (difficulty) check(outOfOrder, 'el rival ha sacado fuera de orden (si no, no se pone a prueba)');
  if (!search) return;
  const found = slotOffsets(list, FOE);
  const hex = (n: number) => `+0x${n.toString(16).toUpperCase()}`;
  console.log(`bytes del contexto que siguen al que está en el campo (empiezan en el combatiente 0): ${found.map(hex).join(', ') || 'ninguno'}`);
  if (!outOfOrder || list.length < 3) console.log('(con pocos cambios o en orden puede acertar un byte que no es: usa --dificultad Harder)');
  check(found.includes(selected), `el que lee el motor (${hex(selected)}) está entre ellos`);
}

main()
  .then(() => {
    console.log(failed ? `${failed} comprobaciones mal` : 'todo bien');
    process.exit(failed ? 1 : 0);
  })
  .catch((e) => {
    if (e instanceof UnavailableTest) {
      console.log('No disponible en este juego:', e.message);
      process.exit(0);
    }
    console.error(e);
    process.exit(1);
  });
