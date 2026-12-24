// Los iconos de encima de la columna (ADR 0022): los juegos, los estados de guardado (ADR 0025), el sonido, la pantalla
// completa y las opciones, que llevan lo demás. Son de la app, no de un juego: sin ROM quedan cargarla y las opciones.
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { SPEEDS, type DayTime, type StatesInfo } from '../engine/protocol';
import { ago, clock } from './ago';
import { useFocusBack } from './focus-back';
import { BackIcon, ColumnIcon, FullscreenIcon, GameIcon, MutedIcon, OptionsIcon, SoundIcon, StateIcon, SwapIcon, UndoIcon } from './icons';
import { PRESETS, presetOf, SIZE, SPLIT, swap, withPreset, type PresetId } from './screen-layout';
import type { Settings } from './settings';

export interface ToolbarProps {
  /** El juego cargado, con la fecha de su último guardado (null: nunca) y si el sonido se le puede quedar a 1×. */
  game: { label: string; path: string; savedAt: number | null; keepsSound: boolean } | null;
  /** Se está cargando un juego. */
  loading: boolean;
  /** Cargar una ROM o, con un juego, volver a la lista. */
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
}

export type StateAction = 'save' | 'load' | 'undo';

/** Si la velocidad real se queda por debajo de esta parte de la elegida, se dice. */
const FALLS_SHORT = 0.95;
export const times = (speed: number) => `${speed.toLocaleString('es', { maximumFractionDigits: 1 })}×`;

