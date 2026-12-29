// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { setUpDownload } from '../src/download';
import { $, LANGS, mountPage } from './dom';

const SITE = 'https://ss-link-app.vercel.app/';
const showModal = vi.fn();
const close = vi.fn();
const settle = () => new Promise((r) => setTimeout(r));

/** Prepara la página en ese sistema y pulsa un enlace: dice si el navegador seguiría el enlace (la descarga). */
function setup(system: 'windows' | 'other', nav: Partial<Navigator> = {}) {
  document.documentElement.dataset.system = system;
  setUpDownload(nav as Navigator);
  return (selector: string) => {
    let followed = false;
    // Lo último que oye el clic: apunta si alguien lo ha parado, y no deja salir a jsdom de la página.
    const end = (e: Event) => {
      followed = !e.defaultPrevented;
      e.preventDefault();
    };
    window.addEventListener('click', end, { once: true });
    $(selector).click();
    return followed;
  };
}

beforeEach(() => {
  mountPage();
  vi.clearAllMocks();
  Object.assign($('#help'), { showModal, close });
});

describe('en Windows', () => {
  test('descarga y abre la ayuda, desde cualquiera de los tres botones', () => {
    const click = setup('windows');
    for (const button of ['.bar [data-download]', '.intro [data-download]', '.closing [data-download]']) expect(click(button)).toBe(true);
    expect(showModal).toHaveBeenCalledTimes(3);
  });

  test('un clic fuera de la ayuda la cierra; dentro, no', () => {
    const click = setup('windows');
    click('#help h2');
    expect(close).not.toHaveBeenCalled();
    click('#help');
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe('en lo demás', () => {
  test('comparte la dirección de la web, no el instalador', async () => {
    const share = vi.fn(async () => {});
    const click = setup('other', { share });
    expect(click('.intro [data-download]')).toBe(false);
    await settle();
    expect(share).toHaveBeenCalledWith({ title: 'ss-link', text: 'DS and 3DS Pokémon games with friends, over the internet. For PC.', url: SITE });
    expect(showModal).not.toHaveBeenCalled();
    expect($('#toast').textContent).toBe('');
  });

  test('si se arrepiente y cierra el menú de compartir, no pasa nada', async () => {
    const writeText = vi.fn();
    const share = vi.fn(async () => Promise.reject(Object.assign(new Error('no'), { name: 'AbortError' })));
    setup('other', { share, clipboard: { writeText } as unknown as Clipboard })('.intro [data-download]');
    await settle();
    expect(writeText).not.toHaveBeenCalled();
    expect($('#toast').textContent).toBe('');
  });

  test('sin menú de compartir, o si falla, la copia y lo dice', async () => {
    const writeText = vi.fn(async () => {});
    const clipboard = { writeText } as unknown as Clipboard;
    setup('other', { clipboard })('.bar [data-download]');
    await settle();
    expect(writeText).toHaveBeenCalledWith(SITE);
    expect($('#toast').textContent).toBe('Link copied. Open it on your PC.');
    expect($('#toast').classList.contains('on')).toBe(true);

    mountPage();
    setup('other', { clipboard, share: async () => Promise.reject(new Error('no se puede')) })('.bar [data-download]');
    await settle();
    expect(writeText).toHaveBeenCalledTimes(2);
  });

  test('si tampoco puede copiarla, la enseña para escribirla', async () => {
    setup('other', {})('.bar [data-download]');
    await settle();
    expect($('#toast').textContent).toBe('Open ss-link-app.vercel.app on your PC.');
  });

  test('desde la página en español, manda la página en español y lo dice en español', async () => {
    mountPage('es');
    const share = vi.fn(async () => {});
    setup('other', { share })('.intro [data-download]');
    await settle();
    expect(share).toHaveBeenCalledWith({ title: 'ss-link', text: 'Pokémon de DS y 3DS con amigos, por internet. Para el PC.', url: `${SITE}es/` });

    mountPage('es');
    setup('other', {})('.bar [data-download]');
    await settle();
    expect($('#toast').textContent).toBe('Abre ss-link-app.vercel.app/es en el PC.');

    mountPage('es');
    setup('other', { clipboard: { writeText: async () => {} } as unknown as Clipboard })('.bar [data-download]');
    await settle();
    expect($('#toast').textContent).toBe('Enlace copiado. Ábrelo en el PC.');
  });

  test.each(LANGS)('los tres botones y el enlace pequeño se encuentran en la página «%s»', (lang) => {
    mountPage(lang);
    Object.assign($('#help'), { showModal, close });
    const click = setup('windows');
    for (const link of ['.bar [data-download]', '.intro [data-download]', '.closing [data-download]', '.intro small a.other']) expect(click(link)).toBe(true);
    expect(showModal).toHaveBeenCalledTimes(4);
  });

  test('el enlace pequeño baja el instalador de todas formas, con su ayuda', () => {
    expect(setup('other')('.intro small a')).toBe(true);
    expect(showModal).toHaveBeenCalledTimes(1);
  });
});
