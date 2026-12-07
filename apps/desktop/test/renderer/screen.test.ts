import { describe, expect, test } from 'vitest';
import { showFrame } from '../../src/renderer/screen';

describe('showFrame', () => {
  const frame = { rgba: new ArrayBuffer(4), width: 1, height: 1 };

  test('pinta el fotograma y lo confirma', () => {
    const calls: string[] = [];
    showFrame(frame, () => calls.push('pinta'), () => calls.push('confirma'));
    expect(calls).toEqual(['pinta', 'confirma']);
  });

  test('si pintar falla, confirma igualmente (si no, la imagen se congelaría)', () => {
    let acked = false;
    expect(() =>
      showFrame(
        frame,
        () => {
          throw new Error('canvas roto');
        },
        () => (acked = true),
      ),
    ).not.toThrow();
    expect(acked).toBe(true);
  });
});
