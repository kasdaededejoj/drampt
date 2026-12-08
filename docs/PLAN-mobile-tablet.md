# Plan: drampt on tablet and phone

> **Update (2026-12-08):** written before the Lite layout (0.10.0). 1.0 is to be rebuilt on Lite, with touch versions of effects, the brush wheel, Cleanse and the Turn. See [PLAN-whats-left.md](PLAN-whats-left.md) § 1.0; rewrite this plan before building.

Status: **proposed, waiting for the owner's approval.** Runs after `PLAN-2d-polish-and-3d-relief.md`. Ships as 1.0 (with the Lite interface as its base; 0.9.0 became sets, camera and video).

## The question this answers

drampt was built for a desktop browser: mouse or trackpad, keyboard shortcuts, panels on the right. On an iPad with an Apple Pencil, or on a phone, three things break:

1. **Space**: three fixed columns and two toolbars leave little canvas on a portrait tablet and none on a phone.
2. **Input**: there is no hover, no right-click and no keyboard. Fingers and a pencil arrive as the same kind of touch unless the app tells them apart.
3. **Reach**: tools at the top-left and panels at the far right are hard to reach with a thumb.

## Where drampt can run on a tablet or phone (read this first)

The plugin's studio is served by the small server on the computer running Claude Code, at `127.0.0.1`, which only that computer can open. So today a tablet or phone can use drampt in two ways:

- **The test page (claude.ai artifact).** It already opens in the Claude app on iPad and iPhone, and Send asks Claude about the sheet. This plan makes it work well there.
- **The plugin, on the computer's own touch screen** (a Surface, a touch-screen laptop). This plan covers that too.

A third way would let an iPad on the same Wi-Fi draw straight into the computer's project: the server would listen on the local network behind a one-time pairing code shown as a QR code. **That changes what the server exposes, so it is not in this plan.** It is listed at the end as a separate decision for the owner.

## Layout by screen size

| Width | Device | Layout |
| --- | --- | --- |
| ≥ 1100 px | Desktop, iPad Pro landscape | As today |
| 700 – 1099 px | iPad portrait, iPad landscape, small laptops | **Tablet** layout |
| < 700 px | Phones | **Phone** layout |

### Tablet (700–1099 px)

```
┌───────────────────────────────────────────────┐
│ DRAMPT  2D|3D  ↶ ↷   ……………    Copy ▾   Send  ☰ │  top bar: undo/redo buttons; Copy PNG/SVG in one menu
├───────────────────────────────────────────────┤
│ Brush ▾  Size ━━●━  Opacity ━━━●  ⟷  ⓘ  → → → │  options: ONE row, scrolls sideways; hint behind ⓘ
├──┬────────────────────────────────────────────┤
│▣ │                                            │
│✎ │              canvas (full width)           │  tools: 52 px wide, 44 px touch targets
│🖌│                                            │
│⌫ │                                  ┌────────┤
│  │                                  │ panels │  ☰ slides Color + Layers in OVER the canvas
│● │                                  │ drawer │  (doesn't squeeze it); tap outside to close
└──┴──────────────────────────────────┴────────┘
     status bar hidden; zoom % as a small chip in the canvas corner
```

