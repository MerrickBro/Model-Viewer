// --== ROBLOX EXPANSION ==--
import * as THREE from "three";
import { decompress } from "fzstd";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Cursor, matrix, name, text } from "../roblox/data.js";
import { animation } from "../roblox/animation.js";

const { plain } = window.viewerKit;
const PALETTE = new Map("1:f2f3f3 2:a1a5a2 3:f9e999 5:d7c59a 6:c2dab8 9:e8bac8 11:80bbdb 12:cb8442 18:cc8e69 21:c4281c 22:c470a0 23:0d69ac 24:f5cd30 25:624732 26:1b2a35 27:6d6e6c 28:287f47 29:a1c48c 36:f3cf9b 37:4b974b 38:a05f35 39:c1cade 40:ececec 41:cd544b 42:c1dff0 43:7bb6e8 44:f7f18d 45:b4d2e4 47:d9856c 48:84b68d 49:f8f184 50:ece8de 100:eec4b6 101:da867a 102:6e99ca 103:c7c1b7 104:6b327c 105:e29b40 106:da8541 107:008f9c 108:685c43 110:435493 111:bfb7b1 112:6874ac 113:e5adc8 115:c7d23c 116:55a5af 118:b7d7d5 119:a4bd47 120:d9e4a7 121:e7ac58 123:d36f4c 124:923978 125:eab892 126:a5a5cb 127:dcbc81 128:ae7a59 131:9ca3a8 133:d5733d 134:d8dd56 135:74869d 136:877c90 137:e09864 138:958a73 140:203a56 141:27462d 143:cfe2f7 145:7988a1 146:958ea3 147:938767 148:575857 149:161d32 150:abadac 151:789082 153:957977 154:7b2e2f 157:fff67b 158:e1a4c2 168:756c62 176:97695b 178:b48455 179:898788 180:d7a94b 190:f9d62e 191:e8ab2d 192:694028 193:cf6024 194:a3a2a5 195:4667a4 196:23478b 198:8e4285 199:635f62 200:828a5d 208:e5e4df 209:b08e44 210:709578 211:79b5b5 212:9fc3e9 213:6c81b7 216:904c2a 217:7c5c46 218:96709f 219:6b629b 220:a7a9ce 221:cd6298 222:e4adc8 223:dc9095 224:f0d5a0 225:ebb87f 226:fdea8d 232:7dbbdd 268:342b75 301:506d54 302:5b5d69 303:0010b0 304:2c651d 305:527cae 306:335882 307:102adc 308:3d1585 309:348e40 310:5b9a4c 311:9fa1ac 312:592259 313:1f801d 314:9fadc0 315:0989cf 316:7b007b 317:7c9c6b 318:8aab85 319:b9c4b1 320:cacbd1 321:a75e9b 322:7b2f7b 323:94be81 324:a8bd99 325:dfdfde 327:970000 328:b1e5a6 329:98c2db 330:ff98dc 331:ff5959 332:750000 333:efb838 334:f8d96d 335:e7e7ec 336:c7d4e4 337:ff9494 338:be6862 339:562424 340:f1e7c7 341:fef3bb 342:e0b2d0 343:d490bd 344:965555 345:8f4c2a 346:d3be96 347:e2dcbc 348:edeaea 349:e9dada 350:883e3e 351:bc9b5d 352:c7ac78 353:cabfa3 354:bbb3b2 355:6c584b 356:a0844f 357:958988 358:aba89e 359:af9483 360:966766 361:564236 362:7e683f 363:69665c 364:5a4c42 365:6a3909 1001:f8f8f8 1002:cdcdcd 1003:111111 1004:ff0000 1005:ffb000 1006:b480ff 1007:a34b4b 1008:c1be42 1009:ffff00 1010:0000ff 1011:002060 1012:2154b9 1013:04afec 1014:aa5500 1015:aa00aa 1016:ff66cc 1017:ffaf00 1018:12eed4 1019:00ffff 1020:00ff00 1021:3a7d15 1022:7f8e64 1023:8c5b9f 1024:afddff 1025:ffc9c9 1026:b1a7ff 1027:9ff3e9 1028:ccffcc 1029:ffffcc 1030:ffcc99 1031:6225d1 1032:ff00bf".split(" ").map(e => { const [n, c] = e.split(":"); return [+n, parseInt(c, 16)]; }));
const WANTED = new Set("name size cframe color3uint8 color brickcolor shape transparency material meshtype scale offset meshid initialsize usepartcolor meshdata meshdata2 texture vertexcolor textureid".split(" "));
const EXTRA = new Set("Keyframe.time Pose.weight Pose.easingstyle NumberPose.value NumberPose.weight AnimationRigData.pretransform AnimationRigData.posttransform FloatCurve.valuesandtimes EulerRotationCurve.rotationorder HiddenSurfaceRemovalAsset.hsrdata HiddenSurfaceRemovalAsset.hsrmeshiddata Animation.animationid".split(" "));
const wanted = (kind, prop) => WANTED.has(prop) || EXTRA.has(kind + "." + prop);
const MERGE_FROM = 1500;

