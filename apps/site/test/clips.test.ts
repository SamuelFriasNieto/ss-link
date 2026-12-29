// Qué se pinta de cada escena: su clip o, mientras no se pueda, su foto. Con vídeos y fotos de mentira.
import { describe, expect, test, vi } from 'vitest';
import { Clips } from '../src/live/clips';
import { SCENE_IDS, SCENES, type SceneId } from '../src/live/scenes';

class FakeVideo {
  src = '';
  preload = 'none';
  paused = true;
  readyState = 0;
  currentTime = 0;
  videoWidth = 1024;
  error: unknown = null;
  refuse: string | null = null;
  load = vi.fn();
  play = vi.fn(async () => {
    if (this.refuse) throw Object.assign(new Error('no'), { name: this.refuse });
    this.paused = false;
  });
  pause = vi.fn(() => {
    this.paused = true;
  });
}

const all = <T>(make: (id: SceneId) => T) => Object.fromEntries(SCENE_IDS.map((id) => [id, make(id)])) as Record<SceneId, T>;

function setup() {
  const videos = all(() => new FakeVideo());
  const photos = all((id) => ({ getAttribute: () => `media/${id}.webp`, complete: true, naturalWidth: 2048, loading: 'lazy' }));
  const clips = new Clips(videos as unknown as Record<SceneId, HTMLVideoElement>, photos as unknown as Record<SceneId, HTMLImageElement>);
  return { clips, videos, photos };
}
/** Deja pasar las promesas de `play`. */
const settle = () => new Promise((r) => setTimeout(r));

test('no pide ningún clip hasta que se le dice, y cada uno solo una vez', () => {
  const { clips, videos, photos } = setup();
  expect(SCENE_IDS.filter((id) => videos[id].src)).toEqual([]);
  clips.load('map');
  clips.load('map');
  expect(videos.map.src).toBe('media/map.mp4');
  expect(videos.map.load).toHaveBeenCalledTimes(1);
  expect(photos.map.loading).toBe('eager'); // la foto, a la vez: se verá antes que el clip
  expect(SCENE_IDS.filter((id) => videos[id].src)).toEqual(['map']);
});

describe('lo que se pinta', () => {
  test('la foto hasta que el clip tiene imagen; cada cosa dice cuántos píxeles suyos hay por píxel de la consola', () => {
    const { clips, videos, photos } = setup();
    clips.load('map');
    expect(clips.picture('map')).toEqual({ image: photos.map, scale: 4 });
    videos.map.readyState = 4;
    expect(clips.picture('map')).toEqual({ image: videos.map, scale: 2 });
  });

  test('nada, si tampoco está la foto', () => {
    const { clips, photos } = setup();
    photos.map.naturalWidth = 0; // no está en media/, o aún no ha llegado
    expect(clips.picture('map')).toBeNull();
  });

  test('el momento es el del clip y, con la foto, el suyo', () => {
    const { clips, videos } = setup();
    videos.battle.currentTime = 7;
    expect(clips.time('battle')).toBe(SCENES.battle.still);
    videos.battle.readyState = 4;
    expect(clips.time('battle')).toBe(7);
  });
});

describe('en marcha', () => {
  const ready = () => {
    const s = setup();
    for (const id of SCENE_IDS) {
      s.clips.load(id);
      s.videos[id].readyState = 4;
    }
    return s;
  };

  test('solo los de lo que se ve', async () => {
    const { clips, videos } = ready();
    clips.play(['towns', 'map']);
    await settle();
    expect(SCENE_IDS.filter((id) => !videos[id].paused)).toEqual(['towns', 'map']);
    clips.play(['map']);
    expect(SCENE_IDS.filter((id) => !videos[id].paused)).toEqual(['map']);
    clips.play([]);
    expect(videos.map.paused).toBe(true);
  });

  test('uno que no se ha pedido no se toca', () => {
    const { clips, videos } = setup();
    clips.play(['medal']);
    expect(videos.medal.play).not.toHaveBeenCalled();
  });

  test('si el navegador no deja arrancar, enseña la foto y no insiste hasta que se toque la página', async () => {
    const { clips, videos, photos } = ready();
    videos.map.refuse = 'NotAllowedError';
    clips.play(['map']);
    await settle();
    for (let i = 0; i < 5; i++) clips.play(['map']);
    expect(videos.map.play).toHaveBeenCalledTimes(1);
    expect(clips.picture('map')?.image).toBe(photos.map);
    videos.map.refuse = null;
    clips.touched();
    await settle();
    expect(videos.map.paused).toBe(false);
    expect(clips.picture('map')?.image).toBe(videos.map);
  });

  test('una pausa a destiempo no cuenta como negativa', async () => {
    const { clips, videos } = ready();
    videos.map.refuse = 'AbortError';
    clips.play(['map']);
    await settle();
    videos.map.refuse = null;
    clips.play(['map']);
    await settle();
    expect(videos.map.paused).toBe(false);
  });

  test('un clip que no se puede leer se queda en su foto, sin insistir', async () => {
    const { clips, videos, photos } = setup();
    clips.load('map');
    videos.map.error = { code: 4 };
    clips.play(['map']);
    expect(videos.map.play).not.toHaveBeenCalled();
    expect(clips.picture('map')?.image).toBe(photos.map);
  });
});
