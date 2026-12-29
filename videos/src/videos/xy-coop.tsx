import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { Backdrop } from '../pieces/Backdrop.tsx';
import { Captions } from '../pieces/Captions.tsx';
import { EndCard } from '../pieces/EndCard.tsx';
import { GameWindow, ROWS_3DS as rows, between, type Place } from '../pieces/GameWindow.tsx';
import { HelpCard } from '../pieces/HelpCard.tsx';
import { Take } from '../pieces/Take.tsx';
import { Title } from '../pieces/Title.tsx';
import { estimate, hold } from '../script.ts';
import { color, type Player } from '../theme.ts';
import { at, ease } from '../words.ts';

const SCRIPT = "Pokémon X and Y. Now in co-op. See your friend around Kalos. A Trainer challenges them? Join the battle. You can both Mega Evolve. And it's open source. Test it. Translate it. Code it. Let's build it together.";
/** Las pausas dejan ver el paseo, el encuentro, el saque de los dos, las megaevoluciones y las tarjetas. */
const words = hold(estimate(SCRIPT), { 'co-op': 0.6, Kalos: 0.6, them: 0.2, battle: 1.7, Evolve: 3.3, source: 0.2 });
/** Lo que dura el vídeo, en segundos: detrás de la última palabra, el cierre. */
export const XY_SECONDS = words.at(-1)!.end + 3.6;

/** Los segundos de las tomas en los que pasa algo que tiene que caer con una palabra. */
const MEET = 1.7; // jardin: cada uno ve ya al otro
const SPOTTED = 2; // agnes: la entrenadora ve a Leo («!»)
const THROW = 1.5; // saque: los dos lanzan a la vez
const MEGA_LEO = 4.1; // mega-leo: Mega-Lucario
const MEGA_ANA = 4.1; // mega-ana: Mega-Gardevoir

type Pair = Record<Player, Place>;
const COVER: Pair = { Leo: { x: 40, y: 478, w: 830, tilt: -1.5, rows }, Ana: { x: 210, y: 996, w: 830, tilt: 1.5, rows } };
const TOGETHER: Pair = { Leo: { x: 120, y: 458, w: 840, rows }, Ana: { x: 120, y: 992, w: 840, rows } };
const CHALLENGED: Pair = { Leo: { x: 60, y: 470, w: 960, rows }, Ana: { x: 380, y: 1090, w: 640, tilt: 2, rows } };
const SMALL: Pair = { Leo: { x: 60, y: 482, w: 470, rows }, Ana: { x: 550, y: 482, w: 470, rows } };

/** Lo nuevo de Pokémon X e Y, y que cualquiera puede ayudar. */
export function XyCoop() {
  const frame = useCurrentFrame();
  const start = (i: number) => words[i]!.start;
  const [see, trainer, join, you, mega, evolve, and] = [7, 12, 16, 19, 22, 23, 24].map(start) as [number, number, number, number, number, number, number];
  const end = words.at(-1)!.end + 0.7;
  /** Cuándo pasa el combate de la megaevolución de Leo a la de Ana, y cuándo se ve la de ella. */
  const hers = evolve + 1.3;
  const both = hers + 0.9;
  const pop = (s: number) => interpolate(frame, [at(s), at(s) + 6, at(s) + 38], [0, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const glow = Math.max(pop(join), pop(evolve), pop(both));
  const scenes: [number, Pair][] = [[see, TOGETHER], [trainer, CHALLENGED], [join, TOGETHER], [and, SMALL]];
  const gone = ease(frame, at(end) - 4, 26);
  const place = (who: Player): Place => {
    const now = scenes.reduce((from, [when, pair]) => between(from, pair[who], ease(frame, at(when) - 8, 38)), COVER[who]);
    return { ...now, y: now.y + Math.sin(frame / 50 + (who === 'Leo' ? 0 : 2)) * 5 };
  };
  const skip = (moment: number, from: number, word: number) => Math.max(0, moment - (word - from));
  return (
    <AbsoluteFill>
      <Backdrop glow={glow} />
      {(['Leo', 'Ana'] as const).map((who) => (
        <GameWindow key={who} who={who} place={place(who)} flash={glow} opacity={1 - gone}>
          <Take name="kalos" who={who} from={0} to={see} skip={1.3} />
          <Take name="jardin" who={who} from={see} to={trainer} skip={skip(MEET, see, start(9))} />
          <Take name="agnes" who={who} from={trainer} to={join} skip={skip(SPOTTED, trainer, start(14))} />
          <Take name="saque" who={who} from={join} to={you} skip={skip(THROW, join, start(18) + 0.3)} />
          <Take name="mega-leo" who={who} from={you} to={hers} skip={skip(MEGA_LEO, you, evolve)} />
          <Take name="mega-ana" who={who} from={hers} to={and} skip={skip(MEGA_ANA, hers, both)} />
          <Take name="kalos" who={who} from={and} to={end + 0.6} skip={0.8} />
        </GameWindow>
      ))}
      <div style={{ opacity: 1 - gone }}>
        <HelpCard verb="Test it." text="Try your game and tell us how it runs" tint={color.gold} from={start(28)} top={850} />
        <HelpCard verb="Translate it." text="The app is only in Spanish for now" tint={color.silver} from={start(30)} top={1052} />
        <HelpCard verb="Code it." text="It's on GitHub, with good first issues" tint={color.gold} from={start(32)} top={1254} />
      </div>
      <Title to={see} lines={[{ text: 'Pokémon *X & Y.*', tint: color.gold, from: 0 }, { text: 'Now in *co-op.*', tint: color.silver, from: 0 }]} />
      <Title to={trainer} lines={[{ text: 'See *each other*', tint: color.silver, from: see }, { text: 'in *Kalos.*', tint: color.gold, from: start(10) }]} />
      <Title to={join} lines={[{ text: 'Your friend gets', from: trainer }, { text: '*challenged?*', tint: color.gold, from: start(14) }]} />
      <Title to={you} lines={[{ text: '*Join in.*', tint: color.silver, from: join }, { text: 'Fight side by side.', from: start(18) + 0.5 }]} />
      <Title to={and} lines={[{ text: '*Mega Evolve.*', tint: color.gold, from: mega - 0.2 }, { text: '*Both* of you.', tint: color.silver, from: hers }]} />
      <Title to={end} lines={[{ text: "It's *open source.*", tint: color.gold, from: and }, { text: 'Come *help.*', tint: color.silver, from: start(27) + 0.3 }]} />
      <Captions words={words} tint={{ X: color.gold, Y: color.gold, 'co-op': color.silver, friend: color.gold, Kalos: color.gold, challenges: color.gold, Join: color.silver, Mega: color.gold, Evolve: color.gold, open: color.gold, source: color.gold, together: color.silver }} />
      <EndCard from={end} offer="Free & open source, for Windows" />
    </AbsoluteFill>
  );
}
