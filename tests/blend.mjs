// --== BLEND READER AGAINST BLENDER'S OWN NUMBERS ==--
import fs from "fs";
import * as THREE from "../web/node_modules/three/build/three.module.js";
import { loadBlend } from "../web/src/blendscene.js";

const files = { textures: [], texture(name, srgb, bytes) { this.textures.push([name, bytes?.length]); return bytes ? new THREE.Texture() : null; } };
let bad = 0;
const [, , blend, truth] = process.argv;
const d = fs.readFileSync(blend), want = JSON.parse(fs.readFileSync(truth));
const { root, notes } = await loadBlend(d.buffer.slice(d.byteOffset, d.byteOffset + d.length), files);
root.updateMatrixWorld(true);
for (const [name, w] of Object.entries(want)) {
  const o = root.children.find(c => c.name === name);
  if (!o) { console.log("MISSING", name); bad++; continue; }
  const p = o.geometry.attributes.position, box = new THREE.Box3(), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) box.expandByPoint(v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld));
  const err = Math.max(...[0, 1, 2].flatMap(i => [Math.abs(box.min.getComponent(i) - w.lo[i]), Math.abs(box.max.getComponent(i) - w.hi[i])]));
  const ok = err < 1e-3 && p.count / 3 === w.tris && o.visible === !w.hidden;
  if (!ok) { bad++; console.log("DIFF", name, "err", err.toFixed(4), "tris", p.count / 3, w.tris, "visible", o.visible); }
}
console.log(blend.split("/").pop(), Object.keys(want).length, "objects,", bad, "wrong; notes", notes.join(), "; textures", JSON.stringify(files.textures.slice(0, 4)));
process.exit(bad ? 1 : 0);