// --== BINARY FILE ==--
// -= LZ4 block =-
function lz4(src, size) {
  const out = new Uint8Array(size);
  let i = 0, o = 0;
  const long = n => { if (n === 15) { let b; do n += b = src[i++]; while (b === 255); } return n; };
  while (i < src.length) {
    const t = src[i++], lit = long(t >> 4);
    out.set(src.subarray(i, i + lit), o); i += lit; o += lit;
    if (i >= src.length) break;
    const back = src[i] | src[i + 1] << 8; i += 2;
    for (let n = long(t & 15) + 4; n--; o++) out[o] = out[o - back];
  }
  return out;
}

// -= The 24 right-angle turns saved as one byte, as rows =-
function turn(id) {
  const axis = n => [0, 1, 2].map(i => i === n % 3 ? (n < 3 ? 1 : -1) : 0);
  const r = axis(Math.floor((id - 1) / 6)), u = axis((id - 1) % 6);
  const b = [r[1] * u[2] - r[2] * u[1], r[2] * u[0] - r[0] * u[2], r[0] * u[1] - r[1] * u[0]];
  return [0, 1, 2].flatMap(i => [r[i], u[i], b[i]]);
}

// -= One property for every instance of a class =-
function values(c, type, n, shared) {
  const each = f => Array.from({ length: n }, f);
  switch (type) {
    case 0x01: return each(() => c.str());
    case 0x02: return each(() => !!c.u8());
    case 0x03: return c.ints(n);
    case 0x04: return c.floats(n);
    case 0x05: return each(() => c.f64());
    case 0x0b: case 0x12: return c.words(n);
    case 0x0c: return c.vectors(n);
    case 0x0e: return c.vectors(n);
    case 0x10: { const m = each(() => { const id = c.u8(); return id ? turn(id) : Array.from({ length: 9 }, () => c.f32()); }); return c.vectors(n).map((p, i) => [...p, ...m[i]]); }
    case 0x1a: { const r = c.bytes(n), g = c.bytes(n), b = c.bytes(n); return each((_, i) => r[i] << 16 | g[i] << 8 | b[i]); }
    case 0x1c: return Array.from(c.words(n), i => shared[i]);
  }
}

// -= RBXM: classes, properties, parents =-
function binary(buf) {
  const c = new Cursor(new Uint8Array(buf)), kinds = new Map(), all = new Map(), shared = [], tree = [];
  c.p = 32;
  while (c.p + 16 <= c.b.length) {
    const tag = text(c.bytes(4)), packed = c.u32(), size = c.u32();
    c.p += 4;
    let d = c.bytes(packed || size);
    if (packed) d = d[0] === 0x28 && d[1] === 0xb5 && d[2] === 0x2f && d[3] === 0xfd ? decompress(d, new Uint8Array(size)) : lz4(d, size);
    if (tag.startsWith("END")) break;
    const r = new Cursor(d);
    if (tag === "INST") {
      const id = r.u32(), kind = text(r.str());
      r.u8();
      const list = Array.from(r.refs(r.u32()), ref => { const o = { kind, p: {}, kids: [] }; all.set(ref, o); return o; });
      kinds.set(id, list);
    } else if (tag === "SSTR") {
      r.u32();
      for (let n = r.u32(); n--;) { r.p += 16; shared.push(r.str()); }
    } else if (tag === "PROP") {
      const list = kinds.get(r.u32()), name = text(r.str()).toLowerCase();
      if (!list?.length || !wanted(list[0].kind, name)) continue;
      const v = values(r, r.u8(), list.length, shared);
      if (v) list.forEach((o, i) => { o.p[name] = v[i]; });
    } else if (tag === "PRNT") {
      r.u8();
      const n = r.u32(), kid = r.refs(n), dad = r.refs(n);
      for (let i = 0; i < n; i++) {
        const o = all.get(kid[i]), up = all.get(dad[i]);
        if (o) (up ? up.kids : tree).push(o);
      }
    }
  }
  return tree;
}

