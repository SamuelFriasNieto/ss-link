// Prototipo (issue #373): guarda estados del juego en escenas concretas, para dibujarlas luego con cada motor (run.ts).
// Uso: tsx hd-3d/scenes.ts <rom> <copia.sav> <carpeta> <nombre>=<mapa>,<x>,<y> [combate]
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isUnavailable } from '@ss-link/core';
import { Player } from '../duo-battle/remote';
import { game, required } from '../game';

async function main() {
  const [rom, sav, dir, ...scenes] = process.argv.slice(2);
  mkdirSync(dir, { recursive: true });
  const p = new Player('A', resolve(rom), resolve(sav));
  await p.label;
  await p.boot();
  await p.ask({ op: 'prepare', evolution: false, solo: true });
  const keep = async (name: string) => {
    await p.ask({ op: 'state', load: false, file: join(dir, `${name}.state`) });
    await p.ask({ op: 'shot', file: join(dir, `${name}.png`) });
    console.log(name);
  };
  for (const scene of scenes) {
    if (scene === 'combate') {
      const at = required((await game(rom)).roles.approaching);
      const walk = at.walk ?? 'UP';
      await p.ask({ op: 'unbeat', trainers: [at.trainer] });
      await p.ask({ op: 'travel', map: at.map, x: at.x, y: at.y, facing: ['UP', 'DOWN', 'LEFT', 'RIGHT'].indexOf(walk) });
      await p.run(420);
      for (let i = 0; i < 4; i++) await p.run(16, [walk]);
      for (let i = 0; i < 200 && isUnavailable(await p.ask({ op: 'battle' })); i++) {
        await p.run(6, ['B']);
        await p.run(16);
      }
      for (let i = 0; i < 40; i++) {
        await p.run(6, ['B']);
        await p.run(20);
      }
      await keep('combate');
    } else {
      const [name, where] = scene.split('=');
      const [map, x, y] = where.split(',').map(Number);
      await p.ask({ op: 'travel', map, x, y, facing: 1 });
      await p.run(420);
      await keep(name);
    }
  }
  p.kill();
}

main().then(() => process.exit(0), (err) => {
  console.error(err);
  process.exit(1);
});
