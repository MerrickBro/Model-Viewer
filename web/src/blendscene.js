// --== BLEND FILE TO THREE SCENE ==--
import * as THREE from "three";
import { Blend } from "./blend.js";

const MESH = 1, EMPTY = 0;
const KIND = { 2: "CURVES", 3: "SURFACES", 4: "TEXT", 5: "METABALLS", 26: "GREASE PENCIL", 27: "HAIR", 29: "VOLUMES" };
const MOD = { 1: "SUBDIVISION", 3: "BUILD", 4: "ARRAY", 5: "MIRROR", 6: "DECIMATE", 7: "WAVE", 11: "EDGE SPLIT", 12: "DISPLACE", 14: "SMOOTH", 16: "SOLIDIFY", 21: "SCREW", 23: "REMESH", 24: "BEVEL", 25: "SHRINKWRAP", 57: "GEOMETRY NODES" };
const ARMATURE = 8, MIRROR = 5, BOOLEAN = 9;
const EULER = { 1: "ZYX", 2: "YZX", 3: "ZXY", 4: "XZY", 5: "YXZ", 6: "XYZ" };

const mat4 = a => new THREE.Matrix4().fromArray(a);

// -= Bones of an armature by name =-
function restBones(arm) {
  const out = new Map(), walk = list => { for (const x of list) { out.set(x.get("name"), x); walk(x.list("childbase")); } };
  const data = arm.get("data");
  if (data) walk(data.list("bonebase"));
  return out;
}

// -= Object transform, from the saved matrix or worked out from its parts =-
function worldMatrix(o, cache) {
  if (cache.has(o.p)) return cache.get(o.p);
  cache.set(o.p, new THREE.Matrix4());
  let m;
  if (o.has("obmat")) m = mat4(o.get("obmat"));
  else {
    const mode = o.get("rotmode") ?? 1, turn = (q, e, ax, an) => {
      if (mode === 0) return new THREE.Quaternion(q[1], q[2], q[3], q[0]).normalize();
      if (mode === -1) return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...ax).normalize(), an);
      return new THREE.Quaternion().setFromEuler(new THREE.Euler(...e, EULER[mode] || "ZYX"));
    };
    const loc = o.get("loc"), dl = o.get("dloc"), s = o.get("size"), ds = o.get("dscale");
    const q = turn(o.get("dquat"), o.get("drot"), o.get("drotAxis"), o.get("drotAngle"))
      .multiply(turn(o.get("quat"), o.get("rot"), o.get("rotAxis"), o.get("rotAngle")));
    m = new THREE.Matrix4().compose(
      new THREE.Vector3(...loc.map((v, i) => v + dl[i])), q, new THREE.Vector3(...s.map((v, i) => v * ds[i])));
    const par = o.get("parent");
    if (par) {
      m.premultiply(mat4(o.get("parentinv")));
      if (o.get("partype") === 7) {
        const c = par.get("pose")?.list("chanbase").find(b => b.get("name") === o.get("parsubstr"));
        if (c) m.premultiply(new THREE.Matrix4().makeTranslation(0, restBones(par).get(o.get("parsubstr"))?.get("length") || 0, 0)).premultiply(mat4(c.get("pose_mat")));
      }
      m.premultiply(worldMatrix(par, cache));
    }
  }
  cache.set(o.p, m);
  return m;
}

