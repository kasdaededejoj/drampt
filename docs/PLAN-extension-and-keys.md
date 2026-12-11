# Plan: the extension key (Alt+Q) and left-hand keys (1.1.11)

Status: **proposed: waiting for Adam's three answers at the end** (2026-12-11). Nothing in this plan is built. Asked for by Adam:

> "when I press alt + e on a SPECIFIC MENU item, it shows another new options that can enhance the item, e.g. pressing drawing key with alt e will allow me to choose other brush + colours with a new floating panel. Can we apply this concept elsewhere beyond, especially 3D cuz that's confusing."
> "with this key + my own convenience, I wanna be able to control certain enhancements with KEYS (the left side of my keyboard preferably): 3D options, or 2D / 3D brush options like smoothing."
> "do you wanna recalibrate by planning out first? also, reference our skill doc from master handover."

Read `CLAUDE.md` first. The layout itself stays as it is: Adam: "I'm okay with the current UI because it looks spacious" (UI review, 2026-12-11).

## 1. Recalibration: where drampt stands, and what the master asks for

**Where it stands.** Pull request #1 holds 0.7.0 to 1.1.10. The newest work is all 3D drawing:
- 1.1.8: Forms draw as a 3D tube while you draw; the Sculpt tool is gone.
- 1.1.9: Ink is merged in. Lines stay lines in space and join at depth.
- 1.1.10: Ink lines are real 3D objects, lit and shaded with a finish.

The UI review (20 changes) is parked; only its three bug fixes were made.

**What the master files ask for here** (completeness `SKILLS.md`, `PREFERENCES.md`, `START_HERE.md`), and how this plan follows each one:

| The master says | In this plan |
| --- | --- |
| "Teach one fundamental at a time, plainly" (Adam is learning 3D from scratch) | Every option in an Alt+E panel carries **one plain line** saying what it does to the object, so the panel teaches as you use it. 3D first, "because that's confusing". |
| "Show a preview he can turn, with toggles between options" (3D skill) | The 3D panels change the piece **live** as you hover or click an option, and Esc puts it back. You see the result before you keep it. |
| "Objects from his sketches: trace his outlines faithfully" (3D skill) | The Draw panel puts "what your line becomes" (Ink line, tube, padded form, flat panel, spun form) side by side, so the drawing stays his and only the 3D treatment changes. |
| "Plans as numbered batches: files touched, what done means, a stop-and-ask rule" (workflows) | Section 4. |
| "Two or three questions at a time, all before planning; none once he says go" | Section 5 has three. After "go", no more questions. |
| "Record every change in GitHub, in the same turn" | This plan, its changelog entry and each batch are pushed. |

**One thing to fix in the master:** completeness `MASTER_HANDOVER.md` still lists drampt as "just started: one commit". A **cross save** would bring it up to date. Adam to say when.

## 2. The extension key

**The key (changed 2026-12-11):** Alt+E is one of Chrome's own shortcuts (it opens Chrome's menu on Windows), so Adam asked for another. Proposed: **Alt+Q**. No browser uses it. It sits on the left hand, and it pairs with **Q**, which already opens the brush wheel. ("Alt+E" elsewhere in this plan means this key.)

**What you do.** Point at something and press **Alt+Q**. That something can be a tool button, a top-bar button, a menu item, or a piece in 3D (on the canvas or in the Outliner). A floating panel opens beside it with that thing's deeper options.
- Press Alt+E again, or Esc, to close it.
- Drag it by its title to move it, and pin it to keep it open.
- One panel at a time. Opening another closes the first, unless the first is pinned.

**Other ways to open it** (decision 1):
- **Right-click** on a tool or button opens the same panel. This matters on Windows, where Chrome may keep Alt+E for its own menu.
- **Long-press** opens it on the iPad.
- On a Mac, Alt+E normally types an accent. drampt catches the key itself, so that doesn't happen.

