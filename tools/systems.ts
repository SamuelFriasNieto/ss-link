// Lo que conocen las herramientas: lo de la app y además la GBA, con su motor, que la app publicada todavía no ofrece (#486).
// Cuando la ofrezca, este archivo sobra.
import { pluginsFor } from '../apps/desktop/src/plugins';

export const plugins = pluginsFor({ release: false });
export const { systems } = plugins;
