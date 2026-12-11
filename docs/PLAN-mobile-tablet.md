# Plan: drampt on tablet and phone (1.0), on the Lite layout

Status: **built as 1.0.0** (2026-12-08), every recommendation taken: layout by input and width (◆1); pencil draws, fingers navigate, automatic after the first pencil stroke, with ⋯ → Fingers draw too (◆2); the phone dock (◆3); hold the Brush button for the wheel (◆4); ↶ ↷ plus two- and three-finger taps (◆5); the full 3D studio on phones (◆6). Test: `tools/e2e/tablet-phone.js` (56 checks, iPad and iPhone profiles, real and synthetic touches).

**How the build differs:**
- **The phone's options row** holds every option and scrolls sideways (as the tablet's does) instead of one setting plus a sheet with the rest; the Turn bar and Free Transform bar scroll the same way.
- **Focus** comes back with a tap on its chip, not a two-finger long press.
- **A touch beside a sheet** closes it and draws nothing, as well as the swipe down.
- **Copy PNG / Copy SVG** are in ⋯ on phones only (tablets keep Copy ▾); Import and Take a photo are in ⋯ on every touch screen.
- **Left for later:** the Shots strip and Video panel as full-width sheets on phones (they keep their Lite place, full width), and a soft fade at the end of the scrolling options bar.
- **Not tested on real hardware here:** the gestures are checked with Playwright's iPad and iPhone profiles and Chrome's touch events; Safari on a real iPad may still need small fixes.

Six decisions are marked ◆, each with a recommendation. Ships as **1.0**. Written to be executed by a Claude session from this file and the code alone. Read `CLAUDE.md` first: screenshots of every changed screen, validate and test before each commit, vendor everything, keep the server small.

## The ask

drampt on an iPad with an Apple Pencil, and on a phone: the same studio (2D, effects, the wheel, the Turn, 3D), laid out for a hand and a pencil instead of a mouse and a keyboard.

## Where drampt can run on a tablet or phone

- **The test page** (the claude.ai artifact) opens in the Claude app on iPad and iPhone, and in Safari or Chrome. Send asks Claude about the sheet, and Save gives the files. This plan makes it work well there.
- **The plugin on a touch-screen computer** (a Surface, a touch laptop): the same layouts, chosen by touch.
- **An iPad drawing straight into the computer's project over Wi-Fi** changes what the server exposes, so it stays a separate decision (at the end).

## What breaks today (measured on the real page, in Playwright's iPad and iPhone profiles)

- **iPad, portrait (810 × 1080):** Lite works, but its controls are 34 px (a finger needs 44), there's no on-screen undo, and the options bar wraps to two rows.
- **iPhone (390 × 664):**
  - the two top pills overlap (the 2D | 3D switch disappears under Copy);
  - the options bar wraps to three rows and covers a third of the screen;
  - the tool column runs into it, and the first message lands on top of both.

## What you'll see

### Tablet (a touch screen 700 px wide or more): Lite, made for a hand

```
┌──────────────────────────────────────────────────┐
│ ( 2D|3D  ⋯  ↶ ↷ )                ( Copy▾ note Send ) │
│                                                  │
│ ┌──┐                                        ┌──┐ │
│ │▸ │            the drawing                 │● │ │   46 px tools and rail buttons
│ │✎ │                                        │≋ │ │
│ │🖌 │                                        │fx│ │
│ │⌫ │                                        └──┘ │
│ └──┘ (55%)                                       │
│ ( Brush Round▾  Size ━●━  Opacity ━━●  Smoothing ━● … → ) │   one row, scrolls sideways
└──────────────────────────────────────────────────┘
```

- **The Lite layout as it is,** with 44–46 px buttons, rail buttons and layer rows, and slider thumbs that are easy to grab.
- **↶ ↷ in the top-left pill.** The mark makes room for them.
- **The options bar stays one row** and scrolls sideways, with a soft fade at its end showing there's more.
- **The cards** (Colour, Layers, Effects) open from the rail as now, a little larger, and close with a tap outside or a swipe toward the edge.

### Phone (narrower than 700 px): a dock, a slim options row, sheets

```
┌──────────────────────────┐
│ ( 2D|3D ⋯ ↶ ↷ )   ( Send ) │
│                          │
│        the drawing       │
│                          │
│ ( Round▾  Size ━━●━ 8px fx ) │   the one setting that matters, one row
│ ( ▸ ✎ 🖌 ⌫ ⬚ … │ ● ≋ fx )    │   the dock: tools scroll; colour, layers, effects
└──────────────────────────┘
```

