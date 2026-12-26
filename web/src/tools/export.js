// --== SAVE AS GLB, OBJ OR STL: WHAT IS SHOWN, UPRIGHT, FACING +Z ==--
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import * as TextureUtils from "three/addons/utils/WebGLTextureUtils.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { zipSync, strToU8 } from "three/addons/libs/fflate.module.js";

const q = new THREE.Vector3();
const own = o => o.userData.mat || o.material;

// -= Cut-out materials say so, or other programs stop sorting them by depth; GLB has no inside-only =-
function solid(m) {
  const cut = m.transparent && m.alphaTest > 0 && m.opacity === 1;
  if (!cut && m.side !== THREE.BackSide) return m;
  const o = m.clone();
  if (cut) o.transparent = false;
  if (m.side === THREE.BackSide) o.side = THREE.DoubleSide;
  return o;
}

// -= A copy to save, with its real materials and without the page's notes =-
function copy(root) {
  const all = [], notes = [];
  root.traverse(o => { all.push(o); notes.push(o.userData); o.userData = {}; });
  let twin;
  try { twin = clone(root); } finally { all.forEach((o, i) => { o.userData = notes[i]; }); }
  const pairs = [], ids = new Map(), walk = (a, b) => { pairs.push([a, b]); a.children.forEach((c, i) => walk(c, b.children[i])); };
  walk(root, twin);
  for (const [a, b] of pairs) {
    ids.set(a.uuid, b.uuid);
    if (!a.isMesh && !a.isPoints && !a.isLine) continue;
    b.material = Array.isArray(own(a)) ? own(a).map(solid) : solid(own(a));
    if (a.layers.mask && !a.isInstancedMesh) continue;
    const plain = new THREE.Group();
    plain.name = a.name; plain.matrixAutoUpdate = b.matrixAutoUpdate; plain.visible = b.visible;
    plain.position.copy(b.position); plain.quaternion.copy(b.quaternion); plain.scale.copy(b.scale); plain.matrix.copy(b.matrix);
    if (a.layers.mask) for (let i = 0; i < a.count; i++) {
      const m = new THREE.Mesh(a.geometry, b.material);
      a.getMatrixAt(i, m.matrix);
      m.matrix.decompose(m.position, m.quaternion, m.scale);
      plain.add(m);
    }
    const at = b.parent.children.indexOf(b), up = b.parent;
    plain.add(...b.children);
    up.remove(b); up.add(plain);
    up.children.splice(at, 0, up.children.pop());
    ids.set(a.uuid, plain.uuid);
  }
  return { twin, ids };
}

export async function glb(root, clips, back) {
  const { twin, ids } = copy(root), out = new GLTFExporter().setTextureUtils(TextureUtils), whole = new THREE.Group().add(twin);
  whole.name = "model";
  if (back) whole.rotation.y = Math.PI;
  whole.updateMatrixWorld(true);
  const moves = clips.map(c => { const k = c.clone(); for (const t of k.tracks) t.name = t.name.replace(/^[^.]+/, n => ids.get(n) || n); return k; });
  return new Blob([await out.parseAsync(whole, { binary: true, onlyVisible: true, animations: moves })], { type: "model/gltf-binary" });
}

// -= One part as plain numbers, in its current pose =-
function* bake(o, back) {
  const g = o.geometry, n = g.attributes.position.count, nor = g.attributes.normal, one = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Vector3();
  for (let k = 0; k < (o.isInstancedMesh ? o.count : 1); k++) {
    const m = o.matrixWorld.clone();
    if (back) m.premultiply(new THREE.Matrix4().makeRotationY(Math.PI));
    if (o.isInstancedMesh) { o.getMatrixAt(k, one); m.multiply(one); }
    const turn = new THREE.Matrix3().getNormalMatrix(m), pos = new Float32Array(n * 3), dir = nor && new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      o.getVertexPosition(i, p);
      if (nor) {
        q.fromBufferAttribute(nor, i);
        if (o.isSkinnedMesh) { const a = new THREE.Vector3().fromBufferAttribute(g.attributes.position, i), b = a.clone().add(q); q.copy(o.applyBoneTransform(i, b)).sub(o.applyBoneTransform(i, a)); }
        q.applyMatrix3(turn).normalize().toArray(dir, i * 3);
      }
      p.applyMatrix4(m).toArray(pos, i * 3);
    }
    yield { pos, dir, flip: m.determinant() < 0 };
  }
}

// -= Triangles of a part, three corner numbers at a time =-
function corners(g, start, count, flip) {
  const ix = g.index, end = Math.min(start + count, ix ? ix.count : g.attributes.position.count), out = [];
  for (let i = start; i + 2 < end; i += 3) for (const k of flip ? [0, 2, 1] : [0, 1, 2]) out.push(ix ? ix.getX(i + k) : i + k);
  return out;
}

// -= Printers and CAD programs expect Z up in an STL =-
export function stl(parts, back) {
  const shapes = [];
  let total = 0;
  for (const o of parts) if (o.isMesh) for (const b of bake(o, back)) { const c = corners(o.geometry, 0, Infinity, b.flip); shapes.push([b.pos, c]); total += c.length / 3; }
  if (!total) return null;
  const v = new DataView(new ArrayBuffer(84 + total * 50)), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  v.setUint32(80, total, true);
  let at = 84;
  for (const [pos, list] of shapes) for (let i = 0; i < list.length; i += 3) {
    [a, b, c].forEach((p, k) => { const j = list[i + k] * 3; p.set(pos[j], -pos[j + 2], pos[j + 1]); });
    n.subVectors(c, b).cross(q.subVectors(a, b)).normalize();
    for (const p of [n, a, b, c]) for (const x of [p.x, p.y, p.z]) { v.setFloat32(at, x, true); at += 4; }
    at += 2;
  }
  return new Blob([v], { type: "model/stl" });
}
// -= Any texture as PNG bytes, first row at the top of the picture =-
async function png(t) {
  let src = t.image;
  const raw = t.isCompressedTexture || t.isDataTexture;
  if (raw) src = TextureUtils.decompress(t).image;
  const c = document.createElement("canvas");
  c.width = src.width; c.height = src.height;
  c.getContext("2d").drawImage(src, 0, 0);
  return { bytes: new Uint8Array(await (await new Promise(r => c.toBlob(r))).arrayBuffer()), upside: !raw && !t.flipY };
}

