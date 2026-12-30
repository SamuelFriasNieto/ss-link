// @vitest-environment jsdom
// La página en marcha, arrancada sobre el HTML de verdad: que cada cosa se encuentre, se mueva de sitio y, si algo falla, quede quieta.
// jsdom no coloca ni pinta nada, así que las medidas, los lienzos y los vídeos son de mentira.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CALM, startLive } from '../src/live';
import { ACCEPTED, DARK } from '../src/live/moments';
import { CHAPTERS, gameAt, SCENES } from '../src/live/scenes';
import { $, mountPage, mountStyles } from './dom';

const VIEWPORT = 800;
/** Dónde empieza cada parte de la página, por su clase o su id, y lo que mide de alto. */
type Layout = Record<string, [top: number, height: number]>;
const LAYOUT: Layout = {
  pair: [330, 460],
  games: [900, 100],
  story: [1000, VIEWPORT * 4.4],
  board: [1060, 680],
  guide: [4600, 900],
  cards: [5000, 500],
  join: [5500, 700],
  faq: [6200, 800],
  closing: [7000, 600],
};
let layout = LAYOUT;
const boxOf = (el: Element) => Object.entries(layout).find(([name]) => el.id === name || el.classList.contains(name))?.[1];
/** Cuánto hay que bajar para estar en mitad de un capítulo (0 a 3). */
const inChapter = (i: number) => 1000 + VIEWPORT * 3.4 * ((i + 0.5) / 4);

let now = 0;
let frames: FrameRequestCallback[] = [];
let drawn: string[] = [];
/** Cada imagen pintada: en qué lienzo y lo que medía entonces, de dónde sale (una foto, un vídeo o, en el mosaico, un lienzo diminuto) y los recortes. */
let draws: { on: HTMLCanvasElement; width: number; image: Element; from: number[]; to: number[] }[] = [];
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
  for (const img of document.querySelectorAll('img'))
    Object.defineProperties(img, { complete: { value: true, configurable: true }, naturalWidth: { value: 2048, configurable: true } });
};
/** Como si ese clip ya hubiera llegado y fuera por el segundo `time`. */
const clipAt = (id: string, time: number) =>
  Object.defineProperties(document.querySelector<HTMLVideoElement>(`video[src$="media/${id}.mp4"]`)!, {
    readyState: { value: 4 },
    videoWidth: { value: 1024 },
    currentTime: { value: time, writable: true },
  });
const windowIn = (place: string) => document.querySelectorAll(`${place} .window.moving`).length;
/** Lo que pinta la ventana de `side` en el fotograma siguiente. */
const nextFrame = (side: string) => {
  draws = [];
  run(16);
  return draws.filter((d) => d.on === $(`.window.moving.${side} canvas`));
};

