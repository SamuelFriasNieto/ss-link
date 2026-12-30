export const es = {
  cannotLoad: (rom: string) => `El núcleo no pudo cargar la ROM: ${rom}. Puede que el archivo esté incompleto o dañado.`,
  noVulkan:
    'Este equipo no puede con los juegos de 3DS: hace falta una tarjeta gráfica con Vulkan 1.1. Si la tuya lo tiene, actualiza su controlador y vuelve a probar.',
  encrypted: 'El emulador ve esta ROM como cifrada y no puede abrirla. Hace falta una copia descifrada de tu cartucho.',
  oldCpu: 'Este equipo no puede con los juegos de 3DS: hace falta un procesador con SSE4.2.',
  blocked: (dll: string) =>
    `Windows no ha dejado abrir el emulador (${dll}). Como aún no va firmado, suele ser el Control inteligente de aplicaciones (en inglés, Smart App Control) o un antivirus. ` +
    'Míralo en Seguridad de Windows, en «Control de aplicaciones y navegador». Antes de desactivar nada, lee lo que dice Windows: en algunas versiones no se puede volver a activar. Si no es eso, instala ss-link otra vez.',
};

export type Texts = typeof es;
