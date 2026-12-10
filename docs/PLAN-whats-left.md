# Plan: everything that has yet to be added

Status: **proposed, waiting for the owner's approval** (2026-12-08). One place for everything drampt doesn't have yet, in the order it would ship, with every open decision listed once (at the end). Items that already have their own plan link to it; items that don't are planned here in brief. Before any version is built, its brief here is expanded into its own `PLAN-*.md`, as every earlier version was. Read `CLAUDE.md` first.

Built so far (on the working branch, pull request #1): 0.1 to 0.11.0. That covers the 2D studio, brushes, the 3D studio, shaping, relief, sets, the camera and video, the Lite layout, and effects.

## The order at a glance

**Newer (2026-12-10):** 1.1.5 to 1.1.7 (Select all and Cleanse keys, the History dial, 3D X Y Z symmetry, following symmetry) come before the release and 1.2. The up-to-date list of everything left is in [PLAN-symmetry-history-cleanse.md](PLAN-symmetry-history-cleanse.md); this file keeps the briefs for 1.3, the suggestions and the side decision.

| # | Version | What | Plan | Size |
| --- | --- | --- | --- | --- |
| 1 | **Release** | Merge pull request #1 (0.7 to 0.11.0) into `main`; tag v0.11.0 | [PLAN-release-to-main.md](PLAN-release-to-main.md), updated below | Small |
| 2 | **0.12.0** ✅ built | Cleanse (Ctrl/Cmd+E), the brush wheel (hold Q), Touchpad mode (Ctrl/Cmd+B), **Pressure feel**, **brushes remembered between visits** | [cleanse and wheel](PLAN-cleanse-and-brush-wheel.md), [touchpad](PLAN-touchpad-mode.md), the last two below | Medium |
| 3 | **0.13.0** ✅ built | The Turn (Shift+T), with **Kaleidoscope** (every other copy mirrored) | [PLAN-turn.md](PLAN-turn.md), Kaleidoscope below | Medium |
| 4 | **1.0** ✅ built | Tablet and phone, rebuilt on the Lite layout, with touch versions of everything since | [PLAN-mobile-tablet.md](PLAN-mobile-tablet.md), changes below | Large |
| 5 | **1.1** | **Draw in 3D** (asked for 2026-12-09): a Draw tool in the 3D view; closed outlines become forms, outlines on a piece become panels, open lines become tubes | [PLAN-draw-in-3d.md](PLAN-draw-in-3d.md) | Medium–large |
| 6 | **1.2** | 3D: Bake relief to surface (3D printing), a Glow finish with bloom, Grain on any finish, the brush wheel and Touchpad mode in Edit mode; before it, 1.1.1 (export sizes) and the release | [PLAN-3d-print-glow-grain.md](PLAN-3d-print-glow-grain.md) | Medium–large |
| 7 | **1.3** | 2D: more layer styles, adjustment layers, a colour wheel, warp and perspective, arranging the brush wheel | below | Medium–large |
| — | **Suggestions** | Not asked for, useful for a fashion studio: text and callouts, measurement lines, print repeat tiles, saved palettes. Only if you want them | below | Small–medium each |
| — | **Side decision** | Draw on an iPad and send into the computer's project over Wi-Fi | below | Medium; changes the server |

## 1. Release

The release plan was written when pull request #1 held 0.7.0 only. It now holds 0.7.0 to 0.11.0 and the plans, all tested together.
- **Recommended:** merge pull request #1 as one release, tag **v0.11.0**, and set the plugin's version on `main` to match. From then on each version gets its own branch from `main` and its own pull request (the plan's Step 5).
- **What you do:** on GitHub, open the pull request, **Merge pull request**, then **Confirm merge**. Claude never merges.
- **Still open from the release plan:** whether the repository is public or private, and whether to merge with a merge commit (recommended) or squash. See Decisions.

## 2. 0.12.0: Cleanse, the brush wheel, Touchpad mode, and two small additions

**Built** (2026-12-08). Pressure feel's controls appear once a stylus has been used in the browser (a mouse or touchpad never needs them).

Cleanse, the wheel and Touchpad mode are planned in full in their own files. Two small additions belong with them, because they are also about how the pen and hand meet the canvas.

### Pressure feel

The Pressure button turns pressure on or off; how hard you need to press isn't adjustable yet.
- **What you see:** beside Pressure in the Brush options, **Feel: Soft · Normal · Firm**, and a **Thinnest** slider (the line's width at the lightest touch, 5–100 %).
  - **Soft:** a light touch gives a full line.
  - **Firm:** you press harder for width (like a hard pencil).
- **Where it applies:** every brush that follows pressure (Round, Chisel Marker, and the effect brushes built on them), and the Eraser's own Pressure.
- **How it's built:** the pen's pressure goes through a curve before the brush uses it: `pressure ^ γ` (γ is 0.6, 1 or 1.6), then lifted to the Thinnest value. The setting is kept per brush and remembered (next item).
- **Tests:** synthetic pen strokes at fixed pressures: Soft is wider than Normal, which is wider than Firm, at pressure 0.3; Thinnest sets the narrowest width.

### Your brushes, remembered

Today a brush's size, opacity, smoothing and effects reset when the page reloads (only saved effect presets are kept).
- **What you see:** drampt remembers each brush's settings, Pressure feel and effects, and your last brush and colour. **Reset brush** (in the Brush menu) puts one back to how it ships.
- **How it's built:** `state.presets` saved in the browser (`drampt.brushes.v1`) when a setting changes, and read at start. 0.12.0's **＋ Save brush** (in the wheel plan) builds on it.
- **Tests:** change Round's size and add Glow, reload: both are back; Reset brush restores the default.

## 3. 0.13.0: The Turn, with Kaleidoscope

The Turn is planned in full. Its plan listed one follow-up, worth shipping with it:
- **Kaleidoscope:** a **Mirror every other copy** toggle in the Turn bar. Copies 1, 3, 5… are mirror images of their neighbours, reflected across the line halfway between them, as the mirrors in a kaleidoscope do. It works best with an even number of pieces round the circle.
- **How it's built:** in `buildCopies`, an odd copy k is the motif reflected across the line through the pivot at k × angle ÷ 2 (instead of turned by k × angle).
- **Test:** with Mirror on, copy 1's points mirror copy 0's across the 30° line (6 copies at 60°).

## 4. 1.0: tablet and phone

The 1.0 plan was written before the Lite layout existed, and it draws its own tablet layout. Lite already has what a tablet needs (pills, one bottom bar, cards from a rail), so 1.0 changes course:
- **Tablet:** Lite, with touch-sized controls (44 px), the rail's cards as larger panels, ↶ ↷ in the top pill, and the bottom bar scrolling sideways instead of wrapping.
- **Phone:** Lite's pieces rearranged. The tools become a dock at the bottom, the cards become bottom sheets, and Send opens a small sheet with the note.
- **Kept from the plan:** pencil draws and fingers navigate (with palm rejection); two-finger pinch and pan; two- and three-finger taps for undo and redo; safe areas; and an on-screen control for every shortcut.
- **New since the plan, each needing a touch version:**
  - **Effects (fx):** a bottom sheet on phones.
  - **The brush wheel:** press and hold the brush button, then drag toward a brush.
  - **Cleanse:** in ⋯.
  - **The Turn:** drag the dial with a finger.
  - **Touchpad mode:** a hovering pencil can use it; fingers can't hover, so it's hidden on touch-only phones.
  - **The Shots strip and Video panel (3D):** full-width sheets.
- **Done (2026-12-08):** `PLAN-mobile-tablet.md` is rewritten on Lite with these changes, with mockups made from the real page.
- **Built (2026-12-08) as 1.0.0,** every recommendation taken; the plan lists how the build differs and what's left (the Shots strip and Video panel as phone sheets).

## 5. 1.1: Draw in 3D

Planned in full in [PLAN-draw-in-3d.md](PLAN-draw-in-3d.md). **Built (2026-12-09) as 1.1.0,** every recommendation taken; the plan lists how the build differs.

## 6. 1.2: 3D

Now planned in full, with 1.1.1 (right sizes in every export), trying what's built and the release, in [PLAN-3d-print-glow-grain.md](PLAN-3d-print-glow-grain.md) (nine decisions). The brief below is kept for reference.

### Bake relief to surface (for 3D printing)

Relief today is a height map drawn on the surface, so an STL (for 3D printing) carries the plain shape without it.
- **What you see:** **Bake to surface** in the Relief tab. The piece's surface is made finer where it has relief, then moved by the height map, so the ornament becomes real geometry. It's undoable, and the relief layers are kept so you can bake again.
- **Exports:** STL, OBJ and GLB carry the baked ornament. The Export menu says when a piece has unbaked relief.
- **How it's built:**
  - subdivide the mesh where the height map has detail (up to about 1.5 million triangles, with a warning);
  - move each point along its normal by the height sampled through the box mapping relief already uses;
  - smooth the normals.
  - The work runs in steps with a progress bar, so the page never freezes.
- **Tests:** a stamped cube baked: its STL is larger and its points rise where the stamp is; undo restores; the 1.5 million cap shows the warning.

### Glow and Grain finishes

- **Glow finish:** a piece (or a relief layer) gives off light in a colour of your choice, with a soft bloom around it in the view, the camera and videos: LED piping, neon trims. It's built from an emissive material plus a bloom step after rendering (three.js's `UnrealBloomPass`, vendored and pinned like the other add-ons).
- **Grain finish:** a fine noise in the surface's roughness and colour, for chalky, sandblasted or matte-textured pieces. It's a generated texture.
- **Exports:** GLB keeps the glow (emissive) and the grain texture; the bloom itself is a camera effect, so it shows in renders and videos only.
- **Tests:** with Glow on, pixels around the piece are lit in its colour, and with it off they aren't; the GLB's material is emissive.

### The brush wheel and Touchpad mode in Edit mode

- **The wheel in 3D:** holding Q in Edit mode shows the Sculpt or Relief brushes (whichever tab is open).
- **Touchpad mode in 3D:** Ctrl/Cmd+B sculpts or presses relief by hovering, with Enter to freeze and resume, as in 2D.
- **How it's built:** the 0.12.0 wheel takes any list of brushes, and Edit mode's brushes already work from pointer events.
- **Tests:** as the 2D tests, on a sphere in Edit mode.

## 7. 1.3: 2D

### More layer styles

The 0.11.0 effects engine makes these small steps:
- **Inner shadow and inner glow:** the same blur, cut to the inside of the stroke.
- **Bevel & emboss:** a light and a dark edge, offset toward and away from the light, cut to the stroke. It gives a raised, embroidered look.
- **Satin:** two offset blurred copies cut to the stroke.
- **Pattern overlay:** a pattern (dots, stripes, checks, your own drawing) filling the stroke.
- **Exports:** SVG filters (`feComposite in`, `feSpecularLighting` for bevel), and pictures in the PDF.

### Adjustment layers

Photoshop's way: a layer that changes everything below it (brightness, contrast, saturation, hue, warmth, black & white).
- **On the canvas:** the canvas's own filter, applied to what's already drawn below (a filtered copy of the canvas drawn onto itself).
- **SVG:** a `feColorMatrix` filter on a group of the layers below.
- **PDF:** a picture of the layers below, adjusted. The PDF can't recolour vectors; the panel says so.
- **Tests:** a red stroke under a black & white adjustment layer reads grey on the canvas and in PNG and SVG.

### A colour wheel

The brush wheel's twin for colour: hold **C** and a ring of hues, a lightness strip, your recent colours and the swatches appear around the cursor; move to pick, release to keep it. It's built on the same component as the brush wheel.

### Warp and perspective

The two Free Transform modes Photoshop has and drampt lacks:
- **Warp:** a 3 × 3 grid of handles; drag them to bend the selection.
- **Perspective:** drag a corner, and the opposite side tilts in.
- **How it stays vector:** points and curve handles move with the mapping, so it's exact for straight lines and close for curves. Brush strokes keep their core points.
- **Tests:** a square warped by its centre handle bulges; perspective keeps straight lines straight.

### Arranging the brush wheel

**Arrange** in the wheel's centre lets you drag slices to new places; drampt remembers the order.

## Suggestions (not asked for; say which you want)

Useful for a fashion studio, each small to medium:
- **Text and callouts:** text on the sheet, and callouts (a line with a label) for tech packs: "bar tack", "YKK #5 zip", "6 mm topstitch". Vector in SVG and PDF.
- **Measurement lines:** a line that shows its length in cm or inches, at a scale you set once (for example "this sheet is 1 : 4"). It turns flats into measured tech drawings.
- **Print repeat tiles:** draw a motif in a tile; drampt shows it repeated (straight, half-drop, brick) as you draw, and exports a seamless tile (PNG and SVG) for printing on fabric. It's a natural partner to The Turn.
- **Saved palettes:** name and keep colour palettes per season or collection, beside the swatches.

## Side decision: draw on an iPad, send into the computer's project

Already set out in the 1.0 plan.
- **What it does:** the drampt server would also listen on the home or studio Wi-Fi, behind a one-time pairing code shown as a QR code. It's off by default, and on only while you choose.
- **Why it's a decision:** it changes what the server exposes (today: only this computer). It's only planned with your explicit yes.

## Not planned, and why

- **Cloth simulation and draping, sewing patterns onto a body:** that is CLO3D and Marvelous Designer's whole product; drampt exports OBJ for them.
- **Dynamic topology, multi-resolution sculpting, booleans, UV unwrapping:** heavy; the tools that do them well already exist (Blender, ZBrush).
- **FBX, CLO3D or Marvelous Designer project files, AI and EPS:** not writable outside their makers' apps. OBJ, PDF and SVG cover them.
- **A soft, fading pixel eraser:** everything in drampt stays vector.
- **Sound, editing clips together, film-quality rendering, live streaming:** video editors and the platforms do these.
- **Touchpad gestures (three-finger swipes):** browsers don't pass them to a page.

## Housekeeping (no new features)

- **The plugin's own test file** (`tests/drampt.test.tsx`) has two type warnings from a newer plugin SDK (`command.run` now takes `args`, `origin`, `presentation`). Update the two calls.
- **Two browser tests** (`3d.js`, `sets-camera.js`) check the saved file in the folder they're run from, so they must run from the server's folder. Let them find the folder from the server's own "Saved…" message instead.
- **Plans:** `PLAN-release-to-main.md` and `PLAN-mobile-tablet.md` get status notes pointing here (done with this plan).

## Decisions still open (all in one place)

Answer "go with the recommendations", or name the ones to change.

| Where | Decision | Recommended |
| --- | --- | --- |
| Release | Public or private repository | Your call: public lets anyone install; private needs each user's GitHub login |
| Release | Merge commit or squash | Merge commit |
| Release | One release for 0.7 to 0.11.0 | Yes, tag v0.11.0 |
| 0.12.0 Cleanse | What it wipes in 2D | Everything drawn; the layers stay |
| 0.12.0 Cleanse | What it wipes in 3D | The pieces; the set, lights and cameras stay |
| 0.12.0 Cleanse | The wipe's look | Sweep |
| 0.12.0 Wheel | What's on it | The 11 brushes and the Eraser; your saved brushes on page 2 |
| 0.12.0 Wheel | How it opens | Hold Q, or right-click and hold |
| 0.12.0 Touchpad | One mode with Hover Draw | Yes, using the current Brush |
| 0.12.0 Touchpad | Crossing the canvas | Ink starts when the cursor settles; the dash out is trimmed |
| 0.12.0 Touchpad | Steady stabiliser | On, medium |
| 0.12.0 Touchpad | Line weight | Even |
| 0.12.0 Touchpad | The Eraser too | Yes |
| 0.12.0 | Pressure feel, brushes remembered | Add both |
| 0.13.0 Turn | What turns | Inside the scope, else the layer, or the picked strokes |
| 0.13.0 Turn | Clip to scope | On when a scope is set |
| 0.13.0 Turn | Live or plain copies | Live, with Detach |
| 0.13.0 Turn | Shortcut | Shift+T |
| 0.13.0 Turn | Kaleidoscope | Add |
| 1.0 | Rebuild the tablet and phone plan on Lite | Yes |
| 1.1 Draw in 3D | Six decisions (closed outlines, where strokes land, open lines, symmetry, panels, order) | Decided: every recommendation (built) |
| 1.1.1, release, 1.2 | Nine decisions (export sizes, OBJ unit, Bake, Detail, bloom add-on, Grain, wheel in Edit mode, Draw in 3D follow-ups, order): **all taken as recommended**; 1.1.1 and 1.1.2 built | See [PLAN-3d-print-glow-grain.md](PLAN-3d-print-glow-grain.md) |
| Side | iPad over Wi-Fi | Not now; decide after 1.0 |
| Suggestions | Text and callouts, measurement lines, repeat tiles, palettes | Your pick |
