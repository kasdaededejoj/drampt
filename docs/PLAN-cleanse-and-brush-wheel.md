# Plan: Cleanse (Ctrl/Cmd+E) and the brush wheel

Status: **built as 0.12.0** (2026-12-08), every recommendation taken: Cleanse wipes everything drawn and keeps the layers (◆1), clears the 3D pieces and keeps the set, lights and cameras (◆2), with a sweep (◆3); the wheel holds the 11 brushes and the Eraser, yours on page 2 (◆5), opened by holding Q or right-click and hold (◆4). Code: `cleanse()` in `app.js` and `studio3d.js`, `sketchpad/wheel.js`; tests: `tools/e2e/cleanse.js`, `tools/e2e/brush-wheel.js`.

**How the build differs:** locked layers are kept by Cleanse (the message says so); the wheel's samples sit on small paper chips so any colour reads on the dark ring, and the wheel opens on the page that holds the brush in hand. Written to be executed by a Claude session from this file and the code alone. Read `CLAUDE.md` first: screenshots of every changed screen, validate and test before each commit, vendor everything, keep the server small.

## The owner's ask

"Plan a Ctrl+E shortcut for a 'cleanse' effect: wipe the entire canvas / environment clean. Allow me to access brushes with a 'hover' function where all brushes show in a 2D scroll wheel, and I get to move my cursor to choose the brush."

