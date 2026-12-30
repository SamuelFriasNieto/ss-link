import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as ts from 'typescript/ast';
import { API } from 'typescript/sync';
import { afterAll, expect, test } from 'vitest';
import { dataFor, games, hasDuo, hasExp, hasMap, hasStory, hasWildDuo, hasField, isComplete, parseGame } from './game';
import raw from './games/hgss/game.json';
import pt from './games/pt/game.json';
import { loadVersions } from './versions';

test('la versión y el prefijo remiten al mismo programa', () => {
  for (const version of loadVersions()) {
    expect(dataFor(version.gameId).saveLayout).toEqual(version.saveBlock);
  }
  const [soulSilver, heartGold] = [dataFor('soul-silver'), dataFor('heart-gold')];
  expect({ ...soulSilver, archives: { ...soulSilver.archives, encounters: heartGold.archives!.encounters } }).toEqual(heartGold);
  expect(dataFor('platinum').world).toBe('sinnoh');
  expect(() => dataFor('otro')).toThrow();
});

test('Diamante comparte mundo con Platino, pero no historia ni reglas: no se emparejan ni se retan', () => {
  const [diamond, platinum] = [dataFor('diamond'), dataFor('platinum')];
  expect(diamond).toMatchObject({ world: 'sinnoh', storyId: 'dp', rules: 'dp', saveLayout: { party: 0x2a4, location: 0x144c } });
  expect(diamond.world).toBe(platinum.world);
  expect(diamond.storyId).not.toBe(platinum.storyId);
  expect(diamond.rules).not.toBe(platinum.rules);
});

test('Perla es el programa de Diamante: solo cambia dónde están en su ROM los datos de cada especie y las tablas de salvajes', () => {
  const [diamond, pearl] = [dataFor('diamond'), dataFor('pearl')];
  expect(pearl.archives?.personal).toBe('poketool/personal_pearl/personal.narc');
  expect(diamond.archives?.personal).toBe('poketool/personal/personal.narc');
  expect({ ...pearl, archives: { ...pearl.archives, personal: diamond.archives?.personal, encounters: diamond.archives?.encounters } }).toEqual(diamond);
});

test('en Diamante se ofrecen el mapa, la historia y los combates en pareja, contra entrenadores y contra salvajes', () => {
  const diamond = dataFor('diamond');
  for (const has of [hasStory, hasField, hasMap, hasExp, hasDuo]) expect(has(diamond), has.name).toBe(true);
  expect(hasDuo(diamond) && hasWildDuo(diamond)).toBe(true);
  expect(isComplete(diamond)).toBe(false);
});

test('los números de los combates de Diamante (#274): el combate es más corto, y los datos de un Pokémon van uno antes', () => {
  const [diamond, platinum] = [dataFor('diamond'), dataFor('platinum')];
  expect(diamond).toMatchObject({ battleOverlay: 11, setupSize: 412, trainerMon: 6, monData: { hp: 162, metLocation: 152, ball: 154, metTerrain: 157 } });
  expect(platinum).toMatchObject({ battleOverlay: 16, setupSize: 456, trainerMon: 8, monData: { hp: 163, metLocation: 153, ball: 155, metTerrain: 158 } });
  expect(diamond.partnerFlag).toBe(platinum.partnerFlag);
  // Dónde va cada jugador: Diamante se lo pregunta a la conexión, y no tiene sitio para ello.
  expect(diamond.setupLink).toBeUndefined();
  expect(platinum.setupLink).toEqual({ positions: 416, side: 432, mode: 434 });
  expect(() => parseGame({ ...pt, setupLink: { positions: 416 } })).toThrow(/setupLink/);
  expect(() => parseGame({ ...pt, setupLink: { positions: 416, side: 432, mode: 456 } })).toThrow(/setupLink/);
});

test('los datos de los movimientos están en otro sitio en cada programa', () => {
  const moves = ['heart-gold', 'soul-silver', 'platinum', 'diamond', 'pearl'].map((id) => dataFor(id).archives?.moves);
  expect(moves).toEqual(['a/0/1/1', 'a/0/1/1', 'poketool/waza/pl_waza_tbl.narc', 'poketool/waza/waza_tbl.narc', 'poketool/waza/waza_tbl.narc']);
});

