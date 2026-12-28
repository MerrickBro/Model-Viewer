// --== ROBLOX EXPANSION IN THE BUILT VIEWER ==--
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";

const { chromium } = createRequire(new URL("../web/package.json", import.meta.url))("playwright-core");
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : process.platform === "win32" ? { channel: "msedge" } : {});
const xml = items => '<?xml version="1.0"?><roblox version="4">' + items + '</roblox>';
const item = (kind, props, kids = "") => `<Item class="${kind}"><Properties>${props}</Properties>${kids}</Item>`;
const name = s => `<string name="Name">${s}</string>`;
const data = (key, b) => `<BinaryString name="${key}">${b.toString("base64")}</BinaryString>`;

// -= Two frames stored out of order =-
function frame(time, x) {
  const pose = `<CoordinateFrame name="CFrame"><X>${x}</X><R00>1</R00><R11>1</R11><R22>1</R22></CoordinateFrame>`;
  return item("Keyframe", `<float name="Time">${time}</float>`, item("Pose", name("Pivot") + pose));
}

// -= Linear curve from 0 to 4 over one second =-
function curve() {
  const b = Buffer.alloc(52);
  b.writeUInt32LE(2, 0); b.writeUInt32LE(2, 4);
  b[8] = b[22] = 1; b.writeFloatLE(4, 24);
  b.writeUInt32LE(1, 36); b.writeUInt32LE(2, 40); b.writeUInt32LE(2400, 48);
  const x = item("FloatCurve", name("X") + data("ValuesAndTimes", b));
  return item("CurveAnimation", name("Slide"), item("Folder", name("Pivot"), item("Vector3Curve", name("Position"), x)));
}

try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(new URL("../web/dist/index.html?ext=roblox", import.meta.url).href);
  await page.waitForFunction(() => window.viewer?.tools);

  // -= Load through the file pool, play half a second and inspect the visible result =-
  const open = (file, bytes) => page.evaluate(async ([file, encoded]) => {
    const v = window.viewer, $ = id => document.getElementById(id);
    const body = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
    v.files.addLocal([[file, new File([body], file)]]);
    await v.show(v.files.find(file));
    if ($("msg").textContent) throw new Error($("msg").textContent);
    const clip = v.model?.clips[0], pivot = v.model?.root.getObjectByName("Pivot");
    const start = pivot?.position.x;
    if (clip) { $("play").click(); v.step(0.5); $("play").click(); }
    return { parts: v.S.parts.map(o => o.name), details: $("details").hidden ? "" : $("details").textContent,
      duration: clip?.duration, start, end: pivot?.position.x, play: !$("anim").hidden, label: $("stats").textContent };
  }, [file, Buffer.from(bytes).toString("base64")]);

  for (const ext of ["rbxm", "rbxmx"]) {
    const house = fs.readFileSync(new URL(`models/house.${ext}`, import.meta.url));
    const m = await open("house." + ext, house);
    assert.equal(m.parts.length, 9);
    assert.match(m.label, /^1,408 TRIANGLES/);
    if (ext === "rbxmx") {
      const mesh = house.toString().match(/<SharedString md5="k6">([^<]+)</)[1];
      const union = xml(item("PartOperationAsset", data("MeshData", Buffer.from(mesh, "base64"))));
      assert.deepEqual((await open("union.rbxmx", union)).parts, ["Union"]);
    }
  }
  for (const ext of ["rbxl", "rbxlx"]) {
    const place = fs.readFileSync(new URL(`models/parts.${ext}`, import.meta.url));
    assert.deepEqual((await open("parts." + ext, place)).parts, ["Displayed"]);
  }

  const motion = xml(item("KeyframeSequence", name("Travel"), frame(1, 4) + frame(0, 0)));
  for (const source of [motion, xml(curve())]) {
    const m = await open("motion.rbxmx", source);
    assert.ok(m.play && m.parts.length);
    assert.deepEqual([m.duration, m.start, m.end], [1, 0, 2]);
  }
  const still = await open("still.rbxmx", xml(item("KeyframeSequence", name("Still"), frame(0, 2) + frame(1, 2))));
  assert.ok(!still.play && still.parts.length && still.start === 2);

  const pose = item("NumberPose", name("JawDrop") + '<double name="Value">0.75</double>');
  const face = await open("face.rbxmx", xml(item("KeyframeSequence", name("Smile"), item("Keyframe", "", pose))));
  assert.ok(!face.play && !face.parts.length && face.details.includes("Jaw Drop0.75"));
  const ids = Buffer.concat([Buffer.from([0, 3]), Buffer.from("123"), Buffer.from([3]), Buffer.from("456" + "f".repeat(32))]);
  const mask = await open("mask.rbxmx", xml(item("HiddenSurfaceRemovalAsset", data("HSRMeshIdData", ids))));
  assert.match(mask.details, /123.*456/);
  assert.ok(!mask.details.includes("ffff"));
  const ref = await open("ref.rbxmx", xml(item("Animation", name("Run") + '<Content name="AnimationId"><url>rbxassetid://123</url></Content>')));
  assert.match(ref.details, /Runrbxassetid:\/\/123/);
  assert.equal((await open("again.rbxmx", motion)).details, "");
  assert.deepEqual(errors, []);
  console.log("Roblox models, places, keyframes, curves and asset details passed");
} finally {
  await browser.close();
}
