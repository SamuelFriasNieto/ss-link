// El icono de la app en un Mac: el de Windows sobre el cuadrado de esquinas redondas que lleva allí (ADR 0081). Se dibuja al
// empaquetar, con lo que trae el sistema, y así no hay que versionar otro binario. Lo carga scripts/installer-macos.mjs con Node:
// no puede importar nada de la app.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

/** Para `osascript`, que en JavaScript llega a las funciones de dibujo de macOS. Las medidas son las de la plantilla de Apple. */
const DRAW = `
ObjC.import('AppKit');
const color = (red, green, blue, alpha) => $.NSColor.colorWithDeviceRedGreenBlueAlpha(red / 255, green / 255, blue / 255, alpha);
function run([from, to]) {
  const candy = $.NSImage.alloc.initWithContentsOfFile(from);
  if (candy.isNil()) throw new Error('cannot read ' + from);
  const image = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(
    null, 1024, 1024, 8, 4, true, false, $.NSDeviceRGBColorSpace, 0, 0);
  const context = $.NSGraphicsContext.graphicsContextWithBitmapImageRep(image);
  context.imageInterpolation = $.NSImageInterpolationHigh;
  $.NSGraphicsContext.setCurrentContext(context);
  const square = $.NSBezierPath.bezierPathWithRoundedRectXRadiusYRadius($.NSMakeRect(100, 100, 824, 824), 186, 186);
  const [dark, light] = [color(236, 181, 68, 1), color(249, 221, 148, 1)];
  const shadow = $.NSShadow.alloc.init;
  shadow.shadowColor = color(0, 0, 0, 0.35);
  shadow.shadowBlurRadius = 24;
  shadow.shadowOffset = $.NSMakeSize(0, -10);
  $.NSGraphicsContext.saveGraphicsState;
  shadow.set;
  dark.setFill;
  square.fill;
  $.NSGraphicsContext.restoreGraphicsState; // la sombra, solo la del cuadrado
  $.NSGradient.alloc.initWithStartingColorEndingColor(dark, light).drawInBezierPathAngle(square, 90);
  candy.drawInRectFromRectOperationFraction($.NSMakeRect(192, 192, 640, 640), $.NSZeroRect, $.NSCompositingOperationSourceOver, 1);
  const png = image.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $());
  if (!png.writeToFileAtomically(to, true)) throw new Error('cannot write ' + to);
}`;

/** Deja `icon.icns` en `folder`, con el dibujo de `from` y todos los tamaños que usa macOS, y devuelve su ruta. */
export function drawIcon(from: string, folder: string): string {
  const set = join(folder, 'icon.iconset');
  const icon = join(folder, 'icon.icns');
  mkdirSync(set);
  try {
    const biggest = join(set, 'icon_512x512@2x.png');
    execFileSync('osascript', ['-l', 'JavaScript', '-e', DRAW, from, biggest], { stdio: 'pipe' });
    const resize = (side: number, name: string) => execFileSync('sips', ['-z', `${side}`, `${side}`, biggest, '--out', join(set, name)], { stdio: 'pipe' });
    for (const side of [16, 32, 128, 256, 512]) {
      resize(side, `icon_${side}x${side}.png`);
      if (side < 512) resize(side * 2, `icon_${side}x${side}@2x.png`);
    }
    execFileSync('iconutil', ['-c', 'icns', '-o', icon, set], { stdio: 'pipe' });
  } finally {
    rmSync(set, { recursive: true, force: true });
  }
  return icon;
}
