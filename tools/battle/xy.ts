// Combates reales de Kalos, con pulsaciones en copias ya situadas (docs/herramientas.md).
import { isUnavailable } from '@ss-link/core';
import { BATTLE } from '@ss-link/family-pokemon';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describeBattle } from '../headless/report';
import { closeGame, play } from '../n3ds/play';

export async function battleXY(rom: string, sav: string, scenario: string, shots: string | null) {
  if (!['salvaje', 'horda', 'entrenador'].includes(scenario)) throw new Error('--caso salvaje|horda|entrenador');
  const dir = shots ?? mkdtempSync(join(tmpdir(), 'ss-battle-'));
  mkdirSync(dir, { recursive: true });
  try {
    const game = await play(rom, readFileSync(sav), dir);
    const { cap, run, press, shot, touch } = game;
    const battle = cap.get(BATTLE);
    if (isUnavailable(battle)) throw new Error(battle.reason);
    const fail = (why: string): never => {
      shot('parado');
      throw new Error(why);
    };
    const outside = battle.read();
    if (!isUnavailable(outside)) return fail('Ya había un combate al cargar la partida');
    const trainer = scenario === 'entrenador';
    const horde = scenario === 'horda';
    if (horde) {
      // La escena de Lucario en la primera visita termina en las flores. Miel en el segundo hueco.
      for (let i = 0; i < 55; i++) await press('A', 60);
      await press('X', 90);
      await touch([80, 120], 460);
      await press('DOWN', 30);
      await press('A', 70);
      await press('A', 160);
    }
    if (trainer) await press('UP', 50, 10);
    for (let i = 0; i < 100 && isUnavailable(battle.read()); i++) {
      if (trainer || horde) await press('A', 40);
      else await press(i % 2 ? 'LEFT' : 'RIGHT', 35, 38);
    }
    const start = battle.read();
    if (isUnavailable(start)) return fail(start.reason);
    const initial = describeBattle(start);
    console.log(initial);
    const foe = start.foes[0];
    if (!start.player?.active.length || start.kind !== (trainer ? 'trainer' : 'wild') || foe.active.length !== (horde ? 5 : 1))
      fail('Bandos o campo inesperados');
    if (trainer && (!foe.trainer || foe.mons.length < 2)) fail('Falta el nombre o el equipo del entrenador');
    // Deja acabar la entrada de los combatientes antes de elegir una orden.
    for (let i = 0; i < 18; i++) await press('B', 45);
    shot(scenario);
    let changed = false;
    let last = initial;
    let absent = 0;
    for (let i = 0; i < 240; i++) {
      const now = battle.read();
      if (isUnavailable(now)) {
        await run(15);
        if (now.reason !== outside.reason) absent = 0;
        else if (++absent >= 12) break;
        continue;
      }
      absent = 0;
      const side = now.foes[0];
      if (!now.player || side.mons.length !== foe.mons.length || side.trainer !== foe.trainer) fail('Cambio de bando inesperado');
      const report = describeBattle(now);
      if (report !== last) console.log(report);
      last = report;
      if (trainer && !changed && side.active.some((slot) => !foe.active.includes(slot))) {
        if (side.mons[foe.active[0]].hp !== 0) fail('Se esperaba el relevo de un Pokémon debilitado');
        changed = true;
        await run(180);
        shot('relevo');
      }
      // A elige el primer ataque. B descarta el cambio propio. Con salvajes se toca «Huir».
      if (!trainer && i % 12 === 0) await touch([160, 223], 45);
      else await press(trainer && side.active.length ? 'A' : 'B', 40);
    }
    const end = battle.read();
    if (absent < 12 || !isUnavailable(end) || end.reason !== outside.reason) fail('El combate no termina');
    if (trainer && !changed) fail('No se leyó el relevo del entrenador');
    shot('fin');
    console.log('Fin del combate');
  } finally {
    closeGame();
    if (!shots) rmSync(dir, { recursive: true, force: true });
  }
}
