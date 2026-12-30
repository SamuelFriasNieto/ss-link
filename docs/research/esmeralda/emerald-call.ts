// ¿Se puede pedir a Esmeralda que llame a una función, y crear, mover y quitar personajes?
// Uso (desde tools/): npx tsx ../docs/research/esmeralda/emerald-call.ts <rom> <rom americana> <símbolos> <carpeta>
import { FIRST, LOOKS, SLOT, start, UNUSED_GFX } from './emerald-game';

const [rom, en, symbols, dir] = process.argv.slice(2);
void (async () => {
  const g = await start(rom, en, symbols, dir, `${dir}/hierba.sav`);
  g.enter();
  console.log('mapa', g.player.place, 'personajes', g.objects().map((o) => `${o.localId}:${o.gfx}@${o.x},${o.y} e${o.elevation}`).join(' '));
  console.log('nuestro código:', g.code.bytes.length, 'bytes; parche puesto:', g.patch('girl'));
  g.player.run(60);
  const me = g.objects().find((o) => o.isPlayer)!;
  console.log('sigue andando el juego:', g.free());
  console.log('paleta 11:', g.call(g.at.PatchObjectPalette, [0x1110, SLOT]));
  const boy = g.spawn(0, LOOKS.boy[0], me.x + 2, me.y, me.elevation);
  const girl = g.spawn(1, UNUSED_GFX, me.x - 2, me.y, me.elevation);
  const bike = g.spawn(2, UNUSED_GFX + 1, me.x, me.y - 2, me.elevation);
  console.log('crear', boy, girl, bike, g.ours());
  g.player.run(30);
  g.shot('llamada-1');
  g.order(girl.result!, 0x0b); // andar a la derecha
  g.order(boy.result!, 0x35); // correr abajo
  let n = 0;
  while (!g.object(girl.result!).finished && n++ < 60) g.player.run(1);
  console.log('un paso andando:', n, 'fotogramas', g.object(girl.result!).x - me.x);
  g.player.run(10);
  g.shot('llamada-2');
  // atravesarlo
  const from = g.player.place;
  g.player.run(17, 'LEFT'); g.player.run(20);
  g.player.run(17, 'LEFT'); g.player.run(20);
  console.log('el jugador, de', from, 'a', g.player.place, 'y ella está en', g.ours().map((o) => `${o.localId}@${o.x},${o.y}`).join(' '));
  // menú de equipo: vuelve a crear los dibujos de todos
  g.player.tap('START', 30); g.player.tap('DOWN', 10); g.player.tap('A', 200);
  g.shot('llamada-3');
  const colors = () => Array.from({ length: 16 }, (_, i) => g.u16(0x02037714 + (16 + SLOT) * 32 + i * 2).toString(16)).join(' ');
  g.player.tap('B', 200); g.player.tap('B', 60);
  console.log('paleta 11 tras el menú:', colors());
  g.call(g.at.PatchObjectPalette, [0x1110, SLOT]);
  console.log('y puesta otra vez:     ', colors());
  console.log('tras un menú', g.free(), g.ours().map((o) => o.localId));
  g.shot('llamada-4');
  for (const o of g.ours()) console.log('quitar', o.localId, g.remove(o.i));
  console.log('quedan', g.ours().length);
  // Cuántos caben, y a quién le toca irse
  const put = (id: number, n: number) => g.call(g.at.SpawnSpecialObjectEventParameterized, [0, 8, id, me.x + 7 + (n % 7) - 3, me.y + 7 - Math.floor(n / 7), me.elevation]).result;
  let made = 0;
  while (g.objects().length < 16 && made < 7 && put(FIRST + made, made) !== 16) made++;
  let others = 0;
  while (g.objects().length < 16 && others < 16) put(150 + others, 8 + others++);
  console.log('lleno:', g.objects().length, '· amigos', g.ours().length);
  console.log('otro amigo más:', put(FIRST + 6 - (7 - made), 3), '· uno del juego:', put(149, 5), '· amigos ahora', g.ours().length, '· está', g.objects().some((o) => o.localId === 149), '· total', g.objects().length);
  console.log('el mismo otra vez:', put(149, 6), '· amigos', g.ours().length);
  g.player.run(60);
  for (let i = 0; i < 8; i++) put(130 + i, i);
  console.log('ocho más del juego: amigos', g.ours().length, '· total', g.objects().length, '· sigue vivo', g.call(g.at.ArePlayerFieldControlsLocked, []).result !== null);
  g.shot('llamada-5');
  process.exit(0);
})();
