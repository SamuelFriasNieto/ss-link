// @vitest-environment jsdom
import { beforeEach, expect, test } from 'vitest';
import { setUpThemes, THEMES } from '../src/themes';
import { $, mountPage } from './dom';

beforeEach(() => mountPage());
const pressed = () => Array.from(document.querySelectorAll<HTMLElement>('.themes button[aria-pressed=true]'), (b) => b.dataset.pick);

test('hay un botón por tema, y elegir uno cambia la página entera', () => {
  setUpThemes(true);
  expect(Array.from(document.querySelectorAll<HTMLElement>('[data-pick]'), (b) => b.dataset.pick)).toEqual([...THEMES]);
  expect(pressed()).toEqual(['night']);
  $('[data-pick=paper]').click();
  expect(document.documentElement.dataset.theme).toBe('paper');
  expect(pressed()).toEqual(['paper']);
});
