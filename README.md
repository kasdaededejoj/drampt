# drampt

Draw beside the chat in Claude Code and send your work to Claude as visual reference. No Photoshop round trip, no exporting.

`/drampt` opens a drawing studio in Claude's built-in browser, laid out like Photoshop and Illustrator: tools on the left, tool options along the top, Color and Layers panels on the right. Press **Send** and the sheet is saved to `drampt-sketches/` in your project as a PNG and an SVG, then goes straight into the conversation with your note.

## Tools

| Tool | Key | What it does |
| --- | --- | --- |
| Move | V | Select (Shift-click for more), drag to move, arrows to nudge, Delete to remove. **Ctrl/Cmd+T** Free Transform |
| Direct Selection | A | Drag anchor points and curve handles. Alt-drag a handle for a corner. **Stitch along path** adds a topstitch beside the selected path |
| Pen | P | Click for corners, drag for curves, click the first point to close, Enter or Esc to finish |
| Brush | B | Five presets (below). Pressure and tilt with a stylus; with a mouse, speed stands in for pressure |
| Hover Draw | N | Draw without holding a button (touchpad or mouse): click to start, then just move. **Hold D** to lift the pen, release to keep drawing. Esc or a click stops |
| Eraser | E | **Area** cuts strokes and shapes where you rub (size follows pressure); **Path** erases only the line you start on; **Object** removes whatever you touch |
| Eyedropper | I | Takes the colour of a line, shape or picture |
| Hand | H, or hold Space | Pan |
| Scope | S | Drag a frame around an area: the view focuses on it, and Copy, Copy SVG and Send take only what's inside. Drag inside the frame to move it |
| Zoom | Z | Click to zoom in, Alt-click to zoom out |

**Brush presets** (Brush and Hover Draw):

| Preset | Stylus | Mouse / touchpad |
| --- | --- | --- |
| Round | Pressure sets width | Slow is heavier, fast is lighter |
| Fineliner | A technical pen in real nib sizes (0.05–1.2 mm); pressure moves it at most ±15 % | Perfectly even line |
| Sketch Pencil | Graphite-style strands; tilt the pen to shade wider and softer | Speed sets weight; the **Shade** slider stands in for tilt |
| Chisel Marker | Flat nib that follows how you hold the pen; see-through ink darkens where strokes overlap | Nib angle from the **Angle** slider |
| Topstitch | Single needle, double needle or zigzag seams; stitch length, gap and weight in the options bar | Same as stylus |

**Free Transform (Ctrl/Cmd+T)**, as in Photoshop: drag inside to move, a corner to scale in proportion (Shift for free, Alt from the centre), a side to stretch, outside the box to rotate (Shift snaps to 15°). X, Y, W %, H % and Angle can be typed in the options bar. Enter applies, Esc cancels, one undo reverses it. It works on the selection, else the Direct Selection path, else the whole layer. In a normal Chrome or Safari tab, Ctrl/Cmd+T opens a new browser tab instead: use the **Free Transform** button in the Move options there.

**Butterfly symmetry** (in the options bar for Brush, Eraser and Pen) mirrors what you draw across the sheet's vertical centre line, the way flats are drawn: one half, and the other matches. A mirrored pair stays linked: edit or move one side and the other follows.

**Shortcuts** match Adobe's: Ctrl/Cmd+T Free Transform, Ctrl/Cmd+C copy PNG, Ctrl/Cmd+Shift+C copy SVG, Ctrl/Cmd+Z undo, Shift+Ctrl/Cmd+Z redo, [ and ] brush size (next nib for the Fineliner), D black (in Hover Draw, D lifts the pen), X swap black and white, Ctrl/Cmd+0 fit, Ctrl/Cmd+1 actual size, Ctrl/Cmd +/− zoom, Ctrl/Cmd+scroll or pinch to zoom.

**Layers**: add, delete, reorder, hide, lock, rename (double-click) and set opacity. Selecting a colour recolours what's selected.

**Sheet or Infinite.** Switch in the top bar. *Sheet* is a 1200 × 1600 px page. *Infinite* has no edges: draw anywhere and pan as far as you like. Copy and Send take the scope if you've set one, otherwise the sheet (Sheet) or everything you've drawn (Infinite). With a scope set, symmetry mirrors across the scope's centre line.

Your work is kept in the browser between visits; **New** starts a fresh sheet (undoable).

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
- **`sketchpad/server.py`**: Python standard library only, about 110 lines. It listens on `127.0.0.1` (your computer only, never the network), serves a fixed list of files from its own folder, and writes the PNG and SVG you send into `./drampt-sketches/`. It only accepts sheets from its own page: other websites open in your browser cannot post to it. It stops when the Claude Code session ends.
- **`sketchpad/app.js`, `brushes.js`, `app.css`, `index.html`**: the drawing studio. It runs inside the browser, which keeps it away from your files; the only request it makes is Send to the server above.
- **`sketchpad/vendor/`**: two open-source libraries, bundled so nothing is loaded from the internet: [Paper.js](https://github.com/paperjs/paper.js) 0.12.18 (vector drawing) and [perfect-freehand](https://github.com/steveruizok/perfect-freehand) 1.2.2 (pressure-sensitive strokes), both MIT. Their licences are in `vendor/LICENSES.txt`.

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
