# Plan: Draw in 3D (1.1)

Status: **built (2026-12-09) as 1.1.0**, every recommendation taken (Adam: "go, recommended for all"); how the build differs is listed under "How the build differs" below. Asked for by Adam: "I wanna start creating [in 3D], but by drawing. Is this possible currently? If not, what needs to happen." Read `CLAUDE.md` first.

## What drampt can do today

Partly, through 2D:
- **From your drawing:** draw a closed shape in 2D, select it, switch to 3D, then choose **Extrude** (a flat panel with thickness), **Inflate** (a puffy, padded form) or **Revolve** (spun round). **Rebuild from drawing** picks up later changes to the 2D shape, and **Edit → Curves** moves the outline's points in 3D.
- **Drawing onto a piece:** the Sculpt brushes (Draw, Inflate, Grab and the rest) and the Relief brushes (Stamp, Border, Engrave, Emboss) push and paint the surface of a piece that already exists.
- **Drawing over a view:** **Send to 2D** puts the 3D view on a layer, so you can draw the garment over the form.

What's missing is the part you asked for. You can't draw in the 3D view itself to make something new. Each new form means going back to 2D, drawing, selecting, coming back to 3D and placing it. There is also no way to draw a line in 3D: a cord, piping, a strap, a seam.

## What needs to happen: a Draw tool in 3D

A **Draw** tool (D) in the 3D tool column, using the 2D brush engine, with the same pressure, Smoothing and Alt + right-drag size. What you draw becomes a form:

| You draw | It becomes | For |
| --- | --- | --- |
| **A closed outline** in space | **Inflate** (the default): a soft, padded form, puffed toward you. A chip beside it offers **Extrude** and **Revolve** | Puffer panels, bags, soles, hardware, toggles, collars |
| **A closed outline on a piece** (the dress form, a body, any form) | A **panel** that follows the surface, with a thickness | Pockets, patches, yokes, cuffs, a bodice panel on the form |
| **An open line** in space or on a piece | A **tube** whose width is the brush size, thinner where you pressed lightly | Drawstrings, piping, straps, cords, chains, trims |
| **Half a profile** beside the centre line (Revolve chosen) | A form spun round that line | Hat crowns, heels, bottles, buttons |

**Where a stroke lands:**
- **On a piece**, if the pen starts on one: it's drawn on the surface.
- **Otherwise on a drawing plane:** a light grid through the selected piece's centre (or the middle of the scene), facing you. In the Front, Side or Top view it's that view's plane, so a front silhouette lands exactly front-on.
- **Shift** holds the plane while you orbit, so you can draw a second outline crossing the first.

**After drawing:**
- **X symmetry** is on by default (garments are symmetric): a stroke on one side draws its mirror on the other.
- The new form is an ordinary piece. It is selected, takes finishes, folders, undo and Send. Double-click it to edit: Curves for its outline (the same as forms from your drawing), Sculpt, Deform and Relief.
- Its outline is kept, so changing Inflate to Extrude later rebuilds it.

**Touch:** the Apple Pencil draws and fingers orbit, pinch and pan, as 1.0 already does in 2D.

## How it's built

A new module, `sketchpad/draw3d.js`, plugged into the studio as a tool, like `camera3d.js`:
- **Input:** pointer events on the 3D canvas while Draw is on. Each point is ray-cast to the piece under the pen (the `surfaceHit` Edit mode already uses), or else to the drawing plane. The stroke is smoothed with the 2D brush engine's `steady()`, in screen pixels, so Smoothing feels the same as in 2D. A live line shows it while you draw.
- **Closed or open:** the stroke counts as closed when it ends within 14 screen px of its start.
- **Outlines in space:** the points are turned into the plane's own 2D coordinates and built by the functions "From your drawing" already uses (`extrudeGeometry`, `inflateGeometry`, `revolveGeometry`). The piece is then turned and placed to match the plane. Its description stores the outline and the plane, so Curves editing and rebuilding work as they do now.
- **Panels on a surface:** a fine grid inside the outline is cast onto the surface and moved out along the surface normal by the thickness. Joined to a back face and an edge, it becomes a closed shell. It's stored as a mesh, as sculpted pieces are.
- **Tubes:** a smooth curve through the 3D points (three.js `CatmullRomCurve3`), with a varying radius from pressure. Ends are rounded, and a tube on a surface floats half its width above it.
- **Exports:** OBJ, STL and GLB already carry any piece, so these need nothing new.
- **No new libraries.**

