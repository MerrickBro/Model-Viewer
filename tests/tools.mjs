// --== EVERY TOOL OF THE APP WINDOW, WITH REAL CLICKS ==--
import { createRequire } from "module";
import { execFile } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, "../web"), models = path.join(here, "models");
const { chromium } = createRequire(path.join(web, "package.json"))("playwright-core");
const port = process.env.CDP, shots = process.env.SHOTS || path.join(os.tmpdir(), "tool-shots"), box = port ? path.join(os.homedir(), "Downloads") : fs.mkdtempSync(path.join(os.tmpdir(), "saved-"));
const cross = path.join(here, "game/models/props/crate.mdl");
let bad = 0;
const check = (ok, what) => { console.log(ok ? "PASS" : "FAIL", what); if (!ok) bad++; };
fs.mkdirSync(shots, { recursive: true });

// -= The app on Windows, or the built page with a stand-in for the app =-
let browser, page;
if (port) {
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  page = browser.contexts()[0].pages()[0];
  await (await browser.newBrowserCDPSession()).send("Browser.setDownloadBehavior", { behavior: "default" });
} else {
  browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  page = await browser.newPage({ viewport: { width: 1400, height: 860 } });
  await page.addInitScript(() => { const l = []; (window.chrome ??= {}).webview = { postMessage() {}, addEventListener: (t, f) => l.push(f) }; window.fromApp = m => l.forEach(f => f({ data: m })); });
  const allow = { "Access-Control-Allow-Origin": "*" };
  await page.route("https://app.example/**", r => r.fulfill({ path: path.join(web, "dist", new URL(r.request().url()).pathname) }));
  await page.route("https://files.example/**", r => { const f = path.join(models, decodeURIComponent(new URL(r.request().url()).pathname).split("/").slice(2).join("/")); return fs.existsSync(f) ? r.fulfill({ path: f, headers: allow }) : r.fulfill({ status: 404, headers: allow }); });
  await page.goto("https://app.example/index.html");
  await page.waitForFunction(() => viewer.tools);
  const files = fs.readdirSync(models).filter(f => /\.\w+$/.test(f) && !f.endsWith(".json"));
  await page.evaluate(files => fromApp({ type: "folder", base: "https://files.example/1/", files, open: "ring.glb" }), files);
}
page.on("pageerror", e => check(false, `page error: ${e.message}`));
const run = (f, a) => page.evaluate(f, a), wait = ms => page.waitForTimeout(ms), shot = n => page.screenshot({ path: path.join(shots, `tool-${n}.png`) });
await page.waitForFunction(() => window.viewer?.tools && viewer.model && viewer.S.parts.length === 2, null, { timeout: 60000 });
await wait(500);

// --== MEASURE ==--
const ends = await run(() => {
  const o = viewer.S.parts.find(o => o.name === "Core"), g = o.geometry.attributes.position, V = o.position.constructor, l = [];
  for (let i = 0; i < g.count; i++) l.push(new V().fromBufferAttribute(g, i).applyMatrix4(o.matrixWorld));
  const top = Math.max(...l.map(p => p.y)), up = l.filter(p => p.y > top - 1e-4), far = (x, z) => up.reduce((a, b) => b.x * x + b.z * z > a.x * x + a.z * z ? b : a);
  const a = far(1, 1), b = far(-1, 1);
  return { a: viewer.tools.project(a, 0), b: viewer.tools.project(b, 0), d: a.distanceTo(b) };
});
await page.click("#t-measure");
for (const p of [ends.a, ends.b]) { await page.mouse.click(p.x + (p === ends.a ? -3 : 3), p.y + 3); await wait(200); }
const got = await run(() => viewer.tools.measure.length);
check(Math.abs(got - ends.d) < 1e-4, `measures an edge: ${got} of ${ends.d}`);
await shot("measure");
await page.click("#t-measure");

// --== CORNER CUBE ==--
await page.click("#cube i[title=FRONT]"); await wait(600);
let dir = await run(() => [...viewer.cam.matrixWorld.elements].slice(8, 11).map(Math.round));
check(dir.join() === "0,0,1", `the cube turns to the front: ${dir}`);
await page.keyboard.press("f"); await wait(600);

