# Plan: shaping 3D forms (Edit mode, sculpting, cage, deformers) and file formats

Status: **done in 0.7.0.** Deviations:
- **No three-mesh-bvh.** Plain ray casting on a ~70 000-point sculpt mesh was fast enough in testing, and it's one less library.
- **No jsPDF or svg2pdf.** PDF is written by `pdf.js` straight from the sheet's paths, still vector, with no new library.
- **Points is for primitives only.** Forms made from a drawing have Curves; loft, dress form and imported models have Sculpt and Deform.
- **Extrude edges have a Bevel (cm) setting,** not a per-corner fillet radius. Smooth or corner points shape the outline instead.
- **Loft sections aren't editable as curves yet.**
- **Undo is one step per change** inside Edit mode; leaving Edit mode doesn't fold a session into one step.
- **The test page saves only some file types.** OBJ saves as `.obj.txt`; GLB, STL and USDZ save from the plugin. Builds on 0.6.0's 3D studio (`sketchpad/studio3d.js`). Written to be executed by a fresh Claude session (Opus) on branch `claude/determined-planck-u94w9l`, from this file and the code alone. Read `CLAUDE.md` first (screenshots of every changed screen, validate and test before each commit, vendor everything).

## What the owner asked for

> How do we make it possible to literally start morphing shapes to our liking with our mouse cursor? … Will the points be shown on the objects as I'm editing? Make it so when I double left click, it shows the relevant tools for shape editing. … What are the industry file formats that we can copy and paste or save?

## The idea in one paragraph

**Double-click an object to enter Edit mode** for that object, as double-click enters isolation mode in Illustrator and Tab enters Edit Mode in Blender. Everything else in the scene dims. The options bar and Properties switch to the shaping tools that suit that object, and its editable points or curves appear on it. **Double-click empty space, press Esc, or click ✓ Done** to leave. Inside Edit mode there are four ways to shape, each with its own tab in the options bar, so the owner picks how hands-on to be:

| Tab | What it is | Points shown? |
|---|---|---|
| **Sculpt** | Brushes that push and pull the surface under the cursor, like clay | No points: a brush ring follows the cursor on the surface; **Show mesh** overlays the wireframe |
| **Points** (cage) | A low-poly cage around a smooth surface: drag points, edges, faces | **Yes**: dots on every cage point, lines on every edge; selected points accent blue; sharp edges orange |
| **Curves** | The 2D curves the form was built from (outline, profile, cross-sections), edited on the object | **Yes**: Pen-style anchor points and handles drawn on the object's outline or profile |
| **Deform** | Sliders: Taper, Flare, Bend, Twist, Pinch/Bulge | No points; an axis arrow shows direction |

Which tabs an object offers:

| Object | Tabs |
|---|---|
| Box, sphere, cylinder, cone, torus, plane, capsule | Points, Sculpt, Deform |
| Dress form | Sculpt, Deform (and its measurements, as now) |
| Extrude, Inflate, Revolve, Loft | **Curves** (opens first), Points, Sculpt, Deform |
| Imported model (OBJ, GLB, STL) | Sculpt, Deform |

## Step 0: the shape model (read before coding)

- Today each object is rebuilt from its description (`descs`), which is what undo and autosave use. Keep that. A shaped object's description gets a **`shape` stack**, applied in order after the base geometry:
  1. **base**: as now (primitive parameters, source curves, dress-form measurements)
  2. **cage** (optional): cage point positions and creases; the surface is the cage subdivided (Step 3)
  3. **deformers** (optional): a list of `{ type, axis, amount, … }` (Step 4)
  4. **sculpt** (optional): per-vertex offsets on the final dense mesh, stored compactly (Float32Array → base64, quantised to 0.01 cm) (Step 2)
- **Changing an earlier layer invalidates later ones.** Editing curves or the cage after sculpting would scramble the sculpt offsets. Before such an edit, show: *"This form has sculpting. Editing its curves will remove the sculpting. Continue?"* with **Remove sculpting and edit** / **Cancel** (in-page; the test page has no `confirm()`).
- **Undo:** each completed stroke, drag or slider change is one step. Sculpt offsets can be large, so keep at most 30 undo steps that include sculpt data, and drop the oldest.
- **Autosave:** sculpt data counts against browser storage. If saving fails, say so plainly (*"Too much sculpting to keep after a reload. Send or Export to keep it."*), as fabric images do now.

## Step 1: Edit mode and double-click

- **Enter:** a double-click (two `pointerdown`s within 350 ms and 6 px) on an object with the Select, Move, Rotate or Scale tool. Also the **✎ Edit shape** button in Properties, and **Tab** (as in Blender).
- **On entering:**
  - other objects fade to 25 % opacity and can't be picked
  - the gizmo detaches
  - the options bar is replaced by the **Edit bar**: object name · tabs (only those it offers) · that tab's tools · **✓ Done**
  - Properties shows the active tab's settings
  - the camera frames the object
