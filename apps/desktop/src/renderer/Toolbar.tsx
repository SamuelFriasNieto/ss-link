// Los iconos de encima de la columna (ADR 0022): los juegos, los estados de guardado (ADR 0025), el sonido, la pantalla
// completa y las opciones, que llevan lo demás. Son de la app, no de un juego: sin ROM quedan las opciones.
import type { Locale } from '@ss-link/core';
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { DAY_TIMES, SPEEDS, type DayTime, type StatesInfo } from '../engine/protocol';
import { texts } from '../texts';
import { ago, clock } from './ago';
import { useFocusBack } from './focus-back';
import { BackIcon, ColumnIcon, FullscreenIcon, MutedIcon, OptionsIcon, SoundIcon, StateIcon, SwapIcon, UndoIcon } from './icons';
import { PRESETS, presetOf, SIZE, SPLIT, swap, withPreset, type PresetId } from './screen-layout';
import type { Settings } from './settings';

export interface ToolbarProps {
  locale: Locale;
  /** El juego cargado, con la fecha de su último guardado (null: nunca) y si el sonido se le puede quedar a 1×. */
  game: { label: string; path: string; savedAt: number | null; keepsSound: boolean; clockSetInGame: boolean } | null;
  /** En la portada, lo que va delante de las opciones; null fuera de ella. Allí no hay columna. */
  home: ReactNode;
  /** Volver a la portada. */
  onPick(): void;
  settings: Settings;
  /** La columna se abre encima del juego (una ventana pequeña, o con los botones en pantalla): su icono está siempre, y también la cierra. */
  columnOver?: boolean;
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
  /** Exporta la partida guardada, o importa otra (ADR 0081). */
  onSaveFile(action: SaveFileAction): void;
  /** Abre la ventana Ajustes. */
  onSettings(): void;
}

export type StateAction = 'save' | 'load' | 'undo';
export type SaveFileAction = 'export' | 'import';

/** Si la velocidad real se queda por debajo de esta parte de la elegida, se dice. */
const FALLS_SHORT = 0.95;
export const times = (speed: number, locale: Locale) => `${speed.toLocaleString(locale, { maximumFractionDigits: 1 })}×`;

