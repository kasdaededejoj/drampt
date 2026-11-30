# drampt

Draw beside the chat in Claude Code and send your work to Claude as visual reference. No Photoshop round trip, no exporting.

`/drampt` opens a drawing studio in Claude's built-in browser. Press **Send** and the sheet is saved to `drampt-sketches/` in your project as a PNG and an SVG, then goes straight into the conversation with your note.

**The Lite layout** (the default): the drawing fills the window and the controls float over it.
- **Top left:** the 2D | 3D switch and **⋯**: New, Sheet or Infinite, Export, the Eyedropper, Hand and Zoom tools, Focus, and the Full layout.
- **Top right:** Copy ▾, your note, Send.
- **Left:** the tools, in a column.
- **Bottom:** the tool options, in one bar. **ⓘ** shows the tool's tips.
- **Right edge:** a slim rail that opens **Colour** and **Layers** (in 3D, **Outliner and Properties**) as cards; click away or press Esc to close them.
- **Messages** show for a moment above the bar.
- **While your pen is down,** everything steps back.
- **Tab hides it all** (Focus; in 3D Shift+Tab, since Tab opens Edit mode).

**⋯ → Full layout** gives the Photoshop and Illustrator frame instead: tools on the left, options along the top, Colour and Layers panels on the right. Its **Lite** button switches back. drampt remembers your choice.

## Tools

| Tool | Key | What it does |
| --- | --- | --- |
| Move | V | Select (Shift-click for more), drag to move, arrows to nudge, Delete to remove. **T** (or Ctrl/Cmd+T) Free Transform |
| Direct Selection | A | Drag anchor points and curve handles. Alt-drag a handle for a corner. A brush stroke shows its few **core points** (the line you drew), not its outline; dragging them redraws the stroke in the same brush, and **Stroke width** thickens or thins it. **Simplify** thins out the points of any other path. Delete removes the picked point (or, with none picked, the path). With **⟷ Symmetry** on, a point's mirror partner in the same path moves with it. **Stitch along path** adds a topstitch beside the selected path |
| Pen | P | Click for corners, drag for curves, click the first point to close, Backspace takes back the last point, Enter or Esc to finish |
| Brush | B | Five presets (below). Pressure and tilt with a stylus; with a mouse, speed stands in for pressure. **Shift-click** draws a straight line from the end of the last stroke; **Shift-drag** keeps the stroke straight (level, upright or 45°) |
| Hover Draw | N | Draw without holding a button (touchpad or mouse): click to start, then just move. **Hold D** to lift the pen, release to keep drawing; Shift-click draws straight from where the ink stopped. Esc or a click stops |
| Eraser | E | **Area** cuts strokes and shapes where you rub (size follows pressure); **Path** erases only the line you start on; **Object** removes whatever you touch. Shift works as with the Brush |
| Eyedropper | I | Takes the colour of a line, shape or picture |
| Hand | H, or hold Space | Pan |
| Scope | S | Drag a frame around an area: the view focuses on it, and Copy, Copy SVG and Send take only what's inside. Drag inside the frame to move it. **X** or Delete clears it; **Shift+X** clears it from any tool |
| Zoom | Z | Click to zoom in, Alt-click to zoom out, or drag up or down. With any tool, **hold Z and move the pointer up or down** (no click) to zoom in or out around where it was; release Z to carry on |

**Brush presets** (Brush and Hover Draw):

| Preset | Stylus | Mouse / touchpad |
| --- | --- | --- |
| Round | Pressure sets width | Slow is heavier, fast is lighter |
| Fineliner | A technical pen in real nib sizes (0.05–1.2 mm); pressure moves it at most ±15 % | Perfectly even line |
| Sketch Pencil | Graphite-style strands; tilt the pen to shade wider and softer | Speed sets weight; the **Shade** slider stands in for tilt |
| Chisel Marker | Flat nib that follows how you hold the pen; see-through ink darkens where strokes overlap | Nib angle from the **Angle** slider |
| Topstitch | Single needle, double needle or zigzag seams; stitch length, gap and weight in the options bar | Same as stylus |

