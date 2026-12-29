import { Composition } from 'remotion';
import { FPS, HEIGHT, WIDTH } from './theme.ts';
import { INTRO_SECONDS, Intro } from './videos/intro.tsx';
import { XY_SECONDS, XyCoop } from './videos/xy-coop.tsx';
import { at } from './words.ts';

/** Los vídeos que hay: uno por cada archivo de `videos/`. */
export function Root() {
  const size = { fps: FPS, width: WIDTH, height: HEIGHT };
  return (
    <>
      <Composition id="intro" component={Intro} {...size} durationInFrames={at(INTRO_SECONDS)} />
      <Composition id="xy-coop" component={XyCoop} {...size} durationInFrames={at(XY_SECONDS)} />
    </>
  );
}
