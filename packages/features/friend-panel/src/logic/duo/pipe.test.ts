import type { DuoPacket } from '@ss-link/family-pokemon';
import { beforeEach, describe, expect, test } from 'vitest';
import { type DataMsg, Pipe, SEND_EVERY_MS } from './pipe';
import { MAX_DATA_CHARS, MAX_PACKET_BYTES, parseData } from './wire';

const packet = (type: number, ...data: number[]): DuoPacket => ({ from: 0, type, data: Uint8Array.from(data) });

let now = 0;
/** Lo que A ha mandado a B y aún no ha llegado, y al revés. */
let [toB, toA]: [DataMsg[], DataMsg[]] = [[], []];
let a: Pipe;
let b: Pipe;
beforeEach(() => {
  now = 1000;
  [toB, toA] = [[], []];
  a = new Pipe(
    (m) => void toB.push(m),
    () => now,
  );
  b = new Pipe(
    (m) => void toA.push(m),
    () => now,
  );
});
const wait = (ms: number) => {
  for (const end = now + ms; now < end; now += 10) {
    a.flush();
    b.flush();
  }
};
const arrive = () => [toB.splice(0).flatMap((m) => b.receive(m)), toA.splice(0).flatMap((m) => a.receive(m))];

test('llegan en el orden en que salieron, con sus datos', () => {
  a.push([packet(23, 1, 2, 255), packet(17)]);
  wait(10);
  a.push([packet(24, 9)]);
  wait(200);
  expect(arrive()[0]).toEqual([packet(23, 1, 2, 255), packet(17), packet(24, 9)]);
});

test('no pasa de 12 mensajes por segundo, aunque haya algo que mandar en cada fotograma', () => {
  for (let i = 0; i < 100; i++) {
    a.push([packet(23, i)]);
    wait(10);
  }
  expect(toB.length).toBeLessThanOrEqual(Math.ceil(1000 / SEND_EVERY_MS) + 1);
  wait(100);
  expect(arrive()[0]).toHaveLength(100);
});

test('un mensaje no pasa del tamaño máximo', () => {
  a.push(Array.from({ length: 12 }, () => ({ from: 0, type: 27, data: new Uint8Array(MAX_PACKET_BYTES) })));
  wait(1000);
  for (const m of toB) expect(m.p.reduce((sum, [, , data]) => sum + data.length, 0)).toBeLessThanOrEqual(MAX_DATA_CHARS);
  expect(arrive()[0]).toHaveLength(12);
});

test('un paquete que no cabe en la sala no se apunta, y se dice', () => {
  expect(a.push([packet(1), { from: 0, type: 27, data: new Uint8Array(MAX_PACKET_BYTES + 1) }])).toBe(false);
  wait(200);
  expect(toB).toEqual([]);
});

describe('si se pierde algo', () => {
  test('al volver se repite lo que no se confirmó, y nada llega dos veces', () => {
    a.push([packet(1)]);
    wait(100);
    arrive();
    wait(600); // B confirma
    arrive();
    a.push([packet(2)]);
    wait(100);
    toB.length = 0; // el corte
    a.push([packet(3)]);
    wait(100);
    expect(arrive()[0]).toEqual([]); // el 3 se adelanta al 2: espera
    a.resend();
    wait(100);
    expect(arrive()[0].map((p) => p.type)).toEqual([2, 3]);
    a.resend();
    wait(100);
    expect(arrive()[0]).toEqual([]);
  });

  test('si nadie confirma, se repite solo', () => {
    a.push([packet(1)]);
    wait(100);
    toB.length = 0;
    wait(3500);
    expect(arrive()[0].map((p) => p.type)).toEqual([1]);
  });

  test('tras un corte largo, lo pendiente sale agrupado y sin pasar del ritmo', () => {
    for (let i = 0; i < 200; i++) {
      a.push([packet(23, i)]);
      wait(48);
    }
    toB.length = 0; // diez segundos sin que llegue nada
    a.resend();
    wait(1000);
    expect(toB.length).toBeLessThanOrEqual(Math.ceil(1000 / SEND_EVERY_MS) + 1);
    expect(arrive()[0].map((p) => p.data[0])).toEqual(Array.from({ length: 200 }, (_, i) => i));
  });

  test('lo confirmado a medias de un mensaje no se repite', () => {
    a.push([packet(1), packet(2)]);
    wait(100);
    const [msg] = toB.splice(0);
    b.receive({ ...msg, p: msg.p.slice(0, 1) });
    a.resend();
    wait(100);
    expect(arrive()[0].map((p) => p.type)).toEqual([2]);
  });
});

test('sin nada que mandar, confirma de vez en cuando y después calla', () => {
  a.push([packet(1)]);
  wait(100);
  arrive();
  wait(5000);
  expect(toA.map((m) => m.p.length)).toEqual([0]);
  arrive();
  toB.length = 0;
  wait(10_000);
  expect(toB).toEqual([]);
});

test('si se pierde la última confirmación, repetir el paquete vuelve a confirmarlo sin entregarlo dos veces', () => {
  a.push([packet(1)]);
  wait(100);
  arrive();
  wait(600);
  toA.length = 0;
  wait(3100);
  expect(arrive()[0]).toEqual([]);
  wait(600);
  arrive();
  expect(a.drained()).toBe(true);
});

test('401 paquetes cortos salen en dos mensajes válidos, ordenados y confirmados', () => {
  const packets = Array.from({ length: 401 }, (_, i) => packet(1, i % 256));
  a.push(packets);
  wait(200);
  expect(toB.map((m) => parseData(m)?.p.length)).toEqual([400, 1]);
  expect(arrive()[0]).toEqual(packets);
  wait(600);
  arrive();
  expect(a.drained()).toBe(true);
  expect(b.drained()).toBe(true);
});

test('cabe el equipo entero de un rival de la 6.ª generación, con su puesto delante, y llega', () => {
  const team = { from: 0, type: 4, data: new Uint8Array(4 + 6 * 260) };
  expect(a.push([team])).toBe(true);
  wait(200);
  expect(toB.map(parseData)).not.toContain(null);
  expect(arrive()[0]).toEqual([team]);
});
