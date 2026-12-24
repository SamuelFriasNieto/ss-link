// @vitest-environment jsdom
// La página en marcha, arrancada sobre el HTML de verdad: que cada cosa se encuentre, se mueva de sitio y, si algo falla, quede quieta.
// jsdom no coloca ni pinta nada, así que las medidas, los lienzos y los vídeos son de mentira.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { startLive } from '../src/live';
import { $, mountPage } from './dom';

const VIEWPORT = 800;
/** Dónde empieza cada parte de la página y lo que mide de alto. */
const LAYOUT: Record<string, [top: number, height: number]> = { pair: [330, 460], games: [900, 100], story: [1000, VIEWPORT * 4.4], guide: [4600, 900], cards: [5000, 500], closing: [7000, 600] };
/** Cuánto hay que bajar para estar en mitad de un capítulo (0 a 3). */
const inChapter = (i: number) => 1000 + VIEWPORT * 3.4 * ((i + 0.5) / 4);

let now = 0;
let frames: FrameRequestCallback[] = [];
let drawn: string[] = [];
/** De dónde sale lo que se pinta: una foto, un vídeo o, en el mosaico, un lienzo diminuto. */
let sources: unknown[] = [];
let failing = false;
const videos = () => vi.mocked(HTMLMediaElement.prototype.play).mock.instances as unknown as HTMLVideoElement[];

/** Pasa los fotogramas de `ms` milisegundos. */
function run(ms = 50) {
  for (let i = 0; i < ms / 16; i++) {
    now += 16;
    const due = frames;
    frames = [];
    for (const f of due) f(now);
  }
}
const scrollToY = (y: number) => {
  Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
  run();
};
const photosArrive = () => {
  for (const img of document.querySelectorAll('img')) Object.defineProperties(img, { complete: { value: true, configurable: true }, naturalWidth: { value: 2048, configurable: true } });
};
const windowIn = (place: string) => document.querySelectorAll(`${place} .window.moving`).length;

beforeEach(() => {
  mountPage();
  document.documentElement.classList.add('js', 'live');
  [now, frames, drawn, sources, failing] = [0, [], [], [], false];
  Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });

  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
  vi.stubGlobal('ResizeObserver', class { observe() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
  vi.stubGlobal('scrollTo', vi.fn());
  const pen = new Proxy({} as Record<string, unknown>, {
    get: (of, name: string) =>
      of[name] ??
      ((...args: unknown[]) => {
        if (name === 'drawImage' && failing) throw new Error('el lienzo se ha roto');
        if (name === 'drawImage') sources.push(args[0]);
        if (name === 'fillText') drawn.push(String(args[0]));
        return { width: 10 };
      }),
    set: (of, name: string, value) => ((of[name] = value), true),
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as never);
  const paused = new WeakMap<object, boolean>();
  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(function (this: object) {
    return paused.get(this) ?? true;
  });
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: object) {
    paused.set(this, false);
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: object) {
    paused.set(this, true);
  });
  Element.prototype.animate = vi.fn(() => ({}) as Animation);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains('stage')) return VIEWPORT;
    return Object.entries(LAYOUT).find(([name]) => this.classList.contains(name))?.[1][1] ?? 40;
  });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(500);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(430);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const [top, height] = Object.entries(LAYOUT).find(([name]) => this.classList.contains(name))?.[1] ?? [400, 300];
    return new DOMRect(100, top - window.scrollY, 500, height);
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('al entrar', () => {
  test('las dos ventanas se ponen encima de las de la portada, pero no se ven hasta que tienen algo pintado', () => {
    startLive();
    run();
    expect(windowIn('.pair')).toBe(2);
    expect(document.documentElement.classList.contains('painted')).toBe(false);
    photosArrive();
    run();
    expect(document.documentElement.classList.contains('painted')).toBe(true);
  });

  test('un lector de pantalla sigue leyendo las quietas, con su descripción, y no las que viajan', () => {
    startLive();
    run();
    for (const w of document.querySelectorAll('.window.moving')) {
      expect(w.querySelector('img')).toBeNull();
      expect(w.querySelector('figcaption')!.getAttribute('aria-hidden')).toBe('true');
      expect(w.querySelector('.screen')!.getAttribute('aria-hidden')).toBe('true');
    }
    expect(document.querySelectorAll('.pair .window:not(.moving) img[alt^="La partida"]')).toHaveLength(2);
  });

  test('solo se baja el clip de la portada; los de los capítulos, al empezar a bajar', () => {
    startLive();
    run(500);
    const asked = () => Array.from(document.querySelectorAll('video'), (v) => v.getAttribute('src')).filter(Boolean);
    expect(asked()).toEqual(['media/towns.mp4']);
    scrollToY(20);
    expect(asked()).toEqual(['media/towns.mp4', 'media/map.mp4']);
    scrollToY(inChapter(0));
    expect(asked()).toEqual(['media/towns.mp4', 'media/map.mp4', 'media/challenge.mp4']);
  });
});

