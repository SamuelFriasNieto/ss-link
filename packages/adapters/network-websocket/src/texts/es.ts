export const es = {
  badCode: 'El código de sala no es válido: son 6 letras o números, sin O, 0, I, 1 ni L',
  badName: (max: number) => `El nombre no es válido: entre 1 y ${max} caracteres, sin caracteres invisibles (tampoco emojis compuestos)`,
};

export type Texts = typeof es;
