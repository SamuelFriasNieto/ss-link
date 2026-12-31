// Comprueba con el juego real los combates en pareja (ADR 0038): dos juegos, cada uno en su proceso, con
// el motor de la app. A un jugador lo reta un entrenador de verdad, el otro se une desde donde esté, y se mira que los dos
// acaben igual, que cada partida siga siendo la suya y que se pueda seguir jugando.
// Uso (desde la raíz): pnpm --filter @ss-link/tools duo-battle -- <rom A> <copia A.sav> [<rom B> <copia B.sav>] [opciones]
//   --casos ganar,perder,solo   cuáles (por defecto, ganar, perder, solo y sala)     --retraso 6   fotogramas que tarda cada paquete
//     Varios van a la vez (batch.ts), con sus capturas en una carpeta por caso.
//     sala y sala-corte: con el panel de amigos y el servidor de salas de verdad; en el segundo, B pierde la conexión 8 segundos (sala-corte-15: 15).
//     uno-caido y uno-caido-b (y salvaje-caido): se gana con el equipo entero de A, o de B, debilitado, y vuelve al mapa con 1 PS (#337).
//     También: uno (contra un solo Pokémon), subir (experiencia, un movimiento sin hueco y evolucionar), se-va-b y se-va-a (en pleno combate), o con los fotogramas que tarda en irse: se-va-a-120.
//     relevo: un entrenador solo con muchos Pokémon, al que se le vacía un lado (#317).
//     salvaje, salvaje-huir y salvaje-perder: los salvajes en pareja (ADR 0050), andando por la hierba de la ruta donde está
//       guardada la copia. El primero mira también que los dos ganen experiencia y, con un Chikorita delante, que evolucione.
//     salvaje-capturar (y -lleno, con el equipo de B lleno): los dos con Master Balls. TAPS y TAPS_B son los toques de A y
//       de B («x,y x,y…»); para que cada uno capture a uno: TAPS="40,175 190,45 64,45 100,170 64,45" y el de B con 190,45 al
//       final. Con --capturas, además, guarda en el juego y vuelve a abrir las dos partidas. salvaje-guardar: solo eso.
//       En Blanco y Negro, salvaje-huir-b: el que huye es B. Allí todo va con los botones, y solo captura uno: salvaje-capturar (A), -b (B), -segundo (B, al que queda
//       cuando ya ha caído otro) y -lleno.
//     salvaje-anular, salvaje-corte y salvaje-corte-a (Blanco y Negro): los salvajes que esperan se anulan sin combate; y la
//       pareja, o quien los ha encontrado, se va en pleno combate.
//     sala-salvaje y sala-salvaje-lejos: lo mismo por el panel y la sala, con la pareja al lado o en otro mapa.
//     sala-salvaje-repelente y sala-salvaje-radar: con la pareja al lado, pero con un Repelente puesto (B) o el Pokéradar en
//       marcha (A, solo en los juegos de Sinnoh): cada encuentro es el de siempre, a solas.
//     acompanante-guarida y acompanante-dragon (y con -perder o -solo): el compañero ocupa el sitio de Lance o del rival.
//       En Platino y Diamante, acompanante-jubileo y acompanante-segundo: los reclutas de Ciudad Jubileo y los de Ciudad Rocavelo.
//       En Blanco y Negro, acompanante-ruta5 y acompanante-manantial: Cheren, en dos escenas.
//     uno-actuan: contra uno solo, los dos suyos gastan PP y los dos juegos lo ven igual (#414). Nadie ataca, y no se acaba el combate.
//     uno-subido: como uno, con el rival por encima de su nivel: el premio es el de siempre.
//     liga (y -perder, -solo, -corte, -veterano): los dos ante Mento (en Platino y Diamante, Alecrán; en Blanco y Negro, Anís), cada uno en su juego, y un
//       solo combate (ADR 0057).
//     sala-liga y sala-liga-veterano: lo mismo por el panel y la sala, que deciden quién es el compañero retenido.
//     sala-liga-espera, sala-liga-desde-aqui, sala-liga-fuera (y -fuera-perder): esperar a la pareja que viene por la Liga y
//       unirse desde fuera, sin que avance su Liga.
//     sala-liga-campeon: los dos ganan juntos a Lance, a Cintia o a N y Ghechis, viéndose en el mapa, y cada juego sigue solo: el Salón de la Fama, que
//       guarda, los créditos y el reinicio. Mira la partida guardada (en otro proceso) y que la pareja siga tras el reinicio.
//     sala-liga-campeon-otra: donde el último es otro tras la primera vez (Mirto).
//     reparto y tope son a solas.
//     reparto, tope, sus variantes en pareja y Hard y Harder preparan el equipo en memoria.
//     solo-hard, solo-harder, solo-niveles y solo-normal: la dificultad a solas, sin pareja (#119), con un solo juego.
//     solo-app: como solo-niveles, pero con los ajustes pedidos al panel de amigos, como desde Ajustes → Partida (#121).
//   --velocidad 4   como la app acelerada: el motor se entera de uno de cada 4 fotogramas. No va más deprisa: ya corre sin freno
//   --texto A   quién juega con el texto instantáneo (ADR 0068): A, B o AB; por defecto, nadie
//   --capturas <carpeta>   más lento: hay que dibujar            --huellas     solo dice qué funciones encuentra en la ROM A
// Basta una partida pasada la introducción. Nunca se escribe en los .sav.
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { BattleSide, DuoOutcome, DuoSettings } from '@ss-link/family-pokemon';
import { startLocalServer } from '../../apps/rooms-server/src/node-server';
import { exitCode, game, required, requireSameProgram, UnavailableTest } from '../game';
import type { TestData } from '../engines';
import type { FriendPanelMsg } from '../../packages/features/friend-panel/src/messages';
import { forkCase, IN_BATCH, NOT_AVAILABLE, runBatch, takeSlot } from './batch';
import { isCase, menuPlace } from './cases';
import { battleButton } from '../battle/field';
import type { WirePacket } from './orders';
import { Player, type Point, type Save } from './remote';
import { news, sight, Stall, Stopped } from './stall';

const from = process.env.INIT_CWD ?? process.cwd();
const args = process.argv.slice(2).filter((a) => a !== '--');
const option = (name: string): string | undefined => {
  const at = args.indexOf(name);
  return at < 0 ? undefined : args.splice(at, 2)[1];
};
const [cases, delayText, shots, speedText] = [option('--casos'), option('--retraso'), option('--capturas'), option('--velocidad')];
const typing = args.includes('--texto') ? (option('--texto') ?? '') : null;
if (typing !== null && !/^(A|B|AB)$/.test(typing)) {
  console.error('--texto tiene que ser A, B o AB');
  process.exit(1);
}
Player.instantText = typing ?? '';
const onlyPrints = args.includes('--huellas') && args.splice(args.indexOf('--huellas'), 1).length > 0;
const [romA, savA, romB = romA, savB = savA] = args.map((a) => resolve(from, a));
if (!savA) {
  console.error(
    'Uso: pnpm --filter @ss-link/tools duo-battle -- <rom A> <copia A.sav> [<rom B> <copia B.sav>] [--casos …] [--retraso n] [--capturas carpeta] [--huellas]',
  );
  process.exit(1);
}
const delay = Number(delayText ?? 6);
const speed = Number(speedText ?? 1);
const shotsDir = shots && resolve(from, shots);
Player.draws = !!shotsDir;
if (shotsDir) mkdirSync(shotsDir, { recursive: true });

/** Los dos juegos a la vez, con una sala entre medias que tarda `delay` fotogramas. El orden es el mismo para los dos. */
class Room {
  time = 0;
  /** Quien se ha ido. Su juego se queda parado. */
  left: Player | null = null;
  private readonly queue: { at: number; packet: WirePacket }[] = [];
  constructor(
    readonly a: Player,
    readonly b: Player,
  ) {}

  async step(frames: number, a: { keys?: string[]; touch?: Point } = {}, b = a): Promise<void> {
    for (let i = 0; i < frames; i++) {
      this.time++;
      const outs = await Promise.all([this.left === this.a ? [] : this.a.run(1, a.keys, a.touch), this.left === this.b ? [] : this.b.run(1, b.keys, b.touch)]);
      outs.forEach((out, n) => {
        if (out.length) [this.a, this.b][n].sent.push(this.time);
        for (const packet of out) this.queue.push({ at: this.time + delay, packet });
      });
      while (this.queue.length && this.queue[0].at <= this.time) {
        const { packet } = this.queue.shift()!;
        this.a.inbox.push(packet);
        this.b.inbox.push(packet);
      }
    }
  }
  /** Se corta la conexión de uno. El retado pone el orden: lo suyo ya está en orden, y lo que iba de camino al otro se pierde. */
  async drop(who: Player): Promise<void> {
    this.left = who;
    const stays = who === this.a ? this.b : this.a;
    const lost = this.queue.splice(0).map((q) => q.packet);
    if (stays === this.a) stays.inbox.push(...lost);
    await stays.ask({ op: 'gone' });
  }
  async press(key: string, after = 20): Promise<void> {
    await this.step(6, { keys: [key] });
    await this.step(after);
  }
  async tap(a: Point, b = a, after = 26): Promise<void> {
    await this.step(6, { touch: a }, { touch: b });
    await this.step(after);
  }
  async shot(name: string): Promise<void> {
    if (shotsDir) await Promise.all([this.a, this.b].map((p) => p.ask({ op: 'shot', file: join(shotsDir, `${name}-${p.name}.png`) })));
  }
}

/**
 * Cuántos fotogramas seguidos sin nada nuevo son un combate parado. Los que acaban bien callan como mucho unos 1900 (la
 * experiencia y las evoluciones del final) y, cuando queda uno solo, unos 3000. Por la sala hay además cortes de conexión.
 */
const NO_NEWS = { together: 4000, otherwise: 6000 };

/** Vigila un combate: si no avanza, lo deja con una captura y lo que ve cada uno, en vez de esperar al límite de tiempo. */
class Watchdog {
  private readonly stall = new Stall();
  /** `panel`: los paquetes que cuenta el panel de cada uno, cuando el combate va por la sala. */
  constructor(
    private readonly room: Room,
    private readonly name: string,
    private readonly panel?: (p: Player) => Promise<number>,
  ) {}

  async look(): Promise<void> {
    const { a, b, left, time } = this.room;
    const now = await Promise.all(
      [a, b].map(async (p) =>
        p === left ? null : { packets: this.panel ? await this.panel(p) : p.sent.length, phase: p.phase, battle: await p.ask({ op: 'battle' }) },
      ),
    );
    const limit = this.panel || left ? NO_NEWS.otherwise : NO_NEWS.together;
    if (!this.stall.stuck(news(now), time, limit)) return;
    await this.room.shot(`${this.name}-parado`);
    now.forEach((n, i) => console.log(`      ${'AB'[i]}: ${sight(n)}`));
    throw new Stopped(`el combate no avanza: ${limit} fotogramas sin nada nuevo. Lo que quedaba del caso no se ha probado`);
  }
}