- **The tools become a dock along the bottom,** in thumb reach. They scroll sideways, then come the colour, Layers and Effects.
- **A slim options row above the dock** holds the brush and its size (in 3D, the tool's main setting). Tapping the brush name opens the full settings as a **sheet**.
- **Colour, Layers, Effects, Outliner and Properties open as bottom sheets.** Swipe one down to close it.
- **The top pills** keep 2D | 3D, ⋯, ↶ ↷ and **Send**. Send opens a sheet with the note. Copy moves into ⋯.
- **Messages** appear briefly above the dock. The zoom percentage moves into ⋯.

## Touch and pencil

| Gesture | 2D | 3D |
| --- | --- | --- |
| Apple Pencil / stylus | Draws with the current tool (pressure, tilt and Pressure feel as now) | The current tool |
| One finger, once a pencil has been used ◆2 | Pans (palm-safe: a finger never draws) | Orbits |
| One finger, no pencil (phones) | Draws | Orbits on empty space, selects on a tap |
| Two fingers | Pinch to zoom, drag to pan | Pinch to zoom, drag to pan |
| Two-finger tap ◆5 | Undo | Undo |
| Three-finger tap | Redo | Redo |
| Touch and hold (a finger) | The Eyedropper on that spot | — |
| A hovering Apple Pencil (iPad Pro, M2 and later) | Touchpad mode works: hover to draw, as with a touchpad | — |

- **Pencil or finger:** pointer events say `pen` or `touch`. After the first pencil stroke drampt switches to **"Pencil draws, fingers navigate"** and says so; ⋯ switches it back. Touches that arrive during a pencil stroke are ignored (palm rejection).
- **The page never fights the browser:**
  - `touch-action: none` on the canvases;
  - `touch-action: manipulation` on buttons (no double-tap zoom);
  - `overscroll-behavior: none` (no pull-to-refresh while drawing);
  - no text selection or iOS callout on a long press.

## Every shortcut gets a control you can touch

| Keyboard | Touch |
| --- | --- |
| Ctrl/Cmd+Z, Shift+Ctrl/Cmd+Z | ↶ ↷ in the top pill; two- and three-finger taps |
| [ and ], Alt + right-drag (size) | The Size slider; on phones it's in the slim options row |
| Space (pan), hold Z (zoom) | Two fingers |
| Hold Q (the brush wheel) ◆4 | **Press and hold the Brush button**, then drag toward a brush and lift |
| Ctrl/Cmd+E (Cleanse) | ⋯ → Cleanse |
| Shift+T (The Turn) | The Turn button (Layers, Move options, ⋯); turn the dial with a finger |
| T (Free Transform) | The Free Transform button (Move options); larger handles |
| Ctrl/Cmd+B (Touchpad mode) | Hidden where nothing can hover (phones, fingers); shown when a hovering pencil is seen |
| Shift (straight lines) | A **Straight** toggle in the Brush options |
| Shift / Alt while transforming | **Free proportions** and **From centre** toggles in the transform bar |
| Delete / Backspace | 🗑 in the Move and Direct Selection options |
| Enter / Esc (Pen, transform, Turn) | ✓ Done and ✕ buttons (the Turn bar already has Apply and Cancel) |
| Tab (Focus) | ⋯ → Focus; a two-finger long press brings the tools back |
| Ctrl/Cmd+C, paste, drop | Copy in ⋯; **Import image** (photos or files) and **Take photo** (the camera, for fabric swatches) in ⋯ |
| 3D: Shift+A, W/E/R, F, H, Tab, ` (walk) | ＋ Add, the tool buttons, Frame, Hide, double-tap to edit; **walk** gets an on-screen stick |

## Everything since the first plan, on touch

- **Effects (fx):** a card on tablets, a sheet on phones. Its sliders are already touch-sized rows.
- **The brush wheel:** opened by holding the Brush button (◆4). The ring is drawn the same, with a larger dead zone for a thumb.
- **Cleanse:** ⋯ → Cleanse, with the same sweep and Esc-free stop (a tap during the sweep stops it).
- **The Turn:** drag the dial with a finger, and drag the pivot. The Turn bar scrolls like the options bar; on phones it's a sheet with Apply and Cancel.
- **Touchpad mode:** only where something can hover (◆ above).
- **Pressure feel:** shows once a pencil is used, as now.
- **3D Edit mode, Relief, the Shots strip and the Video panel:** the Shots strip and Video panel become full-width sheets on phones; brush sizes come from sliders.

## The decisions ◆

1. **◆ Which layout, by what.**
   - **Recommended:** by input *and* width. A touch screen (`pointer: coarse`) gets touch-sized Lite (the tablet layout); one narrower than 700 px gets the phone layout.
   - Or by width alone. A touch laptop would then get the mouse-sized Lite.
2. **◆ Pencil draws, fingers navigate.**
   - **Recommended: automatic** after the first pencil stroke, with the switch in ⋯.
   - Or always on for tablets.
3. **◆ Phone tools.**
   - **Recommended: a dock along the bottom** (thumb reach).
   - Or keep Lite's left column at 44 px. It takes a sixth of a phone's width.
4. **◆ The brush wheel on touch.**
   - **Recommended: hold the Brush button and drag** toward a brush.
   - Or a two-finger long press on the canvas. That's harder to discover, and it clashes with Focus.
5. **◆ Undo.**
   - **Recommended: ↶ ↷ buttons plus two- and three-finger taps** (Procreate's gestures).
   - Or buttons only.
6. **◆ 3D on phones.**
   - **Recommended: the full studio,** with the Outliner and Properties as sheets and Edit mode's tools in the slim row.
   - Or view and Send only on phones (orbit, sets, camera, video), editing on tablets and up.

## How it's built

- **`layout.js`:**
  - a `device` class on the body (`touch`, `phone`), set from `matchMedia('(pointer: coarse)')` and the width, and kept up to date on rotation and resize;
  - the phone dock, built from the tool buttons (moved, not copied, as Lite already does);
  - the slim options row;
  - sheets: the cards restyled as bottom sheets, with swipe-to-close.
- **`app.css`:** touch sizes (`body.touch`), the dock and sheet styles (`body.phone`), safe areas (`env(safe-area-inset-*)`, `viewport-fit=cover`), the options bar on one scrolling row.
- **`app.js`:**
  - a gesture layer in front of the tools: it tracks touch pointers, and two fingers pinch and pan the view;
  - two- and three-finger taps undo and redo;
  - pencil/finger routing with palm rejection;
  - a touch and hold picks a colour;
  - ↶ ↷, Straight, 🗑 and ✓/✕ buttons;
  - hold-the-Brush-button opens the wheel.
- **`studio3d.js` / `camera3d.js`:**
  - OrbitControls' touch settings (`TWO: DOLLY_PAN`);
  - a double tap enters Edit mode;
  - sheets for the Shots strip and the Video panel;
  - an on-screen stick for walking;
  - pixel ratio capped at 1.5 on small screens.
- **Performance on phones:** the blur picture cache drops to 64 MB; long strokes and 3D draw on demand, as now.
- **The server:** nothing changes.

## Tests (`tools/e2e/tablet-phone.js`)

- **Device profiles:** iPad (gen 7) portrait and landscape, iPad Pro 11 landscape, iPhone 13, Pixel 7, with `hasTouch`. Screenshots of each.
- **Layout:** no sideways page scroll; nothing overlaps (the top pills, the options, the dock, messages); every control is at least 44 px; the phone has the dock and sheets; the tablet keeps Lite with touch sizes.
- **Touch:**
  - every tool can be reached and used with touch alone;
  - pinch zooms and two fingers pan, in 2D and 3D;
  - two-finger tap undoes, three-finger redoes;
  - after a pencil stroke a finger pans and never draws;
  - touch and hold picks a colour.
- **Features on touch:**
  - holding the Brush button opens the wheel and a drag picks;
  - Cleanse from ⋯;
  - the Turn's dial turns with a finger;
  - the Effects sheet changes a stroke;
  - Import image places a picture;
  - Send's sheet sends.
- **3D:** add a shape, double-tap to edit, sculpt with a pencil, open the Shots sheet, walk with the stick.
- **Everything at desktop size** passes as before.

## Screenshots for the owner

- iPad portrait and landscape: 2D with a card open, 3D with the Outliner.
- iPhone:
  - 2D with the dock and the slim row;
  - the Layers sheet;
  - the brush settings sheet;
  - the brush wheel from the Brush button;
  - the Send sheet;
  - 3D with the Outliner sheet.
- A pencil stroke beside a finger pan.

Mockups made from the real page with the plan's changes applied, shown when this plan was written: the tablet layout, the phone with the dock, the phone with the Layers sheet.

## Not in this plan: a decision for the owner

**Draw on an iPad, send into the computer's project over Wi-Fi.**
- **What it would do:** the drampt server would also listen on the home or studio Wi-Fi, behind a one-time pairing code shown as a QR code; only a device that scanned it can send. It's off by default, and on only while Claude Code runs and only when you turn it on.
- **Why it's separate:** it is the most "Procreate beside Claude" option, but it opens the server to the local network, so it needs your explicit yes before it's planned. The same yes would let a VR headset open the 3D studio.

## Out of scope (say so if asked)

- Apple Pencil's double-tap and squeeze: Safari doesn't pass them to web pages.
- A native iPad app (App Store): drampt stays a web page.
- Drawing with a finger and a pencil at once (two strokes at a time).
