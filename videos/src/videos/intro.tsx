import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { Backdrop } from '../pieces/Backdrop.tsx';
import { Captions } from '../pieces/Captions.tsx';
import { EndCard } from '../pieces/EndCard.tsx';
import { GameWindow, between, type Place } from '../pieces/GameWindow.tsx';
import { Logo } from '../pieces/Logo.tsx';
import { Take } from '../pieces/Take.tsx';
import { Title } from '../pieces/Title.tsx';
import { estimate, hold } from '../script.ts';
import { color, type Player } from '../theme.ts';
import { at, ease } from '../words.ts';

const SCRIPT = "Two friends. Two saves. One Pokémon world. With ss-link, you each play your own game, and see each other on the map. A trainer challenges your friend? Jump in. They win the badge? It's yours too.";
/** El guion con sus tiempos. Las pausas dejan ver el combate y la medalla de Leo. */
const words = hold(estimate(SCRIPT), { in: 3.4, badge: 1.3 });
/** Lo que dura el vídeo, en segundos: detrás de la última palabra se ven la medalla y el cierre. */
export const INTRO_SECONDS = words.at(-1)!.end + 4.4;

/** Los segundos de las tomas en los que pasa algo que tiene que caer con una palabra. */
const MEET = 3.1; // malva: cada uno ve aparecer al otro
const SPOTTED = 2.6; // reto: la entrenadora ve a Leo («!»)

type Pair = Record<Player, Place>;
const APART: Pair = { Leo: { x: 40, y: 486, w: 740, tilt: -2 }, Ana: { x: 300, y: 1000, w: 740, tilt: 2 } };
const TOUCHING: Pair = { Leo: { x: 140, y: 470, w: 800 }, Ana: { x: 140, y: 975, w: 800 } };
const OWN: Pair = { Leo: { x: 60, y: 480, w: 760, tilt: -1 }, Ana: { x: 260, y: 995, w: 760, tilt: 1 } };
const TOGETHER: Pair = { Leo: { x: 130, y: 458, w: 820 }, Ana: { x: 130, y: 986, w: 820 } };
const CHALLENGED: Pair = { Leo: { x: 70, y: 474, w: 940 }, Ana: { x: 380, y: 1096, w: 600, tilt: 2 } };
const BATTLE: Pair = { Leo: { x: 200, y: 452, w: 680, rows: 192 }, Ana: { x: 200, y: 980, w: 680, rows: 192 } };

