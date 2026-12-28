// --== IMPORTS ==--
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { Mover } from "./move.js";
import { Files, MODELS, EXPANSIONS, ADDED, ext } from "./files.js";
import { open as openModel, unpack, Z_UP } from "./load.js";

// --== VARIABLES ==--
const $ = id => document.getElementById(id);
const host = window.chrome?.webview, preview = new URLSearchParams(location.search).has("preview");
const files = new Files(), timer = new THREE.Timer();
const saved = (() => { try { return JSON.parse(localStorage.viewer || "{}"); } catch { return {}; } })();
const P = { look: "full", grid: saved.grid === false ? "off" : "on", side: "on", spin: "off", right: "look", speed: 1, ...saved.prefs };
const S = { mode: preview ? "full" : P.look, grid: P.grid === "on", spin: !preview && P.spin === "on", light: saved.light || 1, up: saved.up || {}, cur: null, parts: [], pick: null, job: 0 };
let model = null, mixer = null, action = null, dirty = true, size = 1, tools = null;

// --== SCENE ==--
const canvas = $("view");
const gl = new THREE.WebGLRenderer({ canvas, antialias: true });
gl.setPixelRatio(Math.min(devicePixelRatio, 2));
gl.toneMapping = THREE.NeutralToneMapping;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, 1, 0.01, 1000);
const surround = () => { scene.environment = new THREE.PMREMGenerator(gl).fromScene(new RoomEnvironment(), 0.03).texture; dirty = true; };
surround();
let losses = 0;
canvas.addEventListener("webglcontextlost", () => { losses++; });
canvas.addEventListener("webglcontextrestored", () => setTimeout(surround));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(-0.6, 1, 0.8);
cam.add(sun, sun.target);
sun.target.position.set(0, 0, -1);
const holder = new THREE.Group(), marks = new THREE.Group();
scene.add(cam, holder, marks);

// -= The preview turns with the plain controls, the window has its own =-
const mover = preview ? null : new Mover(cam, canvas, scene, marks, gl, P, speed => { dirty = true; if (speed) { note(`SPEED ${speed.toFixed(speed < 1 ? 2 : 1)}`); keep(); } });
const orbit = mover || new OrbitControls(cam, canvas);
if (preview) {
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.12;
  orbit.zoomToCursor = true;
  orbit.addEventListener("change", () => { dirty = true; });
}

// -= Background: lighter behind the model so dark parts stay readable =-
{
  const c = document.createElement("canvas"), x = c.getContext("2d");
  c.width = c.height = 256;
  const g = x.createRadialGradient(128, 118, 10, 128, 128, 190);
  g.addColorStop(0, "#4d6272"); g.addColorStop(0.55, "#263440"); g.addColorStop(1, "#0b121b");
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  scene.background = t;
}
const clay = new THREE.MeshStandardMaterial({ color: 0xb4bcc4, roughness: 0.75, side: THREE.DoubleSide });
const wire = new THREE.MeshBasicMaterial({ color: 0xb0e0ff, wireframe: true });

// --== HELPERS ==--
const say = (t, bad) => { $("msg").textContent = t; $("msg").classList.toggle("bad", !!bad); };
let noteEnd = 0;
const note = t => { $("note").textContent = t; $("note").classList.add("on"); clearTimeout(noteEnd); noteEnd = setTimeout(() => $("note").classList.remove("on"), 900); };
const tell = m => host?.postMessage(m);
const keep = () => { try { localStorage.viewer = JSON.stringify({ prefs: P, light: S.light, up: S.up }); } catch {} };
const num = n => n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n.toLocaleString("en-US");

// -= Free GPU memory of the old model =-
function clear() {
  if (model) model.root.traverse(o => {
    o.geometry?.dispose();
    for (const m of [].concat(o.userData.mat || o.material || [])) { for (const k in m) if (m[k]?.isTexture) m[k].dispose(); m.dispose?.(); }
  });
  tools?.cleared();
  holder.clear(); marks.clear();
  model = mixer = action = null;
  S.parts = []; S.pick = null;
}

