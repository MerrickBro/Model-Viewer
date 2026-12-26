// --== BLOCKBENCH EXPANSION ==--
import * as THREE from "three";
import { BBModelLoader } from "three-blockbench";

const V = a => new THREE.Vector3(...a);

// -= Is p across the line a-b from top? =-
function across(a, b, top, p) {
  const d = b.clone().sub(a).normalize(), n = top.clone().sub(a);
  n.addScaledVector(d, -n.dot(d));
  return n.dot(p.clone().sub(b)) < 0;
}

// -= Corners of a quad in order around it, as Blockbench draws them =-
function around(k, v) {
  if (k.length !== 4 || k.some(i => !v[i])) return k;
  const p = k.map(i => V(v[i]));
  if (across(p[1], p[2], p[0], p[3])) return [k[2], k[0], k[1], k[3]];
  if (across(p[0], p[1], p[2], p[3])) return [k[0], k[2], k[1], k[3]];
  return k;
}

// -= Older saves keep groups inside the outliner =-
function hoist(doc) {
  if (doc.groups?.length) return;
  doc.groups = [];
  const walk = l => l.forEach(n => { if (n?.uuid && n.children) { doc.groups.push({ ...n, children: [] }); walk(n.children); } });
  walk(doc.outliner || []);
}

// -= Blockbench project: cubes, meshes, embedded textures and animations =-
async function bbmodel(buf, f, files) {
  const doc = JSON.parse(new TextDecoder().decode(buf));
  hoist(doc);
  for (const e of doc.elements || []) for (const s of Object.values(e.type === "mesh" ? e.faces : {})) s.vertices = around(s.vertices, e.vertices);
  const m = await new BBModelLoader(files.manager, { unitScale: 1 }).parseAsync(JSON.stringify(doc));
  for (const t of m.materials) t.side = THREE.DoubleSide;
  for (const t of m.textures.values()) { t.flipY = true; t.needsUpdate = true; }
  const odd = new Set((doc.elements || []).map(e => e.type || "cube").filter(t => t !== "cube" && t !== "mesh"));
  return { root: m.scene, clips: m.animations, notes: [...odd].map(t => t.replace(/_/g, " ")), back: true };
}
window.viewerKit.add("blockbench", { bbmodel });
