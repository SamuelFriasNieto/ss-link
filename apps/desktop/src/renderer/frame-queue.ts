/** Imágenes que pueden esperar. Más solo serían retraso. */
const MAX_WAITING = 2;
/**
 * En un móvil, una más: su procesador cambia de velocidad, y una de cada cien imágenes cuesta casi dos refrescos (#548). Con
 * dos en espera se repetiría más de una por segundo. Solo se nota si hace falta: la tercera no se junta hasta que hay un
 * retraso así, y desde entonces el juego se ve un refresco más tarde. El motor no manda más de tres sin confirmar.
 */
export const TOUCH_WAITING = 3;

/**
 * Las imágenes del juego esperan aquí al refresco de la pantalla, y sale una en cada uno. Si una llega tarde se repite la
 * anterior, pero la siguiente no la pisa: espera su turno. Desde entonces hay siempre una de reserva y otro retraso igual
 * ya no se nota. Pintándolas según llegan, cada retraso se vería como una parada y un salto (ADR 0023).
 */
export class FrameQueue<F> {
  private waiting: F[] = [];

  /** `onDrop`: una imagen que no se va a ver, porque se han juntado demasiadas. */
  constructor(
    private readonly onDrop: (frame: F) => void,
    private readonly most = MAX_WAITING,
  ) {}

  push(frame: F): void {
    this.waiting.push(frame);
    while (this.waiting.length > this.most) this.onDrop(this.waiting.shift()!);
  }

  /** La que toca en este refresco; null si hay que dejar la anterior. */
  next(): F | null {
    return this.waiting.shift() ?? null;
  }
}
