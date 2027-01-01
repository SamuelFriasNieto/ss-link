/** Imágenes que pueden esperar. Más solo serían retraso. */
const MAX_WAITING = 2;

/**
 * Las imágenes del juego esperan aquí al refresco de la pantalla, y sale una en cada uno. Si una llega tarde se repite la
 * anterior, pero la siguiente no la pisa: espera su turno. Desde entonces hay siempre una de reserva y otro retraso igual
 * ya no se nota. Pintándolas según llegan, cada retraso se vería como una parada y un salto (ADR 0023).
 *
 * Las repetidas llegan sin imagen y también esperan su turno: en un juego a 30 por segundo lo son la mitad, y sin ellas la
 * reserva se gastaría en cada hueco.
 */
export class FrameQueue<F> {
  /** Null: la misma que la anterior. */
  private waiting: (F | null)[] = [];

  /** `onSkip`: algo que no se va a pintar, una imagen de más o (null) una repetida. */
  constructor(private readonly onSkip: (frame: F | null) => void) {}

  push(frame: F): void {
    this.add(frame);
  }

  repeat(): void {
    this.add(null);
  }

  /** La que toca en este refresco; null si hay que dejar la anterior. */
  next(): F | null {
    const frame = this.waiting.shift();
    if (frame === null) this.onSkip(null);
    return frame ?? null;
  }

  private add(frame: F | null): void {
    this.waiting.push(frame);
    // Sobra la más antigua; pero si la siguiente la repite, sobra la repetida, o la imagen no llegaría a verse.
    while (this.waiting.length > MAX_WAITING) this.onSkip(this.waiting.splice(this.waiting[1] === null ? 1 : 0, 1)[0]!);
  }
}
