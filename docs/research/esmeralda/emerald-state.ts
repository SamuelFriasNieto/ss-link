// Lo que queda de los amigos al guardar en el juego y en los estados, y si algo del juego toca la RAM en la que va el buzón.
// Uso (desde tools/): npx tsx ../docs/research/esmeralda/emerald-state.ts <rom> <rom americana> <símbolos> <carpeta> <caso>
//  guardar · sin-parche (el estado de `guardar`, sin poner nada) · con-parche · reabrir (la partida de `guardar`) · ram · ritmo · mapas · libre · cura
import { readFileSync, writeFileSync } from 'node:fs';
import { FREE_ROM, LOOKS, RAM, SLOT, start, UNUSED_GFX } from './emerald-game';

const [rom, en, symbols, dir, which] = process.argv.slice(2);
const say = (...what: unknown[]) => console.log(which.padEnd(11), ...what);
const SECTION = { size: 0x1000, data: 0xf80, id: 0xff4, counter: 0xffc };

/** Los personajes guardados en la partida: en el primer bloque (secciones 1 a 4), desde 0xA30. */
function saved(sav: Uint8Array) {
  const v = new DataView(sav.buffer, sav.byteOffset, sav.byteLength);
  const slot = [0, 14].map((s) => s * SECTION.size).sort((a, b) => v.getUint32(b + SECTION.counter, true) - v.getUint32(a + SECTION.counter, true))[0];
  const block = Array.from({ length: 14 }, (_, i) => slot + i * SECTION.size).find((at) => v.getUint16(at + SECTION.id, true) === 1)!;
  return Array.from({ length: 16 }, (_, i) => block + 0xa30 + i * 0x24).filter((at) => v.getUint8(at) & 1).map((at) => v.getUint8(at + 8));
}

