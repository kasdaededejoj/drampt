# Plan: what's next after Draw in 3D (1.1.1, the release, then 1.2)

Status: **approved, every recommendation taken** (2026-12-09, Adam: "go, recommended for all"). **Step 2, 1.1.1, is built** (Adam: "go, build 1.1.1"; OBJ in millimetres, decision 2's recommendation). **1.1.2 is built too**, from Adam trying Draw in 3D (see "1.1.2" below). 1.2 is next. Asked for by Adam: "go, plan what's next", adding that he hasn't tested anything yet. Read `CLAUDE.md` first.

Everything from 0.7.0 to 1.1.0 is built and tested by the browser tests, but it's all still on the working branch (pull request #1); `main` holds only the first commit. So the next steps are about **trying it and releasing it** before anything new, then 1.2.

| Step | What | Size |
| --- | --- | --- |
| 1 | **Try what's built** (no install needed, or in Claude Code), with a short checklist below | Your time |
| 2 | **1.1.1: right sizes in every export.** Found while planning 1.2: GLB and USDZ open 100× too big, and STL prints 10× too small | Small |
| 2b | **1.1.2: outlines in several strokes, and selecting with Draw.** From Adam trying Draw in 3D | Small, built |
| 3 | **Release:** merge pull request #1 (now 0.7.0 to 1.1.3) into `main`, tag v1.1.3 | Small (your click) |
| 4 | **1.2: 3D you can make:** Bake relief to surface (for 3D printing), a Glow finish with bloom, Grain on any finish, the brush wheel and Touchpad mode in Edit mode | Medium–large |
| 5 | 1.3 (2D), as already planned in [PLAN-whats-left.md](PLAN-whats-left.md) | Medium–large |

## 1. Try what's built

**Without installing anything:** open the test page, https://claude.ai/artifact/2r8u2raxs7GoyBbMHnn2Bh. It's the whole studio, 2D and 3D, in one page. Two differences: **Send to Claude** asks Claude about the sheet instead of saving it into a project, and **Save** downloads the files. Videos can't be sent from it.

**In Claude Code, before the release:** get the branch onto your computer and start Claude Code with the plugin loaded from it:

```bash
git clone -b claude/determined-planck-u94w9l https://github.com/kasdaededejoj/drampt.git drampt-test
```

```bash
claude --plugin-dir drampt-test/plugins/drampt
```

Then type `/drampt`. (After the release, `/plugin install drampt --marketplace kasdaededejoj/drampt` gives the same thing.)

**What to try, in about 20 minutes** (newest first; each line is one thing to check):

| Version | Try |
| --- | --- |
| 1.1 Draw in 3D | In 3D press **D**. Draw a closed loop in empty space (a puffy form appears; the chip switches it to Extrude or Revolve). Draw a loop on the dress form (a panel follows the surface). Draw an open line on the form (a strap). Hold **Shift** to keep drawing on the same plane after you orbit. |
| 1.0.1–1.0.2 Wacom fixes | The pen never draws wider than the Size ring. **Alt + right-drag** (or Alt + the pen's side button, hovering): up/down = Size, diagonal = Smoothing, left/right = Opacity, one at a time. |
| 1.0 Tablet and phone | Open the test page on an iPad: the Pencil draws, fingers pinch and pan, two-finger tap undoes. On a phone: the dock along the bottom. |
| 0.13 The Turn | Draw a petal, **Shift+T**, drag to turn: copies around the scope's centre; try Kaleidoscope and Live. |
| 0.12 Cleanse, wheel, Touchpad mode | **Ctrl/Cmd+E** wipes the sheet (one undo brings it back). Hold **Q**: the brush wheel. **Ctrl/Cmd+B**: draw by just moving the cursor, Enter freezes. |
| 0.11 Effects | The **fx** button: Neon, Soft shadow, Grain on a brush, a stroke or a layer; the Glow pen and Neon tube brushes. |
| 0.10 Lite | The canvas fills the window; tools and panels float. ⋯ → Full layout for the classic one. |
| 0.9 Sets, camera, video | In 3D, Properties with nothing selected → **Set** (studio cove, runway, void). Add a camera, Look through, record a turntable MP4. |
| 0.8 Relief and 2D polish | In 3D, double-click a piece → **Relief**: stamp, border, engrave, with oxidised silver. In 2D: Shift draws straight lines; T is Free Transform. |
| 0.7 Shape editing | Double-click a piece: Points, Sculpt, Deform, Curves. Export → GLB, OBJ, STL. |

Anything that feels wrong goes into a **1.1.x fix** before 1.2, the same way the Wacom fixes did.

## 2. 1.1.1: right sizes in every export

drampt works in centimetres (1 unit = 1 cm), and it writes those numbers into every file as they are. But each format has its own unit:

| Export | The format's unit | What happens today | The fix |
| --- | --- | --- | --- |
| **GLB** (Blender, web viewers, AR) | metres, by its specification | A 65 cm dress form opens **65 m** tall | Write metres (× 0.01) |
| **USDZ** (iPhone AR Quick Look) | metres (the file says so) | The same: 100× too big in AR | Write metres |
| **STL** (3D printing) | no unit; every slicer reads millimetres | A 3 cm button prints **3 mm** wide | Write millimetres (× 10) |
| **OBJ** (CLO3D, Marvelous Designer, Blender) | no unit; the garment apps ask on import | Correct only if you pick cm when importing | Write millimetres, as STL; or keep cm (decision 2) |

**Import** reads them back the same way: GLB in metres, STL and OBJ in millimetres (with the size check drampt already does for files from elsewhere), so a drampt file comes back at its own size.

**Tests:** a 10 cm cube exports as 0.1 (GLB, USDZ), 100 (STL) and 100 or 10 (OBJ) across; each re-imports at 10 cm.

**Built (2026-12-09) as 1.1.1:** GLB (the file and Send's .glb) and USDZ in metres, STL and OBJ in millimetres; the Export menu names each unit, and the message after exporting says it (for OBJ: "choose mm when you import it into CLO3D or Marvelous Designer"; for STL with relief, that the relief isn't in it, a note that was overwritten before). Import reads GLB in metres and STL and OBJ in millimetres; when that gives a size under 2 mm or over 10 m it tries metres, then centimetres (so a drampt GLB from before 1.1.1 still comes in right), and says which unit it read. A big model is no longer shrunk to 1 m: a 170 cm avatar comes in 170 cm tall. Test: `tools/e2e/3d-print.js` (20 checks; it reads the files the way other apps do, with no drampt code).

## 3. Release

Pull request #1 now holds 0.7.0 to 1.1.0 (1.1.1 joins it). Its title and description are brought up to date with this plan.
- **What you do:** on GitHub, open the pull request, **Merge pull request**, then **Confirm merge**. Claude never merges.
- Then tag **v1.1.1** (Claude can do this after you've merged, if you say so), and from then on each version gets its own branch and pull request.
- Still open from the release plan: public or private repository, and merge commit (recommended) or squash.

## 4. 1.2: 3D you can make

### Bake relief to surface (for 3D printing and real hardware)

Relief today (0.8) is painted light and shadow on the surface: it looks raised, but the shape underneath is plain, so an STL prints a plain button.

**What you see:**
- **Bake to surface** in the Relief tab, with **Detail**: Fine (0.2 mm, resin and jewellery printers), **Medium (0.5 mm)**, Draft (1 mm). Before baking it shows how many triangles it will make.
- A progress bar while it works; the page never freezes; **Esc** stops it.
- Afterwards the ornament is real geometry: the raised parts stand out of the silhouette and cast real shadows. Patina colours stay. **Undo** puts the painted relief back; the relief layers are kept, so you can repaint and bake again.
- drampt checks the result is closed (no holes), which slicers need: "Closed: ready to print", or "3 holes: the piece was open before baking".
- **Export → STL** without baking says which pieces have relief that won't print, with **Bake now**.

**How it's built** (in `relief3d.js`, no new file):
- The surface is split finer only where the relief has detail, until its triangles are the Detail size (shared edges split once, so there are no cracks).
- Each point moves along the surface's direction by the relief's height there, read from the same box mapping that paints it. Points on the edge between two sides of the box read a blend, so corners don't tear.
- It works in slices of about 50,000 triangles per frame. The piece is then stored as a sculpted mesh, as Edit mode already stores them. Over 1.5 million triangles it warns first.

### Glow finish

A piece gives off light in a colour you choose, with a soft bloom around it, for LED piping, neon trims, light-up hardware and night-runway looks. With Draw in 3D, a tube drawn on the dress form plus Glow is a neon trim.

- **What you see:** **Glow** in Properties, on any finish: colour (the piece's own by default) and strength. The bloom shows in the view, the camera's shots, MP4 videos and Send's render. Only glowing pieces bloom: a white set or a bright highlight doesn't.
- **How it's built:** an emissive material, then a bloom step after rendering for the glowing pieces only (three.js's own bloom add-on, the same pinned version 0.186.1, MIT; see decision 5). The camera's existing background-blur chain gets the same step.
- **Exports:** GLB keeps the glow (emissive colour and strength) and USDZ the colour. The bloom is a camera effect, so it's in pictures and videos only.

### Grain on any finish

A fine texture in the surface's sheen and colour: chalky cotton, sandblasted metal, pebbled leather, matte rubber.
- **What you see:** **Grain** (0 to 100) and **Grain size** (fine to coarse) in Properties, under the finish, for every finish.
- **How it's built:** one generated, seamless noise picture, laid on with the box mapping relief already uses (no unwrapping). At coarse sizes it also adds a little bump.
- **Exports:** GLB and USDZ carry it as maps; STL is shape only.

### The brush wheel and Touchpad mode in Edit mode

- **Hold Q** in Edit mode: the wheel shows the Sculpt brushes or the Relief brushes, whichever tab is open (on a tablet, hold the brush button).
- **Ctrl/Cmd+B** in Edit mode: sculpt or press relief by hovering, with Enter to freeze and resume, as in 2D.
- **How it's built:** the 0.12 wheel already takes any list of brushes, and Edit mode's brushes already run from pointer events.

### Tests

- New `tools/e2e/3d-print.js`: a stamped cube baked: more triangles, the points under the stamp rise by the stamp's height (± 0.05 mm), closed, its STL larger, undo restores; Esc stops a bake; the 1.5 million warning; the export units of step 2.
- New `tools/e2e/3d-glow-grain.js`: with Glow on, the pixels around a piece are lit in its colour, and off they aren't; a white set beside it isn't bloomed; the GLB material is emissive; Grain changes the render and is in the GLB.
- `tools/e2e/brush-wheel.js` and `touchpad.js` gain Edit-mode cases on a sphere.

## Later: Draw in 3D, after you've tried it

From the 1.1 plan, held back until you've drawn with it:
- **Panels that wrap round:** today a panel covers the side of the piece facing you. A second outline drawn from the side, starting on the panel, would join it, for yokes, waistbands and bodices that go all the way round.
- **3D ink:** lines kept as drawn lines in space, not tubes, for sketching around the dress form.
- **Front and side silhouettes:** draw a front outline and a side outline; drampt builds the form that matches both.
- **Cut along a drawn line:** split a piece along a line drawn on it, for seams that separate panels.

## 1.1.2: outlines drawn in several strokes, and selecting with Draw (built)

Adam tried Draw in 3D (2026-12-09): "I need to be able to select the items for 3D", and "how are you supposed to use the extrude / 3D options alongside Draw? It kinda works, but I can't turn it into the 3D shape." His rectangle, drawn in four strokes beside a box, came out as four thin black tubes: only a single stroke that closed on itself made a form, each stroke picked its own plane (strokes starting over the box landed on it), a click with Draw did nothing, and Inflate · Extrude · Revolve in the options bar only chose what the next closed outline would become. Built as 1.1.2:

- A stroke that starts at the open end of the last line (24 px; 34 px for a finger or pen) carries it on, on the same plane or piece. When the line comes back to its start, its strokes become one form or panel in place of the lines; the chip offers the forms and **Keep lines**, and Undo brings the lines back.
- A click or tap with Draw selects (Shift adds); with any tool, a click within 6 px of a line (14 px with a pen or finger) picks it unless something solid is in front. Lines selected that way get a chip, "N lines → form: Inflate · Extrude · Revolve" (also in Properties): they're joined end to end, nearest ends first, on the plane that fits them best (Newell's normal, facing you); a twin goes with its line.
- One stroke closes when its ends are within 24 px or 12 % of its size (was 18 px).
- 2D From your drawing uses a brush stroke's spine (the line drawn) instead of its ink's outline, and joins several open strokes selected together.
- Tested in `tools/e2e/draw-3d.js` (17 new checks).

## Decisions for Adam

Answer "go with the recommendations", or name the ones to change.

| # | Decision | Recommended |
| --- | --- | --- |
| 1 | Fix the export sizes now, as 1.1.1, before the release | **Yes** |
| 2 | OBJ's unit | **Millimetres**, like STL (CLO3D and Marvelous Designer ask on import; pick mm) |
| 3 | What Bake does to the piece | **Bakes it in place**, undoable, relief layers kept to bake again (not a separate baked copy) |
| 4 | Bake's default Detail | **Medium, 0.5 mm** (Fine 0.2 mm for jewellery and resin printers) |
| 5 | The bloom for Glow | **Add three.js's bloom add-on** (one download from npm, the same pinned three.js 0.186.1, MIT; needs your OK when it's built), rather than a simpler bloom of drampt's own |
| 6 | Grain | **A Grain setting on every finish**, rather than a Grain finish of its own |
| 7 | The wheel and Touchpad mode in Edit mode | **Include in 1.2** |
| 8 | Draw in 3D follow-ups (wrap round, 3D ink, silhouettes, cut) | **After you've tried 1.1**; say which you want |
| 9 | Order | **Try it, 1.1.1, release, then 1.2**; 1.3 (2D) after |