**Brush size on the canvas**, as in Photoshop: hold **Alt and right-drag** (on a Wacom pen, Alt and the lower side button; on a Mac, Ctrl+Option and drag; on a trackpad, Alt+Shift and drag). Up and down change the size, left and right the opacity (the Fineliner steps through its nibs). A ring shows the size where you started and a readout the numbers; nothing is drawn, and Esc puts the old size back. It works for the Brush, Hover Draw, the Eraser, and in 3D for Sculpt and Relief.

**Free Transform (T, or Ctrl/Cmd+T)**, as in Photoshop: drag inside to move, a corner to scale in proportion (Shift for free, Alt from the centre), a side to stretch, outside the box to rotate (Shift snaps to 15°). X, Y, W %, H % and Angle can be typed in the options bar. Enter applies, Esc cancels, one undo reverses it. It works on the selection, else the Direct Selection path, else the whole layer. In a normal Chrome or Safari tab, Ctrl/Cmd+T opens a new browser tab instead: press **T** there (it always works), or the **Free Transform** button in the Move options.

**Butterfly symmetry** (in the options bar for Brush, Eraser, Pen and Direct Selection) mirrors what you draw across the sheet's vertical centre line, the way flats are drawn: one half, and the other matches. A mirrored pair stays linked: edit or move one side and the other follows.

**Shortcuts** match Adobe's: T or Ctrl/Cmd+T Free Transform, Ctrl/Cmd+C copy PNG, Ctrl/Cmd+Shift+C copy SVG, Ctrl/Cmd+Z undo, Shift+Ctrl/Cmd+Z redo, [ and ] brush size (next nib for the Fineliner), D black (in Hover Draw, D lifts the pen), X swap black and white (in the Scope tool, X clears the scope; Shift+X clears it anywhere), Ctrl/Cmd+0 fit, Ctrl/Cmd+1 actual size, Ctrl/Cmd +/− zoom, Ctrl/Cmd+scroll or pinch to zoom, hold Z and move up or down to zoom.

