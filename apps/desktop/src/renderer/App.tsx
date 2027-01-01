import { RoomClient } from '@ss-link/adapter-network-websocket';
import type { PlacedScreen } from '@ss-link/core';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { SPEEDS, WIDE_RATIOS, type FromEngine } from '../engine/protocol';
import type { SslinkApi } from '../preload/preload';
import { sessionName, texts } from '../texts';
import { Audio } from './audio';
import { ControlsTab } from './ControlsTab';
import { emoteOf, loadControls, saveControls } from './controls';
import { debugInfo, DEV_VERSION } from './debug-info';
import { exposeDrive } from './drive';
import { DebugTab } from './DebugTab';
import { VideoTab } from './VideoTab';
import { EngineClient } from './engine-client';
import { COLUMN, features as featureUis, IN_ROOM, IN_SETTINGS, IN_HERE, OVER_GAME } from './features';
import { DialogPad } from './dialog-pad';
import { FrameQueue, TOUCH_WAITING } from './frame-queue';
import { gameWarnings } from './game-warning';
import { GamepadReader } from './gamepad';
import { GameView } from './GameView';
import { Here } from './Here';
import { HomeRoom, type RoomForm } from './HomeRoom';
import { isShader, paintFiltered } from './image-filter';
import { ImportSave } from './ImportSave';
import { Input } from './input';
import { Camera, LastGameWatcher, saveLastGame } from './last-game';
import { noticeIn, useNotices } from './notices';
import { GameTab } from './GameTab';
import { LanguageTab } from './LanguageTab';
import { LayoutTab } from './LayoutTab';
import { enterRoom, useRoom } from './Room';
import { RoomCard } from './RoomCard';
import { RoomChat } from './room-chat';
import { linkRoomToEngine } from './room-link';
import { frameSize, paintScreens, showFrame } from './screen';
import { mainScreen, swap } from './screen-layout';
import { loadSettings, saveSettings, type Settings } from './settings';
import { romError } from './rom-error';
import { Selector } from './Selector';
import { SettingsWindow } from './SettingsWindow';
import { listenShortcuts, type ShortcutListener } from './shortcuts';
import { FINGERS, NARROW, SHORT, useMedia } from './media';
import { ThemeTab } from './ThemeTab';
import { TouchPadSetting } from './TouchPad';
import { type SaveFileAction, times, Toolbar } from './Toolbar';
import { UpdateBar } from './UpdateBar';

declare global {
  interface Window {
    sslink: SslinkApi;
  }
}

type SessionInfo = Extract<FromEngine, { t: 'session' }>;

/** Lo que dura la notificación de la velocidad: es un número, y se cambia varias veces seguidas. */
const SPEED_NOTICE_MS = 1400;
/** Todas las funcionalidades con interfaz: cualquiera puede mandar una notificación, se vea o no su panel. */
const FEATURES = [
  ...new Set([...[featureUis, IN_SETTINGS, IN_HERE, OVER_GAME].flatMap((uis) => Object.keys(uis)), ...Object.values(IN_ROOM).map((r) => r.id)]),
];
/** Los amigos en el mapa: los emotes de las teclas 1 a 8 y el motivo de su aviso son suyos (ADR 0048). */
const FRIENDS_ON_MAP = 'friends-on-map';

/** Lo que sale de un mensaje del chat sobre el juego, en caracteres: uno largo lo taparía. Entero está en el chat. */
const CHAT_NOTICE_CHARS = 120;