export async function obj(parts, name, back) {
  const files = {}, mats = new Map(), pics = new Map(), used = new Set(), lines = [`mtllib ${name}.mtl`], mtl = [];
  const free = want => { let s = want.replace(/[^\w.-]+/g, "_") || "part", i = 2; const base = s; while (used.has(s)) s = `${base}_${i++}`; used.add(s); return s; };
  const picture = async t => {
    if (!t?.image) return null;
    if (!pics.has(t.source.uuid + t.flipY)) {
      const p = await png(t), file = `${free((t.name || t.userData.name || "texture").replace(/\.\w+$/, ""))}.png`;
      files[file] = [p.bytes, { level: 0 }];
      pics.set(t.source.uuid + t.flipY, { file, upside: p.upside });
    }
    return pics.get(t.source.uuid + t.flipY);
  };
  const material = async m => {
    if (mats.has(m)) return mats.get(m);
    const id = free(m.name || "material"), rgb = c => { const o = c.getRGB({}, THREE.SRGBColorSpace); return [o.r, o.g, o.b].map(x => +x.toFixed(4)).join(" "); };
    const map = await picture(m.map), bump = await picture(m.normalMap || m.bumpMap), glow = m.emissive?.getHex() && m.emissiveIntensity ? await picture(m.emissiveMap) : null, clear = await picture(m.alphaMap);
    mtl.push(`newmtl ${id}`, `Kd ${m.color ? rgb(m.color) : "1 1 1"}`);
    if (m.roughness !== undefined) mtl.push(`Pr ${m.roughness}`, `Pm ${m.metalness}`);
    if (m.opacity < 1) mtl.push(`d ${m.opacity}`);
    if (map) mtl.push(`map_Kd ${map.file}`);
    if (clear) mtl.push(`map_d ${clear.file}`); else if (map && (m.alphaTest || m.transparent)) mtl.push(`map_d ${map.file}`);
    if (bump) mtl.push(`${m.normalMap ? "norm" : "map_Bump"} ${bump.file}`);
    const shine = m.emissive?.clone().multiplyScalar(m.emissiveIntensity);
    if (shine?.getHex()) mtl.push(`Ke ${rgb(shine)}`);
    if (glow) mtl.push(`map_Ke ${glow.file}`);
    mtl.push("");
    const t = m.map || m.normalMap || m.bumpMap || m.emissiveMap, out = { id, t, upside: (map || bump || glow)?.upside };
    mats.set(m, out);
    return out;
  };
  let base = 1, base2 = 1, base3 = 1;
  for (const o of parts) {
    if (!o.isMesh) continue;
    const g = o.geometry, list = [].concat(own(o)), spans = Array.isArray(own(o)) ? g.groups : [{ start: 0, count: Infinity, materialIndex: 0 }];
    for (const { pos, dir, flip } of bake(o, back)) {
      const tint = list.some(m => m.vertexColors) && g.attributes.color, c = new THREE.Color(), first = await material(list[0]), uv = first.t?.channel ? g.attributes[`uv${first.t.channel}`] : g.attributes.uv;
      lines.push(`o ${free(o.name || o.parent?.name || "part")}`);
      const paint = i => { if (!tint) return ""; c.fromBufferAttribute(tint, i).getRGB(c, THREE.SRGBColorSpace); return ` ${+c.r.toFixed(4)} ${+c.g.toFixed(4)} ${+c.b.toFixed(4)}`; };
      for (let i = 0; i < pos.length; i += 3) lines.push(`v ${pos[i]} ${pos[i + 1]} ${pos[i + 2]}${paint(i / 3)}`);
      if (dir) for (let i = 0; i < dir.length; i += 3) lines.push(`vn ${+dir[i].toFixed(5)} ${+dir[i + 1].toFixed(5)} ${+dir[i + 2].toFixed(5)}`);
      let shift = base2;
      for (const s of spans) {
        const m = await material(list[s.materialIndex] || list[0]), at = new THREE.Vector2();
        if (uv) {
          m.t?.updateMatrix();
          for (let i = 0; i < uv.count; i++) { at.fromBufferAttribute(uv, i); if (m.t) at.applyMatrix3(m.t.matrix); lines.push(`vt ${+at.x.toFixed(6)} ${+(m.upside ? 1 - at.y : at.y).toFixed(6)}`); }
        }
        lines.push(`usemtl ${m.id}`);
        const f = corners(g, s.start, s.count, flip).map(i => `${i + base}/${uv ? i + shift : ""}/${dir ? i + base3 : ""}`);
        for (let i = 0; i < f.length; i += 3) lines.push(`f ${f[i]} ${f[i + 1]} ${f[i + 2]}`);
        if (uv) shift += uv.count;
      }
      base += pos.length / 3; base2 = shift; if (dir) base3 += dir.length / 3;
    }
  }
  if (base === 1) return null;
  files[`${name}.obj`] = strToU8(lines.join("\n") + "\n");
  files[`${name}.mtl`] = strToU8(mtl.join("\n"));
  return new Blob([zipSync(files)], { type: "application/zip" });
}
