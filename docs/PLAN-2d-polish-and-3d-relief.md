# Plan: 2D polish, and 3D relief detailing (keris-style ornament)

Status: **built** (0.8.0, on the working branch; ships as its own pull request after 0.7.0 is on `main`). Decided by the owner: the always-working transform key is **T**; **X clears the scope in the Scope tool, and Shift+X clears it from any tool**. **Bake to surface** (phase 2) is not built. Tests: `tools/e2e/2d-polish.js` (36 checks) and `tools/e2e/3d-relief.js` (24 checks).

Where the build differs from this plan:
- **Shift-drag** snaps to 45° steps (level, upright or diagonal) on its own. Alt+Shift stays free for the trackpad fallback of the brush-size drag (the plan had both on Alt+Shift).
- **Brush-size drag** on the Fineliner: up and down step through the nibs (its size); it has no opacity, so left and right do nothing.
- **Core points**: a reshaped stroke keeps its preset, settings, seed and pressure profile, but not the pen's tilt; the Pencil's shading and the Marker's nib angle come from their Shade and Angle sliders when it's redrawn.
- **Layer groups** and **3D folders** are one level deep (no group inside a group).
- **Relief maps** are worked out on the CPU, only for the part a stroke changed, rather than in a GPU shader pass; while you paint, only that part is sent to the GPU.
- **Relief** shows on its own tab and outside Edit mode; Points, Curves and Sculpt show the plain surface (they change the mesh the relief sits on).
- **Wrap pattern** tiles the whole object (on the active relief layer); to keep parts plain, erase them or use a second layer.
- **Imported models** use box mapping as well (drampt stores imported meshes without their UVs).
- **Relief maps** autosave to IndexedDB (localStorage is too small for them); the scene keeps only a key per layer, so undo stays light.
- **Metal**: metal finishes get the room's reflections at full strength, or polished silver read as dark grey.

Ships as **0.8.0**, after `PLAN-release-to-main.md` (0.7.0 on `main`), as its own pull request into `main` (Step 5 of that plan). The mobile and tablet plan follows as 0.9.0.

## The owner's asks

**2D**
1. Shift for a straight line with the brush, as in Photoshop.
1b. Adjust brush size the Photoshop / Wacom way: Alt + right-click, then move up or down.
2. Symmetry for the Direct Selection tool.
3. A Ctrl+T transform shortcut that works.
4. Direct Selection shows a lot of points: can it show just the core points?
5. Layers?
6. Pressing X removes the scope. Which other places should get the same treatment?

**3D**
7. What tool makes textures like a keris sheath's raised floral silverwork (repoussé and chasing), and how does it fit the workflow, as easy as a brush?
8. Layers?

---

## Part 1: 2D

### 1. Straight lines with Shift (Brush, Hover Draw, Eraser)

As in Photoshop:
- **Shift-click** draws a straight stroke from where the last stroke ended to the click. Keep `lastPoint` per tool; a click with Shift and a last point makes a two-point stroke through the same preset builder, so pressure tapers still apply at its ends.
- **Shift while dragging** locks the stroke to horizontal or vertical, decided by the first 6 px of movement; with **Alt** too, it locks to 45° steps.
- Works with every brush preset and with symmetry (the mirrored stroke is straight too).
- Hover Draw: Shift-click while inking adds a straight segment.
- Pen, Direct Selection and Move are unchanged (Shift already selects more there).

### 1b. Brush size by dragging: Alt + right button (Photoshop's on-canvas brush resize)

Photoshop resizes the brush on the canvas with **Alt + right-drag** on Windows, or **Ctrl+Option + drag** on a Mac. Wacom pens usually put right-click on the pen's lower side button, so it's Alt + side button + move, without leaving the canvas.
- **Trigger:**
  - holding **Alt** (or **Ctrl+Option** on a Mac), press the **right mouse button** or the **pen's side button**. A side button set to right-click arrives as pointer button 2, or as `buttons & 2` with `pointerType: 'pen'`
  - stop the browser's right-click menu on the canvas (`contextmenu` → `preventDefault`) while a brush tool is active
