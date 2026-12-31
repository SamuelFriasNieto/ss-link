// @vitest-environment jsdom
import type { RoomState } from '@ss-link/adapter-network-websocket';
import type { Disposable, PeerHello, RoomPeer } from '@ss-link/core';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { RoomPanel, type RoomView } from '../../src/renderer/Room';

afterEach(cleanup);

/** Una sala de mentira: guarda lo que se le pide y deja cambiar su estado desde el test. */
class FakeRoom implements RoomView {
  state: RoomState = { s: 'out' };
  peers: RoomPeer[] = [];
  joins: [string, string][] = [];
  left = 0;
  private stateCbs = new Set<(s: RoomState) => void>();
  private peerCbs = new Set<(p: RoomPeer[]) => void>();
  onState(cb: (s: RoomState) => void): Disposable {
    this.stateCbs.add(cb);
    return { dispose: () => this.stateCbs.delete(cb) };
  }
  onPeers(cb: (p: RoomPeer[]) => void): Disposable {
    this.peerCbs.add(cb);
    return { dispose: () => this.peerCbs.delete(cb) };
  }
  join(code: string, name: string) {
    if (code === 'MAL') throw new Error('El código de sala no es válido');
    this.joins.push([code, name]);
  }
  leave() {
    this.left++;
  }
  set(s: RoomState, peers: RoomPeer[] = this.peers) {
    act(() => {
      this.state = s;
      this.peers = peers;
      this.stateCbs.forEach((cb) => cb(s));
      this.peerCbs.forEach((cb) => cb(peers));
    });
  }
}

function memoryStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}

const hello: PeerHello = {
  systemId: 'nds',
  familyId: 'pokemon',
  engineId: 'pokemon-gen4',
  versionId: 'soul-silver-es',
  label: 'Pokémon Edición Plata SoulSilver (España)',
  familyWire: 1,
  features: [],
};

const names = () => Array.from(document.querySelectorAll('.person-name'), (e) => e.textContent);

