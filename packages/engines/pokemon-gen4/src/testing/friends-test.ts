// Lo que `tools/overworld` necesita de cada motor para probar los amigos en el mapa (ADR 0028). La herramienta no sabe nada
// más del juego: otro motor da lo mismo con lo suyo.
import type { Emulator, EngineMatch, Memory, PortRegistry } from '@ss-link/core';
import type { FriendInteraction, Overworld } from '@ss-link/family-pokemon';
import { watchField } from '../overworld/field-watch';
import { installInteraction } from '../overworld/interaction';
import { createOverworld } from '../overworld/overworld';
import type { Role, Tile } from './data';
import { mapChecks, mapProgram, travel } from './map';
import { testData } from './programs';

interface Standing {
  x: number;
  z: number;
  facing: number;
  sprite: number;
}

/** Hablar con un amigo (ADR 0058), con un mapa solo para eso. */
export interface InteractionTest {
  overworld: Overworld;
  talk: Pick<FriendInteraction, 'peer' | 'cancel'>;
  /** Cómo está el mapa. El amigo es el primero de los nuestros. */
  read(): { busy: boolean; player: Standing; friend: Standing };
  /** El personaje del juego que tienes encima, en la pantalla: el de `dialogue`. Null si lo que contesta es un cartel. */
  above(): (Standing & { at: number }) | null;
  /** Sube al amigo a otra altura, sin moverlo de casilla. */
  lift(): void;
}

export interface FriendsTest {
  program: string;
  /** ¿Te sigue un Pokémon en este juego? */
  follows: boolean;
  /** Los dibujos de la protagonista. */
  girl: { foot: number; surf: number };
  outside: Role<Tile>;
  /** Mirando hacia arriba, alguien o algo que contesta. */
  dialogue: Role<Tile>;
  /** Las pulsaciones que llevan del arranque al mapa, si no valen las de siempre. */
  toTheMap?: unknown;
  /** Dónde se toca «Guardar» en la pantalla de abajo; `menu`: hay que abrir antes el menú con X. Sin ello, es una opción del menú. */
  saveTouch?: { x: number; y: number; menu?: boolean };
  /** Los amigos siguen en el mapa mientras se guarda: el juego sabe dejarlos fuera de la partida. */
  staysWhileSaving: boolean;
  travel(emu: Emulator & Memory, to: Tile): void;
  interaction(emu: Emulator & Memory, ports: PortRegistry): InteractionTest;
  checks(emu: Memory): Pick<ReturnType<typeof mapChecks>, 'inTheGame' | 'lookInstalled' | 'mons' | 'ours' | 'saveOnTalk' | 'talkingTo'>;
}

export function friendsTest(match: EngineMatch): FriendsTest {
  const [program, { dialogue, outside, program: name, saveTouch }] = [mapProgram(match), testData(match)];
  return {
    program: name,
    follows: program.followMon !== undefined,
    girl: { foot: 97, surf: 179 },
    outside,
    dialogue,
    ...(saveTouch ? { saveTouch } : {}),
    staysWhileSaving: false,
    travel: (emu, to) => travel(emu, program, to),
    interaction(emu, ports) {
      const watch = watchField(emu, 'main', program);
      const talk = installInteraction(emu, 'main', program);
      if (!talk) throw new Error('No se pudo instalar la interacción');
      const read = () => {
        const { busy, player, characters } = watch.read()!;
        return { busy: !!busy, player, friend: characters.find((c) => c.id === 232)! };
      };
      const above = () => {
        const { player, characters } = watch.read()!;
        return characters.find((c) => c.id < 232 && c.x === player.x && c.z === player.z - 1) ?? null;
      };
      return {
        overworld: createOverworld({ ports, locale: 'es' }, program, { shared: watch, talk }),
        talk,
        read,
        above,
        lift: () => void mapChecks(emu).lift(read().friend),
      };
    },
    checks: mapChecks,
  };
}
