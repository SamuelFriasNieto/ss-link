// @vitest-environment jsdom
import type { UiChannel } from '@ss-link/core';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { lookOf } from '@ss-link/family-pokemon';
import type { FriendPanelMessage, FriendPanelMsg } from '../messages';
import { useEffect, useState } from 'react';
import { FriendPanel, type FriendPanelProps, BattleSettings } from './FriendPanel';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

function channel() {
  const listeners = new Set<(m: FriendPanelMessage) => void>();
  const asked: unknown[] = [];
  const ch: UiChannel<FriendPanelMessage> = { post: (m) => void asked.push(m), on: (c) => (listeners.add(c), { dispose: () => void listeners.delete(c) }) };
  return { ch, asked, send: (m: FriendPanelMessage) => act(() => listeners.forEach((cb) => cb(m))) };
}

/** El panel como lo pone la app: quién hay lo dice ella (la sala). Aquí, los mismos que dice la lógica. */
function InRoom({ channel: ch, ...more }: Partial<FriendPanelProps> & Pick<FriendPanelProps, 'channel'>) {
  const [people, setPeople] = useState<FriendPanelProps['people']>([]);
  useEffect(() => {
    const sub = ch.on((m) => 'friends' in m && setPeople(m.friends.map(({ id, name, game }) => ({ id, name, game }))));
    return () => sub.dispose();
  }, [ch]);
  return <FriendPanel locale="es" channel={ch} people={people} {...more} />;
}
const open = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

const fuego = { pid: 8, species: 155, nickname: 'Brasita', level: 7, hp: 22, maxHp: 24 };