export function Toolbar(p: ToolbarProps) {
  const { settings: s, onChange } = p;
  const toGame = useFocusBack<HTMLElement>(p.focusGame);
  return (
    <header className="toolbar" ref={toGame.ref}>
      {!s.column && (
        <button
          type="button"
          aria-label="Mostrar la columna"
          title="Mostrar la columna"
          onClick={() => {
            toGame.ref.current?.querySelector<HTMLElement>('.options > button')?.focus(); // este icono desaparece
            onChange({ column: true });
          }}
        >
          <ColumnIcon />
        </button>
      )}
      {p.game ? (
        <button type="button" aria-label="Volver a los juegos" title="Volver a los juegos" onClick={p.onPick}>
          <BackIcon />
        </button>
      ) : (
        <button type="button" className="load" aria-label="Cargar ROM" title="Cargar ROM" disabled={p.loading} onClick={p.onPick}>
          <GameIcon />
          <span>Cargar ROM</span>
        </button>
      )}
      {p.states && <States states={p.states} slot={s.stateSlot} onPick={(stateSlot) => onChange({ stateSlot })} onState={p.onState} />}
      {p.game && (
        <>
          <button type="button" aria-label="Silenciar" aria-pressed={s.muted} title={s.muted ? 'Quitar el silencio' : 'Silenciar'} onClick={() => onChange({ muted: !s.muted })}>
            {s.muted ? <MutedIcon /> : <SoundIcon />}
          </button>
          <button type="button" aria-label="Pantalla completa" title="Pantalla completa (Esc para salir)" onClick={p.onFullscreen}>
            <FullscreenIcon />
          </button>
        </>
      )}
      <Options {...p} after={toGame.after} />
    </header>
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

/** Un botón con un panel, que se cierra con Esc o al pulsar fuera. */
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
function States({ states, slot, onPick, onState }: { states: StatesInfo; slot: number; onPick(slot: number): void; onState(action: StateAction): void }) {
  const { open, setOpen, box } = useMenu();
  const button = useRef<HTMLButtonElement>(null);
  const now = useNow(30_000, states);
  const run = (action: StateAction) => () => {
    onState(action);
    setOpen(false);
    button.current?.focus(); // lo pulsado desaparece: quien va con el teclado se queda aquí, y con el ratón vuelve al juego
  };
  return (
    <div className="menu" ref={box}>
      <button type="button" ref={button} aria-label={`Estado ${slot}`} aria-expanded={open} title="Estados de guardado: el juego tal como está ahora mismo" onClick={() => setOpen(!open)}>
        <StateIcon />
        <small>{slot}</small>
      </button>
      {open && (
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

const TIMES: [DayTime, string][] = [
  ['morning', 'Mañana'],
  ['day', 'Día'],
  ['evening', 'Tarde'],
  ['night', 'Noche'],
];

type After = <E>(run: (e: E) => void) => (e: E) => void;

/**
 * Lo que no se toca a cada momento. El botón dice la velocidad y la hora si no son las de siempre: nadie debe quedarse
 * acelerado o de noche sin darse cuenta.
 */
function Options({ game, settings: s, onChange, realSpeed, twoScreens, onSettings, after }: ToolbarProps & { after: After }) {
  const { open, setOpen, box } = useMenu();
  const now = useNow(30_000, game?.savedAt);
  const slow = realSpeed !== null && s.speed > 1 && realSpeed < s.speed * FALLS_SHORT;
  const speed = slow ? `va a ${times(realSpeed)}` : s.speed !== 1 && times(s.speed);
  const time = TIMES.find(([id]) => id === s.timeOfDay)?.[1];
  const keepsSound = game?.keepsSound ?? true;
  /** Lo que mueve o tapa los iconos cierra el panel; quien va con el teclado se queda en el botón que lo abre. */
  const leave = (run: () => void) => () => {
    box.current?.querySelector('button')?.focus();
    setOpen(false);
    run();
  };
  return (
    <div className="menu options" ref={box}>
      <button
        type="button"
        aria-label={['Opciones', speed, time].filter(Boolean).join(' · ')}
        aria-expanded={open}
        title={slow ? 'Opciones. Tu PC no llega a la velocidad elegida con este juego' : 'Opciones'}
        onClick={() => setOpen(!open)}
      >
        {speed && <span className={slow ? 'chip warn' : 'chip'}>{speed}</span>}
        {time && <span className="chip">{time}</span>}
        <OptionsIcon />
      </button>
      {open && (
        <div className="popover">
          {game && (
            <p className="playing">
              <b title={game.path}>{game.label}</b>
              <span className="muted" title="La última vez que guardaste dentro del juego">
                {game.savedAt === null ? 'Sin guardar' : `Guardado ${ago(game.savedAt, now)}`}
              </span>
            </p>
          )}
          <div className="group">
            <label title="Teclas , y .">
              <span>Velocidad</span>
              <select value={s.speed} onChange={after((e: ChangeEvent<HTMLSelectElement>) => onChange({ speed: Number(e.target.value) }))}>
                {SPEEDS.map((speed) => (
                  <option key={speed} value={speed}>
                    {times(speed)}
                  </option>
                ))}
              </select>
            </label>
            <label title="Cambia la hora, no la fecha">
              <span>Hora del juego</span>
              <select value={s.timeOfDay ?? ''} onChange={after((e: ChangeEvent<HTMLSelectElement>) => onChange({ timeOfDay: (e.target.value || null) as DayTime | null }))}>
                <option value="">La de tu reloj</option>
                {TIMES.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="group">
            <label>
              <span>Volumen</span>
              <input type="range" min={0} max={100} value={s.volume} onChange={(e) => onChange({ volume: Number(e.target.value), muted: false })} />
            </label>
            <label title={keepsSound ? 'Suenan a su velocidad normal aunque el juego vaya más rápido o más lento' : undefined}>
              <input type="checkbox" checked={keepsSound && s.normalSound} disabled={!keepsSound} onChange={() => onChange({ normalSound: !s.normalSound })} />
              Música y efectos a 1×
            </label>
            {!keepsSound && <p className="muted">Este juego no lo permite: la música va a la velocidad del juego, con su tono normal.</p>}
          </div>
          <div className="group">
            <label title="Cuánto ocupan las pantallas en su hueco">
              <span>Tamaño</span>
              <input type="range" aria-label="Tamaño del juego" {...SIZE} value={s.size} onChange={(e) => onChange({ size: Number(e.target.value) })} />
            </label>
            {twoScreens && (
              <>
                <label title="Cuánto ocupa la pantalla de arriba">
                  <span>Pantalla de arriba</span>
                  <input type="range" {...SPLIT} value={s.split} onChange={(e) => onChange({ split: Number(e.target.value) })} />
                </label>
                <label className="long" title="Cómo se colocan las pantallas">
                  <span>Disposición</span>
                  <select value={presetOf(s)} onChange={after((e: ChangeEvent<HTMLSelectElement>) => onChange(withPreset(e.target.value as PresetId)))}>
                    {PRESETS.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" title="Tecla E" onClick={() => onChange(swap({ direction: s.direction, split: s.split, swapped: s.swapped }))}>
                  <SwapIcon />
                  Intercambiar pantallas
                </button>
              </>
            )}
          </div>
          <div className="group actions">
            {s.column && (
              <button type="button" title="El juego ocupa su hueco" onClick={leave(() => onChange({ column: false }))}>
                Ocultar la columna
              </button>
            )}
            <button type="button" title="Controles, tema, vídeo y lo demás" onClick={leave(onSettings)}>
              Ajustes
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