- **Leave:** double-click empty space, Esc, ✓ Done or Tab. One undo step reverts all of an Edit session's changes back to entry, as Illustrator's isolation mode would not; say so in the hint.
- Touch (for the mobile plan later): a double-tap does the same.

## Step 2: Sculpt

- **Mesh density:** on the first Sculpt, if the mesh has fewer than ~40 000 vertices, offer **Make sculpt-ready** (subdivide, then merge duplicate vertices into an indexed mesh). Primitives get it automatically at a density that keeps 60 fps on a laptop; show the vertex count in Properties.
- **Hit test:** vendor **three-mesh-bvh** (MIT, pin a release at least two weeks old, licence in `LICENSES.txt`, add to the server's file list and the import map). Raycast on every pointer move.
- **Brushes** (options-bar buttons, keys as Blender's sculpt keys where they exist):
  - **Grab (G):** moves vertices within the radius by the drag delta, in screen plane, weighted by falloff
  - **Inflate (I):** along vertex normals; Alt reverses (deflate)
  - **Smooth (S):** towards the average of neighbours; Shift with any brush smooths temporarily
  - **Pinch (P):** towards the brush centre; makes creases and pointy ridges
  - **Flatten (Shift+T):** towards the average plane under the brush
  - **Draw (X):** adds along the normal; Alt subtracts
- **Settings:** Radius (screen px; `[` `]`), Strength (0–100 %; stylus pressure multiplies it), Falloff (Smooth / Sharp / Linear), **X Symmetry** (on by default for the dress form), **Show mesh**.
- **Cursor:** a ring lying on the surface at the hit point, oriented to the normal, sized to the radius; it fills while a stroke is running.
- **Performance:** update only the touched vertices' positions and normals (`BufferAttribute.updateRanges`), refit the BVH after each stroke, not every move. On-demand rendering stays.
- **Stretching:** pulling very far stretches triangles; in this release say so in the Grab hint ("for big changes, use Points or Deform first"). Automatic remeshing is out of scope.

## Step 3: Points (cage editing)

- **Cage:** for primitives, a low-poly control mesh (box: 8 points; cylinder: 2 rings of 8; sphere: a subdivided cube's points; plane: a 4×4 grid). The visible surface is the cage **subdivided** with Catmull–Clark, 2 levels by default, 0–3 in Properties.
- **Implement Catmull–Clark** in a small module, `sketchpad/subdivide.js` (quad and triangle faces; edge **crease** weights 0–1, so a creased edge stays sharp). Test it on its own: a cube with no creases becomes a smooth rounded blob; with all edges creased it stays a cube.
- **Shown on the object:** a dot at each cage point, a thin line on each cage edge, drawn on top with depth test off at 60 % opacity so back points are visible but quieter. Selected: accent blue. Creased edges: orange.
- **Select:** click a point; Shift-click to add; drag on empty space for a box select; **1 / 2 / 3** switch Points / Edges / Faces (Blender's keys); Ctrl/Cmd+A selects all.
- **Move:** drag a selected point, or use the gizmo (W/E/R work on the selection). **Proportional editing (O):** moves nearby points too, with a radius ring (scroll or `[` `]` while dragging).
- **Modelling operations:**
  - **Extrude (E):** pulls new geometry out of the selected faces or edges
  - **Loop cut (Ctrl/Cmd+R):** adds an edge loop across a ring of faces, at the clicked edge
  - **Crease (Shift+E):** drag to set the sharpness of selected edges (0 smooth – 1 sharp); also **Sharp** / **Smooth** buttons
  - **Delete (X):** points, edges or faces, with a small menu
  - **Merge (M):** selected points to their centre
- Mirror X applies to the cage (edit one side, the other follows).

## Step 4: Deform

- Stackable deformers with **On** / **Remove** and drag to reorder:
  - **Taper:** scale across the axis, from 100 % at the start to the amount % at the end
  - **Flare:** like taper, but growing towards one end with a curve
  - **Bend:** curve the object along its axis by an angle
  - **Twist:** rotate around the axis by degrees along its length
  - **Pinch / Bulge:** radial scale peaking at a chosen height, with a width
- Each: axis (X / Y / Z), amount, and start and end along the axis (0–100 %). Live while dragging a slider. Same functions as Blender's Simple Deform where they overlap, named for fashion.

## Step 5: Curves (forms built from a drawing)

- Show the form's **source curve** as a Pen-style path on the object: the outline for Extrude and Inflate, the side profile for Revolve, the cross-sections for Loft. Draw it on its own plane with anchors and handles as in 2D.
- **Drag** anchors and handles; **Alt-drag** a handle for a corner (pointy); **double-click** an anchor to toggle corner and smooth; **click a segment** to add a point; **Delete** removes one. The 3D form rebuilds live.
- **Extrude edges:** a **Corner** setting per anchor (Sharp, or Rounded with a radius), applied as a fillet on the outline before extruding, and a **Bevel** on the front and back faces (0–2 cm).
- **New: Loft** (Add menu → From your drawing → Loft): two to five closed 2D shapes become cross-sections stacked along Y with adjustable gaps; the surface is skinned between them (resample each to the same point count, matched start points, and a smooth spline between sections). For bodices, sleeves, bags and heels.
- **Edits go back to 2D?** No: once edited in 3D, the curve belongs to the 3D object (its `source.points` change). Say so in the hint. **Rebuild from drawing** still re-reads the 2D shape if the owner wants that back.

## Step 6: Files: export, import, and the Blender keymap

- **Export ▾** menu in the top bar (beside Copy), for whichever studio is showing:
  - **2D:** PNG (with a **Transparent background** toggle), SVG, **PDF** (vector), **JPEG**
  - **3D:** PNG render, **GLB**, **OBJ** (+ MTL), **STL**, **USDZ**
- **Saving:** the browser's own download in the plugin; the `downloads` capability in the test page.
- **Send stays** as it is: PNG + SVG (+ GLB from 3D) into the project and the conversation.
- **Copy stays** PNG and SVG; browsers can't put 3D on the clipboard, so 3D formats are save-only. Say so in the menu.
- **three.js exporters:** `OBJExporter`, `STLExporter`, `USDZExporter`: vendor the files from three 0.186.1 (already pinned) and add them to the server's list.
- **PDF:** vendor **jsPDF** plus **svg2pdf.js** (MIT; pin releases at least two weeks old); draw the same SVG drampt already makes.
- **Import ▾** (3D): **OBJ**, **GLB / glTF**, **STL** with three.js's loaders (GLTFLoader also needs `BufferGeometryUtils` and `SkeletonUtils` from the same release). Imported meshes go to the scene centre, scaled to fit 100 cm if larger than 2 m, and offer Sculpt and Deform.
- **Blender keymap** (Settings ⋯ → Keymap: drampt / Blender):
  - G move, R rotate, S scale (with X / Y / Z to lock an axis while dragging, as Blender)
  - Tab for Edit mode; Shift+A add; X delete; H hide, Alt+H show all; numpad 1 / 3 / 7 for front, side and top views
- **Later, in their own plans:** PSD with layers (ag-psd) and DXF for pattern CAD (AAMA/ASTM) from 2D pen paths.

## Step 7: tests (`tools/e2e/3d-shape.js`)

- Double-click a box: Edit mode, other objects faded, Edit bar shows Points / Sculpt / Deform, and cage points are drawn (count the dots: 8 for a box). Double-click empty space: back out. Tab and Esc do the same.
- Points: drag one point: the surface changes and its mirrored point follows with Mirror X. Crease all edges of a box: it stays boxy; remove creases: it rounds. Extrude a face: the face count grows. Loop cut: the edge count grows. Undo restores each.
- Sculpt: Grab-drag across a sphere: vertices under the brush move, those far away don't; with X Symmetry the mirrored side moves the same. Inflate raises the surface along normals. Smooth reduces a bump's height. Stylus pressure scales the effect.
- Deform: each deformer changes the bounding box as expected (Taper 50 % on Y narrows the top; Bend 90° moves the top sideways).
- Curves: drag an outline anchor of an Extrude: the 3D width changes. Alt-drag makes a corner: the edge sharpens. Loft from three shapes: a mesh with the right height.
- Sculpt-then-edit-curves shows the warning; Cancel leaves both.
- Export: each format downloads a file with the right signature (`glTF`, `%PDF`, `solid`/binary STL, OBJ `v ` lines, USDZ is a ZIP). Import: an exported OBJ, GLB and STL come back in as objects of the same size.
- Blender keymap: G, R, S, Tab and X work; switching back restores W/E/R.
- Everything at 0.6.0 still passes (`tools/e2e/3d.js`, `brushes.js`, `studio.js`, `scope.js`).

## Step 8: screenshots for the owner (required)

1. Double-click on a box: Edit mode with the cage points and edges visible, others faded, the Edit bar.
2. A box shaped by dragging points: the smooth surface with two sharp (orange) creased edges.
3. Sculpting the dress form: the brush ring on the surface, mid-Grab, with X Symmetry.
4. Curves on an Extrude: the outline's anchors and handles on the object, one corner made pointy.
5. Deform: a cylinder with Taper + Bend, the sliders visible.
6. The Export and Import menus.

## Step 9: ship

Version **0.7.0** if this lands before the mobile plan; otherwise 0.8.0. README: an "Edit mode" section (double-click; the four tabs; points shown), the formats table (copy vs save, 2D vs 3D), the Blender keymap, three-mesh-bvh and jsPDF/svg2pdf in the vendor list. Commit and push.

## Out of scope (say so if asked)

- Automatic remeshing during sculpting (dynamic topology), multi-resolution sculpting.
- Booleans, UV unwrapping, cloth simulation.
- FBX, and CLO3D's and Marvelous Designer's own project files (use OBJ).
- AI and EPS (Illustrator opens PDF and SVG).
