import { expect, test, vi } from 'vitest';
import { Language } from '../../src/main/language';

function setup(saved: unknown, system: string[]) {
  const save = vi.fn();
  return { save, language: new Language({ saved, system: () => system, save }) };
}

test('sin elegir, el primer idioma del sistema que tenga la app', () => {
  expect(setup(undefined, ['es-ES', 'en-US']).language.state).toEqual({ choice: null, locale: 'es' });
  expect(setup(null, ['en-GB', 'es-ES']).language.locale).toBe('en');
  expect(setup(null, ['ca-ES', 'es-419']).language.locale).toBe('es');
  expect(setup(null, ['fr-CA', 'en-CA']).language.locale).toBe('fr');
});

test('con el sistema en portugués, el de Brasil, que es el que hay', () => {
  expect(setup(null, ['pt-BR', 'en-US']).language.locale).toBe('pt-BR');
  expect(setup(null, ['pt-PT']).language.locale).toBe('pt-BR');
  expect(setup('pt-BR', ['es-ES']).language.state).toEqual({ choice: 'pt-BR', locale: 'pt-BR' });
});

test('si el sistema no tiene ninguno de los de la app, inglés', () => {
  expect(setup(null, ['it-IT', 'de']).language.locale).toBe('en');
  expect(setup(null, []).language.locale).toBe('en');
});

test('lo elegido manda sobre el sistema, y se guarda', () => {
  expect(setup('en', ['es-ES']).language.state).toEqual({ choice: 'en', locale: 'en' });
  const { language, save } = setup(null, ['es-ES']);
  expect(language.choose('en')).toEqual({ choice: 'en', locale: 'en' });
  expect(save).toHaveBeenLastCalledWith('en');
  expect(language.locale).toBe('en');
  expect(language.choose(null)).toEqual({ choice: null, locale: 'es' });
  expect(save).toHaveBeenLastCalledWith(null);
});

test('algo que no es un idioma de la app cuenta como no haber elegido', () => {
  expect(setup('toString', ['es']).language.state).toEqual({ choice: null, locale: 'es' });
  const { language, save } = setup('en', ['es']);
  expect(language.choose('klingon').choice).toBeNull();
  expect(save).toHaveBeenLastCalledWith(null);
});

test('si no se puede guardar, vale para esta sesión', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { language, save } = setup(null, ['es']);
  save.mockImplementation(() => {
    throw Error('disco lleno');
  });
  expect(language.choose('en').locale).toBe('en');
  expect(error).toHaveBeenCalled();
  error.mockRestore();
});
