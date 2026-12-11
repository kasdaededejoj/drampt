# Ink: drawing in 3D like drawing in 2D (1.1.8)

Status: **built 2026-12-10 [Claude]**, from Adam's request after trying Sculpt: "it's quite weird because you have to press… I can't really get the exact shape like I want. I want something like a 2D drawing but in 3D. Adjust accordingly." Read `CLAUDE.md` first.

## The reading taken

Adam wants lines that **stay lines**, exactly where the pen put them, in a scene he can turn: a sketch that holds up from every side (like Tilt Brush, Quill, or Blender's Grease Pencil), not clay to push (Sculpt) and not outlines that puff into forms (Draw before 1.1.8). The earlier plan (`PLAN-draw-in-3d.md`, "Later, if wanted") already named this: "Strokes as 3D ink: lines kept as drawn lines in space."

## The one hard part, in plain words

A pen moves on a flat screen, so it says left-right and up-down but not **how far away**. Every 3D drawing tool has to choose that depth for you. Ink chooses it the way you'd expect from paper:

1. **From the lines you've drawn** (the heart of it). Start or end a stroke on a line and it takes that line's depth there; from one line to another, it lies between them. So you draw the front, turn the view, draw the sides out from its corners, and the back from the sides' ends: the drawing becomes 3D because the lines are joined. A ring shows where a stroke will join.
2. **From the piece under the pen:** the line follows its surface (seams and details on the dress form).
3. **Otherwise the sheet:** an upright plane facing you through the selected piece or the middle of the view. Shift keeps the last sheet.

The line always lands exactly under the pen from where you drew it; only its depth is chosen.

## What was built

- Draw (D) has two kinds: **Ink** (new, the default) and **Forms** (as before). One click switches; it's remembered.
- Ink lines (as first built; since 1.1.10 they're lit, shaded 3D lines with a finish, 1 cm to start): flat, unlit, your colour, Width 0.6 cm to start, thinner with light pen pressure. Built as very thin tubes, so they export (GLB, OBJ, STL, USDZ), mirror, select, undo and Cleanse like any piece.
- **E** erases by rubbing (one undo brings it back), **D** draws again. Symmetry X · Y · Z, off to start.
- New lines aren't selected (so the sheet and mirrors don't jump to the last line). Edit mode stays out of ink lines; **Line → form** turns selected ink lines into a form when wanted.

## Choices made for Adam (all reversible; say if any should change)

| # | Choice | Taken | Alternative |
| --- | --- | --- | --- |
| 1 | Ink is the default kind of Draw | Yes, since that's what he asked for | Forms stays the default; Ink one click away |
| 2 | Look of a line | Flat ink (unlit, no shadow) | Shaded like a thin cord (reads more "3D", less "drawn") |
| 3 | Symmetry for Ink | Off to start | On (X), as Forms |
| 4 | Each stroke is its own piece in the Outliner | Yes (Ink 1, Ink 2…), like tubes | All ink in one "drawing" piece (a tidier Outliner; erasing and moving single lines get harder) |

## Checked

`tools/e2e/ink-3d.js`, 33 checks, in a real browser: lines stay lines; joins land exactly (0.000 cm); a side stroke goes into depth; a stroke between two lines joins both ends; Shift keeps the sheet; Join lines off; erase and undo; symmetry; lines on a piece's surface; Properties; no Edit mode; Alt + right-drag width; GLB and STL; Forms unchanged; a box of 9 joined lines. Every other 3D and layout test still passes. **Not checked:** how it feels with a Wacom or an iPad pencil (headless tests can't), and speed with hundreds of lines.

## Next, if wanted (not built)

- **Sheet depth by hand:** push the sheet nearer or farther (for example Alt + scroll) to start a line in mid-air without a line to start from.
- **Depth shading:** lines further away drawn lighter, so a still view reads as 3D without turning it.
- **Ink in the Lite brush wheel:** the 2D brushes (Fineliner, Sketch Pencil, Chisel Marker) as Ink styles.
- **Group a drawing:** a folder for a sketch's lines, so the Outliner stays short.
