// --== TOOLS OF THE APP WINDOW: THE FILE EXPLORER PREVIEW NEVER LOADS THIS ==--
import * as THREE from "three";
import css from "./tools/tools.css";
import { Cube } from "./tools/cube.js";
import { Measure, short } from "./tools/measure.js";
import { glb, stl, obj } from "./tools/export.js";
import { gif, video } from "./tools/record.js";

// --== VARIABLES ==--
const v = window.viewer, { $, S, P, KEYS, host, gl, scene, cam, canvas, holder, marks, mover } = v;
const MAPS = { map: ["COLOR"], normalMap: ["NORMALS"], bumpMap: ["BUMP"], roughnessMap: ["ROUGHNESS", "g"], metalnessMap: ["METAL", "b"], aoMap: ["SHADING", "r"], emissiveMap: ["GLOW"], alphaMap: ["OPACITY", "g"], specularColorMap: ["SPECULAR"], specularIntensityMap: ["SPECULAR AMOUNT"], clearcoatMap: ["CLEARCOAT", "r"], transmissionMap: ["GLASS", "r"] };
const SIDES = { front: [0, 0, 1], side: [1, 0, 0], top: [0, 1, 0] };
const other = new THREE.Group(), flats = new Map();
const inside = new THREE.MeshBasicMaterial({ color: 0x4f8f86, side: THREE.BackSide, toneMapped: false });
const none = new THREE.MeshBasicMaterial({ color: 0x232c34, side: THREE.DoubleSide, toneMapped: false });
const slice = { on: false, dir: "front", at: 50, flip: false, plane: new THREE.Plane() };
let pulled = 0, alone = null, job = 0, stop = false;
other.visible = false;
scene.add(other);
scene.matrixWorldAutoUpdate = false;

// --== PAGE ==--
const add = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const set = (id, html) => { const e = add("div", { id, className: "set", hidden: true }); e.innerHTML = html; return e; };
document.head.append(add("style", { textContent: css }));
const opts = add("div", { id: "opts", hidden: true },
  set("o-measure", `<b>MEASURE</b><span id="far"></span><button id="far-clear">CLEAR</button>`),
  set("o-slice", `<b>SLICE</b><button data-dir="front">FRONT</button><button data-dir="side">SIDE</button><button data-dir="top">TOP</button><input id="cut" type="range" min="0" max="100" step="0.25" value="50" aria-label="Slice position"><button id="cut-flip">FLIP</button>`),
  set("o-pull", `<b>PULL APART</b><input id="pull-by" type="range" min="0" max="100" step="1" value="0" aria-label="Pull apart"><span id="pull-one">THIS MODEL IS ONE PART</span>`),
  set("o-pair", `<b>COMPARE</b><select id="pair-with" aria-label="Compare with"></select><button id="pair-file">OTHER FILE</button><button id="pair-size">SAME SIZE</button>`),
  set("o-save", `<b>SAVE</b><button data-save="png" title="P">PNG</button><button data-save="gif">GIF</button><button data-save="mp4">VIDEO</button><button data-save="glb">GLB</button><button data-save="obj">OBJ</button><button data-save="stl">STL</button>`));
$("bar").prepend(opts);
const tools = add("div", { className: "set" }, ...[["measure", "MEASURE", "M"], ["slice", "SLICE", "X"], ["pull", "PULL APART", "T"], ["pair", "COMPARE", "C"]].map(([id, t, title]) => add("button", { id: `t-${id}`, textContent: t, title, onclick: () => toggle(id) })));
$("save").parentNode.before(tools);
$("save").textContent = "SAVE"; $("save").title = ""; $("save").onclick = () => toggle("save");
$("modes").append(add("select", { id: "tex", ariaLabel: "One texture", onchange: e => { S.mode = e.target.value || "full"; v.look(); e.target.blur(); } }));
$("showall").parentNode.append(add("div", { className: "set" }, add("button", { id: "solo", textContent: "ISOLATE", title: "I", onclick: () => isolate() }), $("showall")));
const work = document.body.appendChild(add("div", { id: "work", hidden: true }));
const names = [0, 1].map(i => document.body.appendChild(add("div", { className: "half", hidden: true, style: i ? "right: 0" : "left: 0" })));
const fold = add("div", { id: "fold", hidden: true });
$("top").before(fold);
$("help").querySelector("hr").after(...[["MEASURE", "M"], ["SLICE", "X"], ["PULL PARTS APART", "T"], ["COMPARE", "C"], ["ISOLATE THE PART", "I"]].map(([a, b]) => { const k = add("kbd"); k.textContent = b; return add("div", { className: "row" }, add("span", { textContent: a }), k); }));
new ResizeObserver(() => document.querySelectorAll(".panel").forEach(p => { p.style.maxHeight = `calc(100% - ${$("bar").offsetHeight + 80}px)`; })).observe($("bar"));

