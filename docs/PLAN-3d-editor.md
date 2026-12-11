# Plan: 3D editor (toggle 2D / 3D)

Status: **done in 0.6.0.** Deviations: grouping (Ctrl/Cmd+G) is left for later; the glTF *loader* isn't vendored because importing models is out of scope; Pan has no letter key (H hides, as planned), use Space or the Pan tool; the test-page build joins three.js with a small standard-library linker instead of a bundler; the 3D view draws only when something changes (needed for battery life and for the software-rendered test browser). Run this **after** `docs/PLAN-brushes-erasers-transform.md` (that plan ships 0.5.0; this one ships 0.6.0). Written to be executed by a fresh Claude session (Opus) on branch `claude/determined-planck-u94w9l`, from this file and the code alone.

## What the owner asked for

> Add a 3D editor (creating objects in 3D like garments or objects). It should be a toggle on and off.

So: a **2D | 3D switch** in the top bar. 3D replaces the drawing stage with a 3D viewport inside the same studio, with the same tool strip, options bar, panels and Send. Switching back to 2D returns the drawing exactly as it was, and switching to 3D again returns the scene exactly as it was.

## Ground rules

- Read `CLAUDE.md` first. **Screenshot every changed screen and send them to the owner.** Validate and test before each commit. No CDN code: vendor everything.
- 2D code stays in `app.js`. Put the 3D editor in **its own module, `sketchpad/studio3d.js`**, loaded only when the owner first switches to 3D (dynamic `import()` in the page; this is page code, not the hooks module, so dynamic import is allowed). A person who never opens 3D downloads none of it.
- Be honest in the UI and README about what this is. It is a **3D design and lighting studio**: build forms from primitives and from your own 2D shapes, light them, and render views to draw over. It is **not** a cloth simulator (no draping or falling fabric) and not a sculpting or mesh-editing tool like Blender, CLO3D or Marvelous Designer. Don't promise those.
- Stylus, touchpad and mouse must all work: everything goes through pointer events. A stylus behaves like a mouse in 3D.

## Step 0: vendor three.js