// -= Find mesh data by name in any of the layouts Blender has used =-
function layer(b, mesh, dom, test) {
  const cd = mesh.get(dom), raw = cd?.raw("layers"), S = b.byName.CustomDataLayer;
  for (let i = 0; raw && i < cd.get("totlayer"); i++) {
    const l = b.view(raw.data + i * S.size, S, raw.owner);
    if (test(l.get("name"), l.get("type"))) { const d = l.raw("data"); if (d) return { p: d.data, len: d.len }; }
  }
  return null;
}
function attr(b, mesh, domain, test) {
  const st = mesh.get("attribute_storage"), raw = st?.raw("dna_attributes"), S = b.byName.Attribute;
  for (let i = 0; raw && i < st.get("dna_attributes_num"); i++) {
    const a = b.view(raw.data + i * S.size, S, raw.owner), nb = a.raw("name");
    const name = nb ? b.str(nb.data, nb.len) : "";
    const arr = a.get("data"), d = arr?.raw("data");
    if (!d || a.get("domain") !== domain) continue;
    const single = a.get("storage_type") === 1 || !!arr.get("is_single");
    const n = single ? 1 : Number(arr.get("size") || 1);
    if (test(name, d.len / n)) return { p: d.data, len: d.len, single };
  }
  return null;
}