- **Drag:**
  - **up and down change the size**, as the owner asked: up is bigger, down is smaller, exponentially (about ×2 per 150 px), so fine sizes stay controllable
  - **left and right change opacity** (Round, Pencil, Marker) or the nib (Fineliner, in steps). Photoshop changes hardness that way; drampt's brushes have no hardness
- **While dragging:**
  - the brush ring grows and shrinks **at the spot where the drag started**, filled lightly so the true size is clear
  - a small readout beside it shows **Size 24 px · Opacity 80 %**
  - nothing is drawn, and the options bar sliders follow
- **Release** keeps the new size. **Esc** while dragging puts it back.
- **Works in:** Brush, Hover Draw (its preset), Eraser, and **3D Sculpt and Relief** (their radius and depth: up/down radius, left/right strength or depth). Pen, Move and the others ignore it.
- **Fallbacks without a right button:** [ and ] (already there), and **Alt + Shift + drag** with the left button or pen tip, for trackpads and pens whose side button isn't set to right-click.

### 2. Symmetry in Direct Selection

Today, editing one half of a mirrored pair already updates the other half, because the pair is linked. Add the rest:
- **⟷ Symmetry** button in the Direct Selection options bar, on by default when the global symmetry is on.
- **A single path that crosses the axis** (a whole bodice drawn with the Pen): dragging a point also moves its **mirror partner in the same path**, the point closest to its reflection (within 4 px). Points on the axis stay on it (their x is locked) and their handles stay level.
- **A linked pair:** as now.
- **A path with no partner:** nothing extra moves, and the hint says so.

### 3. Ctrl/Cmd+T that works everywhere ◆