// --== XML FILE ==--
function xml(buf) {
  const doc = new DOMParser().parseFromString(text(buf), "text/xml");
  if (doc.querySelector("parsererror") || doc.documentElement.tagName !== "roblox") throw new Error("it is not a valid Roblox model");
  const unpack = s => Uint8Array.from(atob(s.replace(/\s+/g, "")), c => c.charCodeAt(0));
  const shared = new Map([...doc.querySelectorAll("SharedStrings > SharedString")].map(e => [e.getAttribute("md5"), e.textContent]));
  const read = e => {
    const t = e.textContent.trim(), nums = names => names.map(n => +(e.querySelector(n)?.textContent ?? 0));
    switch (e.tagName) {
      case "Vector3": return nums(["X", "Y", "Z"]);
      case "CoordinateFrame": return nums(["X", "Y", "Z", "R00", "R01", "R02", "R10", "R11", "R12", "R20", "R21", "R22"]);
      case "Color3": return e.children.length ? nums(["R", "G", "B"]) : +t & 0xffffff;
      case "Color3uint8": return +t & 0xffffff;
      case "bool": return t === "true";
      case "int": case "token": case "float": case "double": return +t;
      case "BinaryString": return unpack(t);
      case "SharedString": return shared.has(t) ? unpack(shared.get(t)) : null;
      default: return new TextEncoder().encode(t);
    }
  };
  const item = e => {
    const o = { kind: e.getAttribute("class"), p: {}, kids: [] };
    for (const k of e.children) {
      if (k.tagName === "Item") o.kids.push(item(k));
      if (k.tagName === "Properties") for (const v of k.children) { const n = (v.getAttribute("name") || "").toLowerCase(); if (wanted(o.kind, n)) o.p[n] = read(v); }
    }
    return o;
  };
  return [...doc.documentElement.children].filter(e => e.tagName === "Item").map(item);
}

// --== UNION SHAPES STORED IN THE FILE ==--
const NOISE = [86, 46, 110, 88, 49, 32, 48, 4, 52, 105, 12, 119, 12, 1, 94, 0, 26, 96, 55, 105, 29, 82, 43, 7, 79, 36, 89, 101, 83, 4, 122];

function union(src) {
  if (!src || src.length < 40) return null;
  const head = src.slice(0, 10).map((b, i) => b ^ NOISE[i]);
  if (text(head.subarray(0, 6)) !== "CSGMDL") return null;
  const g = new THREE.BufferGeometry(), version = head[6];
  const put = (name, list, n, norm) => g.setAttribute(name, new THREE.BufferAttribute(list, n, norm));
  if (version === 2 || version === 4) {
    const c = new Cursor(src.map((b, i) => b ^ NOISE[i % 31]));
    c.p = 42;
    const n = c.u32(), step = c.u32();
    if (step < 28 || c.p + n * step + 4 > src.length) return null;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++, c.p += step - 28) {
      for (let k = 0; k < 3; k++) pos[i * 3 + k] = c.f32();
      for (let k = 0; k < 3; k++) nor[i * 3 + k] = c.f32();
      col.set(c.bytes(4), i * 4);
    }
    put("position", pos, 3); put("normal", nor, 3); put("color", col, 4, true);
    const count = c.u32();
    if (c.p + 4 * count > src.length) return null;
    g.setIndex(new THREE.BufferAttribute(Uint32Array.from({ length: count }, () => c.u32()), 1));
    return g;
  }
  if (version !== 5) return null;
  const c = new Cursor(src), u16 = () => { c.p += 2; return c.v.getUint16(c.p - 2, true); };
  c.p = 10;
  put("position", Float32Array.from({ length: u16() * 3 }, () => c.f32()), 3);
  const n = u16(); c.p += 4;
  put("normal", Float32Array.from({ length: n * 3 }, () => (u16() - 0x7fff) / 0x7fff), 3);
  put("color", c.bytes(u16() * 4).slice(), 4, true);
  const skip = n => { c.p += n; };
  skip(u16());
  skip(u16() * 8);
  skip(u16() * 6 + 4);
  const many = c.u32(), size = c.u32(), end = c.p + size;
  if (many > size || end >= src.length) return null;
  const index = new Uint32Array(many);
  for (let i = 0, at = 0; i < many; i++) {
    const a = c.u8();
    at += a < 64 ? a : a < 128 ? a - 128 : ((a - 128) << 16 | c.u8() << 8 | c.u8()) << 8 >> 8;
    index[i] = at & 0x7fffff;
  }
  c.p = end;
  const marks = Array.from({ length: c.u8() }, () => c.u32());
  g.setIndex(new THREE.BufferAttribute(index.slice(marks[0] ?? 0, marks[1] ?? many), 1));
  return g;
}

