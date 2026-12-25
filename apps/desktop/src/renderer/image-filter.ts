// Los filtros de imagen (Ajustes › Vídeo): cómo se amplía cada pantalla del juego. Solo cambian lo que se ve. El lienzo del
// juego se queda como está, porque de él salen el táctil y la captura de la portada; los que necesitan la tarjeta gráfica
// (WebGL) dibujan en otro que va encima (`GameView`). Si ella no puede, ese lienzo se esconde y se ve el del juego.
import type { ScreenArea } from '@ss-link/core';
import { scaled, scaleOf } from './screen';

/** `smooth` lo hace el navegador al ampliar el lienzo del juego (`style.css`); los demás son los de `SHADERS`. */
export type ImageFilter = 'smooth' | ShaderFilter;
export type ShaderFilter = 'xbrz' | 'lcd';

const VERTEX = `#version 300 es
void main() {
  // Un triángulo que tapa todo el lienzo.
  gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0);
}`;

/** Lo común: `at` es un píxel de la imagen, que puede tener `scale` por cada uno de la consola (ADR 0070) (fuera de la pantalla, el del borde), e `inGame()`, dónde cae este punto, con la y hacia abajo. */
const HEAD = `#version 300 es
precision highp float;
uniform highp sampler2D game;
uniform vec2 gameSize;
uniform vec2 shownSize;
uniform float scale;
out vec4 color;
vec3 at(vec2 p) { return texelFetch(game, ivec2(clamp(p, vec2(0.0), gameSize - 1.0)), 0).rgb; }
vec2 inGame() { return vec2(gl_FragCoord.x, shownSize.y - gl_FragCoord.y) * gameSize / shownSize; }
`;

/**
 * xBRZ, de Zenju (GPL-3.0), en su variante para cualquier tamaño, de Hyllian. En cada esquina de un píxel mira por dónde pasa
 * el borde entre colores y redibuja ese borde como una línea. Las cuatro esquinas son la misma cuenta, girada.
 */
const XBRZ = `${HEAD}
const float SAME = 30.0 / 255.0;
const float STEEP = 2.2;
const float DOMINANT = 3.6;
const mat2 TURN = mat2(0.0, 1.0, -1.0, 0.0); // de la esquina de abajo a la derecha a la de abajo a la izquierda

float dist(vec3 a, vec3 b) {
  const vec3 w = vec3(0.2627, 0.6780, 0.0593);
  vec3 d = a - b;
  float y = dot(d, w);
  return length(vec3(y, 0.5 / (1.0 - w.b) * (d.b - y), 0.5 / (1.0 - w.r) * (d.r - y)));
}
bool same(vec3 a, vec3 b) { return dist(a, b) < SAME; }

// Qué se hace en la esquina: 0, nada; 1, mezclar; 2, mezclar y el borde es claro.
//   . B C .
//   D E F f
//   G H I i
//   . h j .
int corner(vec2 e, mat2 r) {
  #define P(x, y) at(e + r * vec2(x, y))
  vec3 E = at(e), F = P(1, 0), H = P(0, 1), I = P(1, 1);
  if (E == F || E == H) return 0;
  float hf = dist(P(-1, 1), E) + dist(E, P(1, -1)) + dist(P(0, 2), I) + dist(I, P(2, 0)) + 4.0 * dist(H, F);
  float ei = dist(P(-1, 0), H) + dist(H, P(1, 2)) + dist(P(0, -1), F) + dist(F, P(2, 1)) + 4.0 * dist(E, I);
  return hf < ei ? (DOMINANT * hf < ei ? 2 : 1) : 0;
}

// Cuánto queda este punto al otro lado de la línea, con el borde suavizado en un píxel de los que se ven.
float beyond(vec2 pos, vec2 origin, vec2 direction, vec2 scale) {
  vec2 p = pos - origin;
  vec2 away = p - direction * (dot(p, direction) / dot(direction, direction));
  float side = sign(dot(p, vec2(-direction.y, direction.x)));
  return smoothstep(-sqrt(0.5), sqrt(0.5), side * length(away * scale));
}

void main() {
  vec2 p = inGame();
  vec2 e = floor(p);
  vec2 pos = p - e - 0.5;
  mat2 turns[4];
  turns[0] = mat2(1.0);
  for (int k = 1; k < 4; k++) turns[k] = TURN * turns[k - 1];
  int blend[4];
  for (int k = 0; k < 4; k++) blend[k] = corner(e, turns[k]);

  vec3 E = at(e);
  vec3 result = E;
  for (int k = 0; k < 4; k++) {
    if (blend[k] == 0) continue;
    mat2 r = turns[k];
    vec3 B = P(0, -1), C = P(1, -1), D = P(-1, 0), F = P(1, 0), G = P(-1, 1), H = P(0, 1), I = P(1, 1);
    bool line = blend[k] == 2 || !(
      (blend[(k + 3) % 4] != 0 && !same(E, G)) ||
      (blend[(k + 1) % 4] != 0 && !same(E, C)) ||
      (same(G, H) && same(H, I) && same(I, F) && same(F, C) && !same(E, I)));
    vec2 origin = vec2(0.0, sqrt(0.5));
    vec2 direction = vec2(1.0, -1.0);
    if (line) {
      float fg = dist(F, G), hc = dist(H, C);
      bool shallow = STEEP * fg <= hc && E != G && D != G;
      bool steep = STEEP * hc <= fg && E != C && B != C;
      origin.y = shallow ? 0.25 : 0.5;
      if (shallow) direction.x += 1.0;
      if (steep) direction.y -= 1.0;
    }
    vec3 other = dist(E, F) <= dist(E, H) ? F : H;
    result = mix(result, other, beyond(pos * r, origin, direction, abs(shownSize / gameSize * r)));
  }
  color = vec4(result, 1.0);
}`;

