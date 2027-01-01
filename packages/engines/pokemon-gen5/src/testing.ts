import type { Emulator, EngineMatch, Memory, PortRegistry } from '@ss-link/core';
import { encodePartyPk5, MAX_SPECIES_GEN5, type PartyMon, PK5_PARTY_SIZE } from '@ss-link/family-pokemon';
import { program } from './game';
import { createOverworld as friendsMap } from './overworld/overworld';
import { readField } from './overworld/field';
import { saveAt } from './readers';
import { storyTest } from './testing/story-test';
import { versionOf } from './testing/travel';
import { loadVersions } from './versions';

// Ayudas de las herramientas de `tools/` (ADR 0003), con los mismos nombres que en los demás motores. Lo que falta se
// declara aquí con su motivo, y la herramienta que lo usa lo dice en vez de fallar. Al hacer cada capacidad, se cambia su
// motivo por la ayuda.
const absent = (what: string) => ({ ausente: `todavía no están hechos ${what} de Blanco y Negro` });

const battles = absent('los combates');
const map = absent('los cambios en el mapa');

export const allowTestTeam = battles;
export const arriveAt = battles;
export const battleTeam = battles;
export const commandProgram = battles;
export const monField = battles;
export const sharingTeam = battles;
export const testCommands = battles;

/** El botón de arriba, en el mando de libretro. */
const UP = 4;
/** El protagonista, por su número, entre los personajes del mapa en marcha. */
const PLAYER = 0xff;
const [FIRST, LAST] = [232, 238];
const ACTOR = { uid: 0x08, sprite: 0x0c, script: 0x14, x: 0x3c, z: 0x40, position: 0x44, task: 0x84 };
const TILE = 0x10000;

/**
 * Los personajes que hay en la memoria con un número de esos. No usa el código del motor, para no repetir sus errores: busca
 * en toda la memoria algo activo, con ese número y con una tarea que le apunte.
 */
function charactersIn(emu: Memory, from: number, to: number) {
  const view = emu.read('main')!;
  const found: { at: number; id: number; x: number; z: number; sprite: number; param: number[]; lifted: boolean }[] = [];
  for (let a = 0x02200000; a < 0x023b0000; a += 4) {
    const id = view.u16(a + ACTOR.uid)!;
    if (id < from || id > to || !(view.u32(a)! & 1)) continue;
    const task = view.u32(a + ACTOR.task)!;
    if (!view.contains(task, 0x18) || view.u32(task + 0x10) !== a) continue;
    found.push({ at: a, id, x: view.u16(a + ACTOR.x)!, z: view.u16(a + ACTOR.z)!, sprite: view.u16(a + ACTOR.sprite)!, param: [], lifted: false });
  }
  return found;
}

