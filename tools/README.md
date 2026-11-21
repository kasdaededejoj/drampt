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

Build the one-file test page (the artifact) from the plugin's sketchpad:

```bash
python3 -I tools/build-test-page.py plugins/drampt/sketchpad out/drampt-sketchpad.html
```
