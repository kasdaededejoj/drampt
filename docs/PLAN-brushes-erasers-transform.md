# Plan: four brushes, two erasers, Hover Draw, and Free Transform (Ctrl/Cmd+T)

Status: **done in 0.5.0.** Deviations: "Stitch along path" lives in the Direct Selection options (where the path is selected), not the Brush options; Ctrl/Cmd+T is also a **Free Transform** button in Move and Direct Selection, because normal Chrome and Safari tabs keep Ctrl/Cmd+T for a new tab; mouse pressure uses drampt's own speed mapping (`speedPressure` in `brushes.js`) instead of perfect-freehand's `simulatePressure`, which treated every mouse movement as fast on small brushes. Written to be executed by a fresh Claude session (Opus) on branch `claude/determined-planck-u94w9l`, from this file and the code alone.

## Ground rules

- Read `CLAUDE.md` first. Its rules apply: **screenshot every changed screen and send them to the owner**, validate and test before each commit, keep `server.py` unchanged, no CDN code.
- All code lives in `plugins/drampt/sketchpad/`. Almost everything below is in `app.js`; the options bar and tool strip are built by `renderOptions()` and `renderTools()` there. `index.html` and `app.css` change only where noted.
- Everything stays **vector**. Every new mark is a Paper.js item with `data = { kind, uid, axis }`, so SVG export, undo (`commit()`), autosave, layers, symmetry (`addTwin` / `syncTwin` / `axisOf` / `currentAxis`) and scope export keep working without changes.
- Every tool must work with **both a stylus and a mouse**. The stylus gives pressure, and on most tablets tilt (`tiltX`, `tiltY`, and where the browser has them `altitudeAngle`, `azimuthAngle`). The mouse gives none of these, so speed stands in for pressure (perfect-freehand's `simulatePressure`), and fixed settings in the options bar stand in for tilt.
- Work in this order, committing after each step with screenshots: 0 → 1 → 2 → 2b → 3 → 4 → 5 → 6 → 7.

## Step 0: carry stylus tilt through input

`toEvent()` builds each sample point with `p.pressure`. Add, per sample, read from the PointerEvent:

- `p.tiltX`, `p.tiltY` (degrees, 0 when absent)
- `p.altitude`: `altitudeAngle` if defined, else derived from tilt: `π/2 − atan(hypot(tan tiltX, tan tiltY))`; `π/2` (upright) for a mouse
- `p.azimuth`: `azimuthAngle` if defined, else `atan2(tan tiltY, tan tiltX)`; `null` for a mouse

Also put these on the event itself (`e.altitude`, `e.azimuth`) for the down event. Keep `isPen`.

## Step 1: brush presets in the options bar

The Brush tool gets a preset picker as the first control in the options bar, like Photoshop's brush preset picker: a `<select id="opt-preset">` with **Round** (today's brush), **Fineliner**, **Sketch Pencil**, **Chisel Marker** and **Topstitch**. Store the choice in `state.brush.preset`. Each preset shows only the options it uses (below). Remember each preset's own size in `state.presets[name].size`, so switching presets doesn't carry a 2 px pencil size over to the marker.

`tools.brush` keeps its capture loop (`down`, `drag`, `up`, collecting `[x, y, pressure, …]`) and calls a per-preset `build(points, last)` that returns one Paper item, a Path, CompoundPath or Group. The existing render / twin / commit flow stays as it is.

### Brush 0: Fineliner (`kind: 'fineliner'`)

Added by the owner: a technical pen like a Micron or Copic Multiliner. A crisp, even ink line for clean flats and construction lines.

