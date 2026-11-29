// drampt: sketch beside the chat.
//
// /drampt starts a small local server (sketchpad/server.py, Python standard
// library, 127.0.0.1 only), opens a pane beside the chat, and asks Claude to
// open the sketchpad page in the built-in browser. When you press Send, the
// server saves the sketch to ./drampt-sketches/ and tells this module, which
// sends it into the conversation with your note.
//
// What this mod does on your machine: runs that one Python script, reads the
// SVG files it saved (for the pane's preview), and submits a prompt per sketch.
// Nothing leaves your computer except through the conversation itself.

import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Sketch } from '../types'

const PANE = 'drampt'
const url = atom({ plugin: 'drampt', key: 'url' } as const, '')
const status = atom({ plugin: 'drampt', key: 'status' } as const, '')
const last = atom({ plugin: 'drampt', key: 'last' } as const, null, { shape: 'sketch-2' })

// Python's name differs by platform; the first that starts and says READY wins.
const PYTHONS = ['python3', 'python', 'py']

// The server's address while it runs. A module variable on purpose: a reload
// of this module also stops the server, so both start over together.
let starting: Promise<string | undefined> | undefined

function startServer($: EngineInterface): Promise<string | undefined> {
  starting ??= (async () => {
    for (const python of PYTHONS) {
      const address = await runServer($, python)
      if (address) return address
    }
    await update($, status, () =>
      'Could not start the sketchpad: drampt needs Python 3 (python3, python or py) on your PATH.')
    starting = undefined
    return undefined
  })()
  return starting
}

// Starts the server with one Python and resolves its address, or undefined if
// it never got going. The read loop keeps running for the server's life.
function runServer($: EngineInterface, python: string): Promise<string | undefined> {
  return new Promise(resolve => {
    void (async () => {
      let pending = ''
      let isReady = false
      try {
        const script = `${$.plugin.root}/sketchpad/server.py`
        for await (const chunk of $.process.spawn({ argv: [python, '-u', script] })) {
          if (chunk.stream !== 'stdout') continue
          pending += chunk.text
          let end: number
          while ((end = pending.indexOf('\n')) >= 0) {
            const line = pending.slice(0, end).trim()
            pending = pending.slice(end + 1)
            if (line.startsWith('READY ')) {
              isReady = true
              const address = line.slice('READY '.length)
              await update($, url, () => address)
              await update($, status, () => '')
              resolve(address)
            } else if (line.startsWith('SAVED ')) {
              await deliver($, JSON.parse(line.slice('SAVED '.length)) as Sketch)
            }
          }
        }
      } catch {
        // This Python is missing or could not start: the caller tries the next.
      }
      if (isReady) {
        // The server stopped after running: let the next /drampt start it again.
        starting = undefined
        await update($, url, () => '')
        await update($, status, () => 'The sketchpad stopped. Run /drampt to start it again.')
      }
      resolve(undefined)
    })().catch(() => resolve(undefined))
  })
}

// A sketch arrived: show it in the pane and put it in the conversation.
async function deliver($: EngineInterface, sketch: Sketch) {
  await update($, last, () => sketch)
  $.ui.toast('Sketch sent to Claude')
  const lines = [
    `[drampt sketch] ${sketch.png}`,
    sketch.note ? `Note: ${sketch.note}` : '',
    `(Open the PNG with Read to see it. The same drawing as SVG: ${sketch.svg})`,
    sketch.glb ? `3D model (glTF binary): ${sketch.glb}` : '',
    sketch.video ? `Video: ${sketch.video} (the PNG is its first frame)` : '',
  ]
  $.clock.after(0, () => {
    void $.prompt.submit({ text: lines.filter(Boolean).join('\n'), asUser: true }).catch(() => {})
  })
}

// Asks Claude to show the page in the built-in browser. Sent from a timer: a
// prompt submitted from inside the /drampt command would wait on that command.
function askToOpen($: EngineInterface, address: string) {
  const text =
    `Open the drampt sketchpad at ${address} in the built-in browser ` +
    `(preview_start with that url) so I can draw. If there is no built-in browser, ` +
    `tell me to open the link myself. Then just say it is open: sketches arrive here ` +
    `on their own when I press Send.`
  $.clock.after(0, () => {
    void $.prompt.submit({ text }).catch(() => {})
  })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'drampt',
      description: 'Open the drampt sketchpad: draw, add a note, Send it to Claude',
    })
    return next(e)
  })

  on('command.run', { command: 'drampt' }, async $ => {
    void $.ui.open({ id: PANE, title: 'drampt' })
    await update($, status, () => 'Starting the sketchpad…')
    const address = await startServer($)
    if (!address) return { text: await read($, status) }
    askToOpen($, address)
    return { text: `drampt sketchpad: ${address}` }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Link } = $.ui.resolve(e)
    const address = await read($, url)
    const message = await read($, status)
    const sketch = await read($, last)

    // On desktop, preview the last sketch from its SVG.
    let preview = null
    if (sketch && e.surface === 'desktop') {
      const { Svg } = $.ui.resolve(e)
      const source = await $.fs.read(sketch.svg).catch(() => '')
      if (source && source.length <= 131072) {
        preview = <Svg source={source} alt={sketch.note || 'Your last sketch'} />
      }
    }

    return (
      <Box flexDirection="column" gap={1}>
        {message !== '' && <Text dimColor>{message}</Text>}
        {address !== '' && (
          <Box flexDirection="column">
            <Link href={address} label="Open the sketchpad" />
            <Button
              key="open"
              label="Open in Claude's browser"
              onPress={() => askToOpen($, address)}
            />
          </Box>
        )}
        {sketch && (
          <Box flexDirection="column">
            <Text bold>Last sent</Text>
            {preview}
            {sketch.note !== '' && <Text>{sketch.note}</Text>}
            <Text dimColor>{sketch.png}</Text>
          </Box>
        )}
        {address === '' && message === '' && !sketch && (
          <Text dimColor>Run /drampt to start sketching.</Text>
        )}
      </Box>
    )
  })
}
