// Los clips y las fotos de las escenas. Un clip solo se pide al acercarse a su escena, y mientras no se pueda ver vale su foto.
import { SCENE_IDS, SCENES, SCREEN, type SceneId } from './scenes';

/** Algo que pintar, y cuántos píxeles suyos hay por cada uno de la consola. */
export interface Picture {
  image: HTMLVideoElement | HTMLImageElement;
  scale: number;
}

/** Hay imagen en el fotograma de ahora (`HAVE_CURRENT_DATA`). */
const HAS_FRAME = 2;

export class Clips {
  private readonly asked = new Set<SceneId>();
  private wanted: readonly SceneId[] = [];
  /** El navegador no deja arrancar vídeos solos (un iPhone ahorrando batería): se espera a que toquen la página. */
  private refused = false;

  constructor(
    private readonly videos: Record<SceneId, HTMLVideoElement>,
    private readonly photos: Record<SceneId, HTMLImageElement>,
  ) {}

  /** Pide el clip y la foto de una escena, si no se habían pedido ya. */
  load(id: SceneId): void {
    if (this.asked.has(id)) return;
    this.asked.add(id);
    this.photos[id].loading = 'eager';
    const video = this.videos[id];
    video.preload = 'auto';
    // junto a su foto: cada página llega a media/ desde su carpeta
    video.src = this.photos[id].getAttribute('src')!.replace(/[^/]+$/, `${id}.mp4`);
    video.load();
  }

  private playable(id: SceneId): boolean {
    const video = this.videos[id];
    return video.readyState >= HAS_FRAME && !video.error && (!video.paused || !this.refused);
  }

  /** Lo que se pinta ahora de una escena, o null si aún no ha llegado nada. */
  picture(id: SceneId): Picture | null {
    const video = this.videos[id];
    if (this.playable(id)) return { image: video, scale: video.videoWidth / (2 * SCREEN.width) };
    const photo = this.photos[id];
    return photo.complete && photo.naturalWidth ? { image: photo, scale: photo.naturalWidth / (2 * SCREEN.width) } : null;
  }

  /** ¿Se ve el clip, o solo su foto? */
  moves(id: SceneId): boolean {
    return this.playable(id);
  }

  /** ¿Se ve el clip y además está en marcha? */
  playing(id: SceneId): boolean {
    return this.playable(id) && !this.videos[id].paused;
  }

  /** De qué segundo del clip es lo que se pinta. */
  time(id: SceneId): number {
    return this.playable(id) ? this.videos[id].currentTime : SCENES[id].still;
  }

  seek(id: SceneId, time: number): void {
    this.videos[id].currentTime = time;
  }

  /** Pone en marcha los clips de estas escenas y para los demás. */
  play(ids: readonly SceneId[]): void {
    this.wanted = ids;
    for (const id of SCENE_IDS) {
      const video = this.videos[id];
      if (!ids.includes(id)) {
        if (!video.paused) video.pause();
      } else if (video.paused && this.asked.has(id) && !this.refused && !video.error) {
        video.play().catch((e: Error) => {
          if (e.name === 'NotAllowedError') this.refused = true;
        });
      }
    }
  }

  /** Han tocado la página: ahora sí se puede. Hay que llamarlo desde el propio gesto. */
  touched(): void {
    if (!this.refused) return;
    this.refused = false;
    this.play(this.wanted);
  }
}
