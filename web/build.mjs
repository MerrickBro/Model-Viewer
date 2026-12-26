// --== PAGE AND EXPANSIONS BUILD ==--
import { build } from "esbuild";
import fs from "fs";

const base = { bundle: true, minify: true, format: "iife", write: false, target: "es2022", legalComments: "none" };

// -= Expansions share the page's own three.js =-
const shared = { name: "shared", setup(b) {
  b.onResolve({ filter: /^three$/ }, () => ({ path: "three", namespace: "kit" }));
  b.onLoad({ filter: /.*/, namespace: "kit" }, () => ({ contents: "module.exports = window.viewerKit.THREE;" }));
  b.onResolve({ filter: /^(fs|path|crypto)$/ }, a => ({ path: a.path, namespace: "none" }));
  b.onLoad({ filter: /.*/, namespace: "none" }, () => ({ contents: "" }));
} };

const js = await build({ ...base, entryPoints: ["src/main.js"] });
const code = js.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const font = fs.readFileSync("3270.woff2").toString("base64");
const css = fs.readFileSync("src/style.css", "utf8").replace("FONT_DATA", () => `data:font/woff2;base64,${font}`);
const page = fs.readFileSync("src/index.html", "utf8")
  .replace("/*STYLE*/", () => css)
  .replace("/*SCRIPT*/", () => code);
fs.rmSync("dist", { recursive: true, force: true });
fs.mkdirSync("dist/ext", { recursive: true });
fs.writeFileSync("dist/index.html", page);
console.log(`dist/index.html ${(page.length / 1024).toFixed(0)} KB`);

const tools = await build({ ...base, entryPoints: ["src/tools.js"], plugins: [shared], loader: { ".css": "text", ".html": "text" } });
fs.writeFileSync("dist/tools.js", tools.outputFiles[0].text);
console.log(`dist/tools.js ${(tools.outputFiles[0].text.length / 1024).toFixed(0)} KB`);

for (const f of fs.readdirSync("src/ext")) {
  const out = await build({ ...base, entryPoints: [`src/ext/${f}`], plugins: [shared] });
  fs.writeFileSync(`dist/ext/${f}`, out.outputFiles[0].text);
  console.log(`dist/ext/${f} ${(out.outputFiles[0].text.length / 1024).toFixed(0)} KB`);
}
fs.copyFileSync("node_modules/occt-import-js/dist/occt-import-js.wasm", "dist/ext/occt-import-js.wasm");
for (const f of ["license.occt-import-js.txt", "license.occt.txt"]) fs.copyFileSync(`node_modules/occt-import-js/dist/${f}`, `dist/ext/cad.${f}`);