/**
 * La rejilla de una pantalla LCD: una raya algo más oscura entre píxel y píxel. Cuánta raya cae en cada punto se calcula, en
 * lugar de mirar si cae o no: así, con una ampliación que no es entera, todas salen iguales.
 */
const LCD = `${HEAD}
const float GAP = 0.25;  // lo que ocupa la raya, en píxeles de la consola
const float DARK = 0.35; // cuánto oscurece

vec2 gapUntil(vec2 x) { return floor(x) * GAP + max(fract(x) - (1.0 - GAP), 0.0); }

void main() {
  vec2 p = inGame();
  vec2 cell = p / scale; // la rejilla es la de la consola, también a más resolución
  vec2 dot_ = gameSize / shownSize / scale;
  vec2 gap = (gapUntil(cell + dot_ * 0.5) - gapUntil(cell - dot_ * 0.5)) / dot_;
  vec2 light = 1.0 - DARK * gap;
  color = vec4(at(floor(p)) * light.x * light.y, 1.0);
}`;

const SHADERS: Record<ShaderFilter, string> = { xbrz: XBRZ, lcd: LCD };

/** El filtro va en otro lienzo, encima del del juego. */
export const isShader = (f: ImageFilter | null): f is ShaderFilter => f !== null && Object.hasOwn(SHADERS, f);
export const isFilter = (v: unknown): v is ImageFilter => v === 'smooth' || (typeof v === 'string' && Object.hasOwn(SHADERS, v));

/** Sin tarjeta gráfica, el procesador haría de ella y el juego iría a tirones: en ese caso, mejor sin filtro. */
const OPTIONS: WebGLContextAttributes = { alpha: false, antialias: false, depth: false, failIfMajorPerformanceCaveat: true };
const open = (canvas: HTMLCanvasElement) => canvas.getContext('webgl2', OPTIONS);

/** Este equipo puede con los filtros de `SHADERS`. */
export function canFilter(): boolean {
  const gl = open(document.createElement('canvas'));
  gl?.getExtension('WEBGL_lose_context')?.loseContext?.(); // solo era para preguntar
  return gl !== null;
}

function compile(gl: WebGL2RenderingContext, source: string): WebGLProgram {
  const program = gl.createProgram();
  for (const [type, text] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, source],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader) ?? '');
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program) ?? '');
  return program;
}

const report = (why: unknown) => console.error('No se puede poner el filtro de imagen:', why);

/** Los filtros de un lienzo. */
class Painter {
  private readonly gl: WebGL2RenderingContext | null;
  private programs = new Map<ShaderFilter, WebGLProgram>();
  /** Los que no compilan: no se reintenta en cada fotograma. */
  private readonly failed = new Set<ShaderFilter>();

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.gl = open(canvas);
    if (!this.gl) report('no hay WebGL');
    // La tarjeta gráfica se puede reiniciar (al suspender el equipo, por ejemplo): se pierde todo y hay que volver a empezar.
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault(); // si no, no vuelve
      canvas.hidden = true;
    });
    canvas.addEventListener('webglcontextrestored', () => this.programs.clear());
  }

  paint(image: ImageData, area: ScreenArea, scale: number, filter: ShaderFilter): void {
    const { gl, canvas } = this;
    if (!gl || this.failed.has(filter) || gl.isContextLost()) return void (canvas.hidden = true);
    canvas.hidden = false; // antes de medirlo
    try {
      this.draw(gl, image, area, scale, filter);
    } catch (err) {
      this.failed.add(filter);
      canvas.hidden = true;
      report(err);
    }
  }

  private draw(gl: WebGL2RenderingContext, image: ImageData, { x, y, width, height }: ScreenArea, scale: number, filter: ShaderFilter): void {
    const { canvas } = this;
    const shown = [canvas.clientWidth, canvas.clientHeight].map((n) => Math.max(1, Math.round(n * window.devicePixelRatio)));
    if (canvas.width !== shown[0]) canvas.width = shown[0]; // ponerlo, aunque sea igual, borra el lienzo
    if (canvas.height !== shown[1]) canvas.height = shown[1];
    gl.viewport(0, 0, shown[0], shown[1]);

    let program = this.programs.get(filter);
    if (!program) {
      if (!this.programs.size) {
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); // el de fábrica pide versiones reducidas
      }
      this.programs.set(filter, (program = compile(gl, SHADERS[filter])));
    }
    gl.useProgram(program);
    gl.uniform2f(gl.getUniformLocation(program, 'gameSize'), width, height);
    gl.uniform2f(gl.getUniformLocation(program, 'shownSize'), shown[0], shown[1]);
    gl.uniform1f(gl.getUniformLocation(program, 'scale'), scale);
    // De la imagen completa, solo el trozo de esta pantalla.
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, image.width);
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, image.data);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

const painters = new WeakMap<HTMLCanvasElement, Painter>();

/** Pinta cada pantalla con su filtro, en los lienzos que van encima de los del juego. Los que aún no existen se dejan. */
export function paintFiltered(image: ImageData, screens: ScreenArea[], canvases: (HTMLCanvasElement | null)[], filter: ShaderFilter): void {
  const scale = scaleOf(image, screens);
  screens.forEach((s, i) => {
    const canvas = canvases[i];
    if (!canvas) return;
    let painter = painters.get(canvas);
    if (!painter) painters.set(canvas, (painter = new Painter(canvas)));
    painter.paint(image, scaled(s, scale), scale, filter);
  });
}