describe('RoomPanel', () => {
  test('sin servidor configurado, lo dice y no deja entrar', () => {
    render(<RoomPanel locale="es" room={null} appVersion="0.2.0" store={memoryStore()} />);
    expect(screen.getByText(/servidor de salas sin configurar/i)).toBeTruthy();
    expect(screen.queryByText('Crear sala')).toBeNull();
  });

  test('recuerda el nombre y el último código', () => {
    render(<RoomPanel locale="es" room={new FakeRoom()} appVersion="0.2.0" store={memoryStore({ 'ss-link.name': 'Samuel', 'ss-link.room': 'K7QX2M' })} />);
    expect((screen.getByLabelText('Tu nombre') as HTMLInputElement).value).toBe('Samuel');
    expect((screen.getByLabelText('Código de sala') as HTMLInputElement).value).toBe('K7QX2M');
  });

  test('crear sala entra con un código nuevo y recuerda el nombre y el código', () => {
    const room = new FakeRoom();
    const store = memoryStore();
    render(<RoomPanel locale="es" room={room} appVersion="0.2.0" store={store} />);
    fireEvent.change(screen.getByLabelText('Tu nombre'), { target: { value: 'Samuel' } });
    fireEvent.click(screen.getByText('Crear sala'));
    expect(room.joins).toHaveLength(1);
    const [code, name] = room.joins[0];
    expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
    expect(name).toBe('Samuel');
    expect(store.data.get('ss-link.name')).toBe('Samuel');
    expect(store.data.get('ss-link.room')).toBe(code);
  });

  test('unirse entra con el código escrito', () => {
    const room = new FakeRoom();
    const store = memoryStore({ 'ss-link.name': 'Pablo' });
    render(<RoomPanel locale="es" room={room} appVersion="0.2.0" store={store} />);
    fireEvent.change(screen.getByLabelText('Código de sala'), { target: { value: 'k7q-x2m' } });
    fireEvent.click(screen.getByText('Unirse'));
    expect(room.joins).toEqual([['k7q-x2m', 'Pablo']]);
    expect(store.data.get('ss-link.room')).toBe('K7QX2M');
  });

  test('si el código o el nombre no valen, lo explica', () => {
    render(<RoomPanel locale="es" room={new FakeRoom()} appVersion="0.2.0" store={memoryStore({ 'ss-link.name': 'Pablo' })} />);
    fireEvent.change(screen.getByLabelText('Código de sala'), { target: { value: 'MAL' } });
    fireEvent.click(screen.getByText('Unirse'));
    expect(screen.getByText('El código de sala no es válido')).toBeTruthy();
  });

  test('dentro: el código, cada persona una vez (tú, la primera), a qué juega, el aviso de otra versión, y salir', () => {
    const room = new FakeRoom();
    render(<RoomPanel locale="es" room={room} appVersion="0.2.0" store={memoryStore()} />);
    room.set({ s: 'in', code: 'K7QX2M', you: 'p0' }, [
      { id: 'p1', name: 'Pablo', appVersion: '0.2.0', game: hello },
      { id: 'p2', name: 'Ana', appVersion: '0.1.0', game: null },
    ]);
    expect(screen.getByText('K7QX2M')).toBeTruthy();
    expect(names()).toEqual(['Tú', 'Pablo', 'Ana']);
    const row = (name: string) => screen.getByText(name).closest('.person')!.textContent;
    expect(row('Pablo')).toContain('Pokémon Edición Plata SoulSilver (España)');
    expect(row('Ana')).toContain('Sin juego');
    expect(row('Ana')).toContain('Otra versión de la app (0.1.0)');
    expect(row('Pablo')).not.toContain('versión');
    fireEvent.click(screen.getByText('Salir'));
    expect(room.left).toBe(1);
  });

  test('el código se copia al pulsarlo, y lo dice', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const room = new FakeRoom();
    render(<RoomPanel locale="es" room={room} appVersion="0.2.0" store={memoryStore()} />);
    room.set({ s: 'in', code: 'K7QX2M', you: 'p0' }, []);
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Copiar el código K7QX2M' })));
    expect(writeText).toHaveBeenCalledWith('K7QX2M');
    expect(screen.getByRole('button', { name: 'Copiado' })).toBeTruthy();
    vi.unstubAllGlobals();
  });

  test('con un juego que no tiene panel de equipo, tu fila dice cuál es', () => {
    const room = new FakeRoom();
    render(<RoomPanel locale="es" room={room} appVersion="0.2.0" store={memoryStore()} game="Otro juego" />);
    room.set({ s: 'in', code: 'K7QX2M', you: 'p0' }, []);
    expect(screen.getByText('Otro juego')).toBeTruthy();
    expect(screen.queryByText('Sin juego')).toBeNull();
  });

  test('con más de cuatro personas, cada una en una línea', () => {
    const room = new FakeRoom();
    const { container } = render(<RoomPanel locale="es" room={room} appVersion="0.2.0" store={memoryStore()} />);
    const peers = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `Amigo ${i + 1}`, appVersion: '0.2.0', game: null }));
    room.set({ s: 'in', code: 'K7QX2M', you: 'p0' }, peers(3));
    expect(container.querySelectorAll('.person')).toHaveLength(4);
    expect(container.querySelectorAll('.compact')).toHaveLength(0);
    room.set({ s: 'in', code: 'K7QX2M', you: 'p0' }, peers(7));
    expect(container.querySelectorAll('.compact')).toHaveLength(8);
  });

  // Con un juego, lo tuyo y lo de cada amigo lo pintan las funcionalidades, que la app monta aquí.
  test('lo que pone la app: tú, los demás (también fuera de la sala, por sus diálogos) y el chat', () => {
    const room = new FakeRoom();
    const mounted = vi.fn();
    const You = () => {
      useEffect(() => mounted(), []);
      return <i>yo</i>;
    };
    const seen: unknown[] = [];
    const { container } = render(
      <RoomPanel
        locale="es"
        room={room}
        appVersion="0.2.0"
        store={memoryStore()}
        you={() => <You />}
        friends={(people) => (seen.push(people), (<b>{people.length}</b>))}
        chat={<p>chat</p>}
      />,
    );
    expect(container.querySelector('b')!.textContent).toBe('0');
    room.set({ s: 'in', code: 'K7QX2M', you: 'p0' }, [{ id: 'p1', name: 'Ana', appVersion: '0.1.0', game: hello }]);
    expect(seen.at(-1)).toEqual([{ id: 'p1', name: 'Ana', game: hello.label, note: 'Otra versión de la app (0.1.0)' }]);
    expect(screen.queryByText('Ana')).toBeNull();
    expect(screen.getByText('chat')).toBeTruthy();
    expect(mounted).toHaveBeenCalledTimes(1); // al entrar no se vuelve a montar: perdería lo que sabe
  });

  test('sola en la sala, invita a pasar el código', () => {
    const room = new FakeRoom();
    render(<RoomPanel locale="es" room={room} appVersion="0.2.0" store={memoryStore()} />);
    room.set({ s: 'in', code: 'K7QX2M', you: 'p0' }, []);
    expect(screen.getByText(/Aún no hay nadie más/)).toBeTruthy();
  });

  test('explica un rechazo, también uno que la app no conoce', () => {
    const room = new FakeRoom();
    render(<RoomPanel locale="es" room={room} appVersion="0.2.0" store={memoryStore()} />);
    room.set({ s: 'refused', code: 'K7QX2M', reason: 'room-full' });
    expect(screen.getByText(/La sala está llena/)).toBeTruthy();
    room.set({ s: 'refused', code: 'K7QX2M', reason: 'algo-nuevo' });
    expect(screen.getByText(/algo-nuevo/)).toBeTruthy();
  });

  test('conectando y reconectando dicen qué pasa', () => {
    const room = new FakeRoom();
    render(<RoomPanel locale="es" room={room} appVersion="0.2.0" store={memoryStore()} />);
    room.set({ s: 'connecting', code: 'K7QX2M' });
    expect(screen.getByText(/Conectando a la sala K7QX2M/)).toBeTruthy();
    room.set({ s: 'reconnecting', code: 'K7QX2M', retryInMs: 4000 });
    expect(screen.getByText(/Reintentando en 4 s/)).toBeTruthy();
  });

  test('los nombres se muestran como texto, nunca como HTML', () => {
    const room = new FakeRoom();
    const { container } = render(<RoomPanel locale="es" room={room} appVersion="0.2.0" store={memoryStore()} />);
    room.set({ s: 'in', code: 'K7QX2M', you: 'p0' }, [{ id: 'p1', name: '<b>Pablo</b>', appVersion: '0.2.0', game: null }]);
    expect(container.querySelector('b')).toBeNull();
    expect(screen.getByText('<b>Pablo</b>')).toBeTruthy();
  });

  // El panel se suscribe en un efecto, después de dibujarse: lo que cambie la sala en ese hueco (p. ej. pulsar
  // «Salir» antes de que corra el efecto) no llega por onState, y el panel se quedaba con el estado viejo.
  test('si la sala cambia entre el primer dibujo y la suscripción, enseña lo nuevo', () => {
    const room = new FakeRoom();
    room.state = { s: 'connecting', code: 'K7QX2M' };
    const subscribe = room.onState.bind(room);
    room.onState = (cb) => {
      room.state = { s: 'in', code: 'K7QX2M', you: 'p0' };
      room.peers = [{ id: 'p1', name: 'Pablo', appVersion: '0.2.0', game: null }];
      return subscribe(cb);
    };
    render(<RoomPanel locale="es" room={room} appVersion="0.2.0" store={memoryStore()} />);
    expect(screen.getByText('K7QX2M')).toBeTruthy();
    expect(screen.getByText(/Pablo/)).toBeTruthy();
  });
});