// -= Read one mesh into plain arrays =-
function readMesh(b, me) {
  const nv = me.get("totvert"), np = me.get("totpoly"), nl = me.get("totloop"), dv = b.dv, le = b.le;
  const pos = new Float32Array(nv * 3), corner = new Uint32Array(nl), start = new Uint32Array(np + 1);
  const mat = new Uint16Array(np), smooth = new Uint8Array(np), S = b.byName;
  const old = me.raw("mvert"), oldL = me.raw("mloop"), oldP = me.raw("mpoly");

  const vp = old ? { p: old.data, step: S.MVert.size } : (layer(b, me, "vdata", n => n === "position") || attr(b, me, 0, n => n === "position"));
  if (!vp && nv) throw new Error("mesh layout not known");
  for (let i = 0, step = vp?.step || 12; i < nv; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = dv.getFloat32(vp.p + i * step + k * 4, le);

  const cv = oldL ? { p: oldL.data, step: S.MLoop.size } : (layer(b, me, "ldata", n => n === ".corner_vert") || attr(b, me, 3, n => n === ".corner_vert"));
  for (let i = 0, step = cv?.step || 4; cv && i < nl; i++) corner[i] = dv.getUint32(cv.p + i * step, le);

  if (oldP) {
    const f = S.MPoly.f;
    for (let i = 0; i < np; i++) {
      const p = oldP.data + i * S.MPoly.size;
      start[i] = dv.getInt32(p + f.loopstart.off, le);
      mat[i] = dv.getInt16(p + f.mat_nr.off, le);
      smooth[i] = dv.getUint8(p + f.flag.off) & 1;
    }
  } else {
    const off = me.raw("poly_offset_indices");
    for (let i = 0; off && i < np; i++) start[i] = dv.getInt32(off.data + i * 4, le);
    const mi = layer(b, me, "pdata", n => n === "material_index") || attr(b, me, 2, n => n === "material_index");
    const sf = layer(b, me, "pdata", n => n === "sharp_face") || attr(b, me, 2, n => n === "sharp_face");
    for (let i = 0; i < np; i++) {
      if (mi) mat[i] = dv.getInt32(mi.p + (mi.single ? 0 : i * 4), le);
      smooth[i] = sf && dv.getUint8(sf.p + (sf.single ? 0 : i)) ? 0 : 1;
    }
  }
  start[np] = nl;

  const oldUv = me.raw("mloopuv") || layer(b, me, "ldata", (n, t) => t === 16);
  const newUv = !oldUv && (layer(b, me, "ldata", (n, t) => t === 49 && n[0] !== ".") || attr(b, me, 3, (n, each) => each === 8 && n[0] !== "." && n !== "custom_normal"));
  let uv = null;
  if (oldUv || newUv) {
    uv = new Float32Array(nl * 2);
    const p = oldUv ? oldUv.data ?? oldUv.p : newUv.p, step = oldUv ? S.MLoopUV?.size || 12 : 8;
    for (let i = 0; i < nl; i++) { uv[i * 2] = dv.getFloat32(p + i * step, le); uv[i * 2 + 1] = dv.getFloat32(p + i * step + 4, le); }
  }
  const auto = oldP && me.has("smoothresh") && (me.get("flag") & 32) ? me.get("smoothresh") : Math.PI;
  return { pos, corner, start, mat, smooth, uv, auto, nv, np, nl };
}

// -= Move vertices to the saved pose =-
function pose(b, o, arm, m, me, cache) {
  const chans = arm.get("pose")?.list("chanbase") || [], bones = new Map(), rests = restBones(arm);
  let moved = false;
  for (const c of chans) {
    const rest = rests.get(c.get("name"))?.get("arm_mat"), now = c.get("pose_mat");
    if (!rest || !now) continue;
    if (now.some((v, i) => Math.abs(v - rest[i]) > 1e-4)) moved = true;
    bones.set(c.get("name"), mat4(now).multiply(mat4(rest).invert()));
  }
  if (!moved) return;
  const names = (me.has("vertex_group_names") ? me.list("vertex_group_names") : o.list("defbase")).map(g => g.get("name"));
  const raw = me.raw("dvert") || (l => l && { data: l.p, owner: me.owner })(layer(b, me, "vdata", (n, t) => t === 2));
  if (!raw) return;
  const toArm = worldMatrix(arm, cache).clone().invert().multiply(worldMatrix(o, cache)), back = toArm.clone().invert();
  const D = b.byName.MDeformVert, W = b.byName.MDeformWeight, v = new THREE.Vector3(), t = new THREE.Vector3(), sum = new THREE.Vector3();
  for (let i = 0; i < m.nv; i++) {
    const d = b.view(raw.data + i * D.size, D, raw.owner), w = d.raw("dw"), n = d.get("totweight");
    let total = 0;
    v.fromArray(m.pos, i * 3).applyMatrix4(toArm);
    sum.set(0, 0, 0);
    for (let k = 0; w && k < n; k++) {
      const p = w.data + k * W.size, bone = bones.get(names[b.dv.getUint32(p + W.f.def_nr.off, b.le)]), wt = b.dv.getFloat32(p + W.f.weight.off, b.le);
      if (bone && wt) { sum.addScaledVector(t.copy(v).applyMatrix4(bone), wt); total += wt; }
    }
    if (total > 0) sum.divideScalar(total).applyMatrix4(back).toArray(m.pos, i * 3);
  }
}

// -= Mirror modifier =-
function mirror(o, mod, m, cache) {
  const flag = mod.get("flag"), other = mod.get("mirror_ob");
  let to = null, back = null;
  if (other) { to = worldMatrix(other, cache).clone().invert().multiply(worldMatrix(o, cache)); back = to.clone().invert(); }
  for (let ax = 0; ax < 3; ax++) {
    if (!(flag & (8 << ax))) continue;
    const { nv, np, nl } = m, grow = (T, a, k = 1) => { const r = new T(a.length * 2 - (k - 1)); r.set(a); return r; };
    const pos = grow(Float32Array, m.pos), corner = grow(Uint32Array, m.corner), start = new Uint32Array(np * 2 + 1);
    const mat = grow(Uint16Array, m.mat), smooth = grow(Uint8Array, m.smooth), uv = m.uv && grow(Float32Array, m.uv), v = new THREE.Vector3();
    for (let i = 0; i < nv; i++) {
      v.fromArray(m.pos, i * 3);
      if (to) v.applyMatrix4(to);
      v.setComponent(ax, -v.getComponent(ax));
      if (back) v.applyMatrix4(back);
      v.toArray(pos, (nv + i) * 3);
    }
    start.set(m.start);
    for (let f = 0; f < np; f++) {
      const a = m.start[f], e = m.start[f + 1];
      start[np + f] = nl + a; mat[np + f] = m.mat[f]; smooth[np + f] = m.smooth[f];
      for (let k = a; k < e; k++) {
        const src = a + e - 1 - k;
        corner[nl + k] = m.corner[src] + nv;
        if (uv) { uv[(nl + k) * 2] = m.uv[src * 2]; uv[(nl + k) * 2 + 1] = m.uv[src * 2 + 1]; }
      }
    }
    start[np * 2] = nl * 2;
    Object.assign(m, { pos, corner, start, mat, smooth, uv, nv: nv * 2, np: np * 2, nl: nl * 2 });
  }
}

// -= Arrays to a triangle geometry with one group per material =-
function geometry(m) {
  const { pos, corner, start, np, nl } = m, fn = new Float32Array(np * 3), cn = new Float32Array(nl * 3);
  for (let f = 0; f < np; f++) {
    let x = 0, y = 0, z = 0;
    for (let a = start[f], e = start[f + 1], i = a, j = e - 1; i < e; j = i++) {
      const p = corner[j] * 3, q = corner[i] * 3;
      x += (pos[p + 1] - pos[q + 1]) * (pos[p + 2] + pos[q + 2]);
      y += (pos[p + 2] - pos[q + 2]) * (pos[p] + pos[q]);
      z += (pos[p] - pos[q]) * (pos[p + 1] + pos[q + 1]);
    }
    fn.set([x, y, z], f * 3);
  }

  const len = f => Math.hypot(fn[f * 3], fn[f * 3 + 1], fn[f * 3 + 2]) || 1;
  const vn = new Float32Array(m.nv * 3), limit = Math.cos(m.auto), byVert = m.auto < Math.PI ? Array.from({ length: m.nv }, () => []) : null;
  for (let f = 0; f < np; f++) for (let c = start[f]; c < start[f + 1]; c++) {
    const v = corner[c];
    if (byVert) byVert[v].push(f);
    vn[v * 3] += fn[f * 3]; vn[v * 3 + 1] += fn[f * 3 + 1]; vn[v * 3 + 2] += fn[f * 3 + 2];
  }
  for (let f = 0; f < np; f++) for (let c = start[f]; c < start[f + 1]; c++) {
    const v = corner[c];
    let x = fn[f * 3], y = fn[f * 3 + 1], z = fn[f * 3 + 2];
    if (m.smooth[f]) {
      if (byVert) {
        const fx = x, fy = y, fz = z, fl = len(f);
        x = y = z = 0;
        for (const g of byVert[v]) {
          const gx = fn[g * 3], gy = fn[g * 3 + 1], gz = fn[g * 3 + 2];
          if (g === f || (m.smooth[g] && (gx * fx + gy * fy + gz * fz) / (fl * len(g)) > limit)) { x += gx; y += gy; z += gz; }
        }
      } else { x = vn[v * 3]; y = vn[v * 3 + 1]; z = vn[v * 3 + 2]; }
    }
    const l = Math.hypot(x, y, z) || 1;
    cn[c * 3] = x / l; cn[c * 3 + 1] = y / l; cn[c * 3 + 2] = z / l;
  }

  const byMat = new Map(), A = new THREE.Vector3(), B = new THREE.Vector3(), N = new THREE.Vector3(), P = new THREE.Vector3();
  for (let f = 0; f < np; f++) {
    const a = start[f], n = start[f + 1] - a;
    if (n < 3) continue;
    let out = byMat.get(m.mat[f]);
    if (!out) byMat.set(m.mat[f], out = []);
    if (n === 3) { out.push(a, a + 1, a + 2); continue; }
    N.set(fn[f * 3], fn[f * 3 + 1], fn[f * 3 + 2]).normalize();
    A.set(Math.abs(N.x) > 0.9 ? 0 : 1, Math.abs(N.x) > 0.9 ? 1 : 0, 0).cross(N).normalize();
    B.crossVectors(N, A);
    const flat = [];
    for (let i = 0; i < n; i++) { P.fromArray(pos, corner[a + i] * 3); flat.push(new THREE.Vector2(P.dot(A), P.dot(B))); }
    const tris = THREE.ShapeUtils.triangulateShape(flat, []);
    if (tris.length === n - 2) for (const t of tris) out.push(a + t[0], a + t[1], a + t[2]);
    else for (let i = 1; i < n - 1; i++) out.push(a, a + i, a + i + 1);
  }

  const total = [...byMat.values()].reduce((s, l) => s + l.length, 0), g = new THREE.BufferGeometry();
  const P3 = new Float32Array(total * 3), N3 = new Float32Array(total * 3), U2 = m.uv && new Float32Array(total * 2), slots = [];
  let k = 0;
  for (const [slot, list] of byMat) {
    g.addGroup(k, list.length, slots.length);
    slots.push(slot);
    for (const c of list) {
      const v = corner[c] * 3;
      P3.set([pos[v], pos[v + 1], pos[v + 2]], k * 3);
      N3.set([cn[c * 3], cn[c * 3 + 1], cn[c * 3 + 2]], k * 3);
      if (U2) { U2[k * 2] = m.uv[c * 2]; U2[k * 2 + 1] = m.uv[c * 2 + 1]; }
      k++;
    }
  }
  g.setAttribute("position", new THREE.BufferAttribute(P3, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(N3, 3));
  if (U2) g.setAttribute("uv", new THREE.BufferAttribute(U2, 2));
  return { g, slots };
}

// -= Blender material to a standard material =-
function material(b, ma, files) {
  const out = new THREE.MeshStandardMaterial({ name: ma.name, side: THREE.DoubleSide, roughness: 0.6 });
  out.color.setRGB(ma.get("r"), ma.get("g"), ma.get("b"));
  const tree = ma.get("nodetree");
  if (!tree || !ma.get("use_nodes")) return out;
  const nodes = tree.list("nodes"), links = tree.list("links");
  const node = nodes.find(n => n.get("idname") === "ShaderNodeBsdfPrincipled") || nodes.find(n => /Bsdf|Emission/.test(n.get("idname")));
  if (!node) return out;
  const sock = (...names) => node.list("inputs").find(s => names.includes(s.get("name")));
  const value = s => s?.get("default_value")?.get("value");
  const image = s => {
    const seen = new Set(), walk = (n, sp) => {
      if (!n || seen.has(n.p)) return null;
      seen.add(n.p);
      if (n.get("idname") === "ShaderNodeTexImage") return n.get("id");
      for (const l of links) if (l.get("tonode")?.p === n.p && (!sp || l.get("tosock")?.p === sp)) { const r = walk(l.get("fromnode")); if (r) return r; }
      return null;
    };
    return s ? walk(node, s.p) : null;
  };
  const tex = (im, srgb) => {
    if (!im) return null;
    const pf = im.list("packedfiles")[0]?.get("packedfile") || im.get("packedfile"), raw = pf?.raw("data");
    const name = im.get("filepath") || im.get("name") || im.name;
    return files.texture(name, srgb, raw && b.u8.slice(raw.data, raw.data + pf.get("size")));
  };
  const linked = s => links.some(l => l.get("tosock")?.p === s?.p);

  const base = sock("Base Color", "Color"), c = value(base);
  if (linked(base)) {
    const im = image(base);
    out.map = tex(im, true);
    if (out.map) out.color.set(0xffffff);
    else if (im) out.color.set(0x9aa4ad);
  } else if (c) out.color.setRGB(c[0], c[1], c[2]);
  const rough = sock("Roughness"), metal = sock("Metallic"), alpha = sock("Alpha");
  if (rough && !linked(rough)) out.roughness = value(rough);
  if (metal && !linked(metal)) out.metalness = value(metal);
  if (alpha && linked(alpha)) out.alphaTest = 0.5;
  else if (alpha && value(alpha) < 1) { out.opacity = value(alpha); out.transparent = true; }
  const nm = image(sock("Normal"));
  if (nm) out.normalMap = tex(nm, false);
  const glow = sock("Emission Color", "Emission"), power = value(sock("Emission Strength", "Strength")) ?? 1, only = /Emission/.test(node.get("idname"));
  const gc = value(only ? base : glow);
  if (gc && power > 0 && gc[0] + gc[1] + gc[2] > 0) {
    out.emissive.setRGB(gc[0], gc[1], gc[2]);
    out.emissiveIntensity = Math.min(power, 5);
    if (linked(only ? base : glow)) out.emissiveMap = tex(image(only ? base : glow), true);
  }
  return out;
}

// -= Whole file to a group; notes say what is left out =-
export async function loadBlend(buf, files) {
  const b = await Blend.open(buf), root = new THREE.Group(), cache = new Map(), notes = new Set(), mats = new Map(), geos = new Map();
  const scene = b.blocks.filter(x => x.code === "GLOB").map(x => b.view(x.data, b.structs[x.sdna], x.owner).get("curscene"))[0] || b.all("SC")[0];
  const bases = scene?.list("view_layers")[0]?.list("object_bases") || [];
  const show = bases.length ? bases.map(x => [x.get("object"), !!(x.get("flag") & 256)]) : b.all("OB").map(o => [o, false]);
  const plain = new THREE.MeshStandardMaterial({ color: 0xb4bcc4, roughness: 0.65, side: THREE.DoubleSide });

  const slotMaterial = (o, me, i) => {
    const pick = v => { const r = v.raw("mat"); return r && i * b.ptr < r.len ? b.at(b.addr(r.data + i * b.ptr), "Material", v.owner) : null; };
    const bits = o.raw("matbits"), own = bits && i < bits.len && b.u8[bits.data + i];
    const ma = own ? pick(o) : pick(me);
    if (!ma) return plain;
    if (!mats.has(ma.p)) mats.set(ma.p, material(b, ma, files));
    return mats.get(ma.p);
  };

  const add = (o, hidden, extra, depth) => {
    if (!o) return;
    const type = o.get("type"), dup = o.get("dup_group");
    if (KIND[type]) notes.add(KIND[type]);
    if (type === EMPTY && dup && (o.get("transflag") & 256) && depth < 6) {
      const ofs = dup.get("dupli_ofs") || [0, 0, 0];
      const m = extra.clone().multiply(worldMatrix(o, cache)).multiply(new THREE.Matrix4().makeTranslation(-ofs[0], -ofs[1], -ofs[2]));
      const walk = c => {
        for (const x of c.list("gobject")) add(x.get("ob"), hidden, m, depth + 1);
        for (const x of c.list("children")) if (x.get("collection")) walk(x.get("collection"));
      };
      walk(dup);
      return;
    }
    if (type !== MESH) return;
    const me = o.get("data");
    if (!me || !me.get("totpoly")) return;
    const mods = o.list("modifiers").map(v => [v, v.get("modifier")]).filter(([, h]) => h && h.get("mode") & 1);
    const own = mods.some(([, h]) => h.get("type") === MIRROR || h.get("type") === ARMATURE), key = own ? o.p : me.p;
    for (const [, h] of mods) { const t = h.get("type"); if (t !== ARMATURE && t !== MIRROR) notes.add(t === BOOLEAN ? "BOOLEAN" : MOD[t] || "SOME MODIFIERS"); }
    if (!geos.has(key)) {
      const m = readMesh(b, me);
      for (const [v, h] of mods) {
        if (h.get("type") === ARMATURE && v.get("object")) pose(b, o, v.get("object"), m, me, cache);
        if (h.get("type") === MIRROR) mirror(o, v, m, cache);
      }
      geos.set(key, geometry(m));
    }
    const { g, slots } = geos.get(key), list = slots.map(s => slotMaterial(o, me, s));
    const mesh = new THREE.Mesh(g, list.length === 1 ? list[0] : list);
    mesh.name = o.name;
    mesh.visible = !hidden && !((o.get("visibility_flag") ?? 0) & 1);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(extra).multiply(worldMatrix(o, cache));
    root.add(mesh);
  };
  for (const [o, hidden] of show) add(o, hidden, new THREE.Matrix4(), 0);
  return { root, notes: [...notes] };
}
