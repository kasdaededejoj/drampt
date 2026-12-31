# Changelog

Every change to the plan or the product, newest first, under **Improved**, **Added** and **Removed** (an empty heading is left out). Rule for all of Adam's projects (completeness `START_HERE.md`).

## 2026-12-31

### Added
- [Claude] **Paint Bucket (G), as in Photoshop.** Adam: "add the exact paint bucket tool from psd, and shortcut it to G."
  - Click to fill the area of like colour: **Tolerance** (0–255, starts at 32), **Contiguous** (on), **All Layers** (off), **Opacity** (number keys too) and **Mode**; **Alt-click** picks a colour. It's in the tool strip, the Alt+Q panel and the key map.
  - The fill is a vector shape, so it stays sharp in SVG and PDF. On empty space it sits behind your line art; click a filled area again to recolour it.
  - Not copied from Photoshop: Pattern fill, and the Anti-alias switch (vector edges are always smooth). G in 3D is still Ink ⇄ Forms.
  - New `tools/e2e/bucket.js` (16 checks).
  - Fixed: since the 2D feel change, Touchpad mode could briefly show a dot when the cursor touched down (the brush wheel test caught it). A single sample is now never drawn.

### Improved
- [Claude] **2D draws like Photoshop.** Adam: "drawing feels like I'm squeezing cheese paste via a toothbrush… preserve Photoshop drawing."
  - A mouse or touchpad now draws an even line at your Size. Before, the width followed your speed (slow was fat). Pen pressure still shapes the line. This covers the Round, Pencil, Marker and Eraser.
  - Smoothing starts at 10 % on every brush (was 40–70 %), with a lighter trail behind the pen.
  - Touchpad mode's Steady starts at 0 (was 12 px).
  - A Smoothing or Steady you never changed moves to the new default; values you set yourself stay. Old drawings keep their shape.
  - With no Steady string, Touchpad mode no longer leaves a stray dot when the cursor only touches down and leaves.
- [Claude] `brushes.js`: the check that expected speed-weighted pencil now expects an even line; new checks for the defaults, the even mouse line and the saved-settings move.

### Removed
- [Claude] **3D's top-to-bottom (Y) symmetry.** Adam: "remove horizontal symmetry. I only want vertical symmetry drawing for xyz." Draw, Edit mode, the piece's Mirror and the keys now offer X (left and right) and Z (front and back), the two upright mirrors. Alt+2 does nothing in 3D. A piece saved with a Y mirror keeps it, with a Y button so you can turn it off. 2D symmetry is unchanged.

## 2026-12-28

### Improved
- [Claude] **Touchpad mode: a click switches between drawing and erasing.** Adam: "instead of disabling it, when you press it, it turns into eraser; when you press it again, it reverts back to drawing. Tiki-taka." A click (a press of the touchpad) used to freeze the ink; now it swaps Draw and Erase, and a click while frozen resumes in the other one. Enter still freezes and resumes, Esc still freezes.
- [Claude] **Rubbing the eraser over nothing no longer leaves an empty undo step**, so Ctrl/Cmd+Z always takes back something you can see.