/** Los amigos en el mapa, para `tools/overworld`. La partida fabricada empieza en la Ruta 1, junto a su cartel. */
export function friendsTest(match: EngineMatch) {
  const { gamePointer } = versionOf(match);
  const word = (emu: Memory, at: number) => emu.read('main', { address: at, length: 4 })?.u32(at) ?? 0;
  return {
    program: 'bw',
    follows: false,
    girl: { foot: 4, surf: 6 },
    outside: { map: 317, x: 787, y: 725 },
    dialogue: { map: 317, x: 791, y: 726 },
    toTheMap: [{ wait: 900 }, { press: 'START', after: 150 }, ...Array.from({ length: 5 }, () => ({ press: 'A', after: 150 })), { wait: 200 }],
    saveTouch: { x: 60, y: 140, menu: true },
    staysWhileSaving: true,
    /** Solo dentro del mapa en el que está: cambia al protagonista de casilla y lo deja mirando hacia arriba. */
    travel(emu: Emulator & Memory, to: { map: number; x: number; y: number }) {
      const [player] = charactersIn(emu, PLAYER, PLAYER);
      const game = word(emu, gamePointer);
      if (!player || word(emu, game + program.location) !== to.map) throw new Error('El protagonista no está en ese mapa');
      const half = (at: number, v: number) => emu.write('main', at, new Uint8Array(Uint16Array.of(v).buffer));
      const full = (at: number, v: number) => emu.write('main', at, new Uint8Array(Uint32Array.of(v).buffer));
      half(player.at + ACTOR.x, to.x);
      half(player.at + ACTOR.z, to.y);
      full(player.at + ACTOR.position, (to.x + 0.5) * TILE);
      full(player.at + ACTOR.position + 8, (to.y + 0.5) * TILE);
      for (let i = 0; i < 30; i++) emu.runFrame();
      emu.setInput({ buttons: 1 << UP, pointer: { x: 0, y: 0, pressed: false } });
      for (let i = 0; i < 4; i++) emu.runFrame();
      emu.setInput({ buttons: 0, pointer: { x: 0, y: 0, pressed: false } });
    },
    /** Hablar con un amigo (ADR 0058), con un mapa solo para eso. */
    interaction(emu: Emulator & Memory, ports: PortRegistry) {
      const overworld = friendsMap({ ports, locale: 'es' }, versionOf(match), () => true);
      const read = () => {
        const field = readField(emu, 'main', gamePointer);
        if (typeof field === 'string') throw new Error('No hay mapa en marcha');
        const { busy, player, characters } = field;
        return { busy, player, friend: characters.find((c) => c.uid === FIRST)! };
      };
      const { talk } = overworld;
      const listening = { ...overworld, show: (friends: Parameters<typeof overworld.show>[0]) => (talk.listen(), overworld.show(friends)) };
      /** Aquí la altura de quien habla es la de su sitio en el mapa. */
      const lift = () => void emu.write('main', read().friend.at + ACTOR.position + 4, new Uint8Array(Uint32Array.of(2 * TILE).buffer));
      return { overworld: listening, talk, read, above: () => null, lift };
    },
    checks(emu: Memory) {
      /** `lifted`: hay un efecto del mapa que se dibuja y es suyo, el Pokémon de Surf. */
      const ours = ([from, to] = [FIRST, LAST]) => {
        const view = emu.read('main')!;
        const effects = view.u32(view.u32(view.u32(gamePointer)! + program.map.running)! + program.map.effects) ?? 0;
        const list = view.u32(effects + 0x20) ?? 0;
        const [count, first] = [view.u32(list) ?? 0, view.u32(list + 8) ?? 0];
        const owned = new Set<number>();
        for (let i = 0; i < Math.min(count, 256); i++) {
          const at = first + i * 0xd4;
          // Las sombras también son efectos: el Pokémon de Surf se conoce por quién lo dibuja, el juego o nuestra función.
          const draw = view.u32(at + 0xc8) ?? 0;
          if (view.u32(at) && (draw === 0x021acf99 || draw >= 0x023b0000)) owned.add(view.u32(at + 0x38) ?? 0);
        }
        return charactersIn(emu, from, to).map((c) => ({ ...c, lifted: owned.has(c.at) }));
      };
      return {
        ours,
        inTheGame: () => ours().length,
        mons: () => [],
        lookInstalled: () => false,
        /** El evento en marcha: aquí, leer el cartel. */
        talkingTo: () => word(emu, word(emu, gamePointer) + program.map.event) || null,
        saveOnTalk: () => false,
      };
    },
  };
}

export const createOverworld = map;
export const freeProbe = map;
export const installInteraction = map;
export const mapChecks = map;
export const mapProgram = map;
export const setRepel = map;
export const travel = map;
export const watchField = map;

export const storyProgram = battles;
export { savesTest, storyTest } from './testing/story-test';

/** Las demás herramientas lo usan para combatir, con lo que falta. */
export const setTeam = battles;
export const fillTeam = battles;

const mon = (species: number, over: Partial<PartyMon> = {}) => ({ generation: 5 as const, species, ...over });
const FEMALE = 0x12000010;

/** Lo que `tools/sprites` compara con el menú de equipo. */
export const iconTest = (match: EngineMatch) => ({
  species: MAX_SPECIES_GEN5,
  forms: [
    [201, 28],
    [351, 4],
    [386, 4],
    [412, 3],
    [413, 3],
    [421, 2],
    [422, 2],
    [423, 2],
    [479, 6],
    [487, 2],
    [492, 2],
    [493, 2],
    [550, 2],
    [555, 2],
    [585, 4],
    [586, 4],
    [648, 2],
    [649, 5],
  ] as [number, number][],
  females: [521, 592, 593],
  teams: [
    [mon(495), mon(498), mon(501), mon(592), mon(592, { pid: FEMALE }), mon(521, { pid: FEMALE })],
    [mon(585, { form: 1 }), mon(586, { form: 3 }), mon(550, { form: 1 }), mon(555, { form: 1 }), mon(649, { form: 4 }), mon(643)],
    [mon(495, { egg: true }), mon(490, { egg: true }), mon(201, { form: 27 }), mon(386, { form: 3 }), mon(479, { form: 5 }), mon(493, { form: 9 })],
    [mon(494), mon(422, { form: 1 }), mon(593, { pid: FEMALE }), mon(521), mon(648, { form: 1 }), mon(25)],
  ],
  setTeam(emu: Emulator & Memory, team: PartyMon[]) {
    const version = loadVersions().find((v) => v.id === match.versionId);
    const view = emu.read('main');
    const save = version && view ? saveAt(view, version) : null;
    if (save === null) throw new Error('No se encuentra el equipo: la partida no ha llegado al mapa');
    const party = new Uint8Array(8 + 6 * PK5_PARTY_SIZE);
    new DataView(party.buffer).setUint32(0, 6, true);
    new DataView(party.buffer).setUint32(4, team.length, true);
    team.forEach((m, i) => party.set(encodePartyPk5(m), 8 + i * PK5_PARTY_SIZE));
    emu.write('main', save + program.save.party, party);
  },
  touch: [45, 45] as [number, number],
});

