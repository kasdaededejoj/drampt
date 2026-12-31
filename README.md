# drampt

Draw beside the chat in Claude Code and send your work to Claude as visual reference. No Photoshop round trip, no exporting.

`/drampt` opens a drawing studio in Claude's built-in browser. Press **Send** and the sheet is saved to `drampt-sketches/` in your project as a PNG and an SVG, then goes straight into the conversation with your note.

**The Lite layout** (the default): the drawing fills the window and the controls float over it.
- **Top left:** the 2D | 3D switch and **⋯**: New, Sheet or Infinite, Export, the Eyedropper, Hand and Zoom tools, Focus, and the Full layout.
- **Top right:** Copy ▾, your note, Send.
- **Left:** the tools, in a column.
- **Bottom:** the tool options, in one bar. **ⓘ** shows the tool's tips.
- **Right edge:** a slim rail that opens **Colour**, **Layers** (in 3D, **Outliner and Properties**) and **fx**, the Effects panel, as cards; click away or press Esc to close them.
- **Messages** show for a moment above the bar.
- **While your pen is down,** everything steps back.
- **Tab hides it all** (Focus; in 3D Shift+Tab, since Tab opens Edit mode).

**On a tablet or phone** (1.0): touch screens get Lite with finger-sized buttons, **↶ ↷** in the top pill and an options bar that scrolls sideways. On a phone (under 700 px) the tools become a **dock along the bottom**, the options sit in one row above it, Colour, Layers and Effects open as **bottom sheets** (swipe down, or touch beside one, to close), and **Send** opens a sheet with the note.
- **Pencil draws, fingers navigate:** until a pencil is used, a finger draws; after the first pencil stroke one finger pans, and a palm resting while the pencil draws is ignored. **⋯ → Fingers draw too** switches it.
- **Two fingers** pinch to zoom and drag to pan; a **two-finger tap undoes**, a **three-finger tap redoes**; **touch and hold** picks the colour under the finger.
- **Hold the Brush button** for the brush wheel; drag toward a brush and lift.
- Buttons stand in for keys: **⟋ Straight** (Shift) in the Brush and Eraser options, **🗑 Delete** in Move and Direct Selection, **↶ Point** and **✓ Done** for the Pen, **Free proportions** and **From centre** in Free Transform; **⋯ → Import an image** and **Take a photo** (fabric swatches). Touchpad mode shows once a hovering pencil is seen.
- **3D:** a double tap edits a piece, two- and three-finger taps undo and redo, and walking shows an on-screen stick.

**⋯ → Full layout** gives the Photoshop and Illustrator frame instead: tools on the left, options along the top, Colour, Layers and Effects panels on the right. Its **Lite** button switches back. drampt remembers your choice.

## Alt+Q panels, left-hand keys and pen arrows (1.1.11)

**Alt+Q: point at anything for its deeper options.** Hold the pointer over a tool, a button, a menu row, the colour, a 3D piece or an Outliner row, and press **Alt+Q**. A panel opens beside it with everything that thing can do, each option with one plain line on what it's for.
- **Other ways to open one:** right-click a button or row, or right-click a 3D piece without dragging (a right-drag still turns the view). On an iPad, long-press. On the 2D canvas right-click and hold is still the brush wheel; Alt+Q there opens the current tool's panel.
- **In 3D, try before you keep:** point at a finish, a colour or a form and the piece shows it; move away, or press Esc, and it goes back; a click keeps it, as one undo step.
- **Using one:** drag it by its title; the pin keeps it open, where you put it, after a reload too. Alt+Q again, Esc or a click outside closes it.
- **The panels:** a 3D piece (colour, finish, form, mirror, edit shape, and more), 3D Draw (with line **cross-sections**: round, flat, square), 3D Move, Rotate and Scale (exact numbers, snapping), ＋ Add (each shape as a picture), views and lighting, the 2D Brush (every brush as a sample stroke), Eraser, Touchpad mode, Pen, Move, Scope (A4, A3, square, 4:5, 9:16, 16:9), Colour, Symmetry, Copy and Export, Cleanse. Any other button shows what it does and its key.

**Left-hand keys** change what you use most while the pen draws. Hold one and it keeps going; a small readout beside the pen shows the value.

| Key | 2D Brush, Eraser, Touchpad | 3D Draw | 3D Sculpt, Relief |
| --- | --- | --- | --- |
| **1 / 2** | smaller / bigger | thinner / thicker | smaller / bigger brush |
| **3 / 4** | less / more Smoothing | less / more Smoothing | less / more Strength (Sculpt), Depth (Relief) |
| **5** | Pressure on / off | Pressure on / off | Pressure on / off |
| **Shift + 1…0** | Opacity 10 % … 100 % | | |
| **Alt + 1 / 2 / 3** | Symmetry on / off, next symmetry | Symmetry X, —, Z | Symmetry X, —, Z |
| **G** | | Ink ⇄ Forms | |

