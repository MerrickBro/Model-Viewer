// --== CAD EXPANSION ==--
import * as THREE from "three";
import occt from "occt-import-js";

let lib = null;
const here = document.currentScript.src;
const { plain } = window.viewerKit;

// -= One material per colour =-
function painter() {
  const made = new Map();
  return c => {
    const key = c ? c.join() : "";
    if (!made.has(key)) made.set(key, plain(c ? { color: new THREE.Color().setRGB(...c, THREE.SRGBColorSpace) } : {}));
    return made.get(key);
  };
}

// -= STEP solids cut into triangles by OpenCascade =-
async function step(buf) {
  lib ??= occt({ locateFile: n => new URL(n, here).href });
  const r = (await lib).ReadStepFile(new Uint8Array(buf), null), paint = painter();
  if (!r.success) throw new Error("it is not a valid STEP file");
  const make = i => {
    const m = r.meshes[i], g = new THREE.BufferGeometry(), mats = [];
    g.setAttribute("position", new THREE.Float32BufferAttribute(m.attributes.position.array, 3));
    if (m.attributes.normal) g.setAttribute("normal", new THREE.Float32BufferAttribute(m.attributes.normal.array, 3));
    g.setIndex(m.index.array);
    for (const f of m.brep_faces || []) {
      const mat = paint(f.color || m.color), last = g.groups.at(-1);
      let at = mats.indexOf(mat);
      if (at < 0) at = mats.push(mat) - 1;
      if (last?.materialIndex === at && last.start + last.count === f.first * 3) last.count += (f.last - f.first + 1) * 3;
      else g.addGroup(f.first * 3, (f.last - f.first + 1) * 3, at);
    }
    if (mats.length < 2) g.clearGroups();
    const o = new THREE.Mesh(g, mats.length > 1 ? mats : mats[0] || paint(m.color));
    o.name = m.name || "";
    return o;
  };
  const walk = n => {
    const o = new THREE.Group();
    o.name = n.name || "";
    o.add(...n.meshes.map(make), ...n.children.map(walk));
    return o;
  };
  return { root: walk(r.root), notes: [] };
}
window.viewerKit.add("cad", { step, stp: step });
