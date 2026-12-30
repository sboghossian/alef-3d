// npm run build: writes dist/demo.html and dist/overlay.html, each one file with nothing to download,
// and dist/alef-cast.js, the satchel Alef for pages that load three.js with a plain script tag.
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const here = (p) => new URL("../" + p, import.meta.url).pathname;
mkdirSync(here("dist"), { recursive: true });
for (const [js, html, out] of [["demo/page.js", "demo/page.html", "dist/demo.html"], ["demo/overlay.js", "demo/overlay.html", "dist/overlay.html"]]) {
  const r = await build({ entryPoints: [here(js)], bundle: true, minify: true, format: "iife", write: false });
  writeFileSync(here(out), readFileSync(here(html), "utf8").replace("/*JS*/", () => r.outputFiles[0].text.replaceAll("</script", "<\\/script")));
}

// The satchel body only uses the three.js it is handed, so this file is built without one and
// can sit in a plain script tag or be imported for its side effect.
const noThree = { name: "no-three", setup(b) {
  b.onResolve({ filter: /^three(\/|$)/ }, () => ({ path: "three", namespace: "none" }));
  b.onLoad({ filter: /.*/, namespace: "none" }, () => ({ contents: "module.exports = {};", loader: "js" }));
} };
await build({ stdin: { contents: 'import { AlefCast } from "./src/alef3d.js"; globalThis.AlefCast = AlefCast;', resolveDir: here(".") }, bundle: true, minify: true, format: "iife", plugins: [noThree], outfile: here("dist/alef-cast.js"), logLevel: "error" });
