# Plan: Touchpad mode (Ctrl/Cmd+B)

Status: **built as 0.12.0** (2026-12-08), every recommendation taken: Touchpad mode is the new Hover Draw and draws with the current brush (◆1); the ink starts when the cursor settles and the dash out is trimmed (◆2); Steady on at 12 px (◆3); an even line (◆4); the Eraser too (◆5). Test: `tools/e2e/touchpad.js`.

**How the build differs:** "settled" means a pause of 0.12 s or a pace under 0.8 px per ms for 0.1 s; the mode's settings (Draw or Erase, Steady, Ink starts, Trim) sit in the options bar instead of a ▾ menu on the chip; hover erasing cuts every few dozen samples, so it erases as you go (each cut is its own undo step). Written to be executed by a Claude session from this file and the code alone. Read `CLAUDE.md` first: screenshots of every changed screen, validate and test before each commit, vendor everything, keep the server small.

## The owner's ask

"Touchpad mode. Ctrl+B: when the cursor touches the canvas, the brush starts drawing, so I can hover draw. When I press Enter it freezes, and when I press it again it resumes."

How this plan reads it:
- **Ctrl+B (Cmd+B on a Mac)** turns Touchpad mode on, from any tool, and off again.
- **On the canvas, the current brush draws by itself:** no button held, no click to start. Moving is drawing.
- **Enter freezes the ink** (the cursor moves freely, nothing is drawn); **Enter again resumes** it.

## What drampt has today

**Hover Draw** (key N) already draws with no button held, but it's a separate tool with its own brush:
- a click starts the ink and another click stops it;
- holding D lifts the pen;
- the ink stops whenever the pointer leaves the canvas, and needs a click to start again.

Touchpad mode makes this the quick, keyboard-driven way to draw on a touchpad: it starts by itself, and Enter is the one key that pauses it.

## What you see

