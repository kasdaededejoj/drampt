# Working on drampt

- After every change to the drawing studio's UI (`plugins/drampt/sketchpad/`), show the owner the new UI: take screenshots of the changed screens in a real browser (Playwright, deviceScaleFactor 2) and send them, before or with the summary. This is a standing request from the owner.
- Edit the plugin in `plugins/drampt/`; run `claude plugin validate ./plugins/drampt` and `claude plugin test ./plugins/drampt` before committing.
- Keep the server (`sketchpad/server.py`) small and its file list fixed: it is the part that touches the user's machine.
- Libraries are vendored in `sketchpad/vendor/`, pinned, with licences in `LICENSES.txt`; never load code from a CDN in the plugin.
- Development tools (server start, browser tests, test-page build) are described in `tools/README.md`. Open plans live in `docs/`; run them in order: PLAN-brushes-erasers-transform.md, then PLAN-3d-editor.md.