- **Build:** one filled outline from `getStroke` with `thinning: 0.15` (barely responds to pressure), `smoothing: 0.6`, `streamline` from the Smoothing option, and **flat, crisp ends**: `start: { taper: 0, cap: true }, end: { taper: 0, cap: true }`. Opacity 100 %, no texture.
- **Line weights like real fineliners:** a **Nib** select instead of a free size slider: 0.05, 0.1, 0.3, 0.5, 0.8 and 1.2 (mm), drawn as 1, 1.5, 2.5, 3.5, 5 and 7 px, default 0.3. Keep the weight constant whatever the zoom, as a real pen would be.
- **Stylus:** pressure changes the width by at most ±15 %, so lines stay even but don't look dead. **Mouse:** no speed thinning (`simulatePressure: false`): a mouse line is perfectly even.
- **Options:** Nib, Smoothing (default 60 %, steady lines matter more than speed here).
- **Hover Draw (step 2b)** uses the fineliner by default, because an even line suits a touchpad.

### Brush 1: Sketch Pencil (`kind: 'pencil'`)

The feel of a graphite pencil (Kyle T. Webster-style pencils): thin, slightly grainy, builds up.

- **Build:** a Group of three filled outlines from `getStroke`:
  1. the main strand: `size`, `thinning: 0.7`, opacity 0.85
  2. two grain strands: `size × 0.55`, opacity 0.3, each with its points shifted sideways (along the stroke's normal) by a small offset, `±size × 0.35 × noise(i)`. Use a seeded noise so a stroke looks the same after undo and redo: store the seed in `data.seed`.
- **Stylus:** pressure goes into `getStroke`. Tilt shades: when `altitude < 0.9 rad`, scale size by up to ×3 and the opacities by ×0.5, interpolated by altitude, so a low pen gives a wide, soft side stroke.
- **Mouse:** `simulatePressure: true` (slow is darker and thicker, fast is lighter and thinner). There's no tilt, so add an options-bar slider **Shade 0–100 %** that does what tilt does.
- **Options:** Size (default 3), Opacity, Smoothing, Shade (always shown, used only with a mouse or an upright pen).

### Brush 2: Chisel Marker (`kind: 'marker'`)

A fashion marker with a flat, chisel tip: see-through ink that darkens where strokes overlap.

- **Build:** streamline the points first (moving average, strength from Smoothing). For each point `p_i`, take the nib half-vector `n_i = (cos θ_i, sin θ_i) × w_i / 2`. The outline goes forward through `p_i + n_i` and back through `p_i − n_i`; close it and use `fillRule: 'nonzero'`, so places where the stroke turns parallel to the nib still fill solid. Set `opacity 0.6` and `blendMode: 'multiply'`, so overlaps darken like real marker ink. Check that the SVG export carries the blend mode; if it doesn't, add `style="mix-blend-mode:multiply"` in `toSvg()`'s clean-up step.
- **Nib angle θ:** with a stylus that reports `azimuth`, θ = azimuth + 90°. Otherwise θ is the options-bar **Angle** slider (default 45°).
- **Width w:** `size × (0.6 + 0.4 × pressure)`. With a mouse, the pressure comes from speed, calculated the same way `simulatePressure` does it.
- **Options:** Size (default 14), Angle, Opacity (default 60 %), Smoothing.

### Brush 3: Topstitch (`kind: 'stitch'`)

Seam lines for technical flats, after the stitch brushes sold for flats.

- **Build:** turn the stroke into a smooth open Path (`path.simplify(2.5)` on the raw points), stroked rather than filled: `strokeWidth` = weight, `dashArray: [stitch, gap]`, `strokeCap: 'butt'`. **Double** needle: add a second line offset by the **Needle gap** and group the two. Paper.js has no path offset, so sample the path every 4 px, move each sample along its normal by the gap, and build and simplify a new path. **Zigzag**: one path through points alternating ± amplitude along the normal, every `stitch` px.
- **Stylus and mouse** behave the same: pressure is ignored, because seams are even.
- **Options:** Type (Single / Double / Zigzag), Stitch length (2–16, default 6), Gap between stitches (1–10, default 3), Needle gap (Double only, 2–20, default 6), Weight (0.5–4, default 1.2).
- **Stitch along a path:** when a Pen path is selected with Direct Selection (A), the Topstitch options also show a button **Stitch along selected path**, with **Distance** (0–30 px) and a **Side** switch. It makes the offset stitch line next to the seam. That's how flats are usually finished.

## Step 2: erasers

Today's eraser has the modes Area and Object. It becomes three modes in the same select: **Area** (Eraser A, upgraded), **Path** (Eraser B, new) and **Object** (unchanged).

### Eraser A: Pressure Eraser (mode "Area")

- Same cutting as today (`eraseWith` / `eraseStroke`), but the eraser outline comes from `getStroke` with `thinning: 0.6` when **Pressure** is on. Add a Pressure toggle to the eraser options, on by default.
- **Stylus:** harder pressure erases wider. **Mouse:** `simulatePressure` (speed). With Pressure off, the size is fixed, as now.

### Eraser B: Path Eraser (mode "Path")

After Illustrator's Path Eraser: rub along a line to erase only that line; lines that cross it are untouched.

- **Down:** `hitItem(e.point)` with `stroke: true, fill: true`. The hit Path, or the PathItem inside a Group, becomes the only target. If nothing is hit, show the status message "Start on a line to erase part of it." and do nothing.
- **Up:** apply the eraser outline to that target alone. An open, stroked path goes through `eraseStroke`; a filled path through `subtract`. With symmetry on, also apply the mirrored outline to the target's twin (`findByUid(target.data.twin)`) and unlink the pair.
- The same for stylus and mouse; size follows pressure when Pressure is on.

## Step 2b: Hover Draw tool (added by the owner)

Draw on a **touchpad or mouse without holding a button down**: the ink follows the pointer. Hold **D** to lift the pen (pause the ink); let go of D to put it down again.

- **Tool:** `tools.hover`, name **Hover Draw**, key **N** (free in Photoshop and Illustrator). Icon: the brush icon with a small motion trail. Place it next to Brush in the strip.
- **Brush:** Hover Draw uses whichever **brush preset** is chosen in its own options bar (the same picker as the Brush tool), default **Fineliner**. Symmetry works as with the Brush.
- **How ink flows:**
  - Ink is **paused** when the tool is chosen and whenever the pointer leaves the canvas, so nothing draws while you travel to the sheet.
  - **Click once** on the canvas (or tap the touchpad) to put the pen down. From then on every pointer move adds to the stroke, with no button held.
  - **Hold D:** the current stroke ends (`commit()`), and the ink pauses while D is held, so you can move to a new spot. **Release D:** a new stroke starts at the pointer.
  - **Esc** or a second click ends the stroke and pauses the ink. Switching tool ends it too.
  - Ignore D's key repeat (`ev.repeat`) so holding it doesn't stutter.
- **The D shortcut:** everywhere else D stays Adobe's "default colour (black)". In Hover Draw, D is lift-pen only; the tooltip and hint say so. Resolve this in the keyboard handler before the general D rule.
- **What you see:**
  - a status pill in the options bar: **● Inking** (accent colour) or **❚❚ Paused: release D** / **Paused: click to draw**
  - the cursor ring filled while inking, outlined while paused
- **Mouse and touchpad** behave the same: there's no pressure, so speed stands in through `simulatePressure` for presets that use it (Pencil, Round, Marker). The Fineliner stays even. With a stylus hovering above the screen (`pointerType: 'pen'` with `buttons === 0`), pressure reads as 0, so use 0.5 instead.
- **Safety:** a tap on the toolbar or panels doesn't draw (only canvas moves count). An inking stroke longer than 5,000 points is ended and a new one started, so one endless stroke can't slow the editor.
- **Options:** Preset picker, that preset's options, Symmetry, and the status pill. Hint: "Click to start inking. Hold D to lift the pen, release to keep drawing. Esc stops."

## Step 3: Free Transform (Ctrl/Cmd+T)

Photoshop's Free Transform for moving, scaling and rotating.

- **Ctrl/Cmd+T** starts a transform on the Move selection. If nothing is selected, it transforms the Direct Selection path; if that's empty too, everything on the active layer (as Photoshop does with no selection). Ignore it while a text field has focus, using the same `typing()` check.
- **Overlay (in the `overlay` layer):** the bounding box with 8 handles and a rotation centre mark. Keep handles a constant screen size (`strokeScaling: false`, sized by `1 / view.zoom`).
- **Gestures:**
  - drag inside the box: move
  - drag a corner: scale proportionally (Photoshop 2019+ default); **Shift** for free scaling; **Alt** scales from the centre
  - drag a side handle: stretch one axis
  - drag just outside a corner: rotate, with the cursor showing rotation; **Shift** snaps to 15°
- **Options bar while transforming:** X, Y, W, H (px), a W/H lock, Angle (°), and **✓ Commit** and **✕ Cancel** buttons. Typed values apply on Enter.
- **Enter** or ✓ commits (one `commit()`, so one undo step). **Esc** or ✕ cancels by restoring the items' saved matrices or `exportJSON` from before.
- **Live:** apply each change with `item.transform(matrix)` from a saved original, never cumulatively, so there's no drift. Call `syncTwin(owner)` for linked pairs so the mirror follows.
- Switching tools or pressing Ctrl/Cmd+T again commits first, as in Photoshop.
- Add it to the Move tool's hint text and to the README shortcut list.

## Step 4: tests

- Extend `tools/e2e/studio.js` (or add `tools/e2e/brushes.js`). For each preset, check that a stroke adds exactly one item of the right `kind`, plus its twin when symmetry is on. Then:
  - **stylus:** synthetic pen events with pressure and tilt, as in `tools/e2e/narrow-and-pressure.js` (dispatched `PointerEvent`s with `pointerType: 'pen'`, `tiltX`, `tiltY`)
  - **mouse:** `page.mouse` with a slow part and a fast part; check the pencil's width varies
- **Path eraser:** two crossing pen lines; erase across one; the other keeps its segment count.
- **Fineliner:** a mouse stroke's outline has even width (sample the width at several points; spread < 5 %). The 0.05 and 1.2 nibs give the expected widths.
- **Hover Draw:** choose the tool and move the mouse: nothing is drawn. Click, move without a button held: one stroke grows. Hold D (keydown), move: no growth. Release D, move: a second stroke starts. Esc: no more growth. D in any other tool still sets black.
- **Transform:** select an item, press Ctrl+T, drag a corner, press Enter. The bounds change, one undo restores them, and the twin stays mirrored. Then Esc restores the original.
- Run `claude plugin validate ./plugins/drampt` and `claude plugin test ./plugins/drampt`.

## Step 5: test page

Rebuild and republish the owner's test page, the existing artifact `https://claude.ai/artifact/2r8u2raxs7GoyBbMHnn2Bh`. Read it first if this is a new session, then publish to that `url`:

```bash
python3 -I tools/build-test-page.py plugins/drampt/sketchpad <scratchpad>/drampt-sketchpad.html
```

## Step 6: screenshots (required)

Use Playwright at `deviceScaleFactor: 2`, with the server running: from a scratch folder, `python3 -u plugins/drampt/sketchpad/server.py`. Capture and send the owner:

1. a row of strokes from each preset (Fineliner nibs included), mouse and stylus versions side by side, with the options bar visible
1b. Hover Draw: the options bar with the **Inking** pill, and again with **Paused: release D**, with a stroke broken where D was held
2. the Topstitch options and a double-needle seam along a pen path
3. the eraser options with the Path mode, before and after erasing one of two crossing lines
4. Free Transform in progress: box, handles, and the X/Y/W/H/Angle options bar
5. the saved PNG of a sheet that uses all of the above

## Step 7: ship

Bump `plugins/drampt/.claude-plugin/plugin.json` to 0.5.0. Update the README: the tools table (Brush presets including Fineliner, Hover Draw with N and hold-D, Eraser modes, Ctrl/Cmd+T) and the PNG/SVG table, noting that the marker's multiply blend needs an SVG viewer that supports blend modes. Commit and push to `claude/determined-planck-u94w9l`.

## Out of scope (say so if asked)

- A soft, fading eraser: that needs pixels, and everything here stays vector.
- Exact copies of brand-name brushes: these are original versions built to behave the same way.
- Warp and perspective transform (Photoshop's Ctrl+T right-click menu).