// -= Box around what is visible, skipping broken points =-
function bounds(list = S.parts) {
  const box = new THREE.Box3(), one = new THREE.Box3();
  holder.updateMatrixWorld(true);
  for (const o of list) {
    if (list === S.parts && !shown(o)) continue;
    one.makeEmpty().expandByObject(o, !!o.isSkinnedMesh);
    if (o.userData.away) one.translate(o.userData.away);
    if ([...one.min, ...one.max].every(Number.isFinite)) box.union(one);
  }
  return box;
}
const shown = o => { if (!o.layers.mask) return false; for (let p = o; p && p !== holder; p = p.parent) if (!p.visible) return false; return true; };

// --== CAMERA ==--
const DIRS = { fit: [0.75, 0.42, 1], front: [0, 0, 1], side: [1, 0, 0], top: [0, 1, 0.0001] };

// -= Frame a box from a direction, or from where the camera is =-
function frame(dir, box = tools?.around() || bounds(), now) {
  if (box.isEmpty()) return;
  const mid = box.getCenter(new THREE.Vector3()), dim = box.getSize(new THREE.Vector3());
  size = dim.length() || 1;
  const turn = model?.back ? -1 : 1;
  const d = dir ? new THREE.Vector3(dir[0] * turn, dir[1], dir[2] * turn).normalize() : mover ? cam.getWorldDirection(new THREE.Vector3()).negate() : cam.position.clone().sub(orbit.target).normalize();
  const fwd = d.clone().negate(), right = new THREE.Vector3().crossVectors(fwd, cam.up).normalize(), up = new THREE.Vector3().crossVectors(right, fwd);
  const pad = preview ? 1.08 : 1.25, ty = Math.tan(cam.fov * Math.PI / 360), side = preview || innerWidth < 760 || document.body.classList.contains("bare") ? 0 : 500, tx = ty * cam.aspect * (1 - side / innerWidth), p = new THREE.Vector3();
  let dist = size * 0.05;
  for (let i = 0; i < 8; i++) {
    p.set(i & 1 ? dim.x / 2 : -dim.x / 2, i & 2 ? dim.y / 2 : -dim.y / 2, i & 4 ? dim.z / 2 : -dim.z / 2);
    dist = Math.max(dist, -p.dot(fwd) + Math.max(Math.abs(p.dot(right)) / tx, Math.abs(p.dot(up)) / ty) * pad);
  }
  if (mover) return mover.place(mid.addScaledVector(d, dist), d, now);
  orbit.target.copy(mid);
  cam.position.copy(mid).addScaledVector(d, dist);
  orbit.minDistance = size * 0.002;
  orbit.maxDistance = size * 40;
  orbit.update();
  dirty = true;
}

// -= Grid under the model with 1-2-5 spacing =-
function drawGrid() {
  marks.clear();
  if (S.grid && model && !preview) {
    const box = bounds(S.parts), dim = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
    const span = Math.max(dim.x, dim.z, dim.y * 0.5) * 2.4 || 1, raw = span / 24, ten = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 5, 10].find(k => k * ten >= raw) * ten, n = Math.ceil(span / step / 2) * 2;
    const g = new THREE.GridHelper(n * step, n, 0x6f8b9c, 0x3d4d59);
    g.material.transparent = true;
    g.material.opacity = 0.55;
    g.position.set(Math.round(mid.x / step) * step, box.min.y - dim.y * 0.001, Math.round(mid.z / step) * step);
    marks.add(g);
  }
  if (S.pick) marks.add(new THREE.Box3Helper(bounds([S.pick]), 0xb0ffe0));
  dirty = true;
}

