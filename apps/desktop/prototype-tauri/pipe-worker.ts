// PROTOTIPO (#544). El WebSocket en su propio hilo: en el de la ventana, el pintado retrasa un refresco una de cada cien imágenes.
import { pipe } from './pipe';

self.onmessage = async (e: MessageEvent<string>) => {
  try {
    await pipe(e.data, e.ports[0]);
    self.postMessage(null);
  } catch (err) {
    self.postMessage(String(err));
  }
};