With another 3D tool, Alt + 1 / 3 mirror the selected piece on X / Z. Existing keys keep their jobs (Edit mode's Points tab keeps 1, 2, 3; the 3D Copy list keeps 1–6; with the Blender keymap G is still move).
- **Change a key:** in a panel, click a row's key cap, then press the new key. A key drampt already uses is refused, and the status line names its job. Shift + 1…0 stays as in Photoshop.
- **The key map:** hold Alt+Q over the empty canvas to see the left of the keyboard with each key's job for the tool in hand; let go and it closes. **Key map** and **Reset keys** are also in the Brush and Draw panels and the ⋯ menu.

**Pen arrows** (Alt + right-click): see "Pen arrows" under Tools, below.

## Tools

| Tool | Key | What it does |
| --- | --- | --- |
| Move | V | Select (Shift-click for more), drag to move, arrows to nudge, Delete to remove. **T** (or Ctrl/Cmd+T) Free Transform |
| Direct Selection | A | Drag anchor points and curve handles. Alt-drag a handle for a corner. A brush stroke shows its few **core points** (the line you drew), not its outline; dragging them redraws the stroke in the same brush, and **Stroke width** thickens or thins it. **Simplify** thins out the points of any other path. Delete removes the picked point (or, with none picked, the path). With **⟷ Symmetry** on, a point's mirror partner in the same path moves with it. **Stitch along path** adds a topstitch beside the selected path |
| Pen | P | Click for corners, drag for curves, click the first point to close, Backspace takes back the last point, Enter or Esc to finish |
| Brush | B | Five presets and six effect brushes (below). Pressure and tilt with a stylus; a mouse or touchpad draws an even line at the Size, as in Photoshop. **Shift-click** draws a straight line from the end of the last stroke; **Shift-drag** keeps the stroke straight (level, upright or 45°) |
| Touchpad mode | Ctrl/Cmd+B, or N | Your current brush draws wherever the cursor is on the canvas, no button held (see Touchpad mode below). **A click switches to erasing, and back** (tiki-taka); **Enter** freezes and resumes; Esc freezes; **↶ Undo** and **↷ Redo** are in its bar; **E** erases, **B** draws; hold D to lift |
| Eraser | E | **Area** cuts strokes and shapes where you rub (size follows pressure); **Path** erases only the line you start on; **Object** removes whatever you touch. Shift works as with the Brush |
| Paint Bucket | G | As in Photoshop: click to fill the area of like colour with your colour. **Tolerance** (0–255, 32 to start), **Contiguous**, **All Layers**, **Opacity** (number keys too) and **Mode**; **Alt-click** picks a colour. The fill is a vector shape, tucked behind your line art. No pattern fill or Anti-alias switch (edges are always smooth) |
| Eyedropper | I | Takes the colour of a line, shape or picture |
| Hand | H, or hold Space | Pan |
| Scope | S | Drag a frame around an area: the view focuses on it, and Copy, Copy SVG and Send take only what's inside. Drag inside the frame to move it. **X** or Delete clears it; **Shift+X** clears it from any tool |
| Zoom | Z | Click to zoom in, Alt-click to zoom out, or drag up or down. With any tool, **hold Z and move the pointer up or down** (no click) to zoom in or out around where it was; release Z to carry on |

**Brush presets** (the Brush and Touchpad mode):

| Preset | Stylus | Mouse / touchpad |
| --- | --- | --- |
| Round | Pressure sets width | Slow is heavier, fast is lighter |
| Fineliner | A technical pen in real nib sizes (0.05–1.2 mm); pressure moves it at most ±15 % | Perfectly even line |
| Sketch Pencil | Graphite-style strands; tilt the pen to shade wider and softer | Speed sets weight; the **Shade** slider stands in for tilt |
| Chisel Marker | Flat nib that follows how you hold the pen; see-through ink darkens where strokes overlap | Nib angle from the **Angle** slider |
| Topstitch | Single needle, double needle or zigzag seams; stitch length, gap and weight in the options bar | Same as stylus |

**Effect brushes**, under their own heading in the Brush menu: ordinary brushes that wear effects (below), so choosing one and opening **fx** shows exactly what it is.

| Brush | Built from | Looks like |
| --- | --- | --- |
| Glow pen | Fineliner + Glow in your colour | A lit line, LED piping |
| Neon tube | A thin white line + two glows in your colour | A real neon tube |
| Shadow marker | Chisel Marker (solid) + Drop shadow | Cut paper or appliqué lifting off the page |
| Grain pencil | Sketch Pencil + Grain | Charcoal, chalk on toothy paper |
| Spray | A soft Round + grain beyond the stroke's edge | Spray paint, airbrush overspray |
| Echo brush | Round + Echo | Motion trails, after-images |

**Pen arrows: brush settings on the canvas**, as in Photoshop: hold **Alt and right-drag** (on a Wacom pen, Alt and the lower side button, touching or just hovering over the tablet; on a Mac, Ctrl+Option and drag; on a trackpad, Alt+Shift and drag). Arrows appear round the pen tip at once, each named with its value:
- **→ ←** width: the brush's size (the Fineliner's nib, Topstitch's weight), the same both ways, as in Photoshop: going back left takes off what going right added. It speeds up the further you go: a small move is a fine change, and one longer drag (about 150 px) reaches the largest size.
- **↑ ↓** Smoothing (in 3D Sculpt, Strength; in Relief, Depth).
- **↗ ↙** opacity (2D brushes).

Your first movement picks one, and only that one changes until you let go. Its arrow lights up, the others fade, and a sample of the line you'll get shows beside them. Nothing is drawn; Esc puts it all back. It works for the Brush, Touchpad mode, the Eraser, 3D Draw, and Sculpt and Relief. (Until 1.1.11 width was up and down.)

**Size and Smoothing:** the Size is the widest a stroke gets, the ring you see: full pen pressure draws exactly that, lighter pressure thinner, and a mouse or touchpad draws it evenly however fast you move. **Smoothing** (10 % to start, as in Photoshop) steadies a shaky hand without making the line trail behind the pen: the tip stays under the pen, and the last stretch settles as you carry on; at 100 % sharp corners round off.

**Free Transform (T, or Ctrl/Cmd+T)**, as in Photoshop: drag inside to move, a corner to scale in proportion (Shift for free, Alt from the centre), a side to stretch, outside the box to rotate (Shift snaps to 15°). X, Y, W %, H % and Angle can be typed in the options bar. Enter applies, Esc cancels, one undo reverses it. It works on the selection, else the Direct Selection path, else the whole layer. In a normal Chrome or Safari tab, Ctrl/Cmd+T opens a new browser tab instead: press **T** there (it always works), or the **Free Transform** button in the Move options.

**Symmetry** (in the options bar for Brush, Touchpad mode, Eraser, Pen and Direct Selection) has four modes:
- **Centre line** (butterfly symmetry) mirrors what you draw across the vertical centre line (the scope's, else the sheet's), the way flats are drawn: one half, and the other matches. A mirrored pair stays linked: edit or move one side and the other follows.
- **Follow** mirrors across a line you pick, at any angle, following its curve. Click **Pick line**, then a stroke or a pen path (or **Alt-click** one any time), and draw beside it. Draw a trunk, pick it, draw the branches; Alt-click a branch and its leaves mirror across that branch, however it points. A purple dashed line shows the mirror.
- **Around** repeats each stroke round the centre (the scope's, else the sheet's), 2 to 24 copies, pointing every way, for medallions, florals and prints. **Kaleidoscope** mirrors every other copy.
- **Angled** mirrors across a straight line through the centre, at an angle you set (−90° to 90°).

In Follow, Around and Angled, a stroke and its copies are a set: Move picks them together, Delete removes them, and one undo takes them back. The Eraser and the Pen follow the mode too. The mode and its settings are remembered.

**Shortcuts** match Adobe's: T or Ctrl/Cmd+T Free Transform, Ctrl/Cmd+C copy PNG, Ctrl/Cmd+Shift+C copy SVG, Ctrl/Cmd+Z undo, Shift+Ctrl/Cmd+Z redo, [ and ] brush size (next nib for the Fineliner), D black (in Touchpad mode, D lifts the pen), Shift+T The Turn, Ctrl/Cmd+E or Shift+C Cleanse, Ctrl/Cmd+A select all (then Delete: a Cleanse of what's selected), Ctrl/Cmd + right-drag in a circle the **History dial** (anticlockwise undoes, clockwise redoes, a step each eighth of a turn; Esc goes back), Ctrl/Cmd+B Touchpad mode, hold Q (or right-click and hold) the brush wheel, X swap black and white (in the Scope tool, X clears the scope; Shift+X clears it anywhere), Ctrl/Cmd+0 fit, Ctrl/Cmd+1 actual size, Ctrl/Cmd +/− zoom, Ctrl/Cmd+scroll or pinch to zoom, hold Z and move up or down to zoom.