// -= A shape that reads to the end, or none =-
function whole(src) {
  try {
    const g = union(src), n = g?.attributes.position.count;
    return g && g.index.count && !(g.index.count % 3) && !g.index.array.some(i => i >= n) && g.attributes.position.array.every(Number.isFinite) ? g : null;
  } catch { return null; }
}

// --== PART SHAPES, ONE STUD EACH ==--
function faces(points, tris) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(tris.flatMap(i => points[i]), 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Array(tris.length * 2).fill(0), 2));
  g.computeVertexNormals();
  return g;
}
const h = 0.5, FLOOR = [[-h, -h, -h], [h, -h, -h], [h, -h, h], [-h, -h, h]];
const SHAPES = {
  box: () => new THREE.BoxGeometry(),
  ball: () => new THREE.SphereGeometry(h, 32, 20),
  rod: () => new THREE.CylinderGeometry(h, h, 1, 32),
  tube: () => new THREE.CylinderGeometry(h, h, 1, 32).rotateZ(-Math.PI / 2),
  wedge: () => faces([...FLOOR, [-h, h, h], [h, h, h]], [0, 1, 2, 0, 2, 3, 3, 2, 5, 3, 5, 4, 0, 4, 5, 0, 5, 1, 0, 3, 4, 1, 5, 2]),
  corner: () => faces([...FLOOR, [h, h, -h]], [0, 1, 2, 0, 2, 3, 0, 4, 1, 1, 4, 2, 2, 4, 3, 3, 4, 0]),
  head: () => {
    const arc = (y, from) => Array.from({ length: 7 }, (_, i) => { const a = from + i * Math.PI / 12; return new THREE.Vector2(0.3 + 0.2 * Math.cos(a), y + 0.2 * Math.sin(a)); });
    return new THREE.LatheGeometry([new THREE.Vector2(0, -h), ...arc(-0.3, -Math.PI / 2), ...arc(0.3, 0), new THREE.Vector2(0, h)], 32);
  },
};
const made = {};
const shape = id => made[id] ??= SHAPES[id]();

// -= Frame drawn where a mesh lives on Roblox and not in the file =-
let frame = null;
function outline() {
  if (frame) return frame;
  const c = document.createElement("canvas"), x = c.getContext("2d");
  c.width = c.height = 128;
  x.fillStyle = "rgba(255,255,255,0.14)"; x.fillRect(0, 0, 128, 128);
  x.strokeStyle = "#fff"; x.lineWidth = 5; x.strokeRect(2, 2, 124, 124);
  x.lineWidth = 2; x.beginPath(); x.moveTo(0, 0); x.lineTo(128, 128); x.moveTo(128, 0); x.lineTo(0, 128); x.stroke();
  frame = new THREE.CanvasTexture(c);
  frame.colorSpace = THREE.SRGBColorSpace;
  return frame;
}

// --== SCENE ==--
const PARTS = new Set(["Part", "WedgePart", "CornerWedgePart", "TrussPart", "SpawnLocation", "Seat", "VehicleSeat", "SkateboardPlatform", "FlagStand", "MeshPart", "UnionOperation", "NegateOperation", "IntersectOperation", "PartOperation"]);
const NEON = 288, METALS = new Set([1040, 1056, 1072, 1088]), GLASS = 1568;