// --== MODEL ==--
// -= Inspect an asset that carries data without any 3D parts =-
function details(f, info) {
  tools?.toggle("pair", false);
  listParts(); listGaps(); clips();
  const panel = $("details");
  panel.replaceChildren();
  const add = (parent, tag, value) => {
    const el = document.createElement(tag);
    el.textContent = value;
    parent.append(el);
    return el;
  };
  add(panel, "h2", info.title);
  add(panel, "p", info.description);
  for (const [label, value] of info.rows) {
    const row = add(panel, "div", "");
    add(row, "span", label);
    if (typeof value === "number") add(row, "meter", "").value = value;
    add(row, "b", value);
  }
  panel.hidden = false;
  $("name").textContent = document.title = f.name;
  $("stats").textContent = info.title.toUpperCase();
  say("");
  draw();
  tell({ type: "shown", name: f.name, triangles: 0, parts: 0, missing: 0, asset: info.title });
}

// -= Turn Z-up formats upright; the flip is remembered per format =-
function upright() {
  const z = S.up[model.kind] ?? Z_UP.has(model.kind);
  holder.rotation.x = z ? -Math.PI / 2 : 0;
  holder.updateMatrixWorld(true);
}

// -= Swap materials for the chosen look =-
function look(list = S.parts) {
  for (const o of list) {
    if (!o.isMesh) continue;
    o.userData.mat ??= o.material;
    const base = o.userData.mat, over = S.mode === "clay" ? clay : S.mode === "wire" ? wire : null, swap = over ? () => over : tools?.swap(S.mode);
    o.material = !swap ? base : Array.isArray(base) ? base.map(swap) : swap(base);
  }
  if (list !== S.parts) return;
  tools?.looked();
  document.querySelectorAll("[data-mode]").forEach(b => b.classList.toggle("on", b.dataset.mode === S.mode));
  dirty = true;
}

// -= Open one file from the pool =-
async function show(f, stay) {
  const job = ++S.job;
  S.cur = f;
  $("details").hidden = true;
  document.body.classList.remove("empty");
  say(`LOADING ${f.name.toUpperCase()}`);
  listFiles();
  await new Promise(r => setTimeout(r, 20));
  try {
    if (ext(f.name) === "mtl") {
      f = await files.objFor(f);
      if (job !== S.job) return;
      S.cur = f;
      listFiles();
    }
    const inner = await unpack(f, files);
    if (job !== S.job) return;
    if (inner) { f = S.cur = inner; listFiles(); }
    const m = await openModel(f, files);
    if (job !== S.job) return;
    clear();
    if (m.details) return details(f, m.details);
    model = m;
    m.root.traverse(o => { if (o.isMesh || o.isPoints || o.isLine) S.parts.push(o); });
    holder.add(m.root);
    upright();
    look();
    const box = bounds(), d = box.getSize(new THREE.Vector3());
    if (box.isEmpty()) throw new Error("it is empty");
    let tris = 0, verts = 0;
    for (const o of S.parts) {
      const g = o.geometry, k = o.isInstancedMesh ? o.count : 1, v = g.attributes.position?.count || 0;
      verts += v * k;
      if (o.isMesh) tris += Math.floor((g.index ? g.index.count : v) / 3) * k;
    }
    const n = v => +v.toPrecision(3);
    $("name").textContent = f.name;
    const mates = f.from ? files.models.filter(x => x.from === f.from) : [];
    $("stats").textContent = `${mates.length > 1 ? `MODEL ${mates.indexOf(f) + 1} OF ${mates.length}  ` : ""}${num(tris)} TRIANGLES  ${num(S.parts.length)} ${S.parts.length === 1 ? "PART" : "PARTS"}  ${n(d.x)} x ${n(d.y)} x ${n(d.z)}`;
    if (m.label) $("stats").textContent = m.label.toUpperCase() + "  " + $("stats").textContent;
    document.title = f.name;
    if (!preview) m.fitMotion?.(box);
    mover?.fit(box);
    if (!stay) frame(DIRS.fit, box, true);
    drawGrid(); listParts(); listGaps(); clips();
    tools?.loaded(stay);
    say("");
    draw();
    tell({ type: "shown", name: f.name, triangles: tris, parts: S.parts.length, missing: files.missing.size });
  } catch (e) {
    if (job !== S.job) return;
    clear();
    listParts(); listGaps(); clips();
    $("name").textContent = f.name;
    $("stats").textContent = "";
    dirty = true;
    const why = /draco/i.test(e.message) ? "it uses Draco compression, which is not supported" : e.message;
    say(`COULD NOT OPEN ${f.name.toUpperCase()}\n${why.toUpperCase()}`, true);
    console.error(e);
    tell({ type: "failed", name: f.name, why: e.message });
  }
}