**Layers**, as in Photoshop: each row has a **thumbnail**; **drag rows** to reorder them; **Duplicate**, **Merge down**, a **blend mode** per layer (Normal, Multiply, Screen, Overlay, Darken, Lighten; kept in SVG and PDF), and **groups** (the folder button puts the layer in a group; drag layers onto a group to add them; a group's eye, lock, opacity and blend apply to everything inside; with a group picked, the same button ungroups). **Alt-click** a row to select everything on it with Move. Also add, delete, hide, lock, rename (double-click) and opacity. Selecting a colour recolours what's selected.

**Sheet or Infinite.** Switch in the top bar. *Sheet* is a 1200 × 1600 px page. *Infinite* has no edges: draw anywhere and pan as far as you like. Copy and Send take the scope if you've set one, otherwise the sheet (Sheet) or everything you've drawn (Infinite). With a scope set, symmetry mirrors across the scope's centre line.

Your work is kept in the browser between visits; **New** starts a fresh sheet (undoable). Your brushes are kept too: each brush's settings and effects, the brush you had, and your colours. **↺ Reset** in the Brush options puts a brush back to how it ships.

**The brush wheel:** hold **Q** (or right-click and hold on the canvas, or a Wacom pen's side button) and every brush appears in a ring around the cursor, each with a sample drawn by the brush itself in your colour. Move toward one (direction is what counts) and let go to pick it; let go in the middle, or press Esc, to keep yours. A quick tap of Q leaves it open for a click. Each brush keeps its place: Fineliner straight up, Round up-left, the Eraser on the left. **＋ Save brush** (Brush options) keeps the current brush, its settings and effects, under your own name; yours are in the Brush menu under **Yours** and on the wheel's second page (scroll to turn).

**Cleanse (Ctrl/Cmd+E or Shift+C, or Ctrl/Cmd+A then Delete)** wipes everything drawn and keeps your layers (names, order, groups, styles): a soft white band sweeps across, and behind it the paper is clean. Esc during the sweep stops it; one Ctrl/Cmd+Z brings everything back; locked layers are kept. Since undo doesn't survive a reload, the sheet before is kept in the browser: **⋯ → Bring back the cleansed sheet**. In 3D it clears the pieces and keeps the set, lights and cameras. Also in ⋯, and as a **Cleanse** button in the Full layout.

**Touchpad mode (Ctrl/Cmd+B, or N)**, for drawing on a touchpad without holding a button: your current brush draws wherever the cursor is on the canvas.
- **Enter** (or a click) freezes the ink so you can move anywhere; Enter again resumes it. **Esc** freezes. A chip above the options bar says which, and the canvas edge glows blue while the mode is on.
- **Each run of ink is one stroke** (one undo). A run ends when you freeze, leave the canvas, pan or zoom (a two-finger scroll never draws a line across the page), or after 5,000 points.
- **Crossing the canvas:** coming back onto it, the ink starts once the cursor settles (a pause, or a drawing pace), so a quick pass to a toolbar draws nothing; **Ink starts: Instantly** draws the moment the cursor touches it. **Trim** drops the fast dash at the end of a stroke that runs off the canvas.
- **Steady** (0–40 px, off to start) smooths finger wobble: the ink follows the cursor on a short string.
- **The line is even** (a touchpad has no pressure).
- **E** erases by hovering, **B** draws again; from the Eraser, Ctrl/Cmd+B starts in erasing. Hold D to lift, Space to pan, Z to zoom, Q for the brush wheel.

**The Turn (Shift+T)** makes turned, layered copies of a design: rosettes, spirals, prints built from one motif.
- **What turns:** the strokes picked with Move; else what's on the active layer inside the scope (S); else the whole layer.
- **Turn mode:** a pivot (the scope's centre, else the design's) and a dial. **Drag anywhere** to turn the copy (Shift: 15° steps), drag the pivot to move it, the arrows turn it 1° at a time. **Enter** applies, **Esc** cancels; one Ctrl/Cmd+Z takes the whole Turn back.
- **The Turn bar:** Angle, **Copies** (1–24, each one step further), **Full circle** (the copies go evenly once round), **Fade** (each copy fainter), **Scale each** (a spiral), **Hue each**, **Blend** (Multiply for inks that darken where they cross), **Kaleidoscope** (every other copy mirrored), **Clip to scope** (the copies stop at the frame), **Live**.
- **The copies are layers**, Turn 1, Turn 2…, in a group "Turn of <layer>" just above the original; change any copy's opacity or blend in Layers.
- **Live** (the default): keep drawing on the original and every copy follows. Live copies are locked; **Detach** (on the group's row) makes them ordinary layers you can edit one by one.
- Effects come along (a shadow still falls away from the light on every copy), and SVG and PDF keep the clip.

**Pressure feel** (with a stylus; the controls appear once you've used a pen): **Feel: Soft · Normal · Firm** sets how hard you press for width (Soft: a light touch gives a full line; Firm: press harder, like a hard pencil), and **Thinnest** the line at the lightest touch. Per brush, and for the Eraser.

## Effects (fx)

Photoshop keeps effects on layers. drampt puts them in one **Effects** panel (**fx** on the right rail; in the Full layout, under Layers) and lets them go on three things:
- **Brush:** every new stroke with the current brush wears them. A noise brush is a brush with Grain on; a glow brush, one with Glow on.
- **Selection:** the strokes Move or Direct Selection has picked. Picking something points the panel at it.
- **Layer:** the whole layer, as one piece (a shadow of everything on it, not one per stroke), as Photoshop's layer styles are. Drop shadow and Glow.

| Effect | What it does | Settings |
| --- | --- | --- |
| Drop shadow | A soft copy of the stroke under it, offset away from the light | Colour, opacity, light angle (Photoshop's: 120° lights from the upper left), distance, softness |
| Glow | A soft halo in the stroke's colour (or any colour) | Colour or **Ink** (the stroke's own), opacity, size, strength |
| Echo | Copies of the stroke trailing behind it (or at an angle), fading | Echoes (up to 12), spacing, direction, fade, scale and turn each, hue shift |
| Outline | A line around the outside | Colour, opacity, width |
| Grain | Light and dark dots inside the stroke, or dots in its colour reaching beyond its edge | Amount, grain size, dots, light dots, beyond the edge |
| Gradient | The stroke runs from its colour to another | To colour, along the stroke or across it |

- **Presets** set several at once: Neon, Soft shadow, Cut paper, Grain, Chalk, Echo trail. **＋ Save** keeps your own (in this browser; Alt-click one to remove it). **None** takes every effect off.
- **Live:** shadow, glow and echo show as you draw; grain fills in when you lift the pen. Change a slider and the strokes wearing it change.
- **They stay editable:** Direct Selection still shows the stroke's core points and reshaping it reshapes its effects; the eraser cuts the stroke and its effects follow; recolouring keeps them in step; Free Transform turns the stroke and the light still falls the same way; a mirrored twin is lit from the mirrored side.
- **Shift+[ and Shift+]** change the brush's first effect's main amount (glow size, shadow distance, echoes, grain amount).
- **Adjust** shows when a pasted picture is picked: brightness, contrast, saturation, hue, warmth, black & white, and Reset. The original is kept; exports carry the adjusted picture.

**In exports:** SVG gets real filters for shadows and glows (and the PNG and JPEG made from it show them exactly); echo, outline, grain and gradient stay editable vector paths. PDF has no blur, so a shadow or glow goes in as a picture with transparency under the vector lines, and the rest stays vector.

## 3D studio (2D | 3D switch)

Switch to **3D** in the top bar (or Ctrl/Cmd+Alt+3) for a design and lighting studio; switch back and your drawing is exactly as you left it. The 3D part loads the first time you open it.

- **Add** (Shift+A): box, sphere, cylinder, cone, torus, plane, capsule, and a **dress form** set by bust, waist and hip (cm).
- **From your drawing**: select a closed shape in 2D (a brush stroke counts by the line you drew, closed; several open strokes selected together are joined end to end into one outline), then in 3D choose **Extrude** (a flat panel with thickness: collars, pattern pieces, hardware), **Inflate** (a puffy padded form: puffer and quilted panels) or **Revolve** (spun round: skirts, sleeves, hat crowns). **Rebuild from drawing** picks up later changes to the 2D shape.
- **Mirror X · Z** gives an object live mirror images across upright mirrors: X left and right, Z front and back (both make 4 in all), across the middle of the scene. There's no top-to-bottom (Y) mirror; a piece saved with one keeps it, with a Y button to turn it off. A faint plane in each axis's colour (X red, Y green, Z blue) shows where each mirror is while the piece is selected. They export with the piece.
- **Tools**: Select (V), Move (W), Rotate (E), Scale (R) with on-screen handles (hold Ctrl to snap: 1 cm, 15°, 10 %); **Draw (D)**, below; Orbit (O), Pan (hold Space) and Zoom (Z: click to zoom in, Alt-click out, or drag) for a touchpad; with any tool, hold Z and click or drag to zoom (moving alone doesn't). **Ctrl/Cmd+C** opens a numbered Copy list at the top right: press 1 PNG, 2 SVG, 3 GLB, 4 OBJ, 5 STL or 6 USDZ. PNG and SVG go on the clipboard; a 3D file is saved in `drampt-sketches/` and its full path is copied, to paste into File › Import in Blender (or CLO3D, Marvelous Designer) or into the chat. Right-drag orbits, scroll pans, pinch or Ctrl+scroll zooms, **F** frames. Views: Perspective, Front, Back, Left, Right, Top. Ctrl/Cmd+D duplicates, H hides, Alt+H shows all, Ctrl/Cmd+Z undoes.
- **Selecting:** a selected piece is outlined in blue; the piece under the pointer gets a faint outline. With Select, **drag on empty space** to box-select (Shift adds); **Ctrl/Cmd+A** selects every piece (not lights or cameras), and Delete then clears them with a Cleanse. **Shift+C** is Cleanse too. **Ctrl/Cmd + right-drag in a circle** winds the history (the History dial), as in 2D. **Ctrl/Cmd+X** cuts, **Ctrl/Cmd+V** pastes (back where they were after a cut; a copy 20 cm along after Ctrl/Cmd+C), **Delete** removes; the Outliner has Cut and Paste buttons too.
- **Finishes**: matte cotton, satin, leather, denim, rubber, metal hardware, sheer, and the metal relief finishes: polished silver, oxidised silver, brass, gold, gunmetal. The colour panel recolours the selection. **Paste an image** onto a selected object to use it as fabric, with a repeat setting.
- **Folders** in the Outliner, like Blender's collections: select objects and press **Ctrl/Cmd+G** (or **Folder**); drag objects onto a folder to add them, onto anything else to take them out. Moving, hiding or locking a folder does it to everything inside; **Isolate** shows the folder alone; **Ungroup** takes everything out.
- **Lighting**: Studio, Sun (angle and height), Runway and Flat, plus your own sun, spot and point lights with shadows and softness. Background colour and ground can be changed.
- **Send** saves the render as PNG and SVG, **plus the model as `.glb`** beside them. **Send to 2D** puts the current view on a new layer in the sheet, to draw the garment over the form. When the sheet has a scope, 3D shows a matching frame so the render lines up.

### Draw in 3D (D)

The Draw tool has two kinds, the first thing in its options bar: **Ink** (the default) and **Forms**.

**Ink: drawing in 3D, like drawing in 2D** (1.1.9). Every stroke stays a line, like a pen in space, and it's a real 3D object: a round line that's lit and shaded, casts shadows and has a finish (satin to start; change it in Properties), in your colour. It's 3D from the first point you draw. Nothing puffs or presses.
- **Where a line lands** is under the pen, always; only its depth is chosen for you:
  - **Start or end a stroke on a line** and it joins that line, at its depth there. A ring shows where it will join as the pen hovers or nears the end. **From one line to another,** the stroke lies between them, both ends joined exactly. That is how a drawing becomes 3D: draw the front, turn the view (right-drag), draw the sides out from its corners, then the back from the sides' ends.
  - **On a piece** (the dress form, a model): the line follows its surface.
  - **Otherwise on the sheet,** an upright plane facing you through the selected piece or the middle of the view (in Front, Side and Top, that view's plane); a light grid shows it while you draw. **Shift** as you start keeps the last sheet (the last line's), with no joining.
- **Width** (1 cm to start; Alt + right-drag on the view, → ←; keys 1 and 2), **Cross-section** (round, a cord; flat, a strap or tape that lies flat on what you draw on; square, piping), **Smoothing**, **Pressure** (thinner where the pen presses lightly), **Join lines** (on), **Erase**, and **Symmetry X · Z** (off for Ink: live mirror images, as below).
- **E erases:** rub over lines and they go, in one step (Ctrl/Cmd+Z brings them back); **D** draws again. Click a line to select it (Delete removes it); Properties gives its **Width cm** and colour.
- **A closed outline stays a line.** To make it solid, select its lines and choose **Line → form** (Inflate, Extrude or Revolve) in the chip or Properties. Lines export like any piece.

**Forms:** make pieces by drawing on the 3D view, with the same Smoothing and pen pressure as 2D brushes. **The line is 3D as you draw:** a shaded tube grows under the pen, on the drawing plane or the piece, with its mirror images, and takes its final shape when you lift the pen. After a form or panel is made the view turns a little and back (**Show depth**, a toggle in the options) so you see it's 3D:

| You draw | It becomes | For |
| --- | --- | --- |
| A **closed outline** in space | **Inflate**: a soft, padded form, puffed toward you. The chip beside it switches it to **Extrude** (a flat panel with thickness) or **Revolve** (spun round) | Puffer panels, bags, soles, hardware, collars |
| A **closed outline on a piece** (the dress form, a model, any form) | A **panel** that follows its surface, in your colour, 0.6 cm thick | Pockets, patches, yokes, cuffs, a bodice panel |
| An **open line**, in space or on a piece | A **tube** in your colour, 1.2 cm wide, thinner where the pen pressed lightly | Drawstrings, piping, straps, cords, trims |
| **Lines** you select (click them with Draw on, Shift-click for more) | **One form**: the chip says "4 lines → form", then Inflate, Extrude or Revolve | An outline you drew in pieces, or decided later should be a form |
| **Half a profile** beside the middle, with Revolve | A form spun round that line | Hat crowns, heels, buttons |

- **An outline in several strokes:** start each stroke where the last one ended and it carries the line on, on the same plane or piece. When the line comes back to where it started, its strokes become one form (or panel). The chip beside it switches the form or **Keeps lines**; Undo brings the lines back too. One stroke counts as closed when its ends are within 24 px, or 12 % of its size.
- **Click or tap selects** while Draw is on (Shift adds), so you can pick lines to make a form or a piece to draw across; double-click to edit a piece. A click near a line (6 px, or 14 px with a pen or finger) picks it.
- **Where it lands:** on the piece under the pen when the stroke starts; otherwise on a drawing plane (a light grid while you draw) through the selected piece, or the middle of the scene, standing up and facing you (lying flat when you look from above). In Front, Back, Left, Right and Top it's that view's plane. **Shift** as you start keeps the last plane, so you can orbit and draw a second outline across the first.
- **A panel covers the part of the piece that faces you.** Where the outline runs round the side, its edge is drawn in to where the surface turns away; turn the view to carry a panel further round.
- **Symmetry X · Z** (X on): a piece drawn to one side gets live mirror images across the middle of the piece you drew on, in that piece's own directions (so a turned piece mirrors along itself), or across the drawing plane's middle (the selected piece, or the middle of the view). The planes show while Draw is on. An axis the piece is drawn across, or lies on, adds nothing.
- **The options bar:** what outlines become (Inflate, Extrude, Revolve), Tube width, Panel thickness, Smoothing, Pressure and Symmetry (X · Z), all remembered. **Alt + right-drag** (or Alt + the pen's side button, hovering): → ← the tube width, ↑ ↓ the Smoothing. The tube's **cross-section** is round, flat or square, as for Ink. Esc cancels a stroke.
- **Afterwards** a drawn piece is an ordinary piece: finishes, colour, folders, undo, Send and every export. Double-click a drawn form to edit its outline (Curves), sculpt, deform or add relief. Properties has **Form** (Inflate, Extrude, Revolve) and Puff or Depth for forms, and **Width** for tubes.
- **On an iPad or phone:** the Apple Pencil draws; fingers orbit, pinch and pan. Until a pencil has been used, or with ⋯ → Fingers draw too, a finger draws.

### Sets, a camera, and video

Stage your work, film it, and send the clip, for lookbooks, teasers and launch posts.

- **Sets** (Properties with nothing selected → **Set**):
  - **Studio cove**: a seamless curved backdrop
  - **Runway**
  - **Concrete**
  - **White cube**: a gallery room
  - **Void**: black, with fog and a rim light, for teasers

  Each set brings its own lights, background and reflections (metal reflects the set it stands in), with dials for colour, fog, floor shine and light mood (soft, hard, dusk). The set isn't an object and isn't exported.
- **Camera**: **＋ Add → Camera** keeps the current view.
  - **Lens:** 24, 35, 50, 85 or 135 mm
  - **Frame:** 9:16 (Reels, TikTok, Stories), 4:5 (Instagram feed), 1:1 or 16:9
  - **Background blur**, with an aperture and a focus distance
  - **Look through** (0, or double-click the camera) shows the frame; orbiting, panning and zooming then move the camera
- **Shots**: the strip along the bottom keeps views (**＋ Shot**), and the camera glides between them on a smooth curve.
  - Each shot has a hold time and a travel time; **Loop** returns to the first.
  - **Move** fills the shots in for you:
    - **Turntable:** the piece turns once while the camera stays, a seamless loop that works in any set.
    - **Orbit:** the camera circles the piece; best on the Void set or None, where there are no walls to pass through.
    - **Push-in**, **Crane up** and **Walk past**.
    - **Light sweep:** a light passes across the piece; made for relief and metal.
    - **Reveal:** out of the dark.
  - **▶ Preview** plays it.
- **Video** (**● Video…** in the strip): drampt renders every frame at full size, one after another, so the video is smooth on any computer.
  - 1080 × 1920, 1080 × 1350, 1080 × 1080 or 1920 × 1080; 30 or 60 fps; a half-size draft for quick tests.
  - You get an MP4 (H.264, or VP9 where the browser has no H.264 encoder). A browser without a frame-by-frame encoder records live as WebM instead.
  - **Save video**, or **Send**: the MP4 and its first frame go into `drampt-sketches/` and the conversation.
- **Walk** (the walking-figure tool, or `` ` ``): W/A/S/D at eye height (165 cm), Shift to go faster; the mouse looks around (or drag). Esc stops. With a camera selected, **＋ Shot** keeps the view.
- **Talent**:
  - **＋ Add → Model**: a full-body mannequin from your measurements (height, bust, waist, hip, inseam, shoulder width, arm length).
  - **Place on set**: stands a model or an imported scan of yourself on the floor, at the middle, facing the front.
  - Neither moves or poses, and clothes don't drape onto them.

What this is: real-time 3D, so a clean, well-lit product render (shadows, reflections, background blur, fog), not a film-quality render. For a hero campaign film, take the GLB into Blender. There's no sound: add music in your video app.

### Shaping in 3D: double-click to edit

**Double-click an object** (or select it and press Tab, or **✎ Edit shape** in Properties) to enter **Edit mode**. Other objects fade back, the options bar shows the shaping tools for that object, and its points or curves appear on it. Double-click empty space, press Esc or click **✓ Done** to finish.

| Tab | What you do | Points shown on the object? |
| --- | --- | --- |
| **Curves** (forms made from your drawing) | Drag the outline's points and handles; Alt-drag a handle for a corner; double-click a point to switch corner ⇄ smooth; click the line to add a point; Delete removes one | Yes: anchors, handles and the outline |
| **Points** (box, sphere, cylinder, cone, torus, plane, capsule) | A cage of control points over a smooth surface: drag points, edges (2) or faces (3); **Extrude** (E), **Loop cut** (Ctrl/Cmd+R), **Sharp** / **Smooth** edges (Shift+E), Merge (M), Delete (X); **Symmetry X · Z** (shared with Sculpt and Relief, in the piece's own directions, with its planes shown) and **Proportional** editing (O) | Yes: white dots and lines; selected blue; sharp edges orange |
| **Sculpt** (every form) | Brushes that push the surface under the cursor: **Grab** (G), **Inflate** (I), **Smooth** (S), **Pinch** (P), **Flatten** (Shift+T), **Draw** (X). [ and ] resize, Alt reverses, Shift smooths, stylus pressure sets strength, Symmetry X · Z (X on by default) | No: a brush ring sits on the surface; **Show mesh** overlays the wireframe |
| **Deform** (every form) | Stackable sliders: **Taper**, **Flare**, **Bend**, **Twist**, **Pinch / Bulge**, each with an axis and a range | No |
| **Relief** (every form) | Raised and chased ornament, painted like a brush (below) | No: a brush ring sits on the surface |

Changing curves or points after sculpting would remove the sculpting, so drampt asks first. Deformers can be changed at any time.

### Relief: keris-style ornament

The silverwork on a keris sheath is repoussé and chasing: floral shapes pushed up from behind, borders of beads and scrolls, lines chased in, a punched ground darkened so the raised design reads. **Edit → Relief** paints that onto any form, as easily as a brush:

| Brush | What it does | Like |
| --- | --- | --- |
| **Stamp** | Presses the chosen motif where you click or drag; it turns to follow your stroke | A repoussé punch |
| **Border** | Repeats the motif end to end along your stroke | Beading, scroll bands |
| **Engrave** | Cuts a fine groove | A chasing tool, a liner |
| **Emboss** | Raises a soft area (Alt lowers it) | Pushing from behind |
| **Ground** | Punches a fine matted texture | A matting punch |
| **Smooth**, **Erase** | Soften or remove relief | Planishing |

- **Motifs** (Properties): scroll vine, rosette, leaf, bead, rope twist, hammered dimple, and your own: select a drawing in 2D and press **Use 2D drawing as stamp**. **Wrap pattern** tiles the motif over the whole object in brick rows.
- **Settings**: Size, Depth, Spacing, Raised or Sunk (Alt swaps while painting), Softness, a fixed Angle or **Turn with the stroke**. Stylus pressure sets the depth. **Symmetry X · Z** mirrors every stamp (an odd number of mirrors turns the motif over).
- **Look**: a **Metal** finish and **Patina** (0–100 %), which darkens the recesses the way oxidised silver does.
- **Relief layers**, like Substance Painter's: each has its own visibility, opacity, Raised or Sunk, and Clear; painting goes on the highlighted one.
- How it works: relief is a height map on the surface (a 2048 px map by default; 1024 or 4096 under **Detail**), shown as light and shadow. It doesn't move the surface's points, so it stays quick; Points, Curves and Sculpt show the plain surface while you use them, and the relief returns with its tab. Relief maps are kept in the browser's storage (IndexedDB) with the scene.
- **Export**: GLB and USDZ carry the relief as normal and colour maps; OBJ becomes a `.zip` with the model, a material file and the maps; STL has no maps, so relief isn't in it yet (**Bake to surface**, which turns relief into real shape for 3D printing, comes later).

**Loft** (Add → From your drawing): select 2–5 closed shapes in 2D, bottom section first, and drampt skins a smooth form between them, for bodices, sleeves, bags and heels.

**Keys**: drampt uses W / E / R for move, rotate and scale. Choose **Blender** under Keys in Properties for G / R / S, Tab for Edit mode, X to delete and numpad 1 / 3 / 7 for views.

What 3D isn't: there's no cloth simulation or draping, no automatic remeshing while sculpting, and no booleans or UV unwrapping (Blender, CLO3D and Marvelous Designer do those). Relief is painted with box mapping (each side of the object takes its own tile of the map), so a stamp across a sharp box edge is cut at the edge; on rounded forms it carries over.

## File formats

**Copy** puts PNG (Ctrl/Cmd+C) or SVG (Ctrl/Cmd+Shift+C) on the clipboard: that's what browsers can copy. Everything else is saved from **Export ▾**:

| | Formats | For |
| --- | --- | --- |
| 2D | PNG (optionally transparent), SVG, **PDF** (vector), JPEG | Illustrator and Figma (SVG, PDF), print and tech packs (PDF), anything (PNG, JPEG). Effects: see Effects above |
| 3D | **GLB** and **USDZ** in metres; **OBJ** (a .zip with maps when there's relief) and **STL** in millimetres; PNG render | Blender and the web (GLB), CLO3D, Marvelous Designer, ZBrush (OBJ: choose mm when importing), 3D printing (STL: slicers read millimetres), Apple AR on iPhone and iPad (USDZ: real size in AR) |
| 3D import | OBJ, GLB / glTF, STL | Bring in a mannequin, a scan or a CLO3D export to sculpt and deform. GLB is read in metres, OBJ and STL in millimetres; when that gives a size no piece has (under 2 mm or over 10 m), metres or centimetres are tried, and the message says which was used |
| Video | **MP4** (H.264 or VP9), WebM where the browser can't encode frame by frame | 3D: a camera's shots (● Video… in the Shots strip). 2D: **Export ▾ → Timelapse video**, the sheet drawing itself stroke by stroke, a mirrored pair together (9:16, 4:5, 1:1, 16:9 or the sheet's shape) |

**Sizes:** drampt works in centimetres and writes each 3D file in its format's unit, so a 65 cm dress form opens 65 cm tall in Blender and AR, and a 3 cm button prints 3 cm wide. (Before 1.1.1 every file was written in centimetres: GLB and USDZ opened 100× too big and STL printed 10× too small. Re-export those.)

Illustrator's AI and EPS aren't writable outside Adobe's apps; Illustrator opens drampt's PDF and SVG as editable paths. FBX and CLO3D's or Marvelous Designer's own project files aren't available; use OBJ.

## Copy and paste, PNG and SVG

Paste (Ctrl/Cmd+V) or drop a render, screenshot, photo or SVG onto the sheet. It lands on its own layer, ready to draw over. A pasted SVG stays editable vector paths. **Copy PNG** (Ctrl/Cmd+C) and **Copy SVG** (Ctrl/Cmd+Shift+C) put the scope or sheet on your clipboard for Illustrator, Figma, Photoshop or Claude's prompt box.

| On the sheet | Saved PNG | Saved SVG |
| --- | --- | --- |
| Brush and pen work | pixels, at 2× | vector paths, editable in Illustrator (the Chisel Marker's darkening overlap uses `mix-blend-mode: multiply`, which some editors ignore) |
| A pasted SVG | pixels | vector paths |
| A pasted render, photo or screenshot | pixels | embedded as a PNG image |

Pasted pictures are kept as PNG up to 2400 pixels on the long side.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install drampt --marketplace kasdaededejoj/drampt
```

Answer `y` to add the marketplace, then pick a scope (user scope makes it available everywhere).

From a shell:

```bash
claude plugin install drampt --marketplace kasdaededejoj/drampt
```

In the Claude desktop app, where `/plugin` does not run: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `kasdaededejoj/drampt`, then **Add plugin**. A plugin installed from a terminal at user scope also loads in the desktop app's Code tab.

If the repository is private, only people invited to it on GitHub can install drampt, and their computer needs a GitHub login for git (an SSH key, or `gh auth login` then `gh auth setup-git`): the install doesn't ask for one.

### Updating

When a new version is released, fetch the marketplace and update the plugin:

```bash
claude plugin marketplace update drampt
```

```bash
claude plugin update drampt@drampt
```

Then run `/reload-plugins` in an open session, or start a new one.

### Requirements

- Python 3 on your PATH (`python3`, `python` or `py`). It runs the small local server that receives your sheets. macOS with the Xcode command line tools, most Linux systems, and Windows with Python from python.org all have it.

## Use

1. Type `/drampt`. A small drampt pane opens beside the chat, and Claude opens the studio in the built-in browser. If your setup has no built-in browser, click **Open the sketchpad** in the pane to open it in your own browser.
2. Draw, or paste a render to draw over.
3. Type a note if you want one, then press **Send** (or Enter in the note).
4. The sheet appears in the conversation as `[drampt sketch] drampt-sketches/sketch-….png` with your note, and Claude looks at it. Your sheet stays open, so you can keep working and send again.

Add `drampt-sketches/` to your project's `.gitignore` if you don't want sheets committed.

## What it does on your machine

Mods run unsandboxed, so here is the whole list. All the code is in [`plugins/drampt/`](plugins/drampt).

- **`hooks/register.tsx`**: adds the `/drampt` command and the pane. It starts `sketchpad/server.py` with your Python, reads the SVG files that script saved so the pane can preview them, and submits one message to the conversation per sheet. It reads no other files and makes no network requests.
- **`sketchpad/server.py`**: Python standard library only, about 200 lines. It listens on `127.0.0.1` (your computer only, never the network), serves a fixed list of files from its own folder, and writes the PNG, SVG, (from 3D) `.glb` and (from a video) `.mp4` or `.webm` you send into `./drampt-sketches/`. A video must really be one (the file's own signature is checked) and at most 60 MB. Copy in 3D writes one model file there too (GLB, OBJ, STL or USDZ, checked, at most 30 MB) and only answers with its path; it isn't sent to Claude. It only accepts sheets from its own page: other websites open in your browser cannot post to it. It stops when the Claude Code session ends.
- **`sketchpad/app.js`, `brushes.js`, `fx.js`, `fxpanel.js`, `wheel.js`, `turn.js`, `app.css`, `index.html`**: the drawing studio (`fx.js` and `fxpanel.js` are the effects and their panel, `wheel.js` the brush wheel, `turn.js` The Turn). Your brushes and the sheet are kept in the browser's own storage. It runs inside the browser, which keeps it away from your files; the only request it makes is Send to the server above.
- **`sketchpad/studio3d.js`, `editmode3d.js`, `shape3d.js`, `relief3d.js`, `sets3d.js`, `camera3d.js`**: the 3D studio, its shaping tools, relief, sets and camera, loaded only when you switch to 3D. **`mp4.js`** writes video files (the browser's own encoder compresses the frames). Relief maps are kept in the browser's own storage (IndexedDB), never on disk. **`pdf.js`** writes the PDF export. Like the drawing studio they run inside the browser.
- **`sketchpad/vendor/`**: three open-source libraries, bundled so nothing is loaded from the internet: [Paper.js](https://github.com/paperjs/paper.js) 0.12.18 (vector drawing), [perfect-freehand](https://github.com/steveruizok/perfect-freehand) 1.2.2 (pressure-sensitive strokes) and [three.js](https://github.com/mrdoob/three.js) 0.186.1 (3D, with its controls, exporters, loaders and the fflate compression library it ships), all MIT. Their licences are in `vendor/LICENSES.txt`.

## Why a browser page and not a panel

Claude Code mod panes can receive pointer input, but only in whole text-cell steps (roughly 8×16 pixels), which is far too coarse for a drawn line. A browser canvas gives full pixel and stylus precision, so drampt draws there and hands the result back to the chat.

## Develop

```bash
claude --plugin-dir ./plugins/drampt
```

```bash
claude plugin validate ./plugins/drampt
```

```bash
claude plugin test ./plugins/drampt
```

## Licence

MIT