- **Panels become a drawer** that slides in over the canvas from the right (☰ in the top bar), instead of a fixed column. The canvas keeps the full width.
- **The options bar stays one row** and scrolls sideways instead of wrapping into two or three rows. The long hint moves behind an ⓘ button.
- **Touch targets of at least 44 × 44 px** (Apple's minimum): tool buttons, layer rows, swatches, slider thumbs.
- **Undo and redo buttons** in the top bar, because there's no keyboard.
- **Copy PNG and Copy SVG** go into one **Copy ▾** menu to save space.

### Phone (< 700 px)

```
┌───────────────────────────────┐
│ 2D|3D   ↶ ↷         ⋯   Send │  ⋯ = New, Sheet/Infinite, Copy, Import image, Take photo
├───────────────────────────────┤
│                               │
│                               │
│        canvas (full screen)   │
│                         [47%] │  zoom chip
├───────────────────────────────┤
│ Brush ▾ Size ━●━ Opacity ━●   │  tool settings: a bottom sheet; tap the active tool to open or close it
├───────────────────────────────┤
│ ▣ ✎ 🖌 ⌫ ⬚ ✋ … │ ● 🎨 ▤        │  dock: tools scroll sideways; colour, swatches, layers
└───────────────────────────────┘
```

- **The tool strip becomes a dock along the bottom**, in thumb reach. Tools scroll sideways. On the right are the colour chip, a Colour sheet button and a Layers (3D: Outliner) sheet button.
- **Colour, Layers/Outliner, Properties and tool settings open as bottom sheets** that cover the lower part of the screen and swipe down to close, as in Procreate and Figma's mobile apps.
- **The top bar shrinks** to 2D|3D, undo, redo, a ⋯ menu and Send. **Send** opens a small sheet with the note field and the Send button.
- **The status bar is gone**; zoom is a chip on the canvas, and messages appear as short toasts above the dock.

## Touch and pencil input

| Gesture | 2D | 3D |
| --- | --- | --- |
| Apple Pencil / stylus | Draws with the current tool (pressure and tilt as now) | Uses the current tool |
| One finger, **when a pencil has been used** | Pans (palm-safe: the finger never draws) | Orbits |
| One finger, **no pencil** (phones) | Draws with the current tool | Orbits on empty space, selects on a tap |
| Two fingers | Pinch to zoom, drag to pan | Pinch to zoom, drag to pan |
| Two-finger tap | Undo | Undo |
| Three-finger tap | Redo | Redo |
| Touch and hold (finger) | Eyedropper on the spot | — |

- **Telling pencil from finger:** pointer events report `pointerType` `pen` or `touch`. After the first pencil stroke, drampt switches to **"Pencil draws, fingers navigate"** and says so. A toggle in ⋯ switches it back. Touches during a pencil stroke are ignored (palm rejection).
- **Two-finger gestures in 2D** are new code: track two touch pointers, zooming around their midpoint and panning by its movement. In 3D, OrbitControls' touch settings handle this (`TWO: DOLLY_PAN`).
- **No browser takeover:** `touch-action: none` on the canvases (as now), `touch-action: manipulation` on buttons (no double-tap zoom), `overscroll-behavior: none` (no pull-to-refresh while drawing), and no text selection or iOS callout on long-press.

## Every shortcut gets an on-screen control

| Keyboard (desktop) | Touch |
| --- | --- |
| Ctrl/Cmd+Z, Shift+Ctrl/Cmd+Z | ↶ ↷ buttons; two- and three-finger taps |
| [ and ] | Size slider (already there) |
| Space to pan | Two fingers, or one finger in pencil mode |
| Hover Draw: hold D | A large **Lift** button on the canvas edge: hold to lift the pen. Hover Draw only appears where hover exists (a pencil that hovers, a mouse, a trackpad); it's hidden on finger-only phones |
| Ctrl/Cmd+T | **Free Transform** button (already there) |
| Shift / Alt while transforming | **Free proportions** and **From centre** toggles in the transform bar |
| Delete / Backspace | 🗑 button in Move and Direct Selection options |
| Enter / Esc (Pen, transform) | ✓ Done and ✕ buttons in the options bar |
| 3D: Shift+A, W/E/R, F, H, Ctrl to snap | ＋ Add (there), tool buttons (there), Frame (there), Hide in Properties, a **Snap** toggle |
| Ctrl/Cmd+C, Ctrl/Cmd+Shift+C | Copy ▾ menu |
| Paste / drag and drop | **Import image** (photo library or files) and **Take photo** (the camera, for fabric swatches) in ⋯ |

## Safe areas and orientation

- `viewport-fit=cover`, plus `env(safe-area-inset-*)` padding on the top bar, dock and bottom sheets, so nothing sits under the notch, the home bar or the rounded corners.
- Rotating the device re-lays out without losing the view: the 2D canvas and 3D viewport keep their centre.

## Performance on tablets and phones

- 3D: pixel ratio capped at 1.5 and shadow maps at 1024 px on small screens; it already draws only when something changes.
- 2D: long strokes are already one shape each; check frame time on a phone-sized viewport with CPU throttling in the browser tests.

## Tests

- Playwright device profiles: **iPad (gen 7) portrait and landscape**, **iPad Pro 11 landscape**, **iPhone 13**, **Pixel 7**, with `hasTouch: true`, each with screenshots.
- For each: the layout is right (no sideways page scroll; panels as drawer or sheets; dock on phones); every tool can be reached and used with touch alone; pinch zooms and two fingers pan in 2D and 3D; two-finger tap undoes; pencil-only mode ignores a finger; Lift works in Hover Draw; Import image places a picture; Send's sheet sends.
- Everything at desktop size passes as before.

## Screenshots for the owner

iPad portrait and landscape (2D and 3D, drawer open and closed), iPhone (2D with the tool-settings sheet open, the Layers sheet, the Send sheet, 3D with the Outliner sheet), and a pencil stroke beside a finger pan.

## Not in this plan: a decision for the owner

**Draw on an iPad, send into the computer's project.** To do this, the drampt server would also listen on the home or studio Wi-Fi. When you turn it on, it shows a QR code with a one-time pairing code; only a device that scanned it can send. It would be off by default, on only when you choose, and only while Claude Code runs. This is the most "Procreate beside Claude" option, but it opens the server to the local network, so it needs your explicit yes before it's planned.
