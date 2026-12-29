// @vitest-environment jsdom
import type { Disposable } from '@ss-link/core';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { ChatPanel, type ChatView } from '../../src/renderer/Chat';
import { CHAT_MAX_CHARS, type ChatLine, type ChatStatus, type SendResult } from '../../src/renderer/room-chat';
import { CHAT_EMOJIS } from '../../src/renderer/emojis';

afterEach(cleanup);

/** Un chat de mentira: guarda lo que se envía y deja cambiar su estado desde el test. */
class FakeChat implements ChatView {
  lines: ChatLine[] = [];
  status: ChatStatus = 'live';
  sent: string[] = [];
  result: SendResult = 'ok';
  private cbs = new Set<() => void>();
  onChange(cb: () => void): Disposable {
    this.cbs.add(cb);
    return { dispose: () => this.cbs.delete(cb) };
  }
  send(text: string) {
    this.sent.push(text);
    return this.result;
  }
  set(change: Partial<Pick<FakeChat, 'lines' | 'status'>>) {
    act(() => {
      Object.assign(this, change);
      this.cbs.forEach((cb) => cb());
    });
  }
}

const at = new Date(2026, 11, 12, 9, 5);
const input = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Mensaje' });

describe('ChatPanel', () => {
  test('fuera de una sala no se muestra', () => {
    const chat = new FakeChat();
    chat.status = 'off';
    const { container } = render(<ChatPanel locale="es" chat={chat} />);
    expect(container.innerHTML).toBe('');
  });

  test('cada mensaje lleva la hora (HH:MM), quién lo ha puesto y el texto, como texto', () => {
    const chat = new FakeChat();
    render(<ChatPanel locale="es" chat={chat} />);
    chat.set({
      lines: [
        { id: 1, kind: 'msg', at, name: 'Ana', text: '<b>hola</b> 👋', mine: false, failed: false },
        { id: 2, kind: 'msg', at, text: 'qué tal', mine: true, failed: false },
      ],
    });
    const items = screen.getAllByRole('listitem');
    expect(items[0]!.textContent).toBe('09:05Ana: <b>hola</b> 👋');
    expect(items[0]!.querySelector('b')).toBeNull();
    expect(items[1]!.textContent).toBe('09:05Tú: qué tal');
  });

  test('avisa de quien entra y sale, y marca lo que no se ha podido enviar', () => {
    const chat = new FakeChat();
    chat.lines = [
      { id: 1, kind: 'joined', at, name: 'Pablo' },
      { id: 2, kind: 'left', at, name: 'Ana' },
      { id: 3, kind: 'msg', at, text: 'hola', mine: true, failed: true },
    ];
    render(<ChatPanel locale="es" chat={chat} />);
    const items = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toEqual(['09:05 · Pablo ha entrado', '09:05 · Ana ha salido', '09:05Tú: hola (no enviado)']);
  });

  test('sin mensajes, invita a escribir', () => {
    render(<ChatPanel locale="es" chat={new FakeChat()} />);
    expect(screen.getByText('Aún no hay mensajes.')).toBeTruthy();
  });

  test('Intro envía y vacía el campo', () => {
    const chat = new FakeChat();
    render(<ChatPanel locale="es" chat={chat} />);
    fireEvent.change(input(), { target: { value: 'hola 🎮' } });
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(chat.sent).toEqual(['hola 🎮']);
    expect(input().value).toBe('');
  });

  test('el botón Enviar también envía', () => {
    const chat = new FakeChat();
    render(<ChatPanel locale="es" chat={chat} />);
    fireEvent.change(input(), { target: { value: 'hola' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(chat.sent).toEqual(['hola']);
  });

  test('si no se ha podido apuntar (texto vacío), el campo se queda como estaba', () => {
    const chat = new FakeChat();
    chat.result = 'empty';
    render(<ChatPanel locale="es" chat={chat} />);
    fireEvent.change(input(), { target: { value: '   ' } });
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(input().value).toBe('   ');
  });

  test('mientras reconecta se leen los mensajes pero no se puede enviar', () => {
    const chat = new FakeChat();
    chat.status = 'paused';
    chat.lines = [{ id: 1, kind: 'msg', at, name: 'Ana', text: 'hola', mine: false, failed: false }];
    render(<ChatPanel locale="es" chat={chat} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(input().disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Enviar' }).disabled).toBe(true);
  });

  test('el selector inserta el emoticono donde está el cursor y se cierra', () => {
    const chat = new FakeChat();
    render(<ChatPanel locale="es" chat={chat} />);
    fireEvent.change(input(), { target: { value: 'hola amigo' } });
    input().setSelectionRange(4, 4);
    fireEvent.click(screen.getByRole('button', { name: 'Emoticonos' }));
    const grid = screen.getByRole('group', { name: 'Emoticonos' });
    expect(grid.querySelectorAll('button')).toHaveLength(CHAT_EMOJIS.length);
    fireEvent.click(screen.getByRole('button', { name: '🔥' }));
    expect(input().value).toBe('hola🔥 amigo');
    expect(screen.queryByRole('group', { name: 'Emoticonos' })).toBeNull();
  });

  test('el selector se cierra con Esc', () => {
    render(<ChatPanel locale="es" chat={new FakeChat()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Emoticonos' }));
    fireEvent.keyDown(screen.getByRole('group', { name: 'Emoticonos' }), { key: 'Escape' });
    expect(screen.queryByRole('group', { name: 'Emoticonos' })).toBeNull();
  });

  test('los emoticonos del selector son distintos y caben en un mensaje', () => {
    expect(new Set(CHAT_EMOJIS).size).toBe(CHAT_EMOJIS.length);
    expect(CHAT_EMOJIS.length).toBeGreaterThanOrEqual(30);
  });

  test(`el campo recorta por caracteres, no por unidades UTF-16: caben ${CHAT_MAX_CHARS} emojis`, () => {
    render(<ChatPanel locale="es" chat={new FakeChat()} />);
    expect(input().maxLength).toBe(-1);
    fireEvent.change(input(), { target: { value: '😀'.repeat(CHAT_MAX_CHARS + 2) } });
    expect(input().value).toBe('😀'.repeat(CHAT_MAX_CHARS));
  });

  test('con el campo lleno, el selector no pasa del límite', () => {
    render(<ChatPanel locale="es" chat={new FakeChat()} />);
    fireEvent.change(input(), { target: { value: 'a'.repeat(CHAT_MAX_CHARS) } });
    input().setSelectionRange(CHAT_MAX_CHARS, CHAT_MAX_CHARS);
    fireEvent.click(screen.getByRole('button', { name: 'Emoticonos' }));
    fireEvent.click(screen.getByRole('button', { name: '🔥' }));
    expect(input().value).toBe('a'.repeat(CHAT_MAX_CHARS));
  });

  test('cerca del límite enseña cuántos caracteres quedan', () => {
    render(<ChatPanel locale="es" chat={new FakeChat()} />);
    fireEvent.change(input(), { target: { value: 'a'.repeat(10) } });
    expect(screen.queryByText(`10/${CHAT_MAX_CHARS}`)).toBeNull();
    fireEvent.change(input(), { target: { value: 'a'.repeat(CHAT_MAX_CHARS - 20) + '👋' } });
    expect(screen.getByText(`${CHAT_MAX_CHARS - 19}/${CHAT_MAX_CHARS}`)).toBeTruthy();
  });

  test('si se envía demasiado rápido, avisa y conserva el borrador', () => {
    const chat = new FakeChat();
    chat.result = 'too-fast';
    render(<ChatPanel locale="es" chat={chat} />);
    fireEvent.change(input(), { target: { value: 'otra vez' } });
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(input().value).toBe('otra vez');
    expect(screen.getByText(/Vas muy rápido/)).toBeTruthy();
    chat.result = 'ok';
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(screen.queryByText(/Vas muy rápido/)).toBeNull();
  });
});