export function App() {
  const [language, setLanguage] = useState(window.sslink.language);
  const { locale } = language;
  const t = texts[locale];
  const game = useRef<HTMLDivElement>(null);
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  /** Los de la imagen con filtro, encima de los otros. */
  const filtered = useRef<(HTMLCanvasElement | null)[]>([]);
  const screens = useRef<SessionInfo['screens']>([]);
  const audio = useRef<Audio | null>(null);
  /** El error que se ve es de un guardado: el siguiente que salga bien lo quita. */
  const saveFailed = useRef(false);
  const [client, setClient] = useState<EngineClient | null>(null);
  const [input, setInput] = useState<Input | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  /** Sin juego ni nada cargando, se ve la portada. */
  const home = !session && !status;
  /** En la portada, para qué está abierta la sala. */
  const [roomForm, setRoomForm] = useState<RoomForm | null>(null);
  /** Funcionalidades con interfaz que están disponibles en el juego cargado. */
  const available = (id: string) => !!client && FEATURES.includes(id) && !!session?.features.some((f) => f.id === id && f.available);
  /** Lo que dice ahora alguna funcionalidad que está: por qué en este juego no puede (va al aviso de arriba). */
  const [featureNow, setFeatureNow] = useState<Record<string, string | null>>({});
  useEffect(() => {
    if (!client) return;
    const sub = client.channel<unknown>(FRIENDS_ON_MAP).on((m) => {
      if (typeof m !== 'object' || m === null || !('reason' in m)) return;
      const reason = typeof m.reason === 'string' ? m.reason : null;
      setFeatureNow((now) => (now[FRIENDS_ON_MAP] === reason ? now : { ...now, [FRIENDS_ON_MAP]: reason }));
    });
    return () => sub.dispose();
  }, [client]);
  const [lastRom, setLastRom] = useState<string | null>(null);
  const [saved, setSaved] = useState(() => loadSettings(window.localStorage));
  /** La velocidad de `--speed` (pruebas): manda sobre la guardada, sin tocarla, hasta que se elige otra. */
  const [devSpeed, setDevSpeed] = useState<number | null>(null);
  const settings: Settings = devSpeed === null ? saved : { ...saved, speed: devSpeed };
  /** La proporción de la imagen que se está viendo (ADR 0064). */
  const [shownWide, setShownWide] = useState<number | null>(null);
  /** La ROM cargada, en la biblioteca. */
  const playing = useRef<string | null>(null);
  const [realSpeed, setRealSpeed] = useState<number | null>(null);
  const { notices, notify, clear: clearNotices } = useNotices();
  const fingers = useMedia(FINGERS);
  const touchPad = settings.touchPad === 'on' || (settings.touchPad === 'auto' && fingers);
  const narrow = useMedia(NARROW);
  const short = useMedia(SHORT);
  /**
   * La columna se abre encima del juego, y solo cuando se pide: en una ventana pequeña no cabe a su lado, y con los
   * botones en pantalla alejaría los de la derecha del borde, donde está el pulgar.
   */
  const over = narrow || short || touchPad;
  const [sheet, setSheet] = useState(false);
  useEffect(() => {
    if (home) setSheet(false); // el siguiente juego empieza sin nada encima
  }, [home]);
  const column = over ? sheet : settings.column;
  // La sala es de la app, no del juego (ADR 0013): existe sin ROM y sobrevive a los cambios de ROM.
  const [room, setRoom] = useState<{ client: RoomClient | null; version: string } | null>(null);
  // Teclado y mando: qué hace cada tecla y cada botón (se recuerda). Se cambia en la ventana Ajustes.
  const [controls, setControls] = useState(() => loadControls(window.localStorage));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [changing, setChanging] = useState<'confirm' | 'saving' | null>(null);
  /** El juego se ha atascado al cargar la partida (ADR 0077): qué ha pasado, si se está reparando y por qué no se ha podido. */
  const [stuck, setStuck] = useState<{ about: string; working: boolean; failed?: string } | null>(null);
  /** El archivo elegido para importar. `known` falta hasta que el motor lo da por bueno: solo entonces se pregunta (ADR 0081). */
  const [importing, setImporting] = useState<{ name: string; backups: string; known?: boolean; working: boolean; failed?: string } | null>(null);
  const confirming = importing?.known !== undefined;
  const { state: roomState } = useRoom(room?.client ?? null);
  const modal = settingsOpen || !!changing || !!stuck || confirming;
  const [padName, setPadName] = useState<string | null>(null);
  /** Para quien lee fuera de React (el bucle del mando, los atajos): siempre al día. */
  const now = {
    t,
    locale,
    controls,
    settingsOpen: modal,
    shownWide,
    filter: settings.filter,
    resolution: settings.resolution,
    column,
    hidden: settings.hiddenPanels,
    confirming,
  };
  const live = useRef(now);
  live.current = now;
  const inputNow = useRef<Input | null>(null);
  const padPress = useRef(new Set<(button: number) => void>());
  const shortcutKeys = useRef<ShortcutListener | null>(null);

  // El canal con cada proceso de motor nuevo llega por window.postMessage desde el preload.
  useEffect(() => {
    const onPort = (e: MessageEvent) => {
      if (e.data === 'engine-port' && e.ports[0]) setClient(new EngineClient(e.ports[0]));
    };
    window.addEventListener('message', onPort);
    window.sslink.onEngineCrashed((code) => {
      setError(live.current.t.app.crashed(code));
      setChanging(null);
      setStuck(null);
      setImporting(null);
      setStatus('');
      setClient(null); // ese motor ya no existe: la sala deja de anunciar su juego
      setSession(null);
    });
    window.sslink.onAutoload((path) => void load(path));

    void window.sslink.appInfo().then(({ version, roomsUrl, joinRoom, speed }) => {
      setDevSpeed(speed);
      const client = roomsUrl
        ? new RoomClient({
            serverUrl: roomsUrl,
            appVersion: version,
            // La sala sobrevive a un cambio de idioma: lo lee cada vez.
            get locale() {
              return live.current.locale;
            },
          })
        : null;
      try {
        if (client && joinRoom) enterRoom(client, window.localStorage, joinRoom.code, joinRoom.name);
      } catch (err) {
        setError((err as Error).message);
      }
      setRoom({ client, version });
    });
    return () => window.removeEventListener('message', onPort);
  }, []);

  // Conecta imagen, sonido, controles y estado con el motor actual.
  useEffect(() => {
    if (!client) return;
    const sound = (audio.current = new Audio());
    const ack = () => client.send({ t: 'frame-ack' });
    const images = new FrameQueue<Extract<FromEngine, { t: 'frame' }>>(ack, window.matchMedia?.(FINGERS).matches ? TOUCH_WAITING : undefined);
    const camera = new Camera(() => {
      const main = mainScreen(screens.current);
      const canvas = canvases.current[main];
      // Al tamaño de la consola aunque el juego vaya a más: la foto acaba en localStorage.
      return canvas ? { canvas, ratio: live.current.shownWide ?? canvas.width / canvas.height, size: screens.current[main] } : null;
    });
    const last = new LastGameWatcher((id) => client.channel(id), camera);
    const subs = [
      last,
      ...(DEV_VERSION === null ? [] : [exposeDrive(client)]),
      client.on('av', (m) => sound.start(m.av.sampleRate)),
      client.on('audio', (m) => sound.push(new Int16Array(m.samples))),
      client.on('frame', (m) => images.push(m, m.after)),
      client.on('session', (m) => {
        screens.current = m.screens;
        setSession(m);
        setStatus('');
      }),
      client.on('saved', (m) => {
        setSession((s) => s && { ...s, savedAt: m.at });
        if (saveFailed.current) setError(null);
        saveFailed.current = false;
        if (playing.current) saveLastGame(window.localStorage, playing.current, last.at(m.at));
      }),
      client.on('stuck', ({ about }) => setStuck(about === null ? null : { about, working: false })),
      client.on('repaired', (m) => (m.ok ? void reopen() : setStuck((s) => s && { ...s, working: false, failed: m.text }))),
      client.on('save-exported', ({ data }) => void storeSave(data)),
      client.on('save-checked', ({ known }) => setImporting((s) => s && { ...s, known })),
      client.on('save-imported', () => {
        notify(live.current.t.saveFile.imported);
        void reopen();
      }),
      client.on('save-failed', ({ text }) => {
        if (!live.current.confirming) notify(text, { failed: true });
        setImporting((s) => (s?.known === undefined ? null : { ...s, working: false, failed: text }));
      }),
      client.on('states', ({ slots, canUndo }) => setSession((s) => s && { ...s, states: { slots, canUndo } })),
      ...FEATURES.map((id) =>
        client.channel<unknown>(id).on((m) => {
          const notice = noticeIn(m);
          if (notice) notify(notice.text, { failed: notice.failed });
        }),
      ),
      client.on('state-done', (m) => notify(m.text, { failed: !m.ok, kind: 'state' })),
      client.on('speed', (m) => setRealSpeed(m.real)),
      client.on('error', (m) => {
        setError(m.message);
        if (m.saving) saveFailed.current = true;
        setStatus('');
      }),
    ];
    const inputs = new Input(window, (state) => client.send({ t: 'input', state }), live.current.controls.keyboard);
    inputs.setSuspended(live.current.settingsOpen);
    inputNow.current = inputs;
    setInput(inputs);
    // El ritmo del juego lo marca la pantalla (ADR 0023): en cada refresco se enseña una imagen, y el motor avanza lo que
    // ha pasado desde el anterior.
    let next = 0;
    const refresh = (at: number) => {
      next = requestAnimationFrame(refresh); // lo primero: si algo de lo que sigue falla, el próximo refresco llega igual
      const image = images.next(at);
      // En este mismo refresco: si la imagen y su tamaño no cambiaran a la vez, se vería un salto.
      if (image) flushSync(() => setShownWide(image.wide));
      if (image) {
        const paint = (rgba: Uint8ClampedArray<ArrayBuffer>, width: number, height: number) => {
          const data = new ImageData(rgba, width, height);
          paintScreens(data, screens.current, canvases.current);
          const { filter } = live.current;
          if (isShader(filter)) paintFiltered(data, screens.current, filtered.current, filter);
        };
        showFrame(image, paint, ack);
      }
      client.send({ t: 'refresh', at }); // después de confirmar: si no, el motor contaría esa imagen como pendiente
    };
    next = requestAnimationFrame(refresh);
    return () => {
      cancelAnimationFrame(next);
      subs.forEach((s) => s.dispose());
      inputNow.current = null;
      setInput(null);
      inputs.dispose();
      sound.stop();
      setRealSpeed(null);
    };
  }, [client]);

  // El táctil, en el lienzo de la pantalla táctil de la consola.
  useEffect(() => {
    const i = session?.screens.findIndex((s) => s.touch) ?? -1;
    const canvas = canvases.current[i];
    if (!input || !session || !canvas) return;
    const touch = input.touch(canvas, session.screens[i], frameSize(session.screens));
    return () => touch.dispose();
  }, [input, session?.screens]);

  useEffect(() => input?.setStick(!!session?.stick), [input, session?.stick]);
  useEffect(() => input?.setWithoutXY(!!session?.withoutXY), [input, session?.withoutXY]);

  // Los controles: se recuerdan y llegan al teclado del juego y a los atajos. Con la ventana abierta, el juego no recibe nada.
  useEffect(() => saveControls(window.localStorage, controls), [controls]);
  useEffect(() => input?.setKeys(controls.keyboard), [input, controls.keyboard]);
  useEffect(() => shortcutKeys.current?.setKeys(controls.keyboard), [controls.keyboard]);
  useEffect(() => input?.setSuspended(modal), [input, modal]);
  useEffect(() => shortcutKeys.current?.setSuspended(modal), [modal]);

  useEffect(() => void (document.documentElement.lang = locale), [locale]);

  // Los ajustes: se recuerdan, y cada uno llega a quien le toca.
  useEffect(() => saveSettings(window.localStorage, saved), [saved]);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = settings.theme; // antes de pintar: si no, se vería un momento el de fábrica
  }, [settings.theme]);
  useEffect(() => audio.current?.setVolume(settings.muted ? 0 : settings.volume), [client, settings.muted, settings.volume]);
  const started = session !== null;
  useEffect(() => {
    if (started) client?.send({ t: 'playback', speed: settings.speed, normalSound: settings.normalSound });
  }, [client, started, settings.speed, settings.normalSound]);
  useEffect(() => {
    if (started) client?.send({ t: 'clock', time: settings.timeOfDay });
  }, [client, started, settings.timeOfDay]);

  useEffect(() => {
    if (started) client?.send({ t: 'wide', ratio: settings.wide });
  }, [client, started, settings.wide]);

  function change(patch: Partial<Settings>) {
    if (patch.speed !== undefined) {
      setRealSpeed(null); // lo medido era a otra velocidad
      setDevSpeed(null);
    }
    setSaved((s) => ({ ...s, ...patch }));
  }

  const shortcuts = useRef<Parameters<typeof listenShortcuts>[1]>(() => {});
  shortcuts.current = (shortcut) => {
    if (live.current.settingsOpen) return; // las teclas y los botones son para asignar
    if (typeof shortcut === 'object') {
      if (!started) return;
      change({ stateSlot: shortcut.slot });
      return client?.send(shortcut);
    }
    if (shortcut === 'swap')
      return session?.screens.length === 1 ? undefined : change(swap({ direction: settings.direction, split: settings.split, swapped: settings.swapped }));
    const emote = emoteOf(shortcut);
    if (emote !== null) {
      // Los emotes (ADR 0048) son de los amigos en el mapa: sin ellos, la tecla no hace nada.
      if (available(FRIENDS_ON_MAP)) client!.channel(FRIENDS_ON_MAP).post({ emote });
      return;
    }
    const speed = SPEEDS[SPEEDS.indexOf(settings.speed) + (shortcut === 'faster' ? 1 : -1)] ?? settings.speed;
    change({ speed });
    // Con la ventana normal ya se ve en el icono de Opciones.
    if (document.fullscreenElement) notify(times(speed, locale), { ms: SPEED_NOTICE_MS, kind: 'speed' });
  };
  useEffect(() => {
    const sub = listenShortcuts(window, (s) => shortcuts.current(s), live.current.controls.keyboard);
    shortcutKeys.current = sub;
    sub.setSuspended(live.current.settingsOpen);
    return () => {
      shortcutKeys.current = null;
      sub.dispose();
    };
  }, []);

  // El mando (API Gamepad), en cada refresco de la pantalla, haya juego o no. Donde no hay API (los tests), nada.
  useEffect(() => {
    if (typeof navigator.getGamepads !== 'function') return;
    const reader = new GamepadReader(() => navigator.getGamepads(), live.current.controls);
    const dialogs = new DialogPad(document);
    let next = 0;
    const poll = () => {
      next = requestAnimationFrame(poll);
      reader.setControls(live.current.controls);
      const read = reader.poll();
      const { buttons, stick } = dialogs.filter(read, performance.now());
      inputNow.current?.setPad(buttons, stick);
      read.shortcuts.forEach((s) => shortcuts.current(s));
      read.pressed.forEach((b) => padPress.current.forEach((cb) => cb(b)));
      setPadName(read.name);
    };
    next = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(next);
  }, []);

  // El chat es de la sala, no del juego (ADR 0019): vive mientras viva el cliente de la sala.
  const [chat, setChat] = useState<RoomChat | null>(null);
  useEffect(() => {
    if (!room?.client) return;
    const c = new RoomChat(room.client);
    setChat(c);
    // Quién entra y quién sale, también sobre el juego. Lo que escriben los demás, solo si el chat no está a la vista, y
    // nunca si se ha quitado en Ajustes → Aspecto.
    let seen = 0;
    const sub = c.onChange(() => {
      for (const line of c.lines) {
        if (line.id <= seen) continue;
        seen = line.id;
        const { t, column, hidden } = live.current;
        if (line.kind !== 'msg') notify(t.app[line.kind](line.name));
        else if (!line.mine && (!column || document.fullscreenElement) && !hidden.includes('room') && !hidden.includes('chat')) {
          const text = Array.from(line.text);
          notify(`${line.name}: ${text.length > CHAT_NOTICE_CHARS ? `${text.slice(0, CHAT_NOTICE_CHARS).join('')}…` : line.text}`);
        }
      }
    });
    return () => {
      sub.dispose();
      c.dispose();
      setChat(null);
    };
  }, [room, notify]);

  // La sala habla con el motor de la ROM cargada en cada momento.
  useEffect(() => {
    if (!room?.client || !client) return;
    const link = linkRoomToEngine(room.client, client);
    return () => link.dispose();
  }, [room, client]);

  function requestGame() {
    if (saveFailed.current) return setError(t.app.waitForSave);
    setChanging('confirm');
  }

  async function changeGame() {
    setChanging('saving');
    try {
      if (saveFailed.current) throw Error(t.app.saveFailed);
      await window.sslink.changeGame();
      setSession(null);
      setClient(null);
      setStuck(null);
      setImporting(null);
      clearNotices();
      setError(null);
    } catch (err) {
      setError(romError(err));
    } finally {
      setChanging(null);
    }
  }

  /** Los fallos de abrir o escribir un archivo no son del juego: se cuentan y ya está. */
  const fileFailed = (err: unknown) => notify(romError(err), { failed: true });

  async function storeSave(data: Uint8Array) {
    try {
      if (await window.sslink.saveFile.store(data)) notify(live.current.t.saveFile.exported);
    } catch (err) {
      fileFailed(err);
    }
  }

  async function saveFile(action: SaveFileAction) {
    if (action === 'export') return client?.send({ t: 'save-file', action });
    try {
      const picked = await window.sslink.saveFile.pick();
      if (!picked) return;
      setImporting({ name: picked.name, backups: picked.backups, working: false });
      client?.send({ t: 'save-file', action: 'check', data: picked.data });
    } catch (err) {
      fileFailed(err);
    }
  }

  /** Vuelve a abrir el mismo juego, con la partida que hay ahora en el disco. */
  async function reopen() {
    const id = playing.current;
    setStuck(null);
    setImporting(null);
    try {
      if (id) await load(await window.sslink.library.path(id)); // el proceso principal cierra antes el que hay
    } catch (err) {
      setError(romError(err));
    }
  }

  async function load(path: string | null) {
    if (!path) return;
    setError(null);
    saveFailed.current = false;
    setSession(null);
    setStatus(live.current.t.app.loading);
    setRoomForm(null);
    playing.current = null;
    try {
      playing.current = await window.sslink.loadRom(path, live.current.resolution);
      setLastRom(path);
      game.current?.focus();
    } catch (err) {
      setStatus('');
      setError(live.current.t.app.loadFailed(romError(err)));
    }
  }

  const featureUi = (id: string, Ui = featureUis[id]) => <Ui key={id} channel={client!.channel(id)} locale={locale} />;
  const gameLabel = session && sessionName(session, locale);
  const warnings = session ? gameWarnings({ ...session, now: featureNow, locale }) : [];
  const overGame = (screens: PlacedScreen[], size: { width: number; height: number }) => (
    <>
      {Object.entries(OVER_GAME)
        .filter(([id]) => available(id))
        .map(([id, Ui]) => (
          <Ui key={id} channel={client!.channel(id)} locale={locale} screens={screens} width={size.width} height={size.height} />
        ))}
    </>
  );

  return (
    <>
      <UpdateBar locale={locale} api={window.sslink} inert={modal} />
      {error && (
        <p className="error" inert={modal}>
          {error}
        </p>
      )}
      <main
        inert={modal}
        className={home ? 'home' : narrow ? 'narrow' : short ? 'short no-column' : touchPad ? 'fingers no-column' : column ? undefined : 'no-column'}
      >
        {home ? (
          <Selector locale={locale} api={window.sslink.library} play={load} />
        ) : (
          <GameView
            screens={session?.screens ?? []}
            status={status}
            arrangement={settings}
            size={settings.size}
            wide={session?.canWiden && settings.wide ? WIDE_RATIOS[settings.wide] : null}
            shownWide={shownWide}
            filter={settings.filter}
            notices={notices}
            error={error}
            touchPad={touchPad ? { locale, withoutXY: !!session?.withoutXY, onButtons: (buttons) => inputNow.current?.setTouchButtons(buttons) } : null}
            box={game}
            canvases={canvases}
            filtered={filtered}
            over={overGame}
          />
        )}
        <Toolbar
          locale={locale}
          game={
            session && {
              label: gameLabel!,
              path: lastRom ?? '',
              savedAt: session.savedAt,
              keepsSound: session.keepsSound,
              clockSetInGame: session.clockSetInGame,
            }
          }
          home={home && (room?.client ? <HomeRoom locale={locale} room={room.client} open={roomForm} onOpen={setRoomForm} /> : <></>)}
          onPick={requestGame}
          settings={{ ...settings, column }}
          columnOver={over}
          onChange={(patch) => (over && patch.column !== undefined ? setSheet(patch.column) : change(patch))}
          realSpeed={realSpeed}
          twoScreens={session?.screens.length !== 1}
          onFullscreen={() => void game.current?.requestFullscreen()}
          focusGame={() => game.current?.focus()}
          states={session?.states ?? null}
          onState={(action) => client?.send(action === 'undo' ? { t: 'state', action } : { t: 'state', action, slot: settings.stateSlot })}
          onSaveFile={(action) => void saveFile(action)}
          onSettings={() => setSettingsOpen(true)}
        />
        {/* Ocultos, la columna y sus paneles siguen montados: sus diálogos (la pregunta de pareja) tienen que salir igual. */}
        <aside id="side" className={home ? (roomForm ? 'popup' : 'collapsed') : !column ? 'collapsed' : over ? 'sheet' : undefined}>
          {warnings.length > 0 && (
            <section className="game-warning">
              {warnings.map((w) => (
                <p key={w}>{w}</p>
              ))}
            </section>
          )}
          {COLUMN.map((item) => {
            const off = settings.hiddenPanels.includes(item) ? 'off' : undefined;
            if (item === 'here') {
              const ids = Object.keys(IN_HERE).filter(available);
              return (
                ids.length > 0 && (
                  <Here
                    key="here"
                    ids={ids}
                    hidden={settings.hiddenPanels}
                    off={!!off}
                    focusGame={() => game.current?.focus()}
                    render={(id, shows) => {
                      const Ui = IN_HERE[id];
                      return <Ui channel={client!.channel(id)} locale={locale} shows={shows} />;
                    }}
                  />
                )
              );
            }
            if (item === 'room')
              return (
                room && (
                  <RoomCard
                    key="room"
                    room={room.client}
                    locale={locale}
                    appVersion={room.version}
                    chat={chat}
                    game={gameLabel}
                    channel={(id) => (available(id) ? client!.channel(id) : null)}
                    hidden={settings.hiddenPanels}
                    off={!!off && !home}
                    focusGame={() => game.current?.focus()}
                    form={home ? roomForm : 'both'}
                  />
                )
              );
            return (
              available(item) && (
                <section key={item} className={off}>
                  {featureUi(item)}
                </section>
              )
            );
          })}
        </aside>
      </main>
      {changing && (
        <div className="modal-backdrop">
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label={t.changeGame.label}
            onKeyDown={(e) => {
              if (changing === 'confirm' && e.key === 'Escape') setChanging(null);
            }}
          >
            <strong>{t.changeGame.title}</strong>
            <p>{t.changeGame.detail}</p>
            <button autoFocus disabled={changing === 'saving'} onClick={() => setChanging(null)}>
              {t.cancel}
            </button>
            <button className="primary" disabled={changing === 'saving'} onClick={changeGame}>
              {changing === 'saving' ? t.changeGame.saving : t.changeGame.confirm}
            </button>
          </div>
        </div>
      )}
      {stuck && (
        <div className="modal-backdrop">
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label={t.repair.title}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && !stuck.working) setStuck(null);
            }}
          >
            <strong>{t.repair.title}</strong>
            <p>{stuck.about}</p>
            <p>{t.repair.detail}</p>
            {stuck.failed && <p className="error">{stuck.failed}</p>}
            <button autoFocus disabled={stuck.working} onClick={() => setStuck(null)}>
              {t.repair.later}
            </button>
            <button
              className="primary"
              disabled={stuck.working}
              onClick={() => {
                setStuck({ about: stuck.about, working: true });
                client?.send({ t: 'repair' });
              }}
            >
              {stuck.working ? t.repair.working : t.repair.confirm}
            </button>
          </div>
        </div>
      )}
      {importing?.known !== undefined && (
        <ImportSave
          locale={locale}
          {...importing}
          known={importing.known}
          inRoom={roomState.s !== 'out'}
          hasStates={!!session?.states.slots.some((at) => at !== null)}
          onCancel={() => setImporting(null)}
          onConfirm={() => {
            setImporting({ ...importing, working: true, failed: undefined });
            client?.send({ t: 'save-file', action: 'import' });
          }}
        />
      )}
      {settingsOpen && (
        <SettingsWindow
          locale={locale}
          start={session ? 'game' : 'look'}
          tabs={[
            {
              id: 'game',
              label: t.settings.tabs.game,
              content: (
                <GameTab locale={locale} loaded={!!session}>
                  {Object.keys(IN_SETTINGS)
                    .filter(available)
                    .map((id) => featureUi(id, IN_SETTINGS[id]))}
                </GameTab>
              ),
            },
            {
              id: 'look',
              label: t.settings.tabs.look,
              content: (
                <>
                  <LanguageTab
                    language={language}
                    playing={session && session.locale}
                    onPick={(choice) => void window.sslink.setLanguage(choice).then(setLanguage, (err) => setError(romError(err)))}
                  />
                  <h3>{t.look.theme}</h3>
                  <ThemeTab locale={locale} theme={settings.theme} onPick={(theme) => change({ theme })} />
                  <LayoutTab locale={locale} settings={settings} columnOver={over} onChange={change} />
                </>
              ),
            },
            {
              id: 'video',
              label: t.settings.tabs.video,
              content: (
                <VideoTab
                  locale={locale}
                  resolution={settings.resolution}
                  opened={session && session.resolution}
                  canUpscale={session?.resolution !== null}
                  filter={settings.filter}
                  wide={settings.wide}
                  canWiden={session && session.canWiden}
                  screens={session?.screens ?? []}
                  onChange={change}
                />
              ),
            },
            {
              id: 'controls',
              label: t.settings.tabs.controls,
              content: (
                <>
                  <TouchPadSetting locale={locale} mode={settings.touchPad} onPick={(mode) => change({ touchPad: mode })} />
                  <ControlsTab
                    locale={locale}
                    controls={controls}
                    onChange={setControls}
                    padName={padName}
                    stick={!!session?.stick}
                    useless={[...(session?.withoutXY ? (['x', 'y'] as const) : []), ...(session?.screens.length === 1 ? (['swap'] as const) : [])]}
                    onPadPress={(cb) => {
                      padPress.current.add(cb);
                      return { dispose: () => padPress.current.delete(cb) };
                    }}
                  />
                </>
              ),
            },
            {
              id: 'debug',
              label: t.settings.tabs.debug,
              apart: true,
              content: (
                <DebugTab
                  onReport={() => void window.sslink.openDiscord()}
                  locale={locale}
                  info={debugInfo({ version: DEV_VERSION ?? room?.version ?? null, session, speed: settings.speed, realSpeed, padName, locale })}
                />
              ),
            },
          ]}
          onClose={() => {
            setSettingsOpen(false);
            game.current?.focus();
          }}
        />
      )}
    </>
  );
}
