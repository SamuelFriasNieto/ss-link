import { expect, test } from 'vitest';
import { squirrelShortcuts } from '../../src/main/shortcuts';

const EXE = 'C:\\Users\\ana\\AppData\\Local\\sslink\\app-0.3.0\\ss-link.exe';
const UPDATE = 'C:\\Users\\ana\\AppData\\Local\\sslink\\Update.exe';

function setup(desktopIcon = true) {
  const runs: [string, string[]][] = [];
  const shortcuts = squirrelShortcuts({ exe: EXE, hasDesktopIcon: () => desktopIcon, run: async (file, args) => void runs.push([file, args]) });
  return { runs, shortcuts };
}

test('al instalar, los crea en el escritorio y en el menú Inicio', async () => {
  const { runs, shortcuts } = setup(false);
  await shortcuts('create');
  expect(runs).toEqual([[UPDATE, ['--createShortcut', 'ss-link.exe', '--shortcut-locations', 'Desktop,StartMenu']]]);
});

test('al actualizar, los pone al día', async () => {
  const { runs, shortcuts } = setup();
  await shortcuts('refresh');
  expect(runs).toEqual([[UPDATE, ['--createShortcut', 'ss-link.exe', '--shortcut-locations', 'Desktop,StartMenu']]]);
});

test('al actualizar, no vuelve a poner un icono que se quitó del escritorio', async () => {
  const { runs, shortcuts } = setup(false);
  await shortcuts('refresh');
  expect(runs).toEqual([[UPDATE, ['--createShortcut', 'ss-link.exe', '--shortcut-locations', 'StartMenu']]]);
});

test('al desinstalar, los quita', async () => {
  const { runs, shortcuts } = setup();
  await shortcuts('remove');
  expect(runs).toEqual([[UPDATE, ['--removeShortcut', 'ss-link.exe', '--shortcut-locations', 'Desktop,StartMenu']]]);
});
