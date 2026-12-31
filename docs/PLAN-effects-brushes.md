# Plan: effects and enhancements, built into the brushes

Status: **built as 0.11.0** (2026-12-02). The owner moved it ahead of tablet and phone and took every recommendation: grain as vector dots, layer effects as one piece, blurs in the PDF as a picture. Code: `sketchpad/fx.js` (the effects) and `sketchpad/fxpanel.js` (the panel); test: `tools/e2e/effects.js` (45 checks).

**How the build differs from this plan:**
- **Blurs use the canvas's own shadow, not its `filter`.** The part's shape is drawn off the canvas and only its shadow lands. Every browser does this (older Safari included), so neither stroke nor layer effects need the per-stroke fallback ◆2 described.
- **Each blur is kept as a picture** at screen resolution and copied each frame until the zoom or the stroke changes (a memory budget of 160 MB, least recently used first). This replaces the "cached picture per layer over 400 strokes" fallback: 200 glowing strokes redraw in about 11 ms on the test machine, which has no graphics card.
- **Outline sits under the stroke**, so only its outside shows (the order list below said over).
- **Grain has no Draft/Final setting.** It fills in when the pen lifts (and after a drag) and is remembered across undo; at most 4,000 dots a stroke, bigger dots for big strokes.
- **A layer's style is Drop shadow and Glow**; the other effects go on its strokes.
- **Saved presets live in this browser** (brush settings themselves aren't kept between visits).
- **Adjust works the pixels itself** (not a canvas filter), so every browser shows the same picture and the exports match it.

Written to be executed by a Claude session from this file and the code alone. Read `CLAUDE.md` first: screenshots of every changed screen, validate and test before each commit, vendor everything, keep the server small.

## The owner's ask

"An effects and enhancements panel similar to Photoshop, but this time integrate it with a brush, e.g. noise brush, drop shadow brush, echo, glow brush. Determine how you make this possible."

## The idea in one paragraph

Photoshop keeps effects (Layer Styles: drop shadow, glow, stroke…) and enhancements (Adjustments: brightness, hue…) on **layers**. In drampt they live in one place, the **Effects panel**, and can be put on three things:
- **a brush**, so every stroke it draws carries them (a *noise brush* is a brush with Grain on; a *glow brush*, one with Glow on)
- **a stroke or selection**, after it's drawn
- **a whole layer**, like a Photoshop layer style

Effects are **live**: change a slider and every stroke wearing that effect updates. They stay editable: the stroke underneath is still the stroke, with its core points.

## What you see

### The Effects panel (Lite: an **fx** button on the right rail; Full: a panel under Layers)

```
┌ Effects ─────────────────────────────┐
│  Brush ▸ Round   |  Selection  |  Layer: Line art   ← what the effects go on
├──────────────────────────────────────┤
│  Presets  [Neon] [Soft shadow] [Grain] [Echo trail] [Chalk] [+ Save]
├──────────────────────────────────────┤
│  ☑ Drop shadow   ▾   colour ■  opacity ━━●  angle ◔ 120°  distance ━●  softness ━━●
│  ☑ Glow          ▸
│  ☐ Echo          ▸
│  ☐ Grain         ▸
│  ☐ Outline       ▸
│  ☐ Gradient      ▸
├──────────────────────────────────────┤
│  Adjust (pictures)  brightness · contrast · saturation · hue · warmth · B&W
└──────────────────────────────────────┘
```

- **Targets:**
  - **Brush:** the current brush preset's effects, used by every new stroke.
  - **Selection:** what Move or Direct Selection has picked. Changing it changes those strokes.
  - **Layer:** the active layer's style, on everything in it.
- **Effects:** each has an on/off box and opens to its sliders. The order is fixed, as in Photoshop: shadow and glow under the stroke, then echo, then the stroke, then grain and outline over it.
- **Presets** set several effects at once. **＋ Save** keeps your own; they're stored with your brushes.
- **Adjust** shows when a pasted picture is selected: brightness, contrast, saturation, hue, warmth and black & white, for renders, photos and fabric swatches. It's non-destructive: the original picture is kept with it and the sliders work on a copy.

### Effect brushes (in the Brush menu, under a line)

| Brush | Built from | Looks like |
| --- | --- | --- |
| **Glow pen** | Fineliner + Glow | A lit line, neon signage, LED piping |
| **Neon tube** | Round (thin, white) + Glow (strong, colour) + a second wider Glow | A real neon tube: white core, coloured halo |
| **Shadow marker** | Chisel Marker + Drop shadow | Cut paper or appliqué that lifts off the page |
| **Grain pencil** | Sketch Pencil + Grain | Charcoal, chalk on toothy paper |
| **Spray** | Round (soft) + Grain (coarse, beyond the stroke's edge) | Spray paint, airbrush overspray |
| **Echo brush** | Round + Echo | Motion trails, after-images, a repeated drawn line |

They're ordinary presets with effects already on: choosing one and opening **fx** shows exactly what it is, and you can change it or save it as your own.

### On the canvas

- **Effects show live while you draw.** The cheap parts (shadow, glow, echo) render as you move; Grain fills in when you lift the pen.
- **Alt + right-drag** (brush size) keeps working.
- **[ and ] with Shift** change the first active effect's main amount (glow size, shadow distance, echo count).

## How each effect is made

drampt's sheet is vector (Paper.js), and its exports are SVG, PNG, PDF and JPEG. Each effect has to show on the canvas and survive every export. Here is how each one does:

| Effect | On the canvas (Paper.js) | SVG | PNG / JPEG | PDF |
| --- | --- | --- | --- | --- |
| **Drop shadow** | A copy of the stroke under it, drawn with Paper's own canvas shadow (`shadowColor`, `shadowBlur`, `shadowOffset`) | An SVG filter, `feDropShadow` (Paper's export drops shadows, so drampt writes the filter itself) | From the SVG: exact | The blurred shadow as a picture under the vector stroke (PDF has no blur) ◆3 |
| **Glow** (outer) | The same, with no offset, in a light colour; several passes for a strong glow | `feGaussianBlur` + `feMerge` filter | Exact | Picture under the stroke ◆3 |
| **Echo** | Copies of the stroke: each moved by the spacing (in a set direction, or *behind* the stroke along its first-to-last direction), fading, optionally shrinking or turning, optionally shifting colour | Plain paths: exact | Exact | Plain paths: exact |
| **Grain** (noise) | Tiny dots inside the stroke (or beyond its edge, for Spray), seeded so they don't change on every redraw; light and dark, by amount and size ◆1 | Paths: exact | Exact | Paths: exact |
| **Outline** | A copy under the stroke with a wider line in the outline colour, so only the outside shows | Exact | Exact | Exact |
| **Gradient** | The stroke's fill as a gradient along its length (start → end) or across it | `linearGradient`: exact | Exact | Axial shading (a new feature in `pdf.js`), else a picture |
| **Adjust** (pictures) | The picture's pixels, worked on a copy (canvas), the original kept | The adjusted picture | Exact | The adjusted picture |

**Echo, Grain, Outline and Gradient stay true vector**, so Illustrator opens them as editable paths. **Shadow and Glow are blurs**: true SVG filters in SVG and PNG, and a picture in PDF, because PDF can't blur.

### Where the effect's parts live

- **Data:** a stroke with effects becomes a **group**: the parts under it, then **the stroke itself** (marked `data.fxBody`), then the parts over it. The group carries `data.fx`, a list such as `[{ type: 'glow', on: true, color, opacity, size, passes }, …]`.
- **Selecting and editing:** clicks select the group as one piece. Direct Selection reaches the body: its core points from 0.8.0, its outline, its symmetry.
- **The parts are derived, never edited by hand.** They're rebuilt from the body and `data.fx`:
  - when the body changes (drawn, reshaped, erased, recoloured)
  - when an effect's settings change
  - after undo or reload
  A small `fx.js` module does this, like `brushes.js` builds strokes.
- **Undo and autosave stay small.** Snapshots keep only the group's `data.fx` and the body; the derived parts are dropped from snapshots and rebuilt on restore.
- **Moving, scaling, mirroring and Free Transform** move the whole group, and the parts with it. The 0.8.0 transform hook already keeps spines right; shadow offsets and echo directions are re-applied after a rotation, so a shadow keeps falling the same way.
- **The eraser** cuts the body only, then the parts are rebuilt from what's left.
- **Symmetry twins** carry the same effects. The echo direction and shadow angle are mirrored for the twin, as a mirrored drawing would be lit.
- **Layer effects** (`layer.data.fx`):
  - Like Photoshop, the layer's content is treated as one: a shadow of everything on the layer, not one shadow per stroke.
  - On the canvas: Paper already draws a layer with an opacity or blend mode into its own buffer before compositing, and drampt adds the canvas's own `filter` (`drop-shadow()`, `blur()`) to that step ◆2.
  - In SVG: a filter on the layer's `<g>`. In PDF: a picture of the layer's effect under its vector content.

### Performance

- **Shadow and Glow** cost one extra drawing of the stroke each, with the browser doing the blur on the graphics card: cheap.
- **Echo** costs a copy per echo, so the count is capped at 12.
- **Grain** is the heavy one: up to 4,000 dots per stroke. Larger strokes get larger dots rather than more of them. A "Grain quality" setting (Draft / Final) lets a huge sheet stay quick while you work. Exports always use Final.
- **Parts are rebuilt only for strokes that changed,** and during a stroke only the stroke being drawn is rebuilt.
- **A fallback:** if a sheet slows down (over 400 strokes with effects), drampt keeps the canvas responsive by showing effects as a cached picture per layer while you draw elsewhere.

## The 3D side

Out of scope here, but compatible later:
- Effects suit 2D strokes. In 3D, a **Glow** on an object would be an emissive material plus a bloom pass, and **Grain** a noise roughness map.
- A later plan can add a "Glow" finish to 3D, reusing the post-processing the camera's background blur brought in with 0.9.0.

## Decisions for the owner ◆

1. **◆ Grain as dots (vector) or as a texture (picture).**
   - **Dots (recommended):** sharp at any zoom, exact in SVG and PDF, Illustrator-editable; but heavier files for big areas.
   - **Texture:** lighter files and finer grain; but pixels, soft when zoomed, a picture in SVG and PDF.
2. **◆ Layer effects treat the layer as one piece.**
   - **One piece (recommended),** as Photoshop does. It needs the canvas `filter`, which is in Chrome, Edge, Firefox and Safari 18 and later; older Safari falls back to per-stroke.
   - **Or per-stroke only:** simpler, but overlapping strokes' shadows double up.
3. **◆ PDF and blurs.**
   - **A picture (recommended):** Shadow and Glow go into the PDF as a picture under the vector strokes, so it looks right everywhere.
   - **Left out:** the PDF stays purely vector, and the SVG keeps the blur as a filter.
4. **◆ When.** As 1.1, after tablet and phone (recommended: the Effects panel gets a touch-friendly card from the start), or before them.

## Build order

1. `fx.js`: the effect stack, rebuilding parts for one stroke, the effect group, the snapshot rules (derived parts dropped and rebuilt).
2. Drop shadow, Glow, Outline (canvas); the SVG filter writer in `toSvg`; the PDF picture fallback (`pdf.js` gains images with transparency).
3. Echo (with symmetry and transform behaviour).
4. Grain (dots, seeded, capped; Spray's outer grain).
5. The Effects panel: Brush, Selection and Layer targets; presets and ＋ Save; the **fx** rail button in Lite and the panel in Full; Shift+[ ].
6. The effect brushes in the Brush menu.
7. Layer effects (one piece), with the canvas `filter` and the per-stroke fallback.
8. Gradient (with `pdf.js` axial shading) and Adjust for pictures.

## Tests (`tools/e2e/effects.js`)

- **Each effect:**
  - on a stroke: the group holds the body plus the right parts
  - turning it off removes them
  - changing a slider changes the parts (glow size grows the blur; echo count gives that many copies; grain amount gives more dots)
- **Brushes:** each effect brush draws strokes that carry its effects; a saved preset comes back after a reload.
- **Editing:**
  - Direct Selection still shows the body's core points
  - reshaping updates the effects
  - erasing half a glowing stroke leaves a glowing half
  - mirroring keeps the shadow falling the mirrored way
  - Free Transform rotates the stroke and keeps the shadow's light direction
- **Undo and reload** bring the effects back exactly. Snapshots don't hold the derived parts (their size stays near the effect-free size).
- **Exports:**
  - SVG contains `feDropShadow` / `feGaussianBlur` filters for shadow and glow, and plain paths for echo, grain and outline
  - the PNG from it shows the glow (pixels around the line are lit)
  - the PDF has the shadow picture and vector strokes
  - Illustrator-style checks: the paths are paths
- **Layer effects:** a shadow on a layer of two overlapping strokes is one shadow, not two (compare the overlap's darkness).
- **Performance:** 200 strokes with Glow: a pen stroke still renders in under 16 ms per frame on the test machine.
- **All earlier tests still pass.**

## Screenshots for the owner

- The Effects panel on a brush (Lite card and Full panel).
- Each effect brush's stroke side by side: Glow pen, Neon tube, Shadow marker, Grain pencil, Spray, Echo brush.
- A layer with a drop shadow (cut-paper look).
- Echo trails in symmetry.
- Before and after Adjust on a pasted photo.
- The SVG opened in the browser next to the PDF, for fidelity.

## Out of scope (say so if asked)

- Every Photoshop layer style: bevel and emboss, satin, inner shadow and pattern overlay could follow on the same engine. Inner glow and inner shadow are a small step (the same blur, clipped to the stroke).
- Adjustment layers that affect everything below them (Photoshop's way). Here, Adjust works on a picture itself.
- Effects in 3D (see above).
- Animated effects in the 2D timelapse beyond what each frame shows: the timelapse draws strokes with their effects, frame by frame.
