/** Huella SHA-1 en hexadecimal. Usa Web Crypto, disponible igual en escritorio (Node/Electron) y en la web. */
export async function sha1Hex(data: Uint8Array): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-1', data as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
