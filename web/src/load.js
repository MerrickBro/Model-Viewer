// --== OPEN A MODEL BY FORMAT ==--
import * as THREE from "three";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import { PLYLoader } from "three/addons/loaders/PLYLoader.js";
import { ColladaLoader } from "three/addons/loaders/ColladaLoader.js";
import { ThreeMFLoader } from "three/addons/loaders/3MFLoader.js";
import { loadBlend } from "./blendscene.js";
import { parseMtl, makeMaterial } from "./mtl.js";
import { ext } from "./files.js";

export const Z_UP = new Set(["blend", "stl", "3mf"]);
const text = b => new TextDecoder().decode(b);
const plain = o => new THREE.MeshStandardMaterial({ color: 0xb4bcc4, roughness: 0.6, side: THREE.DoubleSide, ...o });

// -= OBJ with its MTL file =-
async function obj(buf, f, files) {
  const src = text(buf), root = new OBJLoader(files.manager).parse(src);
  const names = root.materialLibraries || [], mtls = names.map(n => files.find(n));
  if (!mtls.some(Boolean)) mtls.push(files.find(f.name.replace(/\.obj$/i, ".mtl")));
  names.forEach((n, i) => { if (!mtls[i] && !mtls.some(Boolean)) files.missing.add(n); });
  const defs = {}, made = new Map();
  const roblox = /Roblox/i.test(src.slice(0, 300));
  for (const m of new Set(mtls.filter(Boolean))) Object.assign(defs, parseMtl(text(await files.bytes(m))));
  const swap = old => {
    const key = old.name + (old.vertexColors ? "|v" : "") + (old.flatShading ? "|f" : "");
    if (!made.has(key)) {
      const m = defs[old.name] ? makeMaterial(defs[old.name], roblox, files) : plain({ name: old.name });
      m.vertexColors = old.vertexColors;
      if (old.vertexColors && !defs[old.name]) m.color.set(0xffffff);
      m.flatShading = old.flatShading;
      made.set(key, m);
    }
    return made.get(key);
  };
  root.traverse(o => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material); });
  return { root, back: roblox };
}

const LOAD = {
  obj,
  blend: (buf, f, files) => loadBlend(buf, files),
  async glb(buf, f, files) {
    const g = await new GLTFLoader(files.manager).setMeshoptDecoder(MeshoptDecoder).parseAsync(buf, "");
    return { root: g.scene, clips: g.animations };
  },
  stl(buf) {
    const g = new STLLoader().parse(buf);
    return { root: new THREE.Mesh(g, plain({ vertexColors: !!g.attributes.color })) };
  },
  fbx(buf, f, files) { const root = new FBXLoader(files.manager).parse(buf, ""); return { root, clips: root.animations }; },
  ply(buf) {
    const g = new PLYLoader().parse(buf), colors = !!g.attributes.color;
    if (!g.index && !g.attributes.normal) return { root: new THREE.Points(g, new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: colors, color: colors ? 0xffffff : 0xb0e0ff })) };
    if (!g.attributes.normal) g.computeVertexNormals();
    return { root: new THREE.Mesh(g, plain(colors ? { vertexColors: true, color: 0xffffff } : {})) };
  },
  dae(buf, f, files) { const d = new ColladaLoader(files.manager).parse(text(buf), ""); return { root: d.scene, clips: d.scene.animations }; },
  "3mf": (buf, f, files) => ({ root: new ThreeMFLoader(files.manager).parse(buf) }),
};
LOAD.gltf = LOAD.glb;

// -= Older material kinds to the one the lighting is set up for =-
function modern(m) {
  if (!m.isMeshPhongMaterial && !m.isMeshLambertMaterial) return m;
  const o = new THREE.MeshStandardMaterial();
  for (const k of ["name", "map", "normalMap", "bumpMap", "bumpScale", "alphaMap", "alphaTest", "emissiveMap", "emissiveIntensity", "opacity", "transparent", "vertexColors", "flatShading", "aoMap"]) if (m[k] !== undefined) o[k] = m[k];
  o.color.copy(m.color);
  o.emissive.copy(m.emissive);
  o.side = THREE.DoubleSide;
  o.roughness = m.isMeshPhongMaterial ? THREE.MathUtils.clamp(Math.sqrt(2 / ((m.shininess || 0) + 2)), 0.15, 0.85) : 0.8;
  return o;
}

// -= Load, wait for textures, drop the ones that never came =-
export async function open(f, files) {
  files.begin();
  const kind = ext(f.name), res = await LOAD[kind](await files.bytes(f), f, files);
  await files.settled();
  const root = res.root, made = new Map();
  const up = m => made.get(m) || made.set(m, modern(m)).get(m);
  let meshes = 0;
  root.traverse(o => {
    if (o.isMesh || o.isPoints || o.isLine) meshes++;
    if (!o.isMesh) return;
    if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
    o.material = Array.isArray(o.material) ? o.material.map(up) : up(o.material);
    for (const m of [].concat(o.material)) for (const k in m) {
      const t = m[k];
      if (t?.isTexture && files.missing.size && t.image && t.image.width === 1 && t.image.height === 1) { m[k] = null; m.needsUpdate = true; }
    }
  });
  if (!meshes) throw new Error("there are no meshes in it");
  return { root, clips: res.clips || [], notes: res.notes || [], back: !!res.back, kind };
}
