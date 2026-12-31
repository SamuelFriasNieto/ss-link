import { globSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';

const ROOT = join(import.meta.dirname, '..');

/** Los textos de un archivo (lo que va entre comillas), cada uno sin lo que se calcula dentro: `${…}`. */
function written(source: string): string[] {
  const code = `${source.replaceAll('\\n', ' ')}\n`; // un salto escrito separa palabras; el del final cierra el último comentario
  const found: string[] = [];
  let at = 0;
  const text = (quote: string) => {
    let read = '';
    // Entre ' o " no pasa de su línea: así un apóstrofo suelto, como el de una expresión regular, no se lleva lo que sigue.
    while (at < code.length && code[at] !== quote && (quote === '`' || code[at] !== '\n')) {
      if (quote === '`' && code.startsWith('${', at)) {
        at += 2;
        outside('}');
      } else {
        if (code[at] === '\\') at++;
        read += code[at++];
      }
    }
    at++;
    found.push(read);
  };
  /** El código hasta `end`, con los textos que lleve. */
  const outside = (end: string) => {
    while (at < code.length && code[at] !== end) {
      const c = code[at++];
      if (c === '/' && code[at] === '/') at = code.indexOf('\n', at);
      else if (c === '/' && code[at] === '*') at = code.indexOf('*/', at) + 2;
      else if (c === '{') outside('}');
      else if ('\'"`'.includes(c)) text(c);
    }
    at++;
  };
  outside('');
  return found;
}

const files = globSync(['apps/desktop/src/texts/fr.ts', 'packages/core/src/texts/fr.ts', 'packages/*/*/src/texts/fr.ts'], { cwd: ROOT });
/** Los textos en francés con eso, salvo los que son los del inglés: quien no sepa francés puede dejarlos así (CONTRIBUTING.md). */
const wrong = (what: RegExp, french: string, english: string) => written(french).filter((text) => what.test(text) && !written(english).includes(text));
const read = (file: string, name: string) => readFileSync(join(ROOT, dirname(file), name), 'utf8');
const wrongIn = (file: string, what: RegExp) => wrong(what, read(file, 'fr.ts'), read(file, 'en.ts'));
const BAD_SPACE = / [:;!?%»]|« /;

test('lo que se calcula dentro de un texto y lo que dicen los comentarios no esconden lo que se escribe detrás', () => {
  expect(written("{ /* l'uno */ a: `uno ${f({ b: 'dos' })}`, // d'aquí\n c: `tres ${n} ?` }")).toEqual(['dos', 'uno ', 'tres  ?']);
  expect(written("const elision = /l'/;\na: 'l\\'uno\\ntu' // d'aquí")).toEqual(['/;', "l'uno tu"]);
});

test('un texto que se deja en inglés vale, aunque al quitarle lo que se calcula quede un espacio delante del signo', () => {
  const english = '{ title: `Play with ${name}?` }';
  expect(wrong(BAD_SPACE, english, english)).toEqual([]);
  expect(wrong(BAD_SPACE, '{ title: `Jouer avec ${name} ?` }', english)).toEqual(['Jouer avec  ?']);
});

// Con un espacio normal se ve igual, hasta que el signo se queda solo al principio de la línea de abajo (ADR 0075).
test.each(files)('los signos del francés llevan su espacio duro en %s', (file) => {
  expect(wrongIn(file, BAD_SPACE)).toEqual([]);
});

// Como casi todos los programas en francés. Con un «tu» suelto, la app parecería escrita por dos personas.
test.each(files)('en francés, al jugador se le habla de «vous» en %s', (file) => {
  expect(wrongIn(file, /(?<!\p{L})(?:t'|(?:tu|te|toi|ton|ta|tes|tien|tiens|tienne|tiennes)(?!\p{L}))/iu)).toEqual([]);
});
