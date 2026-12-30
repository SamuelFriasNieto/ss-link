// La página en marcha: dos ventanas que bajan con quien lee, los momentos de cada capítulo, los emotes y la luz. Va encima de la
// página quieta sin cambiar lo que se lee, y si algo falla se quita y queda la quieta.
import { setUpCards } from '../cards';
import { texts } from '../texts';
import { Clips } from './clips';
import { curtain, type Frame, flightRect, HERO_CROP, type Place, placeWindows, readScroll } from './layout';
import { Light } from './light';
import { clamp } from './math';
import { ACCEPTED, Cues, CUES, DARK, dialogAt, noticeAt, seenIn, type Spot, type Stage } from './moments';
import { type Bubble, type EmoteId, REPLIES } from './overlay';
import { type Chapter, CHAPTERS, gameAt, SCENE_IDS, SCENES, SIDES, type SceneId, type Side } from './scenes';
import { burst, spark } from './sparks';
import { rest, springTo } from './spring';
import { MovingWindow } from './window';

/** Con la foto en lugar del clip, lo que tarda en salir lo que la app enseña encima: por si el clip está a punto de llegar. */
const PATIENCE = 900;
/** El primer emote que sale solo, cada cuánto salen los demás y cuánto se espera si quien mira acaba de mandar uno. */
const [FIRST_EMOTE, EMOTE_EVERY, EMOTE_REST] = [2100, 5600, 9000];
const ALONE: readonly EmoteId[] = ['heart', 'smile', 'exclamation', 'zzz', 'check'];
/** Cuándo se queda quieta: si el sistema pide menos movimiento, o si la ventana es tan baja que los capítulos no caben. */
export const CALM = '(prefers-reduced-motion: reduce), (max-height: 540px)';

