import { expect, test } from 'vitest';
import { program } from './game';
import { badgesReader } from './readers';
import { FakeMemory } from './test/fake-memory';
import { loadVersions } from './versions';

test('las medallas, un bit cada una, detrás del dinero de la partida; sin partida, null', () => {
  const [version, save] = [loadVersions()[0], 0x0221bb6c];
  const fake = new FakeMemory();
  const badges = badgesReader({ memory: fake.memory, region: 'main' }, version);
  expect(badges()).toBeNull();
  fake.w32(version.savePointer, 0x02200000);
  fake.w32(0x02200000 + program.save.block, save);
  expect(badges()).toBe(0);
  fake.put(save + 0x21204, [0b101]);
  expect(badges()).toBe(0b101);
});
