# drampt

**Any AI, first:** read [`START_HERE.md`](START_HERE.md). It sends you to the master instructions in the private repo kasdaededejoj/completeness and carries Adam's essential preferences (added 2026-12-02).

## Working on drampt

- After every change to the drawing studio's UI (`plugins/drampt/sketchpad/`), show the owner the new UI: take screenshots of the changed screens in a real browser (Playwright, deviceScaleFactor 2) and send them, before or with the summary. This is a standing request from the owner.
- Edit the plugin in `plugins/drampt/`; run `claude plugin validate ./plugins/drampt` and `claude plugin test ./plugins/drampt` before committing.
- Keep the server (`sketchpad/server.py`) small and its file list fixed: it is the part that touches the user's machine.
- Libraries are vendored in `sketchpad/vendor/`, pinned, with licences in `LICENSES.txt`; never load code from a CDN in the plugin.
- Browser tests: `tools/e2e/brushes.js`, `2d-polish.js`, `tools/e2e/3d.js`, `tools/e2e/3d-shape.js`, `3d-relief.js`, `sets-camera.js`, `lite.js`, `effects.js`, `cleanse.js`, `brush-wheel.js`, `touchpad.js`, `turn.js`, `tools/e2e/draw-3d.js` (3D needs WebGL; it stops, never fakes a pass, without it), `studio.js`, `scope.js`, `narrow-and-pressure.js`, `tablet-phone.js` (iPad and iPhone profiles; touch, pencil and the phone layout).
- Record every change in `CHANGELOG.md` (Improved / Added / Removed), in the same push.
- Development tools (server start, browser tests, test-page build) are described in `tools/README.md`. Plans live in `docs/`; `docs/ROADMAP.md` lists them in order with their status. Next, in order: PLAN-release-to-main.md (0.7.0, pull request open), 0.8.0 (PLAN-2d-polish-and-3d-relief.md, built; ships after 0.7.0 merges), PLAN-sets-and-camera.md (0.9.0, built), PLAN-lite-interface.md (0.10.0, built), PLAN-effects-brushes.md (0.11.0, built; moved ahead of tablet and phone), PLAN-cleanse-and-brush-wheel.md and PLAN-touchpad-mode.md (0.12.0, built), PLAN-turn.md (0.13.0, built), then PLAN-mobile-tablet.md (1.0, rewritten on the Lite layout, built), then PLAN-draw-in-3d.md (1.1, built), then PLAN-3d-print-glow-grain.md (try it, 1.1.1 export sizes, the release, then 1.2; proposed). Everything not yet built, in order, with all open decisions: `docs/PLAN-whats-left.md`. The other browser tests set `drampt.layout` to `full` (they click Full-layout buttons); `lite.js`, `effects.js`, `cleanse.js`, `brush-wheel.js`, `touchpad.js`, `turn.js` and `tablet-phone.js` cover Lite. Each version ships as its own pull request into `main`.
