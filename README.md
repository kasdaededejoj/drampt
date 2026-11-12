# drampt

Sketch beside the chat in Claude Code and send drawings to Claude as visual reference. No Photoshop, no exporting.

`/drampt` opens a sketchpad in Claude's built-in browser. Draw with a mouse, trackpad or stylus, pick a pen weight (fine, medium or bold), undo or clear, add an optional one-line note, then press **Send**. The sketch is saved to `drampt-sketches/` in your project as a PNG and an SVG, and goes straight into the conversation with your note. Claude opens the PNG and sees what you drew.

Plain black line on white. No colour or layers in v1.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install drampt --marketplace kasdaededejoj/drampt
```

Answer `y` to add the marketplace, then pick a scope (user scope makes it available everywhere).

From a shell:

```bash
claude plugin install drampt --marketplace kasdaededejoj/drampt
```

In the Claude desktop app, where `/plugin` does not run: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `kasdaededejoj/drampt`, then **Add plugin**. A plugin installed from a terminal at user scope also loads in the desktop app's Code tab.

### Requirements

- Python 3 on your PATH (`python3`, `python` or `py`). It runs the small local server that receives your sketches. macOS with the Xcode command line tools, most Linux systems, and Windows with Python from python.org all have it.

## Use

1. Type `/drampt`. A small drampt pane opens beside the chat, and Claude opens the sketchpad in the built-in browser. If your setup has no built-in browser, click **Open the sketchpad** in the pane to open it in your own browser.
2. Draw. **Fine / Medium / Bold** set the pen weight. **Undo** (Ctrl/Cmd+Z) removes the last stroke, and also brings back a sheet you just cleared.
3. Type a note if you want one, then press **Send** (or Enter in the note).
4. The sketch appears in the conversation as `[drampt sketch] drampt-sketches/sketch-….png` with your note, and Claude looks at it. On desktop the pane shows a preview of the last sketch you sent.

Add `drampt-sketches/` to your project's `.gitignore` if you don't want sketches committed.

## What it does on your machine

Mods run unsandboxed, so here is the whole list. All the code is in [`plugins/drampt/`](plugins/drampt) and is short enough to read in a few minutes.

- **`hooks/register.tsx`**: adds the `/drampt` command and the pane. It starts `sketchpad/server.py` with your Python, reads the SVG files that script saved so the pane can preview them, and submits one message to the conversation per sketch. It reads no other files and makes no network requests.
- **`sketchpad/server.py`**: Python standard library only. It listens on `127.0.0.1` (your computer only, never the network), serves the sketch page, and writes the PNG and SVG you send into `./drampt-sketches/`. It only accepts sketches from its own page: other websites open in your browser cannot post to it. It stops when the Claude Code session ends.
- **`sketchpad/index.html`**: the drawing page. No external scripts, fonts or trackers.

## Why a browser page and not a panel

Claude Code mod panes can receive pointer input, but only in whole text-cell steps (roughly 8×16 pixels), which is far too coarse for a drawn line. A browser canvas gives full pixel and stylus precision, so drampt draws there and hands the result back to the chat.

## Develop

```bash
claude --plugin-dir ./plugins/drampt
```

```bash
claude plugin validate ./plugins/drampt
```

```bash
claude plugin test ./plugins/drampt
```

## Licence

MIT