How this plan reads it:
- **Cleanse:** one key wipes everything drawn, in 2D (the canvas) and in 3D (the scene), with a short visible wipe, and one undo brings it all back.
- **Brush wheel:** hold a key and every brush appears in a ring around the cursor. Moving the cursor toward one highlights it (no click needed: that's the "hover"). Releasing the key picks it. More brushes than fit: the mouse wheel turns the ring. Krita's pop-up palette, Blender's pie menus and Procreate's quick menu work this way.

## 1. Cleanse

### What you see

- **Ctrl+E (Cmd+E on a Mac)**, from any tool: a soft white band sweeps across the canvas in about half a second, left to right. What's ahead of it is your drawing; what's behind it is clean paper. A toast says: **"Cleansed. Ctrl/Cmd+Z brings it back."**
- **Esc during the sweep** stops it, and nothing is wiped.
- **One Ctrl/Cmd+Z** brings everything back exactly: strokes, effects, pictures.
- **Also in the menus:** ⋯ → **Cleanse (Ctrl/Cmd+E)** in Lite; a **Cleanse** button next to **New** in Full.
- **If your system asks for reduced motion,** the wipe is instant (no sweep).

### What it wipes ◆1 (2D)

| Option | Wipes | Keeps |
| --- | --- | --- |
| **A. Everything drawn, the layers stay (recommended)** | Every stroke, path, pasted picture and SVG on every layer | The layers themselves (names, order, groups, opacity, blend, layer effects), the scope, Sheet or Infinite, your brushes and colour. You redraw into the same structure. |
| B. A brand-new sheet | Everything, layers included (one empty Layer 1) | Your brushes and colour. This is what **New** already does. |

A is recommended because **New** already gives B; Cleanse then adds something New doesn't.

### What it wipes ◆2 (3D: the "environment")

| Option | Wipes | Keeps |
| --- | --- | --- |
| **A. The pieces (recommended)** | Every shape, form from your drawing, imported model, the measured model, relief and folders | The set (cove, runway…), its lights and mood, the cameras and their shots, the background. The studio stays ready for the next piece. |
| B. The whole studio | All of the above, plus the set, lights and cameras | Nothing: the default empty studio. |

### The look of the wipe ◆3

- **Sweep (recommended):** a soft white band crosses the canvas; behind it the paper is clean. Calm and quick, and it reads as "wiped".
- **Dissolve:** the strokes break up into grain dots (the 0.11.0 Grain engine) that fade out. More dramatic, about a second.
- **Instant:** no animation.

In 3D the same choice applies to the view: the sweep crosses the 3D view and the pieces disappear as it passes.

### Safety

- **Undo** brings it back (one step), as long as the page is open.
- **After a reload,** undo history is gone, and autosave will have saved the clean canvas. So Cleanse also keeps the sheet it wiped as a backup in the browser (one slot, the latest Cleanse). ⋯ → **Bring back the cleansed sheet** restores it while the backup exists. 3D does the same for its scene.
- **No "Are you sure?" box:** undo and the backup make it safe, and a box would slow the gesture down.

### The shortcut

- **Ctrl+E is free in drampt.** In Photoshop it's Merge Down; drampt's Merge Down stays on its button in the Layers panel.
- **Browsers:** Chrome and Edge use Ctrl+E to jump to the search bar, and Safari and Chrome on a Mac use Cmd+E for "use selection for Find". A page can take both over (Google Docs uses them for centring text), and drampt will. If a browser ever keeps the key, ⋯ → Cleanse and the Full layout's button still work.
- **While typing** (the note, a layer name, a number), Ctrl/Cmd+E is left to the text field.

## 2. The brush wheel

### What you see

```
                    Fineliner
          Round                  Sketch Pencil
    Eraser                              Chisel Marker

 Echo brush          ( Round · 8 px )         Topstitch

    Spray                               Glow pen
          Neon tube              Shadow marker
                   Grain pencil
```
(A rendered mockup is in the conversation where this plan was written.)

- **Hold Q** (◆4): a ring of brushes appears centred on the cursor, about 300 px across. Each brush is a slice with a **live sample stroke** (drawn by the real brush in your current colour, effects and all) and its name. The current brush is marked; the centre shows its name and size.
- **Move the cursor toward a brush:** its slice lights up. Direction is what counts, not distance (a short flick is enough), so you never have to travel onto the slice.
- **Release Q:** that brush is picked, and the tool becomes the Brush (or stays Hover Draw if you were in it).
- **Release in the centre,** or press **Esc:** nothing changes.
- **A quick tap of Q** (under a quarter-second, no movement) leaves the wheel open: then click a slice, or click the centre to close. Handy on a touchpad.
- **The mouse wheel turns the ring** when there are more brushes than slices (12 at most). A small "1 / 2" under the centre shows there's more.
- **Near an edge** of the window the ring moves inward to stay whole.

### What's on it ◆5

- **Recommended:** the 5 brushes, the 6 effect brushes, and the **Eraser** (12 slices, one ring). Switching between drawing and erasing is the most common change, so it gets a slice.
- **Your own brushes** (new in this version: **＋ Save brush** in the Brush options keeps the current brush with its settings and effects under a name) are added after these, on the ring's second page.
- **Fixed places:** each brush keeps the same direction every time (Round up-left, Fineliner straight up, and so on), so your hand learns them. Recently used brushes don't move around.

### The trigger ◆4

- **Q (recommended):** unused in drampt's 2D keys, next to Tab under the left hand, and Krita-like.
- **Right-click and hold on the canvas** also opens it (the Brush, Hover Draw and Eraser tools). Alt + right-drag stays brush size; a plain right-click has no other job on the canvas.
- **A pen's side button** sends a right-click, so on a Wacom the barrel button opens the wheel too.
- **Alternatives** if Q doesn't suit: Space+right-click, or the backtick key (` ` ` is Walk in 3D only).

### In Hover Draw

- Holding Q **lifts the pen** while the wheel is open (as holding D does), so choosing a brush doesn't draw. Release, and the ink carries on with the new brush.

### In 3D (later)

- The same wheel in 3D Edit mode would carry the **Sculpt** and **Relief** brushes. It's a phase 2: this plan builds the wheel so it takes any list of brushes.

### Tablet and phone (1.0)

- The 1.0 plan gets a **wheel button** on the tool column: press and drag toward a brush, lift to pick. The same component, opened by touch.

## How it's built

- **Cleanse:**
  - `app.js`: `cleanse()` stores the snapshot as the backup (`drampt.cleansed.v1` in the browser), runs the wipe, then removes the content of every leaf layer and commits (one undo step). The ⋯ item and the Full layout's button call it. Keys: Ctrl/Cmd+E in the 2D and 3D key handlers, before the browser acts.
  - The sweep: a canvas overlay above the stage (a white band with soft edges) moves across in 450 ms; the content is clipped to "ahead of the band" while it runs (a clip rectangle on the content layers), then removed. Esc cancels and clears the clip.
  - `studio3d.js`: `cleanse()` removes the pieces (keeping the set, lights and cameras, ◆2) in one commit; the sweep runs over the 3D view.
- **The wheel:** a new `wheel.js`:
  - An SVG overlay above the stage, built from a list of `{ id, name, preview(canvas) }`.
  - Pointer angle from the centre picks the slice, with a 28 px dead zone in the middle.
  - Previews: each brush draws a short S-stroke into a small canvas with `buildStroke` and its effects (`fx.dress`), rasterised once per colour or brush change.
  - Keys: Q down opens (ignoring key repeat); Q up picks. Right button down on the stage opens; right button up picks. Wheel events turn the ring by one slice.
  - `app.js` gives it the list and a `choose(id)` that sets the brush (or the Eraser).
- **Your own brushes:** `state.myBrushes` saved in the browser (name, base preset, settings, effects), listed in the Brush menu under **Yours** and on the wheel's second page.
- **The server:** `wheel.js` joins the fixed file list; nothing else changes there.

## Tests

- **`tools/e2e/cleanse.js`:**
  - Ctrl+E empties every layer and keeps the layers (count, names, groups, layer effects) (◆1 A).
  - The sweep runs (the overlay shows mid-way), and Esc during it leaves the drawing untouched.
  - One undo restores it exactly (same items, same effects).
  - After a reload, ⋯ → Bring back the cleansed sheet restores it.
  - 3D: Ctrl+E removes the pieces and keeps the set and cameras (◆2 A); undo restores them.
  - Reduced motion: no sweep, the result is the same.
  - The browser's own Ctrl+E action is prevented (the key event is default-prevented); typing in the note leaves it alone.
- **`tools/e2e/brush-wheel.js`:**
  - Holding Q shows 12 slices with previews drawn (pixels in each preview).
  - Moving toward a slice lights it; releasing picks that brush; the options bar shows it.
  - Releasing in the centre or pressing Esc changes nothing.
  - A tap leaves it open; a click picks.
  - Right-click-and-hold opens it; Alt + right-drag still resizes.
  - The mouse wheel turns to the second page when there are more than 12 brushes (with 3 saved brushes).
  - Each brush is in the same place every time.
  - Near the window's edge the ring stays on screen.
  - In Hover Draw, holding Q stops the ink and nothing is drawn while choosing.
- **All earlier tests still pass.**

## Screenshots for the owner

- The sweep halfway across a drawing; the clean sheet with the toast.
- The wheel open over a drawing, one slice lit; near a window edge; its second page.
- 3D before and after Cleanse.

## Out of scope (say so if asked)

- Cleansing one layer only: Delete with everything on a layer selected (Alt-click the layer, then Delete) already does that.
- A wheel for colours (Procreate-style): a natural follow-up on the same component.
- Customising which brush sits where on the wheel: fixed places first; rearranging can come later.
