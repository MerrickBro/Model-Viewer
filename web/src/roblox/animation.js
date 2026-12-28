// --== ROBLOX ANIMATION ASSETS ==--
import * as THREE from "three";
import { Cursor, matrix, name, text } from "./data.js";

const { plain } = window.viewerKit;
const orders = ["XYZ", "XZY", "YZX", "YXZ", "ZXY", "ZYX"];
const axis = new THREE.Vector3(0, 1, 0);

// --== FLOAT CURVES ==--
// -= Values and tangents come first, then the time of each key in 1/2400 seconds =-
function curve(bytes) {
  const c = new Cursor(bytes);
  const version = c.u32(), n = c.u32();
  if (version !== 2 || bytes.length !== 16 + 18 * n) throw new Error("unreadable Roblox float curve");
  const keys = Array.from({ length: n }, () => {
    const mode = c.u8(); c.u8();
    return { mode, value: c.f32(), left: c.f32(), right: c.f32() };
  });
  if (c.u32() !== 1 || c.u32() !== n) throw new Error("unreadable Roblox curve timing");
  for (const k of keys) k.time = c.u32() / 2400;
  return keys;
}

// -= Sample in time order, holding the first and last keys outside their range =-
function sampler(keys) {
  let i = 0;
  return t => {
    while (i + 1 < keys.length && keys[i + 1].time <= t) i++;
    const a = keys[i], b = keys[i + 1];
    if (!b || !a.mode || t <= a.time) return a.value;
    const dt = b.time - a.time, u = (t - a.time) / dt;
    if (a.mode === 1) return THREE.MathUtils.lerp(a.value, b.value, u);
    const v = 1 - u;
    return v * v * ((1 + 2 * u) * a.value + dt * u * a.right) + u * u * ((1 + 2 * v) * b.value - dt * v * b.left);
  };
}

// -= Join the six independent channels of one folder on a common timeline =-
function channels(folder) {
  const times = new Set(), xyz = [], angles = [];
  let order = "XYZ";
  for (const o of folder.kids) {
    if (o.kind !== "Vector3Curve" && o.kind !== "EulerRotationCurve") continue;
    const rotation = o.kind === "EulerRotationCurve";
    if (rotation) order = orders[o.p.rotationorder] || "XYZ";
    for (const f of o.kids) {
      const i = ["X", "Y", "Z"].indexOf(name(f));
      if (i < 0 || f.kind !== "FloatCurve" || !f.p.valuesandtimes?.length) continue;
      const keys = curve(f.p.valuesandtimes);
      if (!keys.length) continue;
      (rotation ? angles : xyz)[i] = sampler(keys);
      keys.forEach((k, j) => {
        times.add(k.time);
        const next = keys[j + 1]?.time;
        if (next > k.time && k.mode === 0) times.add(next - 1 / 4800);
        if (next > k.time && k.mode === 2) for (let s = 1; s < 8; s++) times.add(THREE.MathUtils.lerp(k.time, next, s / 8));
      });
    }
  }
  const at = (list, time) => [0, 1, 2].map(i => list[i]?.(time) ?? 0);
  return [...times].sort((a, b) => a - b).map(time => {
    const euler = new THREE.Euler(...at(angles, time), order);
    return { time, pose: new THREE.Matrix4().makeRotationFromEuler(euler).setPosition(...at(xyz, time)) };
  });
}

// --== JOINTS ==--
// -= Older rig tables use joint labels instead of the names of the moving parts =-
const labels = new Map([["torso", "LowerTorso"], ["waist", "UpperTorso"], ["neck", "Head"]]);
for (const side of ["Left", "Right"]) {
  for (const [key, part] of Object.entries({ hip: "UpperLeg", knee: "LowerLeg", ankle: "Foot", shoulder: "UpperArm", elbow: "LowerArm", wrist: "Hand" })) {
    labels.set(side[0].toLowerCase() + key, side + part);
  }
}

// -= Rig names are length-prefixed in a separate column from the joint frames =-
function bindings(rig) {
  const map = new Map();
  if (![rig?.p.name, rig?.p.pretransform, rig?.p.posttransform].every(b => b?.length >= 8)) return map;
  const names = new Cursor(rig.p.name), pre = new Cursor(rig.p.pretransform), post = new Cursor(rig.p.posttransform);
  if (names.u32() !== 1) return map;
  const n = names.u32(), version = pre.u32();
  if (n > (names.b.length - 8) / 4 || ![1, 2].includes(version) || post.u32() !== version || pre.u32() !== n || post.u32() !== n) return map;
  if (pre.b.length !== 8 + n * 48 || post.b.length !== 8 + n * 48) return map;
  const lengths = Array.from({ length: n }, () => names.u32());
  if (lengths.reduce((total, length) => total + length, names.p) !== names.b.length) return map;
  const read = c => {
    const rot = Array.from({ length: 9 }, () => c.f32());
    return matrix([c.f32(), c.f32(), c.f32(), ...rot]);
  };
  for (const length of lengths) {
    const key = text(names.bytes(length)), a = read(pre), b = read(post);
    if (key) map.set(version === 1 ? labels.get(key) || key : key, { pre: a, post: b });
  }
  return map;
}