// -= Open or close the options of one tool =-
const open = id => !$(`o-${id}`).hidden;
function toggle(id, on = !open(id)) {
  $(`o-${id}`).hidden = !on;
  $(id === "save" ? "save" : `t-${id}`).classList.toggle("on", on);
  opts.hidden = ![...opts.children].some(e => !e.hidden);
  if (id === "measure") { document.body.classList.toggle("measure", T.measuring = on); measure.clear(); }
  if (id === "slice") { slice.on = on; cut(); }
  if (id === "pull" && !on) pull(0);
  if (id === "pair") on ? choices() : leave();
  v.redraw();
}

// --== DRAWING ==--
const turned = () => v.model?.back ? -1 : 1;
const parts = side => side ? T.pair.parts : S.parts;

// -= World positions, with pulled parts moved away from the middle =-
function settle() {
  scene.updateMatrixWorld();
  holder.updateMatrixWorld(true);
  if (pulled) for (const o of S.parts) if (o.userData.away) { const e = o.matrixWorld.elements, a = o.userData.away; e[12] += a.x; e[13] += a.y; e[14] += a.z; }
}
const show = side => { holder.visible = !side; other.visible = !!side; };

// -= One model; a slice draws the inside in one flat color, then the grid uncut =-
function pass(side) {
  show(side);
  if (!slice.on) return gl.render(scene, cam);
  const back = scene.background, seen = marks.visible, thin = [];
  marks.visible = false;
  gl.clippingPlanes = [slice.plane];
  gl.render(scene, cam);
  gl.autoClear = false; scene.background = null;
  if (S.mode !== "wire") {
    for (const o of parts(side)) if (o.layers.mask && (!o.isMesh || [].concat(o.userData.mat || o.material).some(m => m.transparent || m.alphaTest))) { thin.push(o); o.layers.mask = 0; }
    scene.overrideMaterial = inside;
    gl.render(scene, cam);
    scene.overrideMaterial = null;
    for (const o of thin) o.layers.mask = 1;
  }
  gl.clippingPlanes = [];
  marks.visible = seen;
  holder.visible = other.visible = false;
  if (seen) gl.render(scene, cam);
  gl.autoClear = true; scene.background = back;
}

function draw() {
  settle();
  if (!T.pair) pass(0);
  else {
    const { x: w, y: h } = gl.getSize(new THREE.Vector2());
    gl.setScissorTest(true);
    for (const i of [0, 1]) { gl.setViewport(i * w / 2, 0, w / 2, h); gl.setScissor(i * w / 2, 0, w / 2, h); pass(i); }
    gl.setScissorTest(false);
    gl.setViewport(0, 0, w, h);
  }
  show(0);
  cube.draw(); measure.draw();
}