export function startLive(): void {
  const root = document.documentElement;
  const $ = <E extends HTMLElement = HTMLElement>(selector: string, from: ParentNode = document) => from.querySelector<E>(selector)!;
  const each = <T>(make: (side: Side) => T): Record<Side, T> => ({ leo: make('leo'), ana: make('ana') });

  const bar = $('.bar');
  const pair = $('.pair');
  const strip = $('.games');
  const story = $('.story');
  const stage = $('.stage');
  const board = $('.board');
  const flight = $('#flight');
  const guide = $('.guide');
  const closing = $('.closing');
  const items = Array.from(document.querySelectorAll<HTMLElement>('.chapter'));
  /** Lo que viene después de la historia. */
  const after = [guide, $('.join'), $('.faq'), closing];
  /** Lo de la portada que se desvanece al empezar a bajar. */
  const fading = [$('.emotes'), $('.hint')];
  const narrow = matchMedia('(max-width: 799px)');
  const slots = { hero: each((side) => $(`.slot.${side}`, pair)), closing: each((side) => $(`.slot.${side}`, closing)) };

  // Los vídeos nunca se ven: se pintan en los lienzos. Van en la página, y no sueltos, porque algún navegador solo mueve los que ve.
  const reel = document.createElement('div');
  reel.style.cssText = 'position: fixed; left: 0; top: 0; width: 2px; height: 2px; overflow: hidden; opacity: 0.01; pointer-events: none';
  reel.setAttribute('aria-hidden', 'true');
  const byScene = <T>(make: (id: SceneId) => T) => Object.fromEntries(SCENE_IDS.map((id) => [id, make(id)])) as Record<SceneId, T>;
  const clips = new Clips(
    byScene(() => {
      const video = document.createElement('video');
      video.muted = video.loop = video.playsInline = true;
      video.preload = 'none';
      reel.append(video);
      return video;
    }),
    byScene((id) => $<HTMLImageElement>(id === 'towns' ? '.pair img' : `.chapter[data-chapter=${id}] img`)),
  );
  document.body.append(reel);

  const windows = each((side) => new MovingWindow(side, $('.window', slots.hero[side]), clips));
  const light = new Light($<HTMLCanvasElement>('#light canvas'));
  const cards = setUpCards();

  // Lo que la app enseña encima del juego, copiado de la página quieta; aquí el aviso tiene botones de verdad.
  const dialog = $('.chapter .dialog').cloneNode(true) as HTMLElement;
  const notice = $('.chapter .notice').cloneNode(true) as HTMLElement;
  for (const part of [dialog, notice]) {
    part.classList.remove('on');
    part.removeAttribute('aria-hidden');
  }
  const [refuse, join] = Array.from(dialog.querySelectorAll('span'), (span) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = span.textContent;
    span.replaceWith(button);
    return button;
  });
  windows.ana.el.append(dialog);
  windows.leo.el.append(notice);

  let running = true;
  let stopped = false;
  let place: Place | null = null;
  let chapter: Chapter | null = null;
  /** De la historia en adelante, lo que se leía en el último fotograma y a qué altura de la pantalla ha de seguir si se queda quieta. */
  let reading: { part: HTMLElement; top: number } | null = null;
  let enteredAt = 0;
  let cues = new Cues([]);
  /** Han contestado al aviso: no vuelve a salir hasta la siguiente vuelta del clip. */
  let answered = false;
  let bubbles: Bubble[] = [];
  let frame: Frame = { caption: 40, pad: 8 };
  let last = 0;

  /* ---------- Medidas ---------- */

  let pageWidth = 0;
  function measure(): void {
    frame = { caption: $('figcaption', windows.leo.el).offsetHeight, pad: windows.leo.screen.offsetLeft };
    guide.style.setProperty('--stick', `${Math.min(0, innerHeight - guide.offsetHeight)}px`);
    if (innerWidth === pageWidth) return; // solo ha cambiado el alto: en un móvil, la barra del navegador al bajar
    pageWidth = innerWidth;
    for (const side of SIDES) windows[side].motion = null;
  }

  /* ---------- Las ventanas ---------- */

  function moveTo(next: Place): void {
    if (next === place) return;
    place = next;
    for (const side of SIDES) {
      const w = windows[side];
      if (next === 'hero' || next === 'closing') {
        slots[next][side].append(w.el);
        w.fill();
        w.show('towns');
      } else {
        (next === 'flight' ? flight : board).append(w.el);
        if (next !== 'board') continue;
        w.show(chapter!);
        w.crop(0);
      }
    }
    if (next !== 'board') hideNews();
  }

  function hideNews(): void {
    for (const part of [dialog, notice]) part.classList.remove('on');
  }

  /* ---------- Lo que va de una partida a la otra ---------- */

  const pixel = () => windows.leo.width / 256;
  const onPage = ({ side, at }: Spot) => windows[side].point(at);
  function say(side: Side, emote: EmoteId): void {
    bubbles = [...bubbles.filter((b) => b.side !== side), { side, emote, at: last }];
  }

  /* ---------- Capítulos ---------- */

  /** Señala en la lista el capítulo de ahora, o ninguno. */
  function mark(current: Chapter | null): void {
    for (const item of items) {
      const on = item.dataset.chapter === current;
      item.classList.toggle('on', on);
      const link = $('h3 a', item);
      if (on) link.setAttribute('aria-current', 'step');
      else link.removeAttribute('aria-current');
    }
  }

  function enter(next: Chapter, t: number): void {
    const first = chapter === null;
    chapter = next;
    enteredAt = t;
    mark(next);
    cues = new Cues(CUES[next]);
    answered = false;
    hideNews();
    if (!first) {
      bubbles = [];
      clips.seek(next, stopped ? SCENES[next].still : 0); // parada, cada capítulo se ve en su mejor momento
    }
    if (place === 'board') for (const side of SIDES) windows[side].change(next, t);
  }

  function goTo(target: Chapter): void {
    const travel = story.offsetHeight - stage.offsetHeight;
    scrollTo({ top: scrollY + story.getBoundingClientRect().top + ((CHAPTERS.indexOf(target) + 0.3) / CHAPTERS.length) * travel, behavior: 'smooth' });
  }

  function tell(t: number): void {
    const now = clips.time(chapter!);
    const moving = clips.moves(chapter!);
    if (moving && !stopped) {
      const stageNow: Stage = {
        spark: (from, to, color) => spark(onPage(from), onPage(to), color, pixel()),
        burst: (at, color) => burst(onPage(at), color, pixel()),
        bubble: say,
        flash: (side) => windows[side].flash(t),
      };
      const { looped, due } = cues.advance(now);
      if (looped) answered = false;
      for (const cue of due) cue(stageNow);
    }
    const ready = moving || t - enteredAt > PATIENCE;
    const asking = ready && chapter === 'challenge' && !answered ? dialogAt(now) : 'hidden';
    dialog.classList.toggle('on', asking !== 'hidden');
    join.classList.toggle('pressed', asking === 'pressed');
    notice.classList.toggle('on', ready && chapter === 'medal' && noticeAt(now));
  }

  for (const item of items) {
    const link = $('h3 a', item);
    const id = item.dataset.chapter as Chapter;
    link.addEventListener('click', (e) => {
      if (!running) return; // quieta, el enlace vale tal cual
      e.preventDefault();
      goTo(id);
    });
    // En una pantalla estrecha solo se ve el capítulo de ahora: que el teclado no se quede en un título escondido.
    link.addEventListener('focus', () => running && narrow.matches && id !== chapter && goTo(id));
  }
  refuse.addEventListener('click', () => {
    answered = true;
  });
  join.addEventListener('click', () => {
    answered = true;
    const moving = clips.moves('challenge') && !stopped;
    if (moving) clips.seek('challenge', ACCEPTED);
    setTimeout(() => chapter === 'challenge' && goTo('battle'), moving ? (DARK - ACCEPTED) * 1000 : 0);
  });

  /* ---------- Emotes ---------- */

  const buttons = Array.from(document.querySelectorAll<HTMLElement>('.emotes button'));
  const buttonOf = (emote: EmoteId) => buttons.find((b) => b.dataset.emote === emote)!;
  const middleOf = (el: HTMLElement) => {
    const { left, top, width, height } = el.getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2 };
  };
  let replying = 0;
  let touchedAt = -Infinity;
  let nextAlone = Infinity;
  let turn = 0;

  /** El bocadillo en las dos partidas y la chispa que lo lleva de una a otra, pasando por su botón si está a la vista. */
  function send(from: Side, emote: EmoteId): void {
    const to = from === 'leo' ? 'ana' : 'leo';
    const button = place === 'hero' ? buttonOf(emote) : undefined;
    const game = gameAt(SCENES.towns, clips.time('towns'));
    say(from, emote);
    spark(onPage(seenIn(game, from, from)), onPage(seenIn(game, to, from)), from === 'leo' ? 'gold' : 'silver', pixel(), button && middleOf(button));
    if (!button) return;
    button.classList.add('lit');
    setTimeout(() => button.classList.remove('lit'), 900);
  }
  const paired = () => place === 'hero' || place === 'closing';
  function greet(emote: EmoteId, asked: boolean): void {
    send('leo', emote);
    clearTimeout(replying);
    replying = window.setTimeout(() => {
      if (!running || !paired() || (stopped && !asked)) return;
      send('ana', REPLIES[emote]);
      if (asked) $('#reply').textContent = texts().replies(buttonOf(REPLIES[emote]).title);
    }, 1250);
  }
  function greetAsked(emote: EmoteId): void {
    touchedAt = last;
    $('#reply').textContent = '';
    greet(emote, true);
  }
  for (const button of buttons) button.addEventListener('click', () => greetAsked(button.dataset.emote as EmoteId));
  addEventListener('keydown', (e) => {
    const button = buttons[Number(e.key) - 1];
    if (!button || !running || e.repeat || e.ctrlKey || e.altKey || e.metaKey || !paired() || document.querySelector('dialog[open]')) return;
    greetAsked(button.dataset.emote as EmoteId);
  });

  /* ---------- Parar ---------- */

  const stop = $('.stop');
  stop.addEventListener('click', () => {
    stopped = !stopped;
    stop.setAttribute('aria-pressed', String(stopped));
  });

  /* ---------- Cada fotograma ---------- */

  function tick(t: number): void {
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    const viewport = stage.offsetHeight; // `100svh`: no baila cuando un móvil esconde su barra
    const pairBox = pair.getBoundingClientRect();
    const storyBox = story.getBoundingClientRect();
    const closingTop = closing.getBoundingClientRect().top;
    const scroll = readScroll({
      viewport,
      bar: bar.offsetHeight,
      pair: { top: pairBox.top, height: pairBox.height, start: pairBox.top + scrollY },
      story: { top: storyBox.top, height: storyBox.height },
      closing: closingTop,
    });
    const telling = scroll.place === 'board' && !scroll.past;
    reading = telling ? { part: items[CHAPTERS.indexOf(scroll.chapter)], top: bar.offsetHeight } : null;
    if (scroll.past) {
      for (const part of after) {
        const { top } = part.getBoundingClientRect();
        if (top < viewport / 2) reading = { part, top };
      }
    }
    if (scroll.chapter !== chapter) enter(scroll.chapter, t);
    moveTo(scroll.place);
    items.forEach((item, i) => item.style.setProperty('--read', clamp(scroll.progress * items.length - i).toFixed(3)));
    const shown = clamp(1 - scroll.flight * 7);
    for (const el of fading) {
      el.style.opacity = String(shown);
      el.style.visibility = shown ? '' : 'hidden';
    }

    /** Las escenas que se ven, y por dónde pasa el telón en cada ventana. */
    let seen: SceneId[] = [];
    const curtains: Record<Side, number | null> = { leo: null, ana: null };
    if (place === 'flight') {
      const origin = board.getBoundingClientRect();
      const targets = placeWindows('map', { w: board.clientWidth, h: board.clientHeight }, frame, narrow.matches);
      const stripBox = strip.getBoundingClientRect();
      for (const side of SIDES) {
        const w = windows[side];
        const from = slots.hero[side].getBoundingClientRect();
        const to = targets[side];
        const r = flightRect(
          { x: from.left, y: from.top, w: from.width, h: from.height },
          { ...to, x: to.x + origin.left, y: to.y + origin.top },
          scroll.flight,
        );
        w.motion = rest(to);
        w.place(r, side === 'ana');
        const soft = scroll.flight * scroll.flight * (3 - 2 * scroll.flight);
        const shift = narrow.matches ? HERO_CROP[side] * (r.w - 2 * frame.pad) * (1 - soft) : 0;
        w.crop(shift);
        curtains[side] = curtain(stripBox.top + stripBox.height / 2, r, frame, shift);
      }
      seen = ['towns', 'map'];
    } else if (telling) {
      const targets = placeWindows(chapter!, { w: board.clientWidth, h: board.clientHeight }, frame, narrow.matches);
      for (const side of SIDES) {
        const w = windows[side];
        w.motion ??= rest(targets[side]);
        springTo(w.motion, targets[side], dt);
        w.place(w.motion.at, (chapter === 'medal') === (side === 'leo'));
      }
      tell(t);
      seen = windows.leo.changing(t) ? [chapter!, windows.leo.previous!] : [chapter!];
    } else if (place === 'hero' || (place === 'closing' && closingTop < viewport)) {
      seen = ['towns'];
      if (t > nextAlone && !stopped) {
        nextAlone = t + EMOTE_EVERY;
        if (t - touchedAt > EMOTE_REST) greet(ALONE[turn++ % ALONE.length], false);
      }
    }

    // Cada clip, al acercarse a su escena: el primero, con el primer gesto de bajar; los demás, un capítulo antes.
    if (scrollY > 0) clips.load('map');
    if (place === 'board') for (const id of CHAPTERS.slice(0, CHAPTERS.indexOf(chapter!) + 2)) clips.load(id);
    // Con el aviso cogido con el teclado, el clip espera: si no, se cerraría antes de poder contestar.
    clips.play(stopped || dialog.matches('.on:focus-within') ? [] : seen);

    if (seen.length) {
      const painted = SIDES.map((side) => windows[side].paint(t, curtains[side], bubbles));
      if (painted.every(Boolean)) root.classList.add('painted');
      light.follow(
        t,
        clips.picture(place === 'flight' && scroll.flight > 0.5 ? 'map' : windows.leo.scene),
        windows.leo.el.getBoundingClientRect(),
        windows.ana.el.getBoundingClientRect(),
      );
    } else light.hide();
    cards.rise(narrow.matches ? null : innerHeight);
  }

  /** Se acabó el movimiento: queda la página quieta. Así mide otra cosa, y al girar un móvil también: se deja a la vista lo que se leía. */
  function quit(): void {
    running = false;
    root.classList.remove('live', 'painted');
    for (const side of SIDES) windows[side].el.remove();
    reel.remove();
    light.hide();
    cards.rise(null);
    mark(null);
    for (const el of fading) el.removeAttribute('style');
    if (reading) scrollBy({ top: reading.part.getBoundingClientRect().top - reading.top, behavior: 'instant' });
  }

  function loop(t: number): void {
    if (!running) return;
    requestAnimationFrame(loop);
    try {
      tick(t);
    } catch (e) {
      quit();
      throw e;
    }
  }

  const calm = matchMedia(CALM);
  calm.addEventListener('change', () => running && calm.matches && quit());
  addEventListener('resize', () => running && measure());
  for (const type of ['click', 'keydown', 'touchend']) addEventListener(type, () => running && clips.touched(), { passive: true });

  clips.load('towns');
  moveTo('hero');
  measure();
  requestAnimationFrame((t) => {
    last = t;
    nextAlone = t + FIRST_EMOTE;
    loop(t);
  });
}