describe('FriendPanel', () => {
  test('al montarse, pide el estado y los nombres de la ROM a la lógica (su primer mensaje puede haber llegado antes)', () => {
    const { ch, asked } = channel();
    render(<InRoom channel={ch} />);
    expect(asked).toEqual([{ t: 'ready' }, { t: 'names' }]);
  });

  test('un equipo vacío lo dice', () => {
    const { ch, send } = channel();
    render(<InRoom channel={ch} />);
    send({ friends: [{ id: 'p1', name: 'Pablo', game: 'SoulSilver', party: [] }] });
    open('Pablo');
    expect(screen.getByText('Sin Pokémon en el equipo')).toBeTruthy();
  });

  test('el sitio donde está cada amigo, como texto y tal como lo escribe su juego; sin él, a qué juega (#135)', () => {
    const { ch, send } = channel();
    const { container } = render(<InRoom channel={ch} />);
    send({
      friends: [
        { id: 'p1', name: 'Pablo', game: 'SoulSilver', place: 'Route 31', party: [fuego] },
        { id: 'p2', name: 'Ana', game: 'SoulSilver', place: '<b>Ruta</b>', party: [] },
        { id: 'p3', name: 'Eva', game: 'SoulSilver', party: [] },
      ],
    });
    expect(screen.getByText('Route 31')).toBeTruthy();
    expect(screen.getByText('<b>Ruta</b>')).toBeTruthy();
    expect(container.querySelector('b')).toBeNull();
    expect(Array.from(container.querySelectorAll('.person-where'), (e) => e.textContent)).toEqual(['Route 31', '<b>Ruta</b>', 'SoulSilver']);
  });

  test('sin nadie más, nada: lo dice la sala', () => {
    const { ch, send } = channel();
    const { container } = render(<InRoom channel={ch} />);
    send({ friends: [] });
    expect(container.textContent).toBe('');
  });

  test('a quien la lógica aún no conoce se le ve igual, con su juego y el aviso de la app', () => {
    const { ch } = channel();
    render(<FriendPanel locale="es" channel={ch} people={[{ id: 'p1', name: 'Pablo', game: null, note: 'Otra versión de la app (0.1.0)' }]} />);
    expect(screen.getByText('Pablo')).toBeTruthy();
    expect(screen.getByText('Sin juego')).toBeTruthy();
    expect(screen.getByText('Otra versión de la app (0.1.0)')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  test('cerrado, solo lo suyo en miniatura; al pulsarlo, su equipo y lo que se puede hacer, y se cierra el que estuviera abierto', () => {
    const { ch, send } = channel();
    render(<InRoom channel={ch} actions={(p) => <button>{`Seguir a ${p.name}`}</button>} />);
    const friend = { game: 'SoulSilver', party: [fuego], duo: { state: 'none' as const }, challenge: { reason: null, max: 0, double: false } };
    send({
      friends: [
        { ...friend, id: 'p1', name: 'Pablo' },
        { ...friend, id: 'p2', name: 'Ana' },
      ],
    });
    expect(screen.queryByText('Brasita')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Retar' })).toBeNull();
    open('Pablo');
    expect(screen.getByText('Brasita')).toBeTruthy();
    for (const name of ['Retar', 'Seguir a Pablo']) expect(screen.getByRole('button', { name })).toBeTruthy();
    open('Ana');
    expect(screen.queryByRole('button', { name: 'Seguir a Pablo' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Seguir a Ana' })).toBeTruthy();
    open('Ana');
    expect(screen.queryByText('Brasita')).toBeNull();
  });

  test('de cada amigo: nombre, juego y equipo, sin mapa ni coordenadas', () => {
    const { ch, send } = channel();
    render(<InRoom channel={ch} />);
    send({ friends: [{ id: 'p1', name: 'Pablo', game: 'SoulSilver', place: 'Route 31', party: [fuego] }] });
    open('Pablo');
    expect(screen.getByText('Pablo')).toBeTruthy();
    expect(screen.getByText(/SoulSilver/)).toBeTruthy();
    expect(screen.queryByText(/Mapa|X \d/)).toBeNull();
    expect(within(screen.getByText('Brasita').closest('li')!).getByRole('meter', { name: 'PS 22 de 24' })).toBeTruthy();
  });

  // Salen de la ROM de quien los ve (ADR 0035): por la sala no viaja ningún dibujo.
  test('pide los sprites del equipo de un amigo a su propia lógica', () => {
    const { ch, asked, send } = channel();
    render(<InRoom channel={ch} />);
    const egg = { ...fuego, egg: true as const };
    send({ friends: [{ id: 'p1', name: 'Pablo', game: 'SoulSilver', party: [egg] }] });
    expect(asked.at(-1)).toEqual({ t: 'sprites', looks: [lookOf(egg)] });
  });

  test('al pasar el ratón por un Pokémon de un amigo sale su tarjeta, como la tuya (ADR 0051)', () => {
    const { ch, send } = channel();
    render(<InRoom channel={ch} />);
    const details = {
      nature: 15, // Modesta: sube At. Esp., baja Ataque
      form: 0,
      stats: { hp: 24, atk: 12, def: 11, spa: 16, spd: 13, spe: 15 },
      ivs: { hp: 1, atk: 2, def: 3, spa: 4, spd: 5, spe: 6 },
      evs: { hp: 0, atk: 0, def: 0, spa: 8, spd: 0, spe: 4 },
      ability: 66,
    };
    send({ friends: [{ id: 'p1', name: 'Pablo', game: 'SoulSilver', party: [{ ...fuego, details }] }] });
    open('Pablo');
    const item = screen.getByText('Brasita').closest('li')!;
    expect(item.tabIndex).toBe(0);
    fireEvent.mouseEnter(item);
    const card = screen.getByRole('tooltip');
    expect(within(card).getByText('Modesta')).toBeTruthy();
    expect(within(card).getByText('Mar Llamas')).toBeTruthy(); // #318
    expect(within(card).getByRole('rowheader', { name: 'At. Esp.' }).closest('tr')!.className).toBe('nat-up');
  });

  test('sin detalle (un huevo, o un amigo con una versión anterior de la app) no hay tarjeta', () => {
    const { ch, send } = channel();
    render(<InRoom channel={ch} />);
    send({ friends: [{ id: 'p1', name: 'Pablo', game: 'SoulSilver', party: [fuego] }] });
    open('Pablo');
    fireEvent.mouseEnter(screen.getByText('Brasita').closest('li')!);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  test('si no hay equipo, el motivo', () => {
    const { ch, send } = channel();
    render(<InRoom channel={ch} />);
    send({
      friends: [
        { id: 'p1', name: 'Ana', game: null, party: { reason: 'Sin juego cargado' } },
        { id: 'p2', name: 'Pablo', game: 'SoulSilver', party: { reason: 'Su equipo no está disponible' } },
      ],
    });
    expect(screen.getByText('Sin juego')).toBeTruthy();
    open('Ana');
    expect(screen.getAllByText('Sin juego cargado')).toHaveLength(1);
    open('Pablo');
    expect(screen.getByText('Su equipo no está disponible')).toBeTruthy();
  });

  test('nombres, juegos y motes se muestran como texto, nunca como HTML', () => {
    const { ch, send } = channel();
    const { container } = render(<InRoom channel={ch} />);
    send({ friends: [{ id: 'p1', name: '<b>P</b>', game: '<i>J</i>', party: [{ ...fuego, nickname: '<u>M</u>' }] }] });
    open('<b>P</b>');
    expect(container.querySelector('b, i, u')).toBeNull();
    expect(screen.getByText('<b>P</b>')).toBeTruthy();
  });
});

describe('FriendPanel: la historia en pareja', () => {
  const pablo = { id: 'p1', name: 'Pablo', game: 'SoulSilver', party: [] };

  const undone = 'No se puede deshacer: lo que recibas se queda en tu partida cuando guardes, aunque luego deshagáis la pareja.';
  const map = 'Para veros en el mapa no hace falta: basta con estar en la misma sala.';
  const askPablo = () => {
    const c = channel();
    render(<InRoom channel={c.ch} />);
    c.send({ friends: [{ ...pablo, duo: { state: 'none' } }] });
    c.asked.length = 0;
    fireEvent.click(screen.getByRole('button', { name: 'Jugar en pareja' }));
    return c;
  };

  test('junto a quien puede emparejarse sale «Jugar en pareja»: explica lo que se comparte antes de pedirlo', () => {
    const { asked } = askPablo();
    const dialog = screen.getByRole('dialog', { name: '¿Jugar en pareja con Pablo?' });
    for (const line of [
      'Podréis unir fuerzas en los combates contra entrenadores y Pokémon salvajes, si vuestro juego lo permite.',
      'Lo que gane cada uno contra un jefe contará en la partida del otro.',
      'Los entrenadores que venza cada uno contarán en la partida del otro.',
      undone,
      map,
    ])
      expect(within(dialog).getByText(line)).toBeTruthy();
    expect(asked).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Pedírselo' }));
    expect(asked).toEqual([{ t: 'duo-ask', id: 'p1' }]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  const pairUp = () => screen.queryAllByRole('button', { name: 'Jugar en pareja' });

  test('el botón se ve sin abrir al amigo, y abierto no sale dos veces', () => {
    const { ch, send } = channel();
    render(<InRoom channel={ch} />);
    send({ friends: [{ ...pablo, duo: { state: 'none' } }] });
    expect(pairUp()).toHaveLength(1);
    open('Pablo');
    expect(pairUp()).toHaveLength(1);
  });

  test('con mucha gente, cada uno en una línea, el botón sale al abrirlo', () => {
    const { ch, send } = channel();
    render(<InRoom channel={ch} compact />);
    send({ friends: [{ ...pablo, duo: { state: 'none' } }] });
    expect(pairUp()).toHaveLength(0);
    open('Pablo');
    expect(pairUp()).toHaveLength(1);
  });

  test('mientras se espera la respuesta de uno, no se ofrece con otro: no se le podría pedir', () => {
    const { ch, send } = channel();
    render(<InRoom channel={ch} />);
    const ana = { ...pablo, id: 'p2', name: 'Ana', duo: { state: 'none' as const } };
    send({ friends: [{ ...pablo, duo: { state: 'asking' } }, ana] });
    expect(pairUp()).toHaveLength(0);
    send({ friends: [{ ...pablo, duo: { state: 'none' } }, ana] });
    expect(pairUp()).toHaveLength(2);
  });

  test('cancelar, o cerrarlo con Esc, no pide nada', () => {
    const { asked } = askPablo();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Jugar en pareja' }));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape', code: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(asked).toEqual([]);
  });

  test.each([
    ['se va de la sala', []],
    ['deja de poder emparejarse', [pablo]],
  ])('si el amigo %s, la explicación se cierra y no vuelve sola', (_, friends) => {
    const { send } = askPablo();
    send({ friends });
    expect(screen.queryByRole('dialog')).toBeNull();
    send({ friends: [{ ...pablo, duo: { state: 'none' } }] });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('si él lo pide antes, sale su petición, y al rechazarla no vuelve la explicación', () => {
    const { send } = askPablo();
    const friends: FriendPanelMsg['friends'] = [{ ...pablo, duo: { state: 'none' } }];
    const yes = screen.getByRole('button', { name: 'Pedírselo' });
    yes.focus();
    send({ friends, duo: { asked: { id: 'p1', name: 'Pablo' }, partner: null } });
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    // Es otro diálogo, no el mismo con otro texto: un clic a medias en «Pedírselo» no puede acabar en «Aceptar».
    expect(yes.isConnected).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole('dialog'));
    expect(screen.getByRole('dialog', { name: '¿Jugar en pareja?' })).toBeTruthy();
    send({ friends });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test.each<[string, FriendPanelMsg['dialog']]>([
    ['le retan', { peer: 'p1', step: 'incoming', options: { wager: 0, exp: false, double: false }, token: 't' }],
    ['se abre un reto', { peer: 'p1', step: 'options' }],
  ])('si %s con la explicación abierta, se queda solo el reto: Esc no puede contestar a uno que no se ve', (_, dialog) => {
    const { send } = askPablo();
    const friends: FriendPanelMsg['friends'] = [{ ...pablo, duo: { state: 'none' }, challenge: { reason: null, max: 0, double: false } }];
    send({ friends, dialog });
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Pedírselo' })).toBeNull();
    send({ friends });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  const skip = 'No volver a mostrar este aviso';
  const setting = 'Explicar lo que se comparte antes de pedirla';
  const again = () => fireEvent.click(screen.getByRole('button', { name: 'Jugar en pareja' }));

  test('con «No volver a mostrar», la próxima vez lo pide sin explicarlo, también al volver a abrir la app', () => {
    askPablo();
    fireEvent.click(screen.getByLabelText(skip));
    fireEvent.click(screen.getByRole('button', { name: 'Pedírselo' }));
    cleanup();
    const { asked } = askPablo();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(asked).toEqual([{ t: 'duo-ask', id: 'p1' }]);
  });

  test('sin marcarla, o si se marca y se cancela, la explicación vuelve a salir', () => {
    askPablo();
    fireEvent.click(screen.getByRole('button', { name: 'Pedírselo' }));
    again();
    fireEvent.click(screen.getByLabelText(skip));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    again();
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: skip }).checked).toBe(false);
  });

  test('en Ajustes se puede recuperar, y vale para el panel que ya estaba abierto', () => {
    askPablo();
    fireEvent.click(screen.getByLabelText(skip));
    fireEvent.click(screen.getByRole('button', { name: 'Pedírselo' }));
    const settings = render(<BattleSettings locale="es" channel={channel().ch} />);
    const box = screen.getByLabelText<HTMLInputElement>(setting);
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    expect(box.checked).toBe(true);
    settings.unmount();
    again();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  test('de fábrica se explica, y desde Ajustes también se puede quitar', () => {
    render(<BattleSettings locale="es" channel={channel().ch} />);
    const box = screen.getByLabelText<HTMLInputElement>(setting);
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    cleanup();
    expect(askPablo().asked).toEqual([{ t: 'duo-ask', id: 'p1' }]);
  });

  test('con el aviso quitado, la petición de otro sigue preguntando con toda la explicación', () => {
    askPablo();
    fireEvent.click(screen.getByLabelText(skip));
    fireEvent.click(screen.getByRole('button', { name: 'Pedírselo' }));
    cleanup();
    const { ch, send } = channel();
    render(<InRoom channel={ch} />);
    send({ friends: [{ ...pablo, duo: { state: 'none' } }], duo: { asked: { id: 'p1', name: 'Pablo' }, partner: null } });
    expect(within(screen.getByRole('dialog')).getByText(undone)).toBeTruthy();
    expect(screen.queryByLabelText(skip)).toBeNull();
  });

  test('junto a quien no puede, no hay botón', () => {
    const { ch, send } = channel();
    render(<InRoom channel={ch} />);
    send({ friends: [pablo] });
    open('Pablo');
    expect(screen.queryByRole('button', { name: 'Jugar en pareja' })).toBeNull();
  });

  test('una notificación no cambia lo que enseña el panel: la pinta la app', () => {
    const { ch, send } = channel();
    render(<InRoom channel={ch} />);
    send({ friends: [pablo] });
    send({ notice: 'Pablo no ha aceptado' });
    expect(screen.getByText('Pablo')).toBeTruthy();
    expect(screen.queryByText('Pablo no ha aceptado')).toBeNull();
  });

  test('mientras espera, lo dice sin abrirlo y se puede cancelar', () => {
    const { ch, send, asked } = channel();
    render(<InRoom channel={ch} />);
    send({ friends: [{ ...pablo, duo: { state: 'asking' } }] });
    expect(screen.getByText('Esperando a que Pablo conteste…')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(asked.at(-1)).toEqual({ t: 'duo-cancel' });
  });

  test('a quien le piden, le sale un diálogo para aceptar o rechazar', () => {
    const { ch, send, asked } = channel();
    render(<InRoom channel={ch} />);
    send({ friends: [{ ...pablo, duo: { state: 'none' } }], duo: { asked: { id: 'p1', name: 'Pablo' }, partner: null } });
    const dialog = screen.getByRole('dialog', { name: '¿Jugar en pareja?' });
    expect(within(dialog).getByText('Pablo quiere jugar en pareja contigo en esta partida.')).toBeTruthy();
    expect(within(dialog).getByText('Los entrenadores que venza cada uno contarán en la partida del otro.')).toBeTruthy();
    expect(within(dialog).getByText(undone)).toBeTruthy();
    expect(within(dialog).getByText(map)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Aceptar' }));
    expect(asked.at(-1)).toEqual({ t: 'duo-answer', yes: true });
  });

  test('rechazar, o cerrarlo con Esc, es decir que no', () => {
    const { ch, send, asked } = channel();
    render(<InRoom channel={ch} />);
    const question: FriendPanelMsg = { friends: [pablo], duo: { asked: { id: 'p1', name: 'Pablo' }, partner: null } };
    send(question);
    fireEvent.click(screen.getByRole('button', { name: 'Rechazar' }));
    expect(asked.at(-1)).toEqual({ t: 'duo-answer', yes: false });
    send({ friends: [pablo] }); // la lógica ya no tiene pregunta
    send(question); // y llega otra
    asked.length = 0;
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape', code: 'Escape' });
    expect(asked.at(-1)).toEqual({ t: 'duo-answer', yes: false });
  });

  test('al cerrarse el diálogo, el foco vuelve a donde estaba', () => {
    const { ch, send } = channel();
    render(
      <>
        <div tabIndex={-1} data-testid="game" />
        <InRoom channel={ch} />
      </>,
    );
    const game = screen.getByTestId('game');
    game.focus();
    send({ friends: [pablo], duo: { asked: { id: 'p1', name: 'Pablo' }, partner: null } });
    expect(document.activeElement).toBe(screen.getByRole('dialog'));
    send({ friends: [pablo] });
    expect(document.activeElement).toBe(game);
  });

  test('con el diálogo abierto, las teclas no llegan al juego', () => {
    const { ch, send } = channel();
    render(<InRoom channel={ch} />);
    send({ friends: [pablo], duo: { asked: { id: 'p1', name: 'Pablo' }, partner: null } });
    const game: string[] = [];
    const listen = (e: KeyboardEvent) => void game.push(e.code);
    window.addEventListener('keydown', listen);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'x', code: 'KeyX' });
    window.removeEventListener('keydown', listen);
    expect(game).toEqual([]);
  });

  test('un clic fuera del diálogo no le quita el teclado', () => {
    const { ch, send } = channel();
    render(<InRoom channel={ch} />);
    send({ friends: [pablo], duo: { asked: { id: 'p1', name: 'Pablo' }, partner: null } });
    const backdrop = screen.getByRole('dialog').parentElement!;
    expect(fireEvent.mouseDown(backdrop)).toBe(false); // sin su efecto de siempre: quitar el foco
  });

  test('si la pregunta se cierra sola (caduca o el otro cancela), el diálogo desaparece', () => {
    const { ch, send } = channel();
    render(<InRoom channel={ch} />);
    send({ friends: [pablo], duo: { asked: { id: 'p1', name: 'Pablo' }, partner: null } });
    send({ friends: [pablo] });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('en un juego sin combates en pareja no se ofrece unirse a los salvajes', () => {
    const { ch, send } = channel();
    render(<InRoom channel={ch} />);
    send({ friends: [{ ...pablo, duo: { state: 'partner' } }], duo: { asked: null, partner: { name: 'Pablo', here: true } } });
    open('Pablo');
    expect(screen.getByRole('checkbox', { name: /Unirme a los salvajes/ })).toBeTruthy();
    send({ friends: [{ ...pablo, duo: { state: 'partner' } }], duo: { asked: null, partner: { name: 'Pablo', here: true, noWild: true } } });
    expect(screen.queryByRole('checkbox', { name: /Unirme a los salvajes/ })).toBeNull();
  });

  test('si algo recibido espera a que vayas a un sitio, lo dice, haya o no alguien en la sala', () => {
    const { ch, send } = channel();
    render(<InRoom channel={ch} />);
    send({ friends: [], duo: { asked: null, partner: null, pending: ['el gimnasio de Ciudad Pradera', 'el gimnasio de Ciudad Canal'] } });
    expect(screen.getByText('Para seguir la historia, entra en el gimnasio de Ciudad Pradera y vuelve a salir.')).toBeTruthy();
    expect(screen.getByText('Para seguir la historia, entra en el gimnasio de Ciudad Canal y vuelve a salir.')).toBeTruthy();
    send({ friends: [] });
    expect(screen.queryByText(/Para seguir la historia/)).toBeNull();
  });

  test('con pareja: lo dice junto al amigo, y se puede deshacer confirmándolo', () => {
    const { ch, send, asked } = channel();
    render(<InRoom channel={ch} />);
    send({ friends: [{ ...pablo, duo: { state: 'partner' } }], duo: { asked: null, partner: { name: 'Pablo', here: true } } });
    expect(screen.getByText('tu pareja')).toBeTruthy();
    open('Pablo');
    asked.length = 0;
    fireEvent.click(screen.getByRole('button', { name: 'Deshacer pareja' }));
    const dialog = screen.getByRole('dialog', { name: '¿Deshacer la pareja con Pablo?' });
    expect(within(dialog).getByText('Lo que ya tienes se queda en tu partida.')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'No' }));
    expect(asked).toEqual([]);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Deshacer pareja' }));
    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }));
    expect(asked.at(-1)).toEqual({ t: 'duo-end' });
  });

  test('si tu pareja no está en la sala, una línea arriba lo dice y deja deshacerla', () => {
    const { ch, send, asked } = channel();
    render(<InRoom channel={ch} />);
    send({ friends: [], duo: { asked: null, partner: { name: 'Pablo', here: false } } });
    expect(screen.getByText('Tu pareja en esta partida: Pablo · no está en la sala')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Deshacer pareja' }));
    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }));
    expect(asked.at(-1)).toEqual({ t: 'duo-end' });
  });
});

describe('FriendPanel: los combates en pareja (ADR 0038)', () => {
  const partner = { name: 'Ana', here: true };
  const start = (battle: NonNullable<FriendPanelMsg['duo']>['battle'], extra = {}) => {
    const { ch, asked, send } = channel();
    render(<InRoom channel={ch} />);
    send({
      friends: [{ id: 'a1', name: 'Ana', game: 'SoulSilver', party: [], duo: { state: 'partner' } }],
      duo: { asked: null, partner: { ...partner, ...extra }, battle },
    });
    return asked;
  };
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

  test('pregunta si te unes al combate de tu pareja', () => {
    const asked = start({ state: 'asked', names: ['Roque'] });
    expect(screen.getByRole('dialog', { name: '¡Combate en pareja!' }).textContent).toContain('Roque ha retado a Ana.');
    click('Unirme');
    expect(asked.at(-1)).toEqual({ t: 'battle-answer', yes: true, always: false });
  });

  test('se puede marcar para no preguntar más, y al rechazar no cuenta', () => {
    const asked = start({ state: 'asked', names: ['Ana', 'Bea'] });
    expect(screen.getByRole('dialog').textContent).toContain('Ana y Bea han retado a Ana.');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Unirme siempre sin preguntar' }));
    click('Unirme');
    expect(asked.at(-1)).toEqual({ t: 'battle-answer', yes: true, always: true });
    click('Ahora no');
    expect(asked.at(-1)).toEqual({ t: 'battle-answer', yes: false, always: false });
  });

  test('el retado espera, o pelea a solas', () => {
    const asked = start({ state: 'waiting', coming: false });
    expect(screen.getByRole('dialog', { name: 'Esperando a Ana' }).textContent).toContain('Le hemos preguntado');
    click('Pelear a solas');
    expect(asked.at(-1)).toEqual({ t: 'battle-alone' });
  });

  test('si tu pareja viene por la Liga, la espera lo dice', () => {
    start({ state: 'waiting', coming: false, later: true });
    expect(screen.getByRole('dialog', { name: 'Esperando a Ana' }).textContent).toContain('Ana viene por la Liga');
    expect(screen.getByRole('button', { name: 'Pelear a solas' })).toBeTruthy();
  });

  test('si tu pareja te espera ante un miembro de la Liga, el panel lo avisa sin diálogo y deja unirse desde aquí', () => {
    const { ch, asked, send } = channel();
    render(<InRoom channel={ch} />);
    const msg = (join: boolean): FriendPanelMsg => ({
      friends: [{ id: 'a1', name: 'Ana', game: 'SoulSilver', party: [], duo: { state: 'partner' } }],
      duo: { asked: null, partner, awaits: { names: ['Mento'], join } },
    });
    send(msg(false));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Ana te espera ante Mento.')).toBeTruthy();
    expect(screen.getByText(/ganas la experiencia y el premio, pero tu Liga no avanza/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Unirme desde aquí' }) as HTMLButtonElement).disabled).toBe(true);
    send(msg(true));
    click('Unirme desde aquí');
    expect(asked.at(-1)).toEqual({ t: 'battle-join-now' });
  });

  test('sin los nombres de la ROM, los movimientos salen en el idioma de la app', () => {
    const { ch, send } = channel();
    render(<FriendPanel locale="fr" channel={ch} people={[]} />);
    send({ friends: [], duo: { asked: null, partner, battle: { state: 'move', pokemon: 'BAYLEEF', move: 115, knows: [33, 235, 75, 77] } } });
    expect(screen.getByRole('dialog', { name: 'BAYLEEF veut apprendre Protection' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Charge' })).toBeTruthy();
  });

  test('elegir qué movimiento olvida, o ninguno', () => {
    const asked = start({ state: 'move', pokemon: 'BAYLEEF', move: 115, knows: [33, 235, 75, 77] });
    expect(screen.getByRole('dialog', { name: 'BAYLEEF quiere aprender Reflejo' })).toBeTruthy();
    click('Hoja Afilada');
    expect(asked.at(-1)).toEqual({ t: 'battle-learn', instead: 2 });
    click('No aprender Reflejo');
    expect(asked.at(-1)).toEqual({ t: 'battle-learn', instead: null });
  });

  test('si no podéis uniros a los combates, dice por qué', () => {
    start(undefined, { noBattles: 'Esta versión del juego no permite los combates en pareja' });
    open('Ana');
    expect(screen.getByText('Sin combates en pareja. Esta versión del juego no permite los combates en pareja')).toBeTruthy();
  });

  test('«Unirme a los salvajes de mi pareja» viene marcada, y se puede desmarcar', () => {
    const asked = start(undefined, {});
    open('Ana');
    const box = screen.getByLabelText('Unirme a los salvajes de mi pareja') as HTMLInputElement;
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    expect(asked.at(-1)).toEqual({ t: 'wild-join', on: false });
  });

  test('si te unes siempre, lo dice y se puede cambiar', () => {
    const asked = start(undefined, { always: true });
    open('Ana');
    expect(screen.getByText(/Te unes siempre a sus combates/)).toBeTruthy();
    click('Preguntarme antes');
    expect(asked.at(-1)).toEqual({ t: 'battle-ask-first' });
  });
});

test('solo ofrece ajustes con soporte y envía el cambio de la pareja', () => {
  const { ch, asked, send } = channel();
  render(<BattleSettings locale="es" channel={ch} />);
  expect(asked).toEqual([{ t: 'ready' }]);
  expect(screen.queryByLabelText('Dificultad')).toBeNull();
  const settings = { difficulty: 'Normal', trainers: -2, bosses: -2 } as const;
  send({ friends: [], duo: { asked: null, partner: { name: 'Ana', here: false, settings } } });
  fireEvent.change(screen.getByLabelText('Dificultad'), { target: { value: 'Hard' } });
  expect(asked.at(-1)).toEqual({ t: 'duo-settings', settings: { ...settings, difficulty: 'Hard' } });
  fireEvent.change(screen.getByLabelText('Jefes'), { target: { value: '' } });
  expect(asked.at(-1)).toEqual({ t: 'duo-settings', settings: { ...settings, bosses: null } });
});

test('las flechas permiten recorrer varios niveles sin perder el foco', () => {
  const { ch, send } = channel();
  render(<BattleSettings locale="es" channel={ch} />);
  const settings = { difficulty: 'Normal', trainers: -2, bosses: -2 } as const;
  send({ friends: [], duo: { asked: null, partner: { name: 'Ana', here: true, settings } } });
  const control = screen.getByLabelText('Entrenadores');
  control.focus();
  fireEvent.keyDown(control, { key: 'ArrowDown' });
  fireEvent.change(control, { target: { value: '-1' } });
  expect(document.activeElement).toBe(control);
});

describe('BattleSettings: los combates a solas (ADR 0047)', () => {
  const NORMAL = { difficulty: 'Normal', bosses: null, trainers: null } as const;

  test('sin pareja, «Combates a solas» con sus valores de fábrica, y cada cambio pide solo-settings', () => {
    const { ch, asked, send } = channel();
    render(<BattleSettings locale="es" channel={ch} />);
    send({ friends: [], solo: NORMAL });
    expect(screen.getByRole('heading', { name: 'Combates a solas' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Combates en pareja' })).toBeNull();
    expect((screen.getByLabelText('Dificultad') as HTMLSelectElement).value).toBe('Normal');
    expect((screen.getByLabelText('Jefes') as HTMLSelectElement).value).toBe('');
    expect((screen.getByLabelText('Entrenadores') as HTMLSelectElement).value).toBe('');
    expect(screen.getByText(/nivel más alto de tu equipo/)).toBeTruthy();
    expect(screen.getByText(/se gana más dinero/)).toBeTruthy();
    expect(within(screen.getByLabelText('Jefes')).getByRole('option', { name: 'Tu nivel +3' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Dificultad'), { target: { value: 'Harder' } });
    expect(asked.at(-1)).toEqual({ t: 'solo-settings', settings: { ...NORMAL, difficulty: 'Harder' } });
    fireEvent.change(screen.getByLabelText('Entrenadores'), { target: { value: '-1' } });
    expect(asked.at(-1)).toEqual({ t: 'solo-settings', settings: { ...NORMAL, trainers: -1 } });
  });

  test('con pareja, solo el apartado compartido, que también vale a solas', () => {
    const { ch, send } = channel();
    render(<BattleSettings locale="es" channel={ch} />);
    const settings = { difficulty: 'Hard', trainers: 0, bosses: 0 } as const;
    send({ friends: [], duo: { asked: null, partner: { name: 'Ana', here: true, settings } } });
    expect(screen.getByRole('heading', { name: 'Combates en pareja' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Combates a solas' })).toBeNull();
    expect(screen.getByText(/Tú y Ana compartís estos ajustes, también cuando uno pelea a solas/)).toBeTruthy();
  });
});

const rival = { id: 'p1', name: 'Pablo', game: 'SoulSilver', party: [], challenge: { reason: null, max: 2150, double: true } };
test('Retar y Combate usan las mismas opciones, recortadas al saldo y al equipo', () => {
  localStorage.clear();
  const { ch, send, asked } = channel();
  render(<InRoom channel={ch} />);
  const friends = [rival];
  send({ friends });
  const click = (name: string) => fireEvent.click(screen.getByText(name));
  open('Pablo');
  click('Retar');
  expect(asked.at(-1)).toEqual({ t: 'challenge-open', id: 'p1' });
  send({ friends, dialog: { peer: 'p1', step: 'options' } });
  expect(screen.getByText('Sin apuesta')).toBeTruthy();
  expect(screen.getAllByRole('checkbox').every((c) => !(c as HTMLInputElement).checked)).toBe(true);
  const slider = screen.getByRole('slider', { name: 'Apuesta' });
  expect(fireEvent.mouseDown(slider)).toBe(true);
  fireEvent.change(slider, { target: { value: '800' } });
  expect(screen.getByText('Apuesta · ₽800')).toBeTruthy();
  click('Todo');
  click('Con EXP y EVs');
  click('Combate doble');
  click('Enviar reto');
  expect(asked.at(-1)).toEqual({ t: 'challenge-send', id: 'p1', options: { wager: 2150, exp: true, double: true } });
  send({ friends, dialog: { peer: 'p1', step: 'menu' } });
  click('Combate');
  expect(asked.at(-1)).toEqual({ t: 'challenge-open', id: 'p1' });
  send({ friends: [{ ...rival, challenge: { reason: null, max: 321, double: false } }], dialog: { peer: 'p1', step: 'options' } });
  click('Enviar reto');
  expect(asked.at(-1)).toMatchObject({ options: { wager: 321, exp: true, double: false } });
  localStorage.clear();
});

test('el menú de un juego sin combates entre jugadores dice por qué y solo deja cerrarlo', () => {
  const { ch, send, asked } = channel();
  render(<InRoom channel={ch} />);
  send({ friends: [{ ...rival, challenge: undefined }], dialog: { peer: 'p1', step: 'menu', reason: 'Todavía no está hecho para este juego' } });
  expect(screen.getByText('Todavía no está hecho para este juego')).toBeTruthy();
  expect((screen.getByText('Combate') as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByText('Cancelar'));
  expect(asked.at(-1)).toEqual({ t: 'challenge-close', id: 'p1' });
});

test('muestra el bloqueo, el resumen, las dos respuestas y el combate en curso', () => {
  const { ch, send, asked } = channel();
  render(<InRoom channel={ch} />);
  send({ friends: [{ ...rival, challenge: { ...rival.challenge, reason: 'Menú' } }] });
  open('Pablo');
  expect(screen.getByText('Menú')).toBeTruthy();
  expect((screen.getByText('Retar') as HTMLButtonElement).disabled).toBe(true);
  const dialog = { peer: 'p1', token: 'n', options: { wager: 2000, exp: true, double: true } };
  send({ friends: [rival], dialog: { ...dialog, step: 'incoming' } });
  expect(screen.getByText('Por ₽2 000 · Con EXP · Combate doble')).toBeTruthy();
  for (const yes of [false, true]) {
    fireEvent.click(screen.getByText(yes ? 'Aceptar' : 'Rechazar'));
    expect(asked.at(-1)).toEqual({ t: 'challenge-answer', token: 'n', yes });
  }
  send({ friends: [rival], dialog: { ...dialog, step: 'fighting' } });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText('En combate con Pablo')).toBeTruthy();
});

describe('lo que aprende por nivel el equipo de un amigo', () => {
  const zero = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
  const mon = { ...fuego, details: { nature: 0, form: 0, stats: zero, ivs: zero, evs: zero } };
  const NOTE = 'Pablo juega a otro juego: algún nivel puede no coincidir.';
  const pin = (more: object) => {
    const { ch, asked, send } = channel();
    render(<InRoom channel={ch} />);
    send({ friends: [{ id: 'p1', name: 'Pablo', game: 'X', party: [mon], ...more }] });
    open('Pablo');
    fireEvent.click(screen.getByText('Brasita'));
    expect(asked).toContainEqual({ t: 'learnset', species: 155, form: 0 });
    return within(screen.getByRole('dialog'));
  };

  test('un clic fija su tarjeta; con el mismo juego, sin aviso', () => {
    expect(pin({}).queryByText(NOTE)).toBeNull();
  });

  test('si juega a otro juego, la tarjeta lo avisa', () => {
    expect(pin({ otherGame: true }).getByText(NOTE)).toBeTruthy();
  });
});

describe('con alguien de otra generación (#364)', () => {
  const NOTE = 'Juega a otra generación: solo podéis hablar por el chat';
  const white = { id: 'p1', name: 'Pablo', game: 'Blanco', otherGeneration: true as const, party: { reason: NOTE } };
  const follow: FriendPanelProps['actions'] = (p) => <button>{`Seguir a ${p.name}`}</button>;

  test('su nombre, su juego y el aviso a la vista, sin nada que abrir', () => {
    const { ch, send } = channel();
    const { container } = render(<InRoom channel={ch} actions={follow} />);
    send({ friends: [white] });
    expect(screen.getByText('Pablo')).toBeTruthy();
    expect(container.querySelector('.person-where')!.textContent).toBe('Blanco');
    expect(screen.getByText(NOTE)).toBeTruthy();
    expect(container.querySelector('.minis')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  test('si estaba abierto y cambia de juego, se cierra', () => {
    const { ch, send } = channel();
    const { container } = render(<InRoom channel={ch} actions={follow} />);
    send({ friends: [{ id: 'p1', name: 'Pablo', game: 'SoulSilver', party: [fuego] }] });
    open('Pablo');
    send({ friends: [white] });
    expect(screen.queryByRole('button')).toBeNull();
    expect(container.querySelector('.person.open')).toBeNull();
  });

  test('no tapa el aviso de la app', () => {
    const { ch, send } = channel();
    render(<FriendPanel locale="es" channel={ch} people={[{ id: 'p1', name: 'Pablo', game: 'Blanco', note: 'Otra versión de la app (0.1.0)' }]} />);
    send({ friends: [white] });
    expect(screen.getByText(`Otra versión de la app (0.1.0). ${NOTE}`)).toBeTruthy();
  });

  test('si es tu pareja, no se dice que no está en la sala, y se puede deshacer', () => {
    const { ch, send } = channel();
    render(<InRoom channel={ch} />);
    send({ friends: [white], duo: { asked: null, partner: { name: 'Pablo', here: false } } });
    expect(screen.getByText('Tu pareja en esta partida: Pablo · juega a otra generación')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Deshacer pareja' })).toBeTruthy();
  });
});