### Added
- [Claude] **↶ Undo and ↷ Redo buttons in Touchpad mode's bar** (and its Alt+Q panel). Adam: "can you also include a Ctrl+Z button, so it's easier".
- `touchpad.js` now 28 checks (the click swaps to erasing and back; the bar's Undo and Redo). Brushes 37, cleanse 14, 2D polish 50, 2D symmetry 20, history 23, effects 45, Lite 30, tablet and phone 56, panels 133 still pass.

## 2026-12-11

### Improved
- [Claude] drampt 1.1.11: **Alt + right-drag sizing speeds up the further you go**. Adam: "make sure the size increase is more scalable; it takes a couple of turns to reach max size".
  - A small move is still a fine change (20 px of movement changes the width by about 23). Further out it goes faster: 100 px gives 167, 150 px gives 300. So one drag takes a brush from 8 px to 300 px, and a 3D line or tube from 1 cm to about 10 cm in 300 px.
  - It stays the same both ways: going back left takes off exactly what going right added.
  - Applies to the 2D brush and eraser, Topstitch's weight, 3D Draw (lines and tubes), and Sculpt and Relief brushes.
  - New checks in `2d-polish.js` (one drag reaches 300 px, a small move stays fine) and `draw-3d.js` (one long drag goes from 1 to about 10 cm).
- [Claude] **drampt 1.1.11 released on the branch** (batch 9 of 9): version 1.1.11; README ("Alt+Q panels, left-hand keys and pen arrows", with the key table; Draw's cross-sections and arrows), ROADMAP (built), CLAUDE.md (the `extend.js` test; next is the release), tools README, the plan marked built, pull request #1's title and description, and the test page.
  - **Full regression, every suite in CLAUDE.md:** panels and keys 133, brushes 37, 2D polish 48, 3D studio 28, shape 35, relief 30, sets and camera 32, Lite 30, effects 45, cleanse 14, brush wheel 20, Touchpad 25, The Turn 25, Draw in 3D 49, export and Copy 25, 3D select 21, history and select 23, 3D symmetry 23, 2D symmetry 20, Ink 33, tablet and phone 56; studio, scope and narrow layout with no errors.
  - Three older tests moved to the arrows' directions (→ for width), as the plan said: `brushes.js` (hovering pen), `brush-wheel.js`, `ink-3d.js`.
  - Only Adam can check: a Wacom in Chrome (Alt + the side button shows the arrows; the driver doesn't take Alt+Q), Windows Chrome (Alt+Q does nothing of its own), iPad long-press (opens a panel, the Pencil still draws at once), and whether the plain lines read well.
- [Claude] drampt 1.1.11: **sizing is symmetrical, as in Photoshop**. Adam: "ensure symmetrical reduction when resizing using Alt, similar to Photoshop".
  - With the arrows (Alt + right-drag), going ← now takes off exactly what going → added. Before, right doubled the size and left only halved it.
  - 2D: each screen pixel you move is a pixel of width on screen. 3D Draw: 1 cm per 100 px. Sculpt and Relief: the ring follows the pen.
  - **Free Transform** already resized from the centre with Alt held, as Photoshop does (both sides move, the middle stays). A new check confirms it.
  - 2D polish 48 (both checks), Draw in 3D 49, Relief 30, Touchpad 25, panels 110 pass.

### Added
- [Claude] drampt 1.1.11, batch 8 of 9: **the other panels**. Each opens with Alt+Q or a right-click and does what its menu or bar does, with a plain line per option.
  - **2D:** Eraser (Area, Path, Object, each explained; size; pressure), Touchpad mode (draws or erases, Steady, when ink starts, Trim, then the brush's own panel), Pen (stroke, fill, symmetry), Move and Direct Selection (Free Transform, The Turn, Bring forward, Send back, Delete, Select all), **Scope** (A3, A4, square, 4:5, 9:16, 16:9, centred; Fit view; Clear scope), **Colour** (the chip), **Symmetry** (right-click ⟷ Symmetry: on, the four modes explained, Copies, Kaleidoscope, Angle, Pick line), **Copy and Export** (every format with its use), **Cleanse** (with Bring back).
  - **3D:** **Move, Rotate, Scale** with the piece's exact numbers (position cm, rotation °, scale %) and **Snap** that stays on (1 cm, 15°, 10 %), Sit on the floor; **＋ Add** with each shape as a little picture, bodies, forms from your drawing, a file, lights and a camera; **Views and lighting** (the six views, lighting, the set, look through a camera).
  - `extend.js` now 133 checks: each panel opens and does one thing. Studio 28, Cleanse 14, sets and camera 32, Scope and studio (no errors) still pass.
- [Claude] drampt 1.1.11, batch 7 of 9: **changing keys, the key map, Reset keys**.
  - **Change a key:** in a panel, click a row's key cap, then press the new key. drampt keeps it in this browser.
  - A key drampt already uses is refused, and the status line names its job ("Q is already the brush wheel"). So is another left-hand key ("3 is already Less Smoothing"). Esc keeps the old one. Shift + 1…0 (opacity) stays as in Photoshop.
  - **The key map:** hold Alt+Q over the empty canvas to see the left side of the keyboard, each key showing its job for the tool in hand (2D, 3D, Edit mode's tabs). Let go and it closes; a quick tap still opens the tool's panel. Keys you changed are outlined.
  - **Key map** and **Reset keys** are also at the end of the Brush and Draw panels, and in the ⋯ menu.
  - `extend.js` now 110 checks: listening, refusals naming the job, a new key working, still there after a reload, the map while held, Reset keys. Lite 30, tablet and phone 56, shape 35 still pass.
- [Claude] drampt 1.1.11, batch 6 of 9: **pen arrows**. Adam: "when I press Alt + right-click, arrows should appear; hover to the right adjusts width; hover up is smoothing".
  - **Alt + right-click** (or Alt + the Wacom side button while hovering) shows arrows round the pen tip at once, each named with its value.
  - **→ ←** width: the brush's size (the Fineliner's nib, Topstitch's weight), the 3D line or tube, the Sculpt or Relief brush.
  - **↑ ↓** Smoothing (Strength in Sculpt, Depth in Relief).
  - **↗ ↙** opacity (2D brushes).
  - The first move picks one, so a drifting hand never changes two. That arrow lights up and the others fade. A sample of the line you'll get shows beside them (in 2D, the brush itself). Let go to keep it; Esc puts it back.
  - **What changed:** width used to be up and down, Smoothing the diagonal, opacity left and right. The first time each tool shows the arrows, the status line says so.
  - Tests follow the new directions: 2D polish 46 (arrows at once, each direction changes only its setting, the sample, Esc), Draw in 3D 48, Relief 30. Touchpad 25 and the panels 100 still pass.
- [Claude] drampt 1.1.11, batch 5 of 9: **left-hand keys**. Adam: "control certain enhancements with keys, the left side of my keyboard".
  - **1 / 2** smaller / bigger (2D brush and eraser; 3D Draw line or tube; Sculpt and Relief brush).
  - **3 / 4** less / more Smoothing (Strength in Sculpt, Depth in Relief).
  - **5** Pressure on or off.
  - **Shift + 1…0** opacity 10 % to 100 %, as in Photoshop (2D).
  - **Alt + 1 / 2 / 3:** in 2D, Symmetry on or off and the next symmetry mode; in 3D, symmetry X, Y, Z for Draw, Sculpt, Relief and Points, and the selected piece's mirror otherwise.
  - **G** switches 3D Draw between Ink and Forms (with the Blender keymap, G stays Blender's move).
  - Hold a key and it keeps changing. A small readout beside the pen shows the value ("Size 12 px"). Keys are read by position, so a Mac's Option characters don't get in the way. The panels now show each row's keys.
  - Existing keys keep their jobs: Ctrl/Cmd+1 actual size, Ctrl/Cmd+0 fit, Ctrl/Cmd+Alt+3 2D/3D, Edit mode's Points 1/2/3, the 3D Copy list's 1–6.
  - `extend.js` now 100 checks. 2D polish 45, 2D symmetry 20, The Turn 25, Touchpad 25, shape 35, export 25, history 23, brushes 37 still pass.
- [Claude] drampt 1.1.11, batch 4 of 9: **the 2D Brush panel** (Alt+Q on the Brush button, or on the canvas while drawing).
  - **Every brush as a sample stroke** it drew itself, in your colour, effect brushes and your own too. Pointing at one says what it's for ("Chisel Marker: a flat, angled tip, for bold strokes and fills"); a click picks it.
  - **Colour:** recent colours and swatches, the Eyedropper, and any colour.
  - **The brush's own settings,** each with a plain line: Size, Opacity, Smoothing; Nib for the Fineliner; Shade for the pencil; Angle for the marker; Type, Stitch, Gap, Needle gap and Weight for Topstitch.
  - **Pressure** and **Pressure feel** (Soft, Normal, Firm, and the thinnest line), the brush's **effects** (it names them, and opens the Effects panel), **Save brush** and **Reset**.
  - The options bar follows whatever changes in the panel. A tall panel now stays below the top bars and scrolls inside.
  - `extend.js` now 79 checks: the panel, samples for every brush, picking a brush and colour and drawing with them, Size, effects, Reset. Brushes 37, Effects 45, brush wheel 20, Lite 30 still pass.
- [Claude] drampt 1.1.11, batch 3 of 9: **the Draw panel and line cross-sections**. Adam asked for lines "with the specs you would associate with a 3D object".
  - **Cross-section** for Ink lines and tubes: **Round** (a cord), **Flat** (a strap, a tape, a binding) or **Square** (piping). Each is shown as a little lit line in the panel.
  - A flat line lies flat on what you drew it on: the sheet, or the surface of a piece, point by point.
  - The section is kept with each line: it shows while you draw, after a reload, and in GLB, OBJ and STL exports.
  - A drawn line's own panel (and Properties → Section) changes it afterwards, previewed on hover.
  - **The Draw panel** (Alt+Q on Draw, or over the view while drawing) holds every Draw option, each with a plain line: Ink or Forms, Cross-section, Width (or Tube and Panel), what outlines become, Smoothing, Pressure, Join lines or Show depth, Symmetry X · Y · Z, Erase.
  - `extend.js` now 69 checks: the panel; a flat line is a quarter as thick as it is wide, a square one as thick as wide, a round one unchanged; still flat after a reload; GLB, OBJ and STL carry exactly its triangles. Ink 33, Draw in 3D 47, export 25, studio 28, symmetry 23 still pass.
- [Claude] drampt 1.1.11, batch 2 of 9: **the 3D piece panel**. Right-click a piece (or its Outliner row), or point at it and press Alt+Q.
  - **Colour:** your recent colours and the swatches. Point at one and the piece turns that colour; leave and it goes back; click to keep it.
  - **Finish:** each finish as a little lit sphere in the piece's colour (metals in theirs), with a line on what it's for ("Satin: a soft sheen that moves with the light: satin, silk, nylon"). Point at one and the piece wears it; leave, or press Esc, and it goes back; a click keeps it, as one undo step.
  - **Form** (for a drawn form): Inflate, Extrude, Revolve, each explained and previewed on the piece the same way.
  - **Mirror** X · Y · Z; **Edit shape** straight to Points or Curves, Sculpt, Deform or Relief, each with what it's for; **Duplicate, Folder, Cut, Delete, Sit on the floor** (new: rests it on the floor) and **Frame it**. Lines also get Width and Line → form.
  - The panel sits beside the piece on screen, not over it, so you can see what you're trying.
  - `tools/e2e/extend.js` now 57 checks: hover previews, putting back on leave and on Esc, one undo per kept change, colour, Mirror, Sit on the floor, Duplicate, Delete, Edit shape, the drawn form's Form. 3D studio 28, 3D select 21, Draw in 3D 47, symmetry 23, Ink 33, shape 35 still pass.
- [Claude] drampt 1.1.11, batch 1 of 9: **Alt+Q panels** (`sketchpad/extend.js`, new). Point at something and press **Alt+Q** for its deeper options, each with a plain line on what it does and its key.
  - **Other ways to open one:** right-click a button, a menu row or an Outliner row, or right-click a 3D piece without dragging (a right-drag still turns the view). On iPad, long-press a button. On the 2D canvas, right-click and hold is still the brush wheel, and Alt+Q there opens the current tool's panel.
  - **Where it goes:** beside what you pointed at, never over it, inside the window. Under the top bars, and as a sheet across the bottom on a phone.
  - **Using it:** drag it by its title. The pin keeps it open, and where you put it, after a reload. Alt+Q again, Esc or a click outside closes it; one unpinned panel at a time.
  - For now every button shows what it does, its key and **Use it**; the 3D piece has Frame, Duplicate, Delete. The richer panels (3D piece, Draw, Brush, then the rest) come in batches 2 to 8.
  - New test `tools/e2e/extend.js` (35 checks): every way of opening, moving, pinning across a reload, closing; the brush wheel, Q, the History dial and the 3D right-drag still work; iPad long-press; the phone sheet. Brush wheel 20, History and select 23, 3D select 21, Lite 30, tablet and phone 56, 2D polish 45, Draw in 3D 47 still pass.
- [Claude] **The final plan for 1.1.11** (`docs/PLAN-extension-and-keys.md`, rewritten). Adam: "good, recalibrate / maintain our final plan for our next execution (plan for opus extra)". All four recommended decisions are taken.
  - **Alt+Q panels:** right-click opens them too, except on the 2D canvas, where right-click stays the brush wheel. Long-press opens them on iPad. Each row has a plain line on what it does; 3D choices preview on hover; panels can be pinned.
  - **Line cross-sections:** round, flat or square, for Ink lines and tubes.
  - **Left-hand keys** and **pen arrows:** → width, ↑ smoothing, ↗ opacity, with a sample stroke.
  - **A key map** while you hold Alt+Q over empty canvas, and keys you can change.
  - **Nine batches,** each with files, "done when" and stop-and-ask, and a list of what only a real Wacom or iPad can confirm.
- [Claude] Plan update (not built): **arrows for Alt + right-click** (`docs/PLAN-extension-and-keys.md` section 3b). Adam: "when I press alt right click, arrow should appear; hover to right adjust width; hover to up is smoothing". Labelled arrows appear around the pen tip as soon as you press. Right and left change width, up and down change Smoothing (Strength or Depth in Sculpt and Relief), and opacity goes on the diagonal (decision 4). This works in 2D and 3D, hovering or touching. It is batch 6b.
- [Claude] Plan update: the extension key is now **Alt+Q**, not Alt+E. Adam: Alt+E is a Chrome shortcut. No browser uses Alt+Q, and it sits next to Q, the brush wheel (`docs/PLAN-extension-and-keys.md`).
- [Claude] **The plan for the extension key and left-hand keys** (`docs/PLAN-extension-and-keys.md`, 1.1.11, three decisions for Adam). Asked for by Adam: "alt + e on a specific menu item shows new options that enhance it… especially 3D", and "control enhancements with keys, the left side of my keyboard".
  - It starts with a recalibration against the master files (completeness `SKILLS.md`, `PREFERENCES.md`): teach one fundamental at a time (a plain line on every option), previews you can try before keeping, sketches first, and numbered batches with a "done when".
  - **Alt+E** (also right-click and long-press) opens a floating panel of deeper options for whatever you point at: a 3D piece, Draw and Brush first, then the rest.
  - **Left-hand keys:** 1/2 size, 3/4 smoothing (strength or depth in Sculpt and Relief), 5 pressure, Shift+1…0 opacity, Alt+1/2/3 symmetry, G for Ink or Forms. You can change any of them in the panels.
  - Seven batches.
  - It notes that completeness `MASTER_HANDOVER.md` still calls drampt "just started": a cross save is due.

### Improved
- [Claude] drampt 1.1.10, **Ink lines are real 3D objects**. Adam: "it should be drawing with the same specs you would associate with a 3D object."
  - **Lit and shaded:** each line is now a round line that takes the light, casts and catches shadows, and has a finish (satin to start; any finish in Properties), in your colour. Before, lines were flat and unlit.
  - **3D as you draw:** the line grows as a shaded tube under the pen, with its mirror images, as Forms already did. The ring still shows where it will join a line.
  - **Width** starts at 1 cm (it was 0.6) so the shape reads. Your saved width is kept.
  - Exports carry ink lines lit, like any piece.
  - `ink-3d.js` checks lit lines, shadows, the finish and the 1 cm start (33 checks).
- [Claude] drampt 1.1.9, **Ink and 1.1.8 together**. Two sessions each built a 1.1.8 from 1.1.7: Ink (the entry below, from another session, on `claude/admiring-euler-enwa42`) and "Draw is 3D as you draw" with the Sculpt tool removed. Adam approved combining them, so now:
  - Draw opens on **Ink**.
  - **Forms** grows its stroke as a 3D tube while you draw.
  - There is **no Sculpt tool**; Edit mode's Sculpt tab stays.
  - Three small fixes from the UI review (Adam keeps the layout as it is: "it looks spacious"):
    - The Full layout's Brush bar no longer says "Brush" twice. Lite, which has no tool name, keeps the label.
    - 3D Properties labels and pickers are no longer cut off: "Position cm" wraps, and "Matte cotton" and "None (floor)" read in full.
    - Switching Edit mode tabs updates the status line, which used to keep saying "Sculpt: … points" on Deform and Relief.
  - Tests: Ink 33, Draw in 3D 47, 3D select 21, 3D symmetry 23, studio 28, shape 35, export and Copy 25, Lite 30, tablet and phone 56, all passing.

### Improved
- [Claude] drampt 1.1.8, **Draw is 3D as you draw** (asked for by Adam: "I just wanna draw in 3D instantly… with Draw"). The stroke used to be a flat blue line until the pen lifted. Now, from its second point, it's a shaded 3D tube growing under the pen, on the drawing plane or on the piece, in your colour and Tube width, thinner where the pen presses lightly. Its mirror images (symmetry) grow with it. When the pen lifts it becomes the tube, form or panel as before. `draw-3d.js` checks the line is 3D while drawing.

### Removed
- [Claude] **The Sculpt tool** (B, added in 1.1.4) and its ball of clay. Adam: "I don't want a ball of clay, I just wanna draw in 3D." Edit mode's Sculpt tab (double-click a piece) is still there. `3d-select.js` now checks the tool is gone; `sym-3d.js` reaches Sculpt through Edit mode.

## 2026-12-10

### Added
- [Claude] drampt 1.1.8, **Ink: drawing in 3D, like drawing in 2D** (asked for by Adam after trying Sculpt: "I want something where I'm drawing in 3D literally… something like a 2D drawing but in 3D"). Plan and reasoning: `docs/PLAN-ink-3d.md`.
  - The Draw tool (D) gets two kinds at the start of its options bar: **Ink** (new, the default) and **Forms** (everything Draw did before).
  - **Ink keeps every stroke as a line in space:** flat and unlit like ink, the same width from every side (a very thin tube, so it exports, mirrors, selects and undoes like any piece), in the current colour. A closed outline stays a line; nothing puffs.
  - **Joining gives lines depth:** a stroke that starts or ends on a line joins it at its depth; from one line to another it lies between them, both ends exact. A ring shows where it will join. Otherwise a line lands on the piece under the pen (on its surface) or on the sheet facing you; **Shift** keeps the last sheet. Where two lines overlap on screen, the one in front is joined.
  - **E erases** (rub over lines; one undo brings them back), **D** draws again. Width (Alt + right-drag too), Smoothing, Pressure, Join lines, Erase and Symmetry X · Y · Z (off to start) in the options bar.
  - Ink lines: Properties shows Width cm and no Finish; **Line → form** makes a form from selected ink lines; double-click doesn't open Edit mode on them (it says why); (Sculpt (B) was removed when this was merged as 1.1.9.) New lines aren't selected, so the sheet and the mirrors stay where they were.
  - Fixed while building: a double-click on a line lying on a piece opened Edit mode on the piece behind it.
  - The try-it page (drampt sketchpad, https://claude.ai/artifact/2r8u2raxs7GoyBbMHnn2Bh) is republished with 1.1.8; `tools/build-test-page.py` now starts it with a doctype and a short description.
  - Test `tools/e2e/ink-3d.js` (33 checks). `draw-3d.js`, `3d-select.js` and `sym-3d.js` now start in Forms. Every 3D and layout test still passes (draw-3d 47, sym-3d 23, 3d-select 26, 3d-print 25, history-select 23, 3d 28, 3d-shape 35, 3d-relief 29, sets-camera 32, lite 30, tablet-phone 56).
- [Claude] drampt 1.1.7, **2D symmetry: Follow, Around and Angled** (asked for by Adam: "a 'following' symmetry… draw symmetry of objects in all angles"; all three readings, after the visualiser):
  - Symmetry gets four modes in the options bar: **Centre line** (as before: linked pairs across the upright centre line), **Follow**, **Around** and **Angled**.
  - **Follow** mirrors across a line you pick, at any angle, following its curve: Pick line then click a stroke or pen path, or Alt-click one any time. Draw a trunk, pick it, draw branches; Alt-click a branch and its leaves mirror across it. A purple dashed line shows the mirror.
  - **Around** repeats each stroke round the centre (the scope's, else the sheet's), 2 to 24 copies, with **Kaleidoscope** (every other copy mirrored). It's The Turn's idea, live while you draw.
  - **Angled** mirrors across a straight line through the centre at an angle (−90° to 90°, 30° to start).
  - The Brush, Touchpad mode, the Pen, the Eraser and Topstitch along a path all follow the mode. A stroke and its copies are a set: Move picks them together, Delete removes them, one undo takes them back. Each can still be edited on its own; unlike Centre line pairs, they aren't live-linked. The mode, copies, Kaleidoscope and angle are remembered.
  - Test `tools/e2e/sym-2d.js` (20 checks).
- [Claude] drampt 1.1.6, **3D symmetry on X, Y and Z** (asked for by Adam: "can we do symmetry on x y z, instead of just x"):
  - **X · Y · Z toggles everywhere symmetry was X only:** Mirror in Properties, Draw, and Edit mode's Points, Sculpt and Relief. X is left and right, Y top and bottom, Z front and back. Two axes make 4 in all, three make 8. Each letter is in its axis's colour (X red, Y green, Z blue, as the move handles).
  - **You can see the mirrors:** a faint plane in each axis's colour shows where each one sits, in Edit mode, while Draw is on, and on a selected piece that has Mirror on. They're left out of renders and exports.
  - **Mirror (Properties)** makes live mirror images that share the piece's shape (edits show on every side) and export with it. X and Z mirror across the middle of the scene, as Mirror X did; Y mirrors across the middle height of the other pieces (a dress form's torso). Scenes saved with Mirror X open as before.
  - **Draw** mirrors across the middle of the piece you draw on, in that piece's own directions, so a turned piece mirrors along itself. On a drawing plane it mirrors across the selected piece, or the middle of the view. Every drawn piece's mirror images are now live, as Mirror is. Before, a piece drawn away from the centre line got a separate mirrored copy. An axis the piece is drawn across, or lies on, adds nothing.
  - **Edit mode:** Points, Sculpt and Relief share one set of toggles, in the piece's own directions. Sculpt and Relief paint at every mirror image. A relief stamp mirrored an odd number of times is turned over, as in a real mirror.
  - Fixed: switching to Sculpt (B) from Draw left Draw's chip open.
  - Test `tools/e2e/sym-3d.js` (23 checks). `draw-3d.js` now expects live mirror images.
- [Claude] drampt 1.1.5, **Select all, Cleanse keys and the History dial**, in 2D and 3D (asked for by Adam; plan approved: "all works"):
  - **Ctrl/Cmd+A selects everything.** In 2D that's every stroke, shape and picture on visible, unlocked layers, picked with Move (Live Turn copies follow their original, so they're left out). In 3D it's every piece; lights, cameras and the set stay out. In Edit mode it still selects all points.
  - **Delete after Select all is a Cleanse:** the same sweep, one undo, and ⋯ → Bring back. It wipes what was selected, so hidden and locked layers or pieces stay. Deleting only some things is an instant delete, as before.
  - **Shift+C is Cleanse,** the same as Ctrl/Cmd+E, in both studios. Ctrl/Cmd+Shift+C still copies SVG.
  - **The History dial:** hold Ctrl/Cmd and right-drag in a circle round where you pressed. Anticlockwise undoes and clockwise redoes, a step for each eighth of a turn, like turning a clock's hands. A ring shows the steps (orange going back, blue going forward) and the drawing changes as you wind. Let go to keep it; Esc goes back to where you started. At either end of the history it stops and says so. In 3D, right-drag without Ctrl/Cmd still orbits; in 2D, right-click and hold still opens the brush wheel.
  - Lite's ⋯ menu gains **Select all**.
  - Test `tools/e2e/history-select.js` (23 checks).
- [Claude] **The plan for Select all, the History dial and symmetry** (`docs/PLAN-symmetry-history-cleanse.md`, ten decisions for Adam), asked for by Adam:
  - **1.1.5:** Ctrl/Cmd+A selects everything, Delete after it is a Cleanse, and Shift+C is Cleanse, in 2D and 3D. The History dial: Ctrl/Cmd + right-drag in a circle, anticlockwise undoes and clockwise redoes.
  - **1.1.6:** 3D symmetry on X, Y and Z wherever it's X today.
  - **1.1.7:** "following" symmetry. Three readings are set out; recommended: the mirror line follows the drawing at any angle and can bend, so a branch is the mirror for its leaves, and in 3D symmetry follows the piece.
  - It also lists everything left, in order. `docs/ROADMAP.md`, `docs/PLAN-whats-left.md` and `CLAUDE.md` point to it.
- [Claude] drampt 1.1.4, **3D: highlighting, Cut and Paste, a Sculpt tool, and drawn forms that show their depth** (asked for by Adam):
  - **Highlighting:** a selected piece gets a solid outline in the accent colour instead of a box. The piece under the pointer gets a faint outline (with Select, Move, Rotate, Scale, for a mouse or a pen held above the screen). With **Select, drag on empty space** to draw a box: the pieces it touches light up, and letting go selects them (Shift adds). Lights, cameras and flat planes keep a box. New `sketchpad/highlight3d.js` (added to the server's file list).
  - **Cut, Copy, Paste, Delete:** **Ctrl/Cmd+X** cuts the selected pieces and **Ctrl/Cmd+V** pastes them back where they were. **Ctrl/Cmd+C** (which opens the Copy list) also remembers them, so Ctrl/Cmd+V pastes a copy 20 cm along. **Delete** or Backspace removes them, as before. The Outliner gains **Cut** and **Paste** buttons for the iPad. A picture on the clipboard still becomes fabric on the selected piece.
  - **Sculpt tool (B), in the tool column under Draw:** sculpt the selected piece with the pen, like clay (Edit mode's Sculpt tab, one tap away). With nothing selected it starts a ball of clay. The first time, it picks the **Draw** brush, which builds up where the pen goes. Pressing harder pushes more; B again, ✓ Done or any other tool stops.
  - **Draw: Show depth** (on by default): after a closed outline becomes a form or panel, the view turns 30° round it and back, so a form drawn facing you shows it's 3D. Any touch, click, key or scroll ends the turn at once. It's a toggle in Draw's options.
  - The floor no longer hides the bottom of a piece's outline.
  - Test `tools/e2e/3d-select.js` (26 checks). `draw-3d.js` turns Show depth off, since it measures the view right after drawing.

### Improved
- [Claude] drampt 1.1.3, **3D: zoom by clicking, and Copy as a 3D file** (asked for by Adam):
  - **Z zooms by clicking, not hovering:** hold Z with any tool and click to zoom in a step, Alt-click to zoom out, or drag up and down. Moving the mouse alone no longer zooms. A tap of Z still picks the Zoom tool, which now does the same without holding Z. (2D is unchanged.)
  - **Ctrl/Cmd+C in 3D opens a numbered Copy list at the top right** (under Send; in Lite under Copy ▾): press **1** PNG, **2** SVG, **3** GLB, **4** OBJ, **5** STL or **6** USDZ, or click one. PNG and SVG go on the clipboard. A browser page can't put a model file on the clipboard, so a 3D file is saved into the project's `drampt-sketches/` folder and its **full path** is copied: paste it into File › Import in Blender (or the open box in CLO3D, Marvelous Designer), or into the chat. On the test page the file downloads instead. Ctrl/Cmd+Shift+C still copies SVG straight away.
  - The server gains one small, checked route for this (`POST /model`: GLB, OBJ, STL or USDZ only, each checked to be what it says, up to 30 MB); its file list is unchanged and nothing copied is sent to Claude.
  - Tests: `3d-relief.js` checks clicking and dragging with Z (and that hovering doesn't zoom), `3d-print.js` the Copy list (25 checks).

## 2026-12-09

### Added
- [Claude] **The plan for what's next** (`docs/PLAN-3d-print-glow-grain.md`, nine decisions for Adam), asked for by Adam: a 20-minute checklist to try 0.7 to 1.1 (on the test page with no install, or with `claude --plugin-dir` from the branch); **1.1.1, right sizes in every export** (found while planning: GLB and USDZ open 100× too big, STL prints 10× too small); the release (pull request #1, tag v1.1.1); then **1.2, 3D you can make:** Bake relief to surface for 3D printing (Detail 0.2–1 mm, a closed-mesh check), a Glow finish with bloom, Grain on any finish, the brush wheel and Touchpad mode in Edit mode. Draw in 3D follow-ups wait until Adam has tried 1.1. `docs/ROADMAP.md` and `docs/PLAN-whats-left.md` point to it.
- [Claude] drampt 1.1.0, **Draw in 3D** (asked for by Adam; every recommendation taken). A **Draw** tool (D, the pencil in the 3D tool column):
  - **A closed outline in space becomes an Inflated form,** puffed toward you; a chip beside it (and Properties → Form) switches it to **Extrude** or **Revolve**. Double-click → Curves edits its outline, as with forms from your drawing.
  - **Where it lands:** on the piece under the pen; otherwise on a light grid through the selected piece (or the middle of the scene) facing you; in Front, Back, Left, Right or Top, that view's plane. **Shift** keeps the last plane, so you can orbit and draw across it.
  - **A closed outline on a piece becomes a panel** that follows its surface with a thickness (pockets, patches, yokes), on the side facing you.
  - **An open line becomes a tube** (cords, piping, straps) as wide as the Size, thinner where the pen pressed lightly; on a piece it lies on the surface. Properties → Width cm.
  - **X symmetry, on by default:** the twin is drawn across the middle of the piece or plane (a live Mirror X on the centre line, a mirrored copy off it); one undo removes both.
  - Options: Size, Panel thickness, Smoothing (the 2D engine's), Pressure, Symmetry; Alt + right-drag or the pen's side button while hovering sizes (up and down) and smooths (diagonal); Esc cancels. The Apple Pencil draws and fingers orbit once a pencil is seen.
  - Drawn pieces export to OBJ, STL and GLB. New `sketchpad/draw3d.js` (added to the server's file list), test `tools/e2e/draw-3d.js` (30 checks). The plan lists how the build differs (`docs/PLAN-draw-in-3d.md`).
- [Claude] **The Draw in 3D plan (1.1)** (`docs/PLAN-draw-in-3d.md`, six decisions for Adam), asked for by Adam: a Draw tool in the 3D view. A closed outline becomes an Inflated form, with Extrude and Revolve a chip away; an outline on a piece becomes a panel that follows its surface; an open line becomes a tube (cords, piping, straps); X symmetry; Apple Pencil. It's built on the existing "From your drawing" forms and the 2D brush engine. The earlier 1.1 (3D) and 1.2 (2D) briefs become 1.2 and 1.3 (`docs/ROADMAP.md`, `docs/PLAN-whats-left.md`).

### Removed
- [Claude] A compiled Python cache file that slipped into the 1.1.0 commit; `.gitignore` now leaves out `__pycache__/` and `*.pyc`.

### Improved
- [Claude] drampt 1.1.2, **outlines drawn in several strokes become 3D forms, and you can select what you draw** (reported by Adam: "I need to be able to select the items for 3D" and "it kinda works, but I can't turn it into the 3D shape": his rectangle, drawn in four strokes, came out as four thin black tubes, some on the box beside it):
  - **Strokes that meet carry on one line.** A stroke that starts at the open end of the last line continues it, on the same plane or piece, even when it starts over another piece. When the line comes back to its start, its strokes become one form (or one panel on a piece), as one closed stroke does. The chip beside it switches Inflate, Extrude or Revolve, or **Keep lines**; Undo also brings the lines back.
  - **Click or tap selects with Draw on** (Shift adds); a click on nothing selects nothing. Before, a click with Draw did nothing. With any tool, a click within 6 px of a line (14 px with a pen or finger) picks the line, unless something solid is in front of it there: lines are thin targets.
  - **Lines you've already drawn can become a form:** select them and a chip says "4 lines → form: Inflate · Extrude · Revolve" (also in Properties). They're joined end to end, in whatever order, on the plane that fits them best. A line with a mirrored twin takes its twin along.
  - **One stroke that nearly closes is an outline:** its ends may be 24 px or 12 % of its size apart (it was 18 px), so big outlines don't need a perfect finish.
  - The options bar says "Outlines become" before Inflate · Extrude · Revolve, and the Draw tool's hint says how outlines and clicks work.
  - **2D "From your drawing":** a brush stroke now gives the line you drew (its spine), not the outline of its ink, which for an open stroke was a thin sliver; and several open strokes selected together (Shift-click with Move) join end to end into one outline, which Rebuild from drawing joins again.
  - `tools/e2e/draw-3d.js` checks all of it (47 checks, 17 new).
- [Claude] drampt 1.1.1, **right sizes in every 3D export** (found while planning 1.2; Adam: "go, build 1.1.1"):
  - **GLB** (and Send's .glb) and **USDZ** are written in metres, as their formats say: a 65 cm dress form opened 65 m tall in Blender and in iPhone AR.
  - **STL** and **OBJ** are written in millimetres, what slicers read: a 3 cm button printed 3 mm wide. OBJ's message says to choose mm when importing into CLO3D or Marvelous Designer.
  - The Export menu names each unit, and the message after exporting says it; an STL with relief now says the relief isn't in it (that note was overwritten before).
  - **Import** reads GLB in metres and STL and OBJ in millimetres, trying metres or centimetres when a size makes no sense (so a GLB from before 1.1.1 still comes in right), and says which it read. A big model is no longer shrunk to 1 m: a 170 cm avatar comes in 170 cm tall.
  - New test `tools/e2e/3d-print.js` (20 checks), which reads the files the way other apps do.
- [Claude] drampt 1.0.2, **Alt + right-drag changes one thing at a time** (reported by Adam: it changed two settings at once, oddly): the first 10 px of movement picks the setting, and it stays picked until you let go, so a hand that drifts never changes two. **Up and down: Size** (Fineliner: nib; Stitch: weight); **diagonal: Smoothing** (up is smoother, down less); **left and right: Opacity**. Before you move, the readout lists all three; then it shows only the one you're changing. In 3D Sculpt and Relief: up and down the size, left and right Strength or Depth, one at a time. `tools/e2e/2d-polish.js` checks each direction (45 checks).
- [Claude] drampt 1.0.1, **pen size and Smoothing** (reported by Adam):
  - **The pen no longer draws bigger than the Size:** full pressure drew 1.6× the Size (a 20 px brush drew 32 px), wider than the cursor ring; a slow mouse line too. Now the Size is the widest a stroke gets and lighter pressure draws thinner, as in Photoshop; the Eraser too. Strokes drawn before keep their width when edited.
  - **Alt + the pen's side button works while hovering:** it only worked with the pen touching; now hovering over the tablet sizes the brush too, in 2D and in 3D Sculpt and Relief; letting go of the side button (or Alt) ends it.
  - **Smoothing works and no longer lags:** it barely took out a shaky hand, while at 100 % the line trailed 19 px behind the pen. Now each point is averaged with the line around it (up to 48 screen px at 100 %, the same at any zoom), the tip stays under the pen, and the default 50 % is about twice as smooth as before. The Chisel Marker's own laggy filter is gone.
  - `tools/e2e/brushes.js` checks all three (37 checks).

## 2026-12-08

### Added
- [Claude] drampt 1.0.0, **tablet and phone on the Lite layout** (every recommendation taken):
  - **Layouts by input and width:** a touch screen gets Lite with 46 px tools, ↶ ↷ in the top pill and a one-row options bar that scrolls; a phone (under 700 px) gets a dock along the bottom, the options row above it, Colour, Layers and Effects as bottom sheets (swipe down or touch beside to close), and a Send sheet with the note; safe areas for the notch and home bar.
  - **Pencil draws, fingers navigate:** automatic after the first pencil stroke (⋯ → Fingers draw too switches it); two-finger pinch and pan; two-finger tap undoes, three-finger tap redoes; touch and hold picks a colour; a palm resting while the pencil draws is ignored.
  - **Touch for every shortcut:** hold the Brush button for the brush wheel; ⟋ Straight; 🗑 Delete; ↶ Point and ✓ Done for the Pen; Free proportions and From centre in Free Transform; ⋯ → Import an image and Take a photo; Touchpad mode shows once a hovering pencil is seen; larger handles; a tap stops a Cleanse.
  - **3D on touch:** double tap to edit, two- and three-finger taps, an on-screen walk stick, 1.5× pixels on phones.
  - New test `tools/e2e/tablet-phone.js` (56 checks).
- [Claude] **The tablet and phone plan (1.0), rewritten on the Lite layout** (`docs/PLAN-mobile-tablet.md`, six decisions for Adam): touch-sized Lite on tablets with ↶ ↷ and a one-row options bar; a dock, a slim options row and bottom sheets on phones; pencil draws and fingers navigate; pinch, two- and three-finger taps; a touch control for every shortcut (the brush wheel from the Brush button, Cleanse, the Turn, Touchpad mode with a hovering pencil); 3D on touch. Measured what breaks today on iPad and iPhone; mockups from the real page.
- [Claude] drampt 0.13.0, **The Turn** (Shift+T; every recommendation taken): turned, layered copies of a design around a pivot in the scope: drag to turn (Shift 15°, arrows 1°), Copies, Full circle, Fade, Scale each, Hue each, Blend, **Kaleidoscope** (every other copy mirrored), Clip to scope (kept in SVG and PDF); the copies are layers in a "Turn of" group; **Live** copies follow the original and are made again after each change (left out of undo snapshots and the autosave), Detach makes them ordinary layers; effects keep their light. New `sketchpad/turn.js`, test `tools/e2e/turn.js` (25). The PDF export learned clip paths.
- [Claude] drampt 0.12.0 (every recommendation taken):
  - **Cleanse (Ctrl/Cmd+E):** wipes everything drawn and keeps the layers, with a sweep; Esc stops it; one undo brings it back; ⋯ → Bring back the cleansed sheet after a reload; locked layers kept; in 3D the pieces go and the set, lights and cameras stay.
  - **The brush wheel:** hold Q (or right-click and hold) for every brush in a ring around the cursor, with live samples; move toward one and let go; a tap keeps it open; fixed places; your own brushes on page 2.
  - **Touchpad mode (Ctrl/Cmd+B, or N):** the current brush draws with no button held; Enter or a click freezes and resumes; the ink waits for the cursor to settle; the dash off the canvas is trimmed; pans split strokes; Steady; an even line; hover erasing (E).
  - **Pressure feel** (Soft, Normal, Firm, Thinnest) for a stylus; **brushes remembered** between visits; **＋ Save brush** and **↺ Reset**.
  - New `sketchpad/wheel.js`; tests `tools/e2e/cleanse.js` (14), `brush-wheel.js` (20), `touchpad.js` (25).
- [Claude] **`docs/PLAN-whats-left.md`**: everything drampt doesn't have yet, in order (release, 0.12.0, 0.13.0, 1.0, 1.1 3D, 1.2 2D), with briefs for what had no plan (Pressure feel, brushes remembered, Kaleidoscope, Bake relief to surface, Glow and Grain finishes in 3D, the wheel and Touchpad mode in 3D, more layer styles, adjustment layers, a colour wheel, warp and perspective), suggestions not asked for (text and callouts, measurement lines, print repeat tiles, palettes), what isn't planned and why, and every open decision in one table.
- [Claude] Plan for **The Turn** (`docs/PLAN-turn.md`, four decisions for Adam): Shift+T duplicates the design onto new layers and turns each copy around a pivot in the scope (angle, copies, Full circle, fade, scale, hue, blend, clip to scope), for layered rosettes and spirals; Live copies follow the motif as you draw; planned as 0.13.0.
- [Claude] Plan for **Touchpad mode** (`docs/PLAN-touchpad-mode.md`, five decisions for Adam): Ctrl/Cmd+B turns it on; the current brush draws as soon as the cursor is on the canvas, with no button held; Enter (or a click) freezes and resumes; each run of ink is one undoable stroke; guards against drawing on the way to a toolbar; a Steady stabiliser for fingers; works with the Eraser too. Planned for 0.12.0 with Cleanse and the brush wheel.

### Improved
- [Claude] Lite's Colour, Layers and Effects cards open again in windows narrower than 760 px (an older Full-layout rule hid them).
- [Claude] The brush wheel lights nothing until the pointer moves, so letting go where it opened keeps the brush.
- [Claude] Roadmap: 1.0 built.
- [Claude] The one-file test page sets the phone viewport, so phones get the phone layout there too.
- [Claude] Roadmap: 0.13.0 built; tablet and phone (1.0) is next, its plan now rewritten on the Lite layout.
- [Claude] Hover Draw became Touchpad mode: it draws with the current Brush (no separate brush), starts by itself, and Enter or a click freezes it; `tools/e2e/brushes.js` follows the new rules.
- [Claude] Roadmap: 0.12.0 built; The Turn (0.13.0) is next.
- [Claude] Roadmap: 0.12.0 now holds Cleanse, the brush wheel and Touchpad mode; The Turn follows as 0.13.0, before tablet and phone (1.0).
- [Claude] Roadmap: release row updated (pull request #1 holds 0.7.0 to 0.11.0; tag v0.11.0); 0.12.0 adds Pressure feel and remembered brushes; 0.13.0 adds Kaleidoscope; new rows 1.1 (3D) and 1.2 (2D). Status notes on the release and tablet plans point to the new plan.

## 2026-12-02

### Added
- [Claude] drampt 0.11.0, **effects built into the brushes** (`docs/PLAN-effects-brushes.md`, every recommendation taken): an Effects panel (**fx** on the Lite rail; under Layers in Full) puts Drop shadow, Glow, Echo, Outline, Grain and Gradient on the brush, the selection or a whole layer (a layer's shadow and glow made of the layer as one piece); presets (Neon, Soft shadow, Cut paper, Grain, Chalk, Echo trail) and your own (＋ Save); six effect brushes (Glow pen, Neon tube, Shadow marker, Grain pencil, Spray, Echo brush); Shift+[ ]; Adjust for pasted pictures (brightness, contrast, saturation, hue, warmth, black & white). Effects stay live and editable (core points, eraser, colour, Free Transform, symmetry, undo, reload); SVG gets real filters, PDF a picture of each blur, grain and echo stay vector. New `sketchpad/fx.js`, `sketchpad/fxpanel.js`, `tools/e2e/effects.js` (45 checks).
- [Claude] Plan for 0.12.0: **Cleanse** (Ctrl/Cmd+E wipes the canvas or the 3D scene, undoable, with a sweep) and the **brush wheel** (hold Q: every brush in a ring around the cursor; move toward one and release) (`docs/PLAN-cleanse-and-brush-wheel.md`, five decisions for Adam).
- [Claude] The drampt plugin, 0.1 to 0.10.0, from the build branch (pull request #1): `/drampt` opens a 2D drawing studio (vector brushes, pen, layers, scope, Free Transform, symmetry, core points) and a 3D studio (forms from your drawings, Edit mode, keris-style Relief, sets, a camera with shots, MP4 video, walk mode, a measured model), in the Lite layout by default; Send puts PNG, SVG, GLB or MP4 into the project and the chat. See `README.md`.
- [Claude] Plans in `docs/` (`docs/ROADMAP.md` orders them): built through 0.10.0; next, effects and enhancements built into the brushes (1.1, moved ahead by Adam), then tablet and phone (1.0).
- [Claude] Browser tests in `tools/e2e/` and the one-file test page build in `tools/`.
- `START_HERE.md` (for any AI: the master, Adam's essential preferences, what to note), `CLAUDE.md`, `AGENTS.md` and this changelog.

### Improved
- [Claude] Roadmap: effects ship as 0.11.0, ahead of tablet and phone (Adam's call); Cleanse and the brush wheel are next (0.12.0), then tablet and phone (1.0).
- [Claude] The PDF export compresses its content and writes gradient fills as PDF shadings; the test-page build links the effects modules.
