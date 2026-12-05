const encoder = new TextEncoder();
type Canonical = string | Canonical[] | { [key: string]: Canonical };

/** Compatibility checksum from the public Maiseat wire format; not a license key. */
export function md5(input: string): string {
  const bytes = encoder.encode(input);
  const size = Math.ceil((bytes.length + 9) / 64) * 64;
  const data = new Uint8Array(size);
  data.set(bytes); data[bytes.length] = 0x80;
  const view = new DataView(data.buffer);
  view.setUint32(size - 8, (bytes.length * 8) >>> 0, true);
  view.setUint32(size - 4, Math.floor(bytes.length / 0x20000000), true);
  const shifts = [[7, 12, 17, 22], [5, 9, 14, 20], [4, 11, 16, 23], [6, 10, 15, 21]];
  let a = 0x67452301, b = 0xefcdab89, c = 0x98badcfe, d = 0x10325476;
  for (let offset = 0; offset < size; offset += 64) {
    let aa = a, bb = b, cc = c, dd = d;
    for (let j = 0; j < 64; j++) {
      const group = Math.floor(j / 16);
      const f = group === 0 ? (bb & cc) | (~bb & dd) : group === 1 ? (bb & dd) | (cc & ~dd) : group === 2 ? bb ^ cc ^ dd : cc ^ (bb | ~dd);
      const index = group === 0 ? j : group === 1 ? (5 * j + 1) % 16 : group === 2 ? (3 * j + 5) % 16 : (7 * j) % 16;
      const shift = shifts[group]![j % 4]!;
      const x = (aa + f + Math.floor(Math.abs(Math.sin(j + 1)) * 0x100000000) + view.getUint32(offset + index * 4, true)) | 0;
      aa = dd; dd = cc; cc = bb; bb = (bb + ((x << shift) | (x >>> (32 - shift)))) >>> 0;
    }
    a = (a + aa) >>> 0; b = (b + bb) >>> 0; c = (c + cc) >>> 0; d = (d + dd) >>> 0;
  }
  const out = new DataView(new ArrayBuffer(16));
  [a, b, c, d].forEach((v, i) => out.setUint32(i * 4, v, true));
  return Array.from(new Uint8Array(out.buffer), v => v.toString(16).padStart(2, '0')).join('');
}
export function canonical(value: unknown): Canonical {
  if (value == null) return 'null';
  if (typeof value !== 'object') return String(value);
  if (Array.isArray(value)) return value.map(canonical);
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, v]) => [key, canonical(v)]));
}
export function signature(data: unknown, timestamp: number | string): string {
  const normalized = canonical(JSON.parse(JSON.stringify(data || {})));
  if (Array.isArray(normalized)) normalized.push(String(timestamp));
  else if (typeof normalized === 'object') normalized.epeius = String(timestamp);
  else return md5(JSON.stringify(String(normalized) + timestamp));
  return md5(JSON.stringify(normalized));
}
export async function encryptField(value: string, timestamp: string, site = 'pc'): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(16)), suffix = `${site}${timestamp}`;
  const password = await crypto.subtle.importKey('raw', encoder.encode(suffix), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: iv, iterations: 10_000, hash: 'SHA-256' }, password, 128);
  const key = await crypto.subtle.importKey('raw', bits, 'AES-CBC', false, ['encrypt']);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, key, encoder.encode(value + suffix)));
  const packed = new Uint8Array(16 + ciphertext.length);
  packed.set(iv); packed.set(ciphertext, 16);
  return btoa(Array.from(packed, b => String.fromCharCode(b)).join(''));
}