let failures = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'OK   ' : 'FALLO'} ${what}`);
  if (!ok) failures++;
};

let data: TestData;
const flag = (p: Player, id: number) => p.ask<number>({ op: 'flag', id });
const scripted = (p: Player) => p.ask<number>({ op: 'scripted' });

/** El final de la Liga, hasta los créditos. */
const isFinal = (name: string) => name === 'sala-liga-campeon' || name === 'sala-liga-campeon-otra';
/** Si la puerta de la salida está abierta, donde la hay. */
const doorOf = async (p: Player, door: number | undefined) => (door === undefined ? null : flag(p, door));

async function prepare(p: Player, name: string) {
  await p.ask({ op: 'prepare', wild: name.includes('salvaje'), sharing: name === 'reparto', evolution: name === 'subir' || name === 'salvaje' });
  if (name.includes('liga')) {
    const flags = [data.clear];
    if (!isFinal(name)) {
      const room = required(data.roles.league);
      flags.push(room.flag, ...(room.door === undefined ? [] : [room.door]));
    }
    for (const id of flags) await p.ask({ op: 'flag', id, value: false });
  }
  if (name.includes('salvaje')) {
    await p.ask({ op: 'travel', ...required(data.grass), facing: 0 });
    await p.ask({ op: 'run', frames: 420, engine: false });
  }
}
/** Hacia la hierba desde donde empiezan los salvajes en pareja, y de vuelta. */
const toGrass = () => required(data.grass).walk ?? 'DOWN';
const fromGrass = () => (toGrass() === 'UP' ? 'DOWN' : 'UP');
/** A una Chikorita le falta un punto para el nivel 17, en el que quiere aprender Reflejo y además evoluciona. */
const CHIKORITA = { almost: 3119, level: 17, evolved: 153, move: 'Reflejo' };
/** Los que van de ruta en ruta en la 4.ª y la 5.ª generación. */
const ROAMERS = new Set([144, 145, 146, 243, 244, 245, 380, 381, 481, 488, 641, 642]);
/**
 * A, de un lado a otro por la hierba hasta que `ok`. Si se cruza con un errante (por la mañana, Raikou y Entei suelen estar en la
 * ruta de la partida fija), ese combate es a solas (ADR 0050): huye y sigue andando.
 */
async function walkInGrass(room: Room, tries: number, ok: () => boolean): Promise<void> {
  for (let i = 0; i < tries && !ok(); i++) {
    if (room.a.phase === 'busy') {
      const species = (await room.a.ask<Sides | null>({ op: 'battle' }))?.foes?.[0]?.mons[0]?.species;
      if (species !== undefined && !ROAMERS.has(species)) return check(false, `el ${species}, que no es un errante, espera a la pareja`);
      await room.step(6, { touch: data.buttons?.flee ?? [128, 170] }, {});
      await room.step(26);
    } else await room.step(16, { keys: [i % 8 < 4 ? 'LEFT' : 'RIGHT'] }, {});
  }
}

/**
 * Los salvajes en pareja (ADR 0050): A anda por la hierba con la pareja cerca, sale un salvaje, B se une sin que nadie
 * pregunte, y luchan contra dos. `salvaje-huir`: A huye en cuanto puede. `salvaje-perder`: caen los dos.
 */
async function wildScenario(name: string): Promise<void> {
  console.log(`\n== ${name}`);
  const [a, b] = [new Player('A', romA, savA, speed), new Player('B', romB, savB, speed)];
  try {
    const labels = await Promise.all([a.label, b.label]);
    console.log(`A: ${labels[0]} · B: ${labels[1]}`);
    await Promise.all([a.boot(), b.boot()]);
    await Promise.all([a, b].map((p) => prepare(p, name)));
    await a.ask({ op: 'code' });
    const room = new Room(a, b);
    await room.step(120);
    if (name === 'salvaje-bolsa') {
      const raw = Uint8Array.from(await a.ask<number[]>({ op: 'block' }));
      const dv = new DataView(raw.buffer);
      for (let i = 0; i < raw.length - 4; i += 4)
        if (dv.getUint16(i, true) === 4 && dv.getUint16(i + 2, true) === 5) console.log(`      Poké Ball x5 en +0x${i.toString(16)}`);
      return;
    }
    if (name.startsWith('salvaje-capturar')) {
      // Master Ball (1) en el primer hueco del bolsillo de Balls de los dos.
      // B_BALL: la Ball de B, si no es la Master Ball (para ver que al retado no se le regala la que él no tiene).
      for (const p of [a, b]) await p.ask({ op: 'balls', give: p === b ? Number(process.env.B_BALL ?? 1) : 1 });
      await b.ask({ op: 'rename', money: 77777 }); // otro ID, para ver de quién es lo que captura cada uno
      if (name === 'salvaje-capturar-lleno') await b.ask({ op: 'fill' }); // B, con el equipo lleno: lo suyo, a la caja
    }
    // Con PP en el primer movimiento (58), que es el que eligen las pruebas: en la copia puede estar gastado.
    for (const p of [a, b]) await p.ask({ op: 'set', slot: 0, what: 58, value: 20 });
    // Uno cae y el otro queda para la Ball: B, con Gruñido, no hace daño.
    if (name === 'salvaje-capturar-segundo')
      for (const [what, value] of [
        [54, 45],
        [58, 40],
      ])
        await b.ask({ op: 'set', slot: 0, what, value });
    if (name === 'salvaje') {
      // Hoja Afilada de primer movimiento (54, y sus PP en el 58), que da a los dos salvajes, y a un punto del nivel 17.
      for (const p of [a, b]) {
        await p.ask({ op: 'exp', exp: CHIKORITA.almost });
        for (const [what, value] of [
          [54, 75],
          [58, 25],
        ])
          await p.ask({ op: 'set', slot: 0, what, value });
      }
    }
    if (name === 'salvaje-caido') await oneFallen(a, b);
    if (name === 'salvaje-perder') {
      // Solo el primero en pie, con 1 PS y Gruñido de primer movimiento: caen sin tocar a los salvajes.
      for (const p of [a, b]) {
        const { mons } = await p.ask<Save>({ op: 'save' });
        for (const slot of mons.keys()) await p.ask({ op: 'set', slot, what: 163, value: slot ? 0 : 1 });
        for (const [what, value] of [
          [54, 45],
          [58, 40],
        ])
          await p.ask({ op: 'set', slot: 0, what, value });
      }
    }
    const before = await Promise.all([a.ask<Save>({ op: 'save' }), b.ask<Save>({ op: 'save' })]);
    if (name === 'salvaje-guardar') {
      const now = await Promise.all([a.ask<Save>({ op: 'save' }), b.ask<Save>({ op: 'save' })]);
      return await saveAndReopen(room, a, b, now);
    }
    const startB = await b.ask<{ map: number; x: number; z: number }>({ op: 'where' });
    await Promise.all([a.ask({ op: 'expect', partner: true, wild: true }), b.ask({ op: 'expect', partner: true, wild: true })]);
    await room.step(90);
    // A la hierba, y de un lado a otro hasta que sale algo.
    for (let i = 0; i < 3 && !a.challenge; i++) await room.step(16, { keys: [toGrass()] }, {});
    await walkInGrass(room, 200, () => !!a.challenge);
    check(a.challenge?.wild !== undefined, `sale un salvaje y espera a la pareja: ${JSON.stringify(a.challenge)}`);
    await room.shot(`${name}-espera`);
    if (!a.challenge) return;
    const spot = (p: Player) => p.ask<{ map: number; x: number; z: number; busy: boolean } | null>({ op: 'where' });
    if (name === 'salvaje-anular') {
      // La pareja ha encontrado los suyos a la vez: los de A se van sin combate, y A puede entrar en los de ella o andar.
      const was = await spot(a);
      await a.ask({ op: 'drop' });
      await room.step(60);
      const is = await spot(a);
      check(
        a.phase === 'idle' && is?.busy === false && is.x === was?.x && is.z === was.z,
        `A vuelve a estar libre, sin combate (${a.phase}, ${JSON.stringify(is)})`,
      );
      await walkInGrass(room, 400, () => !!a.challenge);
      check(a.phase === 'challenged', 'y le puede salir otro');
      return;
    }
    if (name.startsWith('salvaje-corte')) {
      const gone = name === 'salvaje-corte' ? b : a;
      await Promise.all([a.ask({ op: 'together' }), b.ask({ op: 'join', challenge: a.challenge })]);
      await room.step(1200);
      check(a.phase === 'fighting' && b.phase === 'fighting', 'el combate está en marcha');
      await room.drop(gone);
      await room.step(900);
      await room.shot(name);
      if (gone === b) check(a.phase === 'busy' && a.outcome?.result === 'void', `A sigue con el suyo a solas (${a.phase}, ${a.outcome?.result})`);
      else
        check(
          b.phase === 'idle' && JSON.stringify(await spot(b)) === JSON.stringify({ ...startB, busy: false }),
          `B vuelve a donde estaba (${b.phase}, ${JSON.stringify(await spot(b))})`,
        );
      return;
    }
    const parts = () => Promise.all([a, b].map((p) => p.ask<number[][] | null>({ op: 'parts' })));
    const partsBefore = name.startsWith('salvaje-capturar') && !data.buttons ? await parts() : [];
    await Promise.all([a.ask({ op: 'together' }), b.ask({ op: 'join', challenge: a.challenge })]);
    await room.step(60);
    check(a.phase === 'fighting' && b.phase === 'fighting', `el combate empieza en los dos (${a.phase}, ${b.phase})`);
    await room.step(600);
    await room.shot(`${name}-entrada`);
    let done: boolean;
    if (data.buttons && name.startsWith('salvaje-capturar')) return await catchWithButtons(room, name, before);
    if (name.startsWith('salvaje-capturar')) {
      await room.step(1500);
      let pidB: number | null = null;
      // A: Bolsa, Poké Balls, la primera, Usar; y lo que salga. B: luchar con el primer movimiento.
      const points = (text: string) => text.split(' ').map((t) => t.split(',').map(Number) as Point);
      const taps = points(process.env.TAPS ?? '40,175 190,45 64,45 100,170');
      const tapsB = points(process.env.TAPS_B ?? '64,45');
      for (const [i, p] of taps.entries()) {
        await room.tap(p, tapsB[Math.min(i, tapsB.length - 1)], 60);
        await room.shot(`${name}-a-${i}`);
      }
      for (let i = 0; i < 120 && [a, b].some((p) => p.phase === 'fighting'); i++) {
        await room.step(60);
        await room.shot(`${name}-b-${String(i).padStart(2, '0')}`);
        // Otra Ball cuando A vuelve a elegir: al que quede.
        if (i === 25) for (const p of taps.slice(0, 4)) await room.tap(p, [64, 45], 60);
        else if (i > 12) {
          // A, con la A: la última Ball, y al que quede. B, por turnos: el primer movimiento y uno de los dos salvajes, porque
          // el otro puede no estar ya. El tercer toque es él mismo, por si le ha tocado un movimiento que lo pide.
          await room.step(
            6,
            { keys: ['A'] },
            {
              touch: (
                [
                  [64, 45],
                  [190, 45],
                  [190, 110],
                ] as Point[]
              )[i % 3],
            },
          );
          await room.step(10);
        }
        pidB = (await a.ask<number | null>({ op: 'captured' })) ?? pidB;
      }
      const catches = await a.ask<number[]>({ op: 'catches' });
      console.log(`      Balls: ${catches.slice(0, 28).join(',')} · capturados: ${catches.slice(32, 34).join(',')}`);
      for (let i = 0; i < 30; i++) await room.press(i % 3 ? 'START' : 'B', 20);
      for (let i = 0; i < 10; i++) await room.press('B', 40);
      await room.step(400);
      await room.shot(`${name}-fin`);
      const after = await Promise.all([a.ask<Save>({ op: 'save' }), b.ask<Save>({ op: 'save' })]);
      for (const [i, s] of after.entries()) console.log(`      ${'AB'[i]} (${s.run}): ${s.mons.map((m) => `${m.species}/nv${m.level}/OT ${m.ot}`).join(', ')}`);
      check(
        [a, b].every((p) => p.outcome?.result === 'won'),
        `los dos lo acaban igual: ${JSON.stringify(a.outcome)}, ${JSON.stringify(b.outcome)}`,
      );
      for (const [i, p] of [a, b].entries()) {
        const [was, is, caught] = [before[i].mons, after[i].mons, p.outcome?.caught?.length ?? 0];
        const kept = was.every((m, n) => m.pid === is[n]?.pid);
        // Con el equipo lleno, lo capturado va a la caja.
        check(
          kept && is.length === Math.min(6, was.length + caught) && after[i].run === before[i].run,
          `${p.name} conserva lo suyo y se queda lo que ha capturado (${caught})`,
        );
      }
      check(
        [a, b].some((p) => (p.outcome?.caught?.length ?? 0) > 0),
        'alguien ha capturado',
      );
      const partsAfter = await parts();
      for (const [i, was] of partsBefore.entries()) {
        const is = partsAfter[i];
        if (was && is)
          console.log(
            `      ${'AB'[i]}, partes de la partida que cambian: ${was
              .flatMap((x, n) => {
                const d = x.flatMap((v, k) => (v === is[n][k] ? [] : [k]));
                return d.length ? [`${n} (${d.length} bytes, ${d[0]}–${d.at(-1)})`] : [];
              })
              .join(', ')}`,
          );
      }
      if (pidB !== null) {
        const pid = pidB;
        const where = await b.ask<number[]>({ op: 'pid', pid });
        console.log(
          `      lo de B (PID ${pid.toString(16)}) está en B en: ${where.map((x) => x.toString(16)).join(', ')} · equipo de B: ${after[1].mons.length}`,
        );
      }
      if (shotsDir) await saveAndReopen(room, a, b, after);
      for (const p of [a, b]) {
        const balls = await p.ask<number[]>({ op: 'balls' });
        const dv = new DataView(Uint8Array.from(balls).buffer);
        console.log(`      Balls de ${p.name}: ${[0, 1, 2, 3].map((i) => `${dv.getUint16(i * 4, true)}x${dv.getUint16(i * 4 + 2, true)}`).join(' ')}`);
      }
      console.log(`      A: ${a.phase} ${JSON.stringify(a.outcome)} · B: ${b.phase} ${JSON.stringify(b.outcome)}`);
      return;
    }
    if (name.startsWith('salvaje-huir')) {
      // Huir, en la pantalla táctil, y decir que sí a abandonar.
      for (let i = 0; i < (data.buttons ? 200 : 40) && [a, b].some((p) => p.phase === 'fighting'); i++) {
        // B lucha: el primer movimiento, y al primer blanco.
        if (data.buttons?.flee) {
          const [run, stay] = name === 'salvaje-huir' ? [a, b] : [b, a];
          const flee = { touch: data.buttons.flee };
          await room.step(6, run === a ? flee : { keys: ['A'] }, stay === a ? { keys: ['A'] } : flee);
          await room.step(30);
          if (i % 4 === 0) await room.shot(`${name}-${String(i).padStart(2, '0')}`);
          continue;
        }
        await room.tap([128, 170], [64, 45]);
        await room.shot(`${name}-huir-${String(i).padStart(2, '0')}`);
        await room.tap([64, 110], i % 2 ? [190, 45] : [64, 45]);
        await room.press('A', 30);
      }
      done = [a, b].every((p) => p.phase !== 'fighting');
    } else done = await fight(room, name);
    await room.shot(`${name}-acabado`);
    check(done, 'el combate acaba en los dos juegos');
    check(
      [a, b].every((p) => p.outcome?.result === (name === 'salvaje-perder' ? 'lost' : 'won')),
      `los dos lo acaban igual: ${JSON.stringify(a.outcome)}, ${JSON.stringify(b.outcome)}`,
    );
    for (let i = 0; i < 30; i++) await room.press(i % 3 ? 'A' : 'B');
    for (let i = 0; i < 10; i++) await room.press('B', 40);
    // Quien vuelve a casa tras perder escucha a mamá, que en Diamante habla más.
    const busy = () => Promise.all([a, b].map((p) => p.ask<{ busy: boolean } | null>({ op: 'where' }))).then((all) => all.some((at) => at?.busy !== false));
    for (let i = 0; i < 40 && (await busy()); i++) await room.press('B', 40);
    await room.step(300);
    await room.shot(`${name}-fin`);
    const after = await Promise.all([a.ask<Save>({ op: 'save' }), b.ask<Save>({ op: 'save' })]);
    if (name === 'salvaje') {
      for (const [i, p] of [a, b].entries()) {
        const gained = after[i].mons[0].exp - before[i].mons[0].exp;
        check(gained > 0 && p.outcome?.exp?.[0]?.exp === gained, `${p.name} gana experiencia por los salvajes: ${gained} (${JSON.stringify(p.outcome?.exp)})`);
        if (before[i].mons[0].species === CHIKORITA.evolved - 1)
          check(
            after[i].mons[0].species === CHIKORITA.evolved,
            `${p.name} evoluciona al acabar (${after[i].mons[0].species}, nivel ${after[i].mons[0].level})`,
          );
      }
    }
    for (const i of [0, 1])
      check(
        after[i].run === before[i].run && after[i].mons.map((m) => m.pid).join() === before[i].mons.map((m) => m.pid).join(),
        `${'AB'[i]} sigue con su ficha y sus ${before[i].mons.length} Pokémon (ahora ${after[i].mons.length})`,
      );
    if (name === 'salvaje-caido') checkStood(a, after[0]);
    const whereB = await b.ask<{ map: number; x: number; z: number } | null>({ op: 'where' });
    if (name === 'salvaje-perder') check(whereB !== null && whereB.map !== startB.map, `B está en el Centro Pokémon (${JSON.stringify(whereB)})`);
    else check(whereB?.map === startB.map && whereB.x === startB.x && whereB.z === startB.z, `B sigue donde estaba (${JSON.stringify(whereB)})`);
    const was = await Promise.all([a, b].map((p) => p.ask<{ x: number; z: number } | null>({ op: 'where' })));
    // A está en la hierba y B no: cada uno, hacia donde seguro que hay sitio. Del mostrador del Centro, hacia abajo.
    await room.step(40, { keys: [name === 'salvaje-perder' ? 'DOWN' : fromGrass()] }, { keys: ['DOWN'] });
    await room.step(40);
    const is = await Promise.all([a, b].map((p) => p.ask<{ x: number; z: number } | null>({ op: 'where' })));
    check(
      is.every((m, i) => m !== null && (m.x !== was[i]?.x || m.z !== was[i]?.z)),
      `los dos pueden andar (${JSON.stringify([was, is])})`,
    );
    if (process.env.GUARDAR) await saveAndReopen(room, a, b, after);
  } finally {
    a.kill();
    b.kill();
  }
}

/**
 * Las capturas donde se combate con los botones: quien no lanza elige su primer movimiento, y la Ball, que va antes, acaba el
 * combate. `-b` y `-lleno`: la lanza B. `-segundo`: cuando queda uno, que es el del otro puesto.
 */
async function catchWithButtons(room: Room, name: string, before: Save[]): Promise<void> {
  const { a, b } = room;
  const thrower = name === 'salvaje-capturar' ? a : b;
  const other = thrower === a ? b : a;
  const taps = data.buttons?.ball ?? [];
  const foesOf = async (p: Player) =>
    ((await p.ask<Sides>({ op: 'battle' })).foes ?? []).flatMap((f) => f.mons).map((m) => ({ species: m.species, level: m.level, hp: m.hp }));
  const boxes = await Promise.all([a, b].map((p) => p.ask<number[][]>({ op: 'parts' })));
  /** Lo que lleva en los primeros huecos: puede lanzar una de otra clase. */
  const count = async (p: Player) => {
    const dv = new DataView(Uint8Array.from(await p.ask<number[]>({ op: 'balls' })).buffer);
    return [0, 1, 2, 3].reduce((sum, n) => sum + dv.getUint16(n * 4 + 2, true), 0);
  };
  const had = [await count(a), await count(b)];
  let met: Awaited<ReturnType<typeof foesOf>> = [];
  let last = met;
  let thrown = false;
  for (let i = 0; i < 500 && [a, b].some((p) => p.phase === 'fighting'); i++) {
    if (room.time - Math.max(a.sent.at(-1) ?? 0, b.sent.at(-1) ?? 0) > NO_NEWS.otherwise / 2) break;
    if (!thrown) {
      const [mine, theirs] = await Promise.all([foesOf(a), foesOf(b)]);
      if (!met.length && mine.length && theirs.length) {
        met = mine;
        check(JSON.stringify(mine) === JSON.stringify(theirs) && mine.length === 2, `los dos ven los mismos salvajes (${JSON.stringify([mine, theirs])})`);
      }
      if (mine.length) last = mine.filter((m) => m.hp > 0);
      thrown = (await count(thrower)) < had[thrower === a ? 0 : 1];
    }
    const wait = name.endsWith('-segundo') && last.length !== 1;
    if (thrown || wait || !met.length) {
      const move = { keys: [thrown ? 'B' : 'A'] };
      // A, contra el del otro puesto: luchar, el primer movimiento y él.
      const first: Point[] = [
        [128, 60],
        [64, 48],
        [64, 48],
      ];
      await room.step(6, wait && !thrown ? { touch: first[i % 3] } : move, move);
      await room.step(20);
    } else {
      // Por si el toque anterior ha caído en otro menú.
      await room.step(6, { keys: [thrower === a ? 'B' : 'A'] }, { keys: [thrower === b ? 'B' : 'A'] });
      await room.step(40);
      for (const touch of taps) {
        const [ball, move] = [{ touch }, { keys: ['A'] }];
        await room.step(6, thrower === a ? ball : move, thrower === a ? move : ball);
        await room.step(60);
        await room.shot(`${name}-bolsa-${taps.indexOf(touch)}`);
      }
    }
    if (i % 12 === 0) await room.shot(`${name}-${String(i).padStart(3, '0')}`);
  }
  await room.shot(`${name}-acabado`);
  check(
    [a, b].every((p) => p.phase !== 'fighting'),
    'el combate acaba en los dos juegos',
  );
  if ([a, b].some((p) => p.phase === 'fighting')) return;
  for (let i = 0; i < 30; i++) await room.press('B', 40);
  await room.step(300);
  await room.shot(`${name}-fin`);
  const after = await Promise.all([a.ask<Save>({ op: 'save' }), b.ask<Save>({ op: 'save' })]);
  check(
    [a, b].every((p) => p.outcome?.result === 'won'),
    `los dos lo acaban igual: ${JSON.stringify(a.outcome)}, ${JSON.stringify(b.outcome)}`,
  );
  check(thrower.outcome?.caught?.length === 1 && !other.outcome?.caught, `lo captura ${thrower.name}, y solo él`);
  const balls = await Promise.all([count(a), count(b)]);
  check(
    balls.every((n, i) => n === had[i] - ([a, b][i] === thrower ? 1 : 0)),
    `solo se gasta la Ball de quien la lanza (${had.join(', ')} → ${balls.join(', ')})`,
  );
  for (const [i, p] of [a, b].entries()) {
    const [was, is] = [before[i].mons, after[i].mons];
    const more = p === thrower && was.length < 6 ? 1 : 0;
    check(
      was.every((m, n) => m.pid === is[n]?.pid) && is.length === was.length + more && after[i].run === before[i].run,
      `${p.name} conserva lo suyo (${was.length} → ${is.length})`,
    );
    const box = await p.ask<number[][]>({ op: 'parts' });
    const sent = box.filter((mon, n) => mon.join() !== boxes[i][n].join()).length;
    check(sent === (p === thrower && !more ? 1 : 0), `${p.name}: a la caja van ${sent}`);
    const got = more ? is.at(-1)! : null;
    if (got)
      check(
        last.some((m) => m.species === got.species && m.level === got.level) && after[i].run.endsWith(` ${got.ot}`),
        `${p.name} se queda con uno de los que quedaban: ${got.species} nv${got.level}, OT ${got.ot} de «${after[i].run}» (${JSON.stringify(last)})`,
      );
  }
  const was = await Promise.all([a, b].map((p) => p.ask<{ x: number; z: number } | null>({ op: 'where' })));
  await room.step(40, { keys: [fromGrass()] }, { keys: ['DOWN'] });
  await room.step(40);
  const is = await Promise.all([a, b].map((p) => p.ask<{ x: number; z: number } | null>({ op: 'where' })));
  check(
    is.every((m, i) => m !== null && (m.x !== was[i]?.x || m.z !== was[i]?.z)),
    'los dos pueden andar',
  );
  const saved = await Promise.all([a.ask<Save>({ op: 'save' }), b.ask<Save>({ op: 'save' })]);
  await reopen(a, romA, saved[0]);
  await reopen(b, romB, saved[1]);
}

/** Guardar en el juego (menú, «Guardar», sí) y volver a abrir cada partida en otro proceso: el equipo tiene que ser el mismo. */
async function saveAndReopen(room: Room, a: Player, b: Player, after: Save[]): Promise<void> {
  if (!shotsDir) return;
  for (const p of [a, b]) check(await p.ask<boolean>({ op: 'save-game' }), `${p.name} guarda la partida en el juego`);
  // «Guardando muchos datos» tarda más de los 900 fotogramas que espera `save-game` desde la primera escritura.
  await room.step(1200);
  await room.shot('guardando');
  for (let i = 0; i < 4; i++) await room.press('B', 40);
  for (const p of [a, b]) {
    const now = await p.ask<Save>({ op: 'save' });
    console.log(`      ${p.name}, recién guardada, en memoria: ${now.mons.map((m) => m.species).join(', ')}`);
    await p.ask({ op: 'sav', file: join(shotsDir, `guardada-${p.name}.sav`) });
  }
  for (const [i, p] of [a, b].entries()) {
    const again = new Player(`${p.name}2`, i ? romB : romA, join(shotsDir, `guardada-${p.name}.sav`), speed);
    try {
      await again.label;
      await again.boot();
      // Con el menú del equipo abierto: recién arrancado, el juego tiene a medias al Pokémon que le sigue, y no se lee.
      await again.ask({ op: 'run', frames: 6, keys: ['X'], engine: false });
      await again.ask({ op: 'run', frames: 60, engine: false });
      await again.ask({ op: 'run', frames: 6, touch: [40, 76], engine: false });
      await again.ask({ op: 'run', frames: 90, engine: false });
      await again.ask({ op: 'shot', file: join(shotsDir, `reabierta-${p.name}.png`) });
      const s = await again.ask<Save>({ op: 'save' });
      console.log(`      ${p.name}, guardada y vuelta a abrir: ${s.mons.map((m) => `${m.species}/OT ${m.ot}`).join(', ')}`);
      check(
        s.mons.length === after[i].mons.length && s.mons.every((m, n) => m.pid === after[i].mons[n].pid),
        `${p.name}: tras guardar y volver a abrir, el equipo es el mismo`,
      );
    } finally {
      again.kill();
    }
  }
}

/** Juega por los dos, sin pensar: luchar, el primer movimiento, y a quien se pueda. Si nada avanza, saca a otro. Se deja a medias cuando diga `enough`. */
async function fight(
  room: Room,
  name: string,
  dropAt?: { time: number; who: Player },
  watch?: () => Promise<void>,
  target?: () => Point,
  enough = () => false,
): Promise<boolean> {
  const fighting = () => !enough() && [room.a, room.b].some((p) => p !== room.left && p.phase === 'fighting');
  if (data.buttons) return fightWithButtons(room, name, fighting, dropAt, watch);
  // Los centros de los seis huecos del menú del equipo: la columna derecha está algo más abajo que la izquierda.
  const slots: Point[] = [
    [64, 24],
    [190, 30],
    [64, 60],
    [190, 68],
    [64, 97],
    [190, 105],
  ];
  let tries = 0;
  const dog = new Watchdog(room, name);
  for (let i = 0; i < 400 && fighting(); i++) {
    await watch?.();
    if (dropAt && room.time > dropAt.time && !room.left) await room.drop(dropAt.who);
    await dog.look();
    const last = Math.max(room.a.sent.at(-1) ?? 0, room.b.sent.at(-1) ?? 0);
    if (room.time - last < 400 || (room.left && i % 6 < 5)) {
      // El último toque es él mismo, por si le ha tocado un movimiento que lo pide.
      const taps = target
        ? [[64, 45], [64, 45], target(), [64, 110], [190, 110]]
        : [
            [64, 45],
            [64, 45],
            [190, 45],
            [64, 45],
            [64, 110],
            [190, 110],
          ];
      for (const p of taps as Point[]) if (fighting()) await room.tap(p);
      // Sin el otro no se sabe si avanza: por si ha entrado en un menú, que puede tener otro encima.
      for (let n = 0; room.left && n < 3; n++) await room.press('B', 40);
    } else {
      // En Platino, la evolución espera a que se pulse A: tocar no pasa el mensaje.
      if (fighting()) await room.press('A', 40);
      // El menú del equipo: quitar el aviso, volver a la lista y probar con otro.
      for (const p of [[236, 180], [236, 180], slots[tries++ % slots.length], [128, 110]] as Point[]) if (fighting()) await room.tap(p, p, 40);
    }
    if (i % 4 === 0) await room.shot(`${name}-${String(i).padStart(3, '0')}`);
  }
  return !fighting();
}

/**
 * Qué botón pulsa cada uno en un juego en el que A elige el primer movimiento y el primer blanco. A quien le ha caído el suyo
 * tiene el menú del equipo encima de él, y A no lo cierra: fuera del aviso y de su ficha, se toca el siguiente y «Cambiar».
 */
function buttonsOf(room: Room): (i: number) => Promise<{ keys?: string[]; touch?: Point }[]> {
  const plans: (string | Point)[][] = [[], []];
  const down = [0, 0];
  const onField = [0, 0];
  const slots: Point[] = [
    [64, 24],
    [190, 40],
    [64, 72],
    [190, 80],
    [64, 120],
    [190, 128],
  ];
  return async (i) => {
    if (i % 8 === 0) {
      for (const [n, p] of [room.a, room.b].entries()) {
        if (p === room.left || plans[n].length) continue;
        const { player } = await p.ask<Sides>({ op: 'battle' });
        onField[n] = player?.active[0] ?? onField[n];
        down[n] = player && player.active.length === 0 && player.mons.some((m) => m.hp > 0) ? down[n] + 1 : 0;
        // Un rato después de caer: antes está la frase.
        // El menú enseña primero al que estaba en el campo: si aun así no se acierta, de vez en cuando se prueba otro.
        const standing = player ? player.mons.flatMap((m, slot) => (m.hp > 0 ? [slot] : [])) : [];
        if (down[n] > 2)
          plans[n] = [
            'B',
            '',
            'B',
            '',
            'B',
            '',
            slots[(menuPlace(standing[0], onField[n]) + (down[n] % 3 ? 0 : down[n] / 3 - 1)) % player!.mons.length],
            '',
            '',
            '',
            '',
            '',
            '',
            [128, 110],
            '',
            '',
          ];
      }
    }
    return plans.map((plan) => {
      const now = plan.shift() ?? 'A';
      return typeof now === 'string' ? { keys: [now].filter(Boolean) } : { touch: now };
    });
  };
}

async function fightWithButtons(
  room: Room,
  name: string,
  fighting: () => boolean,
  dropAt?: { time: number; who: Player },
  watch?: () => Promise<void>,
): Promise<boolean> {
  const buttons = buttonsOf(room);
  const dog = new Watchdog(room, name);
  for (let i = 0; i < 3000 && fighting(); i++) {
    if (i % 4 === 0) await watch?.();
    if (dropAt && room.time > dropAt.time && !room.left) await room.drop(dropAt.who);
    if (i % 8 === 0) await dog.look();
    const [keysA, keysB] = await buttons(i);
    await room.step(4, keysA, keysB);
    await room.step(20);
    if (i % 24 === 0) await room.shot(`${name}-${String(i).padStart(4, '0')}`);
  }
  return !fighting();
}

type Sides = { foes?: BattleSide[]; player?: BattleSide };

const startingPp = new WeakMap<Set<number>, number[]>();
/** Los PP que lleva gastados cada Pokémon del rival, según ese juego. En `acted` quedan los que han gastado alguno. */
async function usedPp(p: Player, acted: Set<number>): Promise<number[]> {
  const { foes = [] } = await p.ask<Sides>({ op: 'battle' });
  const left = foes.flatMap((side) => side.mons.map((m) => m.moves.reduce((sum, { pp }) => sum + pp, 0)));
  if (!left.length) return [];
  if (!startingPp.has(acted)) startingPp.set(acted, left);
  const used = left.map((pp, slot) => startingPp.get(acted)![slot] - pp);
  used.forEach((n, slot) => n > 0 && acted.add(slot));
  return used;
}

/**
 * Quién ha ido saliendo al campo en cada bando, según `BATTLE`: los rivales (dos bandos si son dos entrenadores) y el tuyo.
 * Solo quién entra: cuándo se queda un sitio vacío no lo ven los dos juegos a la vez.
 */
class Appearances {
  readonly sides: string[][] = [[], [], []];
  private readonly before: number[][] = [[], [], []];
  constructor(private readonly p: Player) {}
  async look(): Promise<void> {
    const { foes = [], player } = await this.p.ask<Sides>({ op: 'battle' });
    [foes[0], foes[1], player].forEach((side, i) => {
      const now = side?.active ?? [];
      this.sides[i].push(...now.filter((slot) => !this.before[i].includes(slot)).map(String));
      if (now.length) this.before[i] = now;
    });
  }
}

/** Contra un entrenador solo: su equipo es uno, y mientras le quede alguien esperando tiene dos en el campo (#317). */
class ReliefWatch {
  private first = '';
  private last = '';
  private teams = 0;
  private moved = false;
  /** Con un lado vacío y alguien esperando: cuántos quedaban en pie al empezar a estarlo, y cuántos han caído mientras. */
  private standing: number | null = null;
  private fell = 0;
  /** A quién atacar: al del segundo lado (el de la izquierda) mientras haya alguien, para vaciarlo antes que el otro. */
  target: Point = [64, 45];
  constructor(private readonly p: Player) {}
  async look(): Promise<void> {
    const { foes = [] } = await this.p.ask<Sides>({ op: 'battle' });
    const [team] = foes;
    if (!team) return;
    this.teams = Math.max(this.teams, foes.length);
    const order = team.mons.map((m) => m.species).join();
    this.first ||= order;
    this.moved ||= order !== this.first;
    const fighting = team.active.filter((slot) => team.mons[slot].hp > 0).length;
    const second = team.active.some((slot) => slot >= Math.ceil(team.mons.length / 2) && team.mons[slot].hp > 0);
    this.target = second ? [64, 45] : [190, 45];
    const waiting = team.mons.filter((m, slot) => m.hp > 0 && !team.active.includes(slot)).length;
    if (fighting < 2 && waiting > 0) {
      this.standing ??= fighting + waiting;
      this.fell = Math.max(this.fell, this.standing - fighting - waiting);
    } else this.standing = null;
    const now = team.mons.map((m, slot) => `${team.active.includes(slot) ? '*' : ''}${m.species}:${m.hp}`).join(' ');
    if (now !== this.last) console.log(`      ${this.p.name}: ${now}`);
    this.last = now;
  }
  check(who: string): void {
    check(this.teams === 1, `${who} ve un solo equipo rival`);
    // Donde el entrenador lleva los dos puestos, nadie cambia de lado.
    if (!data.buttons) check(this.moved, `${who}: alguno pasa de un lado al otro`);
    // En el mismo turno puede caer también el del otro lado; otro más ya sería en el siguiente.
    check(this.fell < 2, `${who}: el lado vacío se ocupa al acabar el turno (caen ${this.fell} mientras tanto, como mucho)`);
  }
}

async function reopen(p: Player, rom: string, expected: Save) {
  const dir = mkdtempSync(join(tmpdir(), 'sslink-cap-'));
  try {
    check(await p.ask<boolean>({ op: 'save-game' }), `${p.name} guarda la partida en el juego`);
    const file = join(dir, 'guardada.sav');
    await p.ask({ op: 'sav', file });
    const next = new Player(p.name, rom, file);
    try {
      await next.label;
      await next.boot();
      const saved = await next.ask<Save>({ op: 'save' });
      check(JSON.stringify(saved) === JSON.stringify(expected), `${p.name} conserva su equipo, experiencia, esfuerzo y dinero al guardar y volver a abrir`);
      if (JSON.stringify(saved) !== JSON.stringify(expected))
        console.log(`      esperado: ${JSON.stringify(expected)}\n      guardado: ${JSON.stringify(saved)}`);
      if (shotsDir) await next.ask({ op: 'shot', file: join(shotsDir, `recarga-${p.name}.png`) });
    } finally {
      next.kill();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function checkSaves(players: Player[], after: Save[]): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'ss-difficulty-'));
  try {
    await Promise.all(
      players.map(async (player, i) => {
        const file = join(dir, player.name + '.sav');
        await player.ask({ op: 'sav', file });
        const old = readFileSync(file);
        check(old.equals(readFileSync(i ? savB : savA)), player.name + ' conserva el cartucho hasta guardar');
        await player.ask({ op: 'save-game' });
        // «Guardando muchos datos» tarda más de los 900 fotogramas que espera `save-game` desde la primera escritura.
        await player.run(1200);
        await player.ask({ op: 'sav', file });
        check(!old.equals(readFileSync(file)), player.name + ' guarda');
        const reopened = new Player(player.name, i ? romB : romA, file);
        try {
          await reopened.label;
          await reopened.boot();
          await reopened.run(360);
          const saved = await reopened.ask<Save>({ op: 'save' });
          check(JSON.stringify(saved) === JSON.stringify(after[i]), player.name + ' recupera su partida, equipo y dinero');
        } finally {
          reopened.kill();
        }
      }),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Hacia dónde se mira al andar con esa tecla, como lo numera el juego. */
const facingOf = (key: string): number => ['UP', 'DOWN', 'LEFT', 'RIGHT'].indexOf(key);

/**
 * Que ganen con el equipo entero de `falls` debilitado: el único que tiene en pie, con 1 PS, usa Autodestrucción (120), y el
 * de `wins` gana con Llave Vital (233), que siempre va la última.
 */
async function oneFallen(falls: Player, wins: Player): Promise<void> {
  const { mons } = await falls.ask<Save>({ op: 'save' });
  for (const slot of mons.keys()) await falls.ask({ op: 'set', slot, what: HP, value: slot ? 0 : 1 });
  await wins.ask({ op: 'exp', exp: 200_000 });
  for (const [p, move] of [
    [falls, 120],
    [wins, 233],
  ] as const)
    for (const [what, value] of [
      [54, move],
      [58, 5],
    ])
      await p.ask({ op: 'set', slot: 0, what, value });
}

/** Quien ha ganado sin nadie en pie vuelve al mapa con el primero a 1 PS y los demás como estaban. */
const checkStood = (p: Player, { mons }: Save) =>
  check(mons.map((m) => m.hp).join() === mons.map((_, i) => (i ? 0 : 1)).join(), `${p.name} vuelve con el primero a 1 PS (${mons.map((m) => m.hp)})`);

async function scenario(name: string): Promise<void> {
  const SAGE = required(data.roles.approaching);
  const walk = SAGE.walk ?? 'UP';
  console.log(`\n== ${name}`);
  const [a, b] = [new Player('A', romA, savA, speed), new Player('B', romB, savB, speed)];
  try {
    const labels = await Promise.all([a.label, b.label]);
    console.log(`A: ${labels[0]} · B: ${labels[1]} · ${delay} fotogramas de retraso`);
    await Promise.all([a.boot(), b.boot()]);
    await Promise.all([a, b].map((p) => prepare(p, name)));
    await a.ask({ op: 'code' });
    const hard = name === 'Hard' || name === 'Harder';
    // Un Totodile al segundo hueco, a un golpe de perder. La prueba termina aunque el jefe traiga seis.
    if (hard)
      for (const p of [a, b]) {
        await p.ask({ op: 'set', slot: 0, what: 163, value: 0 });
        await p.ask({ op: 'set', slot: 1, what: 163, value: 1 });
      }
    if (name === 'relevo') {
      // Nivel de sobra y los cuatro movimientos, Rayo Hielo (del 54 al 57, y sus PP del 58 al 61): cualquier toque ataca, y
      // nadie es inmune. Y PS de sobra (163 y 164): dos contra seis, y con los dos rivales atacando, se podría perder.
      for (const p of [a, b])
        for (const slot of [0, 1]) {
          await p.ask({ op: 'exp', slot, exp: 800_000 });
          for (let i = 0; i < 4; i++)
            for (const [what, value] of [
              [54 + i, 58],
              [58 + i, 15],
            ])
              await p.ask({ op: 'set', slot, what, value });
          for (const what of [163, 164]) await p.ask({ op: 'set', slot, what, value: 900 });
        }
    }
    if (name === 'ganar' && data.buttons) {
      // PS de sobra: se mira lo que cobran los dos de B, y quien cae antes que los rivales no cobra.
      for (const p of [a, b]) for (const slot of [0, 1]) for (const what of [163, 164]) await p.ask({ op: 'set', slot, what, value: 200 });
    }
    // El que se queda lo pelea a solas.
    if (name.startsWith('se-va-b') && data.buttons) {
      await a.ask({ op: 'badges', bits: 255 });
      await a.ask({ op: 'exp', exp: 40_000 });
    }
    if (name === 'uno-actuan') {
      // Con nivel de sobra y solo Salpicadura (150): los rivales no caen, y tienen turnos para actuar los dos.
      for (const p of [a, b])
        for (const slot of [0, 1]) {
          await p.ask({ op: 'exp', slot, exp: 200_000 });
          for (let i = 0; i < 4; i++)
            for (const [what, value] of [
              [54 + i, 150],
              [58 + i, 40],
            ])
              await p.ask({ op: 'set', slot, what, value });
        }
    }
    if (name === 'subir') await Promise.all([a, b].map((p) => p.ask({ op: 'exp', exp: CHIKORITA.almost })));
    if (name.startsWith('uno-caido')) await (name.endsWith('-b') ? oneFallen(b, a) : oneFallen(a, b));
    if (name === 'tope-pareja') {
      for (const p of [a, b]) {
        await p.ask({ op: 'code' });
        await p.ask({ op: 'exp', exp: 20000 });
        await p.ask({ op: 'exp', slot: 1, exp: 9 });
        await p.ask({ op: 'share', percent: 100 });
        console.log(p.name, await p.ask({ op: 'cap', level: p === a ? 3 : 4 }));
      }
    }
    const shares = name === 'reparto-pareja';
    if (shares)
      for (const [p, percent] of [
        [a, 50],
        [b, 100],
      ] as const) {
        await p.ask({ op: 'fill' });
        await p.ask({ op: 'run', frames: 60, engine: false });
        await p.ask({ op: 'exp', slot: 5, exp: TOTODILE.almost });
        check((await p.ask({ op: 'share', percent })) === true, `${p.name} reparte el ${percent} %`);
      }
    await Promise.all([
      a.ask({ op: 'unbeat', trainers: [SAGE.trainer] }),
      b.ask({ op: 'unbeat', trainers: [SAGE.trainer] }),
      b.ask({ op: 'rename', money: 77777 }),
    ]);
    // Con la misma partida en los dos, el equipo de A también tiene los PID de B: `BATTLE` de B lo daría por suyo.
    if (data.buttons || name === 'ganar' || name === 'relevo') await b.ask({ op: 'repid' });
    await a.ask({ op: 'travel', map: SAGE.map, x: SAGE.x, y: SAGE.y, facing: facingOf(walk) });
    const room = new Room(a, b);
    await room.step(420);
    const before = await Promise.all([a.ask<Save>({ op: 'save' }), b.ask<Save>({ op: 'save' })]);
    const startB = await b.ask<{ map: number; x: number; z: number }>({ op: 'where' });
    await Promise.all([a.ask({ op: 'expect', partner: true }), b.ask({ op: 'expect', partner: true })]);
    await room.step(90);
    const able = await Promise.all([a.ask({ op: 'available' }), b.ask({ op: 'available' })]);
    check(
      able.every((x) => x === true),
      `se puede en los dos juegos (${able.join(', ')})`,
    );

    for (let i = 0; i < 4 && !a.challenge; i++) await room.step(16, { keys: [walk] }, {});
    for (let i = 0; i < 60 && !a.challenge; i++) {
      await room.step(6, { keys: ['A'] }, {});
      await room.step(16);
    }
    check(a.challenge?.trainers[0] === SAGE.trainer, `el entrenador reta y espera: ${JSON.stringify(a.challenge)}`);
    await room.step(240);
    check(
      a.phase === 'challenged' && (await a.ask<{ map: number } | null>({ op: 'where' }))?.map === SAGE.map,
      'cuatro segundos después sigue esperando en el mapa',
    );
    await room.shot(`${name}-espera`);
    if (!a.challenge) return;

    if (name === 'solo') {
      await a.ask({ op: 'alone' });
      await room.step(600);
      await room.shot(`${name}-combate`);
      check(a.phase === 'busy' && (await a.ask({ op: 'where' })) === null, 'a solas, el combate empieza como siempre, y mientras está ocupado');
      return;
    }
    if (name === 'perder') await a.ask({ op: 'foes', trainer: required(data.roles.defeat).trainer });
    if (name.startsWith('uno') && name !== 'uno-subido') await a.ask({ op: 'foes', trainer: required(data.roles.single).trainer });
    if (hard) await a.ask({ op: 'foes', trainer: required(data.roles.boss).trainer });
    if (name === 'relevo') await a.ask({ op: 'foes', trainer: required(data.roles.many).trainer });
    const settings = hard
      ? ({ difficulty: name, bosses: 1, trainers: null } as const)
      : name === 'uno-subido'
        ? ({ difficulty: 'Normal', bosses: null, trainers: 4 } as const)
        : undefined;
    const level = Math.max(
      ...before[1].mons
        .filter((m) => !m.egg && m.hp > 0)
        .slice(0, 3)
        .map((m) => m.level),
    );
    const asked = a.challenge;
    await Promise.all([a.ask({ op: 'together', settings, level }), b.ask({ op: 'join', challenge: asked })]);
    await room.step(hard || data.buttons ? 120 : 60);
    // La entrada y la música, del entorno del encuentro de cada uno (+4 y +8): el compañero, las del combate del retado.
    const intro = (p: Player) => p.ask<string>({ op: 'intro' });
    const intros = await Promise.all([intro(a), intro(b)]);
    check(
      intros[0] === intros[1] && (!asked.intro || intros[0] === `${asked.intro.transition}/${asked.intro.music}`),
      `los dos con la entrada y la música del retado (${intros.join(', ')})`,
    );
    if (hard) {
      const team = await a.ask<number[][]>({ op: 'opponents' });
      const expected = name === 'Hard' ? required(data.roles.boss).hard : required(data.roles.boss).harder;
      check(
        team.map((m) => m[0]).join() === expected.join() && team.every((m) => m[1] === 15 && m[2]),
        'equipo del jefe, con movimientos a nivel 15 ' + JSON.stringify(team),
      );
    }
    if (name.startsWith('se-va-')) {
      const [leaves, stays] = name.startsWith('se-va-a') ? [a, b] : [b, a];
      const done = await fight(room, name, { who: leaves, time: room.time + Number(/\d+$/.exec(name)?.[0] ?? 2400) });
      await room.shot(`${name}-acabado`);
      check(done, `el combate de ${stays.name} acaba aunque ${leaves.name} se haya ido`);
      console.log(`      para ${stays.name}: ${stays.outcome?.result}`);
      if (stays === b) check(b.outcome?.result === 'void', 'al compañero no le cuenta');
      // Donde nadie sigue sin el otro, el retado vuelve a estar ante su rival y lo pelea a solas.
      if (stays === a && stays.outcome?.result === 'void') {
        const button = battleButton(130);
        const dog = new Watchdog(room, `${name}-a-solas`);
        for (let i = 0; i < 1500 && (i < 20 || (await stays.ask({ op: 'where' })) === null); i++) {
          if (i % 8 === 0) await dog.look();
          const { foes } = await stays.ask<Sides>({ op: 'battle' });
          await room.press(foes?.[0] ? button(foes[0].mons.map((m) => m.hp)) : i % 3 ? 'A' : 'B', 12);
        }
        await room.shot(`${name}-a-solas`);
        check((await stays.ask<Save>({ op: 'save' })).mons[0].exp > before[0].mons[0].exp, 'el retado gana a solas su combate');
      }
      for (let i = 0; i < 30; i++) await room.press(i % 3 ? 'A' : 'B');
      // Con A se puede haber puesto a hablar con alguien del mapa: se cierra.
      for (let i = 0; i < 20; i++) await room.press('B', 40);
      await room.step(300);
      await room.shot(`${name}-fin`);
      const [old, now] = [before[stays === a ? 0 : 1], await stays.ask<Save>({ op: 'save' })];
      check(now.run === old.run && now.mons.map((m) => m.pid).join() === old.mons.map((m) => m.pid).join(), `${stays.name} sigue siendo ${old.run}`);
      if (stays === b) check(now.mons.map((m) => m.hp).join() === old.mons.map((m) => m.hp).join(), 'con sus Pokémon como estaban');
      const walks = await canWalk(stays);
      if (!walks) console.log(`      ${stays.name} está en: ${await stays.ask<string>({ op: 'tasks' })}`);
      check(walks, `${stays.name} puede andar`);
      return;
    }
    if (name === 'ganar') {
      // El compañero lee el combate con su equipo y el rival: su juego le pone en el combatiente 2, con un equipo de
      // capacidad 3 (#238).
      const mine = new Set(before[1].mons.map((m) => m.pid));
      let seen: Sides | null = null;
      // Deja que termine la entrada antes de buscar el combate. Si aún no existe,
      // el motor espera varios segundos reales para repetir la búsqueda.
      for (let i = 0; i < 11 && !seen?.player; i++) {
        await room.step(i === 0 ? 600 : 60);
        seen = await b.ask<Sides>({ op: 'battle' });
      }
      check(
        !!seen?.player?.mons.length && seen.player.mons.every((m) => mine.has(m.pid)) && !!seen.foes?.length,
        `B ve el combate con su equipo y el rival: ${JSON.stringify(seen?.player?.mons.map((m) => m.pid) ?? seen)}`,
      );
    }
    if (name === 'uno-actuan') {
      const acted = [new Set<number>(), new Set<number>()];
      let seen: number[][] = [];
      const giveUpAt = room.time + 10_000; // unos ocho turnos
      await fight(
        room,
        name,
        undefined,
        async () => {
          seen = await Promise.all([a, b].map((p, i) => usedPp(p, acted[i])));
        },
        undefined,
        () => room.time > giveUpAt || (acted.every((slots) => slots.size > 1) && seen[0].join() === seen[1].join()),
      );
      await room.shot(`${name}-acabado`);
      acted.forEach((slots, i) => check(slots.size > 1, `${'AB'[i]}: actúan los dos rivales (${[...slots]})`));
      check(seen[0]?.join() === seen[1]?.join(), `los dos ven los mismos PP gastados (${seen.map((s) => s.join()).join(' y ')})`);
      return;
    }
    const appeared = [new Appearances(a), new Appearances(b)];
    const reliefs = [new ReliefWatch(a), new ReliefWatch(b)];
    const look = async () => void (await Promise.all((name === 'relevo' ? reliefs : appeared).map((x) => x.look())));
    if (name === 'ganar') {
      // B cambia a su segundo por su cuenta, mientras A elige: Pokémon, el segundo de la columna derecha, que es la suya, y
      // Cambiar (#315). Se repite hasta que salga: lo que tarda en poderse elegir depende del juego, y en Diamante los
      // mensajes de la entrada esperan a que se pulse algo.
      for (let i = 0; i < 16 && appeared[1].sides[2].at(-1) !== '1'; i++) {
        // Un toque a destiempo entra en los movimientos y en sus blancos: de vuelta al menú.
        for (let n = 0; n < 3; n++) await room.press('B', 40);
        for (const p of data.buttons?.swap ??
          ([
            [216, 175],
            [190, 68],
            [128, 110],
          ] as Point[]))
          await room.tap([64, 45], p, 170);
        await room.shot(`${name}-cambio-${i}`);
        await look();
      }
    }
    const done = await fight(
      room,
      name,
      undefined,
      name === 'ganar' || name === 'relevo' ? look : undefined,
      name === 'relevo' ? () => reliefs[0].target : undefined,
    );
    if (name === 'ganar') {
      const [host, guest] = appeared.map((x) => x.sides);
      check(
        guest[0].length > 0 && JSON.stringify(guest.slice(0, 2)) === JSON.stringify(host.slice(0, 2)),
        `los dos ven salir a los mismos rivales: ${JSON.stringify([host.slice(0, 2), guest.slice(0, 2)])}`,
      );
      check(guest[2].slice(0, 2).join() === '0,1', `B ve su propio cambio: ${JSON.stringify(guest[2])}`);
    }
    if (name === 'relevo') reliefs.forEach((r, i) => r.check('AB'[i]));
    await room.shot(`${name}-acabado`);
    check(done, 'el combate acaba en los dos juegos');
    const won = !hard && name !== 'perder';
    check(
      [a, b].every((p) => p.outcome?.result === (won ? 'won' : 'lost')),
      `los dos lo acaban igual: ${a.outcome?.result}, ${b.outcome?.result}`,
    );
    for (let i = 0; i < 50; i++) await room.press(i % 3 ? 'A' : 'B');
    for (let i = 0; i < 20; i++) await room.press('B', 40); // por si con A se ha puesto a hablar con alguien
    await room.step(300);
    await room.shot(`${name}-fin`);
    const after = await Promise.all([a.ask<Save>({ op: 'save' }), b.ask<Save>({ op: 'save' })]);
    const same = (x: Save, y: Save) => x.run === y.run && x.mons.map((m) => m.pid).join() === y.mons.map((m) => m.pid).join();
    check(
      same(before[0], after[0]),
      `A sigue siendo ${before[0].run}, con sus ${before[0].mons.length} Pokémon (ahora ${after[0].run}, ${after[0].mons.length})`,
    );
    check(
      same(before[1], after[1]),
      `B sigue siendo ${before[1].run}, con sus ${before[1].mons.length} Pokémon (ahora ${after[1].run}, ${after[1].mons.length})`,
    );
    console.log(
      `      PS de A: ${before[0].mons.map((m) => m.hp)} → ${after[0].mons.map((m) => m.hp)} · de B: ${before[1].mons.map((m) => m.hp)} → ${after[1].mons.map((m) => m.hp)} · dinero: ${before[0].money} → ${after[0].money}, ${before[1].money} → ${after[1].money}`,
    );
    const mon = (m: Save['mons'][number]) => `especie ${m.species} nivel ${m.level} (${m.exp} puntos; ${m.moves})`;
    [a, b].forEach((p, i) =>
      console.log(
        `      ${p.name}: ${before[i].mons.slice(0, 2).map(mon).join(', ')}\n       → ${after[i].mons.slice(0, 2).map(mon).join(', ')} · ${JSON.stringify(p.outcome)}`,
      ),
    );
    // Al que cae entero le toca el dinero; experiencia, solo si aún estaba en pie al caer el rival.
    const fallen = name.startsWith('uno-caido') ? (name.endsWith('-b') ? 1 : 0) : null;
    if (fallen !== null) checkStood([a, b][fallen], after[fallen]);
    if (won)
      check(
        [0, 1].every((i) => (i === fallen || after[i].mons.some((m, n) => m.exp > before[i].mons[n].exp)) && after[i].money > before[i].money),
        'los dos ganan experiencia y dinero',
      );
    [a, b].forEach((p, i) =>
      check(
        told(p.outcome) === real(before[i], after[i]),
        `${p.name}: lo que cuenta (${told(p.outcome)}) es lo que gana cada uno (${real(before[i], after[i])})`,
      ),
    );
    if (name === 'ganar' && data.buttons) {
      // Los dos de B han estado contra los mismos rivales: en estos juegos cobra más el de menos nivel (#351).
      const [exp, levels] = [gained(before[1], after[1]), before[1].mons.map((m) => m.level)];
      check(
        exp[0] > 0 && exp[1] > 0 && (levels[0] < levels[1] ? exp[0] > exp[1] : exp[0] < exp[1]),
        `B: tras el cambio cobra más el de menos nivel (niveles ${levels.slice(0, 2)}: ${exp.slice(0, 2)})`,
      );
    }
    if (name === 'subir') {
      check(
        after.every((s) => s.mons[0].level === CHIKORITA.level && s.mons[0].species === CHIKORITA.evolved),
        'los dos suben de nivel y evolucionan',
      );
      for (const p of [a, b]) {
        const [m] = await p.ask<{ named: string; known: string[] }[]>({ op: 'moves' });
        check(m?.named === CHIKORITA.move, `${p.name} pregunta por ${m?.named}, sabiendo ${m?.known.join(', ')}`);
      }
      await Promise.all([a.ask({ op: 'learn', instead: 1 }), b.ask({ op: 'learn', instead: null })]);
      for (let i = 0; i < 8; i++) await room.press('B');
      await room.step(60);
      const learned = await Promise.all([a, b].map((p) => p.ask<Save>({ op: 'save' })));
      check(learned[0].mons[0].moves.split('/')[1] === CHIKORITA.move, `A lo aprende en el segundo hueco: ${learned[0].mons[0].moves}`);
      check(learned[1].mons[0].moves === after[1].mons[0].moves, `B no lo aprende: ${learned[1].mons[0].moves}`);
    }
    if (shares) {
      [a, b].forEach((p, i) => {
        const exp = gained(before[i], after[i]);
        console.log(`      ${p.name} gana: ${exp.join(', ')} · niveles ${after[i].mons.map((m) => m.level).join(', ')}`);
        check(
          exp.slice(3).every((e) => e > 0),
          `${p.name}: ganan también los tres que se quedan fuera`,
        );
        check(i === 0 ? Math.max(...exp.slice(3)) < exp[0] : exp[4] >= exp[0], `${p.name}: cada uno con su parte`);
        const last = after[i].mons[5];
        check(
          last.level >= TOTODILE.level && last.species === TOTODILE.evolved,
          `${p.name}: el último sube de nivel y evoluciona sin haber luchado (especie ${last.species}, nivel ${last.level})`,
        );
      });
    }
    if (hard) {
      await checkSaves([a, b], after);
      return;
    }
    const [beatenA] = await a.ask<number[]>({ op: 'beaten', trainers: [SAGE.trainer] });
    check(beatenA === (won ? 1 : 0), won ? 'el entrenador queda vencido' : 'el entrenador sigue por vencer');
    const where = await Promise.all([a, b].map((p) => p.ask<{ map: number; x: number; z: number; busy: boolean } | null>({ op: 'where' })));
    console.log(`      A está en ${JSON.stringify(where[0])}; B, en ${JSON.stringify(where[1])}`);
    if (won) check(where[1]?.map === startB.map && where[1].x === startB.x && where[1].z === startB.z, 'B sigue donde estaba');
    else check(sentBack(where[0], SAGE) && sentBack(where[1], startB), 'los dos están donde se curaron por última vez');
    if (name === 'tope-pareja') {
      for (const [i, p] of [a, b].entries()) {
        const [first, second] = after[i].mons;
        check(first.exp === before[i].mons[0].exp && first.evs === before[i].mons[0].evs, `${p.name} no gana por encima`);
        check(second.exp === [57, 96][i] && second.level === 3 + i, `${p.name} llega exactamente a su tope`);
        await reopen(p, i ? romB : romA, after[i]);
        for (let n = 0; n < 4; n++) {
          await p.run(5, ['B']);
          await p.run(60);
        }
      }
    }
    check((await Promise.all([a, b].map(canWalk))).every(Boolean), 'los dos pueden andar');
    const peak = [a, b].map((p) => Math.max(...p.sent.map((t, i) => p.sent.slice(i).filter((u) => u < t + 60).length)));
    console.log(`      fotogramas con envíos: ${a.sent.length} y ${b.sent.length}; pico por segundo de juego: ${peak.join(' y ')}`);
  } finally {
    a.kill();
    b.kill();
  }
}

/**
 * `acompanante-guarida` y `acompanante-dragon` (en Platino y Diamante, `acompanante-jubileo` y `acompanante-segundo`; en Blanco y Negro, `acompanante-ruta5` y `acompanante-manantial`; y `-perder`, `-solo`): A pisa la casilla de la escena, el combate espera
 * y B ocupa el sitio del acompañante desde donde esté. A solas, el acompañante sigue a tu lado. Para ganar seguro, los
 * rivales se cambian por el Joven Chano; para perder, por Rojo.
 */
async function companionScenario(name: string): Promise<void> {
  console.log(`\n== ${name}`);
  const where = required(['dragon', 'segundo', 'manantial'].includes(name.split('-')[1]) ? data.roles.secondCompanion : data.roles.companion);
  const how = name.split('-')[2] ?? 'ganar';
  const [a, b] = [new Player('A', romA, savA, speed), new Player('B', romB, savB, speed)];
  try {
    const labels = await Promise.all([a.label, b.label]);
    console.log(`A: ${labels[0]} · B: ${labels[1]} · ${delay} fotogramas de retraso`);
    await Promise.all([a.boot(), b.boot()]);
    await Promise.all([a, b].map((p) => prepare(p, name)));
    await a.ask({ op: 'code' });
    await b.ask({ op: 'rename', money: 77777 });
    // Otros PID, para que lo que lee `BATTLE` en B sean los suyos.
    await b.ask({ op: 'repid' });
    // Las variables y las marcas de la historia, en la copia en memoria (como en `story-scenes`).
    const mark = (value?: number) =>
      where.flag !== undefined
        ? a.ask<number>({ op: 'flag', id: where.flag, ...(value === undefined ? {} : { value: value === 1 }) })
        : a.ask<number>({ op: 'variable', id: where.variable!, ...(value === undefined ? {} : { value }) });
    await mark(where.value);
    for (const [id, value] of where.before) await a.ask({ op: 'variable', id, value });
    for (const id of where.flags) await a.ask({ op: 'flag', id, value: true });
    for (const id of where.clear ?? []) await a.ask({ op: 'flag', id, value: false });
    await a.ask({ op: 'travel', map: where.map, x: where.x, y: where.y, facing: where.facing });
    const room = new Room(a, b);
    await room.step(420);
    await room.shot(`${name}-llega`);
    const before = await Promise.all([a.ask<Save>({ op: 'save' }), b.ask<Save>({ op: 'save' })]);
    const startB = await b.ask<{ map: number; x: number; z: number }>({ op: 'where' });
    await Promise.all([a.ask({ op: 'expect', partner: true }), b.ask({ op: 'expect', partner: true })]);
    await room.step(90);
    check((await a.ask<{ map: number } | null>({ op: 'where' }))?.map === where.map, `A está en el mapa ${where.map}`);

    for (let i = 0; i < 2 && !a.challenge; i++) await room.step(16, { keys: [where.walk] }, {});
    const untilTheBattle = async (scene: string) => {
      for (let i = 0; i < 400 && !a.challenge; i++) {
        await room.step(6, { keys: ['A'] }, {});
        await room.step(16);
        if (i % 20 === 0) await room.shot(`${name}-${scene}-${String(i).padStart(3, '0')}`);
      }
    };
    await untilTheBattle('escena');
    if (where.first) {
      // El combate suelto de antes, también en pareja: la escena tiene que seguir hasta el otro.
      check(JSON.stringify(a.challenge?.trainers) === JSON.stringify(where.first), `antes hay un combate suelto: ${JSON.stringify(a.challenge)}`);
      if (!a.challenge) return;
      await a.ask({ op: 'foes', trainer: required(data.roles.single).trainer });
      await Promise.all([a.ask({ op: 'together' }), b.ask({ op: 'join', challenge: a.challenge })]);
      await room.step(60);
      check(await fight(room, `${name}-antes`), 'el combate suelto acaba en los dos juegos');
      a.outcome = b.outcome = null;
      await untilTheBattle('sigue');
    }
    check(
      JSON.stringify(a.challenge?.trainers) === JSON.stringify(where.trainers),
      `la escena acaba en el combate, que espera con los dos rivales: ${JSON.stringify(a.challenge)}`,
    );
    await room.shot(`${name}-espera`);
    if (!a.challenge) return;

    if (how === 'solo') {
      await a.ask({ op: 'alone' });
      await room.step(900);
      await room.shot(`${name}-combate`);
      check(a.phase === 'busy' && (await a.ask({ op: 'where' })) === null, 'a solas, el combate empieza como en el juego (en la captura, con el acompañante)');
      return;
    }
    await a.ask(how === 'perder' ? { op: 'foes', trainer: required(data.roles.defeat).trainer } : { op: 'foes', ...weakFoes() });
    await Promise.all([a.ask({ op: 'together' }), b.ask({ op: 'join', challenge: a.challenge })]);
    await room.step(60);
    const done = await fight(room, name);
    await room.shot(`${name}-acabado`);
    check(done, 'el combate acaba en los dos juegos');
    const won = how !== 'perder';
    check(
      [a, b].every((p) => p.outcome?.result === (won ? 'won' : 'lost')),
      `los dos lo acaban igual: ${a.outcome?.result}, ${b.outcome?.result}`,
    );
    // El guion de A sigue: diálogo y, al ganar, la escena del final.
    for (let i = 0; i < 120; i++) {
      await room.press(i % 3 ? 'A' : 'B');
      if (i % 30 === 0) await room.shot(`${name}-despues-${String(i).padStart(3, '0')}`);
    }
    // Hay escenas que hablan más: B pasa el diálogo y no lo vuelve a empezar.
    // Entre un diálogo y otro el mapa puede estar libre un momento, también con la marca ya puesta (en Diamante, tras irse
    // el profesor Serbal viene alguien más): ha acabado cuando está puesta y el mapa sigue libre un rato.
    const talking = async () => (await a.ask<{ busy: boolean } | null>({ op: 'where' }))?.busy !== false || (won && (await mark()) !== where.won);
    for (let i = 0, quiet = 0; i < 20 || (i < 300 && quiet < 10); i++) {
      await room.press('B', 40);
      quiet = (await talking()) ? 0 : quiet + 1;
    }
    await room.step(300);
    await room.shot(`${name}-fin`);
    const after = await Promise.all([a.ask<Save>({ op: 'save' }), b.ask<Save>({ op: 'save' })]);
    const same = (x: Save, y: Save) => x.run === y.run && x.mons.map((m) => m.pid).join() === y.mons.map((m) => m.pid).join();
    check(same(before[0], after[0]) && same(before[1], after[1]), 'cada partida sigue siendo la suya, con sus Pokémon');
    console.log(`      dinero: ${before[0].money} → ${after[0].money}, ${before[1].money} → ${after[1].money}`);
    if (won)
      check(
        [0, 1].every((i) => after[i].money > before[i].money),
        'los dos cobran',
      );
    const value = await mark();
    check(
      value === (won ? where.won : (where.lost ?? where.value)),
      won
        ? `el guion de A sigue como en el juego (${where.flag === undefined ? 'variable' : 'marca'} a ${value})`
        : `la escena se puede repetir (${where.flag === undefined ? 'variable' : 'marca'} a ${value})`,
    );
    const now = await Promise.all([a, b].map((p) => p.ask<{ map: number; x: number; z: number } | null>({ op: 'where' })));
    console.log(`      A está en ${JSON.stringify(now[0])}; B, en ${JSON.stringify(now[1])}`);
    if (won)
      check(
        now[0]?.map === (where.ends ?? where.map) && now[1]?.map === startB.map && now[1].x === startB.x && now[1].z === startB.z,
        'A está donde acaba la escena y B donde estaba',
      );
    else check(sentBack(now[0], where) && sentBack(now[1], startB), 'los dos están donde se curaron por última vez');
    check((await Promise.all([a, b].map(canWalk))).every(Boolean), 'los dos pueden andar');
  } finally {
    a.kill();
    b.kill();
  }
}

/**
 * El primero de la Liga, en su sala: Mento (mapa 301) o, en Platino y Diamante, Alecrán (177). Al entrar, la escena de la sala lleva al
 * jugador hasta él. Su marca de vencido, la de la puerta de la salida y la de haber ganado la Liga salen de los datos.
 */

/**
 * `liga` (y `-perder`): los dos ante Mento (aquí y en `sala-liga`, Alecrán en Platino y Diamante), cada uno en su juego (ADR 0057). Decide A, y B entra desde su propio combate
 * retenido: al ganar, los dos guiones marcan a Mento; al perder, cada guion lleva a los suyos al Centro Pokémon. `-solo`: A
 * se va antes de empezar; `-corte`, a mitad. En los dos, B pelea a solas su combate contra Mento. `-veterano`: B ya ha ganado
 * la Liga y llega el primero, así que decide A. Para ganar seguro, los rivales de A se cambian por el Joven Chano; para
 * perder, por Rojo.
 */
async function leagueScenario(name: string): Promise<void> {
  const FIRST = required(data.roles.league);
  console.log(`\n== ${name}`);
  const how = name.split('-')[1] ?? 'ganar';
  const [a, b] = [new Player('A', romA, savA, speed), new Player('B', romB, savB, speed)];
  try {
    const labels = await Promise.all([a.label, b.label]);
    console.log(`A: ${labels[0]} · B: ${labels[1]} · ${delay} fotogramas de retraso`);
    await Promise.all([a.boot(), b.boot()]);
    await Promise.all([a, b].map((p) => prepare(p, name)));
    await a.ask({ op: 'code' });
    await b.ask({ op: 'rename', money: 77777 });
    if (data.buttons) await b.ask({ op: 'repid' }); // el guion automático mira cuál está en pie por su PID
    // Las marcas de la historia, en la copia en memoria (como en `story-scenes`).
    if (how === 'veterano') {
      await b.ask({ op: 'flag', id: data.clear, value: true });
    }
    for (const p of [a, b]) await p.ask({ op: 'travel', map: FIRST.map, x: FIRST.x, y: FIRST.y, height: FIRST.height, facing: 0 });
    const room = new Room(a, b);
    await room.step(420);
    await room.shot(`${name}-llega`);
    const before = await Promise.all([a.ask<Save>({ op: 'save' }), b.ask<Save>({ op: 'save' })]);
    await Promise.all([a.ask({ op: 'expect', partner: true }), b.ask({ op: 'expect', partner: true })]);
    await room.step(90);
    check(
      (await Promise.all([a, b].map((p) => p.ask<{ map: number } | null>({ op: 'where' })))).every((w) => w?.map === FIRST.map),
      `los dos están en la sala de ${FIRST.who} (${FIRST.map})`,
    );
    const closed = await Promise.all([a, b].map(async (p) => (await flag(p, FIRST.flag)) === 0 && !(await doorOf(p, FIRST.door))));
    check(closed.every(Boolean), `${FIRST.who} sin vencer y la puerta de la salida cerrada en los dos`);
    /** Habla con el miembro hasta que su combate espera. */
    const meet = async (p: Player) => {
      const keys = (on: boolean) => ({ keys: on ? ['A'] : [] });
      for (let i = 0; i < 150 && !p.challenge; i++) {
        await room.step(6, keys(p === a), keys(p === b));
        await room.step(16);
      }
    };
    for (const p of how === 'veterano' ? [b, a] : [a, b]) await meet(p);
    await room.shot(`${name}-espera`);
    check(
      [a, b].every((p) => p.challenge?.seat === FIRST.seat),
      `los dos esperan ante ${FIRST.who}: ${JSON.stringify(a.challenge)}, ${JSON.stringify(b.challenge)}`,
    );
    if (how === 'veterano')
      check(b.challenge?.cleared === true && a.challenge?.cleared === undefined, 'el juego de B dice que ya ha ganado la Liga, y el de A no');
    if (!a.challenge || !b.challenge) return;

    await a.ask(how === 'perder' ? { op: 'foes', trainer: required(data.roles.defeat).trainer } : { op: 'foes', ...weakFoes() });
    if (how === 'solo') {
      await b.ask({ op: 'beside', challenge: a.challenge });
      await room.step(2);
      await room.drop(a);
      await room.step(900);
      await room.shot(`${name}-combate`);
      check(b.phase === 'busy' && (await b.ask({ op: 'where' })) === null, `A se va antes de empezar, y B pelea a solas su combate contra ${FIRST.who}`);
      return;
    }
    // Como en la app: el que decide empieza cuando el compañero está listo (`here`).
    // A ya lucha cuando le llega lo primero de B: aquí, lo que llega a un juego que aún no lucha se pierde (en la app, los
    // paquetes de B solo salen tras su `here`). B, desde su propio combate retenido, se prepara antes que un compañero que
    // viene del mapa, y sin esto empezarían con los jugadores cambiados.
    const lead = a.challenge;
    await a.ask({ op: 'together' });
    await room.step(120);
    await b.ask({ op: 'beside', challenge: lead });
    await room.step(60);
    if (how === 'corte') {
      await fight(room, name, { time: room.time + 900, who: a });
      check(b.outcome?.result === 'void', `A se va a mitad, y a B el combate juntos no le cuenta (${b.outcome?.result})`);
      await room.step(900);
      await room.shot(`${name}-a-solas`);
      check(b.phase === 'busy' && (await b.ask({ op: 'where' })) === null, `B vuelve a estar ante ${FIRST.who} y pelea a solas su combate`);
      return;
    }
    const done = await fight(room, name);
    await room.shot(`${name}-acabado`);
    check(done, 'el combate acaba en los dos juegos');
    const won = how !== 'perder';
    check(
      [a, b].every((p) => p.outcome?.result === (won ? 'won' : 'lost')),
      `los dos lo acaban igual: ${a.outcome?.result}, ${b.outcome?.result}`,
    );
    // Los guiones de los dos siguen: el diálogo de Mento y, al ganar, la puerta que se abre.
    for (let i = 0; i < 90; i++) {
      await room.press(i % 3 ? 'A' : 'B');
      if (i % 30 === 0) await room.shot(`${name}-despues-${String(i).padStart(3, '0')}`);
    }
    for (let i = 0; i < 20; i++) await room.press('B', 40);
    await room.step(300);
    await room.shot(`${name}-fin`);
    const after = await Promise.all([a.ask<Save>({ op: 'save' }), b.ask<Save>({ op: 'save' })]);
    const same = (x: Save, y: Save) => x.run === y.run && x.mons.map((m) => m.pid).join() === y.mons.map((m) => m.pid).join();
    check(same(before[0], after[0]) && same(before[1], after[1]), 'cada partida sigue siendo la suya, con sus Pokémon');
    console.log(`      dinero: ${before[0].money} → ${after[0].money}, ${before[1].money} → ${after[1].money}`);
    const marks = await Promise.all([a, b].map((p) => flag(p, FIRST.flag)));
    const now = await Promise.all([a, b].map((p) => p.ask<{ map: number; x: number; z: number } | null>({ op: 'where' })));
    console.log(`      A está en ${JSON.stringify(now[0])}; B, en ${JSON.stringify(now[1])}`);
    if (won) {
      check(
        marks.every((m) => m === 1),
        `los dos guiones marcan a ${FIRST.who} como vencido (${marks.join(', ')})`,
      );
      const doors = await Promise.all([a, b].map((p) => doorOf(p, FIRST.door)));
      check(
        doors.every((d) => d !== 0),
        `y abren la puerta de la salida (${doors.join(', ')})`,
      );
      check(
        [0, 1].every((i) => after[i].money > before[i].money),
        'los dos cobran',
      );
      check(
        now.every((w) => w?.map === FIRST.map),
        `los dos siguen en la sala de ${FIRST.who}, con la puerta abierta (en la captura)`,
      );
    } else {
      if (!FIRST.early)
        check(
          marks.every((m) => m === 0),
          `ninguno tiene a ${FIRST.who} como vencido`,
        );
      check(
        now.every((w) => w !== null && w.map !== FIRST.map),
        'cada guion lleva a los suyos a un Centro Pokémon',
      );
      check(
        after.every((s) => s.mons.every((m) => m.egg || m.hp === m.maxHp)),
        'y los cura, una sola vez cada uno',
      );
    }
    // En casa, debajo puede haber un mueble.
    for (const key of ['DOWN', 'LEFT']) await room.step(40, { keys: [key] }, { keys: [key] });
    await room.step(40);
    const moved = await Promise.all([a, b].map((p) => p.ask<{ x: number; z: number } | null>({ op: 'where' })));
    check(
      moved.every((m, i) => m !== null && (m.x !== now[i]?.x || m.z !== now[i]?.z)),
      'los dos pueden andar',
    );
  } finally {
    a.kill();
    b.kill();
  }
}

/** El segundo de la copia que se usa en los casos de reparto: a un punto del nivel 18, en el que evoluciona. */
const TOTODILE = { species: 158, almost: 3797, level: 18, evolved: 159 };
const [ITEM, IS_EGG, HP] = [6, 76, 163];
const EXP_SHARE_ITEM = 216;
/** Cuántas pulsaciones seguidas sin que cambie nada del combate: más de un minuto de juego es que se ha quedado atascado. */
const STUCK = 250;
/** Lo que ha ganado cada uno. */
const gained = (before: Save, after: Save) => after.mons.map((m, i) => m.exp - before.mons[i].exp);
/** Lo que ha ganado cada uno, sin los que no han ganado nada y de menos a más; y lo que cuenta el aviso del combate. */
const real = (before: Save, after: Save) =>
  gained(before, after)
    .filter((e) => e > 0)
    .sort((x, y) => x - y)
    .join();
/** Los rivales flojos por los que se cambian los dos de enfrente, para ganar seguro. */
const weakFoes = () => {
  const { trainer, second = trainer } = required(data.roles.single);
  return { trainer, second };
};
const told = (outcome: DuoOutcome | null) =>
  (outcome?.exp ?? [])
    .map((e) => e.exp)
    .sort((x, y) => x - y)
    .join();

/**
 * A solas, con la dificultad (#119): un solo juego, sin pareja. solo-hard y solo-harder: el entrenador pasa a ser un jefe
 * (en HG/SS, Pegaso; en Platino, Roco; en Diamante, el rival), que trae sus Pokémon de más. solo-niveles: el entrenador, 5 niveles por encima
 * del equipo. solo-normal: no se retiene nada.
 * solo-app: como solo-niveles, pero por el panel de amigos, sin sala ni pareja: la ventana pide los ajustes propios
 * (`solo-settings`) y el panel los pasa al motor y suelta el combate (#121).
 */
async function soloScenario(name: string): Promise<void> {
  const SAGE = required(data.roles.approaching);
  const walk = SAGE.walk ?? 'UP';
  console.log(`\n== ${name}`);
  const p = new Player('A', romA, savA, speed);
  const settings = {
    'solo-hard': { difficulty: 'Hard', bosses: null, trainers: null },
    'solo-harder': { difficulty: 'Harder', bosses: null, trainers: null },
    'solo-niveles': { difficulty: 'Normal', bosses: null, trainers: 5 },
    'solo-normal': { difficulty: 'Normal', bosses: null, trainers: null },
    'solo-app': { difficulty: 'Normal', bosses: null, trainers: 5 },
  }[name] as DuoSettings | undefined;
  if (!settings) return check(false, `no conozco el caso ${name}`);
  const viaApp = name === 'solo-app';
  const server = viaApp ? await startLocalServer() : null;
  const shot = (what: string) => (shotsDir ? p.ask({ op: 'shot', file: join(shotsDir, `${name}-${what}.png`) }) : null);
  try {
    console.log(await p.label);
    await p.boot();
    await prepare(p, name);
    await p.ask({ op: 'code' });
    await p.ask({ op: 'unbeat', trainers: [SAGE.trainer] });
    await p.ask({ op: 'travel', map: SAGE.map, x: SAGE.x, y: SAGE.y, facing: facingOf(walk) });
    await p.run(420);
    const before = await p.ask<Save>({ op: 'save' });
    const top = Math.max(...before.mons.filter((m) => !m.egg).map((m) => m.level));
    if (server) {
      const panel = async () => (await p.ask<{ panel: FriendPanelMsg | null }>({ op: 'panel' })).panel;
      await p.ask({ op: 'app', url: server.url, name: 'Ana' });
      await p.run(60);
      const factory = (await panel())?.solo;
      check(
        JSON.stringify(factory) === JSON.stringify({ difficulty: 'Normal', bosses: null, trainers: null }),
        `sin pareja, el panel ofrece los ajustes a solas de fábrica: ${JSON.stringify(factory)}`,
      );
      await p.ask({ op: 'click', request: { t: 'solo-settings', settings } });
      check(JSON.stringify((await panel())?.solo) === JSON.stringify(settings), 'y guarda lo que pide la ventana');
    } else {
      await p.ask({ op: 'expect', partner: false });
      await p.ask({ op: 'solo', settings });
    }
    await p.run(90);
    const inMap = async () => (await p.ask({ op: 'where' })) !== null;
    if (viaApp) {
      // El panel suelta el combate retenido en cuanto aparece: se mira el equipo del entrenador al empezar.
      for (let i = 0; i < 60 && (await inMap()); i++) {
        await p.run(i < 4 ? 16 : 6, [i < 4 ? walk : 'A']);
        await p.run(16);
      }
      await p.run(120);
      const team = await p.ask<number[][]>({ op: 'opponents' });
      check(team.length > 0 && team.every((m) => m[1] >= top + 5), `por el panel, el entrenador a nivel ${top + 5} o más: ${JSON.stringify(team)}`);
      await p.run(480);
      await shot('combate');
      return;
    }
    for (let i = 0; i < 60 && !p.challenge && (await inMap()); i++) {
      await p.run(i < 4 ? 16 : 6, [i < 4 ? walk : 'A']);
      await p.run(16);
    }
    if (name === 'solo-normal') {
      await p.run(300);
      await shot('combate');
      check(!p.challenge && !(await inMap()), 'con Normal y los niveles del juego, el combate empieza sin esperar');
      return;
    }
    check(p.challenge?.trainers[0] === SAGE.trainer, `sin pareja, el entrenador reta y espera: ${JSON.stringify(p.challenge)}`);
    if (!p.challenge) return;
    if (name !== 'solo-niveles') await p.ask({ op: 'foes', trainer: required(data.roles.boss).trainer });
    await p.ask({ op: 'alone' });
    await p.run(120);
    const team = await p.ask<number[][]>({ op: 'opponents' });
    if (name === 'solo-niveles') {
      check(team.length > 0 && team.every((m) => m[1] >= top + 5), `el entrenador, a nivel ${top + 5} o más: ${JSON.stringify(team)}`);
    } else {
      const expected = name === 'solo-hard' ? required(data.roles.boss).hard : required(data.roles.boss).harder;
      check(
        team.map((m) => m[0]).join() === expected.join() && team.every((m) => m[2]),
        `el jefe, en su lado, con ${expected.length} y sus movimientos: ${JSON.stringify(team)}`,
      );
    }
    await p.run(480);
    await shot('combate');
    check(p.phase === 'busy' && !(await inMap()), 'el combate del juego empieza, y mientras está ocupado');
  } finally {
    p.kill();
    await server?.close();
  }
}

type Place = { map: number; x: number } & ({ z: number } | { y: number });
/** Si el juego se lo ha llevado de ahí al perder: casi siempre a un Centro Pokémon, pero puede ser su casa, y que ya estuviera en ella. */
function sentBack(now: { map: number; x: number; z: number } | null, from: Place): boolean {
  return now !== null && (now.map !== from.map || now.x !== from.x || now.z !== ('z' in from ? from.z : from.y));
}

/** Si se mueve hacia algún lado: según dónde esté la partida, hacia abajo puede haber una pared. */
async function canWalk(p: Player): Promise<boolean> {
  const was = await p.ask<{ x: number; z: number } | null>({ op: 'where' });
  for (const key of ['DOWN', 'UP', 'LEFT', 'RIGHT'] as const) {
    await p.run(40, [key]);
    await p.run(40);
    const is = await p.ask<{ x: number; z: number } | null>({ op: 'where' });
    if (is && was && (is.x !== was.x || is.z !== was.z)) return true;
  }
  return false;
}

/** A solas, con el reparto del propio juego: el primer entrenador que te ve (en HG/SS, el sabio Nicolás), una y otra vez, con la opción de distintas maneras. */
async function sharing(name: string): Promise<void> {
  const SAGE = required(data.roles.approaching);
  const walk = SAGE.walk ?? 'UP';
  const facing = ['UP', 'DOWN', 'LEFT', 'RIGHT'].indexOf(walk);
  console.log(`\n== ${name}`);
  const p = new Player('A', romA, savA, speed);
  try {
    console.log(await p.label);
    await p.boot();
    await prepare(p, name);
    await p.ask({ op: 'code' });
    await p.ask({ op: 'fill' });
    await p.run(60);
    // Geodude de intercambio obedece a nivel 9. Se preparan ataque y velocidad en la copia
    // para no perder contra los rivales antes de comprobar las entregas.
    if (name === 'tope') {
      await p.ask({ op: 'exp', exp: 419 });
      const [attack, speedStat, firstMove, firstPP] = [165, 167, 54, 58];
      await p.ask({ op: 'set', slot: 0, what: attack, value: 100 });
      await p.ask({ op: 'set', slot: 0, what: speedStat, value: 100 });
      // Golpe Aéreo de primero para acabar antes de que lo duerman.
      await p.ask({ op: 'set', slot: 0, what: firstMove, value: 332 });
      await p.ask({ op: 'set', slot: 0, what: firstPP, value: 20 });
    }
    await p.ask({ op: 'set', slot: 3, what: IS_EGG, value: 1 });
    await p.ask({ op: 'set', slot: 4, what: HP, value: 0 });

    const stopped = async () => void (shotsDir && (await p.ask({ op: 'shot', file: join(shotsDir, `${name}-parado.png`) })));
    const battle = async (title: string, percent: number, onStart?: () => Promise<void>): Promise<{ exp: number[]; evs: number[] }> => {
      const can = await p.ask({ op: 'share', percent });
      if (can !== true) check(false, `${title}: ${String(can)}`);
      await p.ask({ op: 'travel', map: SAGE.map, x: SAGE.x, y: SAGE.y, facing });
      // Ya lejos: delante de él, lo vería y empezaría el reto a la vez que el viaje.
      await p.ask({ op: 'unbeat', trainers: [SAGE.trainer] });
      await p.run(420);
      const before = await p.ask<Save>({ op: 'save' });
      const inMap = async () => (await p.ask({ op: 'where' })) !== null;
      for (let i = 0; i < 60 && (await inMap()); i++) {
        await p.run(i < 4 ? 16 : 6, [i < 4 ? walk : 'A']);
        await p.run(20);
      }
      if (await inMap()) {
        await stopped();
        throw new Error(`El combate de reparto no ha empezado: ${title}`);
      }
      await p.run(60);
      await onStart?.();
      // A ataca y, tras cada baja, B cancela la pregunta de cambio: con A se entra en el equipo y no se sale.
      // Con el reparto cobra todo el equipo, y cada uno tiene su mensaje.
      const button = battleButton(130);
      let seen = '';
      let still = 0;
      let read = false;
      for (let i = 0; i < 1800 && still < STUCK && !(await inMap()); i++) {
        const now = await p.ask<{ foes?: BattleSide[] }>({ op: 'battle' });
        read ||= now.foes?.[0] !== undefined;
        await p.run(5, [now.foes?.[0] ? button(now.foes[0].mons.map((m) => m.hp)) : 'B']);
        await p.run(12);
        const state = JSON.stringify(now);
        still = state === seen ? still + 1 : 0;
        seen = state;
        if (shotsDir && i % 36 === 0) await p.ask({ op: 'shot', file: join(shotsDir, name + '-' + title.replace(/\W+/g, '-') + '-' + i + '.png') });
      }
      if (!(await inMap())) {
        await stopped();
        throw new Error(`El combate de reparto no terminó: ${title}${read ? '' : ' (BATTLE no ha leído nunca al rival)'}`);
      }
      for (let i = 0; i < 30; i++) {
        await p.run(6, ['B']);
        await p.run(30);
      }
      const after = await p.ask<Save>({ op: 'save' });
      const exp = gained(before, after);
      const evs = after.mons.map((m, i) => m.evs - before.mons[i].evs);
      console.log(`      ${title}: experiencia ${exp.join(', ')} · esfuerzo ${evs.join(', ')} · niveles ${after.mons.map((m) => m.level).join(', ')}`);
      if (name !== 'tope') check(exp[0] > 0 && exp[3] === 0 && exp[4] === 0, `${title}: gana quien lucha, y nada el huevo ni el debilitado`);
      return { exp, evs };
    };
    if (name === 'tope') {
      await p.ask({ op: 'exp', slot: 1, exp: 9 });
      console.log(await p.ask({ op: 'cap', level: 3 }));
      const got = await battle('tope', 100);
      check(got.exp[0] === 0 && got.evs[0] === 0, 'por encima, sin experiencia ni esfuerzo');
      check(got.exp[1] === 48 && got.evs[1] === 1, 'Totodile llega justo al nivel 3 y gana esfuerzo');
      // Sin reparto, el combatiente está a un punto del nivel 10. El siguiente rival ya no da EVs.
      await p.ask({ op: 'exp', exp: 559 });
      await p.ask({ op: 'cap', level: 10 });
      const direct = await battle('normal', 0);
      check(direct.exp[0] === 1 && direct.evs[0] === 1, 'el combatiente se detiene a mitad del combate');
      await reopen(p, romA, await p.ask<Save>({ op: 'save' }));
      return;
    }
    /** Los que no luchan y pueden cobrar. */
    const bench = (all: number[]) => [all[1], all[2], all[5]];
    const each = (got: { exp: number[]; evs: number[] }, percent: number, what: string) =>
      // Cada rival se redondea por su lado: hasta un par de puntos por cada uno.
      check(
        bench(got.exp).every((e) => Math.abs(e - (got.exp[0] * percent) / 100) <= 6 && (percent > 0 ? e > 0 : e === 0)) &&
          bench(got.evs).every((e) => e === (percent ? got.evs[0] : 0)),
        what,
      );

    each(await battle('apagado', 0), 0, 'apagado, los demás no ganan nada');
    const full = await battle('cien', 100);
    each(full, 100, 'al 100 %, todos ganan lo mismo que el que lucha');
    // En los dos siguientes, el último lleva Repartir Experiencia.
    await p.ask({ op: 'set', slot: 5, what: ITEM, value: EXP_SHARE_ITEM });
    const held = (await battle('con el objeto', 0)).exp;
    check(held[5] === held[0] && Math.abs(held[0] * 2 - full.exp[0]) <= 6 && held[1] === 0, 'apagado, el objeto se lleva la mitad, como siempre');
    const half = await battle('cincuenta', 50);
    each(half, 50, 'al 50 %, en otro combate, la mitad');
    check(half.exp[0] === full.exp[0], 'encendido, el objeto no le quita nada al que lucha');
    await p.ask({ op: 'set', slot: 5, what: ITEM, value: 0 });
    each(await battle('a mitad', 0, async () => void (await p.ask({ op: 'share', percent: 100 }))), 100, 'encendido con el combate en marcha, también');
    each(
      await battle('estado', 100, async () => {
        check(await p.ask<boolean>({ op: 'state', load: false }), 'se guarda un estado con el código puesto');
        await p.ask({ op: 'share', percent: 0 });
        await p.run(60);
        check(await p.ask<boolean>({ op: 'state', load: true }), 'y se carga con la opción apagada');
      }),
      0,
      'el estado obedece a la opción de ahora',
    );
    check(await canWalk(p), 'se puede seguir andando');
  } finally {
    p.kill();
  }
}

/**
 * Juega el combate por los dos, por el panel y la sala. Aquí los paquetes no pasan por la herramienta: se prueba todo, y los que
 * cuentan para saber si avanza son los de cada panel.
 */
async function fightThroughTheRoom(room: Room, name: string, lose = false): Promise<boolean> {
  // Cuando cae uno, «Elige un Pokémon» espera a otro: como en `fight`, si nada avanza se quita el aviso, se prueba con un hueco y
  // se toca «Cambiar». Pasa también en los que se ganan: los golpes son al azar.
  const slots: Point[] = [
    [64, 24],
    [190, 30],
    [64, 60],
    [190, 68],
    [64, 97],
    [190, 105],
  ];
  const players = [room.a, room.b];
  const packetsOf = async (p: Player) => (await p.ask<{ packets: number }>({ op: 'panel' })).packets;
  const dog = new Watchdog(room, name, packetsOf);
  let last = { packets: '', time: room.time };
  let tries = 0;
  const buttons = data.buttons && buttonsOf(room);
  let done = false;
  for (let i = 0; i < 260 && !done; i++) {
    if (buttons) {
      for (let n = 0; n < 16; n++) {
        const [keysA, keysB] = await buttons(n);
        await room.step(4, keysA, keysB);
        await room.step(20);
      }
    } else
      for (const p of [
        [64, 45],
        [64, 45],
        [190, 45],
        [64, 45],
        [64, 110],
        [190, 110],
      ] as Point[])
        await room.tap(p);
    const packets = String(await Promise.all(players.map(packetsOf)));
    if (packets !== last.packets) last = { packets, time: room.time };
    if (!buttons && (lose || room.time - last.time > 400))
      for (const p of [[236, 180], [236, 180], slots[tries++ % slots.length], [128, 110]] as Point[]) await room.tap(p, p, 40);
    if (!buttons) await room.press('B', 30);
    done = players.every((p) => p.phase === 'idle');
    if (i % 10 === 0) await room.shot(`${name}-${String(i).padStart(3, '0')}`);
    if (!done) await dog.look();
  }
  check(done, 'el combate acaba en los dos juegos');
  return done;
}

/** Los niveles originales, donde haya dificultad: con la igualación de fábrica, el contrario sube y el guion automático tarda. */
async function originalLevels(
  b: Player,
  settingsOfA: () => Promise<DuoSettings | undefined>,
  until: (ok: () => Promise<boolean>) => Promise<boolean>,
): Promise<void> {
  if ('ausente' in data.roles.boss) return;
  await b.ask({ op: 'click', request: { t: 'duo-settings', settings: { difficulty: 'Normal', bosses: null, trainers: null } } });
  check(await until(async () => (await settingsOfA())?.trainers === null), 'los dos juegan con los niveles originales');
}

/**
 * `sala-liga`: los dos ante Mento, por el panel y la sala de verdad (ADR 0057). A llega primero y decide. B, que aún tiene a
 * Mento por delante, no ve una pregunta sino el aviso «Ana te espera ante Mento», y al hablar con él entra solo, desde su
 * propio combate retenido. `sala-liga-veterano`: A ya ha ganado la Liga y llega primero, así que decide B y A entra a su lado.
 * `sala-liga-espera`: como `sala-liga`, pero B tarda más del minuto de siempre en llegar, y A le sigue esperando.
 * `sala-liga-desde-aqui`: B se une desde donde está con «Unirme desde aquí»: experiencia y premio, pero su Mento sigue sin
 * vencer. `sala-liga-fuera`: B está fuera de la Liga, le llega la pregunta de siempre y se une; con `-perder`, A pierde contra
 * Rojo y cada uno vuelve a su Centro Pokémon. Para ganar seguro, los rivales del que decide se cambian por el Joven Chano.
 */
async function leagueThroughTheRoom(name: string): Promise<void> {
  const FIRST = required(data.roles.league);
  console.log(`\n== ${name}`);
  const mode = name.slice('sala-liga-'.length);
  const veteran = mode === 'veterano';
  const outside = mode.startsWith('fuera');
  const lose = mode === 'fuera-perder';
  /** B se une desde el mapa, sin su propio combate retenido: su Liga no avanza. */
  const fromMap = outside || mode === 'desde-aqui';
  const server = await startLocalServer();
  const [a, b] = [new Player('A', romA, savA, speed), new Player('B', romB, savB, speed)];
  try {
    await Promise.all([a.label, b.label]);
    await Promise.all([a.boot(), b.boot()]);
    await Promise.all([a, b].map((p) => prepare(p, name)));
    for (const p of [a, b]) await p.ask({ op: 'code' }); // `foes` las necesita antes de que el motor cambie el juego
    await b.ask({ op: 'rename', money: 77777 });
    if (data.buttons) await b.ask({ op: 'repid' }); // el guion automático mira cuál está en pie por su PID
    if (veteran) {
      await a.ask({ op: 'flag', id: data.clear, value: true });
    }
    // Donde habla solo al llegar delante, quien se une desde el mapa se queda más atrás: al volver, sus pulsaciones lo retarían.
    for (const p of outside ? [a] : [a, b])
      await p.ask({ op: 'travel', map: FIRST.map, x: FIRST.x, y: FIRST.y + (FIRST.early && fromMap && p === b ? 4 : 0), height: FIRST.height, facing: 0 });
    const startB = await b.ask<{ map: number; x: number; z: number }>({ op: 'where' });
    await Promise.all([a.ask({ op: 'app', url: server.url, name: 'Ana' }), b.ask({ op: 'app', url: server.url, name: 'Samuel' })]);
    await Promise.all([a.ask({ op: 'enter', code: 'PRUEBA' }), b.ask({ op: 'enter', code: 'PRUEBA' })]);
    const room = new Room(a, b);
    const panel = async (p: Player) => p.ask<{ panel: FriendPanelMsg | null; news: string[]; busiest: number }>({ op: 'panel' });
    const until = async (ok: () => Promise<boolean>, who: Player | null = null): Promise<boolean> => {
      for (let i = 0; i < 400; i++) {
        if (await ok()) return true;
        await room.step(6, { keys: who === a ? ['A'] : [] }, { keys: who === b ? ['A'] : [] });
        await room.step(10);
      }
      return false;
    };
    const friend = async (p: Player) => (await panel(p)).panel?.friends[0];
    check(
      await until(async () => (await friend(a))?.duo?.state === 'none' && (await friend(b))?.duo?.state === 'none'),
      'los dos se ven en la sala y pueden emparejarse',
    );
    const before = await Promise.all([a.ask<Save>({ op: 'save' }), b.ask<Save>({ op: 'save' })]);
    await a.ask({ op: 'click', request: { t: 'duo-ask', id: (await friend(a))!.id } });
    check(await until(async () => (await panel(b)).panel?.duo?.asked?.name === 'Ana'), 'a B le llega la petición');
    await b.ask({ op: 'click', request: { t: 'duo-answer', yes: true } });
    check(await until(async () => (await friend(a))?.duo?.state === 'partner' && (await friend(b))?.duo?.state === 'partner'), 'ya son pareja');
    await originalLevels(b, async () => (await panel(a)).panel?.duo?.partner?.settings, until);
    await room.step(300);
    // Quién es el compañero retenido: su buzón lo dice (`BOX.scripted`).

    check(await until(async () => a.challenge?.seat === FIRST.seat, a), `A habla con ${FIRST.who} y su combate espera: ${JSON.stringify(a.challenge)}`);
    const rival = a.challenge?.names[0] ?? FIRST.who; // en inglés tiene otro nombre
    if (lose) await a.ask({ op: 'foes', trainer: required(data.roles.defeat).trainer });
    else if (!veteran) await a.ask({ op: 'foes', ...weakFoes() });
    if (outside) {
      check(await until(async () => (await panel(b)).panel?.duo?.battle?.state === 'asked'), 'B está fuera de la Liga: se le pregunta si se une, como siempre');
      await room.shot(`${name}-pregunta`);
      await b.ask({ op: 'click', request: { t: 'battle-answer', yes: true, always: false } });
    } else {
      // B aún tiene a Mento por delante: no se le pregunta (un diálogo le pararía las teclas), se le avisa en el panel.
      const awaits = async () => (await panel(b)).panel?.duo?.awaits;
      check(
        await until(async () => (await awaits())?.names[0] === rival),
        `a B le sale en el panel que A le espera ante ${rival}: ${JSON.stringify(await awaits())}`,
      );
      check((await panel(b)).panel?.duo?.battle?.state !== 'asked', 'sin el diálogo de siempre');
      const waiting = (await panel(a)).panel?.duo?.battle;
      if (!veteran) check(waiting?.state === 'waiting' && waiting.later === true, 'y A espera, sabiendo que B viene por la Liga');
      if (mode === 'espera') {
        const end = Date.now() + 65_000; // más que el minuto de la invitación de siempre
        while (Date.now() < end) await room.step(20);
        await room.shot(`${name}-sigue-esperando`);
        check(a.phase === 'challenged' && (await awaits()) !== undefined, `pasado más de un minuto, A sigue esperando a B (${a.phase})`);
      }
      if (mode === 'desde-aqui') {
        check((await awaits())?.join === true, 'B puede unirse ya desde donde está');
        await b.ask({ op: 'click', request: { t: 'battle-join-now' } });
      } else {
        if (veteran) await b.ask({ op: 'next-foes', ...weakFoes() });
        check(await until(async () => b.challenge !== null || b.phase !== 'idle', b), `B habla con ${FIRST.who}: ${JSON.stringify(b.challenge)} (${b.phase})`);
      }
    }
    check(await until(async () => a.phase === 'fighting' && b.phase === 'fighting'), 'el combate empieza en los dos');
    const beside = await Promise.all([scripted(a), scripted(b)]);
    if (fromMap) check(beside[0] === 0 && beside[1] === 0, `decide A, y B se une desde el mapa, sin su guion (${beside.join(', ')})`);
    else
      check(
        veteran ? beside[0] === 1 && beside[1] === 0 : beside[0] === 0 && beside[1] === 1,
        `${veteran ? 'A, que ya ha ganado la Liga, entra a su lado y decide B' : 'decide A, y B entra desde su propio combate'} (${beside.join(', ')})`,
      );
    if (!(await fightThroughTheRoom(room, name, lose))) return;
    for (let i = 0; i < 60; i++) await room.press(i % 3 ? 'A' : 'B');
    for (let i = 0; i < 20; i++) await room.press('B', 40);
    await room.step(600);
    await room.shot(`${name}-fin`);
    const [pa, pb] = await Promise.all([panel(a), panel(b)]);
    for (const [p, { news, busiest }] of [
      ['A', pa],
      ['B', pb],
    ] as const)
      console.log(`      ${p}: «${news.join('» «')}» · ${busiest} mensajes en el segundo de más`);
    check(
      [pa, pb].every(({ busiest }) => busiest <= 40),
      'nadie pasa del límite del servidor',
    );
    const after = await Promise.all([a.ask<Save>({ op: 'save' }), b.ask<Save>({ op: 'save' })]);
    check(
      [0, 1].every((i) => after[i].run === before[i].run && after[i].mons.length === before[i].mons.length),
      'cada partida sigue siendo la suya',
    );
    const marks = await Promise.all([a, b].map(async (p) => [await flag(p, FIRST.flag), await doorOf(p, FIRST.door)]));
    const now = await Promise.all([a, b].map((p) => p.ask<{ map: number; x: number; z: number } | null>({ op: 'where' })));
    console.log(`      A está en ${JSON.stringify(now[0])}; B, en ${JSON.stringify(now[1])} (empezó en ${JSON.stringify(startB)})`);
    if (lose) {
      check(
        [pa, pb].every(({ news }) => news.some((n) => n.includes('Habéis perdido'))),
        'los dos paneles cuentan la derrota',
      );
      check(
        now[0]?.map !== FIRST.map && now[1] !== null && (now[1].map !== startB.map || now[1].x !== startB.x || now[1].z !== startB.z),
        'cada uno vuelve a su Centro Pokémon: A, por su guion; B, desde donde estaba',
      );
      check(
        after.every((s) => s.mons.every((m) => m.egg || m.hp === m.maxHp)),
        'y los cura',
      );
      if (!FIRST.early) check(marks[0][0] === 0, `A no tiene a ${FIRST.who} como vencido`);
    } else {
      check(
        [pa, pb].every(({ news }) => news.some((n) => n.includes(`Habéis vencido a ${rival}`))),
        'los dos paneles cuentan la victoria',
      );
      check(
        [0, 1].every((i) => after[i].money > before[i].money),
        'los dos cobran',
      );
      check(
        gained(before[1], after[1]).some((e) => e > 0),
        `B gana experiencia (${gained(before[1], after[1]).join(', ')})`,
      );
      check(marks[0][0] === 1 && marks[0][1] !== 0, `el guion de A marca a ${FIRST.who} y abre la puerta (${JSON.stringify(marks[0])})`);
      if (fromMap)
        check(marks[1][0] === 0 && !marks[1][1], `la Liga de B no avanza: su ${FIRST.who} sigue sin vencer y la puerta cerrada (${JSON.stringify(marks[1])})`);
      else check(marks[1][0] === 1 && marks[1][1] !== 0, `el guion de B también (${JSON.stringify(marks[1])})`);
      if (fromMap) check(now[1]?.map === (outside ? startB.map : FIRST.map), 'B sigue donde estaba');
    }
  } finally {
    a.kill();
    b.kill();
    await server.close();
  }
}

/**
 * El último de la Liga. Cintia, en Platino y Diamante, reta al entrar en su sala, a la que se llega desde el ascensor; tras vencerla, un
 * pasillo lleva al Salón (187). Lance está en la suya (mapa 305, de pret): al entrar por abajo, la escena de la sala lleva al
 * jugador 6 casillas al norte, y al pisar la fila 10 (x de 5 a 7) Lance le reta. Al vencerle, su guion lleva al Salón de la Fama (306), y el del
 * Salón acaba en `HOFCredits`: `Task_GameClear` pone `FLAG_GAME_CLEAR`, guarda la partida, pasa los créditos y reinicia la
 * consola. Tras el reinicio, «Continuar» lleva a la habitación del jugador (`Location_SetToPlayerRoom`).
 */

/**
 * `sala-liga-campeon` (#96): los dos ganan juntos al Campeón por el panel y la sala, viéndose en el mapa como en la app, y cada
 * juego sigue solo: el Salón de la Fama, el guardado, los créditos y el reinicio. Se comprueba que la partida que queda
 * guardada tiene la Liga ganada, su equipo y ningún personaje ajeno (abriéndola en otro proceso, sin la app), y que tras
 * el reinicio la pareja, la historia compartida y los amigos en el mapa siguen. Para ganar seguro, los rivales del que
 * decide se cambian por el Joven Chano.
 */
async function championThroughTheRoom(name: string): Promise<void> {
  const later = data.roles.laterChampion;
  if (name.endsWith('-otra') && !later) throw new UnavailableTest('El último de la Liga es siempre el mismo');
  const CHAMPION = required(name.endsWith('-otra') ? later! : data.roles.champion);
  const HALL_OF_FAME = CHAMPION.hall;
  console.log(`\n== ${name}`);
  const server = await startLocalServer();
  const [a, b] = [new Player('A', romA, savA, speed), new Player('B', romB, savB, speed)];
  const checkers: Player[] = [];
  const work = mkdtempSync(join(tmpdir(), 'sslink-campeon-'));
  try {
    await Promise.all([a.label, b.label]);
    await Promise.all([a.boot(), b.boot()]);
    await Promise.all([a, b].map((p) => prepare(p, name)));
    for (const p of [a, b]) await p.ask({ op: 'code' });
    await b.ask({ op: 'rename', money: 77777 });
    if (data.buttons) await b.ask({ op: 'repid' }); // el guion automático mira cuál está en pie por su PID
    for (const p of [a, b]) {
      if (CHAMPION.cleared) await p.ask({ op: 'flag', id: data.clear, value: true });
      for (const id of CHAMPION.flags ?? []) await p.ask({ op: 'flag', id, value: true });
      for (const [id, value] of CHAMPION.variables ?? []) await p.ask({ op: 'variable', id, value });
      await p.ask({ op: 'travel', map: CHAMPION.map, x: CHAMPION.x, y: CHAMPION.y, height: CHAMPION.height, facing: 0 });
    }
    await Promise.all([a.ask({ op: 'app', url: server.url, name: 'Ana', onMap: true }), b.ask({ op: 'app', url: server.url, name: 'Samuel', onMap: true })]);
    await Promise.all([a.ask({ op: 'enter', code: 'PRUEBA' }), b.ask({ op: 'enter', code: 'PRUEBA' })]);
    const room = new Room(a, b);
    const panel = async (p: Player) => p.ask<{ panel: FriendPanelMsg | null; news: string[]; busiest: number }>({ op: 'panel' });
    const friend = async (p: Player) => (await panel(p)).panel?.friends[0];
    const until = async (ok: () => Promise<boolean>, keys: [string[], string[]] = [[], []], tries = 400): Promise<boolean> => {
      for (let i = 0; i < tries; i++) {
        if (await ok()) return true;
        await room.step(6, { keys: keys[0] }, { keys: keys[1] });
        await room.step(10);
      }
      return false;
    };
    type Friends = { id: number; x: number; z: number }[] | null;
    const friends = (p: Player) => p.ask<Friends>({ op: 'friends' });
    check(
      await until(async () => (await friend(a))?.duo?.state === 'none' && (await friend(b))?.duo?.state === 'none'),
      'los dos se ven en la sala y pueden emparejarse',
    );
    const before = await Promise.all([a.ask<Save>({ op: 'save' }), b.ask<Save>({ op: 'save' })]);
    await a.ask({ op: 'click', request: { t: 'duo-ask', id: (await friend(a))!.id } });
    check(await until(async () => (await panel(b)).panel?.duo?.asked?.name === 'Ana'), 'a B le llega la petición');
    await b.ask({ op: 'click', request: { t: 'duo-answer', yes: true } });
    check(await until(async () => (await friend(a))?.duo?.state === 'partner' && (await friend(b))?.duo?.state === 'partner'), 'ya son pareja');
    await originalLevels(b, async () => (await panel(a)).panel?.duo?.partner?.settings, until);
    await room.step(300);
    check(
      await until(async () => ((await friends(a))?.length ?? 0) > 0 && ((await friends(b))?.length ?? 0) > 0),
      `cada uno ve al otro en la sala de ${CHAMPION.who}`,
    );
    await room.shot(`${name}-sala`);

    // A sube hasta el Campeón y su combate espera; luego B, que entra a su lado desde su propio combate retenido.
    const rivals: string[] = [];
    check(
      await until(async () => a.challenge?.seat === CHAMPION.seat, [['UP', 'A'], []]),
      `A llega a ${CHAMPION.who} y su combate espera: ${JSON.stringify(a.challenge)}`,
    );
    if (!a.challenge) return;
    rivals.push(a.challenge.names[0]);
    await a.ask({ op: 'foes', ...weakFoes() });
    check(
      await until(async () => b.challenge !== null || b.phase !== 'idle', [[], ['UP', 'A']]),
      `B llega a ${CHAMPION.who}: ${JSON.stringify(b.challenge)} (${b.phase})`,
    );
    check(await until(async () => a.phase === 'fighting' && b.phase === 'fighting'), 'el combate empieza en los dos');
    const beside = await Promise.all([scripted(a), scripted(b)]);
    check(beside[0] === 0 && beside[1] === 1, `decide A, y B entra desde su propio combate (${beside.join(', ')})`);
    if (!(await fightThroughTheRoom(room, name))) return;
    // Los que retan después, sin salir de la sala: los dos guiones siguen a la vez, y decide el que llega antes.
    for (const { seat, who } of CHAMPION.next ?? []) {
      for (const p of [a, b]) await p.ask({ op: 'next-foes', ...weakFoes() });
      check(
        await until(async () => a.phase === 'fighting' && b.phase === 'fighting', [['A'], ['A']], 1500),
        `los dos llegan a ${who} (${seat}) y el combate empieza`,
      );
      await room.shot(`${name}-${seat}`);
      const second = await Promise.all([scripted(a), scripted(b)]);
      check(second[0] + second[1] === 1, `decide ${second[0] ? 'B' : 'A'}, y el otro entra desde su propio combate (${second.join(', ')})`);
      if (!(await fightThroughTheRoom(room, `${name}-${seat}`))) return;
      rivals.push(who);
    }
    const cleared = await Promise.all([a, b].map((p) => flag(p, data.clear)));
    check(
      cleared.every((c) => c === (CHAMPION.cleared ? 1 : 0)),
      CHAMPION.cleared ? 'los dos habían ganado ya la Liga' : 'ninguno había ganado la Liga',
    );

    if (CHAMPION.stops) {
      for (let i = 0; i < 30; i++) await room.press('A', 40);
      await room.shot(`${name}-despues`);
      const news = await Promise.all([a, b].map(async (p) => (await panel(p)).news));
      check(
        news.every((n) => rivals.every((rival) => n.some((x) => x.includes(`Habéis vencido a ${rival}`)))),
        'los dos paneles cuentan la victoria',
      );
      const after = await Promise.all([a, b].map((p) => p.ask<Save>({ op: 'save' })));
      check(
        [0, 1].every((i) => after[i].run === before[i].run && after[i].money > before[i].money),
        'cada partida es la suya, y los dos cobran',
      );
      return console.log(`      Hasta aquí: ${CHAMPION.stops}`);
    }

    // Cada guion sigue solo: la escena, el Salón, el guardado, los créditos y el reinicio. Se pulsa A de vez en cuando, que
    // también vale en la pantalla del título y en «Continuar».
    const players = [a, b];
    const track = players.map(() => ({ hall: false, seenInHall: 0, saved: false, reset: false, back: false, map: 0, sav: '' }));
    const first = await Promise.all(players.map((p) => p.ask<number>({ op: 'saved' })));
    for (let i = 0; i < 2000 && !track.every((t) => t.back); i++) {
      await room.press('A', 40);
      for (const [n, p] of players.entries()) {
        const t = track[n];
        const at = await p.ask<{ map: number } | null>({ op: 'where' });
        const inHall = HALL_OF_FAME !== undefined && at?.map === HALL_OF_FAME;
        if (inHall && !t.hall) {
          t.hall = true;
          await room.shot(`${name}-salon`);
        }
        if (inHall) t.seenInHall = Math.max(t.seenInHall, (await friends(p))?.length ?? 0);
        if (!t.saved && (await p.ask<number>({ op: 'saved' })) !== first[n]) {
          t.saved = true;
          console.log(`      ${p.name}: la partida se guarda (vuelta ${i})`);
        }
        if (t.saved && !at) t.reset = true; // sin mapa: los créditos, el título…
        if (t.reset && at && !inHall && !t.back) {
          t.back = true;
          t.map = at.map;
          t.sav = join(work, `${p.name}.sav`);
          await p.ask({ op: 'sav', file: t.sav }); // lo que dejó guardado el Salón: después nadie guarda
          console.log(`      ${p.name}: vuelve al juego tras el reinicio, en el mapa ${at.map} (vuelta ${i})`);
          await room.shot(`${name}-vuelta`);
        }
      }
      if (i % 100 === 0) await room.shot(`${name}-despues-${String(i).padStart(4, '0')}`);
    }
    for (const [n, p] of players.entries()) {
      const t = track[n];
      if (HALL_OF_FAME !== undefined) check(t.hall, `${p.name} llega al Salón de la Fama (viendo ${t.seenInHall} de los nuestros)`);
      check(t.saved, `${p.name}: el Salón guarda la partida`);
      check(t.back, `${p.name}: tras los créditos, el juego se reinicia y se vuelve a jugar`);
    }
    if (!track.every((t) => t.back)) return;
    for (let i = 0; i < 6; i++) await room.press('B', 30);

    // La partida guardada, abierta sin la app, en otro proceso: con la Liga ganada, su equipo y ningún personaje ajeno.
    for (const [n, p] of players.entries()) {
      const c = new Player(`${p.name}-guardada`, [romA, romB][n], track[n].sav, 1);
      checkers.push(c);
      await c.label;
      await c.boot();
      await c.ask({ op: 'run', frames: 120, engine: false });
      const at = await c.ask<{ map: number } | null>({ op: 'where' });
      const there = await friends(c);
      const saved = await c.ask<Save>({ op: 'save' });
      console.log(`      ${p.name}, su partida guardada: mapa ${at?.map}, ${saved.run}, ${saved.mons.length} Pokémon`);
      check(at !== null && at.map === track[n].map, `${p.name}: la partida guardada se abre bien, donde el juego tras el reinicio`);
      check(there !== null && there.length === 0, `${p.name}: en ella no hay ningún personaje ajeno (${JSON.stringify(there)})`);
      check(
        saved.run === before[n].run && saved.mons.map((m) => m.pid).join() === before[n].mons.map((m) => m.pid).join(),
        `${p.name}: con su ficha y su equipo`,
      );
      check((await flag(c, data.clear)) === 1, `${p.name}: con la Liga ganada (FLAG_GAME_CLEAR)`);
      if (shotsDir) await c.ask({ op: 'shot', file: join(shotsDir, `${name}-guardada-${p.name}.png`) });
      c.kill();
    }

    // Con la app en marcha: la pareja, la historia compartida y los amigos en el mapa siguen tras el reinicio.
    check(
      await until(async () => (await friend(a))?.duo?.state === 'partner' && (await friend(b))?.duo?.state === 'partner'),
      'tras el reinicio, siguen siendo pareja',
    );
    const runs = await Promise.all(players.map((p) => p.ask<string | null>({ op: 'story' })));
    check(
      runs.every((r, i) => r === before[i].run),
      `la historia compartida vuelve a ver cada partida (${runs.join(', ')})`,
    );
    check(
      await until(async () => ((await friends(a))?.length ?? 0) > 0 && ((await friends(b))?.length ?? 0) > 0),
      'y cada uno vuelve a ver al otro en el mapa',
    );
    const able = await Promise.all(players.map((p) => p.ask<true | string>({ op: 'available' })));
    check(
      able.every((x) => x === true),
      `los combates en pareja siguen disponibles (${able.join(', ')})`,
    );
    const [pa, pb] = await Promise.all([panel(a), panel(b)]);
    for (const [p, { news, busiest }] of [
      ['A', pa],
      ['B', pb],
    ] as const)
      console.log(`      ${p}: «${news.join('» «')}» · ${busiest} mensajes en el segundo de más`);
    check(
      [pa, pb].every(({ news }) => rivals.every((rival) => news.some((n) => n.includes(`Habéis vencido a ${rival}`)))),
      'los dos paneles cuentan la victoria',
    );
    check(
      [pa, pb].every(({ busiest }) => busiest <= 40),
      'nadie pasa del límite del servidor',
    );
    await room.shot(`${name}-fin`);
  } finally {
    a.kill();
    b.kill();
    checkers.forEach((c) => c.kill());
    await server.close();
    rmSync(work, { recursive: true, force: true });
  }
}

/** La cadena entera, como en la app: la pareja, la pregunta, el combate por la sala y lo que cuenta el panel al acabar. */
async function throughTheRoom(name: string): Promise<void> {
  const SAGE = required(data.roles.approaching);
  const walk = SAGE.walk ?? 'UP';
  console.log(`\n== ${name}`);
  const server = await startLocalServer();
  const [a, b] = [new Player('A', romA, savA, speed), new Player('B', romB, savB, speed)];
  try {
    await Promise.all([a.label, b.label]);
    await Promise.all([a.boot(), b.boot()]);
    await Promise.all([a, b].map((p) => prepare(p, name)));
    await Promise.all([
      a.ask({ op: 'unbeat', trainers: [SAGE.trainer] }),
      b.ask({ op: 'unbeat', trainers: [SAGE.trainer] }),
      b.ask({ op: 'rename', money: 77777 }),
    ]);
    // B lucha con su primer movimiento: con PP (58), que en la copia puede estar gastado.
    if (name.startsWith('sala-salvaje')) await b.ask({ op: 'set', slot: 0, what: 58, value: 20 });
    if (!name.startsWith('sala-salvaje')) await a.ask({ op: 'travel', map: SAGE.map, x: SAGE.x, y: SAGE.y, facing: facingOf(walk) });
    if (name === 'sala-salvaje-lejos') await b.ask({ op: 'travel', map: SAGE.map, x: SAGE.x, y: SAGE.y, facing: 0 });
    await Promise.all([a.ask({ op: 'app', url: server.url, name: 'Ana' }), b.ask({ op: 'app', url: server.url, name: 'Samuel' })]);
    await Promise.all([a.ask({ op: 'enter', code: 'PRUEBA' }), b.ask({ op: 'enter', code: 'PRUEBA' })]);
    const room = new Room(a, b);
    const panel = async (p: Player) => p.ask<{ panel: FriendPanelMsg | null; news: string[]; busiest: number }>({ op: 'panel' });
    /** Deja pasar el tiempo hasta que se cumpla algo. */
    const until = async (ok: () => Promise<boolean>, keys: string[] = []): Promise<boolean> => {
      for (let i = 0; i < 400; i++) {
        if (await ok()) return true;
        await room.step(6, { keys }, {});
        await room.step(10);
      }
      return false;
    };
    const friend = async (p: Player) => (await panel(p)).panel?.friends[0];
    check(
      await until(async () => (await friend(a))?.duo?.state === 'none' && (await friend(b))?.duo?.state === 'none'),
      'los dos se ven en la sala y pueden emparejarse',
    );
    const before = await Promise.all([a.ask<Save>({ op: 'save' }), b.ask<Save>({ op: 'save' })]);
    await a.ask({ op: 'click', request: { t: 'duo-ask', id: (await friend(a))!.id } });
    check(await until(async () => (await panel(b)).panel?.duo?.asked?.name === 'Ana'), 'a B le llega la petición');
    await b.ask({ op: 'click', request: { t: 'duo-answer', yes: true } });
    check(await until(async () => (await friend(a))?.duo?.state === 'partner' && (await friend(b))?.duo?.state === 'partner'), 'ya son pareja');
    // Esta prueba de victoria usa los niveles originales. Con la igualación de fábrica,
    // los Bellsprout suben hasta poder derrotar al equipo del guion automático.
    const options = async (p: Player) => (await panel(p)).panel?.duo?.partner?.settings;
    if ('ausente' in data.roles.boss) {
      check((await options(a)) === undefined && (await options(b)) === undefined, 'el panel no enseña la dificultad, que en este juego no se ofrece');
    } else {
      check((await options(a))?.trainers === -2, 'el desfase inicial es −2');
      const settings = { difficulty: 'Normal', bosses: null, trainers: null } as const;
      await b.ask({ op: 'click', request: { t: 'duo-settings', settings } });
      check(await until(async () => (await options(a))?.trainers === null), 'A recibe los niveles originales elegidos por B');
    }
    await room.step(300);
    if (['sala-salvaje-lejos', 'sala-salvaje-repelente', 'sala-salvaje-radar'].includes(name)) {
      // B en otro mapa, B con un Repelente o A con el Pokéradar en marcha: el encuentro de A es el de siempre, a solas.
      if (name === 'sala-salvaje-repelente') await b.ask({ op: 'repel', steps: 250 });
      if (name === 'sala-salvaje-radar') await a.ask({ op: 'radar', on: true });
      await room.step(60);
      for (let i = 0; i < 3; i++) await room.step(16, { keys: [toGrass()] }, {});
      for (let i = 0; i < 400 && a.phase !== 'busy'; i++) await room.step(16, { keys: [i % 8 < 4 ? 'LEFT' : 'RIGHT'] }, {});
      check(a.phase === 'busy' && b.phase === 'idle', `A tiene su combate a solas (${a.phase}, ${b.phase})`);
      await room.step(900);
      await room.shot(name);
      return;
    }
    if (name === 'sala-salvaje') {
      // Los salvajes en pareja (ADR 0050): B, al lado de A en la misma ruta; A anda por la hierba de abajo, y B entra solo.
      for (let i = 0; i < 3; i++) await room.step(16, { keys: [toGrass()] }, {});
      await walkInGrass(room, 400, () => a.phase === 'fighting' && b.phase === 'fighting');
      check(a.phase === 'fighting' && b.phase === 'fighting', 'sale un salvaje y B entra sin que nadie le pregunte');
      await room.step(1500);
      await room.shot(`${name}-combate`);
      for (let i = 0; i < (data.buttons ? 200 : 40) && [a, b].some((p) => p.phase !== 'idle'); i++) {
        if (data.buttons?.flee) {
          await room.step(6, { touch: data.buttons.flee }, { keys: ['A'] });
          await room.step(30);
          continue;
        }
        await room.tap([128, 170], [64, 45]);
        await room.tap([64, 110], i % 2 ? [190, 45] : [64, 45]);
        if (i % 4 === 0) await room.shot(`${name}-huir-${String(i).padStart(2, '0')}`);
        await room.press('A', 30);
      }
      check(
        [a, b].every((p) => p.phase === 'idle'),
        'A huye, y el combate acaba en los dos',
      );
      for (let i = 0; i < 10; i++) await room.press('B', 40);
      await room.step(300);
      const after = await Promise.all([a.ask<Save>({ op: 'save' }), b.ask<Save>({ op: 'save' })]);
      check(
        [0, 1].every((i) => after[i].run === before[i].run && after[i].mons.length === before[i].mons.length),
        'cada partida sigue siendo la suya',
      );
      const where = await Promise.all([a, b].map((p) => p.ask<{ x: number; z: number } | null>({ op: 'where' })));
      await room.step(40, { keys: [fromGrass()] }, { keys: ['DOWN'] }); // A está en la hierba, y B no
      await room.step(40);
      const moved = await Promise.all([a, b].map((p) => p.ask<{ x: number; z: number } | null>({ op: 'where' })));
      check(
        moved.every((m, i) => m !== null && (m.x !== where[i]?.x || m.z !== where[i]?.z)),
        'los dos pueden andar',
      );
      return;
    }
    for (let i = 0; i < 4; i++) await room.step(16, { keys: [walk] }, {});
    check(await until(async () => (await panel(a)).panel?.duo?.battle?.state === 'waiting', ['A']), 'a A la reta un entrenador, y su panel espera a B');
    check(
      await until(async () => (await panel(b)).panel?.duo?.battle?.state === 'asked'),
      `a B se le pregunta: ${JSON.stringify((await panel(b)).panel?.duo?.battle)}`,
    );
    await b.ask({ op: 'click', request: { t: 'battle-answer', yes: true, always: false } });
    check(await until(async () => a.phase === 'fighting' && b.phase === 'fighting'), 'el combate empieza en los dos');
    if (name.startsWith('sala-corte')) {
      const seconds = Number(/\d+$/.exec(name)?.[0] ?? 8);
      await room.step(1500);
      await b.ask({ op: 'exit' });
      const back = Date.now() + seconds * 1000;
      while (Date.now() < back) await room.step(20);
      check(a.phase === 'fighting' && b.phase === 'fighting', `durante un corte de ${seconds} segundos los dos esperan`);
      await b.ask({ op: 'enter', code: 'PRUEBA' });
    }
    if (!(await fightThroughTheRoom(room, name))) return;
    for (let i = 0; i < 40; i++) await room.press(i % 3 ? 'A' : 'B');
    for (let i = 0; i < 20; i++) await room.press('B', 40); // por si con A se ha puesto a hablar con alguien
    await room.step(600);
    const [pa, pb] = await Promise.all([panel(a), panel(b)]);
    for (const [p, { news, busiest }] of [
      ['A', pa],
      ['B', pb],
    ] as const)
      console.log(`      ${p}: «${news.join('» «')}» · ${busiest} mensajes en el segundo de más`);
    check(
      [pa, pb].every(({ news }) => news.some((n) => n.includes('Habéis vencido a'))),
      'los dos paneles cuentan la victoria',
    );
    check(
      [pa, pb].every(({ busiest }) => busiest <= 40),
      'nadie pasa del límite del servidor',
    );
    const after = await Promise.all([a.ask<Save>({ op: 'save' }), b.ask<Save>({ op: 'save' })]);
    check(
      [0, 1].every((i) => after[i].run === before[i].run && after[i].money > before[i].money && after[i].mons.length === before[i].mons.length),
      'cada partida sigue siendo la suya, con su premio',
    );
    [pa, pb].forEach(({ news }, i) => {
      const exp = gained(before[i], after[i]).filter((e) => e > 0);
      check(
        exp.length > 0 && exp.every((e) => news.some((n) => n.includes(` gana ${e} puntos de experiencia`))),
        `${'AB'[i]}: el panel cuenta lo que gana cada uno (${exp.join(', ')})`,
      );
    });
    const beaten = await Promise.all([a, b].map((p) => p.ask<number[]>({ op: 'beaten', trainers: [SAGE.trainer] })));
    check(
      beaten.every(([x]) => x === 1),
      'el entrenador cuenta como vencido en las dos',
    );
  } finally {
    a.kill();
    b.kill();
    await server.close();
  }
}

/** Con `isolated.js` no se pueden abrir procesos con tuberías: los casos van seguidos. */
const ISOLATED = process.execArgv.some((a) => a.includes('isolated'));

/** Las mismas opciones, para un solo caso. Las capturas, en su carpeta: algunas se llaman igual en todos. */
const caseArgs = (name: string) => [
  ...[romA, savA, romB, savB, '--casos', name],
  ...(delayText ? ['--retraso', delayText] : []),
  ...(speedText ? ['--velocidad', speedText] : []),
  ...(typing ? ['--texto', typing] : []),
  ...(shotsDir ? ['--capturas', join(shotsDir, name)] : []),
];

async function main(): Promise<void> {
  data = await game(romA);
  if (data.toTheMap) Player.toTheMap = data.toTheMap;
  if (romA !== romB) requireSameProgram(data.program, (await game(romB)).program);
  if (onlyPrints) {
    const p = new Player('A', romA, savA, speed);
    console.log(await p.label);
    await p.ask({ op: 'run', frames: 400, engine: false });
    const fn = await p.ask<Record<string, number>>({ op: 'code' });
    for (const [name, at] of Object.entries(fn)) console.log(`${name.padEnd(18)} 0x${at.toString(16).padStart(8, '0')}`);
    p.kill();
    return;
  }
  const names = [...new Set((cases ?? 'ganar,perder,solo,sala').split(','))];
  const unknown = names.filter((name) => !isCase(name));
  if (unknown.length) throw new Error(`No existe el caso ${unknown.join(', ')}. Los que hay, al principio de tools/duo-battle/cli.ts`);
  const slot = (own = 0) => takeSlot(undefined, () => own || console.log('Esperando hueco: hay otras pruebas de duo-battle en marcha en este PC'));
  if (process.env[IN_BATCH]) process.on('disconnect', () => process.exit(1)); // han matado la tanda: este caso sobra
  else if (names.length > 1 && !ISOLATED) {
    const ok = await runBatch(names, { slot, say: (text) => console.log(text), run: (name) => forkCase(__filename, caseArgs(name)) });
    if (!ok) failures++;
    return;
  } else await slot();
  const skipped: string[] = [];
  for (const name of names) {
    try {
      await (name.startsWith('solo-')
        ? soloScenario(name)
        : isFinal(name)
          ? championThroughTheRoom(name)
          : name.startsWith('sala-liga')
            ? leagueThroughTheRoom(name)
            : name.startsWith('sala')
              ? throughTheRoom(name)
              : name.startsWith('salvaje')
                ? wildScenario(name)
                : name.startsWith('acompanante-')
                  ? companionScenario(name)
                  : name.startsWith('liga')
                    ? leagueScenario(name)
                    : name === 'reparto' || name === 'tope'
                      ? sharing(name)
                      : scenario(name));
    } catch (error) {
      if (error instanceof Stopped) check(false, error.message);
      else if (error instanceof UnavailableTest) skipped.push(name + ': ' + error.message);
      else throw error;
    }
  }
  if (skipped.length) console.log(NOT_AVAILABLE, skipped.join(', '));
  console.log(failures ? `\n${failures} comprobaciones han fallado` : '\nTodo bien');
}

main().then(
  () => process.exit(failures ? 1 : 0),
  (err) => process.exit(exitCode(err)),
);