// --== POINTS ON THE SCREEN ==--
const half = x => T.pair && x >= innerWidth / 2 ? 1 : 0;
const area = x => T.pair ? { left: half(x) * innerWidth / 2, top: 0, width: innerWidth / 2, height: innerHeight } : { left: 0, top: 0, width: innerWidth, height: innerHeight };
const gone = p => slice.on && slice.plane.distanceToPoint(p) < 0;
const spot = (q, side) => { const w = T.pair ? innerWidth / 2 : innerWidth; return { x: (q.x + 1) / 2 * w + side * w, y: (1 - q.y) / 2 * innerHeight }; };
function project(p, side) {
  const q = p.clone().applyMatrix4(cam.matrixWorldInverse), front = q.z < -cam.near;
  return { ...spot(q.applyMatrix4(cam.projectionMatrix), side), front };
}
// -= A line on the screen, cut off where it goes behind the camera =-
function segment(a, b, side) {
  const [p, q] = [a, b].map(x => x.clone().applyMatrix4(cam.matrixWorldInverse)), z = -cam.near;
  if (p.z > z && q.z > z) return null;
  if (p.z > z || q.z > z) (p.z > z ? p : q).copy(p.clone().lerp(q, (z - p.z) / (q.z - p.z)));
  return [p, q].map(x => spot(x.applyMatrix4(cam.projectionMatrix), side));
}
function hit(e) {
  settle();
  const r = area(e.clientX), ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - e.clientY / r.height * 2), cam);
  return ray.intersectObjects(parts(half(e.clientX)).filter(o => o.isMesh && (half(e.clientX) || v.shown(o))), false).find(h => !gone(h.point)) || null;
}
mover.area = area;
mover.before = x => { settle(); show(half(x)); if (slice.on) gl.clippingPlanes = [slice.plane]; };
mover.after = () => { show(0); gl.clippingPlanes = []; };

// --== SLICE ==--
function around() {
  const box = v.bounds();
  return T.pair ? box.union(T.pair.box) : box;
}
function cut() {
  document.querySelectorAll("[data-dir]").forEach(b => b.classList.toggle("on", b.dataset.dir === slice.dir));
  $("cut-flip").classList.toggle("on", slice.flip);
  if (!slice.on || !v.model) return v.redraw();
  const box = around(), n = new THREE.Vector3(...SIDES[slice.dir]), k = slice.dir === "top" ? 1 : turned();
  const [lo, hi] = [box.min, box.max].map(p => p.dot(n)), room = (hi - lo) * 0.001, t = slice.at / 100, from = k * (slice.flip ? -1 : 1);
  const at = from > 0 ? hi + room - t * (hi - lo + 2 * room) : lo - room + t * (hi - lo + 2 * room);
  slice.plane.normal.copy(n).multiplyScalar(-from);
  slice.plane.constant = at * from;
  v.redraw();
}
document.querySelectorAll("[data-dir]").forEach(b => { b.onclick = () => { slice.dir = b.dataset.dir; cut(); }; });
$("cut").oninput = e => { slice.at = +e.target.value; cut(); };
$("cut-flip").onclick = () => { slice.flip = !slice.flip; cut(); };