**Layers**, as in Photoshop: each row has a **thumbnail**; **drag rows** to reorder them; **Duplicate**, **Merge down**, a **blend mode** per layer (Normal, Multiply, Screen, Overlay, Darken, Lighten; kept in SVG and PDF), and **groups** (the folder button puts the layer in a group; drag layers onto a group to add them; a group's eye, lock, opacity and blend apply to everything inside; with a group picked, the same button ungroups). **Alt-click** a row to select everything on it with Move. Also add, delete, hide, lock, rename (double-click) and opacity. Selecting a colour recolours what's selected.

**Sheet or Infinite.** Switch in the top bar. *Sheet* is a 1200 × 1600 px page. *Infinite* has no edges: draw anywhere and pan as far as you like. Copy and Send take the scope if you've set one, otherwise the sheet (Sheet) or everything you've drawn (Infinite). With a scope set, symmetry mirrors across the scope's centre line.

Your work is kept in the browser between visits; **New** starts a fresh sheet (undoable).

## 3D studio (2D | 3D switch)

Switch to **3D** in the top bar (or Ctrl/Cmd+Alt+3) for a design and lighting studio; switch back and your drawing is exactly as you left it. The 3D part loads the first time you open it.

- **Add** (Shift+A): box, sphere, cylinder, cone, torus, plane, capsule, and a **dress form** set by bust, waist and hip (cm).
- **From your drawing**: select a closed shape in 2D, then in 3D choose **Extrude** (a flat panel with thickness: collars, pattern pieces, hardware), **Inflate** (a puffy padded form: puffer and quilted panels) or **Revolve** (spun round: skirts, sleeves, hat crowns). **Rebuild from drawing** picks up later changes to the 2D shape.
- **Mirror X** gives an object a live mirrored twin, like the 2D butterfly symmetry.
- **Tools**: Select (V), Move (W), Rotate (E), Scale (R) with on-screen handles (hold Ctrl to snap: 1 cm, 15°, 10 %); Orbit (O), Pan (hold Space) and Zoom (Z) for a touchpad; hold Z and move up or down to zoom with any tool. Right-drag orbits, scroll pans, pinch or Ctrl+scroll zooms, **F** frames. Views: Perspective, Front, Back, Left, Right, Top. Ctrl/Cmd+D duplicates, H hides, Alt+H shows all, Ctrl/Cmd+Z undoes.
- **Finishes**: matte cotton, satin, leather, denim, rubber, metal hardware, sheer, and the metal relief finishes: polished silver, oxidised silver, brass, gold, gunmetal. The colour panel recolours the selection. **Paste an image** onto a selected object to use it as fabric, with a repeat setting.
- **Folders** in the Outliner, like Blender's collections: select objects and press **Ctrl/Cmd+G** (or **Folder**); drag objects onto a folder to add them, onto anything else to take them out. Moving, hiding or locking a folder does it to everything inside; **Isolate** shows the folder alone; **Ungroup** takes everything out.
- **Lighting**: Studio, Sun (angle and height), Runway and Flat, plus your own sun, spot and point lights with shadows and softness. Background colour and ground can be changed.
- **Send** saves the render as PNG and SVG, **plus the model as `.glb`** beside them. **Send to 2D** puts the current view on a new layer in the sheet, to draw the garment over the form. When the sheet has a scope, 3D shows a matching frame so the render lines up.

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
| **Points** (box, sphere, cylinder, cone, torus, plane, capsule) | A cage of control points over a smooth surface: drag points, edges (2) or faces (3); **Extrude** (E), **Loop cut** (Ctrl/Cmd+R), **Sharp** / **Smooth** edges (Shift+E), Merge (M), Delete (X); **X symmetry** and **Proportional** editing (O) | Yes: white dots and lines; selected blue; sharp edges orange |
| **Sculpt** (every form) | Brushes that push the surface under the cursor: **Grab** (G), **Inflate** (I), **Smooth** (S), **Pinch** (P), **Flatten** (Shift+T), **Draw** (X). [ and ] resize, Alt reverses, Shift smooths, stylus pressure sets strength, X symmetry on by default | No: a brush ring sits on the surface; **Show mesh** overlays the wireframe |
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
- **Settings**: Size, Depth, Spacing, Raised or Sunk (Alt swaps while painting), Softness, a fixed Angle or **Turn with the stroke**. Stylus pressure sets the depth. **X symmetry** mirrors every stamp.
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
| 2D | PNG (optionally transparent), SVG, **PDF** (vector), JPEG | Illustrator and Figma (SVG, PDF), print and tech packs (PDF), anything (PNG, JPEG) |
| 3D | **GLB**, **OBJ** (a .zip with maps when there's relief), **STL**, **USDZ**, PNG render | Blender and the web (GLB), CLO3D, Marvelous Designer, ZBrush (OBJ), 3D printing (STL), Apple AR on iPhone and iPad (USDZ) |
| 3D import | OBJ, GLB / glTF, STL | Bring in a mannequin, a scan or a CLO3D export to sculpt and deform |
| Video | **MP4** (H.264 or VP9), WebM where the browser can't encode frame by frame | 3D: a camera's shots (● Video… in the Shots strip). 2D: **Export ▾ → Timelapse video**, the sheet drawing itself stroke by stroke, a mirrored pair together (9:16, 4:5, 1:1, 16:9 or the sheet's shape) |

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
- **`sketchpad/server.py`**: Python standard library only, about 160 lines. It listens on `127.0.0.1` (your computer only, never the network), serves a fixed list of files from its own folder, and writes the PNG, SVG, (from 3D) `.glb` and (from a video) `.mp4` or `.webm` you send into `./drampt-sketches/`. A video must really be one (the file's own signature is checked) and at most 60 MB. It only accepts sheets from its own page: other websites open in your browser cannot post to it. It stops when the Claude Code session ends.
- **`sketchpad/app.js`, `brushes.js`, `app.css`, `index.html`**: the drawing studio. It runs inside the browser, which keeps it away from your files; the only request it makes is Send to the server above.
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
