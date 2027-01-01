/** Imágenes que pueden esperar. Más solo serían retraso. */
const MAX_WAITING = 2;
/**
 * En un móvil, una más: su procesador cambia de velocidad, y una de cada cien imágenes cuesta casi dos refrescos (#548). Con
 * dos en espera se repetiría más de una por segundo. Solo se nota si hace falta: la tercera no se junta hasta que hay un
 * retraso así, y desde entonces el juego se ve un refresco más tarde. El motor no manda más de tres sin confirmar.
 */
export const TOUCH_WAITING = 3;

/** Lo que mide cada sitio de la cola: una imagen de un juego que dibuja 60 por segundo. */
const PLACE_MS = 1000 / 60;
/** Lo que se perdona al comparar tiempos: los refrescos no caen justo donde les tocaría. */
const SLACK_MS = 4;
/** Cuánto se acerca la hora prevista a la del refresco en el que sale: lo que dura una imagen no cuadra justo con ellos. */
const PULL = 0.1;
/** Imágenes seguidas a las que les ha sobrado espera para devolver la reserva: dos segundos en un juego de 30. */
const SPARE_IMAGES = 60;

/**
 * Las imágenes del juego esperan aquí al refresco de la pantalla, y sale una en cada uno. Si una llega tarde se repite la
 * anterior, pero la siguiente no la pisa: espera su turno. Desde entonces hay siempre una de reserva y otro retraso igual
 * ya no se nota. Pintándolas según llegan, cada retraso se vería como una parada y un salto (ADR 0023).
 *
 * Si no hay una para cada refresco (los juegos de 3DS dibujan 30 por segundo, y hay pantallas de 90 o 165), cada una sale
 * en el refresco más cercano a la hora que le toca. Si no, unas durarían un refresco y otras tres, y se vería a tirones
 * aunque no falte ninguna. La hora se cuenta desde la que le tocaba a la anterior, y no desde la que salió: a 90 Hz, todas
 * las de un juego de 60 esperarían dos refrescos, y sobraría una de cada cuatro.
 *
 * La reserva puede ser de más de un refresco y se nota en los controles: si lleva un rato sin hacer falta, se devuelve uno.
 */
export class FrameQueue<F> {
  private waiting: { frame: F; after: number; readyAt?: number }[] = [];
  /** La hora que le tocaba a la última que ha salido. */
  private due = -Infinity;
  private seenAt = -Infinity;
  /** Lo que dura un refresco: el más corto de los últimos, porque a veces se pierde alguno. */
  private period = PLACE_MS;
  /** Cuántas seguidas han esperado un refresco entero, o más, de sobra. */
  private spare = 0;

  /** `onDrop`: una imagen que no se va a ver, porque se han juntado demasiadas. */
  constructor(
    private readonly onDrop: (frame: F) => void,
    private readonly most = MAX_WAITING,
  ) {}

  /** `after`: cuánto va en el juego después de la anterior, en milisegundos. */
  push(frame: F, after = 0): void {
    this.waiting.push({ frame, after });
    while (this.waiting.length > this.most) this.onDrop(this.waiting.shift()!.frame);
  }

  /** La que toca en el refresco de la hora `at`; null si hay que dejar la anterior. */
  next(at = Infinity): F | null {
    const since = at - this.seenAt;
    this.seenAt = at;
    if (since > 0) this.period = Math.min(this.period * 1.01, Math.max(since, SLACK_MS));
    for (const w of this.waiting) w.readyAt ??= at;
    const first = this.waiting[0];
    if (!first) return null;
    const giveBack = this.spare >= SPARE_IMAGES && first.after > this.period * 1.25;
    const due = this.due + first.after - (giveBack ? this.period : 0);
    const early = at < due - this.period / 2;
    // Con más esperando de lo que cabe, se recupera: sería retraso.
    if (early && this.waiting.reduce((ms, w) => ms + w.after, 0) <= this.most * PLACE_MS + SLACK_MS) return null;
    this.spare = !giveBack && at - first.readyAt! >= PLACE_MS - SLACK_MS ? this.spare + 1 : 0;
    // Si ha salido a su hora, se sigue contando desde ella. Si no, desde ahora: lo que espere la siguiente es la reserva.
    const onTime = Math.abs(at - due) <= this.period / 2 + 1;
    this.due = onTime ? due + (at - due) * PULL : at;
    this.waiting.shift();
    return first.frame;
  }
}
