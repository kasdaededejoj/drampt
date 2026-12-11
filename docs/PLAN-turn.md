# Plan: The Turn

Status: **built as 0.13.0** (2026-12-08), every recommendation taken, with Kaleidoscope (from `PLAN-whats-left.md`): what turns is the picked strokes, else the layer inside the scope, else the layer (◆1); Clip to scope on when a scope is set (◆2); Live copies with Detach (◆3); Shift+T (◆4). Code: `sketchpad/turn.js`; test: `tools/e2e/turn.js` (25 checks).

**How the build differs:** Turn mode starts with one copy at 45° so there is something to see; Live copies are made again after every change to the original (when the change is committed, as at the end of a stroke), not while the pen is still down; the Turn's buttons are in the Layers panel (a turn icon), the Move options and ⋯. Written to be executed by a Claude session from this file and the code alone. Read `CLAUDE.md` first: screenshots of every changed screen, validate and test before each commit, vendor everything, keep the server small.

## The owner's ask

"Plan a feature called The Turn: it creates a duplicate layer, and you can rotate the design in a scoped view, creating a layering effect."

How this plan reads it:
- **The Turn duplicates your design onto a new layer and turns the copy** around a centre point. You see it in the scope (drampt's framed area, the S tool), with the rest of the sheet dimmed.
- **More copies, each turned a step further,** stack into a layered, rotating pattern: a rosette, a spiral, a print built from one motif. Fading, blending and scaling each copy is what gives it depth.
- **Each copy is a real layer** in the Layers panel, so its opacity and blend can still be changed afterwards.

## What you see

1. **Draw a motif.** Optionally frame it with the Scope tool (S): the frame becomes the Turn's stage, and its centre the pivot.
2. **Shift+T** (or **Turn** in the Layers panel, the Move options, and ⋯ in Lite):
   - drampt copies the active layer's design onto a new layer, **Turn 1**, just above it;
   - the view fits the scope, and the sheet outside it dims;
   - a pivot (a small crosshair) sits at the scope's centre (with no scope, at the design's centre), and a dial with angle ticks rings it.
3. **Drag anywhere to turn the copy** around the pivot; Shift snaps to 15°. The arrow keys turn it by 1° (Shift: 15°). Drag the pivot to move it.
4. **The Turn bar** (the options bar while turning):

| Control | Does |
| --- | --- |
| Angle | The turn per copy (typed, or set by dragging) |
| Copies | 1 to 24 copies, each turned one more step |
| Full circle | Sets the angle so the copies go evenly once round (6 copies: 51.4°) |
| Fade | Each copy a little more see-through than the one before |
| Scale each | Each copy larger or smaller (80–120 %): a spiral |
| Hue each | Each copy's colours shifted round the colour wheel |
| Blend | The copies' blend mode: Normal, Multiply (inks darken where they cross), Screen, Overlay… |
| Clip to scope | The copies stop at the scope's frame (◆2) |

5. **Enter applies; Esc cancels.** One Ctrl/Cmd+Z takes the whole Turn back.
6. **The Layers panel** shows the copies as **Turn 1, Turn 2…** inside a group, **Turn of Layer 1**, just above the original. Fold the group to tidy the stack; change any copy's opacity or blend.

### What turns ◆1

- **Recommended:** with a scope set, what's on the active layer inside the scope (as Copy and Send take it); with no scope, the whole active layer; with strokes picked with Move, just those strokes.
- Or always the whole active layer.

### Clip to scope ◆2

- **Recommended: on when a scope is set.** The turned copies are cut at the scope's frame, so the layered pattern sits inside it like a print panel or a placement on a garment. It's kept in SVG (a clip path) and PDF.
- Or off: the copies spill past the frame.

### Live or plain copies ◆3

- **Recommended: Live.** The copies stay tied to the original. Keep drawing on the original layer and every copy updates when you lift the pen, so the motif and the pattern grow together (this is rotational symmetry, the mandala way of drawing). The copies' layers are locked while Live. **Detach** (on the Turn group's row, or in the Turn bar) makes them ordinary layers you can edit one by one; Ctrl/Cmd+Z undoes it.
- Or plain copies: each Turn makes ordinary duplicate layers straight away, as Photoshop's duplicate-and-rotate does. Editing the motif afterwards doesn't change them.