Ctrl/Cmd+T already opens Free Transform. But ordinary Chrome and Safari tabs keep it for "new tab" before the page ever sees it, which is the likely reason it seemed missing. Claude's built-in browser may pass it through; test it there.
- **Keep Ctrl/Cmd+T** for where it works.
- **Add T as a second key that always works** (owner's choice). Photoshop's T is the Type tool, which drampt doesn't have.
- Show both in the Move and Direct Selection hints and the tooltip, and note it in the README.

### 4. Fewer points: edit a stroke by its core points

**Why there are so many:** a brush stroke is stored as its outline, the filled shape around the line, which has hundreds of points down both sides. That's what makes the SVG export faithful, but it's no good to edit.

**The fix:** keep each stroke's **spine** too, the line you actually drew.
- On finishing a stroke, store `data.spine`: the stroke's input points simplified to a few Bézier anchors (`paper.Path.simplify` with a tolerance of about 2.5 px), plus a **width profile**: pressure at each anchor.
- Direct Selection on a brush stroke then shows **the spine's few anchors and handles**, not the outline's hundreds.
- Dragging them rebuilds the outline from the spine. Sample the spine, interpolate the widths, and run the same preset builder with the stroke's stored preset settings and seed, so the pencil grain and marker nib look the same.
- **Stroke Width** in the Direct Selection options scales the whole profile.
- Strokes made before 0.8.0 have no spine. Offer **Simplify** in the Direct Selection options for any path: `path.simplify` with an adjustable amount. It also works on pen paths and pasted SVG.
- The outline stays what's exported, so SVG and PDF are unchanged.
- **Symmetry:** a twin's spine is mirrored too.
- **Difficulty: moderate.** Most of it reuses the stroke pipeline.

### 5. Layers: drampt has them; make them Photoshop-grade

The Layers panel exists: add, delete, reorder, hide, lock, rename, opacity. Add:
- **Thumbnails** on each row: a small render of the layer, updated after each change and throttled to one every 300 ms.
- **Drag a row** to reorder layers.
- **Duplicate layer**, and **Merge down** (moves the items into the layer below, keeping each item's look).
- **Blend mode** per layer: Normal, Multiply, Screen, Overlay, Darken, Lighten. Paper.js `blendMode` on the layer is exported to SVG as `mix-blend-mode`, and to PDF as the ExtGState `/BM` the PDF writer already handles.
- **Layer groups** (folders): a group row that collapses and expands; hide, lock and opacity apply to everything inside. Store them as a Paper `Group` whose `data.layerGroup` is true. A move or draw targets the active layer inside it.
- **Select layer contents:** Alt-click a row (Photoshop's Cmd-click) selects everything on that layer with Move.

### 6. X, and what "remove" means elsewhere ◆

X today swaps black and white, as in Adobe apps. To keep that and also give "remove":
- **In the Scope tool, X (and Delete) clears the scope** (owner's choice). In every other 2D tool X keeps swapping colours, as in Adobe apps.
- Extend the same rule:

| Tool | X or Delete removes |
| --- | --- |
| Scope | The scope |
| Move | The selected objects (Delete already does) |
| Direct Selection | The selected **point**, not the whole path. Delete on a selected anchor removes that anchor; Delete with no anchor selected removes the path, as now |
| Pen, while drawing | The last placed point (Backspace, as in Illustrator) |
| Free Transform | Nothing (Esc cancels) |
| Hover Draw | Nothing (D lifts; Esc stops) |

- **Shift+X** clears the scope from any tool, a quick "show me everything again".

---

## Part 2: 3D

### 7. Relief detailing: keris-style ornament

**What it is in the craft:** the sheath in the photo is silver **repoussé and chasing**. Floral arabesques are pushed up from behind and refined from the front with punches; borders are rows of beading and scrolls; the low ground is often punched or darkened, so the raised design reads.

**What it is in 3D:** relief like this is made with a **height map**, a greyscale picture painted onto the surface where white is raised and black is low. The renderer turns it into light and shadow (a **normal or bump map**); for close-ups it can also move the surface itself (**displacement**). It's painted with **stamp brushes** that press a small picture of a motif into the height map, called *alphas* in ZBrush and *stencils* in Blender and Substance Painter. The darkening in the recesses is **cavity shading** (an oxidised-silver patina).

Painting a height map is how this is done well. Pushing millions of real points the way Sculpt does is too heavy for fine filigree in a browser.

**The drampt workflow, as easy as a brush:** a new Edit-mode tab, **Relief**, for every object.

| Brush | What it does | Like |
| --- | --- | --- |
| **Stamp** | Presses a motif where you click or drag; the motif turns to follow your stroke | Repoussé punch |
| **Border** | Repeats a motif along your stroke, end to end | Beading, scroll bands |
| **Engrave** | Cuts a fine groove along the stroke | Chasing tool, liner |
| **Emboss / Deboss** | Raises or lowers a soft area | Pushing from behind |
| **Ground** | Fills an area with a fine punched texture | Matting punch |
| **Smooth / Erase** | Softens or removes relief | Planishing |

- **Motifs:**
  - **draw your own in 2D** and use it as a stamp: select a 2D drawing, then **Use as stamp**, and its PNG becomes the motif. That keeps it your own ornament, not a stock pack
  - a small built-in set: scroll vine, rosette, leaf, bead, rope twist, hammered dimple
  - **Wrap pattern:** tile a motif over a selected area or the whole object, for the banded floral panels on the sheath
- **Settings:** Size, Depth (raised or sunk), Spacing, Rotation (follows the stroke, or fixed), Softness. Stylus pressure sets depth. X symmetry mirrors stamps.
- **Look:**
  - a **Metal relief** finish: polished silver, oxidised silver, brass, gold, gunmetal
  - **Patina** (0–100 %) darkens the recesses from the height map, which is what makes the keris photo read
- **Layers** (see 8): Relief strokes go on the object's active relief layer.

**How it works inside:**
- **Height map** per object: 2048 × 2048 by default (4096 as an option), a single-channel `Float32Array`, saved compactly with undo and autosave, like the sculpt offsets.
- **Where to paint, without UV unwrapping:**
  - forms built from a primitive or drawing get **automatic box mapping** (triplanar): each point of the surface takes texture coordinates from the side it faces most
  - generate the UVs once when Relief is first used, as a `uv` attribute plus a small atlas of three projections, so painting and export both work
  - imported models with UVs keep theirs
- **Brush stamping:** ray cast to the surface, take the UV at the hit, stamp the motif (pre-rendered at the brush size) into the height map, then refresh one texture region with `texSubImage2D` (three's `Texture` with `needsUpdate` on a sub-rect via `DataTexture`, or `renderer.copyTextureToTexture`).
- **Rendering:** height → normal map on the GPU (a small shader pass when the height changes) plus a cavity map for the patina, multiplied into the colour.
- **Optional Bake to surface** (◆ phase 2): move the surface by the height map, adding detail where the map has it, for 3D printing (STL) and close-up renders. Heavy; behind a button.
- **Export:**
  - **GLB:** the normal map, and the colour with the patina baked in
  - **OBJ:** an MTL with bump and colour maps, as image files beside it
  - **STL:** only after **Bake to surface**; say so in the menu
  - **USDZ:** normal and colour maps

**Difficulty: moderate to hard.** The hard part is automatic UVs on sculpted and deformed shapes. Box mapping keeps it reliable and seams are rarely visible on ornament. Ship Stamp, Border, Engrave, Emboss, Ground, Smooth and Wrap with the Metal relief finish first; Bake to surface second.

### 8. Layers in 3D

Two kinds, both useful:
- **Scene layers (collections):** folders in the Outliner, as in Blender. Drag objects in; hide, lock or isolate a folder; Ctrl/Cmd+G groups the selection. Moving a folder moves everything in it: a parent `Group` whose description stores its children's ids.
- **Relief layers** (inside an object, like Substance Painter): a small stack in Properties while the Relief tab is open (for example *Base pattern*, *Border*, *Engraving*). Each has its own height map, opacity, show/hide, Raised/Sunk and a Clear button. The shown result is their sum. Painting goes to the active one.

---

## Tests

- **2D (`tools/e2e/2d-polish.js`):**
  - Shift-click makes a straight stroke; Shift-drag stays level
  - Alt + right-drag up makes the brush bigger and down smaller, with no stroke drawn and no context menu; left/right changes opacity; Esc restores; a synthetic pen with its barrel button (buttons 2) does the same; it also resizes the 3D Sculpt brush
  - Direct Selection symmetry moves the partner point in one path that crosses the axis
  - T opens Free Transform
  - a new brush stroke shows few spine anchors (≤ 12 for a simple curve) and dragging one reshapes the outline
  - Simplify reduces a path's points
  - layers: thumbnails, drag reorder, duplicate, merge down, blend mode in the SVG, groups
  - X in the Scope tool clears the scope; X elsewhere swaps colours; Shift+X clears from any tool
  - Delete on an anchor removes only it
- **3D (`tools/e2e/3d-relief.js`):**
  - the Relief tab appears for every object type
  - a Stamp changes the height map under the click and nowhere far away
  - Border repeats along a stroke
  - Patina darkens recessed pixels
  - Use as stamp takes a 2D drawing
  - relief layers' opacity changes the result
  - GLB export contains a normal map
  - Bake to surface raises points
  - Outliner folders hide and move their contents
- All earlier tests still pass.

## Screenshots for the owner

- **2D:**
  - a Shift straight line beside a freehand one
  - the on-canvas brush resize mid-drag: ring and Size / Opacity readout
  - Direct Selection with symmetry on a bodice path
  - a brush stroke showing its few spine points
  - the upgraded Layers panel with thumbnails, blend modes and a group
- **3D:**
  - the Relief tab and its brushes
  - a sheath-like extruded form with a stamped floral band, beaded border and engraved lines in oxidised silver with patina, beside the keris photo the owner shared, for comparison
  - relief layers
  - Outliner folders

## Out of scope (say so if asked)

- Photographic copies of a specific museum piece's ornament; motifs come from the owner's own drawings or drampt's small set.
- Full UV unwrapping tools and texture painting in colour (Relief is height, with metal finishes and patina).
- Real metal casting or repoussé simulation.