**What's in each panel.** Short, plain rows: the option, its control, and one grey line on what it does. The left-hand key for it (section 3) shows at the end of the row.

| Point at | The panel |
| --- | --- |
| **A 3D piece** (canvas or Outliner) | Colour and finish (swatches you hover to preview), Mirror X·Y·Z, Edit shape (Points, Sculpt, Deform, Relief, each with a line on what it's for), Duplicate, Folder, Delete, Sit on the floor, Frame it. **First to build.** |
| **3D Draw** | What your line becomes, side by side: Ink line, tube, padded form, flat panel, spun form. Then width, smoothing, pressure, Join lines, Show depth and symmetry X·Y·Z. |
| **2D Brush** | Every brush with a stroke preview, colours (swatches, recent, hex), size, opacity, smoothing, pressure feel, brush effects and Save brush. Adam's own example. |
| Eraser, Pen | Modes, size and pressure; stroke width and fill |
| Colour chip (2D, 3D) | All swatches, recent colours, hex, the eyedropper |
| Symmetry (2D) | Centre line, Follow, Around, Angled and their settings in one place |
| Move, Direct (2D) | Free Transform, The Turn, Select all, Bring forward and Send back |
| Scope | Ready-made sizes (A4, square, 4:5, 9:16) |
| 3D Move, Rotate, Scale | Exact numbers, snapping steps, Sit on the floor |
| ＋ Add (3D) | Shapes, dress form, model and lights, with small pictures |
| Views (3D) | The six views, cameras, lighting presets |
| Copy ▾, Export ▾ | The formats, as the menus have them |

## 3. Left-hand keys

The same keys in 2D and 3D, so the left hand stays on the keyboard while the pen draws. Hold a key and the setting keeps changing; a small readout beside the pen shows the value ("Size 12 px").

| Key | 2D Brush, Eraser, Touchpad | 3D Draw (Ink, Forms) | 3D Sculpt, Relief |
| --- | --- | --- | --- |
| **1 / 2** | smaller / bigger | thinner / thicker | smaller / bigger brush |
| **3 / 4** | less / more Smoothing | less / more Smoothing | less / more Strength (Sculpt), Depth (Relief) |
| **5** | Pressure on / off | Pressure on / off | Pressure on / off |
| **Shift + 1…0** | Opacity 10 %…100 % (as Photoshop) | — | — |
| **Alt + 1 / 2 / 3** | Symmetry on / off, next mode | Symmetry X / Y / Z | Symmetry X / Y / Z |
| **G** | — | Ink ⇄ Forms | — |

- **Existing keys keep their jobs:** Q, W, E, R, D, Z, X, Shift+C. Edit mode's Points tab keeps 1, 2 and 3 for points, edges and faces.
- **Change any key:** in an Alt+E panel, click a row's key and press a new one. drampt remembers it in this browser. Clashes are refused, with a note saying which job already uses that key.

## 3b. Arrows when you adjust with the pen (Alt + right-click)

Added 2026-12-11. Adam: "add arrow keys when adjusting with wacom pen: when I press alt right click, arrow should appear; hover to right, adjust width; hover to up is smoothing."

**Today:** Alt + right-drag (or Alt + the pen's side button while hovering) already adjusts the brush in one direction at a time. It's invisible until you move, and the directions differ: up and down is size, diagonal is Smoothing, and in 2D left and right is opacity.

**Proposed:**
- As soon as you press Alt + right-click (or Alt + the side button), a small **set of arrows appears around the pen tip**, each labelled. Move toward one and only that setting changes:
  - **Right / left:** wider / thinner (brush size, Ink width, tube width, Sculpt or Relief brush size).
  - **Up / down:** more / less **Smoothing** (in Sculpt and Relief, Strength or Depth).
- The arrow you're moving along lights up, and its value shows beside it ("Width 14 px").
- Let go, or lift the side button, to keep it. Esc puts it back.
- It works with the pen hovering (no touch), as now, and with a mouse.
- The same arrows everywhere: 2D Brush, Eraser and Touchpad mode; 3D Draw (Ink and Forms); Sculpt and Relief.
- **What changes:** size moves from up/down to right/left, and Smoothing from diagonal to up/down. The arrows show this the first time, so nothing is a surprise.
- **Opacity** (today left/right in 2D) needs a new place (decision 4). Recommended: the **diagonal** arrow, up-right more and down-left less; Shift + 1…0 (section 3) also sets it.

## 4. Batches

Each batch is pushed when done, with its changelog entry, test results and screenshots for Adam. **Stop-and-ask, every batch:** anything this plan doesn't cover, or any change to a key that already exists, waits for Adam.

| # | Batch | Files | Done when |
| --- | --- | --- | --- |
| 1 | **The panel itself:** opens from Alt+E (and right-click, long-press) on whatever is under the pointer; places itself beside it on screen; drag, pin, Esc; one plain line per row; works in Full and Lite, desktop and iPad | new `sketchpad/extend.js` (added to the server's file list and the test-page build), `app.js`, `app.css` | A test opens, moves, pins and closes a panel by each of the three ways; nothing else on screen changes |
| 2 | **3D piece panel**, with live preview of colour and finish on hover, Esc undoing the preview | `studio3d.js`, `extend.js` | A piece's panel changes its finish on hover and keeps it on click; Mirror, Edit shape and Duplicate work from it; one undo per kept change |
| 3 | **3D Draw and 2D Brush panels** | `draw3d.js`, `app.js`, `extend.js` | Every Draw option and every Brush option is reachable from its panel; brush previews draw |
| 4 | **Left-hand keys and the readout** | `app.js`, `studio3d.js`, `draw3d.js`, `editmode3d.js` | Each key in the table changes its setting in 2D and 3D; holding repeats; the readout shows; existing keys unchanged |
| 5 | **Changing keys** in the panels, remembered; clashes refused | `extend.js`, `app.js` | A rebound key works after a reload; a clash is refused with its note |
| 6 | **The other panels** in section 2 | `app.js`, `studio3d.js`, `camera3d.js`, `extend.js` | Each listed thing opens its panel |
| 6b | **Arrows for Alt + right-click** (section 3b): the arrows around the pen tip, right/left width, up/down Smoothing, opacity on the diagonal (2D), in 2D and 3D | `app.js` (sizeDrag), `draw3d.js` (sizing), `editmode3d.js` (brush size), `app.css` | Pressing Alt + right-click (or the side button) shows labelled arrows at once; each direction changes only its setting; the readout shows; Esc restores; works hovering |
| 7 | **Tests, docs, version 1.1.11**, screenshots | `tools/e2e/extend.js` (new), README, CHANGELOG, ROADMAP, CLAUDE.md | All browser tests pass; README explains Alt+E and the keys plainly |

Order: 1 → 2 → 3 (what you asked for first, and 3D first), then 4 and 5 (the keys), then 6, then 7. Batches 1 to 3 alone are worth a look before the rest.

## 5. Decisions for Adam (four)

| # | Decision | Recommended |
| --- | --- | --- |
| 1 | Ways to open a panel | **Alt+Q** (not a browser shortcut; next to Q, the brush wheel), **plus right-click and long-press** |
| 2 | The left-hand keys | **As in section 3**; change any later in the panels |
| 4 | Where opacity goes on the arrows, now that right/left is width (2D) | **The diagonal arrow** (up-right more, down-left less); Shift + 1…0 also sets it |
| 3 | "The same specs as a 3D object" for drawn lines (1.1.10 made them round, lit, shaded lines with a finish) | **Keep round, and add the line's cross-section to the Draw panel:** round (cord), flat (strap, tape), square (piping) |

Answer "go with the recommendations", or name the ones to change. On "go", batches 1 to 7 run in order without further questions.
