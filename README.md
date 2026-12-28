# Alef in 3D

Alef is a small furry character for the desktop. He has nine moods, walks, waves, talks, follows the mouse and reacts when you poke him. He is drawn entirely in code with [three.js](https://threejs.org): there are no model files or textures to load.

![Alef's nine moods](docs/nine-moods.jpg)

He started as a pixel mascot that lives on a Mac screen and shows what coding sessions are doing. This repo holds the 3D character only, not the Mac app.

## Try him

Download [`dist/demo.html`](dist/demo.html) and open it in a browser. It is one file and works offline. Drag to turn him, click to poke him.

## Use him in your page

```sh
npm install three github:sboghossian/alef-3d
```

```js
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { createAlef, lightScene } from "alef-3d";

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setSize(400, 400);
document.body.append(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 100);
camera.position.set(0, 1.6, 9);
camera.lookAt(0, 1.1, 0);
lightScene(scene, renderer, RoomEnvironment);

const alef = createAlef({ detail: 1 });
scene.add(alef.object);
alef.set({ mood: "proud" });

let last = performance.now();
renderer.setAnimationLoop((now) => {
  alef.step(Math.min(0.1, (now - last) / 1000));
  last = now;
  renderer.render(scene, camera);
});
```

### `createAlef(options)`

| Option | Default | What it does |
|---|---|---|
| `tint` | `"alef"` | Colour pair from `TINTS`: `alef`, `local`, `project`, `routine` |
| `detail` | `1` | 0 to 1. More fur and more triangles. Use about 0.3 for a small helper |
| `size` | `1` | Scale |
| `above` | by mood | What floats over his head: `bolt`, `bulb`, `bang`, `check`, `heart`, `stars`, `fire`, `zzz`, `flag`, `clock` |

It returns an object with:

- `object`: add this to your scene.
- `set({ mood, walk, wave, talk, look, track })`: change what he is doing. `walk` goes from -1.5 (running left) to 1.5 (running right). `look` is `[x, y]`, each from -1 to 1, and is used while `track` is true.
- `step(seconds)`: move the animation on. Call it once per frame.
- `poke(point)`: he squashes and the fur parts. Pass a point in the space of `body`, or `null`.

The moods are `happy`, `thinking`, `working`, `alert`, `proud`, `sad`, `worried`, `stressed` and `sleepy`.

## Put him on a desktop

[`dist/overlay.html`](dist/overlay.html) is a transparent 150 by 150 point page for a web view. Load it in a clear `WKWebView`, move the view around the screen, and call `alefSet({ mood: "working", walk: 0.7 })`. Send `{ on: false }` when he is hidden, so he stops drawing.

For a crowd, `npm run bake` draws each helper loop to a WebP strip in `dist/helpers`, so many helpers cost no live 3D.

## Build

```sh
npm install
npm run build   # dist/demo.html and dist/overlay.html
npm run bake    # needs a browser: npx playwright install chromium, or set CHROMIUM to one you have
```

## Speed

At `detail: 1` he is about 550,000 triangles, most of them fur. `detail` is the setting to lower on a slow machine.

## Licence

MIT. The built pages in `dist` include three.js, also MIT.
