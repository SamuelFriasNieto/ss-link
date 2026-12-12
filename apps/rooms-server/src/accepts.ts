// ¿Deja entrar el servidor publicado a la app que se va a publicar? (ADR 0017). Si cambia el protocolo de sala, el
// servidor va antes que la app (ADR 0014): si no, al actualizarse los jugadores se quedarían sin salas.
import { newRoomCode, parseServerMsg, roomUrl } from '@ss-link/adapter-network-websocket';

/** Entra en una sala nueva y sale. Devuelve qué falla, o null si el servidor acepta esta versión de la app. */
export function checkServer(server: string, timeoutMs = 15_000): Promise<string | null> {
  return new Promise((resolve) => {
    const ws = new WebSocket(roomUrl(server, newRoomCode()));
    // Solo cuenta la primera vez: después de `end`, el cierre que provoca también avisa.
    const end = (problem: string | null) => {
      clearTimeout(timer);
      resolve(problem);
      ws.close();
    };
    const timer = setTimeout(() => end(`El servidor de salas (${server}) no contesta.`), timeoutMs);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'join', name: 'Publicación', appVersion: '0.0.0' }));
    ws.onerror = () => end(`No se puede conectar con el servidor de salas (${server}): no contesta.`);
    ws.onclose = () => end(`El servidor de salas (${server}) ha cerrado la conexión sin dejar entrar.`);
    ws.onmessage = (e) => {
      const m = parseServerMsg(String(e.data));
      if (m?.t === 'welcome') end(null);
      if (m?.t === 'refused') end(`El servidor de salas rechaza esta app (${m.reason}): publica antes el servidor (apps/rooms-server/CLAUDE.md).`);
    };
  });
}
