import { AbsoluteFill, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import type { Player } from '../theme.ts';
import { at, ease, mix } from '../words.ts';

const FADE = 10;

/** Acercarse a un punto de la pantalla (en píxeles de la consola): `scale` aumentos, desde que empieza el trozo. */
export interface Zoom { readonly x: number; readonly y: number; readonly scale: number }

function Clip({ src, skip, fade, zoom }: { src: string; skip: number; fade: boolean; zoom?: Zoom }) {
  const frame = useCurrentFrame();
  const near = zoom ? mix(1, zoom.scale, ease(frame, 4, 50)) : 1;
  const opacity = fade ? interpolate(frame, [0, FADE], [0, 1], { extrapolateRight: 'clamp' }) : 1;
  return (
    <AbsoluteFill style={{ opacity }}>
      <OffthreadVideo muted src={src} trimBefore={skip} style={{ position: 'absolute', width: '100%', top: '50%', transform: `translateY(-50%) scale(${near})`, transformOrigin: zoom && `${(zoom.x / 256) * 100}% ${(zoom.y / 192) * 100}%` }} />
    </AbsoluteFill>
  );
}

/** Un trozo de una toma (`public/takes/<name>-<who>.mp4`): entre los segundos `from` y `to` del vídeo, desde el segundo `skip` de la toma. */
export function Take({ name, who, from, to, skip = 0, zoom }: { name: string; who: Player; from: number; to: number; skip?: number; zoom?: Zoom }) {
  return (
    <Sequence from={at(from)} durationInFrames={at(to) - at(from) + FADE} layout="none">
      <Clip src={staticFile(`takes/${name}-${who}.mp4`)} skip={at(skip)} fade={from > 0} zoom={zoom} />
    </Sequence>
  );
}
