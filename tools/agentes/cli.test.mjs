import { describe, expect, test } from 'vitest';
import { nodeMajorOk, parseArgs } from './cli.mjs';

describe('parseArgs', () => {
  test('sin nada: una noche normal con la configuración de C:\\ss-agente', () => {
    expect(parseArgs([], {})).toEqual({ only: null, simulate: false, config: 'C:\\ss-agente\\config.json' });
  });

  test('--un-ticket, --simular y --config; la configuración también por SS_LINK_AGENTE_CONFIG', () => {
    expect(parseArgs(['--un-ticket=12', '--simular', '--config=D:\\x.json'], {})).toEqual({ only: 12, simulate: true, config: 'D:\\x.json' });
    expect(parseArgs([], { SS_LINK_AGENTE_CONFIG: 'E:\\c.json' }).config).toBe('E:\\c.json');
  });

  test('un argumento desconocido o un número mal escrito fallan', () => {
    expect(() => parseArgs(['--un-ticket=doce'], {})).toThrow(/un-ticket/);
    expect(() => parseArgs(['--simulr'], {})).toThrow(/--simulr/);
  });
});

test('nodeMajorOk: Node 24 o posterior', () => {
  expect(nodeMajorOk('v24.0.0')).toBe(true);
  expect(nodeMajorOk('v25.1.0')).toBe(true);
  expect(nodeMajorOk('v22.9.0')).toBe(false);
});
