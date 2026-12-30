# Alef in 3D

Alef is a small furry character for the desktop. He comes in two bodies, fur and satchel, has fourteen moods, walks, waves and talks. The fur one notices your pointer and loses interest when it stays still, and you can stroke him, pick him up and drop him. He is drawn entirely in code with [three.js](https://threejs.org): there are no model files or textures to load.

![The fur body](docs/nine-moods.jpg)

![The satchel body in its fourteen moods](docs/satchel-moods.jpg)

He started as a pixel mascot that lives on a Mac screen and shows what coding sessions are doing. This repo holds the 3D character only, not the Mac app.

## Try him

Download [`dist/demo.html`](dist/demo.html) and open it in a browser. It is one file and works offline. Move near him, click to poke him, move across him to stroke him, drag him to pick him up, drag beside him to turn him.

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
| `seed` | none | Fur only. A number. The same seed and the same steps give the same motion. `random` takes your own function instead |
| `calm` | `false` | Fur only. No idle glances, weight shifts or hops of attention. Used for reduced motion and for the baked loops |
| `above` | by mood | What floats over his head: `bolt`, `bulb`, `bang`, `check`, `heart`, `stars`, `fire`, `zzz`, `flag`, `clock`, `ask`, `party`, `huff`, `flake`, or `null` |
| `look` | `"fur"` | `"satchel"` gives the smooth clay body with a bag, a rolled canvas and a brush |
| `kit` | none | Satchel only: `courier`, `diver`, `guide` or `driver` |
| `colors` | from `tint` | `[body, shade]`. The satchel body also takes `{ skin, limb, pack, flap, ... }` |
| `half`, `power`, `eye` | the usual shape | Half sizes of the body, how boxy it is, and where the eyes sit |
| `skin` | fur | Fur only: `(geometry, color, isFace) => object` to use your own materials |
| `shadow` | `true` | `false` removes the soft shadow (fur) or shadow casting (satchel) |
| `material`, `linear`, `paper` | | Satchel only: your own vertex-colour material, colours converted to linear, flat paper facets |

It returns an object with:

- `object`: add this to your scene. `torso`, `rig`, `arms`, `legs`, `half` and `front(x, y)` let you hang things on him.
- `set({ mood, walk, wave, talk, look, track, sit, swim })`: change what he is doing. `sit` is true or false, `swim` goes from 0 to 1. `walk` goes from -1.5 (running left) to 1.5 (running right). `look` is `[x, y]`, each from -1 to 1,. While `track` is true the fur body treats it as something that has his attention.
- `set({ held: true, at: [x, y] })`: pick the fur body up. `at` is where to hold him, in model units from his spot; leave it out to hang him where he is. `held: false` drops him, and he walks back.
- `set({ held: true, sway })`: swing him without moving him, for when something else moves the view. `sway` is the sideways speed, about -20 to 20.
- `step(seconds)`: move the animation on. Call it once per frame.
- `poke(point)`: he squashes, rocks away and the fur parts. Pass a point in the space of `body`, or `null`.
- `pet(point)` and `pose()`: fur only. Call `pet` as a hand moves over him; after a short stroke he shuts his eyes and leans into it. `pose` gives a few numbers about how he stands now.
- `dispose()`: frees his geometries and materials and takes him out of the scene.

On the fur body a change of `mood` takes a moment to show: he crouches first (about 0.2 seconds, or a yawn of 0.9 seconds before sleeping).

The moods are `happy`, `thinking`, `working`, `alert`, `proud`, `sad`, `worried`, `stressed`, `sleepy`, `calm`, `curious`, `cheer`, `cross` and `cold`. `grim` means `cross` and `delighted` means `cheer`. Every mood works on both bodies.

`MOODS` grew from nine to fourteen in version 0.2. If your code keeps a label for each entry, add the five new ones.

### `AlefCast(THREE, options)`

For a world that drives him from its own clock, on its own copy of three.js:

```js
import { AlefCast } from "alef-3d";
const a = AlefCast(THREE, { kit: "courier", linear: true });
scene.add(a.root);                 // he stands on y = 0, faces +z, about 1.65 tall
a.idle(t, wave, nod);              // or a.walk(t, phase, speed), a.sit(t, lean, hold, wave), a.swim(t, kick, wave)
a.set({ mood: "curious" });        // shows from the next pose call
a.dispose();
```

He starts `calm` with nothing over his head. `dist/alef-cast.js` is this satchel body alone, built without three.js: load it with a plain script tag (or import it for its side effect) and call the global `AlefCast(THREE, options)` with any three.js from r128 on. In that file moods change his face and body; the hard hat and the floating things need the module.

## Put him on a desktop

[`dist/overlay.html`](dist/overlay.html) is a transparent 150 by 150 point page for a web view. Load it in a clear `WKWebView`, move the view around the screen, and call `alefSet({ mood: "working", walk: 0.7 })`. Send `{ on: false }` when he is hidden, so he stops drawing.

For a crowd, `npm run bake` draws each helper loop to a WebP strip in `dist/helpers`, so many helpers cost no live 3D.

## Build

```sh
npm install
npm run build   # dist/demo.html, dist/overlay.html and dist/alef-cast.js
npm test        # the motion, in node, no graphics chip needed
npm run bake    # needs a browser: npx playwright install chromium, or set CHROMIUM to one you have
```

## Speed

At `detail: 1` he is about 550,000 triangles, most of them fur. `detail` is the setting to lower on a slow machine. The motion itself is a few microseconds a step.

## Licence

MIT. The built pages in `dist` include three.js, also MIT.
