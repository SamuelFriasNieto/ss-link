export function screens() {
  const code = new Uint8Array(0x400);
  const put = (at: number, hex: string) =>
    code.set(
      Uint8Array.from(hex.match(/../g)!, (h) => parseInt(h, 16)),
      at,
    );
  put(0x10, 'e06a0421014207d0424962581021114202d18021084203d000f6defb002038bd');
  put(0x80, 'e06a0421014207d04a4962581021114202d18021084203d000f624fb0020f8bd');
  put(0x100, '38680421014208d0632189007a581021114202d18021084202d003b00020f0bdfdf51ff9');
  put(0x14c, '7869052840d800187844c08800040014874474000a002e00520074005200');
  put(0x1d4, '39680820084230d000243d1c201c');
  return { base: 0x02240000, code };
}
/** El de Diamante (#275): los tres estados salen sin cerrar nada, y el del récord empieza cargando otro trozo. */
export function diamondScreens() {
  const code = new Uint8Array(0x400);
  const put = (at: number, hex: string) =>
    code.set(
      Uint8Array.from(hex.match(/../g)!, (h) => parseInt(h, 16)),
      at,
    );
  put(0x10, 'e16a0420084202d08020084201d0002070bd');
  put(0x80, 'e16a0420084202d08020084201d00020f8bd');
  put(0x100, '39680420084202d08020084202d004b00020f8bd6a480221');
  put(0x138, '7869052840d800187844c08800040014874474000a002e00520074005200');
  put(0x1c0, '39680820084230d000243d1c201c');
  return { base: 0x0222f000, code };
}
