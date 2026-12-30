// Lo que enseña la portada de cada ROM: la pantalla, el sitio y el equipo de cuando se guardó la partida por última vez. Se
// apunta en cada guardado y no al cerrar: es desde donde se sigue. Se queda en la ventana, y solo vale con esa partida.
import type { Disposable, UiChannel } from '@ss-link/core';
import { lookOf, spriteKey, type PartyMon, type Sprite, type SpriteMsg } from '@ss-link/family-pokemon';
import { ON_COVER } from './features';

export interface LastMon {
  name: string;
  egg: boolean;
  hp: number;
  maxHp: number;
  sprite: Sprite | null;
}
/** La pantalla principal: el PNG en base64 y su proporción, que en panorámica no es la de sus píxeles (ADR 0064). */
export interface Picture {
  png: string;
  ratio: number;
}
export interface LastGame {
  /** Cuándo se guardó la partida. */
  at: number;
  place: string | null;
  team: LastMon[];
  picture: Picture | null;
}

const isSprite = (m: unknown): m is SpriteMsg => typeof m === 'object' && m !== null && (m as { t?: unknown }).t === 'sprite';

/** Escucha a las funcionalidades que saben el sitio y el equipo, para tenerlo listo cuando el juego guarde. */
export class LastGameWatcher {
  private place: string | null = null;
  private mons: PartyMon[] = [];
  private readonly sprites = new Map<string, Sprite | null>();
  private readonly subs: Disposable[];

  constructor(
    channel: (id: string) => UiChannel<unknown>,
    private readonly camera: Pick<Camera, 'keep' | 'picture'>,
  ) {
    const { place, team, free } = ON_COVER;
    const teams = channel(team.id);
    this.subs = [
      channel(place.id).on((m) => {
        const now = place.read(m);
        if (now !== undefined) this.place = now;
      }),
      teams.on((m) => {
        if (isSprite(m)) return void this.sprites.set(m.key, m.sprite);
        const mons = team.read(m);
        if (!mons) return;
        this.mons = mons;
        const missing = mons.map(lookOf).filter((l) => !this.sprites.has(spriteKey(l)));
        missing.forEach((l) => this.sprites.set(spriteKey(l), null)); // pedido: no se vuelve a pedir
        if (missing.length) teams.post({ t: 'sprites', looks: missing });
      }),
      channel(free.id).on((m) => {
        if (free.read(m)) this.camera.keep();
      }),
    ];
  }

  /** Lo que hay ahora, para la partida guardada en `at`. */
  at(at: number): LastGame {
    const team = this.mons.map((m) => ({
      name: m.nickname,
      egg: m.egg === true,
      hp: m.hp,
      maxHp: m.maxHp,
      sprite: this.sprites.get(spriteKey(lookOf(m))) ?? null,
    }));
    return { at, place: this.place, team, picture: this.camera.picture() };
  }

  dispose(): void {
    this.subs.forEach((s) => s.dispose());
  }
}

/** El lienzo del juego y su proporción. `size`: lo que mide la foto; sin él, lo que el lienzo. */
interface View {
  canvas: HTMLCanvasElement;
  ratio: number;
  size?: { width: number; height: number };
}

/**
 * La pantalla del juego. `keep` se queda con la imagen de ahora, y `picture` saca la última: al guardar, el juego tiene su
 * menú encima, así que vale la de justo antes. Copiar es barato; hacer el PNG, no, y solo se hace al guardar.
 */
export class Camera {
  private kept: { canvas: HTMLCanvasElement; ratio: number } | null = null;

  constructor(private readonly view: () => View | null) {}

  keep(): void {
    this.kept = this.copy(this.kept?.canvas) ?? this.kept;
  }

  picture(): Picture | null {
    const from = this.kept ?? this.copy();
    const png = from?.canvas.toDataURL('image/png')?.split(',')[1];
    return png ? { png, ratio: from!.ratio } : null;
  }

  private copy(canvas = document.createElement('canvas')): { canvas: HTMLCanvasElement; ratio: number } | null {
    const now = this.view();
    if (!now) return null;
    const { width, height } = now.size ?? now.canvas;
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')?.drawImage(now.canvas, 0, 0, width, height);
    return { canvas, ratio: now.ratio };
  }
}

const key = (id: string) => `sslink.last.${id}`;
/** El motor avisa justo después de escribir: la fecha del archivo no es exactamente la misma. */
const SAME_SAVE_MS = 60_000;

const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
export const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export function saveLastGame(store: Pick<Storage, 'setItem'>, id: string, last: LastGame): void {
  const team = last.team.map((m) => ({ ...m, sprite: m.sprite && { ...m.sprite, rgba: toBase64(m.sprite.rgba) } }));
  try {
    store.setItem(key(id), JSON.stringify({ ...last, team }));
  } catch {
    // Sin sitio: la portada sale sin la captura.
  }
}

const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('No se entiende');
}

/** Lo apuntado de esa ROM, o null si no hay o si la partida del disco (`savedAt`) no es la de entonces. */
export function loadLastGame(store: Pick<Storage, 'getItem'>, id: string, savedAt: number | null): LastGame | null {
  try {
    const { at, place, team, picture } = JSON.parse(store.getItem(key(id)) ?? 'null');
    if (savedAt === null || !(Math.abs(savedAt - at) < SAME_SAVE_MS)) return null;
    check(place === null || typeof place === 'string');
    check(picture === null || (typeof picture.png === 'string' && picture.ratio > 0 && picture.ratio < 10));
    return {
      at,
      place,
      picture,
      team: (team as LastMon[]).map(({ name, egg, hp, maxHp, sprite }) => {
        check(typeof name === 'string' && typeof egg === 'boolean' && isCount(hp) && isCount(maxHp));
        if (!sprite) return { name, egg, hp, maxHp, sprite: null };
        const rgba = fromBase64(sprite.rgba as unknown as string);
        check(isCount(sprite.width) && sprite.width > 0 && rgba.length === sprite.width * sprite.height * 4);
        return { name, egg, hp, maxHp, sprite: { width: sprite.width, height: sprite.height, rgba } };
      }),
    };
  } catch {
    return null;
  }
}
