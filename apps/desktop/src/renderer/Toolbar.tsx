// La barra del emulador (ADR 0022): estados de guardado (ADR 0025), velocidad, sonido, hora del juego (ADR 0026), ajustes,
// pantallas y la columna. Es de la app, no de un juego: existe sin ROM.
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { SPEEDS, type DayTime, type StatesInfo } from '../engine/protocol';
import { ago, clock } from './ago';
import { ClockIcon, ColumnIcon, FullscreenIcon, GameIcon, LayoutIcon, MutedIcon, ScreensIcon, SettingsIcon, SizeIcon, SoundIcon, SpeedIcon, SplitIcon, StateIcon, SwapIcon, UndoIcon } from './icons';
import type { ToolId } from './layout';
import { PRESETS, presetOf, SIZE, SPLIT, swap, withPreset, type PresetId } from './screen-layout';
import type { Settings } from './settings';

export interface ToolbarProps {
  /** Con la ventana Ajustes abierta, la barra no recibe foco ni clics. */
  inert?: boolean;
  /** El juego cargado, con la fecha de su último guardado (null: nunca) y si el sonido se le puede quedar a 1×. */
  game: { label: string; path: string; savedAt: number | null; keepsSound: boolean } | null;
  /** Lo que pasa mientras no hay juego («Cargando…»). */
  status: string;
  onPick(): void;
  settings: Settings;
  onChange(patch: Partial<Settings>): void;
  /** A qué velocidad va de verdad el juego, si se sabe. */
  realSpeed: number | null;
  twoScreens: boolean;
  onFullscreen(): void;
  /** Devuelve el teclado al juego. */
  focusGame(): void;
  /** Los huecos de estados de guardado de este juego (ADR 0025); null sin juego. */
  states: StatesInfo | null;
  /** Guarda o carga el hueco elegido, o deshace la última carga. */
  onState(action: StateAction): void;
  /** Abre la ventana Ajustes. */
  onSettings(): void;
  /** Los controles de las funcionalidades (`IN_TOOLBAR`, en features.ts). */
  extras?: ReactNode;
}

export type StateAction = 'save' | 'load' | 'undo';

/** Si la velocidad real se queda por debajo de esta parte de la elegida, se dice. */
const FALLS_SHORT = 0.95;
export const times = (speed: number) => `${speed.toLocaleString('es', { maximumFractionDigits: 1 })}×`;

export function Toolbar(p: ToolbarProps) {
  const { settings: s, onChange } = p;
  const toGame = useFocusBack(p.focusGame);
  const shown = (id: ToolId) => !s.hiddenTools.includes(id);
  const slow = p.realSpeed !== null && s.speed > 1 && p.realSpeed < s.speed * FALLS_SHORT;
  return (
    <header className="toolbar" inert={p.inert} {...toGame.root}>
      <Game {...p} />
      {shown('states') && <States states={p.states} slot={s.stateSlot} onPick={(stateSlot) => onChange({ stateSlot })} onState={p.onState} />}
      <span className="divider" />
      {shown('speed') && (
        <label className="control" title="Velocidad del juego (teclas , y .)">
          <SpeedIcon />
          <select aria-label="Velocidad" value={s.speed} onChange={toGame.after((e) => onChange({ speed: Number(e.target.value) }))}>
            {SPEEDS.map((speed) => (
              <option key={speed} value={speed}>
                {times(speed)}
              </option>
            ))}
          </select>
          {slow && (
            <span className="warn" title="Tu PC no llega a la velocidad elegida con este juego">
              va a {times(p.realSpeed!)}
            </span>
          )}
        </label>
      )}
      {shown('sound') && <Sound settings={s} onChange={onChange} keepsSound={p.game?.keepsSound ?? true} />}
      {/* Con una hora fija sale siempre: nadie debe quedarse de noche sin darse cuenta. */}
      {(shown('time') || s.timeOfDay !== null) && <TimeOfDay time={s.timeOfDay} onPick={(timeOfDay) => onChange({ timeOfDay })} />}
      {/* No saben nada de la barra: es ella quien devuelve el teclado al juego cuando se elige en uno. */}
      <div className="extras" onChange={toGame.after(() => {})}>
        {p.extras}
      </div>
      {shown('fullscreen') && (
        <button type="button" aria-label="Pantalla completa" title="Pantalla completa (Esc para salir)" onClick={p.onFullscreen}>
          <FullscreenIcon />
        </button>
      )}
      <button type="button" aria-label="Ajustes" title="Ajustes: controles y lo demás" onClick={p.onSettings}>
        <SettingsIcon />
      </button>
      {shown('screens') && <Screens settings={s} onChange={onChange} twoScreens={p.twoScreens} after={toGame.after} />}
      {shown('column') && (
        <button
          type="button"
          className="column-toggle"
          aria-label={s.column ? 'Ocultar la columna' : 'Mostrar la columna'}
          aria-expanded={s.column}
          aria-controls="side"
          title={s.column ? 'Ocultar la columna de la derecha: el juego ocupa su hueco' : 'Mostrar la columna de la derecha'}
          onClick={() => onChange({ column: !s.column })}
        >
          <ColumnIcon />
        </button>
      )}
    </header>
  );
}

