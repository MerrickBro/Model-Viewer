// --== SOURCE GAMES EXPANSION ==--
import * as THREE from "three";

const { plain } = window.viewerKit;
const text = b => new TextDecoder().decode(b);
const path = s => s.replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\//, "").toLowerCase();

// -= Little-endian numbers and strings at any address =-
function reader(buf) {
  const v = new DataView(buf), b = new Uint8Array(buf);
  return { size: buf.byteLength, b, i32: o => v.getInt32(o, true), u16: o => v.getUint16(o, true), f32: o => v.getFloat32(o, true), u8: o => b[o], str: o => { let e = o; while (b[e]) e++; return text(b.subarray(o, e)); } };
}

// --== MODEL FILES ==--
// -= MDL: materials, folders, body parts =-
function readMdl(buf) {
  const r = reader(buf), I = r.i32, many = (n, at, step, f) => Array.from({ length: n }, (_, i) => f(at + i * step));
  const tag = r.size > 8 ? text(r.b.subarray(0, 4)) : "", version = r.size > 8 ? I(4) : 0;
  if (tag === "IDPO" || tag === "IDST" && version < 20) throw new Error("it is from an older engine, only Source models are supported");
  if (tag !== "IDST") throw new Error("it is not a valid Source model");
  if (version < 44 || version > 49) throw new Error(`Source model version ${version} is not supported`);
  const names = many(I(204), I(208), 64, o => r.str(o + I(o))), dirs = many(I(212), I(216), 4, o => r.str(I(o))), skin = many(I(220), I(228), 2, r.u16);
  const parts = many(I(232), I(236), 16, o => ({
    name: r.str(o + I(o)),
    models: many(I(o + 4), o + I(o + 12), 148, m => ({ name: r.str(m), base: I(m + 84) / 48, meshes: many(I(m + 72), m + I(m + 76), 116, k => ({ mat: skin[I(k)] ?? I(k), base: I(k + 12) })) })),
  }));
  return { names, dirs, parts, sum: I(8) };
}

// -= VVD: vertices of the finest detail level, put back in order =-
function readVvd(buf) {
  const r = reader(buf), I = r.i32;
  if (r.size < 64 || text(r.b.subarray(0, 4)) !== "IDSV") throw new Error("its VVD file is damaged");
  const order = [], pos = [], nor = [], uv = [], at = I(56);
  for (let i = 0; i < I(48); i++) { const f = I(52) + i * 12; for (let k = 0; k < I(f + 8); k++) order.push(I(f + 4) + k); }
  if (!I(48)) for (let i = 0; i < I(16); i++) order.push(i);
  for (const i of order) {
    const o = at + i * 48;
    pos.push(r.f32(o + 16), r.f32(o + 20), r.f32(o + 24));
    nor.push(r.f32(o + 28), r.f32(o + 32), r.f32(o + 36));
    uv.push(r.f32(o + 40), r.f32(o + 44));
  }
  return { pos, nor, uv, count: order.length };
}

// -= VTX: triangles per mesh; newer games have 8 more bytes per group =-
function readVtx(buf, mdl, verts, extra) {
  const r = reader(buf), I = r.i32, bad = () => { throw new Error("its VTX file does not match it"); };
  if (I(0) !== 7 || I(28) !== mdl.parts.length) bad();
  return mdl.parts.map((part, p) => {
    const bp = I(32) + p * 8;
    if (I(bp) !== part.models.length) bad();
    return part.models.map((model, m) => {
      const mo = bp + I(bp + 4) + m * 8, lod = mo + I(mo + 4);
      if (!model.meshes.length) return [];
      if (I(lod) !== model.meshes.length) bad();
      return model.meshes.map((mesh, k) => {
        const me = lod + I(lod + 4) + k * 9, out = [];
        for (let g = 0; g < I(me); g++) {
          const s = me + I(me + 4) + g * (25 + extra), nv = I(s), ni = I(s + 8), ns = I(s + 16);
          if (nv < 0 || ni < 0 || ns < 0 || s + I(s + 12) + ni * 2 > r.size) bad();
          const at = i => {
            const v = r.u16(s + I(s + 12) + i * 2), id = model.base + mesh.base + r.u16(s + I(s + 4) + v * 9 + 4);
            if (v >= nv || id >= verts) bad();
            return id;
          };
          let used = 0;
          for (let t = 0; t < ns; t++) {
            const h = s + I(s + 20) + t * (27 + extra), n = I(h), from = I(h + 4);
            used += n;
            if (from < 0 || from + n > ni) bad();
            if (r.u8(h + 18) & 2) for (let i = 0; i + 2 < n; i++) out.push(at(from + i + (i & 1)), at(from + i + 1 - (i & 1)), at(from + i + 2));
            else for (let i = 0; i < n; i++) out.push(at(from + i));
          }
          if (used !== ni) bad();
        }
        return out;
      });
    });
  });
}

