import { encodePartyPk4, toWire, type BattleResult, type PlayerBattle, type PlayerStatus } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { expect, test, vi } from 'vitest';
import { Challenges } from './challenges';
import type { ChallengeMsg } from './wire';

const options = { wager: 500, exp: true, double: true };
const pokemon = toWire(encodePartyPk4(partyMon({ pid: 7, nickname: 'ANA', species: 152, level: 5, hp: 20, maxHp: 20 })));
class Game implements PlayerBattle {
  info: PlayerStatus = { rules: 'hgss', format: 'pk4', fighters: 2, money: 750, busy: null };
  status = () => this.info;
  reserve = vi.fn<PlayerBattle['reserve']>(() => [pokemon, pokemon]);
  prepare = vi.fn(() => true);
  cancel = vi.fn();
  start = vi.fn();
  surrender = vi.fn();
  opponentLeft = vi.fn();
  outcome = vi.fn((): BattleResult | null => null);
  exchange = vi.fn<PlayerBattle['exchange']>(() => []);
}

function room() {
  let now = 0;
  const mail: { from: string; to: string; msg: ChallengeMsg }[] = [];
  const players = new Map<string, Challenges>();
  function add(id: string) {
    const game = new Game();
    const duo = { busy: false };
    const panel = new Challenges({
      locale: 'es',
      game,
      name: (id) => id.toUpperCase(),
      now: () => now,
      elsewhere: () => (duo.busy ? 'En combate en pareja' : null),
      send: (to, msg) => mail.push({ from: id, to, msg: structuredClone(msg) }),
    });
    players.set(id, panel);
    return { panel, game, duo };
  }
  const ana = add('ana');
  const bob = add('bob');
  const car = add('car');
  const deliver = () => {
    for (let i = 0; mail.length; i++) {
      if (i > 100) throw new Error('Eco de mensajes');
      const { from, to, msg } = mail.shift()!;
      players.get(to)?.receive(from, msg);
    }
  };
  const frame = (ms = 16) => {
    now += ms;
    for (const p of players.values()) p.frame();
    deliver();
  };
  for (const [id, p] of players) p.peers([...players.keys(), 'old'].filter((x) => x !== id).map((id) => ({ id, game: 'hgss' })));
  frame();
  return {
    ana,
    bob,
    car,
    mail,
    deliver,
    frame,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

test('sin pareja, recorta al aceptar con los dos saldos actuales antes de arrancar', () => {
  const { ana, bob, car, deliver, frame } = room();
  expect(ana.panel.reason('old')).toBeTruthy();
  expect(ana.panel.reason('bob')).toBeNull();
  expect(ana.panel.offer('bob', options)).toBe(true);
  expect(ana.panel.offer('car', options)).toBe(false);
  deliver();
  expect(bob.panel.pending()).toMatchObject({ peer: 'ana', options, step: 'incoming' });
  frame();
  expect(car.panel.reason('bob')).toBeTruthy();
  ana.game.info.money = 201;
  bob.game.info.money = 301;
  bob.panel.answer(true);
  expect(bob.panel.reserved()).toBe(true);
  expect(bob.game.start).not.toHaveBeenCalled();
  deliver();
  for (const [side, player] of [ana, bob].entries()) {
    expect(player.game.prepare).toHaveBeenCalledWith(side, { ...options, wager: 201 }, [pokemon, pokemon]);
    expect(player.game.start).toHaveBeenCalledOnce();
  }
});

test.each([true, false])('cruce por mínimos y puesto según id, orden inverso %s', (reverse) => {
  const { ana, bob, deliver, mail } = room();
  bob.panel.offer('ana', options);
  ana.panel.offer('bob', { wager: 200, exp: false, double: true });
  if (reverse) mail.reverse();
  deliver();
  expect(ana.game.prepare).toHaveBeenCalledWith(0, { wager: 200, exp: false, double: true }, [pokemon, pokemon]);
  expect(bob.game.start).toHaveBeenCalledOnce();
});

test('la ocupación, las reglas y el equipo limitan las opciones, Todo incluye el resto', () => {
  const { ana, bob, frame } = room();
  bob.game.info.rules = 'otro';
  frame();
  expect(ana.panel.reason('bob')).toBeTruthy();
  bob.game.info.rules = 'hgss';
  bob.game.info.busy = 'Diálogo';
  frame();
  expect(ana.panel.reason('bob')).toBe('Diálogo');
  bob.game.info.busy = null;
  bob.game.info.fighters = 1;
  frame();
  expect(ana.panel.offer('bob', options)).toBe(false);
  for (const wager of [1, 1200, -1, 1.5]) expect(ana.panel.offer('bob', { ...options, double: false, wager })).toBe(false);
  expect(ana.panel.offer('bob', { ...options, double: false, wager: 750 })).toBe(true);
});

test.each(['rechazo', 'cancelación', 'ocupado', 'caduca', 'pareja', 'sale', 'equipo', 'preparación'])('sin liquidar si falla antes de iniciar: %s', (why) => {
  const { ana, bob, deliver, frame, advance } = room();
  ana.panel.offer('bob', options);
  deliver();
  if (why === 'rechazo') bob.panel.answer(false);
  if (why === 'cancelación') ana.panel.cancel();
  if (why === 'ocupado') ana.game.info.busy = 'Menú';
  if (why === 'pareja') bob.duo.busy = true;
  if (why === 'caduca') {
    advance(30000);
    bob.panel.answer(true);
  }
  if (why === 'sale') {
    bob.panel.answer(true);
    bob.panel.peers([]);
    ana.panel.peers([]);
  }
  if (why === 'equipo') {
    ana.game.info.fighters = 1;
    bob.panel.answer(true);
  }
  if (why === 'preparación') {
    bob.game.prepare.mockReturnValue(false);
    bob.panel.answer(true);
  }
  frame();
  for (const p of [ana, bob]) {
    expect(p.panel.pending()).toBeNull();
    expect(p.game.start).not.toHaveBeenCalled();
    expect(p.game.opponentLeft).not.toHaveBeenCalled();
    if (p.game.reserve.mock.calls.length) expect(p.game.cancel).toHaveBeenCalledOnce();
  }
});

test('un tercero, un destinatario distinto o un mensaje repetido no pueden aceptar ni reabrir el reto', () => {
  const { ana, bob, car, mail, deliver } = room();
  ana.panel.offer('bob', options);
  const offer = mail.find((m) => m.msg.t === 'offer')!.msg;
  car.panel.receive('ana', offer);
  expect(car.panel.pending()).toBeNull();
  deliver();
  bob.panel.answer(true);
  const accept = mail.find((m) => m.msg.t === 'accept')!.msg;
  ana.panel.receive('car', accept);
  expect(ana.game.reserve).not.toHaveBeenCalled();
  ana.panel.cancel();
  deliver();
  bob.panel.receive('ana', offer);
  expect(bob.panel.pending()).toBeNull();
  ana.panel.offer('bob', options);
  ana.panel.receive('bob', accept);
  expect(ana.game.reserve).not.toHaveBeenCalled();
});

function fighting() {
  const r = room();
  r.ana.panel.offer('bob', options);
  r.deliver();
  r.bob.panel.answer(true);
  r.deliver();
  return r;
}

test('quien coordina ordena incluso con repetidos y los dos juegos reciben la misma fila', () => {
  const { ana, bob, deliver, mail, frame } = fighting();
  const a = { from: 0, type: 1, data: Uint8Array.of(17) };
  const b = { from: 1, type: 2, data: Uint8Array.of(23) };
  bob.game.exchange.mockReturnValueOnce([b]);
  bob.panel.frame();
  mail.push(...mail);
  deliver();
  ana.game.exchange.mockReturnValueOnce([a]);
  frame();
  frame();
  const got = (g: Game) => g.exchange.mock.calls.flatMap(([p]) => p);
  expect(got(ana.game)).toEqual([b, a]);
  expect(got(bob.game)).toEqual([b, a]);
});

test.each(['won', 'lost', 'draw'] as const)('el resultado %s del rival no decide el propio ni pierde los paquetes finales', (result) => {
  const { ana, bob, frame } = fighting();
  const packet = { from: 0, type: 1, data: Uint8Array.of(12) };
  ana.game.exchange.mockReturnValueOnce([packet]);
  ana.game.outcome.mockReturnValueOnce(result);
  frame();
  frame(600);
  frame();
  expect(bob.game.exchange).toHaveBeenCalledWith([packet]);
  expect(bob.panel.reserved()).toBe(true);
  expect(bob.game.opponentLeft).not.toHaveBeenCalled();
  bob.game.outcome.mockReturnValueOnce('draw');
  frame();
  frame(600);
  expect(ana.panel.reserved()).toBe(false);
  expect(bob.panel.reserved()).toBe(false);
  expect(ana.panel.result).toBe(result);
  expect(bob.panel.result).toBe('draw');
});

test.each(['desconexión', 'rendición', 'cierre'])('avisa al motor una vez y espera su cierre: %s', (reason) => {
  const { ana, bob, deliver, frame } = fighting();
  if (reason === 'desconexión') ana.panel.peers([]);
  else if (reason === 'cierre') bob.panel.dispose();
  else {
    bob.panel.surrender();
    bob.panel.surrender();
    expect(bob.game.surrender).toHaveBeenCalledOnce();
  }
  deliver();
  expect(ana.game.opponentLeft).toHaveBeenCalledOnce();
  expect(ana.game.cancel).not.toHaveBeenCalled();
  expect(ana.panel.reserved()).toBe(true);
  ana.game.outcome.mockReturnValueOnce('won');
  frame();
  expect(ana.panel.reserved()).toBe(false);
});

test('si se acepta justo antes de los 30 segundos, la preparación tiene plazo propio', () => {
  const { ana, bob, deliver, mail, advance } = room();
  ana.panel.offer('bob', options);
  deliver();
  advance(29950);
  bob.panel.answer(true);
  const accept = mail.shift()!;
  ana.panel.receive('bob', accept.msg);
  advance(100);
  deliver();
  expect(bob.game.start).toHaveBeenCalledOnce();
  expect(ana.game.start).toHaveBeenCalledOnce();
});

test('el anuncio de una sesión anterior no puede cancelar el reto actual', () => {
  const { ana, bob, deliver, mail } = room();
  bob.game.info.money = 600;
  bob.panel.frame();
  const old = mail.find((m) => m.to === 'ana')!;
  deliver();
  bob.panel.peers([]);
  bob.panel.peers([{ id: 'ana', game: 'hgss' }]);
  deliver();
  expect(ana.panel.offer('bob', options)).toBe(true);
  deliver();
  ana.panel.receive('bob', old.msg);
  expect(ana.panel.pending()?.peer).toBe('bob');
});

test('un tercero recibe ocupado aunque su oferta salga antes del anuncio de ocupación', () => {
  const { ana, bob, car, deliver, mail } = room();
  ana.panel.offer('bob', options);
  deliver();
  expect(car.panel.offer('bob', options)).toBe(true);
  const msg = mail.shift()!;
  bob.panel.receive('car', msg.msg);
  expect(mail.at(-1)?.msg.t).toBe('busy');
  deliver();
  expect(car.panel.pending()).toBeNull();
  expect(bob.panel.pending()?.peer).toBe('ana');
});

test('un cruce con apuesta inválida no cambia la oferta local ni la acepta', () => {
  const { ana, bob, mail } = room();
  ana.panel.offer('bob', options);
  bob.panel.offer('ana', options);
  for (const { from, to, msg } of mail.splice(0)) {
    const target = to === 'ana' ? ana : bob;
    target.panel.receive(from, { ...msg, options: { ...options, wager: 1 } });
    expect(target.panel.pending()).toMatchObject({ step: 'outgoing', options });
  }
});

test('descarta el equipo rival incompleto en un doble antes de llamar a prepare', () => {
  const { ana, bob, deliver, mail } = room();
  ana.panel.offer('bob', options);
  deliver();
  bob.panel.answer(true);
  ana.panel.receive('bob', { ...mail.shift()!.msg, team: [pokemon] });
  expect(ana.game.prepare).not.toHaveBeenCalled();
});

test('un cruce conserva todos los mínimos aunque se pierda la oferta secundaria', () => {
  const { ana, bob, deliver, mail } = room();
  const minimum = { double: false, exp: false, wager: 100 };
  ana.panel.offer('bob', options);
  bob.panel.offer('ana', minimum);
  const lost = mail.pop()!;
  deliver();
  for (const [side, player] of [ana, bob].entries()) {
    expect(player.game.prepare).toHaveBeenCalledWith(side, minimum, [pokemon, pokemon]);
    expect(player.game.start).toHaveBeenCalledOnce();
  }
  ana.panel.receive('bob', lost.msg);
  expect(ana.game.start).toHaveBeenCalledOnce();
});

function prepared() {
  const r = room();
  const { ana, bob, mail } = r;
  ana.panel.offer('bob', options);
  bob.panel.receive('ana', mail.shift()!.msg);
  bob.panel.answer(true);
  ana.panel.receive('bob', mail.shift()!.msg);
  bob.panel.receive('ana', mail.shift()!.msg);
  expect(mail[0].msg.t).toBe('prepared');
  return r;
}

test('cancelar con prepared en vuelo no arranca ningún motor', () => {
  const { ana, bob, deliver } = prepared();
  bob.panel.cancel();
  deliver();
  for (const player of [ana, bob]) {
    expect(player.game.start).not.toHaveBeenCalled();
    expect(player.game.cancel).toHaveBeenCalledOnce();
    expect(player.panel.reserved()).toBe(false);
  }
});

test.each(['start', 'started'])('recupera la pérdida de %s y arranca una sola vez', (lost) => {
  const { ana, bob, mail, frame } = prepared();
  ana.panel.receive('bob', mail.shift()!.msg);
  if (lost === 'started') bob.panel.receive('ana', mail.shift()!.msg);
  expect(mail.shift()?.msg.t).toBe(lost);
  expect(ana.game.start).not.toHaveBeenCalled();
  frame(1500);
  for (const player of [ana, bob]) expect(player.game.start).toHaveBeenCalledOnce();
});

test('si nunca llega start, caducan ambas reservas sin arrancar', () => {
  const { ana, bob, mail, frame } = prepared();
  ana.panel.receive('bob', mail.shift()!.msg);
  mail.length = 0;
  frame(31000);
  for (const player of [ana, bob]) {
    expect(player.game.start).not.toHaveBeenCalled();
    expect(player.panel.reserved()).toBe(false);
  }
});

test('si se pierde un resultado cada motor conserva el suyo y se libera sin esperar para siempre', () => {
  const { ana, bob, mail, frame } = fighting();
  ana.game.outcome.mockReturnValueOnce('won');
  bob.game.outcome.mockReturnValueOnce('lost');
  ana.panel.frame();
  expect(mail.shift()?.msg.t).toBe('result');
  frame();
  frame(31000);
  expect(ana.panel.result).toBe('won');
  expect(bob.panel.result).toBe('lost');
  expect(bob.panel.reason('ana')).toBeNull();
});

test('si se pierde started y el rival se rinde, el coordinador recibe la salida una sola vez', () => {
  const { ana, bob, mail, deliver } = prepared();
  ana.panel.receive('bob', mail.shift()!.msg);
  bob.panel.receive('ana', mail.shift()!.msg);
  expect(mail.shift()?.msg.t).toBe('started');
  bob.panel.surrender();
  deliver();
  expect(ana.game.start).toHaveBeenCalledOnce();
  expect(ana.game.opponentLeft).toHaveBeenCalledOnce();
});

test('tras enviar la salida no se puede eludir el combate cancelando mientras llega el acuse', () => {
  const { ana, bob, mail, deliver } = prepared();
  ana.panel.receive('bob', mail.shift()!.msg);
  bob.panel.receive('ana', mail.shift()!.msg);
  ana.panel.cancel();
  deliver();
  expect(ana.game.cancel).not.toHaveBeenCalled();
  expect(ana.game.start).toHaveBeenCalledOnce();
  expect(bob.game.opponentLeft).not.toHaveBeenCalled();
});

test.each([true, false])('el cierre sigue confirmando el último paquete perdido sin ocupar el motor (coordina quien termina antes: %s)', (leadFirst) => {
  const { ana, bob, car, mail, frame, deliver, advance } = fighting();
  const [early, late] = leadFirst ? [ana, bob] : [bob, ana];
  early.game.outcome.mockReturnValueOnce('won');
  frame();
  advance(4000);
  late.game.exchange.mockReturnValueOnce([{ from: leadFirst ? 1 : 0, type: 1, data: Uint8Array.of(42) }]);
  late.game.outcome.mockReturnValueOnce('lost');
  late.panel.frame();
  expect(mail.shift()?.msg.t).toBe('data'); // se pierde el último paquete
  frame(1000);
  expect(early.panel.result).toBe('won');
  expect(late.panel.reserved()).toBe(true);
  expect(early.panel.offer('car', options)).toBe(true);
  deliver();
  car.panel.answer(true);
  deliver();
  expect(early.panel.pending()?.step).toBe('fighting');
  frame(2100); // reenvío del combate anterior
  frame(600);
  frame();
  expect(late.panel.result).toBe('lost');
  expect(late.panel.reserved()).toBe(false);
  expect(early.panel.pending()?.peer).toBe('car');
  expect(early.game.exchange.mock.calls.flatMap(([p]) => p)).toEqual([]);
  expect(car.game.exchange.mock.calls.flatMap(([p]) => p)).toEqual([]);
});

test('rendirse tras el resultado local no interrumpe la confirmación del último paquete rival', () => {
  const { ana, bob, frame, deliver } = fighting();
  ana.game.outcome.mockReturnValueOnce('won');
  frame();
  bob.game.exchange.mockReturnValueOnce([{ from: 1, type: 1, data: Uint8Array.of(42) }]);
  bob.game.outcome.mockReturnValueOnce('lost');
  bob.panel.frame();
  deliver();
  ana.panel.surrender();
  frame(600);
  frame();
  frame();
  expect(ana.game.surrender).not.toHaveBeenCalled();
  expect(ana.panel.result).toBe('won');
  expect(bob.panel.result).toBe('lost');
  expect(ana.panel.reserved()).toBe(false);
  expect(bob.panel.reserved()).toBe(false);
});

test('las lecturas transitorias del equipo no saturan la sala ni ocultan un bloqueo', () => {
  const { ana, mail, advance } = room();
  for (let i = 0; i < 60; i++) {
    ana.game.info.fighters = i % 2 ? 3 : 2;
    advance(16);
    ana.panel.frame();
  }
  expect(mail).toHaveLength(0);
  ana.game.info.busy = 'Menú';
  ana.panel.frame();
  expect(mail[0]?.msg).toMatchObject({ status: { busy: 'Menú' } });
});

test.each([
  [2, 1],
  [1, 0],
])('al andar, un equipo de %i que un momento parece de %i no manda nada', (all, fewer) => {
  const { ana, bob, mail, frame, advance } = room();
  ana.game.info.fighters = all;
  for (let i = 0; i < 60; i++) frame();
  for (let step = 0; step < 40; step++) {
    ana.game.info.fighters = step % 2 ? all : fewer;
    advance(130);
    ana.panel.frame();
  }
  expect(mail).toEqual([]);
  expect(bob.panel.reason('ana')).toBeNull();
});

test('si de verdad queda un Pokémon menos se avisa en menos de un segundo, y al recuperarlo, al momento', () => {
  const { ana, bob, frame } = room();
  ana.game.info.fighters = 0;
  for (let i = 0; i < 60; i++) frame();
  expect(bob.panel.reason('ana')).toBe('Faltan Pokémon para combatir');
  ana.game.info.fighters = 2;
  frame();
  expect(bob.panel.reason('ana')).toBeNull();
});

test('si el equipo aún no se puede copiar se reintenta en los siguientes fotogramas de ambos juegos', () => {
  const { ana, bob, deliver, frame } = room();
  ana.game.reserve.mockReturnValueOnce(null);
  bob.game.reserve.mockReturnValueOnce(null);
  ana.panel.offer('bob', options);
  deliver();
  bob.panel.answer(true);
  frame();
  frame();
  expect(ana.game.start).toHaveBeenCalledOnce();
  expect(bob.game.start).toHaveBeenCalledOnce();
});

test('la espera de la copia se cancela al ocuparse y nunca arranca después', () => {
  const { ana, bob, deliver, frame } = room();
  bob.game.reserve.mockReturnValueOnce(null);
  ana.panel.offer('bob', options);
  deliver();
  bob.panel.answer(true);
  expect(bob.panel.reserved()).toBe(true);
  bob.game.info.busy = 'Menú';
  frame();
  expect(ana.panel.pending()).toBeNull();
  expect(bob.game.reserve).toHaveBeenCalledOnce();
});

test('el resto de la sala ve con quién combate cada jugador', () => {
  const { car, frame } = fighting();
  frame();
  expect(car.panel.reason('ana')).toBe('En combate con BOB');
  expect(car.panel.reason('bob')).toBe('En combate con ANA');
});