/** Pueblo Arcilla, la Ruta 1, un interior, la Ciudad Negra, el Bosque Blanco y una sala de conexión, que no tiene sitio. */
const SAMPLES = [389, 317, 390, 0, 424, 150];
export const mapSamples = () => ({ maps: program.maps, samples: SAMPLES });

export { gameCommands } from './testing/commands';
export { rematchTest } from './testing/rematch-test';
export { tradeTest } from './testing/trade-test';

/** Los papeles de cada prueba: entrenadores, casillas y mapas de muestra. */
export const testData = (match: EngineMatch) => {
  const { toTheMap, saveTouch, outside, scenes, storyBoss } = storyTest(match);
  return {
    program: 'bw',
    toTheMap,
    saveTouch,
    buttons: {
      swap: [
        [229, 168],
        [190, 40],
        [128, 110],
      ] as [number, number][],
      ball: [
        [40, 168],
        [192, 32],
        [64, 22],
        [60, 176],
      ] as [number, number][],
      flee: [128, 172] as [number, number],
    },
    outside,
    scenes,
    storyBoss,
    dialogue: { map: 317, x: 791, y: 726 },
    ...mapSamples(),
    VARS: program.story.vars.at,
    FLAGS: program.save.flags,
    NOWHERE: 0,
    clear: 2400,
    linkRecord: absent('los retos entre amigos'),
    grass: { map: 317, x: 787, y: 725, walk: 'UP' as const },
    roles: {
      /** Bosque Azulejo: mira hacia arriba, con Cottonee y Petilil al 13. Cada uno da un punto de esfuerzo. */
      approaching: { trainer: 501, map: 154, x: 590, y: 598, size: 2, walk: 'DOWN' as const },
      single: { trainer: 1, second: 2 },
      many: { trainer: 361 },
      defeat: { trainer: 407 },
      /** Cheren, en la Ruta 3: de más, los de sus combates siguientes. */
      boss: { trainer: 56, hard: [498, 509, 519, 511], harder: [498, 509, 519, 511, 524, 610] },
      /** Cheren, en la Ruta 5, donde antes lucha contra ti, y en la Cueva Manantial, donde antes hay un recluta suelto. */
      companion: {
        map: 329,
        x: 373,
        y: 438,
        walk: 'LEFT',
        facing: 2,
        variable: 0x4093,
        value: 1,
        won: 2,
        before: [],
        flags: [],
        clear: [566, 567, 568],
        trainers: [401, 402],
        first: [91],
      },
      secondCompanion: {
        map: 324,
        x: 26,
        y: 5,
        walk: 'LEFT',
        facing: 2,
        variable: 0x4095,
        value: 3,
        won: 4,
        lost: 2,
        before: [],
        flags: [],
        clear: [574],
        trainers: [62, 63],
        first: [294],
      },
      /** Anís, que ya habla al llegar delante de ella. Su marca se pone al hablarle, y la borra la entrada de la Liga. */
      league: { map: 140, x: 15, y: 9, height: 14, who: 'Anís', seat: 'league-shauntal', flag: 2409, early: true },
      /** El final de la primera vez: N reta al subir por su sala, y después, Ghechis. */
      champion: {
        map: 278,
        x: 16,
        y: 44,
        who: 'N',
        seat: 'league-n',
        next: [{ seat: 'league-ghetsis', who: 'Ghechis' }],
        variables: [
          [0x40b6, 3],
          [0x40a2, 1],
        ] as [number, number][],
      },
      /** Mirto, con la Liga ya ganada. */
      laterChampion: {
        map: 144,
        x: 16,
        y: 13,
        who: 'Mirto',
        seat: 'league-alder',
        cleared: true,
        flags: [595, 596, 600],
        stops: 'en la partida fabricada, el juego no pasa de la plataforma del Salón, tampoco sin la app',
        variables: [[0x40a2, 3]] as [number, number][],
      },
    },
  };
};
/** Los números del programa que escriben o buscan las demás. */
export const dataForMatch = absent('los datos de prueba');
export const isComplete = dataForMatch;