// -= Next or previous model in the folder =-
function step(d) {
  const l = files.models;
  if (l.length > 1) show(l[(l.indexOf(S.cur) + d + l.length) % l.length]);
}

// --== LISTS ==--
function listFiles() {
  const l = files.models;
  $("count").textContent = l.length;
  $("files").replaceChildren(...l.map(f => {
    const li = document.createElement("li"), s = document.createElement("span");
    s.textContent = f.name; li.title = f.path; li.append(s);
    li.classList.toggle("on", f === S.cur);
    li.classList.toggle("in", !!f.from);
    li.onclick = () => show(f);
    return li;
  }));
  $("files").querySelector(".on")?.scrollIntoView({ block: "nearest" });
}

function listParts() {
  $("parts").replaceChildren(...S.parts.slice(0, 3000).map((o, i) => {
    const li = document.createElement("li"), c = document.createElement("input"), s = document.createElement("span");
    c.type = "checkbox"; c.checked = o.visible;
    s.textContent = o.name || o.parent?.name || `PART ${i + 1}`;
    li.title = s.textContent;
    c.ariaLabel = `Show ${s.textContent}`;
    li.classList.toggle("off", !o.visible);
    c.onclick = e => { e.stopPropagation(); setPart(o, c.checked); };
    li.onclick = () => choose(S.pick === o ? null : o);
    li.ondblclick = () => { choose(o); frame(null, bounds([o])); };
    li.append(c, s);
    o.userData.row = li;
    return li;
  }));
}

// -= Missing textures and parts of the file that are not drawn =-
function listGaps() {
  $("missing").replaceChildren(...[...files.missing].map(t => { const li = document.createElement("li"); li.textContent = t; return li; }));
  $("miss").hidden = !files.missing.size;
  $("skip").hidden = !model?.notes.length;
  $("notes").textContent = model?.notes.join(", ") || "";
}

function setPart(o, on) {
  o.visible = on;
  const row = o.userData.row;
  if (row) { row.classList.toggle("off", !on); row.firstChild.checked = on; }
  dirty = true;
}

// -= Select a part and box it =-
function choose(o) {
  S.pick?.userData.row?.classList.remove("on");
  S.pick = o;
  o?.userData.row?.classList.add("on");
  o?.userData.row?.scrollIntoView({ block: "nearest" });
  tools?.chose(o);
  drawGrid();
}

// --== ANIMATION ==--
function clips() {
  const l = model?.clips || [];
  $("anim").hidden = !l.length;
  if (!l.length) return;
  $("clip").replaceChildren(...l.map((c, i) => new Option((c.name || `CLIP ${i + 1}`).toUpperCase(), i)));
  $("clip").hidden = l.length < 2;
  mixer = new THREE.AnimationMixer(model.root);
  action = null;
  $("play").textContent = "PLAY";
}
function play() {
  if (!mixer) return;
  if (!action) { mixer.stopAllAction(); action = mixer.clipAction(model.clips[+$("clip").value || 0]).play(); }
  else action.paused = !action.paused;
  $("play").textContent = action.paused ? "PLAY" : "PAUSE";
}
$("play").onclick = play;
$("clip").onchange = () => { action = null; play(); };