test('un programa puede no traer todos los datos, pero los que trae se validan', () => {
  expect(isComplete(dataFor('heart-gold'))).toBe(true);
  expect(isComplete(dataFor('platinum'))).toBe(false);
  expect(isComplete(parseGame({ ...raw, freeFrom: undefined }))).toBe(false);
  expect(isComplete(parseGame({ ...raw, setup: undefined }))).toBe(false);
  expect(() => parseGame({ ...pt, saveLayout: undefined })).toThrow();
  expect(() => parseGame({ ...pt, profile: { ...pt.profile, at: -1 } })).toThrow();
  expect(() => parseGame({ ...pt, commands: ['840'] })).toThrow();
  expect(() => parseGame({ ...pt, footer: { ...pt.footer, partCount: -1 } })).toThrow();
  expect(() => parseGame({ ...pt, archives: { ...pt.archives, icons: '' } })).toThrow();
  expect(() => parseGame({ ...pt, archives: { icons: 'x' } })).toThrow();
  expect(() => parseGame({ ...pt, textFiles: { ...pt.textFiles, item: undefined } })).toThrow();
  expect(isComplete(parseGame({ ...raw, archives: undefined }))).toBe(false);
  expect(() => parseGame({ ...pt, ballPocket: { at: 3328, slots: -1 } })).toThrow(/ballPocket/);
  expect(() => parseGame({ ...pt, wildSpecial: { ...pt.wildSpecial, swarmMaps: [] } })).toThrow();
  expect(() => parseGame({ ...pt, wildSpecial: { ...pt.wildSpecial, marshMaps: [1.5] } })).toThrow();
  expect(() => parseGame({ ...pt, wildSpecial: { ...pt.wildSpecial, encounters: {} } })).toThrow();
  expect(() => parseGame({ ...pt, wildSpecial: { ...pt.wildSpecial, archive: '' } })).toThrow();
});

test('el reparto y el tope se ofrecen con sus datos, aunque falten los de los combates en pareja', () => {
  expect(hasExp(dataFor('platinum'))).toBe(true);
  for (const key of ['battleOverlay', 'badges', 'profile', 'archives', 'freeFrom']) expect(hasExp(parseGame({ ...pt, [key]: undefined })), key).toBe(false);
  expect(() => parseGame({ ...pt, archives: { ...pt.archives, growth: '' } })).toThrow(/growth/);
});

test('los salvajes en pareja de Platino: su Repelente, su mochila y el Pokéradar (#226)', () => {
  const platinum = dataFor('platinum');
  expect(hasDuo(platinum) && hasWildDuo(platinum)).toBe(true);
  expect(platinum).toMatchObject({ repel: { part: 25, offset: 0x14f }, radar: { chain: 0x94, active: 0x10 }, ballSlots: 15 });
  // La mochila son sus ocho bolsillos y el objeto registrado.
  const { bag, itemPocket, ballPocket } = pt;
  expect(bag).toEqual({ at: itemPocket.at, size: (165 + 50 + 100 + 12 + 40 + 64 + 15 + 30) * 4 + 4, balls: ballPocket.at });
  expect(dataFor('heart-gold').radar).toBeUndefined();
  expect(() => parseGame({ ...pt, radar: { chain: 148 } })).toThrow(/radar/);
});

test('valida los datos antes de usarlos', () => {
  expect(() => parseGame({ ...raw, hiddenMaps: [-1] })).toThrow();
  expect(() => parseGame({ ...raw, field: {} })).toThrow();
  expect(() => parseGame({ ...raw, wildTable: 'otra' })).toThrow();
});

const files = readdirSync(__dirname, { recursive: true, encoding: 'utf8' })
  .map((f) => f.replaceAll('\\', '/'))
  .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
const compiler = new API();
afterAll(() => compiler.close());
const source = (f: string) => compiler.createSourceFile(f, readFileSync(join(__dirname, f), 'utf8')).sourceFile;

test.each(files.filter((f) => f.startsWith('games/')))('%s solo declara datos', (f) => {
  function check(n: ts.Node) {
    if (ts.isImportDeclaration(n)) expect(n.importClause?.phaseModifier).toBe(ts.SyntaxKind.TypeKeyword);
    expect(ts.isFunctionLike(n) || ts.isCallExpression(n) || ts.isNewExpression(n) || ts.isClassDeclaration(n)).toBe(false);
    n.forEachChild(check);
  }
  check(source(f));
});

