import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { romError } from './rom-error';
import type { LibraryApi, RomRow } from '../preload/preload';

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

function Cover({ game, api }: { game: Game; api: LibraryApi }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    void api
      .cover(game.id)
      .then(async (bytes) => {
        if (!bytes || !active) return;
        const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/png' }));
        const ctx = canvas.current?.getContext('2d');
        if (active && ctx) {
          ctx.drawImage(bitmap, 0, 0, 384, 384);
          setReady(true);
        }
        bitmap.close();
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [api, game.id]);
  const initials = game.name
    .split(' ')
    .at(-1)
    ?.replace(/[^A-Z]/g, '');
  return (
    <span className="game-cover" aria-hidden="true">
      {!ready && (initials || game.name[0])}
      <canvas hidden={!ready} width={384} height={384} ref={canvas} />
    </span>
  );
}

export function Selector({ api, play, ref }: { api: LibraryApi; play: (path: string) => void; ref?: Ref<{ open(): void }> }) {
  const [catalog, setCatalog] = useState<Catalog>({ games: [], entries: [] });
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [manage, setManage] = useState<Game | null>(null);
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { games, entries } = catalog;
  const rows = (game: Game) => entries.filter((e) => e.game === game.id);
  const chosen = (game: Game) => rows(game).find((r) => r.id === selected[game.id]) ?? rows(game).at(-1);
  const latest = entries.findLast((e) => games.some((g) => g.id === e.game));
  const recent = games.find((g) => g.id === latest?.game);
  const refresh = async () => setCatalog(await api.catalog());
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
    void refresh().catch((err) => setError(romError(err)));
  }, [api]);
  useImperativeHandle(ref, () => ({
    open: () => {
      if (!prompt) void run(() => pick());
    },
  }));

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
      setManage(null);
      await refresh();
      if (!recent) play(await api.path(id));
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

  function card(game: Game, hero = false) {
    const rom = chosen(game);
    const count = rows(game).length;
    return (
      <article className={hero ? 'featured' : ''} key={game.id}>
        <Cover game={game} api={api} />
        <div className="game-info">
          {hero && <small>Último juego</small>}
          {hero ? <h1>{game.name}</h1> : <strong>{game.name}</strong>}
          <p title={rom?.path}>
            {!rom ? 'Sin ROM añadida' : rom.missing ? 'No se encuentra ' + rom.name : language(rom) + ' · ' + rom.name}
          </p>
        </div>
        <div className="game-actions">
          {!rom ? (
            <button onClick={() => run(() => pick(game))}>Añadir ROM</button>
          ) : (
            <>
              {rom.missing ? (
                <button onClick={() => run(() => pick(game, rom))}>Localizar ROM</button>
              ) : (
                <button
                  className="play-game primary"
                  onClick={() =>
                    run(async () => {
                      await verify(rom.verified, rom.name, async () => play(await api.path(rom.id)));
                    })
                  }
                >
                  Jugar
                </button>
              )}
              <button onClick={() => setManage(game)}>Mis ROMs ({count})</button>
            </>
          )}
        </div>
      </article>
    );
  }

  function library(game: Game) {
    const current = chosen(game);
    return (
      <>
        <button onClick={() => setManage(null)}>← Volver</button>
        <h1>Mis ROMs · {game.name}</h1>
        <p>Elige el archivo que quieres usar. Cada ROM conserva su partida.</p>
        {rows(game).map((r) => (
          <button
            key={r.id}
            className="rom-option"
            aria-pressed={r.id === current?.id}
            onClick={() => {
              setSelected((s) => ({ ...s, [game.id]: r.id }));
              setManage(null);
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
          <button onClick={() => run(() => pick(game))}>Añadir otra ROM</button>
          {current && (
            <button
              onClick={() =>
                setPrompt({
                  title: '¿Quitar del selector?',
                  detail: current.path + ' · Se conservarán el archivo y la partida.',
                  label: 'Quitar',
                  confirm: async () => {
                    await api.remove(current.id);
                    setManage(null);
                    await refresh();
                  },
                })
              }
            >
              Quitar la ROM seleccionada
            </button>
          )}
        </div>
      </>
    );
  }
  return (
    <div className="selector">
      <fieldset disabled={busy}>
        {error && <p role="alert">{error}</p>}
        {prompt ? (
          <article className="featured">
            <div className="game-info">
              <h1>{prompt.title}</h1>
              <p>{prompt.detail}</p>
            </div>
            <div className="game-actions">
              <button className="play-game primary" onClick={() => run(prompt.confirm)}>
                {prompt.label}
              </button>
              <button onClick={() => setPrompt(null)}>Cancelar</button>
            </div>
          </article>
        ) : manage ? (
          library(manage)
        ) : (
          <>
            {recent ? (
              card(recent, true)
            ) : (
              <article className="featured">
                <div className="game-info">
                  <small>Nintendo DS</small>
                  <h1>Empieza a jugar</h1>
                  <p>Abre una ROM de tu equipo o elige un juego de la lista.</p>
                </div>
                <div className="game-actions">
                  <button className="play-game primary" onClick={() => run(() => pick())}>
                    Abrir archivo .nds
                  </button>
                </div>
              </article>
            )}
            <h2>{recent ? 'Otros juegos compatibles' : 'Juegos compatibles'}</h2>
            {games.filter((g) => g !== recent).map((g) => card(g))}
          </>
        )}
        {busy && <p role="status">Comprobando la ROM…</p>}
      </fieldset>
    </div>
  );
}
