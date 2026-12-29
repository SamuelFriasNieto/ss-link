import { expect, test } from 'vitest';
import { ScriptOrders, WHEN } from './script-orders';

test('los saltos son relativos a lo que va detrás, hacia delante, hacia atrás y a una dirección', () => {
  const o = new ScriptOrders(0x1000, { goTo: 30, goToIf: 31 });
  o.label('start').add(0x1234).goToIf(WHEN.notEqual, 'end').goTo('start').goTo(0x2000).label('end').add(2);
  expect([...o.build()]).toEqual([0x34, 0x12, 31, 0, 5, 12, 0, 0, 0, 30, 0, 0xf1, 0xff, 0xff, 0xff, 30, 0, 0xeb, 0x0f, 0, 0, 2, 0]);
  expect(o.at('end')).toBe(0x1000 + 21);
});
