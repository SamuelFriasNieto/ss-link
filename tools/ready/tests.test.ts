import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { LAUNCHER } from '../rust/inside';
import { whyNoMotor } from '../rust/motor';
import { launch } from './tests';

test('lo que abre un juego va en el motor de Rust', () => {
  for (const id of ['IPGS:battle', 'IPGS:overworld', 'EK2A:n3ds', 'BPES:gba', 'BPES:equipo-gba']) {
    const { cli, args } = launch(id, 'rom', 'sav', 'out');
    expect(cli).toBe(LAUNCHER);
    expect(args[0]).toMatch(/\.ts$/);
    expect(args).toContain('rom');
  }
});

test('lo que solo lee la ROM o reparte el trabajo va en Node', () => {
  const cli = (id: string) => basename(launch(id, 'rom', 'sav', 'out').cli);
  expect(['IPGS:ganar', 'IPGS:texto', 'EK2A:liga-xy', 'IPGS:names', 'IPGS:wild', 'BPES:sonido-gba'].map(cli)).not.toContain('launch.ts');
});

describe('el motor compilado', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sslink-motor-'));
  const [motor, source] = [join(dir, 'motor.exe'), join(dir, 'con espacio', 'engine.rs')];
  mkdirSync(join(dir, 'con espacio'));
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  test('dice si falta o si es anterior a su código, y cómo compilarlo', () => {
    expect(whyNoMotor(motor)).toMatch(/Falta.*motor/s);
    for (const f of [motor, source, join(dir, 'engine.js')]) writeFileSync(f, '');
    writeFileSync(join(dir, 'motor.d'), `${motor}: ${source.replaceAll(' ', '\\ ')} ${join(dir, 'engine.js')}\n`);
    utimesSync(source, new Date('2020-01-01'), new Date('2020-01-01'));
    expect(whyNoMotor(motor)).toBeNull();
    utimesSync(source, new Date('2090-01-01'), new Date('2090-01-01'));
    expect(whyNoMotor(motor)).toMatch(/engine\.rs.*pnpm/s);
  });
});
