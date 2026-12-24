// La portada (ADR 0022): el último juego a toda la ventana, con lo que se recuerda de su partida, y las carátulas de los demás.
import { Hp, MonSprite } from '@ss-link/family-pokemon/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { LibraryApi, RomRow } from '../preload/preload';
import { ago } from './ago';
import { fromBase64, loadLastGame, type LastMon, type Picture } from './last-game';
import { romError } from './rom-error';

type Catalog = Awaited<ReturnType<LibraryApi['catalog']>>;
type Game = Catalog['games'][number];
interface Prompt {
  title: string;
  detail: string;
  label: string;
  confirm: () => Promise<void>;
}

const languages: Record<string, string> = {
  S: 'Español',
  E: 'Inglés',
  P: 'Inglés',
  J: 'Japonés',
  D: 'Alemán',
  F: 'Francés',
  I: 'Italiano',
  K: 'Coreano',
};
const language = (rom: RomRow) => languages[rom.code?.[3] ?? ''] ?? 'Idioma desconocido';
/** Todos se llaman «Pokémon …»: en grande sobra. */
const short = (game: Game) => game.name.replace(/^Pokémon /, '');
const saved = (rom: RomRow) => (rom.savedAt === null ? 'Sin guardar' : `Guardado ${ago(rom.savedAt, Date.now())}`);

