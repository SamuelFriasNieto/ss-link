import { useEffect, useRef } from 'react';

/**
 * Tras usar un control con el ratón, el teclado vuelve al juego: si no, las flechas moverían el deslizador y Enter (que
 * es Start) pulsaría el botón. Quien llega con el tabulador se queda donde está.
 *
 * Hay que devolverlo dos veces: al soltar (tras arrastrar un deslizador puede no haber clic) y tras el clic. Si se ha
 * pulsado el icono o el texto de un control, es después de soltar cuando el navegador le da el foco y otro clic.
 * En un campo de texto no vuelve: se está escribiendo. Tampoco con un diálogo abierto, que es quien recibe las teclas.
 */
export function useFocusBack<E extends HTMLElement>(focusGame: () => void) {
  const bar = useRef<E>(null);
  const byMouse = useRef(false);
  const focus = useRef(focusGame);
  focus.current = focusGame;
  /** Un desplegable abierto espera a que se elija algo. */
  const back = () => {
    if (byMouse.current && !openSelect(document.activeElement) && !keepsFocus(document.activeElement)) focus.current();
  };
  useEffect(() => {
    const inside = (e: Element) => !!bar.current?.contains(e);
    let pressed = false;
    const down = (e: Event) => {
      const target = e.target as Element;
      byMouse.current = inside(target);
      // El desplegable no cuenta: se abre al pulsar, y si se suelta dentro de su lista no llega ningún aviso.
      pressed = byMouse.current && !isSelect(target);
    };
    // En toda la ventana: se puede soltar fuera de los controles.
    const up = () => {
      if (pressed) back();
      pressed = false;
    };
    // Desde que se usa el teclado, el foco es suyo. Salvo en un desplegable que se tocó con el ratón y se dejó como
    // estaba: esa tecla era para el juego, y no debe cambiarlo. Tampoco cuentan las que se pulsan sin soltar el ratón ni
    // las que ya venían pulsadas (correr mientras se baja el volumen): siguen siendo del juego.
    const key = (event: Event) => {
      const e = event as globalThis.KeyboardEvent;
      const target = e.target as Element;
      if (!byMouse.current || openSelect(target) || keepsFocus(target)) return;
      const held = pressed || e.repeat;
      if (e.code !== 'Tab' && (held || isSelect(target)) && inside(target)) {
        e.preventDefault();
        if (!pressed) back(); // a medio arrastrar, quitarle el foco al deslizador lo soltaría
      }
      if (!held) byMouse.current = false;
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('click', back);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('click', back);
    };
  }, []);
  return {
    ref: bar,
    /** Para los desplegables: al elegir, el foco vuelve. */
    after:
      <E,>(run: (e: E) => void) =>
      (e: E) => {
        run(e);
        if (byMouse.current && !keepsFocus(document.activeElement)) focus.current();
      },
  };
}

/** Donde se escribe: no las casillas ni los deslizadores. */
const isTextField = (e: Element | null) => e?.tagName === 'INPUT' && ['search', 'text'].includes((e as HTMLInputElement).type);
const keepsFocus = (e: Element | null) => isTextField(e) || !!e?.closest('[aria-modal=true]');
const isSelect = (e: Element | null) => e?.tagName === 'SELECT';

/** ¿Es un desplegable con la lista abierta? Entonces el teclado es para elegir en ella. */
function openSelect(e: Element | null): boolean {
  try {
    return isSelect(e) && e!.matches(':open');
  } catch {
    return false; // donde no se entiende `:open` (los tests)
  }
}
