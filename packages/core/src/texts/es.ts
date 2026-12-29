export const es = {
  noPlugin: 'No se puede en este juego',
  needsPort: (port: string) => `Necesita ${port}, que no existe en esta plataforma`,
  failedToStart: (why: string) => `Error al activarse: ${why}`,
  noMessage: 'error sin mensaje',
};

export type Texts = typeof es;