void (async () => {
  if (which === 'reabrir') {
    const g = await start(rom, en, symbols, dir, `${dir}/con-amigos.sav`); // sin poner nada nuestro
    g.enter();
    say('personajes en el mapa:', g.objects().map((o) => o.localId).join(' '));
    g.shot('reabrir');
    process.exit(0);
  }
  const g = await start(rom, en, symbols, dir, `${dir}/hierba.sav`);
  g.enter();
  const alive = () => (g.player.run(10), g.call(g.at.ArePlayerFieldControlsLocked, []).result !== null);
  const friends = () => {
    g.patch('girl');
    g.call(g.at.PatchObjectPalette, [0x1110, SLOT]);
    const me = g.objects().find((o) => o.isPlayer)!;
    g.spawn(0, LOOKS.boy[0], me.x + 1, me.y, me.elevation);
    g.spawn(1, UNUSED_GFX + 1, me.x - 2, me.y, me.elevation);
  };
  if (which === 'guardar') {
    friends();
    writeFileSync(`${dir}/con-amigos.state`, g.emu.saveState()!);
    const sav = g.player.save();
    writeFileSync(`${dir}/con-amigos.sav`, sav);
    say('en el mapa:', g.objects().map((o) => o.localId).join(' '), '· en la partida:', saved(sav).join(' '), '· sigue vivo:', alive());
  }
  if (which === 'sin-parche') {
    say('carga:', g.emu.loadState(new Uint8Array(readFileSync(`${dir}/con-amigos.state`))), g.ours().map((o) => o.localId).join(' '));
    // Los dibujos 76 a 79 son aquí los muñecos del juego.
    g.player.run(120);
    g.shot('estado-sin-parche');
    const from = g.player.place;
    g.player.run(17, 'DOWN'); g.player.run(20);
    say('se mueve:', JSON.stringify(from) !== JSON.stringify(g.player.place));
    // Lo que haría la app: poner lo suyo y quitar a los que haya.
    g.patch('girl');
    for (const o of g.ours()) say('quitar', o.localId, g.remove(o.i).result !== null);
    say('quedan', g.ours().length, 'vivo', alive());
  }
  if (which === 'con-parche') {
    friends();
    const before = g.emu.saveState()!;
    g.player.run(17, 'DOWN');
    g.player.run(60);
    say('carga:', g.emu.loadState(before), 'vivo', alive(), g.ours().map((o) => o.localId).join(' '));
    // Con una llamada pedida y sin hacer dentro del estado
    g.request(g.at.ArePlayerFieldControlsLocked, []);
    const pending = g.emu.saveState()!;
    g.player.run(5);
    g.emu.loadState(pending);
    g.player.run(2);
    say('la pedida se hace al cargarlo:', g.u32(g.box) === 0, 'vivo', alive());
  }
  if (which === 'mapas') {
    const seen = () => g.ours().map((o) => `${o.localId}@${o.x},${o.y}`).join(' ');
    g.player.cross(0x000a, 'RIGHT');
    friends();
    say('en', JSON.stringify(g.player.place), seen());
    g.player.run(17, 'LEFT'); g.player.run(20);
    for (let i = 0; i < 3 && g.player.place.map !== 0x0011; i++) { g.player.run(17, 'LEFT'); g.player.run(20); }
    say('andando a la Ruta 102', JSON.stringify(g.player.place), 'amigos', seen() || 'ninguno', '· vivo', alive());
    g.shot('ruta');
    for (const o of g.ours()) g.remove(o.i);
    g.player.cross(0x000a, 'RIGHT');
    const me = g.objects().find((o) => o.isPlayer)!;
    g.spawn(3, LOOKS.boy[0], me.x, me.y, me.elevation);
    say('otro, en el pueblo:', seen());
    g.player.enter(0x0202, 'UP'); // el Centro Pokémon
    say('por una puerta', JSON.stringify(g.player.place), 'amigos', seen() || 'ninguno', '· vivo', alive());
    const inside = g.objects().find((o) => o.isPlayer)!;
    say('dentro:', g.spawn(4, LOOKS.boy[0], inside.x + 1, inside.y, inside.elevation), seen());
    g.player.run(30);
    g.shot('centro');
  }
  if (which === 'libre') {
    friends();
    const colors = () => Array.from({ length: 16 }, (_, i) => g.u16(0x02037714 + (16 + SLOT) * 32 + i * 2).toString(16)).join('');
    const mine = colors();
    const signs = () => `mapa en marcha ${g.u32(RAM.main + 4) === (g.at.CB2_Overworld | 1)} · bloqueado ${g.u8(RAM.locked)} · guion ${g.u8(RAM.script)} · fundido ${(g.u8(RAM.fade + 7) & 0x80) !== 0} · paso ${g.u8(RAM.avatar + 3)} → libre ${g.free()}`;
    const after = (what: string) => say(what.padEnd(22), signs(), '· amigos', g.ours().length, '· paleta', colors() === mine ? 'igual' : 'perdida');
    after('de pie');
    g.player.run(6, 'DOWN'); after('en mitad de un paso'); g.player.run(30);
    g.player.tap('START', 30); after('menú abierto');
    while (g.player.menu !== 1) g.player.tap('DOWN', 6);
    g.player.tap('A', 200); g.shot('pantalla'); after('en una pantalla');
    g.player.until('el mapa', () => g.player.onField && g.u8(RAM.locked) === 0, ['B'], 3000); g.player.run(30); after('al volver');
    g.call(g.at.PatchObjectPalette, [0x1110, SLOT]);
    g.player.stroll('un combate', () => !g.player.onField);
    g.player.run(300); after('en un combate');
    let first = '';
    g.player.until('acabarlo', () => g.player.onField, ['A', 'A', 'B'], 20_000);
    for (let i = 0; i < 90 && !first; i++) { if (g.free()) first = `${i} fotogramas`; else g.player.run(1); }
    after(`tras él (${first})`);
    g.shot('tras-combate');
    say('vivo', alive());
  }
  if (which === 'cura') {
    const [party, count] = [0x020244ec, 0x020244e9];
    g.patch('girl');
    const read = () => [g.u32(party + 0x50), g.u16(party + 0x56), g.u16(party + 0x58)];
    g.emu.write('main', party + 0x50, new Uint8Array([8, 0, 0, 0, 100, 0, 3, 0])); // envenenado, con 3 PS
    const hurt = read();
    g.call(g.at.HealPlayerParty, []);
    say(`equipo de ${g.u8(count)} · estado, PS y máximo: ${hurt} → ${read()}`);
  }
  if (which === 'ram') {
    const size = RAM.freeTo - RAM.freeFrom;
    const mark = Uint8Array.from({ length: size }, (_, i) => (i * 73 + 41) & 0xff);
    g.emu.write('main', RAM.freeFrom, mark);
    const tail = Uint8Array.from(g.emu.read('main', { address: FREE_ROM, length: 0x0900_0000 - FREE_ROM })!.raw);
    say('lo que hay en la ROM libre:', new Set(tail));
    let fights = 0;
    const field = () => g.player.onField;
    g.player.toGrass();
    for (let i = 0; i < 3; i++) {
      g.player.stroll('un combate', () => !field());
      fights++;
      g.player.until('acabarlo', field, ['A', 'A', 'B'], 20_000);
      g.player.run(100);
    }
    // todas las pantallas del menú
    for (let option = 0; option < 5; option++) {
      g.player.tap('START', 30);
      for (let i = 0; i < 7; i++) g.player.tap('UP', 4);
      while (g.player.menu !== option) g.player.tap('DOWN', 6);
      g.player.tap('A', 200);
      g.player.until('volver al mapa', () => field() && g.u8(RAM.locked) === 0, ['B'], 4_000);
      g.player.run(60);
    }
    g.player.save();
    const now = g.emu.read('main', { address: RAM.freeFrom, length: size })!.raw;
    const bad = now.findIndex((b, i) => b !== mark[i]);
    say(`${fights} combates, 5 pantallas y guardar, ${g.player.frames} fotogramas:`, bad < 0 ? `los ${size} bytes, sin tocar` : `tocado 0x${(RAM.freeFrom + bad).toString(16)}`);
  }
  if (which === 'ritmo') {
    friends();
    let busy = 0;
    const n = 3000;
    const t = performance.now();
    for (let i = 0; i < n; i++) {
      if (g.u32(g.box) === 0) g.request(g.at.HealPlayerParty, []);
      g.player.run(1);
      if (g.u32(g.box) === 2) busy++;
    }
    say(`${n} fotogramas curando en todos: ${g.u32(g.box + 48) >>> 0} llamadas; el fotograma acaba dentro de lo nuestro ${busy} veces; ${Math.round(n / ((performance.now() - t) / 1000))} fps`);
    const t2 = performance.now();
    for (let i = 0; i < 200; i++) g.patch('girl');
    say(`poner el parche: ${((performance.now() - t2) / 200).toFixed(2)} ms; vivo`, alive());
  }
  process.exit(0);
})().catch((e) => { say(String(e)); process.exit(1); });
