# Development tools

Start the drampt server from a scratch folder (it saves sketches into the folder it runs in):

```bash
python3 -u plugins/drampt/sketchpad/server.py
```

Browser tests (Playwright; each takes an output folder for screenshots):

```bash
node tools/e2e/studio.js /path/to/out
```

```bash
node tools/e2e/scope.js /path/to/out
```

```bash
node tools/e2e/narrow-and-pressure.js /path/to/out
```

```bash
node tools/e2e/brushes.js /path/to/out
```

```bash
node tools/e2e/3d.js /path/to/out
```

```bash
node tools/e2e/3d-shape.js /path/to/out
```

```bash
node tools/e2e/2d-polish.js /path/to/out
```

```bash
node tools/e2e/3d-relief.js /path/to/out
```

```bash
node tools/e2e/effects.js /path/to/out
```

```bash
node tools/e2e/cleanse.js /path/to/out
```

```bash
node tools/e2e/brush-wheel.js /path/to/out
```

```bash
node tools/e2e/touchpad.js /path/to/out
```

```bash
node tools/e2e/turn.js /path/to/out
```

```bash
node tools/e2e/sets-camera.js /path/to/out
```

```bash
node tools/e2e/draw-3d.js /path/to/out
```

```bash
node tools/e2e/3d-print.js /path/to/out
```

```bash
node tools/e2e/3d-select.js /path/to/out
```

```bash
node tools/e2e/history-select.js /path/to/out
```

```bash
node tools/e2e/sym-3d.js /path/to/out
```

```bash
node tools/e2e/sym-2d.js /path/to/out
```

```bash
node tools/e2e/ink-3d.js /path/to/out
```

```bash
node tools/e2e/extend.js /path/to/out
```

```bash
node tools/e2e/bucket.js /path/to/out
```

```bash
node tools/e2e/lite.js /path/to/out
```

The other tests switch the page to the Full layout first (they click its buttons); `lite.js` covers the Lite layout, which is the default.

Run the tests from the folder the server saves into (the 3D test checks the saved `.glb`).

Build the one-file test page (the artifact) from the plugin's sketchpad. Standard library only: it links three.js into the page itself, with no bundler download:

```bash
python3 -I tools/build-test-page.py plugins/drampt/sketchpad out/drampt-sketchpad.html
```
