// --== FILE POOL: EVERYTHING NEXT TO THE MODEL ==--
import * as THREE from "three";
import { TGALoader } from "three/addons/loaders/TGALoader.js";

export const MODELS = ["obj", "blend", "glb", "gltf", "stl", "fbx", "ply", "dae", "3mf", "vrm", "vox", "3ds", "usdz"];
export const EXPANSIONS = {
  blockbench: { name: "BLOCKBENCH", kinds: ["bbmodel"] },
  cad: { name: "CAD", kinds: ["step", "stp"] },
  roblox: { name: "ROBLOX", kinds: ["rbxm", "rbxmx", "rbxl", "rbxlx"] },
  source: { name: "SOURCE GAMES", kinds: ["mdl"] },
  unity: { name: "UNITY PACKAGES", kinds: ["unitypackage"] },
};
const chosen = new URLSearchParams(location.search).get("ext");
export const ADDED = chosen === null ? Object.keys(EXPANSIONS) : chosen.split(",").filter(id => EXPANSIONS[id]);
export const owner = kind => Object.keys(EXPANSIONS).find(id => EXPANSIONS[id].kinds.includes(kind));
for (const id of ADDED) MODELS.push(...EXPANSIONS[id].kinds);
const PICTURE = /\.(png|jpe?g|webp|bmp|gif|tga|avif)$/i, ANY_PICTURE = /\.(png|jpe?g|webp|bmp|gif|tga|avif|tiff?|dds|psd|exr|hdr|ktx2?)$/i;
const BLANK = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==";

export const ext = n => n.slice(n.lastIndexOf(".") + 1).toLowerCase();
const clean = n => { try { n = decodeURIComponent(n); } catch {} return n.replace(/\\/g, "/").toLowerCase(); };
const loose = n => n.replace(/[\s_-]+/g, "");

export class Files {
  constructor() { this.list = []; this.missing = new Set(); }

  // -= Add local files (dropped or picked) =-
  addLocal(files) {
    for (const [path, file] of files) {
      const old = this.list.findIndex(f => f.path === path);
      const f = { path, name: file.name, url: URL.createObjectURL(file) };
      if (old >= 0) { URL.revokeObjectURL(this.list[old].url); this.list[old] = f; } else this.list.push(f);
    }
  }
  // -= Use a folder the Windows app serves =-
  setFolder(base, paths) {
    this.base = base;
    this.list = paths.map(p => ({ path: p, name: p.split("/").pop(), url: base + p.split("/").map(encodeURIComponent).join("/") }));
  }
  // -= Files found inside a package, listed right after it =-
  mount(pack, inner) {
    this.list = this.list.filter(f => f.from !== pack || URL.revokeObjectURL(f.url));
    this.list.splice(this.list.indexOf(pack) + 1, 0, ...inner.map(f => ({ ...f, from: pack })));
    return this.list.filter(f => f.from === pack && MODELS.includes(ext(f.name)));
  }
  get models() { return this.list.filter(f => MODELS.includes(ext(f.name))); }

  // -= Match a path saved inside a model to a file, longest shared ending wins =-
  find(ref) {
    const want = clean(ref).split("/").filter(Boolean), name = want.at(-1);
    if (!name) return null;
    let best = null, score = 0;
    for (const f of this.list) {
      const have = f.path.toLowerCase().split("/");
      if (loose(have.at(-1)) !== loose(name)) continue;
      let n = have.at(-1) === name ? 2 : 1;
      while (n <= want.length && have.at(-n) === want.at(-n) && have.at(-n)) n++;
      if (n > score) { best = f; score = n; }
    }
    return best;
  }

  // -= The OBJ that uses an MTL: same name first, then whichever names it inside =-
  async objFor(mtl) {
    const dir = f => f.path.slice(0, f.path.length - f.name.length), stem = n => loose(n.toLowerCase().replace(/\.\w+$/, ""));
    const objs = this.list.filter(f => ext(f.name) === "obj" && dir(f) === dir(mtl));
    const same = objs.find(f => stem(f.name) === stem(mtl.name));
    if (same) return same;
    for (const f of objs) {
      const text = new TextDecoder().decode(await this.bytes(f));
      if ([...text.matchAll(/^mtllib\s+(.+)$/gm)].some(m => this.find(m[1].trim()) === mtl)) return f;
    }
    throw new Error("no OBJ file beside it uses it");
  }

  async bytes(f) {
    const r = await fetch(f.url);
    if (!r.ok) throw new Error("the file could not be read");
    return r.arrayBuffer();
  }

  // -= A file a model asks for by path: from the list, else from the app =-
  async side(ref) {
    const f = this.find(ref);
    if (f) return this.bytes(f);
    if (!this.base) return null;
    const r = await fetch(this.base + ref.split("/").map(encodeURIComponent).join("/"));
    return r.ok ? r.arrayBuffer() : null;
  }

  // -= Fresh loading manager that maps names to files and notes what is missing =-
  begin() {
    this.missing = new Set();
    this.cache = new Map();
    const m = this.manager = new THREE.LoadingManager();
    let busy = false, wake = [];
    m.onStart = () => { busy = true; };
    m.onLoad = () => { busy = false; wake.splice(0).forEach(f => f()); };
    this.settled = () => busy ? new Promise(r => wake.push(r)) : Promise.resolve();
    m.addHandler(/\.tga$/i, new TGALoader(m));
    m.setURLModifier(url => {
      if (/^(blob|data):/.test(url) || this.list.some(f => f.url === url)) return url;
      const f = this.find(url);
      if (f && (PICTURE.test(f.name) || !ANY_PICTURE.test(f.name))) return f.url;
      this.missing.add(clean(url).split("/").pop());
      return ANY_PICTURE.test(url) ? BLANK : "data:,";
    });
    return m;
  }

  // -= Texture by saved name, or from bytes packed in the model =-
  texture(ref, srgb, bytes) {
    const key = ref + (srgb ? "|c" : "|d");
    if (this.cache.has(key)) return this.cache.get(key);
    let t = null, url = null, tga = ext(ref) === "tga";
    if (bytes) { url = URL.createObjectURL(new Blob([bytes])); tga = bytes[0] === 0 && (bytes[2] === 2 || bytes[2] === 10); }
    else {
      const f = this.find(ref);
      if (f && PICTURE.test(f.name)) { url = f.url; tga = ext(f.name) === "tga"; } else this.missing.add(clean(ref).split("/").pop());
    }
    if (url) {
      t = (tga ? new TGALoader(this.manager) : new THREE.TextureLoader(this.manager)).load(url);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = 8;
    }
    this.cache.set(key, t);
    return t;
  }
}
