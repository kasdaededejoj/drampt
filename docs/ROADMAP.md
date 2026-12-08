# drampt roadmap

What's done, what's next, and in what order. Each step has its own plan in this folder.

| Version | What | Plan | Status |
| --- | --- | --- | --- |
| 0.1–0.4 | Sketchpad, paste/copy PNG + SVG, Photoshop/Illustrator-style 2D studio, infinite canvas and scope | (built before the plans) | ✅ Built |
| 0.5.0 | Brush presets (Round, Fineliner, Sketch Pencil, Chisel Marker, Topstitch), Path and pressure erasers, Hover Draw, Free Transform | [PLAN-brushes-erasers-transform.md](PLAN-brushes-erasers-transform.md) | ✅ Built |
| 0.6.0 | 3D studio: 2D/3D switch, dress form, forms from your drawing, finishes, lighting, Send with .glb | [PLAN-3d-editor.md](PLAN-3d-editor.md) | ✅ Built |
| 0.7.0 | 3D shape editing: double-click Edit mode (Points, Sculpt, Deform, Curves), Loft; Export/Import formats; Blender keys | [PLAN-3d-shape-editing.md](PLAN-3d-shape-editing.md) | ✅ Built |
| **→ release** | **Merge into `main`** (pull request #1, open: 0.7.0, 0.8.0 and 0.9.0 together) so `/plugin install` gives people the current drampt; tag v0.9.0; set up how later versions ship | [PLAN-release-to-main.md](PLAN-release-to-main.md) | ⏳ Pull request open: **first** |
| 0.8.0 | 2D: Shift straight lines, Alt + right-drag brush size, Direct Selection symmetry, core points, layer upgrades, T for transform, X clears scope. 3D: keris-style relief brushes (stamp, border, engrave, emboss, ground) with patina, 3D layers | [PLAN-2d-polish-and-3d-relief.md](PLAN-2d-polish-and-3d-relief.md) | ✅ Built (ships in the release's pull request; Bake to surface is phase 2) |
| 0.9.0 | **Sets, a camera and video**: studio cove, runway, concrete, white cube and void sets; a camera with lens, frame, background blur and shots; walk mode; a measured model; MP4 recording (turntable, push-in, light sweep, reveal); 2D sketch timelapse | [PLAN-sets-and-camera.md](PLAN-sets-and-camera.md) | ✅ Built (moved ahead by the owner) |
| 0.10.0 | **Lite interface**, the default: the canvas fills the window; tools, options (at the bottom) and panels float as pills and cards; Focus mode; Full layout one click away | [PLAN-lite-interface.md](PLAN-lite-interface.md) | ✅ Built |
| 0.11.0 | **Effects and enhancements**, built into the brushes: drop shadow, glow, echo, grain, outline, gradient; on a brush, a stroke or a layer; effect brushes (Glow pen, Neon tube, Shadow marker, Grain pencil, Spray, Echo brush); Adjust for pictures | [PLAN-effects-brushes.md](PLAN-effects-brushes.md) | ✅ Built (moved ahead of tablet and phone by the owner; planned as 1.1) |
| 0.12.0 | **Cleanse** (Ctrl/Cmd+E wipes the whole canvas or 3D scene, undoable), the **brush wheel** (hold a key: every brush in a ring around the cursor; move to choose) and **Touchpad mode** (Ctrl/Cmd+B: the brush draws as soon as the cursor is on the canvas, no button; Enter freezes and resumes) | [PLAN-cleanse-and-brush-wheel.md](PLAN-cleanse-and-brush-wheel.md), [PLAN-touchpad-mode.md](PLAN-touchpad-mode.md) | 📝 Planned: **next** |
| 0.13.0 | **The Turn** (Shift+T): duplicates the design onto new layers and turns each copy around a pivot in the scope, with fade, scale, hue and blend per copy, for layered rosettes, spirals and prints; Live copies follow the motif as you draw | [PLAN-turn.md](PLAN-turn.md) | 📝 Planned: after 0.12.0 |
| 1.0 | Tablet and phone layouts on the Lite interface, Pencil and touch gestures, on-screen controls for every shortcut | [PLAN-mobile-tablet.md](PLAN-mobile-tablet.md) | 📝 Planned: after 0.12.0 (the Effects card and the brush wheel get touch versions) |

## Order and why

1. **Release first.** Everything up to 0.7.0 is tested, and people can't install any of it until it's on `main`. Releasing first also sets up the pull-request routine that every later version uses.
2. **0.8.0 next**, as its own pull request: the owner's current focus (keris relief, 2D polish).
3. **0.9.0 after**, so the tablet and phone layouts include 0.8.0's new controls (relief brushes, layer panel upgrades) from the start. The Lite interface comes first within it: its floating pills, cards and one-line options bar are what the tablet and phone layouts are built from.
4. **Sets, camera and video were moved ahead by the owner** and built as 0.9.0; the Lite interface and tablet/phone follow as 1.0, and Lite will restyle the Shots strip and Video panel too.

## Decisions still open

- **Release:** public or private repository; merge commit or squash ([PLAN-release-to-main.md](PLAN-release-to-main.md)).
- **0.8.0:** none blocking. "Bake relief to surface" (for 3D printing) is phase 2, not built yet.
- **0.11.0 (effects):** decided by the owner: grain as vector dots, layer effects as one piece, blurs in the PDF as a picture, effects before tablet and phone.
- **0.12.0 (cleanse, brush wheel, touchpad mode):** see each plan's ◆.
- **0.13.0 (The Turn):** what turns, clip to scope, Live or plain copies, the shortcut (see the plan's ◆).
- **0.10.0 (Lite):** decided: Lite is the default, tool options at the bottom, the tool column as in the mockup.
- **1.0:** whether to add drawing on an iPad and sending straight into the computer's project over Wi-Fi (opens the server to the local network; off by default; needs a clear yes; the same yes would let a VR headset open the 3D studio).
- **0.9.0 (sets, camera, video):** decided: built now, drampt's own MP4 writer, Send saves videos, no watermark.