// --== FILES IN ==--
// -= Files and folders from a drop =-
async function fromDrop(items) {
  const out = [], walk = async (e, path) => {
    if (e.isFile) out.push([path + e.name, await new Promise((r, j) => e.file(r, j))]);
    else {
      const rd = e.createReader();
      for (;;) { const l = await new Promise((r, j) => rd.readEntries(r, j)); if (!l.length) break; for (const x of l) await walk(x, path + e.name + "/"); }
    }
  };
  for (const e of items.map(i => i.webkitGetAsEntry()).filter(Boolean)) await walk(e, "");
  return out;
}

// -= Add files; a model opens, textures alone refresh the current one =-
function take(list) {
  const cur = S.cur?.path;
  files.addLocal(list);
  const m = list.map(([p]) => files.list.find(f => f.path === p)).find(f => MODELS.includes(ext(f.name)));
  if (m) show(m);
  else if (cur) show(files.list.find(f => f.path === cur), true);
  else {
    const mtl = files.list.find(f => ext(f.name) === "mtl");
    if (mtl) show(mtl); else say("NO 3D MODEL IN THERE", true);
  }
}
addEventListener("dragover", e => { e.preventDefault(); document.body.classList.add("drop"); });
addEventListener("dragleave", e => { if (!e.relatedTarget) document.body.classList.remove("drop"); });
addEventListener("drop", async e => {
  e.preventDefault();
  document.body.classList.remove("drop");
  if (host?.postMessageWithAdditionalObjects && e.dataTransfer.files.length) return host.postMessageWithAdditionalObjects({ type: "drop" }, e.dataTransfer.files);
  take(await fromDrop([...e.dataTransfer.items]));
});
$("pick").onchange = e => { take([...e.target.files].map(f => [f.webkitRelativePath || f.name, f])); e.target.value = ""; };
$("open").onclick = () => host ? tell({ type: "open" }) : $("pick").click();

// -= Folder handed over by the Windows app =-
host?.addEventListener("message", ({ data: m }) => {
  if (m.type === "update") return update(m);
  if (m.type !== "folder") return;
  files.setFolder(m.base, m.files);
  const f = files.list.find(x => x.path === m.open);
  if (f) show(f);
});

// -= Version button: checks on click, installs when there is a new one =-
function update({ state, now, version, mode }) {
  const b = $("ver");
  b.hidden = false;
  b.classList.toggle("new", state === "found" || state === "waiting");
  b.disabled = /checking|loading|installing/.test(state);
  b.title = version ? `Installed: ${now}` : "Check for updates";
  b.textContent = { found: `UPDATE TO ${version}`, waiting: `UPDATE TO ${version}`, checking: "CHECKING", loading: "DOWNLOADING", installing: "INSTALLING", latest: `${now} UP TO DATE`, failed: "UPDATE FAILED" }[state] || now;
  $("verline").textContent = `VERSION ${now}` + ({ found: `, ${version} IS OUT`, waiting: `, ${version} INSTALLS WHEN YOU CLOSE`, checking: ", CHECKING", loading: ", DOWNLOADING", installing: ", INSTALLING", latest: ", UP TO DATE", failed: ", UPDATE FAILED" }[state] || "");
  $("check").disabled = b.disabled;
  $("apply").disabled = b.disabled || !changed();
  $("check").textContent = state === "found" || state === "waiting" ? "INSTALL NOW" : "CHECK NOW";
  P.updates = mode;
  marksOn();
}
$("ver").onclick = $("check").onclick = () => tell({ type: "update" });