- Use **three 0.186.1** (released 2026-09-24; `0.187.0` is newer but recent, so prefer the patched 0.186 line). Before vendoring, re-check with `npm view three time` that the chosen version is at least two weeks old and hasn't been withdrawn.
- `npm pack three@0.186.1` into a scratch folder. Copy into `sketchpad/vendor/three-0.186.1/`:
  - `build/three.module.min.js`
  - from `examples/jsm/`: `controls/OrbitControls.js`, `controls/TransformControls.js`, `exporters/GLTFExporter.js`, `loaders/GLTFLoader.js`, `environments/RoomEnvironment.js`, and whatever those import (follow their `import` lines; include only what's needed)
- Add the MIT licence to `vendor/LICENSES.txt` with the version and paths.
- The addons import the bare name `'three'`. Add an **import map** to `index.html` mapping `three` → `./vendor/three-0.186.1/three.module.min.js` and `three/addons/` → `./vendor/three-0.186.1/addons/`.
- **Server:** add each served file to the fixed `FILES` list in `server.py` (type `text/javascript`). This is the only kind of server change allowed: a longer fixed list, no directory serving.

## Step 1: the toggle and the shell

- **Top bar:** a segmented **2D | 3D** switch, styled like the Sheet | Infinite switch, which it sits beside. Shortcut: **Ctrl/Cmd+Alt+3**, shown in the tooltip. Not Tab, which Photoshop uses to hide panels. In 3D, hide the Sheet | Infinite switch.
- **Switching:** hide `#stage` and show a `#stage3d` canvas in the same grid area; swap the tool strip, options bar and right panels to their 3D versions; keep the Color panel (shared). The 2D document, history and autosave are untouched. 3D has its own history and its own autosave key, `drampt.scene.v1`.
- **First switch:** load `studio3d.js` and three.js and show "Loading 3D…". If loading fails, switch back to 2D with a clear message.
- Remember which mode was last used, in `localStorage` key `drampt.mode`.

## Step 2: viewport and navigation

- WebGLRenderer, antialiased, `devicePixelRatio`, ACES tone mapping, sRGB output, shadows on (PCFSoft).
- **Scene default:** a light neutral background, an infinite-looking ground (a large plane with `ShadowMaterial` so only shadows show), and a subtle grid that fades with distance.
- **Navigation:** right-drag to orbit, middle-drag or Space+drag to pan, wheel or pinch to zoom (OrbitControls with `enableDamping`). Touchpad: two-finger scroll pans; pinch zooms. **F** frames the selection, or everything if nothing is selected.
- **View buttons** in the options bar: Perspective, Front, Back, Left, Right, Top (orthographic for the five fixed views), like Blender's numpad views. The current view is named in the status bar.

## Step 3: create objects

**Add** menu (a button in the options bar, and shortcut **Shift+A** as in Blender):

- **Primitives:** Box, Sphere, Cylinder, Cone, Torus, Plane, Capsule. Each is created at the centre of the view, sitting on the ground.
- **Dress form:** a procedural mannequin torso (a lathe of a bust/waist/hip profile on a stand), so garments have a body to sit on with no external asset. Options: bust, waist and hip (cm), torso height. Then scale to fit: 1 unit = 1 cm.
- **From your drawing** (the bridge from 2D). Choose a **closed** path or brush outline from the 2D sheet; the Add menu lists the selected 2D item, or offers "Pick in 2D…", which flips to 2D for one click. Turn it into:
  - **Extrude:** a flat panel with thickness, for collars, cuffs, pattern pieces, hardware
  - **Inflate:** a puffy, padded form that bulges in the middle and is thin at the edges, like a quilted panel or puffer chamber. Triangulate the shape with three's `ShapeGeometry` at high resolution, then lift each vertex by `thickness × sqrt(distance-to-edge / max)`; mirror for the back; merge
  - **Revolve:** spin the path around a vertical axis, for skirts, sleeves, bottles and hat crowns (`LatheGeometry` from the path's right half)

  Keep the source 2D path in the object's data so **Rebuild** in Properties can redo it after the drawing changes.
- **Symmetry:** an object can carry **Mirror X** (a live mirrored copy across the centre plane, like Blender's Mirror modifier), toggled in Properties. It matches the 2D butterfly symmetry.

## Step 4: select and transform

- **Select (V):** click an object; Shift-click to add; click empty space to clear. Selection outline: an accent-coloured outline on the selected object.
- **Gizmo:** TransformControls with **W** Move, **E** Rotate, **R** Scale. **Ctrl/Cmd+T** also turns on the gizmo, for consistency with 2D Free Transform. Hold **Ctrl** to snap: 1 cm, 15°, 10 %.
- **Delete / Backspace** removes; **Ctrl/Cmd+D** duplicates; **H** hides; **Alt+H** shows all.
- **Ctrl/Cmd+Z / Shift+Ctrl/Cmd+Z:** undo and redo over a JSON snapshot of the scene description. Keep your own small description per object (type, parameters, transform, material, data); don't use three's full `toJSON`. That keeps snapshots small and the format stable for autosave.

## Step 5: materials

- Colour from the shared **Color** panel recolours the selection.
- **Finish** presets in Properties, as `MeshPhysicalMaterial` settings:
  - **Matte cotton:** roughness 0.95, sheen 0.3
  - **Satin:** roughness 0.35, sheen 1, sheenRoughness 0.3
  - **Leather:** roughness 0.55, clearcoat 0.2
  - **Denim:** roughness 0.9, with a generated twill normal map (a canvas texture of diagonal lines)
  - **Rubber:** roughness 0.7
  - **Metal hardware:** metalness 1, roughness 0.25
  - **Sheer:** transmission 0.6, roughness 0.4, thickness 0.2, double-sided
- **Fabric image:** paste or drop an image while an object is selected to use it as the colour texture, with a Scale slider for repeat. That gives fabric swatches and prints.

## Step 6: lights and shadows

- **Lighting presets** (options bar or Properties when nothing is selected):
  - **Studio:** RoomEnvironment plus a soft key light with shadows
  - **Sun:** a hard directional light with crisp shadows; Angle and Height sliders
  - **Runway:** two spots from the front plus a cool rim light
  - **Flat:** ambient only, for clean reference renders
- **Add light** (in the Add menu): Sun, Spot, Point. Lights show as small handles you can select and move with the gizmo. Properties: colour, intensity, shadow on or off, softness (shadow radius); spot angle and penumbra.
- Shadows fall on the ground and on other objects. The ground can be hidden ("Floating").

## Step 7: panels

- **Outliner** replaces Layers in 3D: a list of objects and lights, with the same row design (eye, lock, double-click to rename), and the same buttons for delete, duplicate and group (Ctrl/Cmd+G).
- **Properties** (below the Outliner):
  - **Object:** position, rotation and scale fields (cm, °, %); for "From your drawing" objects, thickness/depth and Rebuild; Mirror X; Finish
  - **Light:** the light's settings
  - **Nothing selected:** Lighting preset, background colour, ground on or off

## Step 8: render, copy, send, and back to 2D

- **Copy PNG (Ctrl/Cmd+C):** render the current view at 2× to PNG. **Copy SVG (Ctrl/Cmd+Shift+C):** an SVG that embeds the render, the same rule as pasted pictures in 2D.
- **Send:** saves the render as PNG and SVG as today, **plus the model as `.glb`** (GLTFExporter, binary) beside them, so the project gets `sketch-….png`, `.svg` and `.glb`.
  - **Server:** accept an optional `glb` (base64) in the POST body. Check it starts with the glTF magic `glTF`, cap it at 30 MB, and write it with the same stem. Print `"glb"` in the `SAVED` line.
  - **Mod:** `deliver()` mentions the `.glb` path when present, and `types/index.d.ts` gets `glb?: string`. Keep the `Shaped` tag in step: bump it to `'sketch-2'`.
- **Send to 2D**, a button in the 3D options bar: renders the current view and places it on a **new image layer** in the 2D sheet (inside the scope if one is set), then switches to 2D. This is the core fashion workflow: pose the form, light it, flip to 2D and draw the garment over it.
- **Scope in 3D:** the render uses the viewport's aspect ratio. If a 2D scope is set, show a matching frame overlay in 3D and render only that frame, so "Send to 2D" lines up.

## Step 9: tests

Add `tools/e2e/3d.js`. Playwright Chromium has WebGL through SwiftShader; if WebGL is unavailable, the test must say so and stop, never fake a pass. Check:

- The toggle: 2D sheet content is unchanged after 2D → 3D → 2D.
- Shift+A: each primitive and the dress form add one object; the Outliner lists them.
- From your drawing: draw a closed pen path in 2D, then Extrude, Inflate and Revolve each give a mesh with a non-zero bounding box.
- The gizmo: W, E and R change the transform, and undo restores it.
- Finish presets and lighting presets change material and light values.
- Send writes `.png`, `.svg` and `.glb`, and the `.glb` starts with `glTF`.
- Send to 2D adds one image layer in 2D.
- Reload restores the scene (autosave).

Also run `claude plugin validate ./plugins/drampt` and `claude plugin test ./plugins/drampt`, and extend `tests/drampt.test.tsx` for a `SAVED` line with a `glb`.

## Step 10: test page

Rebuild the owner's test page (the existing artifact `https://claude.ai/artifact/2r8u2raxs7GoyBbMHnn2Bh`; read it first in a new session, then publish to that `url`) with `tools/build-test-page.py`. The build must also inline three.js and the addons:

- turn the import map's modules into inline module scripts, or bundle them with a small concatenation step; no CDN
- check the page stays under 16 MB
- in the test page, **Send** in 3D asks Claude about the render (images capability), as 2D does

## Step 11: screenshots (required)

At `deviceScaleFactor: 2`, send the owner:

1. the 2D | 3D switch in both states
2. the 3D studio with a dress form, two primitives and the Studio lighting preset: the tool strip, options bar, Outliner and Properties all visible
3. a 2D closed shape and its Extrude, Inflate and Revolve results side by side
4. the gizmo in Move, Rotate and Scale modes
5. finish presets on one object (cotton, satin, leather, denim, metal, sheer)
6. lighting presets (Studio, Sun, Runway) with visible shadows
7. Send to 2D: the render on a new layer with drawing over it
8. the three files Send saved

## Step 12: ship

Bump to **0.6.0**. README additions:

- the 2D | 3D toggle
- the 3D tools table: Select, Move/Rotate/Scale, Add, Shift+A, F, view buttons
- "From your drawing" (Extrude, Inflate, Revolve)
- finishes and lighting
- Send now also saves a `.glb`
- an honest "What 3D isn't" line: no cloth simulation, no sculpting
- three.js in the vendor list

Commit and push to `claude/determined-planck-u94w9l`.

## Out of scope (say so if asked)

- Cloth simulation and draping, pattern-to-garment sewing (CLO3D / Marvelous Designer territory).
- Sculpting, vertex or edge editing, UV editing.
- Importing other 3D formats than `.glb` / `.gltf` (OBJ and FBX are a later step).
- Animation.
