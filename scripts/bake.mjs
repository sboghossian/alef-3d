// npm run bake: dist/helpers/<kind>-<state>-<stand|walk>.webp and dist/helpers/strips.json
import { build } from "esbuild"; import { createRequire } from "node:module"; import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const here = (p) => new URL("../" + p, import.meta.url).pathname; mkdirSync(here("dist/helpers"), { recursive: true });
const js = (await build({ entryPoints: [here("scripts/bake.js")], bundle: true, format: "iife", write: false })).outputFiles[0].text;
const jobs = []; for (const [k, ss] of [["local", ["busy", "idle", "needsYou", "done"]], ["project", ["busy", "idle", "needsYou", "done"]], ["routine", ["failed", "scheduled"]]]) for (const s of ss) for (const w of [false, true]) jobs.push([k, s, w]);
const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] }), strips = {}; let box;
await Promise.all([0, 1, 2].map(async () => {
  const p = await b.newPage(); p.on("pageerror", (e) => { throw e; }); await p.setContent("<body></body>"); await p.addScriptTag({ content: js }); box = await p.evaluate(() => window.BOX);
  for (let j; (j = jobs.shift()); ) { const o = await p.evaluate((a) => window.bake(...a), j), name = `${j[0]}-${j[1]}-${j[2] ? "walk" : "stand"}`; writeFileSync(here(`dist/helpers/${name}.webp`), Buffer.from(o.data, "base64")); strips[name] = { frames: o.frames, fps: +o.fps.toFixed(3) }; }
}));
await b.close();
writeFileSync(here("dist/helpers/strips.json"), JSON.stringify({ ...box, strips: Object.fromEntries(Object.entries(strips).sort()) }, null, 1) + "\n");
