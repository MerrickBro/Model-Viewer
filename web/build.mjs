// --== ONE-FILE PAGE BUILD ==--
import { build } from "esbuild";
import fs from "fs";

const js = await build({ entryPoints: ["src/main.js"], bundle: true, minify: true, format: "iife", write: false, target: "es2022", legalComments: "none" });
const code = js.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const font = fs.readFileSync("3270.woff2").toString("base64");
const css = fs.readFileSync("src/style.css", "utf8").replace("FONT_DATA", () => `data:font/woff2;base64,${font}`);
const page = fs.readFileSync("src/index.html", "utf8")
  .replace("/*STYLE*/", () => css)
  .replace("/*SCRIPT*/", () => code);
fs.mkdirSync("dist", { recursive: true });
fs.writeFileSync("dist/index.html", page);
console.log(`dist/index.html ${(page.length / 1024).toFixed(0)} KB`);