// --== PARTS ==--
// -= Each part moves away from the middle of the model by its own distance =-
function pull(by) {
  const was = pulled;
  pulled = by;
  $("pull-by").value = by;
  if (!was && !by) return;
  if (!was || !S.parts[0]?.userData.out) {
    holder.updateMatrixWorld(true);
    for (const o of S.parts) o.userData.away = null;
    const mid = v.bounds().getCenter(new THREE.Vector3()), box = new THREE.Box3();
    for (const o of S.parts) {
      if (o.isInstancedMesh || o.isSkinnedMesh) o.computeBoundingBox();
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      box.copy(o.boundingBox || o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
      const c = box.getCenter(new THREE.Vector3()).sub(mid);
      o.userData.out = Number.isFinite(c.lengthSq()) ? c : new THREE.Vector3();
    }
  }
  for (const o of S.parts) o.userData.away = by ? o.userData.out.clone().multiplyScalar(by / 50) : null;
  measure.clear();
  mover.fit(v.bounds());
  cut();
  v.drawGrid();
}
$("pull-by").oninput = e => pull(+e.target.value);

// -= Layers hide the rest, so the ticks in the list stay as they were =-
function solo(o) {
  if (!o && !alone) return;
  alone = o;
  for (const p of S.parts) { p.layers.mask = !o || p === o ? 1 : 0; p.userData.row?.classList.toggle("off", !p.visible || !p.layers.mask); }
  $("solo").classList.toggle("on", !!o);
  v.drawGrid();
}

const isolate = () => S.pick || alone ? solo(alone ? null : S.pick) : v.note("SELECT A PART FIRST");

// --== ONE TEXTURE AT A TIME ==--
function flat(m, key) {
  if (!m[key]) return none;
  const id = m.uuid + key;
  if (!flats.has(id)) {
    const [, one] = MAPS[key], raw = m[key].colorSpace !== THREE.SRGBColorSpace;
    const f = new THREE.MeshBasicMaterial({ map: m[key], side: m.side, toneMapped: false, alphaTest: key === "map" ? m.alphaTest : 0, transparent: key === "map" && m.transparent });
    f.onBeforeCompile = s => {
      s.fragmentShader = s.fragmentShader.replace("#include <map_fragment>", `vec4 pic = texture2D(map, vMapUv);${one ? `pic.rgb = vec3(pic.${one});` : ""}${raw ? "pic.rgb = mix(pow((pic.rgb + 0.055) / 1.055, vec3(2.4)), pic.rgb / 12.92, vec3(lessThanEqual(pic.rgb, vec3(0.04045))));" : ""}${key === "map" ? "" : "pic.a = 1.0;"} diffuseColor *= pic;`);
    };
    f.customProgramCacheKey = () => `flat ${one} ${raw} ${key === "map"}`;
    flats.set(id, f);
  }
  return flats.get(id);
}
function textures() {
  const have = new Set();
  for (const o of [...S.parts, ...T.pair?.parts || []]) for (const m of [].concat(o.userData.mat || o.material)) for (const k in MAPS) if (m[k]) have.add(k);
  $("tex").replaceChildren(new Option("ONE TEXTURE", ""), ...Object.keys(MAPS).filter(k => have.has(k)).map(k => new Option(MAPS[k][0], `map:${k}`)));
  $("tex").hidden = !have.size;
  if (S.mode.startsWith("map:") && !have.has(S.mode.slice(4))) { S.mode = "full"; v.look(); }
  looked();
}
function looked() {
  const one = S.mode.startsWith("map:");
  $("tex").value = one ? S.mode : "";
  $("tex").style.color = $("tex").style.borderColor = one ? "var(--ok)" : "";
  if (T.pair) v.look(T.pair.parts);
}

// --== COMPARE ==--
const dims = box => { const d = box.getSize(new THREE.Vector3()); return [d.x, d.y, d.z].map(n => +n.toPrecision(3)).join(" x "); };
function choices() {
  const l = v.files.models.filter(f => f !== S.cur), at = l.indexOf(T.pair?.file), first = add("option", { textContent: T.pair && at < 0 ? T.pair.name : "PICK A MODEL", value: "", disabled: true });
  $("pair-with").replaceChildren(first, ...l.map((f, i) => new Option(f.name, i)));
  $("pair-with").value = at < 0 ? "" : at;
  $("pair-with").onchange = e => { const f = l[+e.target.value]; e.target.blur(); const pool = new v.Files(); pool.base = v.files.base; pool.list = v.files.list; beside(f, pool, f); };
  $("pair-size").hidden = !T.pair;
  $("pair-size").classList.toggle("on", !!T.pair?.same);
}

// -= Load the second model and give each its half of the window =-
async function beside(f, pool, file) {
  const mine = ++job, title = f.name;
  v.say(`LOADING ${title.toUpperCase()}`);
  await new Promise(r => setTimeout(r, 20));
  try {
    if (/\.mtl$/i.test(f.name)) f = await pool.objFor(f);
    f = await v.unpack(f, pool) || f;
    const m = await v.openModel(f, pool);
    if (mine !== job) return;
    if (m.details) throw new Error("this asset has no 3D parts to compare");
    drop();
    const list = [], hold = new THREE.Group();
    m.root.traverse(o => { if (o.isMesh || o.isPoints || o.isLine) list.push(o); });
    hold.rotation.x = (S.up[m.kind] ?? v.Z_UP.has(m.kind)) ? -Math.PI / 2 : 0;
    hold.add(m.root); other.add(hold);
    other.scale.setScalar(1); other.position.set(0, 0, 0); other.rotation.y = !!m.back !== !!v.model.back ? Math.PI : 0;
    other.updateMatrixWorld(true);
    const box = v.bounds(list);
    if (box.isEmpty()) throw new Error("it is empty");
    if (!T.pair) document.body.classList.add("bare");
    const ratio = v.bounds().getSize(new THREE.Vector3()).length() / box.getSize(new THREE.Vector3()).length();
    T.pair = { file, name: f.name, parts: list, raw: box, back: m.back, same: ratio > 4 || ratio < 0.25 };
    T.split = true;
    document.body.classList.add("pair");
    v.say("");
    place(true); textures(); choices();
    v.look(list);
    v.resize();
    v.frame(v.DIRS.fit, undefined, true);
    v.tell({ type: "compared", name: f.name });
  } catch (e) {
    if (mine !== job) return;
    v.say("");
    v.note(`COULD NOT OPEN ${title.toUpperCase()}: ${e.message.toUpperCase()}`);
    v.tell({ type: "compare failed", name: title, why: e.message });
    choices();
  }
}

// -= Stand it where the first one stands, at its own size or the same =-
function place() {
  const p = T.pair, a = v.bounds(), size = b => b.getSize(new THREE.Vector3()).length() || 1;
  p.scale = p.same ? size(a) / size(p.raw) : 1;
  const mid = a.getCenter(new THREE.Vector3()), own = p.raw.getCenter(new THREE.Vector3());
  other.scale.setScalar(p.scale);
  other.position.set(mid.x - own.x * p.scale, a.min.y - p.raw.min.y * p.scale, mid.z - own.z * p.scale);
  other.updateMatrixWorld(true);
  p.box = v.bounds(p.parts);
  [[S.cur.name, a], [p.name, p.raw]].forEach(([n, b], i) => { names[i].replaceChildren(n, add("small", { textContent: dims(b) })); names[i].hidden = false; });
  fold.hidden = false;
  measure.clear(); mover.fit(around()); cut(); v.redraw();
}
function drop() {
  other.traverse(o => { o.geometry?.dispose(); for (const m of [].concat(o.userData.mat || o.material || [])) { for (const k in m) if (m[k]?.isTexture) m[k].dispose(); m.dispose?.(); } });
  other.clear();
}
function leave() {
  job++;
  if (!T.pair) return;
  drop();
  T.pair = null; T.split = false;
  document.body.classList.remove("pair");
  document.body.classList.toggle("bare", P.side === "off");
  names.forEach(n => { n.hidden = true; }); fold.hidden = true;
  if (!v.model) return v.resize();
  measure.clear(); textures(); mover.fit(v.bounds()); cut(); v.resize();
  v.frame(v.DIRS.fit, undefined, true);
}
$("pair-size").onclick = () => { T.pair.same = !T.pair.same; place(); choices(); v.frame(v.DIRS.fit, undefined, true); };
const pick = document.body.appendChild(add("input", { type: "file", multiple: true, hidden: true, onchange: () => {
  const pool = new v.Files(), l = [...pick.files].map(f => [f.name, f]);
  pick.value = "";
  pool.addLocal(l);
  if (pool.models[0]) beside(pool.models[0], pool); else v.note("NO 3D MODEL IN THERE");
} }));
$("pair-file").onclick = () => host ? v.tell({ type: "compare" }) : pick.click();
host?.addEventListener("message", ({ data: m }) => {
  if (m.type !== "compare") return;
  const pool = new v.Files();
  pool.setFolder(m.base, m.files);
  const f = pool.list.find(x => x.path === m.open);
  if (f && v.model) { toggle("pair", true); beside(f, pool); }
});

// --== SAVE ==--
const NAMES = { gif: "GIF", mp4: "VIDEO", glb: "GLB", obj: "OBJ", stl: "STL" };

// -= Turn once around the model, drawn at the size asked for =-
function turner() {
  const pos = cam.position.clone(), rot = cam.rotation.clone(), seen = marks.visible, ratio = gl.getPixelRatio();
  let last = 0, at = null;
  mover.glide = null;
  marks.visible = false;
  return {
    go(t, w, h) {
      if (at !== w) { gl.setPixelRatio(1); gl.setSize(w, h, false); at = w; }
      const d = t - last;
      last = t;
      mover.turn(-d * Math.PI * 2, 0, mover.target);
      if (d > 0) v.step(d * 5);
      mover.clip(); draw();
    },
    end() { marks.visible = seen; cam.position.copy(pos); cam.rotation.copy(rot); gl.setPixelRatio(ratio); v.resize(); },
  };
}
async function save(kind) {
  if (!v.model || T.busy) return;
  if (kind === "png") return v.save();
  T.busy = true; stop = false;
  document.body.classList.add("busy");
  work.hidden = false; work.textContent = `SAVING ${NAMES[kind]}`;
  await new Promise(r => setTimeout(r, 30));
  const seen = S.parts.filter(v.shown), was = pulled, spun = /gif|mp4/.test(kind) ? turner() : null;
  try {
    let out;
    const alive = t => { work.textContent = `SAVING ${NAMES[kind]} ${Math.round(t * 100)}%   ESC CANCELS`; return !stop; };
    if (spun) out = await (kind === "gif" ? gif : video)(canvas, spun.go, alive);
    else {
      settle();
      pulled = 0; settle();
      if (kind === "glb") out = seen.length && await glb(holder, v.model.clips, v.model.back);
      if (kind === "stl") out = stl(seen, v.model.back);
      if (kind === "obj") out = await obj(seen, S.cur.name.replace(/\.\w+$/, "").replace(/[^\w.-]+/g, "_"), v.model.back);
    }
    if (out) v.download(out, kind === "obj" ? " OBJ.zip" : `.${kind}`);
    v.note(out ? `SAVED ${NAMES[kind]}` : stop ? "CANCELLED" : "NOTHING TO SAVE");
    v.tell({ type: "saved", kind, size: out?.size || 0 });
  } catch (e) {
    console.error(e);
    v.note(`COULD NOT SAVE: ${e.message.toUpperCase()}`);
    v.tell({ type: "save failed", kind, why: e.message });
  }
  pulled = was;
  spun?.end();
  T.busy = false;
  document.body.classList.remove("busy");
  work.hidden = true;
  v.redraw();
}
document.querySelectorAll("[data-save]").forEach(b => { b.onclick = () => save(b.dataset.save); });
addEventListener("keydown", e => { if (T.busy) { e.preventDefault(); if (e.key === "Escape") stop = true; } }, true);

// --== HANDED TO THE PAGE ==--
const T = {
  busy: false, measuring: false, split: false, pair: null,
  draw, around, looked, project, segment, half, hit, gone, save, toggle, solo, slice,
  swap: mode => mode.startsWith("map:") ? m => flat(m, mode.slice(4)) : undefined,
  partAt: e => half(e.clientX) ? null : hit(e)?.object || null,
  click(e) { if (T.measuring) measure.click(e); return T.measuring; },
  chose(o) { if (alone && o && o !== alone) solo(o); },
  tell: (id, text) => { if (id === "measure") $("far").textContent = text; },
  cleared() { for (const f of flats.values()) f.dispose(); flats.clear(); alone = null; pulled = 0; $("pull-by").value = 0; $("solo").classList.remove("on"); measure.clear(); },
  // -= A new first model: the tools stay open and start over on it =-
  loaded(stay) {
    $("pull-one").hidden = S.parts.length > 1; $("pull-by").hidden = S.parts.length < 2;
    textures();
    if (T.pair) { other.rotation.y = !!T.pair.back !== !!v.model.back ? Math.PI : 0; other.scale.setScalar(1); other.position.set(0, 0, 0); other.updateMatrixWorld(true); T.pair.raw = v.bounds(T.pair.parts); place(); if (!stay) v.frame(v.DIRS.fit, undefined, true); }
    if (open("pair")) choices();
    cut();
  },
};
const cube = new Cube(v), measure = T.measure = new Measure(v, T);
$("far-clear").onclick = () => measure.clear();
Object.assign(KEYS, {
  m: () => toggle("measure"), x: () => toggle("slice"), t: () => toggle("pull"), c: () => toggle("pair"), i: isolate,
  escape: () => { if (T.measuring) return measure.points.length ? (measure.clear(), v.redraw()) : toggle("measure", false); if (alone) return solo(null); v.choose(null); },
});
v.use(T);
if (v.model) T.loaded(true); else textures();
v.redraw();