// -= What to draw for a part: shape, size, offset =-
function look(o) {
  const p = o.p, s = p.size || [4, 1.2, 2], round = Math.min(...s), k = o.kind;
  const skin = o.kids.find(c => /^(SpecialMesh|BlockMesh|CylinderMesh|FileMesh)$/.test(c.kind));
  if (k === "MeshPart") return { away: true, id: "box", size: s };
  if (k.endsWith("Operation") || k === "PartOperationAsset") {
    const g = whole(p.meshdata2) || whole(p.meshdata), from = p.initialsize;
    if (!g && k === "PartOperationAsset") throw new Error("the union asset has no readable mesh");
    return g ? { g, size: from ? s.map((v, i) => from[i] ? v / from[i] : 1) : [1, 1, 1], own: p.usepartcolor !== true } : { away: true, id: "box", size: s };
  }
  if (skin) {
    const by = skin.p.scale || [1, 1, 1], size = s.map((v, i) => v * by[i]), off = skin.p.offset || [0, 0, 0], type = skin.kind === "BlockMesh" ? 6 : skin.p.meshtype ?? 0;
    if (skin.kind === "CylinderMesh") return { id: "rod", size, off };
    if (type === 5 || skin.kind === "FileMesh") return { away: true, id: "box", size: s, off };
    if (type === 0) { const d = Math.min(s[0], s[2]); return { id: "head", size: [d * by[0], size[1], d * by[2]], off }; }
    return { id: { 2: "wedge", 3: "ball", 4: "tube" }[type] || "box", size, off };
  }
  if (k === "WedgePart" || p.shape === 3) return { id: "wedge", size: s };
  if (k === "CornerWedgePart" || p.shape === 4) return { id: "corner", size: s };
  if (k === "Part" || k === "SpawnLocation") {
    if (p.shape === 0) return { id: "ball", size: [round, round, round] };
    if (p.shape === 2) { const d = Math.min(s[1], s[2]); return { id: "tube", size: [s[0], d, d] }; }
  }
  return { id: "box", size: s };
}

// -= Hidden surface data holds length-prefixed mesh IDs and a trailing cache key =-
function surfaces(o) {
  const { hsrdata: data, hsrmeshiddata: ids } = o.p;
  const rows = [["Mask data", (data?.length || 0).toLocaleString("en-US") + " bytes"]];
  if (ids?.[0] === 0) {
    const end = ids.length - (/^[0-9a-f]{32}$/i.test(text(ids.subarray(-32))) ? 32 : 0);
    for (let i = 1; i < end;) {
      const n = ids[i++], id = text(ids.subarray(i, i + n));
      if (i + n > end || !/^\d+$/.test(id)) break;
      rows.push(["Mesh ID " + rows.length, id]);
      i += n;
    }
  }
  return { details: { title: "Hidden surface removal", description: "This file stores visibility data. The meshes are separate assets.", rows } };
}

