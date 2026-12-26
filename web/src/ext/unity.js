// --== UNITY PACKAGE EXPANSION ==--
import * as THREE from "three";

const text = b => new TextDecoder().decode(b);
const { MODELS, ext } = window.viewerKit;
const KEEP = /\.(png|jpe?g|webp|bmp|gif|tga|avif|mtl|bin|mat|prefab|tiff?|psd|exr)$/i;

// -= Unpack gzip with the browser's own reader =-
async function gunzip(buf) {
  try { return new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()); }
  catch { throw new Error("it is not a valid Unity package"); }
}

// -= TAR entries as [name, bytes] =-
function* tar(b) {
  const str = (at, n) => text(b.subarray(at, at + n)).split("\0")[0];
  let long = null;
  for (let p = 0; p + 512 <= b.length && b[p];) {
    const size = parseInt(str(p + 124, 12).trim() || "0", 8), kind = String.fromCharCode(b[p + 156]), data = b.subarray(p + 512, p + 512 + size);
    const head = str(p + 345, 155), name = long ?? (str(p + 257, 5) === "ustar" && head ? head + "/" : "") + str(p, 100);
    long = kind === "L" ? text(data).split("\0")[0] : null;
    if (kind === "0" || kind === "\0") yield [name.replace(/^\.\//, ""), data];
    p += 512 + Math.ceil(size / 512) * 512;
  }
}

// -= Colour and texture links out of a Unity material =-
function material(src, byId) {
  const slot = (...names) => {
    for (const n of names) {
      const id = src.match(new RegExp(`- ${n}:\\s+m_Texture: \\{[^}]*guid: ([0-9a-f]{32})`))?.[1];
      if (id && byId.has(id)) return byId.get(id).path;
    }
  };
  const c = src.match(/- (?:_BaseColor|_Color): \{r: ([^,]+), g: ([^,]+), b: ([^,]+), a: ([^}]+)\}/)?.slice(1).map(Number);
  return { map: slot("_BaseMap", "_MainTex", "_BaseColorMap"), normal: slot("_BumpMap", "_NormalMap"), glow: /_EMISSION/.test(src) ? slot("_EmissionMap") : null, color: c };
}

// -= Models of a package become files of their own =-
async function unpack(buf, pack, files) {
  const byId = new Map(), mats = new Map();
  for (const [name, data] of tar(await gunzip(buf))) {
    const [id, part] = name.split("/").slice(-2);
    if (!byId.has(id)) byId.set(id, {});
    if (part === "pathname") byId.get(id).path = text(data).split("\n")[0].trim();
    if (part === "asset" || part === "asset.meta") byId.get(id)[part] = data;
  }
  const list = [...byId.values()].filter(e => e.path && e.asset);
  for (const e of list) if (ext(e.path) === "mat") mats.set(e.path.split("/").pop().replace(/\.mat$/i, "").toLowerCase(), material(text(e.asset), byId));
  const linked = e => {
    const own = new Map(), src = e["asset.meta"] ? text(e["asset.meta"]) : "";
    for (const m of src.matchAll(/type: UnityEngine:Material[^\n]*\n\s+assembly:[^\n]*\n\s+name: ([^\n]+)\n\s+second: \{[^}]*guid: ([0-9a-f]{32})/g)) {
      const hit = byId.get(m[2]);
      if (hit?.asset && ext(hit.path) === "mat") own.set(m[1].trim().toLowerCase(), material(text(hit.asset), byId));
    }
    return own;
  };
  const out = [];
  for (const e of list) {
    const model = MODELS.includes(ext(e.path));
    if (!model && !KEEP.test(e.path)) continue;
    const f = { path: `${pack.path}/${e.path}`, name: e.path.split("/").pop(), url: URL.createObjectURL(new Blob([e.asset])), size: e.asset.length };
    if (model) { const own = linked(e); f.dress = root => dress(root, n => own.get(n) || mats.get(n), files); }
    out.push(f);
  }
  return out;
}

// -= Give meshes the materials the package pairs them with =-
function dress(root, find, files) {
  const done = new Set(), all = [];
  root.traverse(o => { if (o.isMesh) all.push(...[].concat(o.material)); });
  if (all.every(m => find((m.name || "").toLowerCase()))) files.missing.clear();
  root.traverse(o => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      if (done.has(m)) continue;
      done.add(m);
      const u = find((m.name || "").toLowerCase());
      if (!u) continue;
      if (u.map) m.map = files.texture(u.map, true) || m.map;
      if (u.normal) m.normalMap = files.texture(u.normal, false) || m.normalMap;
      if (u.glow) { m.emissiveMap = files.texture(u.glow, true); if (m.emissiveMap) m.emissive.set(0xffffff); }
      if (u.color) { m.color.setRGB(...u.color.slice(0, 3), THREE.SRGBColorSpace); if (u.color[3] < 0.99 && !m.map) { m.transparent = true; m.opacity = u.color[3]; } }
      m.needsUpdate = true;
    }
  });
}
window.viewerKit.add("unity", {}, unpack);
