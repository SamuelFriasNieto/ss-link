// Los botones de descargar. Son enlaces normales al instalador y en Windows se dejan hacer, con la ayuda «Mientras se descarga»
// delante. En lo demás no sirve de nada bajarlo: mandan la dirección de la web al PC.

export function setUpDownload(nav: Navigator = navigator): void {
  const help = document.querySelector<HTMLDialogElement>('#help')!;
  const toast = document.querySelector<HTMLElement>('#toast')!;
  const site = document.querySelector<HTMLLinkElement>('link[rel=canonical]')!.href;
  const forWindows = () => document.documentElement.dataset.system !== 'other';

  const say = (text: string) => {
    toast.textContent = text;
    toast.classList.add('on');
    setTimeout(() => toast.classList.remove('on'), 2600);
  };

  const sendToPc = async () => {
    if (nav.share) {
      try {
        return await nav.share({ title: 'ss-link', text: 'Pokémon de DS con amigos, por internet. Para el PC.', url: site });
      } catch (e) {
        if ((e as Error).name === 'AbortError') return; // ha cerrado el menú sin elegir nada
      }
    }
    try {
      await nav.clipboard.writeText(site);
      say('Enlace copiado. Ábrelo en el PC.');
    } catch {
      say(`Abre ${new URL(site).host} en el PC.`);
    }
  };

  const main = document.querySelectorAll<HTMLAnchorElement>('a[data-download]');
  const installer = main[0].href;
  for (const link of document.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    if (link.href !== installer) continue;
    link.addEventListener('click', (e) => {
      if (forWindows() || !link.hasAttribute('data-download')) return help.showModal();
      e.preventDefault();
      void sendToPc();
    });
  }
  help.addEventListener('click', (e) => {
    if (e.target === help) help.close(); // el fondo, fuera del cuadro
  });
}
