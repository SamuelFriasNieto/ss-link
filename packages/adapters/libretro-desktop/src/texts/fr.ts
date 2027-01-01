import type { Texts } from './es';

export const fr: Texts = {
  cannotLoad: (rom) => `L'émulateur n'a pas pu charger la ROM : ${rom}. Le fichier est peut-être incomplet ou endommagé.`,
  noVulkan:
    "Cet ordinateur ne peut pas faire tourner les jeux 3DS : il leur faut une carte graphique compatible Vulkan 1.1. Si la vôtre l'est, mettez à jour son pilote et réessayez.",
  encrypted: "L'émulateur voit cette ROM comme chiffrée et ne peut pas l'ouvrir. Il vous faut une copie déchiffrée de votre cartouche.",
  oldCpu: 'Cet ordinateur ne peut pas faire tourner les jeux 3DS : il leur faut un processeur compatible SSE4.2.',
  blocked: (dll) =>
    `Windows n'a pas laissé ss-link ouvrir l'émulateur (${dll}). Comme il n'est pas encore signé, c'est en général le Contrôle intelligent des applications (en anglais, Smart App Control) ou un antivirus. ` +
    'Regardez dans Sécurité Windows, sous « Contrôle des applications et du navigateur ». Avant de désactiver quoi que ce soit, lisez ce que dit Windows : sur certaines versions, il est impossible de le réactiver. Si le problème ne vient pas de là, réinstallez ss-link.',
};