### The shortcut ◆4

- **Recommended: Shift+T**, next to T (Free Transform): the Turn is a transform that copies.
- **Ctrl/Cmd+Shift+T can't be used:** browsers keep it for reopening a closed tab.
- Alternative: R (free in drampt's 2D keys).

## How it behaves with the rest of drampt

- **Effects (0.11.0):** strokes keep their effects in the copies. Shadows are re-lit after the turn, so the light still comes from the same side on every copy (as with Free Transform). A layer style (layer shadow or glow) is copied with the layer.
- **Symmetry pairs:** copies don't stay linked as mirror pairs (as with Duplicate layer).
- **Exports:** copies are ordinary layers, so PNG, SVG, PDF, Copy and Send show them. Clip to scope becomes a clip path in SVG and PDF.
- **The timelapse:** the copies appear as their original strokes do (Live copies grow with the original).
- **3D:** not part of this plan. A "turned" print could later go onto a 3D garment through Relief's Use as stamp.

## How it's built

- **`turn.js` (new):**
  - Turn mode: the pivot and dial in the overlay layer, the drag-to-turn handling (as `ftTool` does), the Turn bar's controls.
  - `buildCopies(source, spec)` makes the copies: each copy clones the source items, rotates them by `angle × n` around the pivot, scales by `scale^n`, shifts hue by `hue × n`, and sets `opacity × (1 − fade × n)` and the blend.
  - The spec is `{ angle, copies, pivot, fade, scale, hue, blend, clip, live, source: layer uid, scope }`, kept on the Turn group (`data.turn`).
- **Live (◆3):** after each commit, Turn groups whose source layer changed are rebuilt. Like effect parts, Live copies are left out of undo snapshots and the autosave and rebuilt on restore, so the sheet stays small. Detach writes them out as ordinary layers.
- **Clip (◆2):** the group's first child is a clip rectangle (Paper's clip mask); `pdf.js` learns clip paths (`W n`).
- **`app.js`:** Shift+T; the Turn buttons; and Turn groups in the Layers panel (a Turn badge, Detach on the row).
- **The server:** `turn.js` joins the fixed file list.

## Tests (`tools/e2e/turn.js`)

- **Making a turn:**
  - Shift+T with a scope: a new layer holds a copy of what's inside the scope; the view fits the scope.
  - Dragging turns the copy around the scope's centre (the copy's centre moves along a circle; the angle readout matches); Shift snaps to 15°; the arrows turn it by 1°.
- **Copies and Full circle:**
  - 6 copies at 60° make 6 layers in a "Turn of …" group, the n-th turned n × 60°.
  - Full circle with 5 copies sets 60°.
- **The layering controls:**
  - Fade gives each copy less opacity.
  - Scale each changes each copy's size by the factor.
  - Blend sets every copy's blend mode.
- **Clip:** with Clip to scope, nothing of the copies lies outside the scope (bounds, and pixels outside the frame stay white); the SVG has a clip path.
- **Live:** drawing a new stroke on the original adds the turned stroke to every copy when the pen lifts; Detach makes them editable layers; undo restores exactly; the autosave doesn't hold Live copies.
- **Esc, Enter and undo:** Esc leaves nothing behind; Enter then one undo removes the whole Turn.
- **Effects:** a Shadow marker stroke turned 90° keeps its shadow falling down and to the right.
- **All earlier tests still pass.**

## Screenshots for the owner

- Turn mode: the scoped view, the pivot and dial, a copy part-turned.
- A finished rosette (6 copies, fade, Multiply) clipped to the scope, with the Layers panel showing the Turn group.
- Live: a stroke added to the motif appearing in every copy.

## Out of scope (say so if asked)

- Turning in 3D, and turning text (drampt has no text tool yet).
- Mirror-and-turn kaleidoscopes (turn plus flip on alternate copies): a small follow-up on the same engine.
