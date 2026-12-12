// Comprueba, antes de publicar la app, que el servidor de salas la deja entrar:
//   pnpm --filter @ss-link/rooms-server run check wss://<servidor>
import { checkServer } from './accepts';

const server = process.argv[2];
if (!server) throw new Error('Falta la dirección del servidor (la de apps/desktop/rooms.json).');
void checkServer(server).then((problem) => {
  if (problem) console.error(problem);
  else console.log(`${server} acepta esta versión de la app.`);
  process.exit(problem ? 1 : 0);
});
