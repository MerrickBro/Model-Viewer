// --== ROBLOX DATA ==--
import * as THREE from "three";

const decoder = new TextDecoder();
export const text = b => decoder.decode(b);
export const name = o => text(o.p.name);

// -= CFrame position followed by the three rows of its rotation =-
export function matrix(f) {
  if (!f) return new THREE.Matrix4();
  return new THREE.Matrix4().set(f[3], f[4], f[5], f[0], f[6], f[7], f[8], f[1], f[9], f[10], f[11], f[2], 0, 0, 0, 1);
}

// -= Cursor over one chunk, with Roblox's byte-interleaved arrays =-
export class Cursor {
  constructor(b) { this.b = b; this.v = new DataView(b.buffer, b.byteOffset, b.byteLength); this.p = 0; }
  u8() { return this.v.getUint8(this.p++); }
  u32() { this.p += 4; return this.v.getUint32(this.p - 4, true); }
  f32() { this.p += 4; return this.v.getFloat32(this.p - 4, true); }
  f64() { this.p += 8; return this.v.getFloat64(this.p - 8, true); }
  bytes(n) { if (this.p + n > this.b.length) throw new Error("incomplete Roblox data"); this.p += n; return this.b.subarray(this.p - n, this.p); }
  str() { return this.bytes(this.u32()); }
  words(n) {
    if (this.p + 4 * n > this.b.length) throw new Error("incomplete Roblox array");
    const out = new Uint32Array(n), b = this.b, p = this.p;
    for (let i = 0; i < n; i++) out[i] = (b[p + i] << 24 | b[p + n + i] << 16 | b[p + 2 * n + i] << 8 | b[p + 3 * n + i]) >>> 0;
    this.p += 4 * n;
    return out;
  }
  ints(n) { return Int32Array.from(this.words(n), x => x >>> 1 ^ -(x & 1)); }
  floats(n) { const w = this.words(n); for (let i = 0; i < n; i++) w[i] = (w[i] >>> 1 | w[i] << 31) >>> 0; return new Float32Array(w.buffer); }
  refs(n) { const a = this.ints(n); for (let i = 1; i < n; i++) a[i] += a[i - 1]; return a; }
  vectors(n) { const x = this.floats(n), y = this.floats(n), z = this.floats(n); return Array.from(x, (v, i) => [v, y[i], z[i]]); }
}