// --== MATERIALS ==--
// -= Name and value pairs of a VMT, patches included =-
async function readVmt(files, name, depth = 0) {
  const b = await files.side(name);
  if (!b) return null;
  const src = text(new Uint8Array(b)).replace(/\/\/[^\n]*/g, ""), out = {};
  for (const m of src.matchAll(/^[ \t{]*"?([$\w%]+)"?[ \t]+(?:"([^"\n]*)"|([^\s"{}]+))/gm)) out[m[1].toLowerCase()] ??= m[2] ?? m[3];
  return out.include && depth < 4 ? { ...await readVmt(files, path(out.include), depth + 1), ...out } : out;
}

// -= VTF picture: packed kinds go to the graphics card as they are =-
const FORMATS = {
  0: [4, [0, 1, 2, 3]], 1: [4, [3, 2, 1, 0]], 2: [3, [0, 1, 2]], 3: [3, [2, 1, 0]], 5: [1, [0, 0, 0]], 6: [2, [0, 0, 0, 1]], 9: [3, [0, 1, 2]], 10: [3, [2, 1, 0]], 11: [4, [3, 0, 1, 2]], 12: [4, [2, 1, 0, 3]], 16: [4, [2, 1, 0]],
  13: [8], 14: [16], 15: [16], 20: [8], 4: [2], 17: [2], 18: [2], 19: [2], 21: [2],
};
const SHORT = { 4: [[0, 5], [5, 6], [11, 5]], 17: [[11, 5], [5, 6], [0, 5]], 18: [[10, 5], [5, 5], [0, 5]], 19: [[8, 4], [4, 4], [0, 4], [12, 4]], 21: [[10, 5], [5, 5], [0, 5], [15, 1]] };
const PACKED = { 13: THREE.RGB_S3TC_DXT1_Format, 14: THREE.RGBA_S3TC_DXT3_Format, 15: THREE.RGBA_S3TC_DXT5_Format, 20: THREE.RGBA_S3TC_DXT1_Format };
function readVtf(buf, srgb) {
  const r = reader(buf);
  if (r.size < 64 || text(r.b.subarray(0, 4)) !== "VTF\0") return null;
  const w = r.u16(16), h = r.u16(18), kind = r.i32(52), mips = r.u8(56), small = r.i32(57), f = FORMATS[kind];
  if (!f || !w || !h) return null;
  const packed = PACKED[kind], bytes = (k, x, y) => PACKED[k] ? Math.ceil(x / 4) * Math.ceil(y / 4) * FORMATS[k][0] : x * y * FORMATS[k][0];
  let at = r.i32(12) + (FORMATS[small] && r.u8(61) ? bytes(small, r.u8(61), r.u8(62)) : 0);
  if (r.i32(8) >= 3) for (let i = 0; i < r.i32(68); i++) if (r.b[80 + i * 8] === 0x30) at = r.i32(84 + i * 8);
  const levels = [];
  for (let m = mips - 1; m >= 0; m--) {
    const x = Math.max(1, w >> m), y = Math.max(1, h >> m), n = bytes(kind, x, y);
    levels.unshift({ data: r.b.slice(at, at + n), width: x, height: y });
    at += n * Math.max(1, r.u16(24)) * (r.i32(20) & 0x4000 ? 6 : 1);
  }
  let t;
  if (packed) {
    t = new THREE.CompressedTexture(levels, w, h, r.i32(20) & 0x1000 && kind === 13 ? THREE.RGBA_S3TC_DXT1_Format : packed);
    t.minFilter = levels.length > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  } else {
    const [step, [a, b, c, d] = []] = f, src = levels[0].data, px = new Uint8Array(w * h * 4), bits = SHORT[kind];
    if (bits) for (let i = 0; i < w * h; i++) {
      const v = src[i * 2] | src[i * 2 + 1] << 8;
      px[i * 4 + 3] = 255;
      bits.forEach(([from, n], k) => { px[i * 4 + k] = (v >> from & (1 << n) - 1) * 255 / ((1 << n) - 1); });
    } else for (let i = 0, o = 0; o < px.length; i += step, o += 4) { px[o] = src[i + a]; px[o + 1] = src[i + b]; px[o + 2] = src[i + c]; px[o + 3] = d === undefined ? 255 : src[i + d]; }
    t = new THREE.DataTexture(px, w, h);
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
  }
  t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

// -= A material by name, tried in each folder the model lists =-
async function material(files, dirs, name) {
  const m = plain({ side: THREE.FrontSide });
  let v = null;
  for (const d of dirs.length ? dirs : [""]) if (v = await readVmt(files, path(`materials/${d}/${name}.vmt`))) break;
  m.name = name;
  if (!v) { files.missing.add(`${path(name).split("/").pop()}.vmt`); return m; }
  const picture = async (key, srgb) => {
    if (!v[key] || v[key].startsWith("_rt_") || v[key] === "env_cubemap") return null;
    const file = path(`materials/${v[key].replace(/\.vtf$/i, "")}.vtf`), b = await files.side(file), t = b && readVtf(b, srgb);
    if (!t) files.missing.add(file.split("/").pop());
    return t;
  };
  const on = key => +v[key] > 0;
  m.map = await picture("$basetexture", true);
  if (!on("$ssbump")) m.normalMap = await picture("$bumpmap", false);
  const tint = (v.$color2 || v.$color || "").match(/[\d.]+/g)?.map(Number);
  if (tint?.length === 3) { const k = /\{/.test(v.$color2 || v.$color) ? 255 : 1; m.color.setRGB(...tint.map(x => x / k), THREE.SRGBColorSpace); }
  if (on("$alphatest")) m.alphaTest = +v.$alphatestreference || 0.5;
  if (on("$translucent") || +v.$alpha < 1) { m.transparent = true; m.opacity = +v.$alpha || 1; m.depthWrite = false; }
  if (on("$additive")) { m.transparent = true; m.blending = THREE.AdditiveBlending; m.depthWrite = false; }
  if (on("$nocull")) m.side = THREE.DoubleSide;
  if (on("$selfillum") && m.map) { m.emissiveMap = m.map; m.emissive.set(0x404040); }
  return m;
}

// --== SCENE ==--
// -= One mesh with only its own vertices, faces turned to match its normals =-
function shape(v, list) {
  const own = new Map(), pos = [], nor = [], uv = [], index = [];
  for (const i of list) {
    if (!own.has(i)) {
      own.set(i, own.size);
      pos.push(v.pos[i * 3], v.pos[i * 3 + 1], v.pos[i * 3 + 2]); nor.push(v.nor[i * 3], v.nor[i * 3 + 1], v.nor[i * 3 + 2]); uv.push(v.uv[i * 2], v.uv[i * 2 + 1]);
    }
    index.push(own.get(i));
  }
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  let same = 0;
  for (let i = 0; i < index.length; i += 3) {
    a.fromArray(pos, index[i] * 3); b.fromArray(pos, index[i + 1] * 3).sub(a); c.fromArray(pos, index[i + 2] * 3).sub(a);
    same += Math.sign(b.cross(c).dot(n.fromArray(nor, index[i] * 3)));
  }
  if (same < 0) for (let i = 0; i < index.length; i += 3) [index[i], index[i + 2]] = [index[i + 2], index[i]];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

async function mdl(buf, f, files) {
  const head = readMdl(buf), stem = f.path.replace(/\.mdl$/i, "");
  const first = async list => { for (const x of list) { const b = await files.side(stem + x); if (b) return b; } };
  const vvd = await first([".vvd"]), vtx = await first([".dx90.vtx", ".dx80.vtx", ".sw.vtx", ".vtx"]), name = f.name.replace(/\.mdl$/i, "");
  if (!vvd || !vtx) throw new Error(`it needs ${name}${vvd ? ".dx90.vtx" : ".vvd"} beside it`);
  const v = readVvd(vvd);
  let faces;
  try { faces = readVtx(vtx, head, v.count, 0); } catch { faces = readVtx(vtx, head, v.count, 8); }
  const mats = await Promise.all(head.names.map(n => material(files, head.dirs, n))), root = new THREE.Group();
  head.parts.forEach((part, p) => part.models.forEach((model, m) => model.meshes.forEach((mesh, k) => {
    if (!faces[p][m][k].length) return;
    const o = new THREE.Mesh(shape(v, faces[p][m][k]), mats[mesh.mat] || plain());
    o.name = `${model.name.replace(/\.\w+$/, "") || part.name} ${head.names[mesh.mat] || ""}`.trim();
    o.visible = m === 0 || !part.models[0].meshes.length && m === 1;
    root.add(o);
  })));
  return { root, notes: [] };
}
window.viewerKit.add("source", { mdl });
