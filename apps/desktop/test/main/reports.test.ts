import { afterEach, expect, test, vi } from 'vitest';
import { crash, type Failure } from '../../src/failure';
import { MAX_FAILURES, Reports, type ReportsDeps } from '../../src/main/reports';

const failure = (over: Partial<Failure> = {}): Failure => ({
  context: 'No se pudo guardar la partida:',
  type: 'ENOSPC',
  message: "write 'C:\\Users\\Ana\\x'",
  stack: '',
  ...over,
});

const setup = (over: Partial<ReportsDeps> = {}) => {
  const sent: { event: string; distinct_id: string; properties: Record<string, unknown> }[] = [];
  const reports = new Reports({
    key: 'phc_x',
    version: '0.15.0',
    user: 'Ana',
    readMap: () => null,
    send: async (_url, init) => (sent.push(JSON.parse(init.body as string)), new Response('{}')),
    ...over,
  });
  return { sent, reports };
};

afterEach(() => vi.restoreAllMocks());

test('un error va al apartado de errores de PostHog, limpio y sin identificar a nadie', () => {
  const { sent, reports } = setup();
  reports.game = 'platinum';
  reports.failure('engine', failure());
  expect(sent).toEqual([
    {
      api_key: 'phc_x',
      event: '$exception',
      distinct_id: expect.any(String),
      properties: {
        $exception_list: [{ type: 'ENOSPC', value: "No se pudo guardar la partida: write '<ruta>", mechanism: { handled: true, synthetic: false } }],
        $exception_fingerprint: expect.any(String),
        process: 'engine',
        game: 'platinum',
        app_version: '0.15.0',
        $process_person_profile: false,
        $geoip_disable: true,
      },
    },
  ]);
});

test('el mismo error se envía una vez por cada vez que se abre la app', () => {
  const { sent, reports } = setup();
  for (let i = 0; i < 100; i++) reports.failure('engine', failure({ message: `fotograma ${i}` }));
  expect(sent).toHaveLength(1);
});

test('la línea no separa un error de otro: es el mismo en la versión siguiente', () => {
  const { sent, reports } = setup();
  for (const line of [10, 20]) reports.failure('window', failure({ stack: `Error\n    at draw (C:\\dist\\renderer.js:1:${line})` }));
  reports.failure('window', failure({ stack: 'Error\n    at paint (C:\\dist\\renderer.js:1:10)' }));
  expect(sent).toHaveLength(2);
});

test('una carpeta con paréntesis no se cuela en el nombre de una función', () => {
  const { sent, reports } = setup();
  reports.failure('main', failure({ stack: 'Error\n    at C:\\Users\\Eva (casa)\\dist\\main.js:1:1' }));
  expect(JSON.stringify(sent)).not.toContain('Eva');
});

test('un archivo rechazado no se le apunta al juego abierto', () => {
  const { sent, reports } = setup();
  reports.game = 'platinum';
  reports.problem('unsupported_rom', { file_type: 'nds' }, null);
  expect(sent[0]!.properties.game).toBe('none');
});

test('dos caídas del motor con distinto código de Windows son dos errores', () => {
  const { sent, reports } = setup();
  for (const code of [-1073741819, 0xc0000409 | 0, 0xc0000409]) reports.failure('engine', crash('EngineCrash', code));
  expect(sent.map((s) => (s.properties.$exception_list as { type: string }[])[0]!.type)).toEqual(['EngineCrash 0xC0000005', 'EngineCrash 0xC0000409']);
});

test('hay un tope de errores distintos: nadie gasta el cupo de todos', () => {
  const { sent, reports } = setup();
  for (let i = 0; i < MAX_FAILURES + 10; i++) reports.failure('window', failure({ context: 'x'.repeat(i + 1) }));
  expect(sent).toHaveLength(MAX_FAILURES);
});

test('una situación rara se cuenta una vez por juego', () => {
  const { sent, reports } = setup();
  reports.game = 'x';
  reports.problem('feature_unavailable', { feature: 'repel' });
  reports.problem('feature_unavailable', { feature: 'repel' });
  reports.problem('feature_unavailable', { feature: 'rematch' });
  reports.game = 'y';
  reports.problem('feature_unavailable', { feature: 'repel' });
  expect(sent.map((s) => [s.event, s.properties.problem, s.properties.feature, s.properties.game])).toEqual([
    ['game_problem', 'feature_unavailable', 'repel', 'x'],
    ['game_problem', 'feature_unavailable', 'rematch', 'x'],
    ['game_problem', 'feature_unavailable', 'repel', 'y'],
  ]);
});

test('sin clave no se envía nada', () => {
  const { sent, reports } = setup({ key: null });
  reports.failure('main', failure());
  reports.problem('save_stuck');
  expect(sent).toEqual([]);
});

test('sin internet no falla ni se avisa a sí mismo', async () => {
  const error = vi.spyOn(console, 'error');
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { reports } = setup({ send: () => Promise.reject(new Error('sin red')) });
  reports.failure('main', failure());
  await vi.waitFor(() => expect(warn).toHaveBeenCalled());
  expect(error).not.toHaveBeenCalled();
});

test('lo que el proceso principal le explica al jugador no es un error; lo inesperado, sí', () => {
  const { sent, reports } = setup();
  const context = "Error occurred in handler for 'load-rom':";
  reports.failure('main', failure({ context, type: 'Error', message: 'Has cancelado' }));
  expect(sent).toEqual([]);
  reports.failure('main', failure({ context, type: 'TypeError' }));
  expect(sent).toHaveLength(1);
});