beforeEach(() => {
  mountPage();
  document.documentElement.classList.add('js', 'live');
  [now, frames, drawn, draws, failing] = [0, [], [], [], false];
  layout = LAYOUT;
  Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });

  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('scrollBy', ({ top }: { top: number }) => Object.defineProperty(window, 'scrollY', { value: scrollY + top, configurable: true }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    return new Proxy({} as Record<string, unknown>, {
      get: (of, name: string) =>
        of[name] ??
        ((...args: unknown[]) => {
          if (name === 'drawImage' && failing) throw new Error('el lienzo se ha roto');
          if (name === 'drawImage')
            draws.push({ on: this, width: this.width, image: args[0] as Element, from: args.slice(1, 5) as number[], to: args.slice(5) as number[] });
          if (name === 'fillText') drawn.push(String(args[0]));
          return { width: 10 };
        }),
      set: (of, name: string, value) => ((of[name] = value), true),
    }) as never;
  } as never);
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
    return boxOf(this)?.[1] ?? 40;
  });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(500);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(430);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const [top, height] = boxOf(this) ?? [400, 300];
    return new DOMRect(100, top - window.scrollY, 500, height);
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('al entrar', () => {
  test('las dos ventanas se ponen encima de las de la portada, y hasta que tienen algo pintado se siguen viendo las quietas', () => {
    const shown = () =>
      Array.from(document.querySelectorAll('#flight .window, .pair .window'), (w) => {
        const { visibility, opacity } = getComputedStyle(w);
        return visibility === 'visible' && opacity === '1' ? [w.classList.contains('moving') ? 'la que viaja' : 'la quieta'] : [];
      }).flat();
    mountStyles();
    startLive();
    run();
    expect(windowIn('.pair')).toBe(2);
    expect(shown()).toEqual(['la quieta', 'la quieta']);
    scrollToY(500);
    expect(windowIn('#flight')).toBe(2);
    expect(shown()).toEqual(['la quieta', 'la quieta']); // con una conexión lenta se puede bajar antes de que llegue la foto
    photosArrive();
    run();
    expect(shown()).toEqual(['la que viaja', 'la que viaja']);
    scrollToY(0);
    expect(shown()).toEqual(['la que viaja', 'la que viaja']);
  });

  test('un lector de pantalla sigue leyendo las quietas, con su descripción, y no las que viajan', () => {
    startLive();
    run();
    for (const w of document.querySelectorAll('.window.moving')) {
      expect(w.querySelector('img')).toBeNull();
      expect(w.querySelector('figcaption')!.getAttribute('aria-hidden')).toBe('true');
      expect(w.querySelector('.screen')!.getAttribute('aria-hidden')).toBe('true');
    }
    expect(document.querySelectorAll('.pair .window:not(.moving) img[alt*="Ana"]')).toHaveLength(2);
  });

  test('lo que la app enseña encima del juego solo se lee mientras está puesto', () => {
    mountStyles();
    startLive();
    photosArrive();
    const readable = () => ['.dialog', '.notice'].filter((part) => getComputedStyle($(`.window.moving ${part}`)).visibility === 'visible');
    for (const [y, expected] of [
      [0, []],
      [inChapter(0), []],
      [inChapter(1), ['.dialog']],
      [inChapter(3), ['.notice']],
      [6500, []],
    ] as const) {
      scrollToY(y);
      run(1000);
      expect(readable(), `y = ${y}`).toEqual(expected);
    }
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

describe('lo que pinta cada ventana', () => {
  // Las fotos de mentira miden 2048 de ancho: cuatro píxeles por cada uno de la consola. Los lienzos, dos.
  const [TOP, BELOW] = [0, 4 * 192];

  test('su mitad de la escena: Leo, la izquierda, y Ana, la derecha', () => {
    startLive();
    photosArrive();
    expect(nextFrame('leo').map((d) => [d.from, d.to])).toEqual([
      [
        [0, TOP, 1024, 768],
        [0, 0, 512, 384],
      ],
    ]);
    expect(nextFrame('ana').map((d) => [d.from, d.to])).toEqual([
      [
        [1024, TOP, 1024, 768],
        [0, 0, 512, 384],
      ],
    ]);
  });

  test('en el combate, también la pantalla de abajo', () => {
    startLive();
    photosArrive();
    scrollToY(inChapter(2));
    run(600);
    expect(nextFrame('ana').map((d) => [d.from, d.to])).toEqual([
      [
        [1024, TOP, 1024, 768],
        [0, 0, 512, 384],
      ],
      [
        [1024, BELOW, 1024, 768],
        [0, 384, 512, 384],
      ],
    ]);
  });

  test('mientras pasa la franja dorada, por encima sigue la portada y por debajo ya está el primer capítulo', () => {
    startLive();
    photosArrive();
    scrollToY(580);
    const [above, under, ...more] = nextFrame('leo');
    expect(more).toEqual([]);
    expect([above, under].map((d) => d.image.getAttribute('src'))).toEqual(['media/towns.webp', 'media/map.webp']);
    expect(above.to[3]).toBeGreaterThan(50);
    expect(under.to[1]).toBe(above.to[3]); // empieza donde acaba la otra
    expect(under.to[1] + under.to[3]).toBe(384);
  });

  test('al entrar en un capítulo, su clip desde el principio; con el movimiento parado, su mejor momento', () => {
    startLive();
    photosArrive();
    scrollToY(inChapter(0));
    const clip = (id: string) =>
      Object.defineProperty(document.querySelector<HTMLVideoElement>(`video[src="media/${id}.mp4"]`)!, 'currentTime', { value: 3.3, writable: true });
    const challenge = clip('challenge');
    scrollToY(inChapter(1));
    expect(challenge.currentTime).toBe(0);
    const battle = clip('battle');
    $('.stop').click();
    scrollToY(inChapter(2));
    expect(battle.currentTime).toBe(0.8);
  });

  test('si cambia de tamaño, ajusta el lienzo y lo pinta en el mismo fotograma: recién cambiado está vacío y se vería negro', () => {
    startLive();
    photosArrive();
    expect(nextFrame('leo')[0].width).toBe(2 * 256);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900);
    expect(nextFrame('leo').map((d) => d.width)).toEqual([4 * 256]);
    expect($<HTMLCanvasElement>('.window.moving.leo canvas').width).toBe(4 * 256);
  });
});

describe('el mosaico y lo que falta', () => {
  const blocky = () => {
    draws = [];
    run();
    return draws.some((d) => d.image instanceof HTMLCanvasElement);
  };

  test('el mosaico tapa los cortes del clip, pero no se queda puesto en su foto ni al parar', () => {
    startLive();
    photosArrive();
    expect(blocky()).toBe(false); // la foto es del segundo 0, y ahí hay un corte
    clipAt('towns', SCENES.towns.cuts[1]);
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

test.each([
  ['en', 'media/', 'Platinum', 'Ana · 2 tiles', 'Ana replies: Heart'],
  ['es', '../media/', 'Platino', 'Ana · 2 casillas', 'Ana contesta: Corazón'],
] as const)('la página en «%s» encuentra sus clips y habla en su idioma', (lang, media, platinum, follow, reply) => {
  mountPage(lang);
  document.documentElement.classList.add('js', 'live');
  startLive();
  photosArrive();
  run();
  expect(document.querySelector(`video[src="${media}towns.mp4"]`)).not.toBeNull();
  $('[data-emote=heart]').click();
  vi.advanceTimersByTime(1300);
  expect($('#reply').textContent).toBe(reply);
  clipAt('towns', SCENES.towns.cuts[1] + 1);
  run();
  expect($('.window.moving.leo figcaption span').textContent).toBe(platinum);
  scrollToY(inChapter(0));
  run(3000);
  expect(drawn).toContain(follow);
});

describe('el rótulo de cada ventana', () => {
  const labels = () => ['leo', 'ana'].map((side) => $(`.window.moving.${side} figcaption span`).textContent);

  test('dice de qué juego es lo que se ve, también cuando el clip pasa de uno a otro', () => {
    startLive();
    photosArrive();
    run();
    expect(labels()).toEqual(['SoulSilver', 'SoulSilver']);
    const [olivo, corazon] = SCENES.towns.cuts;
    const towns = clipAt('towns', corazon + 1);
    run();
    expect(labels()).toEqual(['Platinum', 'Platinum']);
    towns.currentTime = olivo + 1;
    run();
    expect(labels()).toEqual(['SoulSilver', 'SoulSilver']);
    for (const [i, id] of CHAPTERS.entries()) {
      scrollToY(inChapter(i));
      run(600);
      const game = gameAt(SCENES[id], 0);
      expect(labels(), id).toEqual([game, game]);
    }
  });

  test('al pasar de capítulo cambia con la imagen, a mitad del mosaico', () => {
    startLive();
    photosArrive();
    scrollToY(inChapter(0));
    scrollToY(inChapter(1));
    expect(labels()).toEqual(['SoulSilver', 'SoulSilver']);
    run(200);
    expect(labels()).toEqual(['Platinum', 'Platinum']);
  });

  test('de camino, es el de lo que más se ve: cambia cuando la franja dorada va por la mitad', () => {
    startLive();
    photosArrive();
    run();
    const towns = clipAt('towns', SCENES.towns.cuts[1] + 1); // Platino por encima de la franja y SoulSilver por debajo
    const seen = new Set<string | null>();
    for (let y = 200; y < 1000; y += 10) {
      scrollToY(y);
      const [first] = nextFrame('leo');
      if (windowIn('#flight') !== 2) continue;
      const above = first.image === towns ? first.to[3] : 0;
      expect(labels()[0], `y = ${y}`).toBe(above > 192 ? 'Platinum' : 'SoulSilver');
      seen.add(labels()[0]);
    }
    expect(seen.size).toBe(2);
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
    $('#chapter-3 a').dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    const { top } = vi.mocked(window.scrollTo).mock.calls[0][0 as never] as ScrollToOptions;
    scrollToY(top!);
    expect($('.chapter.on').id).toBe('chapter-3');
  });

  test('en una pantalla estrecha solo se ve un capítulo: al llegar con el teclado al título de otro, la página va a él', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {} }));
    startLive();
    scrollToY(inChapter(0));
    $('#chapter-1 a').focus();
    expect(window.scrollTo).not.toHaveBeenCalled(); // es el que ya se ve
    $('#chapter-2 a').focus();
    run();
    const { top } = vi.mocked(window.scrollTo).mock.calls[0][0 as never] as ScrollToOptions;
    scrollToY(top!);
    expect($('.chapter.on').id).toBe('chapter-2');
  });

  test('en una ancha se ven los cuatro títulos: pasar por ellos con el teclado no mueve la página', () => {
    startLive();
    scrollToY(inChapter(0));
    $('#chapter-2 a').focus();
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
    expect([no.textContent, join.textContent]).toEqual(['Not now', 'Join']);
    join.click();
    run();
    vi.advanceTimersByTime(1500);
    expect($('.board .dialog').classList.contains('on')).toBe(false);
    const { top } = vi.mocked(window.scrollTo).mock.calls[0][0 as never] as ScrollToOptions;
    scrollToY(top!);
    expect($('.chapter.on').id).toBe('chapter-3');
  });

  test('con el clip en marcha, «Unirme» lo lleva a la Poké Ball, y al combate se pasa con la pantalla ya negra', () => {
    startLive();
    photosArrive();
    scrollToY(inChapter(1));
    const clip = clipAt('challenge', SCENES.challenge.still);
    run();
    document.querySelectorAll<HTMLButtonElement>('.board .dialog button')[1].click();
    expect(clip.currentTime).toBe(ACCEPTED);
    vi.advanceTimersByTime((DARK - ACCEPTED) * 1000 - 20);
    expect(window.scrollTo).not.toHaveBeenCalled();
    vi.advanceTimersByTime(40);
    expect(window.scrollTo).toHaveBeenCalled();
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
    expect($('#reply').textContent).toBe('Ana replies: Heart');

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

describe('vuelve a la página quieta', () => {
  const expectQuiet = () => {
    expect([...document.documentElement.classList]).toEqual(['js']);
    expect(windowIn('body')).toBe(0);
    expect(document.querySelectorAll('.chapter.on, [aria-current]')).toHaveLength(0);
    expect(getComputedStyle($('.hint')).visibility).toBe('visible'); // en marcha se esconde al bajar
    expect(() => run()).not.toThrow(); // y no vuelve a intentarlo
    expect(windowIn('body')).toBe(0);
  };
  const topOf = (selector: string) => $(selector).getBoundingClientRect().top;
  beforeEach(mountStyles);

  test('si algo falla mientras se mueve, por el capítulo que se iba leyendo', () => {
    startLive();
    photosArrive();
    scrollToY(inChapter(2));
    failing = true;
    expect(() => run()).toThrow('el lienzo se ha roto');
    failing = false;
    expectQuiet();
    expect(topOf('#chapter-3')).toBe($('.bar').offsetHeight);
  });

  describe('si un móvil se gira y los capítulos ya no caben, o si piden menos movimiento, sigue por donde se iba leyendo', () => {
    /** Cuando la página se entera, el giro ya lo ha cambiado todo de sitio. */
    const TURNED: Layout = {
      ...{ story: [900, 4300], 'chapter-1': [1000, 1000], 'chapter-2': [2000, 1000], 'chapter-3': [3000, 1000], 'chapter-4': [4000, 1000] },
      ...{ guide: [5200, 700], join: [5900, 500], faq: [6400, 600], closing: [7000, 500] },
    };
    const turnAt = (y: number) => {
      const calm = Object.assign(new EventTarget(), { matches: false });
      vi.stubGlobal('matchMedia', (query: string) => (query === CALM ? calm : { matches: false }));
      startLive();
      photosArrive();
      scrollToY(y);
      layout = TURNED;
      calm.matches = true;
      calm.dispatchEvent(new Event('change'));
      expectQuiet();
    };

    test.each([1, 2, 3, 4])('el capítulo %i, justo debajo de la barra', (n) => {
      turnAt(inChapter(n - 1));
      expect(topOf(`#chapter-${n}`)).toBe($('.bar').offsetHeight);
    });

    test.each(['guide', 'join', 'faq', 'closing'])('más abajo (%s), a la misma altura', (part) => {
      turnAt(LAYOUT[part][0] + 120);
      expect(topOf(`.${part}`)).toBe(-120);
    });

    test('antes de llegar a los capítulos, donde estaba', () => {
      turnAt(200);
      expect(scrollY).toBe(200);
    });
  });
});
