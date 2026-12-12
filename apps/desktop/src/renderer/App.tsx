import { RoomClient } from '@ss-link/adapter-network-websocket';
import type { FeatureStatus } from '@ss-link/core';
import { useEffect, useRef, useState } from 'react';
import type { SslinkApi } from '../preload/preload';
import { Audio } from './audio';
import { ChatPanel } from './Chat';
import { EngineClient } from './engine-client';
import { features as featureUis } from './features';
import { Input } from './input';
import { RoomPanel } from './Room';
import { RoomChat } from './room-chat';
import { linkRoomToEngine } from './room-link';
import { showFrame } from './screen';
import { UpdateBar } from './UpdateBar';

declare global {
  interface Window {
    sslink: SslinkApi;
  }
}

interface SessionInfo {
  label: string;
  level: string | null;
  gameCode: string;
  features: FeatureStatus[];
}

const LEVEL_TEXT: Record<string, string> = { exact: 'versión conocida', code: 'versión no verificada', prefix: 'otra versión del juego' };

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [client, setClient] = useState<EngineClient | null>(null);
  const [status, setStatus] = useState('Sin ROM cargada');
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [lastRom, setLastRom] = useState<string | null>(null);
  // La sala es de la app, no del juego (ADR 0013): existe sin ROM y sobrevive a los cambios de ROM.
  const [room, setRoom] = useState<{ client: RoomClient | null; version: string } | null>(null);

  // El canal con cada proceso de motor nuevo llega por window.postMessage desde el preload.
  useEffect(() => {
    const onPort = (e: MessageEvent) => {
      if (e.data === 'engine-port' && e.ports[0]) setClient(new EngineClient(e.ports[0]));
    };
    window.addEventListener('message', onPort);
    window.sslink.onEngineCrashed((code) => {
      setError(`El motor se ha cerrado inesperadamente (código ${code}). Puedes volver a cargar la ROM.`);
      setClient(null); // ese motor ya no existe: la sala deja de anunciar su juego
    });
    window.sslink.onAutoload((path) => void load(path));
    void window.sslink.lastRom().then(setLastRom);
    void window.sslink.appInfo().then(({ version, roomsUrl }) =>
      setRoom({ client: roomsUrl ? new RoomClient({ serverUrl: roomsUrl, appVersion: version }) : null, version }),
    );
    return () => window.removeEventListener('message', onPort);
  }, []);

  // Conecta imagen, sonido, controles y estado con el motor actual.
  useEffect(() => {
    if (!client || !canvas.current) return;
    const cv = canvas.current;
    const ctx = cv.getContext('2d')!;
    const audio = new Audio();
    const subs = [
      client.on('av', (m) => audio.start(m.av.sampleRate)),
      client.on('audio', (m) => audio.push(new Int16Array(m.samples))),
      client.on('frame', (m) =>
        showFrame(
          m,
          (rgba, width, height) => {
            if (cv.width !== width || cv.height !== height) [cv.width, cv.height] = [width, height];
            ctx.putImageData(new ImageData(rgba, width, height), 0, 0);
          },
          () => client.send({ t: 'frame-ack' }),
        ),
      ),
      client.on('session', (m) => setSession(m)),
      client.on('error', (m) => setError(m.message)),
    ];
    const input = new Input(window, cv, (state) => client.send({ t: 'input', state }));
    void input;
    return () => {
      subs.forEach((s) => s.dispose());
      audio.stop();
    };
  }, [client]);

  // El chat es de la sala, no del juego (ADR 0019): vive mientras viva el cliente de la sala.
  const [chat, setChat] = useState<RoomChat | null>(null);
  useEffect(() => {
    if (!room?.client) return;
    const c = new RoomChat(room.client);
    setChat(c);
    return () => {
      c.dispose();
      setChat(null);
    };
  }, [room]);

  // La sala habla con el motor de la ROM cargada en cada momento.
  useEffect(() => {
    if (!room?.client || !client) return;
    const link = linkRoomToEngine(room.client, client);
    return () => link.dispose();
  }, [room, client]);

  async function load(path: string | null) {
    if (!path) return;
    setError(null);
    setSession(null);
    setStatus('Cargando…');
    try {
      await window.sslink.loadRom(path);
      setStatus(path);
      canvas.current?.focus();
    } catch (err) {
      setError(`No se pudo cargar: ${(err as Error).message}`);
    }
  }

  return (
    <>
      <header>
        <button onClick={async () => load(await window.sslink.pickRom())}>Cargar ROM</button>
        {lastRom && (
          <button title={lastRom} onClick={() => load(lastRom)}>
            Última ROM
          </button>
        )}
        <span id="status">{status}</span>
      </header>
      <UpdateBar api={window.sslink} />
      {error && <p className="error">{error}</p>}
      <main>
        <canvas id="screen" ref={canvas} width={256} height={384} tabIndex={0} />
        <aside id="side">
          {room && (
            <section>
              <RoomPanel room={room.client} appVersion={room.version} store={window.localStorage} />
            </section>
          )}
          {chat && <ChatPanel chat={chat} />}
          {session && (
            <section>
              <h2>{session.label}</h2>
              <p className="muted">
                {session.gameCode} · {session.level ? LEVEL_TEXT[session.level] : 'juego no reconocido'}
              </p>
              <ul className="features">
                {session.features.map((f) => (
                  <li key={f.id} className={f.available ? '' : 'muted'}>
                    {f.name}
                    {!f.available && ` — ${f.reason}`}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {client &&
            session?.features
              .filter((f) => f.available && featureUis[f.id])
              .map((f) => {
                const Ui = featureUis[f.id];
                return (
                  <section key={f.id}>
                    <Ui channel={client.channel(f.id)} />
                  </section>
                );
              })}
        </aside>
      </main>
    </>
  );
}