// --== SLICE ==--
const deep = () => run(() => viewer.mover.under(viewer.canvas.clientWidth / 2, viewer.canvas.clientHeight / 2).deep);
const whole = await deep();
await page.click("#t-slice"); await wait(300);
const cut = await deep();
check(cut > whole * 1.02, `a slice opens the model: surface at ${cut.toFixed(2)}, was ${whole.toFixed(2)}`);
await shot("slice");
await page.click("#t-slice");

// --== PARTS ==--
const wide = () => run(() => { const b = viewer.bounds(); return b.max.distanceTo(b.min); });
await run(() => { viewer.S.parts[1].position.y += 0.4; });
const near = await wide();
await page.click("#t-pull"); await page.focus("#pull-by"); await page.keyboard.press("End"); await wait(300);
const spread = await wide();
check(spread > near + 0.2, `pulls the parts apart: ${near.toFixed(2)} to ${spread.toFixed(2)}`);
await shot("pull");
await page.click("#t-pull");
await run(() => { viewer.S.parts[1].position.y -= 0.4; });
check(Math.abs(await wide() - near) < near * 0.2, "puts them back");
await page.click("#parts li:first-child span"); await page.click("#solo"); await wait(200);
check(await run(() => viewer.S.parts.filter(viewer.shown).length) === 1, "isolates a part");
await shot("isolate");
await page.click("#solo"); await page.keyboard.press("Escape");
check(await run(() => viewer.S.parts.filter(viewer.shown).length) === 2, "shows the rest again");

// --== ONE TEXTURE ==--
await page.selectOption("#tex", "map:map"); await wait(300);
check(await run(() => viewer.S.parts.some(o => o.material.isMeshBasicMaterial && o.material.map)), "shows one texture");
await shot("texture");
await page.keyboard.press("1");

// --== SAVE ==--
await page.click("#save");
const HEAD = { png: [0x89, 0x50], gif: [0x47, 0x49], mp4: [0, 0], glb: [0x67, 0x6c], obj: [0x50, 0x4b], stl: [0, 0] };
for (const kind of Object.keys(HEAD)) {
  const file = path.join(box, kind === "obj" ? "ring OBJ.zip" : `ring.${kind}`);
  fs.rmSync(file, { force: true });
  const coming = port ? null : page.waitForEvent("download", { timeout: 200000 });
  await page.click(`[data-save=${kind}]`);
  if (coming) await (await coming).saveAs(file);
  await wait(500);
  await page.waitForFunction(() => !viewer.tools.busy, null, { timeout: 180000 });
  for (let i = 0; i < 20 && !fs.existsSync(file); i++) await wait(500);
  await wait(500);
  const b = fs.existsSync(file) ? fs.readFileSync(file) : Buffer.alloc(0);
  check(b.length > 1000 && HEAD[kind].every((x, i) => b[i] === x), `saves ${kind}: ${b.length} bytes${kind === "mp4" ? b.includes("avc1") ? ", H.264" : ", VP9" : ""}`);
}
await page.click("#save");

// --== COMPARE ==--
const pair = name => page.waitForFunction(n => viewer.tools.pair?.name === n, name, { timeout: 60000 }).then(() => true, () => false);
await page.click("#t-pair");
await page.selectOption("#pair-with", { label: "dog.bbmodel" });
check(await pair("dog.bbmodel"), "puts a second model beside the first");
await wait(500); await shot("compare");
if (port) {
  await page.click("#pair-file");
  await new Promise(r => execFile("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(here, "pick.ps1"), cross], (e, out, err) => { console.log("PICK", out.trim(), err.trim()); r(); }));
  check(await pair("crate.mdl"), "compares with a file from another folder");
  await wait(500); await shot("compare-file");
}
await page.click("#t-pair"); await wait(300);
check(await run(() => !viewer.tools.pair && viewer.cam.aspect > 1), "goes back to one model");
await shot("end");

console.log(bad ? `${bad} FAILED` : "TOOLS PASSED");
port ? process.exit(bad ? 1 : 0) : await browser.close();
process.exitCode = bad ? 1 : 0;
