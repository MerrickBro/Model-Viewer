// --== MTL MATERIALS ==--
import * as THREE from "three";

// -= Text to a list of materials =-
export function parseMtl(text) {
  const out = {};
  let m = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim(), i = line.search(/\s/);
    if (!line || line[0] === "#" || i < 0) continue;
    const key = line.slice(0, i).toLowerCase(), rest = line.slice(i).trim();
    if (key === "newmtl") m = out[rest] = { name: rest };
    else if (m) m[key] = rest;
  }
  return out;
}

// -= File name after any map options such as -bm 0.5 =-
function mapFile(v) {
  if (!v) return null;
  let s = v, m;
  while ((m = s.match(/^-(blendu|blendv|boost|cc|clamp|imfchan|mm|o|s|t|texres|type|bm)((?:\s+(?:on|off|-?[\d.]+(?=\s)|sphere|cube_\w+|[rgbmlz](?=\s))){1,3})\s+/i))) s = s.slice(m[0].length);
  return s.trim();
}

// -= One material; Roblox writes its colors in linear light =-
export function makeMaterial(d, roblox, files) {
  const num = s => (s || "").split(/\s+/).map(Number), out = new THREE.MeshStandardMaterial({ name: d.name, side: THREE.DoubleSide });
  const kd = num(d.kd);
  if (kd.length >= 3 && kd.every(Number.isFinite)) out.color.setRGB(kd[0], kd[1], kd[2], roblox ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace);
  else out.color.set(0xb4bcc4);
  const ns = parseFloat(d.ns), pr = parseFloat(d.pr), pm = parseFloat(d.pm);
  out.roughness = Number.isFinite(pr) ? pr : Number.isFinite(ns) ? THREE.MathUtils.clamp(Math.sqrt(2 / (ns + 2)), 0.12, roblox ? 0.7 : 0.85) : 0.7;
  if (Number.isFinite(pm)) out.metalness = pm;

  const kdMap = mapFile(d.map_kd), dMap = mapFile(d.map_d), bump = mapFile(d.norm || d.map_bump || d.bump || d.map_kn), ke = num(d.ke);
  if (kdMap) {
    out.map = files.texture(kdMap, true);
    if (out.map && !roblox && kd.length >= 3 && kd[0] + kd[1] + kd[2] === 0) out.color.set(0xffffff);
  }
  if (dMap && !(roblox && dMap === kdMap)) {
    if (dMap === kdMap) { if (out.map) out.alphaTest = 0.5; }
    else if ((out.alphaMap = files.texture(dMap, false))) out.alphaTest = 0.5;
  }
  if (bump) {
    const t = files.texture(bump, false);
    if (t && (d.norm || d.map_kn || /n(or)?(m(a?l)?)?(map)?\.\w+$/i.test(bump))) out.normalMap = t;
    else if (t) out.bumpMap = t;
  }
  if (ke.length >= 3 && ke[0] + ke[1] + ke[2] > 0) out.emissive.setRGB(ke[0], ke[1], ke[2], THREE.SRGBColorSpace);
  if (mapFile(d.map_ke)) { out.emissiveMap = files.texture(mapFile(d.map_ke), true); if (out.emissiveMap && !out.emissive.getHex()) out.emissive.set(0xffffff); }
  let a = parseFloat(d.d);
  if (!Number.isFinite(a) && d.tr !== undefined) a = 1 - parseFloat(d.tr);
  if (a < 1) { out.opacity = Math.max(a, 0.05); out.transparent = true; out.depthWrite = a > 0.9; }
  return out;
}