## Tests (`tools/e2e/draw-3d.js`, needs WebGL)

1. A closed circle drawn in empty space becomes an Inflated piece, centred where it was drawn and facing the camera.
2. The chip switches it to Extrude and to Revolve, and the bounds change accordingly.
3. A closed outline drawn on the dress form becomes a panel: its inner face is within 0.5 cm of the form's surface.
4. An open line becomes a tube about as wide as the brush size; light pressure makes it thinner.
5. X symmetry makes the mirror twin; undo removes both.
6. In the Front view, the plane is the front plane.
7. Double-click opens Curves on a drawn piece, and moving a point reshapes it.
8. A drawn piece exports to GLB and STL.
9. On iPad: the pencil draws and fingers orbit.
10. No page errors.

## Size and order

Medium to large, about the size of 0.13.0. Recommended: build it as **1.1**, ahead of the 3D items planned there before. Bake relief, the Glow and Grain finishes, and the wheel and Touchpad mode in Edit mode become **1.2**; the 2D items become **1.3**. This is what you want to work with next, and it opens 3D to drawing instead of building from boxes.

## Decisions for Adam

Answer "go with the recommendations", or name the ones to change.

| # | Decision | Recommended |
| --- | --- | --- |
| 1 | What a closed outline in space becomes | **Inflate**, with a chip to switch to Extrude or Revolve |
| 2 | Where a stroke lands | **On the piece under the pen; otherwise a plane facing you** through the selected piece (or the middle) |
| 3 | What an open line becomes | **A tube** (cords, piping, straps), thinner with light pressure |
| 4 | X symmetry while drawing | **On by default** |
| 5 | Panels on a piece's surface (pockets, patches, yokes) | **Include in 1.1** |
| 6 | Order | **Draw in 3D is 1.1**; the earlier 3D items move to 1.2, the 2D items to 1.3 |

## How the build differs

- **Symmetry mirrors across the middle of what you draw on,** not the world's centre line: the middle of the piece under the pen, or of the drawing plane. On a piece that sits on the centre line, the twin is a live **Mirror X** (one piece, edited once); off the centre line it's a mirrored copy, added in the same undo step. A stroke that crosses the middle makes no twin (it's already both sides). The live line shows the twin dashed.
- **A panel covers the side of the piece facing you.** Where the outline runs over the edge (round the side of the form), it's pulled back to the part you can see, so the rim stays clean. To carry a panel round, turn the view and draw the next one.
- **Panels and tubes take the current colour** (tubes with a satin finish); inflated, extruded and revolved forms start neutral, as forms from your drawing do.
- **Closed** means the stroke ends within 18 screen px of its start (the plan said 14) and is longer than 60 px, so a short flick stays a tube.
- **In Alt + right-drag,** up and down sets the size, diagonal the Smoothing; level movement counts as diagonal (there's no opacity in 3D).
- **Fingers:** until a pencil has been seen, a finger draws (with ⋯ → Fingers draw too, always); after that fingers orbit, pinch and pan, as in 2D.
- **Properties** gains **Form** (Inflate, Extrude, Revolve) for a drawn outline and **Width cm** for a tube.
- **Speed:** a panel on the dress form takes about a tenth of a second; the pen is cast against the triangles near the outline only.
- The test (`tools/e2e/draw-3d.js`) has 30 checks, including the mirrored copy off the centre line, Alt-drag sizing and Esc.

## Later, if wanted

- **Front and side silhouettes:** draw a front outline, then a side outline, and drampt builds the form that matches both, as in Teddy- and Monster-Mash-style sketch modelling.
- **Strokes as 3D ink:** lines kept as drawn lines in space, not tubes, for sketching ideas around the dress form.
- **Cut along a drawn line:** split a piece along a line drawn on it (seams that separate panels).