/**
 * Tras usar un control con el ratón, el teclado vuelve al juego: si no, las flechas moverían el deslizador y Enter (que
 * es Start) pulsaría el botón. Quien llega con el tabulador se queda donde está.
 *
 * Hay que devolverlo dos veces: al soltar (tras arrastrar un deslizador puede no haber clic) y tras el clic. Si se ha
 * pulsado el icono o el texto de un control, es después de soltar cuando el navegador le da el foco y otro clic.
 */
function useFocusBack(focusGame: () => void) {
  const bar = useRef<HTMLElement>(null);
  const byMouse = useRef(false);
  const focus = useRef(focusGame);
  focus.current = focusGame;
  /** Un desplegable abierto espera a que se elija algo. */
  const back = () => {
    if (byMouse.current && !openSelect(document.activeElement)) focus.current();
  };
  useEffect(() => {
    let pressed = false;
    const down = (e: Event) => {
      const target = e.target as Element;
      byMouse.current = !!bar.current?.contains(target);
      // El desplegable no cuenta: se abre al pulsar, y si se suelta dentro de su lista no llega ningún aviso.
      pressed = byMouse.current && !isSelect(target);
    };
    // En toda la ventana: se puede soltar fuera de la barra.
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
      if (!byMouse.current || openSelect(target)) return;
      const held = pressed || e.repeat;
      if (e.code !== 'Tab' && (held || isSelect(target)) && bar.current?.contains(target)) {
        e.preventDefault();
        if (!pressed) back(); // a medio arrastrar, quitarle el foco al deslizador lo soltaría
      }
      if (!held) byMouse.current = false;
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      window.removeEventListener('keydown', key, true);
    };
  }, []);
  return {
    root: { ref: bar, onClick: back },
    /** Para los desplegables: al elegir, el foco vuelve. */
    after:
      <E,>(run: (e: E) => void) =>
      (e: E) => {
        run(e);
        if (byMouse.current) focus.current();
      },
  };
}

const isSelect = (e: Element | null) => e?.tagName === 'SELECT';

/** ¿Es un desplegable con la lista abierta? Entonces el teclado es para elegir en ella. */
function openSelect(e: Element | null): boolean {
  try {
    return isSelect(e) && e!.matches(':open');
  } catch {
    return false; // donde no se entiende `:open` (los tests)
  }
}

function Game({ game, status, onPick }: ToolbarProps) {
  const now = useNow(30_000, game?.savedAt);
  if (!game) {
    return (
      <>
        <button type="button" disabled={!!status} onClick={onPick}>
          <GameIcon />
          Cargar ROM
        </button>
        {status && <span className="muted status">{status}</span>}
      </>
    );
  }
  return (
    <>
      <button type="button" aria-label={`Cambiar de juego · ${game.label}`} title={`${game.path}\nCambiar de juego`} onClick={onPick}>
        <GameIcon />
        <span className="status">{game.label}</span>
        <span>Cambiar de juego</span>
      </button>
      <span className="muted" title="La última vez que guardaste dentro del juego">
        {game.savedAt === null ? 'Sin guardar' : `Guardado ${ago(game.savedAt, now)}`}
      </span>
    </>
  );
}

/** La hora, al día cada `every` milisegundos y cada vez que cambia `key`. */
function useNow(every: number, key: unknown): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(id);
  }, [every, key]);
  return now;
}

/** Un botón con un panel debajo, que se cierra con Esc o al pulsar fuera. */
function useMenu() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Lo que tenía el foco desaparece: quien va con el teclado se queda en el botón que abre el panel.
      if (box.current?.contains(document.activeElement)) box.current.querySelector<HTMLElement>('[aria-expanded]')?.focus();
      setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', escape);
    };
  }, [open]);
  return { open, setOpen, box };
}

/** Los estados de guardado. Elegir un hueco solo lo elige; guardar en uno ocupado no pregunta, como en LinkCable. */
function States({ states, slot, onPick, onState }: { states: StatesInfo | null; slot: number; onPick(slot: number): void; onState(action: StateAction): void }) {
  const { open, setOpen, box } = useMenu();
  const button = useRef<HTMLButtonElement>(null);
  const now = useNow(30_000, states);
  const run = (action: StateAction) => () => {
    onState(action);
    setOpen(false);
    button.current?.focus(); // lo pulsado desaparece: quien va con el teclado se queda aquí, y con el ratón vuelve al juego
  };
  return (
    <div className="control menu" ref={box}>
      <button type="button" ref={button} disabled={!states} aria-expanded={open && !!states} title="Estados de guardado: el juego tal como está ahora mismo" onClick={() => setOpen(!open)}>
        <StateIcon />
        Estado {slot}
      </button>
      {open && states && (
        <div className="popover states">
          <div className="slots">
            {states.slots.map((at, i) => {
              const when = at === null ? 'vacío' : clock(at, now);
              return (
                <button key={i} type="button" aria-label={`Hueco ${i + 1}, ${when}`} aria-pressed={slot === i + 1} onClick={() => onPick(i + 1)}>
                  <b>{i + 1}</b>
                  {when}
                </button>
              );
            })}
          </div>
          <div className="actions">
            <button type="button" onClick={run('save')}>
              Guardar estado
            </button>
            <button type="button" disabled={states.slots[slot - 1] === null} onClick={run('load')}>
              Cargar estado
            </button>
            <button type="button" className="undo" disabled={!states.canUndo} title="Vuelve a donde estabas antes de la última carga" onClick={run('undo')}>
              <UndoIcon />
              Deshacer carga
            </button>
          </div>
          <p className="muted">F1–F4 cargan · Mayús izquierda+F1–F4 guardan</p>
        </div>
      )}
    </div>
  );
}