function build(tree) {
  const root = new THREE.Group(), list = [], paints = new Map(), count = { mesh: 0, image: 0, ground: 0 };
  const sequences = [], refs = [], masks = [];
  const walk = (o, up) => {
    let g = up;
    if (PARTS.has(o.kind) || o.kind === "PartOperationAsset") list.push([o, up]);
    else if (o.kind === "Model" && o.kids.length) { g = new THREE.Group(); g.name = name(o); up.add(g); }
    else if (o.kind === "KeyframeSequence" || o.kind === "CurveAnimation") { sequences.push(o); return; }
    else if (o.kind === "Animation") refs.push([name(o) || "Animation", text(o.p.animationid) || "No ID"]);
    else if (o.kind === "HiddenSurfaceRemovalAsset") masks.push(o);
    if (o.kind === "Decal" || o.kind === "Texture") count.image++;
    if (o.kind === "Terrain") count.ground++;
    for (const k of o.kids) walk(k, g);
  };
  for (const o of tree) walk(o, root);
  if (!list.length) {
    if (sequences.length) return animation(sequences);
    if (masks.length) return surfaces(masks[0]);
    if (refs.length) return { details: { title: "Animation reference", description: "The motion is stored in a separate animation asset.", rows: refs } };
    throw new Error("there are no parts or supported animations in it");
  }
  const visible = list.filter(([o]) => !(o.p.transparency >= 0.99)), show = visible.length ? visible : list, merge = show.length >= MERGE_FROM, bins = new Map();
  const paint = (o, l) => {
    const p = o.p, c = p.color3uint8 ?? p.color ?? PALETTE.get(p.brickcolor) ?? 0xa3a2a5;
    const color = Array.isArray(c) ? new THREE.Color().setRGB(...c, THREE.SRGBColorSpace) : new THREE.Color(c);
    const m = p.material, clear = visible.length ? p.transparency || 0 : 0.6, own = !!(l.own && l.g?.attributes.color);
    if (own) color.set(0xffffff);
    const kind = l.away ? "away" : m === NEON ? "neon" : METALS.has(m) ? "metal" : m === GLASS ? "glass" : "";
    const key = [kind, clear.toFixed(2), own, merge && kind !== "neon" ? "" : color.getHex()].join();
    if (!paints.has(key)) {
      const t = plain({ color: merge && kind !== "neon" ? 0xffffff : color, vertexColors: own || merge });
      t.roughness = { metal: 0.4, glass: 0.1 }[kind] ?? 0.8;
      t.metalness = kind === "metal" ? 0.6 : 0;
      if (kind === "neon") { t.emissive = color.clone(); t.emissiveIntensity = 0.8; }
      if (l.away) { t.map = outline(); t.side = THREE.DoubleSide; }
      if (l.away || clear > 0.01) { t.transparent = true; t.opacity = 1 - clear; t.depthWrite = false; }
      paints.set(key, t);
    }
    return [paints.get(key), color];
  };
  for (const [o, up] of show) {
    const l = look(o), g = l.g || shape(l.id), [mat, color] = paint(o, l);
    if (l.away) count.mesh++;
    const at = matrix(o.p.cframe);
    if (l.off) at.multiply(new THREE.Matrix4().makeTranslation(...l.off));
    at.scale(new THREE.Vector3(...l.size.map(v => v || 0.001)));
    if (merge) {
      const flat = (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(at), n = flat.attributes.position.count, own = l.own && flat.attributes.color, col = new Float32Array(n * 3), c = new THREE.Color();
      for (let i = 0; i < n; i++) (own ? c.setRGB(own.getX(i), own.getY(i), own.getZ(i), THREE.SRGBColorSpace) : c.copy(color)).toArray(col, i * 3);
      flat.setAttribute("color", new THREE.BufferAttribute(col, 3));
      if (!flat.attributes.uv) flat.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      if (!bins.has(mat)) bins.set(mat, []);
      bins.get(mat).push(flat);
      continue;
    }
    const m = new THREE.Mesh(g, mat);
    m.name = o.kind === "PartOperationAsset" ? "Union" : name(o);
    at.decompose(m.position, m.quaternion, m.scale);
    up.add(m);
  }
  for (const [mat, all] of bins) root.add(new THREE.Mesh(mergeGeometries(all), mat));
  const notes = [], say = (n, one, many) => n && notes.push(`${n} ${n === 1 ? one : many}`);
  say(count.mesh, "mesh stored on Roblox", "meshes stored on Roblox");
  say(count.image, "image stored on Roblox", "images stored on Roblox");
  if (list.length === 1 && count.mesh) {
    const p = list[0][0].p;
    for (const [label, value] of [["Mesh", p.meshid], ["Texture", p.textureid]]) {
      const id = text(value).match(/(?:rbxassetid:\/\/|[?&]id=|^)(\d+)/i);
      if (id) notes.push(label + " ID " + id[1]);
    }
  }
  if (count.ground) notes.push("terrain");
  return { root, notes };
}

// -= Either kind of file, told apart by its first bytes =-
async function rbx(buf, file) {
  const head = text(new Uint8Array(buf, 0, Math.min(14, buf.byteLength)));
  const tree = head.startsWith("<roblox!") ? binary(buf) : xml(buf);
  const workspace = /\.rbxlx?$/i.test(file?.name) && tree.find(o => o.kind === "Workspace");
  return build(workspace ? workspace.kids : tree);
}
window.viewerKit.add("roblox", { rbxm: rbx, rbxmx: rbx, rbxl: rbx, rbxlx: rbx });
