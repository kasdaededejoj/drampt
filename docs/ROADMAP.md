# drampt roadmap

What's done, what's next, and in what order. Each step has its own plan in this folder.

| Version | What | Plan | Status |
| --- | --- | --- | --- |
| 0.1–0.4 | Sketchpad, paste/copy PNG + SVG, Photoshop/Illustrator-style 2D studio, infinite canvas and scope | (built before the plans) | ✅ Built |
| 0.5.0 | Brush presets (Round, Fineliner, Sketch Pencil, Chisel Marker, Topstitch), Path and pressure erasers, Hover Draw, Free Transform | [PLAN-brushes-erasers-transform.md](PLAN-brushes-erasers-transform.md) | ✅ Built |
| 0.6.0 | 3D studio: 2D/3D switch, dress form, forms from your drawing, finishes, lighting, Send with .glb | [PLAN-3d-editor.md](PLAN-3d-editor.md) | ✅ Built |
| 0.7.0 | 3D shape editing: double-click Edit mode (Points, Sculpt, Deform, Curves), Loft; Export/Import formats; Blender keys | [PLAN-3d-shape-editing.md](PLAN-3d-shape-editing.md) | ✅ Built |
| **→ release** | **Merge into `main`** (pull request #1, open: 0.7.0 to the latest together) so `/plugin install` gives people the current drampt; tag it; set up how later versions ship | [PLAN-release-to-main.md](PLAN-release-to-main.md), updated in [PLAN-3d-print-glow-grain.md](PLAN-3d-print-glow-grain.md) | ⏳ Pull request open: **after you've tried it** |
| 0.8.0 | 2D: Shift straight lines, Alt + right-drag brush size, Direct Selection symmetry, core points, layer upgrades, T for transform, X clears scope. 3D: keris-style relief brushes (stamp, border, engrave, emboss, ground) with patina, 3D layers | [PLAN-2d-polish-and-3d-relief.md](PLAN-2d-polish-and-3d-relief.md) | ✅ Built (ships in the release's pull request; Bake to surface is phase 2) |
| 0.9.0 | **Sets, a camera and video**: studio cove, runway, concrete, white cube and void sets; a camera with lens, frame, background blur and shots; walk mode; a measured model; MP4 recording (turntable, push-in, light sweep, reveal); 2D sketch timelapse | [PLAN-sets-and-camera.md](PLAN-sets-and-camera.md) | ✅ Built (moved ahead by the owner) |
| 0.10.0 | **Lite interface**, the default: the canvas fills the window; tools, options (at the bottom) and panels float as pills and cards; Focus mode; Full layout one click away | [PLAN-lite-interface.md](PLAN-lite-interface.md) | ✅ Built |
| 0.11.0 | **Effects and enhancements**, built into the brushes: drop shadow, glow, echo, grain, outline, gradient; on a brush, a stroke or a layer; effect brushes (Glow pen, Neon tube, Shadow marker, Grain pencil, Spray, Echo brush); Adjust for pictures | [PLAN-effects-brushes.md](PLAN-effects-brushes.md) | ✅ Built (moved ahead of tablet and phone by the owner; planned as 1.1) |
| 0.12.0 | **Pressure feel** (Soft, Normal, Firm) and **brushes remembered between visits**, with **Cleanse** (Ctrl/Cmd+E wipes the whole canvas or 3D scene, undoable), the **brush wheel** (hold a key: every brush in a ring around the cursor; move to choose) and **Touchpad mode** (Ctrl/Cmd+B: the brush draws as soon as the cursor is on the canvas, no button; Enter freezes and resumes) | [PLAN-cleanse-and-brush-wheel.md](PLAN-cleanse-and-brush-wheel.md), [PLAN-touchpad-mode.md](PLAN-touchpad-mode.md), [PLAN-whats-left.md](PLAN-whats-left.md) | ✅ Built (every recommendation taken) |
| 0.13.0 | **The Turn** (Shift+T), with Kaleidoscope: duplicates the design onto new layers and turns each copy around a pivot in the scope, with fade, scale, hue and blend per copy, for layered rosettes, spirals and prints; Live copies follow the motif as you draw | [PLAN-turn.md](PLAN-turn.md) | ✅ Built (every recommendation taken) |
| 1.0 | **Tablet and phone, on the Lite layout:** touch-sized Lite on tablets (↶ ↷, one-row options); a dock, a slim options row and bottom sheets on phones; pencil draws and fingers navigate; pinch, two- and three-finger taps; a touch control for every shortcut, including the brush wheel (hold the Brush button), Cleanse and the Turn | [PLAN-mobile-tablet.md](PLAN-mobile-tablet.md) (rewritten on Lite) | ✅ Built (every recommendation taken) |
| 1.0.1–1.0.2 | Fixes from drawing with a Wacom: the pen no longer draws wider than the Size; Alt + side button sizes while hovering; Smoothing without lag; Alt + right-drag changes one setting at a time (up/down Size, diagonal Smoothing, left/right Opacity) | (no plan; reported by the owner) | ✅ Built |
| 1.1 | **Draw in 3D:** a Draw tool in the 3D view. A closed outline becomes an inflated (or extruded, or revolved) form; an outline on a piece becomes a panel that follows it; an open line becomes a tube (cords, piping, straps); X symmetry; Apple Pencil | [PLAN-draw-in-3d.md](PLAN-draw-in-3d.md) | ✅ Built (every recommendation taken) |
| 1.1.1 | **Right sizes in every export:** GLB and USDZ in metres (they open 100× too big today), STL in millimetres (it prints 10× too small today), OBJ in millimetres; import reads them back | [PLAN-3d-print-glow-grain.md](PLAN-3d-print-glow-grain.md) | ✅ Built (found while planning 1.2) |
| 1.1.2 | **Outlines in several strokes, and selecting with Draw** (from the owner trying 1.1): strokes that meet end to end carry one line and become one form when it closes (Keep lines in the chip); click or tap selects with Draw on; selected lines become a form; a stroke that nearly closes counts; 2D From your drawing uses the line a brush drew and joins several strokes | [PLAN-3d-print-glow-grain.md](PLAN-3d-print-glow-grain.md) | ✅ Built (reported by the owner) |
| 1.1.3 | **3D: zoom by clicking** (hold Z and click or drag; hovering no longer zooms) and **Copy as a 3D file** (Ctrl/Cmd+C: a numbered list, 1 PNG to 6 USDZ; a model's file is saved in the project and its path copied) | (no plan; asked for by the owner) | ✅ Built |
| 1.1.4 | **3D: highlighting** (outlines on selected and hovered pieces, drag a box to select), **Cut / Copy / Paste / Delete** pieces, a **Sculpt tool** (B: the pen sculpts like clay), and Draw's **Show depth** turn | (no plan; asked for by the owner) | ✅ Built |
| 1.1.5 | **Select all (Ctrl/Cmd+A), Shift+C Cleanse, Delete after Select all as a Cleanse** (2D and 3D); **the History dial**: Ctrl/Cmd + right-drag in a circle, anticlockwise undoes, clockwise redoes | [PLAN-symmetry-history-cleanse.md](PLAN-symmetry-history-cleanse.md) | ✅ Built |
| 1.1.6 | **3D symmetry on X, Y and Z** (Draw, Mirror twins, Points, Sculpt, Relief), with coloured axis toggles and visible mirror planes | [PLAN-symmetry-history-cleanse.md](PLAN-symmetry-history-cleanse.md) | ✅ Built |
| 1.1.7 | **Following symmetry**: the mirror follows the drawing at any angle and can bend (a branch becomes the mirror for its leaves); in 3D, symmetry follows the piece. Or live radial, if that's the reading | [PLAN-symmetry-history-cleanse.md](PLAN-symmetry-history-cleanse.md) | ✅ Built (all three: Follow, Around, Angled) |
| 1.1.8 | **Draw is 3D as you draw** (a shaded tube grows under the pen, with its mirror images) and the **Sculpt tool is removed** (no ball of clay; Edit mode's Sculpt tab stays) | (no plan; asked for by the owner) | ✅ Built |
| 1.1.9 | **Ink: drawing in 3D like 2D.** Draw's new default kind: strokes stay lines in space; a stroke that starts or ends on a line joins it at its depth, so lines build a drawing that holds when turned; E erases | [PLAN-ink-3d.md](PLAN-ink-3d.md) | ✅ Built (in a parallel session as 1.1.8; merged as 1.1.9 with 1.1.8, so Forms are 3D as you draw and there is no Sculpt tool) |
| 1.1.10 | **Ink lines are real 3D objects:** lit and shaded, with shadows and a finish, 3D as you draw (they were flat and unlit), 1 cm wide to start | (no plan; asked for by the owner) | ✅ Built |
| 1.1.11 | **Alt+Q panels** (deeper options for whatever you point at, each with a plain line; 3D piece, Draw with line cross-sections, Brush first), **left-hand keys** (size, smoothing, pressure, opacity, symmetry; changeable), **pen arrows** on Alt + right-click (→ width, ↑ smoothing, ↗ opacity), a key map | [PLAN-extension-and-keys.md](PLAN-extension-and-keys.md) | ✅ Built (9 batches; plus symmetrical Alt sizing, as Photoshop) |
| 1.2 | **3D you can make:** Bake relief to surface (3D printing), a Glow finish with bloom, Grain on any finish, the brush wheel and Touchpad mode in Edit mode | [PLAN-3d-print-glow-grain.md](PLAN-3d-print-glow-grain.md) | 🔨 Approved (every recommendation); next |
| 1.3 | **2D:** more layer styles (inner shadow and glow, bevel & emboss, satin, pattern overlay), adjustment layers, a colour wheel, warp and perspective, arranging the brush wheel | [PLAN-whats-left.md](PLAN-whats-left.md) (brief) | 📝 Planned |
| — | Suggestions, not asked for: text and callouts, measurement lines, print repeat tiles, saved palettes | [PLAN-whats-left.md](PLAN-whats-left.md) | 💡 If the owner wants them |

## Order and why

1. **Release first.** Everything through 0.11.0 is built and tested on one branch, and nobody can install it until it's on `main`. Releasing also starts the routine every later version follows: its own branch and pull request.
2. **0.12.0, then 0.13.0:** how the pen and hand reach the canvas (Cleanse, the brush wheel, Touchpad mode, Pressure feel, remembered brushes), then The Turn. Both are desktop features the owner asked for, and both need touch versions, so they come before tablet and phone.
3. **1.0, tablet and phone,** rebuilt on the Lite layout, once the features it has to carry to touch were settled. Built.
4. **1.1, Draw in 3D,** came next because the owner wanted to start making 3D forms by drawing, not by drawing in 2D and switching over. Built.
5. **Try it, 1.1.1, 1.1.2, release.** Nothing is on `main` yet: a checklist to try it (no install needed) is in [PLAN-3d-print-glow-grain.md](PLAN-3d-print-glow-grain.md). 1.1.1 (export sizes) and 1.1.2 (from the owner's first go with Draw in 3D: outlines in several strokes, selecting with Draw) are built; the release waits until the owner has tried it.
6. **1.2 (3D) and 1.3 (2D)** gather what earlier plans set aside as "later": Bake relief to surface, a Glow finish, more layer styles, adjustment layers and the rest.
7. **Suggestions** (text and callouts, measurement lines, print repeat tiles, palettes) join wherever the owner wants them.
8. **1.1.5 to 1.1.7 come first now** (asked for 2026-12-10 after trying 1.1.4): Select all and Cleanse keys with the History dial, 3D X Y Z symmetry, then following symmetry once the owner picks a reading. Everything left, in one table: [PLAN-symmetry-history-cleanse.md](PLAN-symmetry-history-cleanse.md).

Earlier versions moved when the owner asked (sets and camera ahead of Lite; effects ahead of tablet and phone); this order can move the same way.

## Decisions still open

- **1.1.1, the release and 1.2:** nine decisions, all taken as recommended ("go, recommended for all"), at the end of [PLAN-3d-print-glow-grain.md](PLAN-3d-print-glow-grain.md).

All of them, with recommendations, are listed in one table at the end of [PLAN-whats-left.md](PLAN-whats-left.md).

- **Release:** public or private repository; merge commit or squash ([PLAN-release-to-main.md](PLAN-release-to-main.md)).
- **0.8.0:** none blocking. "Bake relief to surface" (for 3D printing) was phase 2; it is now planned in 1.2.
- **0.11.0 (effects):** decided by the owner: grain as vector dots, layer effects as one piece, blurs in the PDF as a picture, effects before tablet and phone.
- **0.12.0 (cleanse, brush wheel, touchpad mode):** decided by the owner: every recommendation.
- **0.13.0 (The Turn):** decided by the owner: every recommendation, with Kaleidoscope.
- **0.10.0 (Lite):** decided: Lite is the default, tool options at the bottom, the tool column as in the mockup.
- **1.0 (tablet and phone):** decided by the owner: every recommendation. Still separate: whether to add drawing on an iPad and sending straight into the computer's project over Wi-Fi (opens the server to the local network; off by default; needs a clear yes; the same yes would let a VR headset open the 3D studio).
- **1.1 (Draw in 3D):** decided by the owner: every recommendation.
- **0.9.0 (sets, camera, video):** decided: built now, drampt's own MP4 writer, Send saves videos, no watermark.