function Sound({ settings: s, onChange, keepsSound }: { settings: Settings; onChange(patch: Partial<Settings>): void; keepsSound: boolean }) {
  const { open, setOpen, box } = useMenu();
  return (
    <div className="control menu" ref={box}>
      <button type="button" aria-label="Silenciar" aria-pressed={s.muted} title={s.muted ? 'Quitar el silencio' : 'Silenciar'} onClick={() => onChange({ muted: !s.muted })}>
        {s.muted ? <MutedIcon /> : <SoundIcon />}
      </button>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        Sonido
      </button>
      {open && (
        <div className="popover">
          <label>
            Volumen
            <input type="range" min={0} max={100} value={s.volume} onChange={(e) => onChange({ volume: Number(e.target.value), muted: false })} />
          </label>
          <label>
            <input type="checkbox" checked={keepsSound && s.normalSound} disabled={!keepsSound} onChange={() => onChange({ normalSound: !s.normalSound })} />
            Música y efectos a 1×
          </label>
          <p className="muted">
            {keepsSound
              ? 'Suenan a su velocidad normal aunque el juego vaya más rápido o más lento.'
              : 'Este juego no lo permite: la música va a la velocidad del juego, con su tono normal.'}
          </p>
        </div>
      )}
    </div>
  );
}

const TIMES: [DayTime, string][] = [
  ['morning', 'Mañana'],
  ['day', 'Día'],
  ['evening', 'Tarde'],
  ['night', 'Noche'],
];

/** La hora del juego. El botón dice la franja elegida: nadie debe quedarse de noche sin darse cuenta. */
function TimeOfDay({ time, onPick }: { time: DayTime | null; onPick(time: DayTime | null): void }) {
  const { open, setOpen, box } = useMenu();
  const fixed = TIMES.find(([id]) => id === time)?.[1];
  const option = (id: DayTime | null, label: string) => (
    <button key={label} type="button" aria-pressed={time === id} onClick={() => onPick(id)}>
      {label}
    </button>
  );
  return (
    <div className="control menu" ref={box}>
      <button type="button" aria-expanded={open} aria-label={`Hora del juego: ${fixed ?? 'sigue a tu reloj'}`} title="Hora del juego" onClick={() => setOpen(!open)}>
        <ClockIcon />
        {fixed ?? 'Hora'}
      </button>
      {open && (
        <div className="popover times">
          {option(null, 'Seguir mi reloj')}
          {TIMES.map(([id, label]) => option(id, label))}
          <p className="muted">Cambia la hora, no la fecha.</p>
        </div>
      )}
    </div>
  );
}

type After = <E>(run: (e: E) => void) => (e: E) => void;

/** Tamaño y colocación de las pantallas, en un panel: sueltos en la barra no cabían en una línea. */
function Screens({ settings: s, onChange, twoScreens, after }: { settings: Settings; onChange(patch: Partial<Settings>): void; twoScreens: boolean; after: After }) {
  const { open, setOpen, box } = useMenu();
  return (
    <div className="control menu" ref={box}>
      <button type="button" aria-expanded={open} title="Tamaño y colocación de las pantallas" onClick={() => setOpen(!open)}>
        <ScreensIcon />
        Pantallas
      </button>
      {open && (
        <div className="popover screens">
          <label title="Cuánto ocupan las pantallas en su hueco">
            <SizeIcon />
            <span>Tamaño</span>
            <input type="range" aria-label="Tamaño del juego" {...SIZE} value={s.size} onChange={(e) => onChange({ size: Number(e.target.value) })} />
          </label>
          {twoScreens && (
            <>
              <label title="Cuánto ocupa la pantalla de arriba">
                <SplitIcon />
                <span>Arriba</span>
                <input type="range" aria-label="Pantalla de arriba" {...SPLIT} value={s.split} onChange={(e) => onChange({ split: Number(e.target.value) })} />
              </label>
              <label title="Cómo se colocan las pantallas">
                <LayoutIcon />
                <select aria-label="Disposición" value={presetOf(s)} onChange={after((e: ChangeEvent<HTMLSelectElement>) => onChange(withPreset(e.target.value as PresetId)))}>
                  {PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                aria-label="Intercambiar pantallas"
                title="Intercambiar pantallas (tecla E)"
                onClick={() => onChange(swap({ direction: s.direction, split: s.split, swapped: s.swapped }))}
              >
                <SwapIcon />
                Intercambiar
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
