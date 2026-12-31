import { expect, test } from 'vitest';
import { texts } from './index';

const { es, en, 'pt-BR': pt, fr } = texts;

/** Sin los espacios duros que lleva el francés delante de sus signos. */
const plain = (text: string) => text.replaceAll('\u00a0', ' ');

test('lo que llega de la pareja, con uno o varios jefes', () => {
  expect(es.duo.news('Ana', ['Pegaso'], ['la Medalla Céfiro', 'la MT51'])).toBe(
    'Ana ha vencido a Pegaso: tienes la Medalla Céfiro y la MT51. Guarda la partida para conservarlo.',
  );
  expect(es.duo.news('Ana', ['Pegaso', 'Antón'], [])).toBe(
    'Ana ha vencido a Pegaso y a Antón: ya cuenta también en tu partida. Guarda la partida para conservarlo.',
  );
  expect(en.duo.news('Ana', ['Falkner', 'Bugsy'], ['the Zephyr Badge'])).toBe(
    'Ana beat Falkner and Bugsy: you get the Zephyr Badge. Save your game to keep it.',
  );
  expect(pt.duo.news('Ana', ['Falkner', 'Bugsy'], ['a Insígnia Zephyr'])).toBe(
    'Ana venceu Falkner e Bugsy: você recebe a Insígnia Zephyr. Salve o jogo para não perder isso.',
  );
  // Como llegan de la historia: a la medalla y a la MT les pone «la».
  expect(plain(fr.duo.news('Ana', ['Albert', 'Hector'], ['la Badge Zéphyr', 'la CT51', 'une Master Ball']))).toBe(
    'Ana a vaincu Albert et Hector : vous obtenez le Badge Zéphyr, la CT51 et une Master Ball. Sauvegardez dans le jeu pour ne rien perdre.',
  );
});

test('el final de un combate en pareja', () => {
  const ups = (t: typeof es) => t.battle.gains('BAYLEEF', 120, 17) + t.battle.gains('PIDGEY', 60);
  expect(es.battle.won(['Roque', 'Lira'], 900, ups(es))).toBe(
    '¡Habéis vencido a Roque y Lira! Ganas 900 Pokécuartos. BAYLEEF gana 120 puntos de experiencia y sube al nivel 17. PIDGEY gana 60 puntos de experiencia. Guarda la partida para conservarlo.',
  );
  expect(en.battle.won(['Joey'], 900, ups(en))).toBe(
    'You both beat Joey! You get ₽900. BAYLEEF gained 120 Exp. Points and grew to level 17. PIDGEY gained 60 Exp. Points. Save your game to keep it.',
  );
  expect(plain(fr.battle.won(['Roque', 'Lira'], 900, ups(fr)))).toBe(
    "Vous avez vaincu Roque et Lira ! Vous gagnez 900 ₽. BAYLEEF gagne 120 Points d'Exp. et monte au niveau 17. PIDGEY gagne 60 Points d'Exp. Sauvegardez dans le jeu pour ne rien perdre.",
  );
  expect(en.battle.lost([], true, '')).toBe('You both lost against the wild Pokémon.');
  expect(en.battle.lost([''], false, '')).toBe('You both lost against the Trainer.');
});

test('en francés, un solo punto va en singular, y una cantidad no se parte entre dos líneas', () => {
  expect(fr.battle.gains('PIDGEY', 1)).toBe(" PIDGEY gagne 1 Point d'Exp.");
  expect([900, 10000].map(fr.challenge.money)).toEqual(['900\u00a0₽', '10\u00a0000\u00a0₽']);
});

test('los motivos que viajan por la sala caben en lo que admite el otro lado (80 caracteres)', () => {
  // El nombre más largo de la sala: 24 caracteres (`ROOM_LIMITS`).
  for (const { challenge } of Object.values(texts))
    for (const reason of [challenge.reasons.duo, challenge.reasons.otherChallenge, challenge.reasons.fighting('x'.repeat(24))])
      expect(reason.length).toBeLessThanOrEqual(80);
});