// -= With no saved pivots, space out the pose tree so rotation-only keys are visible =-
function offset(j) {
  const side = /^Left/.test(j.name) ? -1 : 1, part = j.name.replace(/^(Left|Right)/, "");
  if (!j.parent || /^(RootNode|ActualRoot)$/.test(j.parent.name)) return [0, 0, 0];
  const known = {
    LowerTorso: [0, -1, 0], UpperTorso: [0, 0.4, 0], Head: [0, 1.6, 0],
    UpperArm: [side, 1.35, 0], MiddleArm: [0, -0.8, 0], LowerArm: [side * 0.4, -0.8, 0], Hand: [0, -0.8, 0],
    UpperLeg: [side * 0.5, 0, 0], MiddleLeg: [0, -0.95, 0], LowerLeg: [0, -0.95, 0], Foot: [0, -0.95, 0],
    Arm: [side, 0.5, 0], Leg: [side * 0.5, -1, 0],
  };
  if (Object.hasOwn(known, part.trim())) return known[part.trim()];
  const siblings = [...j.parent.children.values()], i = siblings.indexOf(j);
  return [i - (siblings.length - 1) / 2, 0.85, 0];
}

// -= Reuse the same joint for sparse poses in different frames, keyed by its full path =-
function collect(sequences) {
  const joints = [], roots = new Map(), face = [], takes = [];
  const joint = (o, parent) => {
    const siblings = parent?.children || roots, key = name(o) || o.kind;
    if (!siblings.has(key)) {
      const j = { name: key, parent, children: new Map(), node: new THREE.Group() };
      j.node.name = key;
      siblings.set(key, j); joints.push(j);
    }
    return siblings.get(key);
  };
  for (const seq of sequences) {
    const keys = new Map(), frames = seq.kids.filter(o => o.kind === "Keyframe");
    const walk = (o, parent, time) => {
      if (o.kind === "NumberPose") {
        if (o.p.weight !== 0 && Number.isFinite(o.p.value)) face.push([name(o).replace(/([a-z])([A-Z])/g, "$1 $2"), +o.p.value.toFixed(4)]);
        return;
      }
      if (o.kind === "Pose") {
        parent = joint(o, parent);
        if (o.p.weight !== 0 && Number.isFinite(time)) {
          if (!keys.has(parent)) keys.set(parent, []);
          keys.get(parent).push({ time, pose: matrix(o.p.cframe), hold: o.p.easingstyle === 1 });
        }
      } else if (o.kind === "Folder" && seq.kind === "CurveAnimation") {
        parent = joint(o, parent);
        const l = channels(o);
        if (l.length) keys.set(parent, l);
      }
      for (const k of o.kids) walk(k, parent, time);
    };
    if (seq.kind === "CurveAnimation") walk(seq, null);
    else for (const f of frames) walk(f, null, f.p.time ?? 0);
    if (keys.size) {
      let duration = frames.reduce((d, f) => Math.max(d, f.p.time || 0), 0);
      for (const l of keys.values()) {
        l.sort((a, b) => a.time - b.time);
        duration = Math.max(duration, l.at(-1).time);
      }
      takes.push({ title: name(seq) || seq.kind, keys, duration });
    }
  }
  return { joints, takes, face };
}