export function Toolbar(p: ToolbarProps) {
  const { settings: s, onChange, locale } = p;
  const t = texts[locale].toolbar;
  const toGame = useFocusBack<HTMLElement>(p.focusGame);
  return (
    <header className="toolbar" ref={toGame.ref}>
      {p.home}
      {!p.home && (p.columnOver || !s.column) && (
        <button
          type="button"
          aria-label={s.column ? texts[locale].options.hideColumn : t.showColumn}
          title={s.column ? texts[locale].options.hideColumn : t.showColumn}
          onClick={() => {
            if (!p.columnOver) toGame.ref.current?.querySelector<HTMLElement>('.options > button')?.focus(); // este icono desaparece
            onChange({ column: !s.column });
          }}
        >
          <ColumnIcon />
        </button>
      )}
      {p.game && (
        <button type="button" aria-label={t.backToGames} title={t.backToGames} onClick={p.onPick}>
          <BackIcon />
        </button>
      )}
      {p.states && (
        <States
          locale={locale}
          states={p.states}
          slot={s.stateSlot}
          onPick={(stateSlot) => onChange({ stateSlot })}
          onState={p.onState}
          onSaveFile={p.onSaveFile}
        />
      )}
      {p.game && (
        <>
          <button type="button" aria-label={t.mute} aria-pressed={s.muted} title={s.muted ? t.unmute : t.mute} onClick={() => onChange({ muted: !s.muted })}>
            {s.muted ? <MutedIcon /> : <SoundIcon />}
          </button>
          <button type="button" aria-label={t.fullscreen} title={t.fullscreenHint} onClick={p.onFullscreen}>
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

/** Los estados de guardado. Elegir un hueco solo lo elige; guardar en uno ocupado no pregunta. */
function States({
  locale,
  states,
  slot,
  onPick,
  onState,
  onSaveFile,
}: {
  locale: Locale;
  states: StatesInfo;
  slot: number;
  onPick(slot: number): void;
  onState(action: StateAction): void;
  onSaveFile(action: SaveFileAction): void;
}) {
  const t = texts[locale].states;
  const file = texts[locale].saveFile;
  const { open, setOpen, box } = useMenu();
  const button = useRef<HTMLButtonElement>(null);
  const now = useNow(30_000, states);
  const run = (order: () => void) => () => {
    order();
    setOpen(false);
    button.current?.focus(); // lo pulsado desaparece: quien va con el teclado se queda aquí, y con el ratón vuelve al juego
  };
  return (
    <div className="menu" ref={box}>
      <button type="button" ref={button} aria-label={t.button(slot)} aria-expanded={open} title={t.hint} onClick={() => setOpen(!open)}>
        <StateIcon />
        <small>{slot}</small>
      </button>
      {open && (
        <div className="popover states">
          <div className="slots">
            {states.slots.map((at, i) => {
              const when = at === null ? t.empty : clock(at, now, locale);
              return (
                <button key={i} type="button" aria-label={t.slot(i + 1, when)} aria-pressed={slot === i + 1} onClick={() => onPick(i + 1)}>
                  <b>{i + 1}</b>
                  {when}
                </button>
              );
            })}
          </div>
          <div className="actions">
            <button type="button" onClick={run(() => onState('save'))}>
              {t.save}
            </button>
            <button type="button" disabled={states.slots[slot - 1] === null} onClick={run(() => onState('load'))}>
              {t.load}
            </button>
            <button type="button" className="undo" disabled={!states.canUndo} title={t.undoHint} onClick={run(() => onState('undo'))}>
              <UndoIcon />
              {t.undo}
            </button>
          </div>
          <p className="muted">{t.keys}</p>
          <div className="group">
            <p title={file.hint}>{file.heading}</p>
            <div className="actions">
              <button type="button" onClick={run(() => onSaveFile('export'))}>
                {file.export}
              </button>
              <button type="button" onClick={run(() => onSaveFile('import'))}>
                {file.import}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const TIMES = Object.keys(DAY_TIMES) as DayTime[];

type After = <E>(run: (e: E) => void) => (e: E) => void;

/**
 * Lo que no se toca a cada momento. El botón dice la velocidad y la hora si no son las de siempre: nadie debe quedarse
 * acelerado o de noche sin darse cuenta.
 */
function Options({ locale, game, home, settings: s, onChange, realSpeed, twoScreens, onSettings, after }: ToolbarProps & { after: After }) {
  const t = texts[locale].options;
  const { save } = texts[locale];
  const { open, setOpen, box } = useMenu();
  const now = useNow(30_000, game?.savedAt);
  const slow = realSpeed !== null && s.speed > 1 && realSpeed < s.speed * FALLS_SHORT;
  const speed = slow ? t.goesAt(times(realSpeed, locale)) : s.speed !== 1 && times(s.speed, locale);
  const time = s.timeOfDay && t.times[s.timeOfDay];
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
        aria-label={[t.title, speed, time].filter(Boolean).join(' · ')}
        aria-expanded={open}
        title={slow ? t.slow : t.title}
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
              <span className="muted" title={t.savedHint}>
                {game.savedAt === null ? save.never : save.saved(ago(game.savedAt, now, locale))}
              </span>
            </p>
          )}
          <div className="group">
            <label title={t.speedKeys}>
              <span>{t.speed}</span>
              <select value={s.speed} onChange={after((e: ChangeEvent<HTMLSelectElement>) => onChange({ speed: Number(e.target.value) }))}>
                {SPEEDS.map((speed) => (
                  <option key={speed} value={speed}>
                    {times(speed, locale)}
                  </option>
                ))}
              </select>
            </label>
            <label title={t.timeHint}>
              <span>{t.time}</span>
              <select
                value={s.timeOfDay ?? ''}
                onChange={after((e: ChangeEvent<HTMLSelectElement>) => onChange({ timeOfDay: (e.target.value || null) as DayTime | null }))}
              >
                <option value="">{t.yourClock}</option>
                {TIMES.map((id) => (
                  <option key={id} value={id}>
                    {t.times[id]}
                  </option>
                ))}
              </select>
            </label>
            {game?.clockSetInGame && <p className="muted">{t.clockSetInGame}</p>}
          </div>
          <div className="group">
            <label>
              <span>{t.volume}</span>
              <input type="range" min={0} max={100} value={s.volume} onChange={(e) => onChange({ volume: Number(e.target.value), muted: false })} />
            </label>
            <label title={keepsSound ? t.normalSoundHint : undefined}>
              <input type="checkbox" checked={keepsSound && s.normalSound} disabled={!keepsSound} onChange={() => onChange({ normalSound: !s.normalSound })} />
              {t.normalSound}
            </label>
            {!keepsSound && <p className="muted">{t.noNormalSound}</p>}
          </div>
          <div className="group">
            <label title={t.sizeHint}>
              <span>{t.size}</span>
              <input type="range" aria-label={t.sizeLabel} {...SIZE} value={s.size} onChange={(e) => onChange({ size: Number(e.target.value) })} />
            </label>
            {twoScreens && (
              <>
                <label title={t.topScreenHint}>
                  <span>{t.topScreen}</span>
                  <input type="range" {...SPLIT} value={s.split} onChange={(e) => onChange({ split: Number(e.target.value) })} />
                </label>
                <label className="long" title={t.arrangementHint}>
                  <span>{t.arrangement}</span>
                  <select value={presetOf(s)} onChange={after((e: ChangeEvent<HTMLSelectElement>) => onChange(withPreset(e.target.value as PresetId)))}>
                    {PRESETS.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {t.presets[preset.id]}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" title={t.swapKey} onClick={() => onChange(swap({ direction: s.direction, split: s.split, swapped: s.swapped }))}>
                  <SwapIcon />
                  {t.swap}
                </button>
              </>
            )}
          </div>
          <div className="group actions">
            {!home && s.column && (
              <button type="button" title={t.hideColumnHint} onClick={leave(() => onChange({ column: false }))}>
                {t.hideColumn}
              </button>
            )}
            <button type="button" title={t.settingsHint} onClick={leave(onSettings)}>
              {texts[locale].settings.title}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
