import type { Texts } from './es';

export const ptBR: Texts = {
  cannotLoad: (rom) => `O emulador não conseguiu carregar a ROM: ${rom}. O arquivo pode estar incompleto ou danificado.`,
  noVulkan: 'Este PC não consegue rodar jogos de 3DS: eles precisam de uma placa de vídeo com Vulkan 1.1. Se a sua tiver, atualize o driver e tente novamente.',
  noMoltenVk:
    'O emulador de 3DS não conseguiu exibir o jogo neste Mac: uma parte do emulador está faltando ou não iniciou. Compile o ss-link de novo e, se continuar acontecendo, nos avise.',
  encrypted: 'O emulador vê esta ROM como criptografada e não consegue abri-la. Você precisa de uma cópia descriptografada do seu cartucho.',
  oldCpu: 'Este PC não consegue rodar jogos de 3DS: eles precisam de um processador com SSE4.2.',
  blocked: (dll) =>
    `O Windows não deixou o ss-link abrir o emulador (${dll}). Como ele ainda não é assinado, costuma ser o Controle Inteligente de Aplicativos (em inglês, Smart App Control) ou um antivírus. ` +
    'Veja na Segurança do Windows, em “Controle de aplicativos e do navegador”. Antes de desativar qualquer coisa, leia o que o Windows diz: em algumas versões não é possível ativar de novo. Se não for isso, instale o ss-link de novo.',
  blockedMac: (dll) => `O ss-link não conseguiu abrir o emulador (${dll}). Compile o ss-link de novo e, se continuar acontecendo, nos avise.`,
};