describe('el mosaico y lo que falta', () => {
  const blocky = () => {
    sources = [];
    run();
    return sources.some((s) => s instanceof HTMLCanvasElement);
  };

  test('el mosaico tapa los cortes del clip, pero no se queda puesto en su foto ni al parar', () => {
    startLive();
    photosArrive();
    expect(blocky()).toBe(false); // la foto es del segundo 0, y ahí hay un corte
    const towns = videos()[0];
    Object.defineProperties(towns, { readyState: { value: 4 }, videoWidth: { value: 1024 }, currentTime: { value: 6.8 } });
    expect(blocky()).toBe(true);
    $('.stop').click();
    run();
    expect(blocky()).toBe(false);
  });

  test('si no llega ni el clip ni la foto, no deja bocadillos sueltos encima de nada', () => {
    startLive();
    run(2500);
    expect(drawn).toEqual([]);
  });
});

describe('al bajar', () => {
  test('las ventanas viajan, llegan a la mesa y pasan de capítulo en capítulo', () => {
    startLive();
    photosArrive();
    scrollToY(500);
    expect(windowIn('#flight')).toBe(2);
    for (const [i, id] of ['map', 'challenge', 'battle', 'medal'].entries()) {
      scrollToY(inChapter(i));
      expect(windowIn('.board')).toBe(2);
      expect($('.chapter.on').dataset.chapter).toBe(id);
      expect($('.chapter.on h3 a').getAttribute('aria-current')).toBe('step');
      expect(document.querySelectorAll('.chapter.on, [aria-current]')).toHaveLength(2);
    }
  });

  test('en el cierre vuelven a salir', () => {
    startLive();
    scrollToY(6500);
    expect(windowIn('.closing')).toBe(2);
  });

  test('pulsar un capítulo lleva a él, sin cambiar la dirección', () => {
    startLive();
    run();
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    $('#capitulo-3 a').dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    const { top } = vi.mocked(window.scrollTo).mock.calls[0][0 as never] as ScrollToOptions;
    scrollToY(top!);
    expect($('.chapter.on').id).toBe('capitulo-3');
  });

  test('en una pantalla estrecha solo se ve un capítulo: al llegar con el teclado al título de otro, la página va a él', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {} }));
    startLive();
    scrollToY(inChapter(0));
    $('#capitulo-1 a').focus();
    expect(window.scrollTo).not.toHaveBeenCalled(); // es el que ya se ve
    $('#capitulo-2 a').focus();
    run();
    const { top } = vi.mocked(window.scrollTo).mock.calls[0][0 as never] as ScrollToOptions;
    scrollToY(top!);
    expect($('.chapter.on').id).toBe('capitulo-2');
  });

  test('en una ancha se ven los cuatro títulos: pasar por ellos con el teclado no mueve la página', () => {
    startLive();
    scrollToY(inChapter(0));
    $('#capitulo-2 a').focus();
    run();
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  test('con la foto en lugar del clip, el aviso del reto sale igual, y «Unirme» lleva al combate', () => {
    startLive();
    photosArrive();
    scrollToY(inChapter(1));
    expect($('.board .dialog').classList.contains('on')).toBe(false);
    run(1000);
    expect($('.board .dialog').classList.contains('on')).toBe(true);
    const [no, join] = document.querySelectorAll<HTMLButtonElement>('.board .dialog button');
    expect([no.textContent, join.textContent]).toEqual(['Ahora no', 'Unirme']);
    join.click();
    run();
    vi.advanceTimersByTime(1500);
    expect($('.board .dialog').classList.contains('on')).toBe(false);
    const { top } = vi.mocked(window.scrollTo).mock.calls[0][0 as never] as ScrollToOptions;
    scrollToY(top!);
    expect($('.chapter.on').id).toBe('capitulo-3');
  });

  test('cogido con el teclado, el clip espera a que contesten; después sigue, aunque el navegador deje el foco en lo escondido', () => {
    startLive();
    photosArrive();
    scrollToY(inChapter(1));
    run(1000);
    const clip = Array.from(document.querySelectorAll('video')).find((v) => v.src.endsWith('challenge.mp4'))!;
    const no = document.querySelector<HTMLButtonElement>('.board .dialog button')!;
    expect(clip.paused).toBe(false);
    no.focus();
    run();
    expect(clip.paused).toBe(true);
    no.click();
    run();
    expect(document.activeElement).toBe(no);
    expect(clip.paused).toBe(false);
  });

  test('«Ahora no» lo quita', () => {
    startLive();
    photosArrive();
    scrollToY(inChapter(1));
    run(1000);
    document.querySelector<HTMLButtonElement>('.board .dialog button')!.click();
    run();
    expect($('.board .dialog').classList.contains('on')).toBe(false);
    expect(window.scrollTo).not.toHaveBeenCalled();
  });
});