- **Ctrl/Cmd+B:** a chip appears above the options bar: **● Touchpad · drawing · Enter freezes**. The cursor ring fills with your colour. The canvas edge glows faintly in the accent blue for as long as the mode is on, so it's never forgotten.
- **Move over the canvas:** the current brush draws, with its size, colour and effects (0.11.0's Glow pen, Neon tube and the rest work as they do with a pen).
- **Enter:** the ink freezes. The chip turns to **❚❚ Touchpad · frozen · Enter resumes**, the ring goes hollow, and you can move anywhere (to the toolbars, the Colour card, another spot) without drawing.
- **Enter again:** the ink resumes from wherever the cursor now is. It doesn't join the old line.
- **A click** does the same as Enter (freeze, resume), for when your hand is on the touchpad and not the keys.
- **Ctrl/Cmd+B again,** or **N**, turns the mode off. You're back on the Brush tool.
- **In Lite, everything steps back while the ink flows** (as it does while a pen is down) and comes back when you freeze.

### Each run of ink is one stroke

- From resume to freeze is one stroke, and one Ctrl/Cmd+Z takes it back.
- A run also ends when the pointer leaves the canvas, when the view pans or zooms (two-finger scroll, pinch, hold Space, hold Z), or after 5,000 points. The next movement starts a new stroke, so a pan never draws a line across the page.

### Keys while it's on

| Key | Does |
| --- | --- |
| Enter, or a click | Freeze / resume |
| Esc | Freeze (a safe stop; it doesn't leave the mode) |
| Ctrl/Cmd+B, or N | Leave Touchpad mode |
| Hold Space | Pan without drawing |
| Hold Z | Zoom without drawing |
| Hold D | Lift the pen while held (as in Hover Draw today) |
| Shift+click | A straight line from where the ink last stopped |
| [ and ] | Brush size |
| Hold Q (0.12.0's brush wheel) | Choose a brush; the ink waits until you let go |

## The decisions ◆

### ◆1. One mode, not two

- **Recommended: Touchpad mode becomes Hover Draw.** N and Ctrl/Cmd+B both turn it on. It draws with **the current Brush** (the same brush, settings and effects as the Brush tool), not a separate one, and Enter freezes and resumes. The old click-to-start becomes "a click freezes or resumes", and D still lifts while held. One way to hover draw, easy to explain.
- Or keep both: Hover Draw as it is (N, its own brush, click to start) and Touchpad mode beside it (Ctrl+B). More to learn, and two brushes to keep track of.

### ◆2. Crossing the canvas without meaning to draw

The ask is "upon touch of the cursor against the canvas, the brush starts drawing". On a touchpad, though, the cursor crosses the canvas every time you go to a toolbar or the Colour card and come back. If you haven't frozen first, the trip out and the trip back would each draw a line. Two guards (both can be switched off in the chip's ▾ menu):
- **Recommended: the ink starts when the cursor settles.** On coming back onto the canvas, ink starts the moment the cursor slows to a drawing pace (in practice about a fifth of a second after you arrive). A quick pass across the canvas draws nothing; arriving and drawing feels instant. Set to **Instant**, it starts the moment the cursor touches the canvas, exactly as asked.
- **Recommended: the dash out is trimmed.** If a stroke ends by leaving the canvas, the fast straight run at its end (from its last slow moment, at most 0.3 s) is dropped, because that's the hand heading for the toolbar, not drawing.
- **Frozen stays frozen:** if you froze before leaving, coming back doesn't draw until Enter. This is the reliable habit, and the chip reminds you of it.

### ◆3. Steady (a stabiliser) for fingers on glass

A finger on a touchpad wobbles more than a pen does.
- **Recommended: Steady on, at medium.** The ink follows the cursor on a short invisible string (12 px), so small wobbles never reach the line, and a thin line from the cursor to the ink point shows the string. A **Steady** slider (off to 40 px) sits in the options bar while the mode is on. Krita and Procreate (StreamLine) do the same.
- Or no stabiliser: the line follows every movement exactly.

### ◆4. Line weight without pressure

A touchpad has no pressure.
- **Recommended: an even line by default** in Touchpad mode (the Pressure toggle starts off here). Touchpad speed is jerky, so a line weighted by speed comes out blotchy.
- Or speed sets the weight, as the mouse does today (slow is heavier).

### ◆5. The Eraser too

- **Recommended: yes.** Pressing Ctrl/Cmd+B with the Eraser chosen erases by hovering, with the same freeze and resume. Pressing E while the mode is on switches it to erasing, and B back to drawing.
- Or Touchpad mode draws only.

## The shortcut

- **Ctrl+B is free in drampt** (B alone is the Brush tool).
- **Browsers:** Firefox opens its bookmarks sidebar on Ctrl+B. Chrome, Edge and Safari don't use Ctrl/Cmd+B on a page. A page can take Ctrl+B over (Google Docs uses it for bold), and drampt will. If a browser ever keeps it, **N** and the **Touchpad** button in the Brush options still work.
- **While typing** (the note, a layer name), Ctrl/Cmd+B and Enter belong to the text field, as now.

## Elsewhere

- **3D (later):** hover sculpting and hover relief (Sculpt and Relief brushes in Edit mode) could use the same mode; not in this version.
- **A hovering stylus:** an Apple Pencil or Wacom pen held just above the surface reports hover, so Touchpad mode draws from a hovering pen too. That's a bonus, not the aim.
- **Tablet and phone (1.0):** fingers on a touch screen don't hover, so this mode doesn't apply there; touch draws by touching.

## How it's built

- **`app.js`:**
  - `tools.hover` gains the mode's rules: armed on entering the canvas (with ◆2's settle check: pointer speed below a threshold for 150 ms), frozen/resumed by Enter or a click, Esc freezes, and the stroke ends on leave, pan, zoom, Space, Z, Q and 5,000 points.
  - It draws with `state.brush.preset` (◆1).
  - The exit trim keeps the last 0.3 s of samples with their times; on leave it drops the samples after the last slow one.
  - Steady (◆3): a lazy point that moves toward the cursor only once the cursor is more than the string length away, along the line between them. Each new pointer sample becomes a sample at the lazy point.
- **Keys:** Ctrl/Cmd+B in the 2D key handler (default prevented), Enter and Esc routed to the mode while it's on.
- **Views:** a `viewChanged()` hook (wheel, pinch, Space-pan, Z-hold) ends the current run.
- **UI:** the chip (Lite: above the options bar, beside the toast's place; Full: in the options bar, where Hover Draw's pill is today), the edge glow (a CSS outline on the stage wrapper), the ring fill, and the Steady slider and ▾ menu in the options bar.
- **Lite:** the `drawing` class (everything steps back) is set while ink flows, not only while a button is down.
- **The server:** nothing changes.

## Tests (`tools/e2e/touchpad.js`)

- **Turning it on and off:**
  - Ctrl+B turns the mode on from the Move tool (the chip shows; the key's default action is prevented).
  - Ctrl+B or N turns it off and leaves the Brush tool chosen.
  - Typing in the note: Ctrl+B and Enter go to the note.
- **Drawing:**
  - Moving over the canvas with no button draws one stroke with the current brush; an effect brush's stroke wears its effects.
  - Enter freezes (moving draws nothing; the chip says frozen); Enter resumes into a new stroke; a click does the same; Esc freezes.
  - One undo takes back one run.
- **Leaving, panning and zooming:**
  - Leaving the canvas ends the stroke.
  - Coming back with a fast pass draws nothing; settling starts the ink (◆2); with Instant, the first touch draws.
  - A fast dash out to the edge is trimmed from the stroke's end.
  - A two-finger scroll mid-stroke leaves two strokes, with no line jumping across the pan. Holding Space or Z draws nothing.
- **Steady:** a wobbly path draws a smoother line (fewer turns) than with Steady off.
- **Eraser:** with the Eraser chosen, hovering erases (◆5).
- **Lite:** the tools step back while the ink flows and return when it freezes.
- **The older tests:** `brushes.js` checks Hover Draw's click-to-start; it's updated to the new rules (◆1). All earlier tests still pass.

## Screenshots for the owner

- The mode on: the chip, the edge glow, a line being drawn with the Steady string.
- Frozen: the hollow ring and the chip.
- In the Full layout: the options bar with the Touchpad controls.

## Out of scope (say so if asked)

- Gestures on the touchpad itself (three-finger swipes and the like): browsers don't pass them to the page.
- Hover drawing in 3D: later (see Elsewhere).
