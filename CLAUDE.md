# Working on drampt

- After every change to the drawing studio's UI (`plugins/drampt/sketchpad/`), show the owner the new UI: take screenshots of the changed screens in a real browser (Playwright, deviceScaleFactor 2) and send them, before or with the summary. This is a standing request from the owner.
- Edit the plugin in `plugins/drampt/`; run `claude plugin validate ./plugins/drampt` and `claude plugin test ./plugins/drampt` before committing.
- Keep the server (`sketchpad/server.py`) small and its file list fixed: it is the part that touches the user's machine.
- Libraries are vendored in `sketchpad/vendor/`, pinned, with licences in `LICENSES.txt`; never load code from a CDN in the plugin.
- Browser tests: `tools/e2e/brushes.js`, `tools/e2e/3d.js`, `tools/e2e/3d-shape.js` (3D needs WebGL; it stops, never fakes a pass, without it), `studio.js`, `scope.js`, `narrow-and-pressure.js`.
- Development tools (server start, browser tests, test-page build) are described in `tools/README.md`. Open plans live in `docs/`; done: PLAN-brushes-erasers-transform.md (0.5.0), PLAN-3d-editor.md (0.6.0), PLAN-3d-shape-editing.md (0.7.0); proposed, awaiting the owner's approval: PLAN-2d-polish-and-3d-relief.md (0.8.0), then PLAN-mobile-tablet.md (0.9.0).