/** Un PNG en un lienzo, que se queda escondido hasta que está: la ventana no deja imágenes `data:` (CSP). */
function usePng(png: () => Promise<Uint8Array | null>, key: string, size: (image: ImageBitmap) => { width: number; height: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void png()
      .then(async (bytes) => {
        if (!bytes || !active) return;
        const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/png' }));
        const c = canvas.current;
        const ctx = c?.getContext('2d');
        if (active && c && ctx) {
          Object.assign(c, size(bitmap));
          ctx.imageSmoothingEnabled = c.width < bitmap.width;
          ctx.drawImage(bitmap, 0, 0, c.width, c.height);
          setReady(key);
        }
        bitmap.close();
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [key]);
  return { canvas, ready: ready === key };
}

function Cover({ game, api }: { game: Game; api: LibraryApi }) {
  const { canvas, ready } = usePng(() => api.cover(game.id), game.id, () => ({ width: 384, height: 384 }));
  return (
    <span className="game-cover" aria-hidden="true">
      {!ready && short(game)[0]}
      <canvas hidden={!ready} ref={canvas} />
    </span>
  );
}

/** La pantalla de cuando se guardó, de fondo. En píxeles enteros: la panorámica se ensancha aquí. */
function Backdrop({ picture }: { picture: Picture }) {
  const { canvas, ready } = usePng(
    async () => fromBase64(picture.png),
    picture.png,
    (b) => ({ width: Math.round(b.height * picture.ratio), height: b.height }),
  );
  return (
    <div className="home-picture" aria-hidden="true">
      <canvas hidden={!ready} ref={canvas} />
    </div>
  );
}

const Team = ({ team }: { team: LastMon[] }) => (
  <div className="minis">
    {team.map((mon, i) => (
      <span key={i} className={`mini-mon${!mon.egg && mon.hp === 0 ? ' fainted' : ''}`} title={mon.egg ? 'Huevo' : mon.name}>
        <MonSprite sprite={mon.sprite} />
        {!mon.egg && <Hp hp={mon.hp} maxHp={mon.maxHp} />}
      </span>
    ))}
  </div>
);

export function Selector({ api, play }: { api: LibraryApi; play: (path: string) => void }) {
  const [catalog, setCatalog] = useState<Catalog>({ games: [], entries: [] });
  /** Hasta que llega la biblioteca no se sabe si hay partidas: no se enseña «Empieza a jugar» a quien ya tiene. */
  const [loaded, setLoaded] = useState(false);
  const [selected, setSelected] = useState<Record<string, string>>({});
  /** El juego que se ha pulsado en la fila de abajo; si no, el último al que se jugó. */
  const [picked, setPicked] = useState<string | null>(null);
  const [managing, setManaging] = useState(false);
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { games, entries } = catalog;
  const rows = (game: Game) => entries.filter((e) => e.game === game.id);
  const chosen = (game: Game) => rows(game).find((r) => r.id === selected[game.id]) ?? rows(game).at(-1);
  // La biblioteca va por orden de uso, con la última al final. Sin ROM, el orden de siempre.
  const sorted = games.toSorted((a, b) => entries.findLastIndex((e) => e.game === b.id) - entries.findLastIndex((e) => e.game === a.id));
  const shown = sorted.find((g) => g.id === picked && chosen(g)) ?? sorted.find((g) => chosen(g));
  const rom = shown && chosen(shown);
  const romId = rom?.id;
  const savedAt = rom?.savedAt ?? null;
  const last = useMemo(() => (romId ? loadLastGame(window.localStorage, romId, savedAt) : null), [romId, savedAt]);
  const refresh = async () => {
    setCatalog(await api.catalog());
    setLoaded(true);
  };
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setPrompt(null);
    try {
      await action();
    } catch (err) {
      setError(romError(err));
      await refresh().catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void refresh().catch((err) => {
      setError(romError(err));
      setLoaded(true);
    });
  }, [api]);

  function verify(verified: boolean | undefined, name: string, confirm: Prompt['confirm']) {
    if (verified) return confirm();
    setPrompt({
      title: 'Versión no verificada',
      detail: name + ' · Algunas funciones podrían fallar con esta versión.',
      label: 'Usar de todos modos',
      confirm,
    });
  }

  async function pick(target?: Game, locate?: RomRow) {
    const preview = await api.preview();
    if (!preview) return;
    const game = games.find((g) => g.id === preview.game);
    if (!game) throw Error('Juego no compatible');
    const accept = async () => {
      const id = await api.accept(locate?.id);
      if (!id) return;
      setSelected((s) => ({ ...s, [game.id]: id }));
      setPicked(game.id);
      setManaging(false);
      await refresh();
      if (!shown) play(await api.path(id));
    };
    const check = async () => {
      await verify(preview.verified, preview.name, accept);
    };
    if (target && game.id !== target.id) {
      setPrompt({
        title: 'Esta ROM es de ' + game.name,
        detail: preview.name + ' · Has elegido ' + target.name + '. ¿Quieres añadirla al juego correcto?',
        label: 'Añadir a ' + game.name,
        confirm: check,
      });
    } else await check();
  }

  function hero(game: Game, rom: RomRow) {
    const several = rows(game).length > 1;
    return (
      <>
        <h1>{short(game)}</h1>
        <p>
          {rom.missing
            ? 'No se encuentra ' + rom.name
            : last?.place
              ? `${last.place}, ${saved(rom).toLowerCase()}`
              : saved(rom)}
        </p>
        {several && (
          <p className="muted" title={rom.path}>
            {language(rom)} · {rom.name}
          </p>
        )}
        {!!last?.team.length && <Team team={last.team} />}
        <div className="game-actions">
          {rom.missing ? (
            <button className="primary" onClick={() => run(() => pick(game, rom))}>
              Localizar ROM
            </button>
          ) : (
            <button
              className="primary"
              onClick={() =>
                run(async () => {
                  await verify(rom.verified, rom.name, async () => play(await api.path(rom.id)));
                })
              }
            >
              {rom.savedAt === null ? 'Jugar' : 'Seguir jugando'}
            </button>
          )}
          <button onClick={() => setManaging(true)}>Cambiar de ROM</button>
        </div>
      </>
    );
  }

  function library(game: Game, current: RomRow) {
    return (
      <div className="home-panel">
        <h2>Mis ROMs de {short(game)}</h2>
        <p className="muted">Elige el archivo que quieres usar. Cada ROM conserva su partida.</p>
        {rows(game).map((r) => (
          <button
            key={r.id}
            className="rom-option"
            aria-pressed={r.id === current.id}
            onClick={() => {
              setSelected((s) => ({ ...s, [game.id]: r.id }));
              setPicked(game.id);
              setManaging(false);
            }}
          >
            <strong>
              {language(r)} · {r.name}
              {r.missing ? ' · No encontrada' : ''}
            </strong>
            <span>{r.path}</span>
          </button>
        ))}
        <div className="game-actions">
          <button onClick={() => setManaging(false)}>Volver</button>
          <button onClick={() => run(() => pick(game))}>Añadir otra ROM</button>
          <button
            onClick={() =>
              setPrompt({
                title: '¿Quitar del selector?',
                detail: current.path + ' · Se conservarán el archivo y la partida.',
                label: 'Quitar',
                confirm: async () => {
                  await api.remove(current.id);
                  setManaging(false);
                  await refresh();
                },
              })
            }
          >
            Quitar la ROM seleccionada
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="selector">
      {last?.picture ? (
        <Backdrop picture={last.picture} />
      ) : (
        shown && (
          <div className="home-cover">
            <Cover key={shown.id} game={shown} api={api} />
          </div>
        )
      )}
      <b className="brand">ss-link</b>
      {loaded && (
        <fieldset disabled={busy}>
          <div className="home-page">
            <div className="hero">
              {error && <p role="alert">{error}</p>}
              {prompt ? (
                <div className="home-panel">
                  <h2>{prompt.title}</h2>
                  <p className="muted">{prompt.detail}</p>
                  <div className="game-actions">
                    <button className="primary" onClick={() => run(prompt.confirm)}>
                      {prompt.label}
                    </button>
                    <button onClick={() => setPrompt(null)}>Cancelar</button>
                  </div>
                </div>
              ) : shown && rom ? (
                managing ? library(shown, rom) : hero(shown, rom)
              ) : (
                <>
                  <h1>Empieza a jugar</h1>
                  <p>Abre una ROM de tu equipo o elige un juego de la lista.</p>
                  <div className="game-actions">
                    <button className="primary" onClick={() => run(() => pick())}>
                      Abrir archivo .nds
                    </button>
                  </div>
                </>
              )}
              {busy && <p role="status">Comprobando la ROM…</p>}
            </div>
            <div className="shelf">
              {sorted
                .filter((g) => g !== shown)
                .map((g) => {
                  const mine = chosen(g);
                  return (
                    <button
                      key={g.id}
                      className={mine || !shown ? undefined : 'without-rom'}
                      onClick={() => {
                        setManaging(false);
                        setPrompt(null);
                        setError('');
                        if (mine) setPicked(g.id);
                        else void run(() => pick(g));
                      }}
                    >
                      <Cover game={g} api={api} />
                      <strong>{short(g)}</strong>
                      <small>{!mine ? 'Añadir ROM' : mine.missing ? 'No se encuentra la ROM' : saved(mine)}</small>
                    </button>
                  );
                })}
            </div>
          </div>
        </fieldset>
      )}
    </div>
  );
}
