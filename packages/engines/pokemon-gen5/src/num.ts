/** Solo hexadecimal (`0x…`), y nunca cero: los datos llevan direcciones y desplazamientos como texto. */
export function hex(value: string, where: string): number {
  const n = /^0x[0-9a-f]+$/i.test(value) ? Number(value) : 0;
  if (!Number.isSafeInteger(n) || n === 0) throw new Error(`Datos del juego: valor inválido en ${where}: ${JSON.stringify(value)}`);
  return n;
}
