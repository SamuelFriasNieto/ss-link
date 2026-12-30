// Hablar con un amigo (ADR 0058). Al pulsar A, el juego no ve a los nuestros (`at`, en `code.ts`): si con esa A no ha abierto
// nada suyo y hay un amigo delante, es para él. No se pone ningún guion ni se bloquea nada del juego: solo deja de ver las
// teclas. Así un estado guardado entonces sigue como si nada, también sin nuestro código.
import type { FriendInteraction } from '@ss-link/family-pokemon';
import type { GameCode } from './code';
import type { Field, MapObject } from './field';

/** Hacia dónde queda la casilla de delante, por orden de `facing`. */
const AHEAD = [
  [0, 1],
  [0, -1],
  [-1, 0],
  [1, 0],
] as const;

function isAhead({ player }: Field, c: MapObject): boolean {
  const [dx, dy] = AHEAD[player.facing];
  return c.x === player.x + dx && c.y === player.y + dy && c.height === player.height;
}

export class Talk implements FriendInteraction {
  peer: string | null = null;
  private listening = false;

  constructor(private readonly code: GameCode) {}

  listen(): boolean {
    return (this.listening = true);
  }

  cancel(): void {
    this.peer = null;
    this.code.letGo();
  }

  /** En cada aviso con el mapa en marcha. `shown`: los amigos que se ven. */
  look(f: Field, shown: ReadonlyMap<string, MapObject>): void {
    const pressed = this.code.takePress();
    if (this.peer === null && pressed && this.listening) this.peer = [...shown].find(([, c]) => isAhead(f, c))?.[0] ?? null;
    if (this.peer !== null && shown.has(this.peer) && !f.busy) this.code.hold();
    else this.cancel(); // también si la espera viene en un estado guardado
  }
}
