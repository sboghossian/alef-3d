// npm run build: writes dist/demo.html and dist/overlay.html, each one file with nothing to download.
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const here = (p) => new URL("../" + p, import.meta.url).pathname;
mkdirSync(here("dist"), { recursive: true });
for (const [js, html, out] of [["demo/page.js", "demo/page.html", "dist/demo.html"], ["demo/overlay.js", "demo/overlay.html", "dist/overlay.html"]]) {
  const r = await build({ entryPoints: [here(js)], bundle: true, minify: true, format: "iife", write: false });
  writeFileSync(here(out), readFileSync(here(html), "utf8").replace("/*JS*/", () => r.outputFiles[0].text.replaceAll("</script", "<\\/script")));
}
