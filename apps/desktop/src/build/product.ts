// Quién es la app instalada (ADR 0016). Lo usan el empaquetado (lo carga Node: no puede importar nada) y el proceso
// principal, que lo recibe al compilar.

export interface Product {
  /** Nombre del paquete para Squirrel y de su carpeta en %LOCALAPPDATA%. */
  readonly id: string;
  /** Nombre visible, del ejecutable y de la carpeta de datos en %APPDATA%. */
  readonly name: string;
  /** Quién es para macOS (ADR 0081): con otro, la tomaría por otra app. */
  readonly bundleId: string;
  readonly repoUrl: string;
  /** De dónde bajan las versiones nuevas (la carpeta que contiene el archivo RELEASES). */
  readonly feedUrl: string;
}

const REPO = 'https://github.com/SamuelFriasNieto/ss-link';

/** No cambies `id`, `name` ni `feedUrl`: las apps ya instaladas dejarían de actualizarse (y de encontrar sus partidas). */
export const PRODUCT: Product = {
  id: 'sslink',
  name: 'ss-link',
  bundleId: 'io.github.samuelfriasnieto.sslink',
  repoUrl: REPO,
  feedUrl: `${REPO}/releases/latest/download`, // GitHub lleva a la última versión publicada; los borradores no cuentan
};

/** Para probar la instalación y las actualizaciones sin tocar la app ni las partidas de verdad. */
export const TEST_PRODUCT: Product = {
  id: 'sslinkprueba',
  name: 'ss-link-prueba',
  bundleId: 'io.github.samuelfriasnieto.sslinkprueba',
  repoUrl: REPO,
  feedUrl: 'http://127.0.0.1:8799',
};
