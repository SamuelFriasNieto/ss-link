// PROTOTIPO (#544). Los mensajes del motor por un WebSocket: [u32 largo][JSON][binarios seguidos].
// Un MessagePort clona ArrayBuffers y arrays tipados; JSON no, así que van aparte y en el JSON queda una marca.
const VIEWS = { Uint8Array, Uint8ClampedArray, Int8Array, Uint16Array, Int16Array, Uint32Array, Int32Array, Float32Array, Float64Array };
type ViewName = keyof typeof VIEWS;

export function encode(message: unknown): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = [];
  const json = JSON.stringify(message, function (key, _value) {
    const value = this[key]; // el original: Buffer tiene toJSON
    if (value instanceof ArrayBuffer) {
      parts.push(new Uint8Array(value));
      return { $bin: 'ArrayBuffer', n: value.byteLength };
    }
    if (ArrayBuffer.isView(value)) {
      parts.push(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
      const name = value.constructor.name;
      return { $bin: name in VIEWS ? name : 'Uint8Array', n: value.byteLength };
    }
    if (value instanceof Map || value instanceof Set) throw new Error('Este mensaje no cabe en el protocolo del prototipo (Map o Set)');
    return value;
  });
  const head = new TextEncoder().encode(json);
  const out = new Uint8Array(4 + head.length + parts.reduce((n, p) => n + p.length, 0));
  new DataView(out.buffer).setUint32(0, head.length, true);
  out.set(head, 4);
  let at = 4 + head.length;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export function decode(data: ArrayBuffer): unknown {
  const size = new DataView(data).getUint32(0, true);
  let at = 4 + size;
  const fill = (v: unknown): unknown => {
    if (typeof v !== 'object' || v === null) return v;
    const mark = v as { $bin?: ViewName | 'ArrayBuffer'; n: number };
    if (mark.$bin) {
      let bytes = data.slice(at, at + mark.n);
      if (bytes.byteLength < mark.n) bytes = unlz4(new Uint8Array(bytes), mark.n);
      at += mark.n;
      return mark.$bin === 'ArrayBuffer' ? bytes : new VIEWS[mark.$bin](bytes);
    }
    for (const k of Object.keys(v)) (v as Record<string, unknown>)[k] = fill((v as Record<string, unknown>)[k]);
    return v;
  };
  return fill(JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, size))));
}

/** Un bloque LZ4, como lo deja lz4_flex. */
function unlz4(from: Uint8Array, size: number): ArrayBuffer {
  const out = new Uint8Array(size);
  let i = 0;
  let o = 0;
  const more = (n: number) => {
    if (n === 15) for (let b = 255; b === 255; n += b) b = from[i++];
    return n;
  };
  while (i < from.length) {
    const token = from[i++];
    const literal = more(token >> 4);
    out.set(from.subarray(i, i + literal), o);
    i += literal;
    o += literal;
    if (i >= from.length) break;
    const back = from[i] | (from[i + 1] << 8);
    i += 2;
    const length = more(token & 15) + 4;
    // Un color liso se copia de sí mismo, cada vez el doble.
    for (let done = 0; done < length;) {
      const n = Math.min(length - done, back + done);
      out.copyWithin(o + done, o - back, o - back + n);
      done += n;
    }
    o += length;
  }
  if (o !== size) throw new Error(`imagen de ${o} bytes, y no ${size}`);
  return out.buffer;
}