// --== SETTINGS ==--
const marksOn = () => document.querySelectorAll("[data-pref] button").forEach(b => { const on = P[b.parentNode.dataset.pref] === b.dataset.v; b.classList.toggle("on", on); b.ariaPressed = on; });
const USE = {
  updates: v => tell({ type: "updates", mode: v }),
  right: () => {},
  look: v => { S.mode = v; look(); },
  grid: v => { if (S.grid !== (v === "on")) grid(); },
  side: v => document.body.classList.toggle("bare", v === "off"),
  spin: v => { if (S.spin !== (v === "on")) spin(); },
};
document.querySelectorAll("[data-pref] button").forEach(b => {
  b.onclick = () => { const k = b.parentNode.dataset.pref; P[k] = b.dataset.v; USE[k](P[k]); marksOn(); keep(); };
});
const settings = () => { marksOn(); $("settings").showModal(); };
const help = () => $("help").showModal();
$("keys").onclick = help;
$("done").onclick = () => $("help").close();
$("help").onclick = e => { if (e.target === $("help")) $("help").close(); };
$("gear").onclick = settings;
$("shut").onclick = () => $("settings").close();
$("settings").onclick = e => { if (e.target === $("settings")) $("settings").close(); };

// -= Expansions: tick, then the installer adds or removes them =-
const want = new Set(ADDED);
const changed = () => [...want].sort().join() !== [...ADDED].sort().join();
$("expansions").replaceChildren(...Object.entries(EXPANSIONS).map(([id, e]) => {
  const l = document.createElement("label"), s = document.createElement("span"), c = document.createElement("input");
  l.className = "row"; c.type = "checkbox"; c.checked = want.has(id);
  s.textContent = `${e.name}  ${e.kinds.join(", ").toUpperCase()}`;
  c.onchange = () => { want[c.checked ? "add" : "delete"](id); $("apply").disabled = !changed(); };
  l.append(s, c);
  return l;
}));
$("apply").onclick = () => { $("apply").disabled = true; tell({ type: "expansions", list: [...want] }); };
$("types").onclick = () => tell({ type: "types" });
document.querySelectorAll(".app").forEach(s => { s.hidden = !host; });

// --== BUTTONS AND KEYS ==--
document.querySelectorAll("[data-mode]").forEach(b => { b.onclick = () => { S.mode = b.dataset.mode; look(); }; });
document.querySelectorAll("[data-view]").forEach(b => { b.onclick = () => frame(DIRS[b.dataset.view]); });
const flag = (id, on) => { $(id).classList.toggle("on", on); dirty = true; };
const grid = () => { S.grid = !S.grid; flag("grid", S.grid); drawGrid(); };
const spin = () => { S.spin = !S.spin; flag("spin", S.spin); };
const panels = () => document.body.classList.toggle("bare");
const flip = () => {
  if (!model) return;
  S.up[model.kind] = !(S.up[model.kind] ?? Z_UP.has(model.kind));
  keep(); upright(); mover?.fit(bounds()); drawGrid(); frame(DIRS.fit, bounds(), true);
};
const save = () => {
  if (!model) return;
  marks.visible = false; draw(); marks.visible = true; dirty = true;
  canvas.toBlob(b => download(b, ".png"));
};
const download = (b, end) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(b);
  a.download = S.cur.name.replace(/\.\w+$/, "") + end;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};
$("grid").onclick = grid; $("spin").onclick = spin; $("panels").onclick = panels; $("axis").onclick = flip; $("save").onclick = save;
$("showall").onclick = () => { tools?.solo(null); S.parts.forEach(o => { for (let p = o; p && p !== holder; p = p.parent) p.visible = true; setPart(o, true); }); };
const light = () => { S.light = +$("light").value; scene.environmentIntensity = S.light * 0.75; sun.intensity = S.light * 1.3; dirty = true; };
$("light").value = S.light;
$("light").oninput = light;
$("light").onchange = keep;

