# The Lite interface (0.10.0)

Status: **built** (0.10.0). Decided by the owner from the mockups: Lite is the default; the tool options sit at the bottom; the tool column keeps Move, Direct Selection, Pen, Brush, Hover Draw, Eraser and Scope (Eyedropper, Hand and Zoom stay on their keys and in ⋯). Test: `tools/e2e/lite.js` (30 checks).

## Why

The Photoshop-style frame (a top bar, a two-row options bar, a tool column and a 248 px panel column) left about two thirds of the window for drawing. The owner found it intrusive.

## What it is

`sketchpad/layout.js` switches the page between **Lite** and **Full** (remembered in `localStorage` as `drampt.layout`). It moves the page's own elements between the frame and the floating pieces, so every handler works the same in both.

| Full | Lite |
| --- | --- |
| Top bar | A pill at the top left: DRAMPT, 2D \| 3D, and ⋯ (New, Sheet or Infinite, Export, Eyedropper, Hand, Zoom, Focus, Full layout); a pill at the top right: Copy ▾ (PNG, SVG), the note, Send |
| Options bar along the top, with a long hint | One bar along the bottom, centred; the hint behind ⓘ (it shows as a toast) |
| Tool column | A floating column on the left; in 3D, Orbit, Pan and Zoom are left to the mouse |
| Colour and Layers panels (3D: Outliner and Properties) | A slim rail on the right; each opens as a card, closed by a click outside or Esc. Entering 3D Edit mode opens Properties (Relief's motifs and layers live there) |
| Status bar | A zoom chip at the bottom left (click: fit); messages as a toast above the options bar |

- While the pen is down (2D or 3D painting), the floating pieces fade to 12 %.
- **Focus** hides everything: Tab in 2D; Shift+Tab in 3D, where Tab opens Edit mode.
- Fitting the view leaves room for the floating pieces.
- Menus near the bottom (3D's ＋ Add, Export from ⋯) open upward, on screen.
- 3D's Shots strip sits above the options bar.

## Not changed

The tools, keys and panels themselves; the Full layout is exactly as before (its top bar gains a **Lite** button). Tablet and phone layouts (1.0) build on Lite: the cards become drawers and bottom sheets, the options bar scrolls sideways, and touch targets grow.
