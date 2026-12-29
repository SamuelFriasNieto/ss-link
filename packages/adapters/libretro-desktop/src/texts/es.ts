export const es = {
  cannotLoad: (rom: string) => `El núcleo no pudo cargar la ROM: ${rom}`,
  noVulkan:
    'Este equipo no puede con los juegos de 3DS: hace falta una tarjeta gráfica con Vulkan 1.1. Si la tuya lo tiene, actualiza su controlador y vuelve a probar.',
};

export type Texts = typeof es;