const KEYS = {
  1: () => { S.mode = "full"; look(); }, 2: () => { S.mode = "clay"; look(); }, 3: () => { S.mode = "wire"; look(); },
  f: () => S.pick ? frame(null, bounds([S.pick])) : frame(DIRS.fit), g: grid, r: spin, u: flip, p: save, "?": help, tab: panels, " ": play,
  h: () => { if (S.pick) { setPart(S.pick, !S.pick.visible); } }, escape: () => choose(null),
  ",": settings, arrowleft: () => step(-1), arrowright: () => step(1), pageup: () => step(-1), pagedown: () => step(1),
};
addEventListener("keydown", e => {
  if (preview || tools?.busy || $("settings").open || $("help").open || e.ctrlKey || e.altKey || e.metaKey || e.target.tagName === "SELECT") return;
  if (!$("details").hidden && !["ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Tab", ",", "?"].includes(e.key)) return;
  if (model && mover.key(e)) return e.preventDefault();
  if (e.target.tagName === "INPUT" && (e.key.length > 1 && e.key !== "Escape" || e.key === " ")) return;
  const k = KEYS[e.key.toLowerCase()];
  if (!k || (e.key === " " && e.target.tagName === "BUTTON")) return;
  e.preventDefault();
  k();
});

// -= Click a part to select it =-
let down = null;
canvas.addEventListener("pointerdown", e => { down = [e.clientX, e.clientY]; document.activeElement?.blur(); });
const partAt = e => tools?.partAt(e) || null;
canvas.addEventListener("pointerup", e => {
  if (preview || !model || !down || e.button || e.shiftKey || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
  if (tools?.click(e)) return;
  const o = partAt(e);
  choose(o === S.pick ? null : o);
});

if (!preview) canvas.addEventListener("dblclick", e => { if (!model || e.button || tools?.measuring) return; choose(partAt(e)); mover.visit(e.clientX, e.clientY); });

// --== DRAW LOOP ==--
function resize() {
  const w = innerWidth, h = innerHeight;
  if (!w || !h) return;
  gl.setSize(w, h, false);
  cam.aspect = w / h / (tools?.split ? 2 : 1);
  cam.updateProjectionMatrix();
  dirty = true;
}
addEventListener("resize", () => { resize(); if (preview && model) frame(null); });

const draw = () => tools ? tools.draw() : gl.render(scene, cam);
function tick(t) {
  requestAnimationFrame(tick);
  timer.update(t);
  if (tools?.busy) return;
  const dt = Math.min(timer.getDelta(), 0.1);
  if (mixer && action && !action.paused) { mixer.update(dt); dirty = true; }
  orbit.autoRotate = S.spin;
  orbit.update(dt);
  if (dirty) {
    dirty = false;
    if (mover) mover.clip();
    else {
      const far = cam.position.distanceTo(orbit.target);
      cam.near = Math.max(far * 0.002, size * 1e-5);
      cam.far = far + size * 12;
      cam.updateProjectionMatrix();
    }
    draw();
  }
}

// --== START ==--
document.body.classList.add("empty");
document.body.classList.toggle("preview", preview);
if (!preview) say(host ? "" : "DROP A MODEL OR ITS FOLDER HERE");
flag("grid", S.grid); flag("spin", S.spin);
document.body.classList.toggle("bare", !preview && P.side === "off");
light(); resize(); look();
requestAnimationFrame(tick);
window.viewer = { state: () => `lost=${gl.getContext().isContextLost()} losses=${losses} canvas=${canvas.width}x${canvas.height} drawn=${gl.info.render.frame}`, S, files, take, show, frame, DIRS, mover, get model() { return model; } };
if (!preview) {
  Object.assign(window.viewer, { $, P, KEYS, host, gl, scene, cam, canvas, holder, marks, bounds, shown, look, drawGrid, choose, note, say, tell, save, download, resize, openModel, unpack, Files, Z_UP, redraw: () => { dirty = true; }, step: dt => { if (mixer && action && !action.paused) mixer.update(dt); }, use(t) { tools = window.viewer.tools = t; } });
  const s = document.createElement("script");
  s.src = "tools.js";
  document.head.append(s);
}
tell({ type: "ready" });
