// Los nombres de los casos (qué hace cada uno, al principio de `cli.ts`). Un nombre que no está aquí correría un combate
// corriente y saldría bien, así que se rechaza.
const CASES = [
  /^(ganar|perder|solo|subir|relevo|Hard|Harder)$/,
  /^uno(-caido(-b)?|-subido|-actuan)?$/,
  /^(reparto|tope)(-pareja)?$/,
  /^se-va-[ab](-\d+)?$/,
  /^sala(-corte(-\d+)?|-salvaje(-lejos|-repelente|-radar)?)?$/,
  /^sala-liga(-veterano|-espera|-desde-aqui|-fuera(-perder)?|-campeon(-otra)?)?$/,
  /^salvaje(-huir(-b)?|-perder|-bolsa|-caido|-guardar|-anular|-corte(-a)?|-capturar(-b|-segundo|-lleno)?)?$/,
  /^acompanante-(guarida|dragon|jubileo|segundo|ruta5|manantial)(-perder|-solo)?$/,
  /^liga(-perder|-solo|-corte|-veterano)?$/,
  /^solo-(hard|harder|niveles|normal|app)$/,
];

export const isCase = (name: string): boolean => CASES.some((known) => known.test(name));

/** En qué hueco del menú está uno del equipo: el que estaba en el campo sale el primero, y el primero, en el sitio de ese. */
export const menuPlace = (slot: number, onField: number): number => (slot === onField ? 0 : slot === 0 ? onField : slot);
