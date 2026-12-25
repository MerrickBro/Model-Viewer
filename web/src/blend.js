// --== BLEND FILE READER ==--
import { decompress } from "fzstd";

const TEXT = new TextDecoder();

// -= Unpack gzip and zstd saves =-
async function unpack(buf) {
  const b = new Uint8Array(buf);
  if (b[0] === 0x1f && b[1] === 0x8b) {
    const s = new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Response(s).arrayBuffer();
  }
  if (b[0] === 0x28 && b[1] === 0xb5 && b[2] === 0x2f && b[3] === 0xfd) {
    const out = decompress(b);
    return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
  }
  return buf;
}

// -= Open the file: header, blocks and struct layout =-
export class Blend {
  static async open(buf) { return new Blend(await unpack(buf)); }

  constructor(buf) {
    this.dv = new DataView(buf);
    this.u8 = new Uint8Array(buf);
    if (this.str(0, 7) !== "BLENDER") throw new Error("Not a Blender file");
    this.blocks = [];
    this.map = new Map();
    let p = 12, wide = false, owner = { own: new Map() };
    this.ptr = 8;
    this.le = true;
    if (this.u8[7] === 95 || this.u8[7] === 45) {
      this.ptr = this.u8[7] === 95 ? 4 : 8;
      this.le = this.u8[8] === 118;
      this.version = +this.str(9, 3);
    } else {
      p = +this.str(7, 2);
      wide = +this.str(10, 2) >= 1;
      this.version = +this.str(13, 4);
    }
    while (p < buf.byteLength) {
      const code = this.str(p, 4);
      let len, old, sdna, nr, data;
      if (wide) {
        sdna = this.i32(p + 4); old = this.dv.getBigUint64(p + 8, this.le);
        len = Number(this.dv.getBigInt64(p + 16, this.le)); nr = Number(this.dv.getBigInt64(p + 24, this.le));
        data = p + 32;
      } else {
        len = this.i32(p + 4); old = this.addr(p + 8);
        sdna = this.i32(p + 8 + this.ptr); nr = this.i32(p + 12 + this.ptr);
        data = p + 16 + this.ptr;
      }
      if (code === "ENDB") break;
      const blk = { code, len, old, sdna, nr, data };
      if (code !== "DATA") owner = { code, own: new Map() };
      blk.owner = owner;
      if (code === "DNA1") this.readDna(data);
      else { this.blocks.push(blk); if (old) (code === "DATA" ? owner.own : this.map).set(old, blk); }
      p = data + len;
    }
    if (!this.structs) throw new Error("Blender file is cut short");
  }

  str(p, n) {
    let e = p;
    while (e < p + n && this.u8[e]) e++;
    return TEXT.decode(this.u8.subarray(p, e));
  }
  i32(p) { return this.dv.getInt32(p, this.le); }
  addr(p) { return this.ptr === 8 ? this.dv.getBigUint64(p, this.le) : BigInt(this.dv.getUint32(p, this.le)); }

  // -= Struct layout table =-
  readDna(p) {
    const base = p, u16 = q => this.dv.getUint16(q, this.le), list = n => {
      const out = [];
      for (let i = 0; i < n; i++) { let e = p; while (this.u8[e]) e++; out.push(TEXT.decode(this.u8.subarray(p, e))); p = e + 1; }
      return out;
    };
    const align = () => { p = base + ((p - base + 3) & ~3); };
    p += 8;
    const names = (p += 4, list(this.i32(p - 4))); align();
    const types = (p += 8, list(this.i32(p - 4))); align();
    p += 4;
    const sizes = types.map((_, i) => u16(p + i * 2)); p += types.length * 2; align();
    const n = this.i32(p + 4); p += 8;
    this.structs = [];
    this.byName = {};
    for (let i = 0; i < n; i++) {
      const s = { name: types[u16(p)], size: sizes[u16(p)], f: {} };
      let off = 0;
      const nf = u16(p + 2); p += 4;
      for (let j = 0; j < nf; j++, p += 4) {
        const raw = names[u16(p + 2)], type = types[u16(p)];
        const count = [...raw.matchAll(/\[(\d+)\]/g)].reduce((a, m) => a * +m[1], 1);
        const isPtr = raw[0] === "*" || raw[0] === "(";
        const each = isPtr ? this.ptr : sizes[u16(p)];
        s.f[raw.replace(/[*()]|\[\d+\]/g, "")] = { off, type, isPtr, count, each };
        off += each * count;
      }
      this.structs.push(s);
      this.byName[s.name] = s;
    }
  }

  // -= Typed view of a struct in the file =-
  view(p, struct, owner) { return p == null || !struct ? null : new View(this, p, struct, owner); }

  // -= Saved addresses repeat between data blocks, so look in the owner first =-
  find(old, owner) { return old ? owner?.own.get(old) || this.map.get(old) || null : null; }

  // -= Follow a saved pointer =-
  at(old, type, owner) {
    const b = this.find(old, owner);
    if (!b) return null;
    const s = (type && type !== "void" && type !== "ID" && this.byName[type]) || this.structs[b.sdna];
    return this.view(b.data, s, b.owner);
  }

  all(code) {
    return this.blocks.filter(b => b.code === code).map(b => this.view(b.data, this.structs[b.sdna], b.owner));
  }
}

const READ = {
  float: "getFloat32", double: "getFloat64", int: "getInt32", short: "getInt16", ushort: "getUint16",
  char: "getInt8", uchar: "getUint8", int8_t: "getInt8", uint8_t: "getUint8", int64_t: "getBigInt64", uint64_t: "getBigUint64",
};

class View {
  constructor(b, p, s, owner) { this.b = b; this.p = p; this.s = s; this.owner = owner; }
  has(k) { return k in this.s.f; }

  // -= Read a field: number, array, string, struct or pointer target =-
  get(k) {
    const f = this.s.f[k];
    if (!f) return undefined;
    const p = this.p + f.off, b = this.b;
    if (f.isPtr) return f.count === 1 ? b.at(b.addr(p), f.type, this.owner) : Array.from({ length: f.count }, (_, i) => b.at(b.addr(p + i * b.ptr), f.type, this.owner));
    if (f.type === "char" && f.count > 1) return b.str(p, f.count);
    const r = READ[f.type];
    if (!r) return b.view(p, b.byName[f.type], this.owner);
    if (f.count === 1) return Number(b.dv[r](p, b.le));
    return Array.from({ length: f.count }, (_, i) => Number(b.dv[r](p + i * f.each, b.le)));
  }

  // -= Raw block behind a pointer =-
  raw(k) {
    const f = this.s.f[k];
    return f ? this.b.find(this.b.addr(this.p + f.off), this.owner) : null;
  }

  // -= Walk a linked list =-
  list(k) {
    const out = [];
    let v = this.get(k)?.get("first");
    while (v && out.length < 1e5) { out.push(v); v = v.get("next"); }
    return out;
  }
  get name() { return this.get("id")?.get("name")?.slice(2) ?? this.get("name"); }
}
