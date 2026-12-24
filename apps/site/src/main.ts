// Lo que la página hace además de leerse. El <head> ya ha decidido el botón que toca y si se mueve (la clase `live`); si esto no
// llega al final, el propio <head> la deja quieta.
import { setUpDownload } from './download';
import { startLive } from './live';
import { setUpThemes } from './themes';

const root = document.documentElement;
const live = root.classList.contains('live');

setUpThemes(!live);
setUpDownload();

const bar = document.querySelector<HTMLElement>('.bar')!;
const onScroll = () => bar.classList.toggle('scrolled', scrollY > 24);
addEventListener('scroll', onScroll, { passive: true });
onScroll();

if (live) startLive();
root.dataset.started = '';
