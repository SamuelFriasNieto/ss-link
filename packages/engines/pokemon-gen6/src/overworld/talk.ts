// Hablar con un amigo (ADR 0058). Con el guion vacío que llevan los nuestros, el juego no abre ningún evento al pulsar A ante
// ellos, así que se le pone uno nuestro que solo espera (`MapCommands.hold`): el jugador queda parado con lo que ya hace el
// juego con los suyos, y al soltarlo sigue como si nada.
//
// Con alguien del juego en la misma casilla que un amigo puede no abrirse el suyo: es raro, y basta con que el amigo se mueva.
import type { FriendInteraction } from '@ss-link/family-pokemon';
import { program } from '../game';
import type { MapCommands } from './commands';
import type { Field, MapCharacter } from './field';

const { tile: TILE } = program;
/** Los avisos que se le dan al juego para abrir algo suyo con esa A: lo hace en dos fotogramas, y acelerado no se ven todos. */
const LATE = 4;
/** Delante: entre qué distancias, cuánto a un lado y cuánto más arriba o más abajo. */
const AHEAD = { from: TILE / 4, to: 1.75 * TILE, side: 0.75 * TILE, height: TILE };

/** A cuánto está si lo tiene delante, o null. */
function ahead({ player: { position, heading } }: Field, c: MapCharacter): number | null {
  const [x, y, z] = c.position.map((v, axis) => v - position[axis]);
  const along = x * heading[0] + z * heading[1];
  const side = Math.abs(x * heading[1] - z * heading[0]);
  return Math.abs(y) < AHEAD.height && along >= AHEAD.from && along <= AHEAD.to && side <= AHEAD.side ? along : null;
}

export class Talk implements FriendInteraction {
  peer: string | null = null;
  private listening = false;
  /** Si en el aviso anterior la A estaba pulsada, o el juego estaba con otra cosa: entonces no es una pulsación para nosotros. */
  private taken = true;
  /** La A que el juego aún puede coger: los avisos que lleva y dónde estaba el jugador. */
  private pressed: { frames: number; at: string } | null = null;
  /** Lo último con lo que se ha hablado con el juego, para soltarlo en cuanto se pida. */
  private commands: MapCommands | null = null;

  listen(): boolean {
    return (this.listening = true);
  }

  cancel(): void {
    this.peer = this.pressed = null;
    this.commands?.letGo();
  }

  /** Sin mapa en marcha. */
  forget(): void {
    this.peer = this.pressed = null;
    this.taken = true;
  }

  /** En cada aviso. `shown`: los amigos que se ven. `steady`: va de una manera en la que se puede hablar. */
  look(f: Field, commands: MapCommands | null, shown: ReadonlyMap<string, MapCharacter>, steady: boolean): void {
    this.commands = commands;
    if (commands?.holding(f.event)) {
      this.pressed = null;
      this.taken = true;
      if (this.peer !== null && shown.has(this.peer)) commands.wait();
      else this.cancel(); // se ha ido, o viene en un estado guardado
      return;
    }
    this.peer = null;
    const at = f.player.position.join();
    if (this.listening && f.pressingA && !this.taken && !f.busy) this.pressed = { frames: 0, at };
    this.taken = f.pressingA !== false || f.busy;
    if (!this.pressed) return;
    if (f.busy || !steady || this.pressed.at !== at) return void (this.pressed = null);
    if (this.pressed.frames++ < LATE) return;
    this.pressed = null;
    const [nearest] = [...shown]
      .flatMap(([player, c]) => {
        const far = ahead(f, c);
        return far === null ? [] : [{ player, far }];
      })
      .sort((a, b) => a.far - b.far);
    if (nearest && commands?.hold(f.events)) this.peer = nearest.player;
  }
}