describe('los emotes', () => {
  const press = (key: string, more: KeyboardEventInit = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key, ...more }));

  test('con un botón o con su tecla, y Ana contesta', () => {
    startLive();
    photosArrive();
    run();
    $('[data-emote=heart]').click();
    run();
    expect(drawn).toContain('♥\ufe0e');
    expect($('#reply').textContent).toBe('');
    vi.advanceTimersByTime(1300);
    expect($('#reply').textContent).toBe('Ana contesta: Corazón');

    drawn = [];
    press('2');
    run();
    expect(drawn).toContain('?');
  });

  test('una tecla con Ctrl, repetida o con la ayuda abierta no manda nada', () => {
    startLive();
    photosArrive();
    run();
    press('1', { ctrlKey: true });
    press('1', { repeat: true });
    $('#help').setAttribute('open', '');
    press('1');
    run();
    expect(drawn).toEqual([]);
  });

  test('si nadie manda ninguno, sale uno solo cada pocos segundos, sin contárselo al lector de pantalla', () => {
    startLive();
    photosArrive();
    run(2500);
    expect(drawn).toContain('♥\ufe0e');
    vi.advanceTimersByTime(1300);
    expect($('#reply').textContent).toBe('');
  });
});

describe('el botón de parar', () => {
  test('para los clips y los emotes que salen solos, y los vuelve a poner en marcha', () => {
    startLive();
    photosArrive();
    run();
    expect(videos()[0].paused).toBe(false);
    $('.stop').click();
    expect($('.stop').getAttribute('aria-pressed')).toBe('true');
    run(9000);
    expect(videos()[0].paused).toBe(true);
    expect(drawn).toEqual([]);
    $('.stop').click();
    run(6000);
    expect(videos()[0].paused).toBe(false);
    expect(drawn.length).toBeGreaterThan(0);
  });

  test('a media conversación, ya no llega la respuesta a un emote que salió solo; a uno de quien mira, sí', () => {
    const reply = () => {
      run(3000); // el bocadillo que ya estaba se va
      drawn = [];
      vi.advanceTimersByTime(1300);
      run();
      return drawn;
    };
    startLive();
    photosArrive();
    run(2500);
    expect(drawn).toContain('♥\ufe0e');
    $('.stop').click();
    expect(reply()).toEqual([]);
    $('[data-emote=heart]').click();
    expect(reply()).toContain('♥\ufe0e');
  });

  test('parada, los emotes de quien mira siguen yendo', () => {
    startLive();
    photosArrive();
    $('.stop').click();
    $('[data-emote=zzz]').click();
    run();
    expect(drawn).toContain('Zzz');
  });
});

test('si algo falla mientras se mueve, se queda la página quieta', () => {
  startLive();
  photosArrive();
  run();
  failing = true;
  expect(() => run()).toThrow('el lienzo se ha roto');
  expect(document.documentElement.classList.contains('live')).toBe(false);
  expect(document.documentElement.classList.contains('painted')).toBe(false);
  expect(windowIn('body')).toBe(0);
  failing = false;
  expect(() => run()).not.toThrow(); // y no vuelve a intentarlo
  expect(windowIn('body')).toBe(0);
});
