# Plan: Alt+Q panels, left-hand keys and pen arrows (1.1.11), final

Status: **built** (2026-12-11), all nine batches, as drampt 1.1.11. Approved and executed the same day. Adam: "good, recalibrate / maintain our final plan for our next execution (plan for opus extra)". "opus extra" means maximum ambition (completeness `SKILLS.md`).

I read Adam's "good" as **all four recommended decisions taken** (section 7). He can change any of them before "go"; after "go", the batches run in order with no questions (completeness `START_HERE.md`: no questions mid-batch).

Read `CLAUDE.md` first. **The layout stays as it is.** Adam: "I'm okay with the current UI because it looks spacious". Everything here opens on demand.

## 1. What this release is, in one line

Point at anything and press **Alt+Q** for its deeper options, each explained in a plain line. Change the settings you use most with your **left hand** while the pen draws. **Alt + right-click** (or the pen's side button) shows **arrows** around the pen tip: right for width, up for smoothing.

## 2. Recalibration: the master files, applied

| The master says (completeness) | So in this release |
| --- | --- |
| Adam is learning 3D from scratch: teach one fundamental at a time, plainly (`PREFERENCES.md`) | Every panel row has one grey line on what it does to the object, written for a designer: "Extrude: a flat panel with thickness, like a patch". 3D panels first. |
| Previews he can turn, with toggles (`SKILLS.md` 3D) | 3D panels preview on hover: point at a finish or a form and the piece changes. Click keeps it; Esc puts it back. |
| Objects from his sketches; keep his intent (`SKILLS.md` 3D) | The Draw panel shows what one stroke becomes, side by side (Ink line, tube, padded, flat panel, spun), and the line's cross-section (round, flat, square). His drawing stays his. |
| Plans in numbered batches: files, done-when, stop-and-ask (`START_HERE.md` workflows) | Section 6. |
| Record every change in GitHub, in the same turn (`PREFERENCES.md`) | Each batch is pushed with its changelog entry, test results and screenshots. The test page is republished. |
| Say what could not be checked, and give Adam a short checklist (`START_HERE.md`) | Each batch's report ends with what only a real Wacom or iPad can confirm (section 8). |
| `MASTER_HANDOVER.md` lists drampt as "just started" | A **cross save** is due. Not part of this release; Adam to say when. |

## 3. Alt+Q panels

**Opening one:**
- **Alt+Q** over the thing you mean: a tool button, a top-bar button, a menu row, an options-bar control, a 3D piece on the canvas, or an Outliner row. No browser uses this key. It sits under the left hand, next to **Q**, which opens the brush wheel. (On a Mac, Option+Q would type "œ"; drampt catches the key first.)
- **Right-click** on a button, menu row or Outliner row. On the 3D canvas, a right-*click* on a piece (no drag) opens it too; right-*drag* still turns the view.
  - **Exception:** on the 2D canvas, right-click and hold stays the **brush wheel**. Alt+Q over the canvas opens the current tool's panel instead.
- **Long-press** (about half a second) on the iPad.

**Using one:**
- It opens beside what you pointed at, inside the window, and never covers that thing.
- Drag it by its title to move it. 📌 pins it, so it stays open and stays put after a reload.
- Alt+Q again, Esc, or a click outside closes it (unless pinned). One unpinned panel at a time.
- Rows: the option, its control, and one plain line underneath; the left-hand key for it at the right (section 4).
- Changes are live. In 3D, hovering a choice previews it on the piece, and leaving puts it back. Each kept change is one undo step.

**The panels**, in build order:

| Point at | Its panel |
| --- | --- |
| **A 3D piece** (canvas or Outliner) | Colour (swatches, recent), Finish (hover to preview each), Mirror X·Y·Z, **Edit shape** (Points, Sculpt, Deform, Relief, each with "what it's for"), Duplicate, Folder, Cut, Delete, Sit on the floor, Frame it. For a drawn form: Form (Inflate, Extrude, Revolve, previewed). For a line: Width, Cross-section, Line → form. |
| **3D Draw** | Draw as: Ink or Forms. What a closed outline becomes (Inflate, Extrude, Revolve). **Cross-section** for lines: round (cord), flat (strap or tape), square (piping), previewed on a sample line in the panel. Width, Smoothing, Pressure, Join lines, Show depth, Symmetry X·Y·Z, Erase. |
| **2D Brush** | Every brush as a drawn sample stroke; colours (swatches, recent, hex, eyedropper); Size, Opacity, Smoothing; Pressure and Pressure feel; the brush's effects; Save brush, Reset. |
| 2D Eraser, Pen | Area, Path or Object; Size; Pressure. Stroke width; Fill. |
| Colour chip (2D, 3D) | All swatches, recent colours, hex, eyedropper. |
| 2D Symmetry | Centre line, Follow (Pick line), Around (copies, Kaleidoscope), Angled (angle). |
| 2D Move, Direct | Free Transform, The Turn, Select all, Bring forward, Send back. |
| 2D Scope | A4, A3, square, 4:5, 9:16, 16:9, and Fit view. |
| 3D Move, Rotate, Scale | Exact numbers; snap steps (1 cm, 15°, 10 %); Sit on the floor. |
| 3D ＋ Add | Shapes, dress form, model, lights, From your drawing, each with a small picture. |
| 3D views and lighting | The six views; cameras; lighting presets; sets. |
| Copy ▾, Export ▾, Cleanse | As their menus, each format with its plain line; Cleanse with Bring back. |

**Holding Alt+Q over empty canvas** shows the **key map**: a drawing of the left side of the keyboard, with each key's job for the current tool. It goes when you let go. (The ambitious extra: one place to learn the keys.)

## 4. Left-hand keys

The same in 2D and 3D. Hold a key and the setting keeps changing. A small readout beside the pen shows the value ("Size 12 px"). Keys are read by position, so a Mac's Option and Shift characters don't get in the way.

| Key | 2D Brush, Eraser, Touchpad | 3D Draw (Ink, Forms) | 3D Sculpt, Relief |
| --- | --- | --- | --- |
| **1 / 2** | smaller / bigger | thinner / thicker | smaller / bigger brush |
| **3 / 4** | less / more Smoothing | less / more Smoothing | less / more Strength (Sculpt), Depth (Relief) |
| **5** | Pressure on / off | Pressure on / off | Pressure on / off |
| **Shift + 1…0** | Opacity 10 %…100 % (as Photoshop) | — | — |
| **Alt + 1 / 2 / 3** | Symmetry on / off, next mode, — | Symmetry X / Y / Z | Symmetry X / Y / Z |
| **G** | — | Ink ⇄ Forms | — |

- **Existing keys keep their jobs:** Q, W, E, R, D, Z, X, Shift+C, Ctrl+Alt+3 (2D ⇄ 3D).
  - Edit mode's Points tab keeps 1, 2, 3 for points, edges, faces.
  - With the **Blender keymap** chosen, G stays Blender's move; Ink ⇄ Forms is in the Draw panel.
  - While the 3D Copy list is open, 1–6 still pick a format.
- **Change any key:** in a panel, click a row's key chip, then press the new key. drampt remembers it in this browser. A key that's already taken is refused, with a line naming its job. "Reset keys" in the key map puts them all back.

## 5. Pen arrows (Alt + right-click)

Adam: "when I press alt right click, arrow should appear; hover to right adjust width; hover to up is smoothing."

- **The arrows appear the moment you press** Alt + right-click, or Alt + the Wacom side button while hovering. They're around the pen tip, labelled, with each setting's current value.
- **Move toward an arrow** and only that setting changes:

| Direction | 2D Brush, Eraser, Touchpad | 3D Draw | 3D Sculpt, Relief |
| --- | --- | --- | --- |
| **→ / ←** | wider / thinner | thicker / thinner line or tube | bigger / smaller brush |
| **↑ / ↓** | more / less Smoothing | more / less Smoothing | more / less Strength or Depth |
| **↗ / ↙** | more / less Opacity | — | — |

- The chosen arrow lights up, and the others fade.
- A sample of the brush at its new width and smoothing draws beside the arrows, so you see the line you're about to get.
- Let go, or lift the side button, to keep it. Esc puts it back.
- **What changes from today:** width moves from up/down to right/left, Smoothing from diagonal to up/down, and 2D opacity from left/right to the diagonal. The arrows show it, and the first time each tool uses them, its plain line says so.

## 6. Batches

Each batch:
- Gets its own commit and push, its changelog entry, the browser tests it adds or touches plus the suites around it, screenshots for Adam (deviceScaleFactor 2), and a test-page republish.
- **Stops and asks** if anything isn't covered here, an existing key would change, or a test that passed before would have to be weakened.

| # | Batch | Files | Done when |
| --- | --- | --- | --- |
| 1 | **The panel and its opening:** one panel module; Alt+Q under the pointer (canvas, buttons, menus, Outliner); right-click on buttons, rows and a 3D piece (not the 2D canvas); long-press on touch; places itself on screen beside its target; drag, pin (kept after reload), Esc, outside click; Full and Lite, desktop, iPad, iPhone | new `sketchpad/extend.js` (server file list, test-page build, licence-free), `app.js`, `layout.js`, `app.css` | `tools/e2e/extend.js` opens a panel each way, moves it, pins it, reloads, and closes it; the brush wheel, the History dial and 3D orbit still work as before |
| 2 | **3D piece panel**, with hover preview (finish, form) and Esc to restore; one undo per kept change; Edit shape opens the right tab | `studio3d.js`, `extend.js`, `editmode3d.js` | Hovering a finish changes the piece and leaving restores it; clicking keeps it; Mirror, Edit shape, Duplicate, Cut, Delete and Sit on the floor all work from it |
| 3 | **3D Draw panel**, including **cross-sections** (round, flat, square) for Ink lines and tubes, kept with each line and exported | `draw3d.js`, `studio3d.js` (tube geometry with a profile), `extend.js` | A flat or square line draws, saves, reloads and exports (GLB, OBJ, STL) with its section; every Draw option is in the panel |
| 4 | **2D Brush panel**, with sample strokes per brush, colours and effects | `app.js`, `extend.js` | Picking a brush or colour from the panel draws with it; samples render |
| 5 | **Left-hand keys** and the readout | `app.js`, `studio3d.js`, `draw3d.js`, `editmode3d.js` | Each key in section 4 works in 2D and 3D; holding repeats; existing keys untouched (their tests pass) |
| 6 | **Pen arrows** | `app.js` (size drag), `draw3d.js` (sizing), `editmode3d.js` (brush size), `app.css` | Alt + right-click, mouse and pen hovering, shows arrows at once; each direction changes only its setting; the sample draws; Esc restores; `2d-polish.js` and `draw-3d.js` updated for the new directions |
| 7 | **Changing keys**, the **key map**, Reset keys | `extend.js`, `app.js` | A rebound key works after a reload; a clash is refused with its note; holding Alt+Q over empty canvas shows the map |
| 8 | **The other panels** (section 3 table, rows 4 onward) | `app.js`, `studio3d.js`, `camera3d.js`, `extend.js` | Each opens from Alt+Q and right-click and does what its menu does |
| 9 | **Release 1.1.11:** version, README ("Alt+Q, keys and arrows" explained plainly, with the key table), ROADMAP, CHANGELOG, CLAUDE.md test list, pull request #1 description, test page; full regression (every suite in `CLAUDE.md`) | docs and tools | All suites pass, or any that can't run say why; Adam gets the checklist in section 8 |

**Order:** 1 → 2 → 3 (3D first, as Adam asked), 4, 5 → 6 (the keys and arrows), 7, 8, 9. After batch 3 there's enough to try.

## 7. Decisions (taken as recommended)

| # | Decision | Taken |
| --- | --- | --- |
| 1 | Ways to open a panel | **Alt+Q**, plus right-click (not on the 2D canvas, where it's the brush wheel) and long-press |
| 2 | Left-hand keys | **Section 4**, changeable in the panels |
| 3 | Drawn lines "with the specs of a 3D object" | **Round, lit lines (1.1.10) plus a cross-section choice:** round, flat, square |
| 4 | Opacity on the arrows | **The diagonal** (↗ more, ↙ less); Shift + 1…0 too |

## 8. What only Adam can check (each batch's report repeats the relevant lines)

- A **Wacom** in Chrome: Alt + the side button while hovering shows the arrows, and Alt+Q isn't taken by the driver.
- **Windows Chrome**: Alt+Q does nothing of its own (it shouldn't).
- **iPad**: long-press opens a panel without starting a stroke; the Pencil still draws at once.
- The plain lines read well to him (wording is easy to change).

## 9. After this release

1. **Try it, then the release:** merge pull request #1 (0.7.0 to 1.1.11) into `main` (`PLAN-3d-print-glow-grain.md` step 3).
2. **1.2** (approved): Bake relief to surface (3D printing), Glow, Grain on any finish, the brush wheel and Touchpad mode in Edit mode (`PLAN-3d-print-glow-grain.md`).
3. **Draw in 3D follow-ups**, when wanted: panels that wrap round, front and side silhouettes into one form, cut along a drawn line.
4. **1.3 (2D)** and the optional suggestions (`PLAN-whats-left.md`).
5. **Housekeeping:** the plugin test file's two type warnings; two tests that run only from the server's folder; the cross save.