// --== PREVIEW SKELETON ==--
// -= Connect the pivots, with a directional tip to show the last joint's rotation =-
function skeleton(root, joints, rig) {
  const dot = new THREE.SphereGeometry(0.095, 16, 10);
  const bone = new THREE.CylinderGeometry(0.035, 0.085, 1, 10).translate(0, 0.5, 0);
  const tip = new THREE.ConeGeometry(0.11, 0.36, 10).translate(0, 0.18, 0);
  const head = new THREE.SphereGeometry(0.36, 20, 14).scale(0.9, 1.1, 0.93).translate(0, 0.42, 0);
  const brow = new THREE.BoxGeometry(0.42, 0.095, 0.13).translate(0, 0.46, -0.29);
  const visor = plain({ color: 0x294156 });
  const colors = [0xe3edf6, 0x56dcc9, 0xffab73].map(color => plain({ color }));
  for (const j of joints) {
    const { node, parent } = j, up = parent?.node || root;
    const bind = rig.get(j.name), pre = bind?.pre || new THREE.Matrix4().makeTranslation(...offset(j));
    j.base = new THREE.Matrix4().multiplyMatrices(rig.get(parent?.name)?.post || new THREE.Matrix4(), pre);
    up.add(node);
    const material = colors[/^Left/.test(j.name) ? 1 : /^Right/.test(j.name) ? 2 : 0];
    const mesh = (geometry, group, label, paint = material) => {
      const m = new THREE.Mesh(geometry, paint);
      m.name = label; group.add(m); return m;
    };
    if (j.children.size === 1 && (!parent || /^(Root|HumanoidRootPart)$/.test(j.name))) continue;
    mesh(dot, node, j.name);
    if (parent?.drawn) {
      j.link = mesh(bone, up, j.name + " link");
      if (/UpperArm$/.test(j.name) && parent.children.has("Head")) j.link.position.y = j.base.elements[13];
    }
    j.drawn = true;
    if (j.name === "Head" && !j.children.size) {
      mesh(head, node, "Head shell");
      mesh(brow, node, "Visor", visor);
    } else if (!j.children.size) {
      const end = mesh(tip, node, j.name + " tip");
      if (/Hand$/.test(j.name)) end.rotation.x = Math.PI;
      if (/Foot$/.test(j.name)) end.rotation.x = -Math.PI / 2;
      if (joints.length <= 3) {
        mesh(tip, node, j.name + " X", colors[2]).rotation.z = -Math.PI / 2;
        mesh(tip, node, j.name + " Z", colors[1]).rotation.x = Math.PI / 2;
      }
    }
  }
}

// -= Animate each pivot in parent space and keep the connecting links on the moving pivots =-
function tracks(j, keys, first) {
  const times = [], pos = [], rot = [], lengths = [], turns = [];
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), m = new THREE.Matrix4();
  const add = (time, pose) => {
    m.multiplyMatrices(j.base, pose).decompose(p, q, s);
    times.push(time); pos.push(...p); rot.push(...q.normalize());
    if (j.link) {
      p.sub(j.link.position);
      lengths.push(1, p.length(), 1);
      turns.push(...q.setFromUnitVectors(axis, p.normalize()));
    }
  };
  for (const [i, k] of keys.entries()) {
    add(k.time, k.pose);
    const next = keys[i + 1]?.time;
    if (k.hold && next > k.time) add(next - Math.min(0.0001, (next - k.time) / 2), k.pose);
  }
  const out = [];
  const track = (node, property, values) => {
    if (first) node[property].fromArray(values);
    if (!values.every(Number.isFinite)) throw new Error("invalid Roblox joint transform");
    const Type = property === "quaternion" ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
    out.push(new Type(node.uuid + "." + property, times, values).optimize());
  };
  track(j.node, "position", pos); track(j.node, "quaternion", rot);
  if (j.link) { track(j.link, "scale", lengths); track(j.link, "quaternion", turns); }
  return out;
}

// -= Include the travel of a preview rig when framing the first shot =-
function fitMotion(root, clips, box) {
  const sample = new THREE.AnimationMixer(root);
  for (const clip of clips) {
    const action = sample.clipAction(clip).setLoop(THREE.LoopOnce, 1).play();
    action.clampWhenFinished = true;
    const steps = Math.min(120, Math.ceil(clip.duration * 24));
    for (let i = 1; i <= steps; i++) {
      sample.setTime(clip.duration * i / steps);
      box.expandByObject(root);
    }
    action.stop();
  }
  root.updateMatrixWorld(true);
}

// -= A pose can be a still, a facial expression or a playable clip =-
export function animation(sequences) {
  const { joints, takes, face } = collect(sequences);
  if (!takes.length) {
    if (face.length) return { details: { title: "Facial pose", description: name(sequences[0]), rows: face } };
    throw new Error("this animation has no supported pose or curve keys");
  }
  const root = new THREE.Group(), clips = [], rest = [{ time: 0, pose: new THREE.Matrix4() }];
  const rig = bindings(sequences[0].kids.find(o => o.kind === "AnimationRigData"));
  skeleton(root, joints, rig);
  for (const take of takes) {
    const list = joints.flatMap(j => tracks(j, take.keys.get(j) || rest, take === takes[0]));
    const moves = [...take.keys.values()].some(keys => keys.some(k => !k.pose.equals(keys[0].pose)));
    if (take.duration > 0 && moves) clips.push(new THREE.AnimationClip(take.title, take.duration, list));
  }
  const notes = ["Original meshes (preview rig only)"];
  if (face.length) notes.push("facial controls");
  const label = clips.length ? "Rig preview" : "Still pose";
  const title = takes.length > 1 ? "" : "  " + takes[0].title + (takes[0].duration ? "  " + +takes[0].duration.toFixed(3) + " s" : "");
  return { root, clips, notes, back: true, fitMotion: box => fitMotion(root, clips, box), label: label + title };
}