const identities = new Set(games.flatMap((g) => [g.id, g.name, ...g.prefixes]));
const programNames = readdirSync(join(__dirname, 'games'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

test.each(files.filter((f) => !/^(games\/|test\/|testing\/|versions\/|identify\.ts|game\.ts)/.test(f)))('%s no distingue juegos', (f) => {
  function check(n: ts.Node) {
    if (ts.isIdentifier(n) && ['gameId', 'programId', 'prefixes', 'gameCode'].includes(n.text)) throw Error(n.text);
    if (ts.isStringLiteral(n)) expect(n.text).not.toMatch(/^a\/\d\//);
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
      expect(identities.has(n.text) || programNames.includes(n.text), n.text).toBe(false);
      expect(n.text).not.toMatch(/^(gameId|programId|gameCode|prefixes)$/);
    }
    if (ts.isIdentifier(n)) expect(n.text).not.toMatch(/^(is)?(HeartGold|SoulSilver)$/i);
    if (ts.isPropertyAccessExpression(n) && ['game', 'program', 'match'].includes(n.expression.getText())) {
      expect(n.name.text).not.toMatch(/^(id|name|prefix)$/);
    }
    n.forEachChild(check);
  }
  check(source(f));
});

test('el hueco del acompañante es opcional y debe caber en el combate', () => {
  const setup = { ...raw.setup, outOfBall: undefined };
  expect(parseGame({ ...raw, setup }).setup?.outOfBall).toBeUndefined();
  expect(() => parseGame({ ...raw, setup: { ...setup, outOfBall: raw.setupSize } })).toThrow();
  expect(() => parseGame({ ...raw, repel: { part: 256, offset: 0 } })).toThrow();
  expect(() => parseGame({ ...raw, partnerFlag: -1 })).toThrow();
  expect(() => parseGame({ ...raw, poketch: { setup: 296 } })).toThrow();
});

test('el combate de Platino es más corto que el de HG/SS, y su fondo va cuatro bytes después', () => {
  const { setup, setupSize, getter } = dataFor('platinum');
  expect(setupSize).toBe(0x1c8);
  expect(setup).toEqual({ ...raw.setup, scene: raw.setup.scene + 4, outOfBall: undefined });
  expect(getter).toEqual({ ...raw.getter, goesOn: 31, caught: 32 }); // sin el paso del Concurso de Bichos
  expect(dataFor('platinum').battleCtx).toEqual(raw.battleCtx);
});

test('para la historia hacen falta los datos de la partida, pero no todos los del motor', () => {
  expect(hasStory(dataFor('heart-gold'))).toBe(true);
  expect(hasStory(dataFor('platinum'))).toBe(true);
  for (const key of ['profile', 'badges', 'varsFlags', 'keyItems', 'tmPocket', 'version', 'footer'])
    expect(hasStory(parseGame({ ...pt, [key]: undefined })), key).toBe(false);
  expect(() => parseGame({ ...pt, badges: [] })).toThrow();
  expect(() => parseGame({ ...pt, badges: [-1] })).toThrow();
  expect(() => parseGame({ ...pt, keyItems: { from: 428 } })).toThrow();
});

test('para poner personajes en el mapa hacen falta sus datos, pero no todos los del motor', () => {
  expect(hasMap(dataFor('heart-gold'))).toBe(true);
  expect(hasMap(dataFor('platinum'))).toBe(true);
  for (const key of ['field', 'object', 'commands', 'common', 'scriptContexts', 'saves', 'ram', 'fieldOverlay'])
    expect(hasMap(parseGame({ ...pt, [key]: undefined })), key).toBe(false);
  expect(() => parseGame({ ...pt, playerSprites: { boy: [-1], girl: [211] } })).toThrow();
  expect(() => parseGame({ ...pt, playerSprites: { boy: [210] } })).toThrow();
  expect(() => parseGame({ ...pt, undergroundMaps: [-1] })).toThrow();
});

test('para leer el mapa en marcha basta con su forma y la de sus personajes', () => {
  for (const id of ['heart-gold', 'platinum', 'diamond']) expect(hasField(dataFor(id)), id).toBe(true);
  for (const key of ['field', 'object']) expect(hasField(parseGame({ ...pt, [key]: undefined })), key).toBe(false);
});

test('lo que el mapa da por común a la generación es igual en los dos programas', () => {
  for (const key of ['camera', 'location', 'manager', 'task', 'outdoorsMatrix', 'maxObjects', 'playerId', 'flag'] as const)
    expect(pt[key], key).toEqual(raw[key]);
  expect({ ...pt.object, size: 0 }).toEqual({ ...raw.object, size: 0 });
  for (const key of [
    'object',
    'camera',
    'location',
    'manager',
    'task',
    'outdoorsMatrix',
    'maxObjects',
    'playerId',
    'flag',
    'freeFrom',
    'freeTo',
    'ram',
    'saving',
    'saves',
    'common',
    'scriptContexts',
    'undergroundMaps',
  ] as const)
    expect(dataFor('diamond')[key], key).toEqual(pt[key]);
});

test('de dónde salen los objetos de cada mapa, en los cinco juegos (ADR 0067); a medias, no vale', () => {
  for (const id of ['heart-gold', 'soul-silver', 'platinum', 'diamond', 'pearl']) expect(dataFor(id).mapItems, id).toBeDefined();
  const { mapItems } = dataFor('platinum');
  expect(() => parseGame({ ...pt, mapItems: { ...mapItems, events: '' } })).toThrow(/mapItems/);
  expect(() => parseGame({ ...pt, mapItems: { ...mapItems, hiddenFlags: undefined } })).toThrow(/mapItems.hiddenFlags/);
  expect(() => parseGame({ ...pt, mapItems: { ...mapItems, give: [] } })).toThrow(/mapItems.give/);
});
