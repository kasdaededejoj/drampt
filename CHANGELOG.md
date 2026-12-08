# Changelog

Every change to the plan or the product, newest first, under **Improved**, **Added** and **Removed** (an empty heading is left out). Rule for all of Adam's projects (completeness `START_HERE.md`).

## 2026-12-08

### Added
- [Claude] **`docs/PLAN-whats-left.md`**: everything drampt doesn't have yet, in order (release, 0.12.0, 0.13.0, 1.0, 1.1 3D, 1.2 2D), with briefs for what had no plan (Pressure feel, brushes remembered, Kaleidoscope, Bake relief to surface, Glow and Grain finishes in 3D, the wheel and Touchpad mode in 3D, more layer styles, adjustment layers, a colour wheel, warp and perspective), suggestions not asked for (text and callouts, measurement lines, print repeat tiles, palettes), what isn't planned and why, and every open decision in one table.
- [Claude] Plan for **The Turn** (`docs/PLAN-turn.md`, four decisions for Adam): Shift+T duplicates the design onto new layers and turns each copy around a pivot in the scope (angle, copies, Full circle, fade, scale, hue, blend, clip to scope), for layered rosettes and spirals; Live copies follow the motif as you draw; planned as 0.13.0.
- [Claude] Plan for **Touchpad mode** (`docs/PLAN-touchpad-mode.md`, five decisions for Adam): Ctrl/Cmd+B turns it on; the current brush draws as soon as the cursor is on the canvas, with no button held; Enter (or a click) freezes and resumes; each run of ink is one undoable stroke; guards against drawing on the way to a toolbar; a Steady stabiliser for fingers; works with the Eraser too. Planned for 0.12.0 with Cleanse and the brush wheel.

### Improved
- [Claude] Roadmap: 0.12.0 now holds Cleanse, the brush wheel and Touchpad mode; The Turn follows as 0.13.0, before tablet and phone (1.0).
- [Claude] Roadmap: release row updated (pull request #1 holds 0.7.0 to 0.11.0; tag v0.11.0); 0.12.0 adds Pressure feel and remembered brushes; 0.13.0 adds Kaleidoscope; new rows 1.1 (3D) and 1.2 (2D). Status notes on the release and tablet plans point to the new plan.

## 2026-12-02

### Added
- [Claude] drampt 0.11.0, **effects built into the brushes** (`docs/PLAN-effects-brushes.md`, every recommendation taken): an Effects panel (**fx** on the Lite rail; under Layers in Full) puts Drop shadow, Glow, Echo, Outline, Grain and Gradient on the brush, the selection or a whole layer (a layer's shadow and glow made of the layer as one piece); presets (Neon, Soft shadow, Cut paper, Grain, Chalk, Echo trail) and your own (＋ Save); six effect brushes (Glow pen, Neon tube, Shadow marker, Grain pencil, Spray, Echo brush); Shift+[ ]; Adjust for pasted pictures (brightness, contrast, saturation, hue, warmth, black & white). Effects stay live and editable (core points, eraser, colour, Free Transform, symmetry, undo, reload); SVG gets real filters, PDF a picture of each blur, grain and echo stay vector. New `sketchpad/fx.js`, `sketchpad/fxpanel.js`, `tools/e2e/effects.js` (45 checks).
- [Claude] Plan for 0.12.0: **Cleanse** (Ctrl/Cmd+E wipes the canvas or the 3D scene, undoable, with a sweep) and the **brush wheel** (hold Q: every brush in a ring around the cursor; move toward one and release) (`docs/PLAN-cleanse-and-brush-wheel.md`, five decisions for Adam).
- [Claude] The drampt plugin, 0.1 to 0.10.0, from the build branch (pull request #1): `/drampt` opens a 2D drawing studio (vector brushes, pen, layers, scope, Free Transform, symmetry, core points) and a 3D studio (forms from your drawings, Edit mode, keris-style Relief, sets, a camera with shots, MP4 video, walk mode, a measured model), in the Lite layout by default; Send puts PNG, SVG, GLB or MP4 into the project and the chat. See `README.md`.
- [Claude] Plans in `docs/` (`docs/ROADMAP.md` orders them): built through 0.10.0; next, effects and enhancements built into the brushes (1.1, moved ahead by Adam), then tablet and phone (1.0).
- [Claude] Browser tests in `tools/e2e/` and the one-file test page build in `tools/`.
- `START_HERE.md` (for any AI: the master, Adam's essential preferences, what to note), `CLAUDE.md`, `AGENTS.md` and this changelog.

### Improved
- [Claude] Roadmap: effects ship as 0.11.0, ahead of tablet and phone (Adam's call); Cleanse and the brush wheel are next (0.12.0), then tablet and phone (1.0).
- [Claude] The PDF export compresses its content and writes gradient fills as PDF shadings; the test-page build links the effects modules.
