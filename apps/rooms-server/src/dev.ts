// Servidor de salas local, para desarrollar con dos instancias de la app en este PC: `pnpm --filter @ss-link/rooms-server dev`.
import { startLocalServer } from './node-server';

void startLocalServer({ port: Number(process.env.PORT ?? 8787) }).then((server) => {
  console.log(`Servidor de salas local en ${server.url} (Ctrl+C para pararlo)`);
  console.log(`Arranca la app apuntando a él con la opción --rooms-url=${server.url}`);
});