/** El vídeo de presentación: qué es ss-link, en veinte segundos. */
export function Intro() {
  const frame = useCurrentFrame();
  const start = (i: number) => words[i]!.start;
  const [saves, one, withLink, you, see, trainer, jump, they, its] = [2, 4, 7, 9, 16, 22, 27, 29, 33].map(start) as [number, number, number, number, number, number, number, number, number];
  const end = words.at(-1)!.end + 1.3;
  const pop = (s: number) => interpolate(frame, [at(s), at(s) + 6, at(s) + 38], [0, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const [joined, fight, badge] = [pop(one + 0.2), pop(jump), pop(its + 0.1)];
  const scenes: [number, Pair][] = [[one, TOUCHING], [withLink, OWN], [see - 0.15, TOGETHER], [trainer, CHALLENGED], [jump, BATTLE]];
  const gone = ease(frame, at(end) - 4, 26);
  const place = (who: Player): Place => {
    const now = scenes.reduce((from, [when, pair]) => between(from, pair[who], ease(frame, at(when) - 8, 38)), APART[who]);
    return { ...now, y: now.y + Math.sin(frame / 50 + (who === 'Leo' ? 0 : 2)) * 5 + gone * (who === 'Leo' ? 260 : -260) };
  };
  // El combate, en tres trozos: los dos en el mismo bando, el Lanzallamas de Leo y el Rayo Burbuja de Ana.
  const [flame, bubble] = [jump + (they - jump) * 0.28, jump + (they - jump) * 0.65];
  const won = they + (its - they) * 0.45;
  const malva = Math.max(0, MEET - (see - withLink) - 0.1);
  const reto = Math.max(0, SPOTTED - (start(24) - trainer) - 0.15);
  const logo = ease(frame, at(withLink), 24) - ease(frame, at(you) + 14, 20);
  return (
    <AbsoluteFill>
      <Backdrop glow={Math.max(joined, fight, badge)} />
      {(['Leo', 'Ana'] as const).map((who) => (
        <GameWindow key={who} who={who} place={place(who)} flash={Math.max(joined, fight, who === 'Ana' ? badge : 0)} opacity={1 - gone}>
          <Take name="reto" who={who} from={0} to={one} skip={0.3} />
          <Take name="olivo" who={who} from={one} to={withLink} skip={1} />
          <Take name="malva" who={who} from={withLink} to={trainer} skip={malva} />
          <Take name="reto" who={who} from={trainer} to={jump} skip={reto} />
          <Take name="combate" who={who} from={jump} to={flame} skip={0.9} />
          <Take name="combate" who={who} from={flame} to={bubble} skip={who === 'Leo' ? 26.3 : 26.6} />
          <Take name="combate" who={who} from={bubble} to={they} skip={42.4} />
          {who === 'Leo' && <Take name="falkner" who="Leo" from={they} to={won} skip={3.3} />}
          {who === 'Leo' && <Take name="falkner" who="Leo" from={won} to={end + 0.5} skip={26.6} />}
          {who === 'Ana' && <Take name="ficha-antes" who="Ana" from={they} to={its} />}
          {who === 'Ana' && <Take name="ficha-despues" who="Ana" from={its} to={end + 0.5} zoom={{ x: 92, y: 88, scale: 2.4 }} />}
        </GameWindow>
      ))}
      <Title to={one} lines={[{ text: 'Two *friends.*', tint: color.gold, from: 0 }, { text: 'Two *saves.*', tint: color.silver, from: saves }]} />
      <Title to={withLink} lines={[{ text: 'One Pokémon', from: one }, { text: '*world.*', tint: color.gold, from: start(6) }]} />
      <Title to={see - 0.15} lines={[{ text: 'You each play', from: you - 0.3 }, { text: 'your *own game.*', tint: color.gold, from: start(12) }]} />
      <Title to={trainer} lines={[{ text: 'See *each other*', tint: color.silver, from: see }, { text: 'on the map.', from: start(19) }]} />
      <Title to={jump} lines={[{ text: 'Your friend gets', from: trainer }, { text: '*challenged?*', tint: color.gold, from: start(24) }]} />
      <Title to={they} lines={[{ text: '*Jump in.*', tint: color.silver, from: jump }, { text: 'Fight side by side.', from: flame }]} />
      <Title to={its} lines={[{ text: 'They win', from: they }, { text: 'the *badge?*', tint: color.gold, from: start(31) }]} />
      <Title to={end} lines={[{ text: "It's *yours*", tint: color.silver, from: its }, { text: '*too.*', tint: color.silver, from: start(35) }]} />
      <div style={{ position: 'absolute', top: 968, left: 0, right: 0, display: 'flex', justifyContent: 'center', opacity: logo, transform: `scale(${0.8 + 0.2 * logo})` }}>
        <div style={{ padding: '26px 52px', borderRadius: 34, background: `${color.page}f2`, boxShadow: `0 0 0 4px ${color.panel}, 0 30px 80px #000c` }}><Logo size={104} /></div>
      </div>
      <Captions words={words} tint={{ friends: color.gold, saves: color.silver, world: color.gold, 'ss-link': color.gold, own: color.gold, game: color.gold, map: color.silver, friend: color.gold, Jump: color.silver, badge: color.gold, yours: color.silver }} />
      <EndCard from={end} />
    </AbsoluteFill>
  );
}
