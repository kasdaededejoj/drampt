import { expect, mock, test } from 'claude-code/testing'

const PANE = {
  plugin: 'drampt',
  component: 'Pane',
  requestId: 'drampt',
  props: {
    title: 'drampt',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

const SAVED = {
  png: 'drampt-sketches/sketch-1.png',
  svg: 'drampt-sketches/sketch-1.svg',
  note: 'A-line coat',
}

const SAVED_VIDEO = {
  png: 'drampt-sketches/sketch-3.png',
  svg: 'drampt-sketches/sketch-3.svg',
  video: 'drampt-sketches/sketch-3.mp4',
  note: 'Turntable',
}

const SAVED_3D = {
  png: 'drampt-sketches/sketch-2.png',
  svg: 'drampt-sketches/sketch-2.svg',
  glb: 'drampt-sketches/sketch-2.glb',
  note: 'Dress form',
}

test('/drampt starts the sketchpad, and a sent sketch reaches the conversation', async ($, on) => {
  const submitted: string[] = []
  const started: string[][] = []
  on('command.register', () => ({ value: { command: 'drampt' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.toast', () => ({ value: undefined }))
  const clock = mock.clock(on)
  on('fs.read', () => ({ value: '<svg xmlns="http://www.w3.org/2000/svg"></svg>' }))
  on('prompt.submit', (_, e) => {
    submitted.push(e.text)
    return { text: e.text }
  })
  // Stands for the Python server: python3 is "missing", python starts.
  on('process.spawn', async function* (_, e) {
    started.push([...e.argv])
    if (e.argv[0] === 'python3') throw new Error('not found')
    yield { stream: 'stdout' as const, text: 'READY http://127.0.0.1:47717/\n' }
    yield { stream: 'stdout' as const, text: `SAVED ${JSON.stringify(SAVED)}\n` }
    yield { stream: 'stdout' as const, text: `SAVED ${JSON.stringify(SAVED_VIDEO)}\n` }
    yield { stream: 'stdout' as const, text: `SAVED ${JSON.stringify(SAVED_3D)}\n` }
    return { value: { code: 0, signal: null } }
  })

  await $.session.start({ cwd: '/project', surface: 'desktop', isInteractive: true })
  const ran = await $.command.run({ command: 'drampt' })
  await clock.advance(1) // the deferred prompts go out

  expect(started.map(argv => argv[0])).toEqual(['python3', 'python'])
  expect(JSON.stringify(ran)).toContain('http://127.0.0.1:47717/')
  expect(submitted.some(text => text.includes('preview_start'))).toBe(true)
  const sketch = submitted.find(text => text.startsWith('[drampt sketch]'))
  expect(sketch).toContain('drampt-sketches/sketch-1.png')
  expect(sketch).toContain('Note: A-line coat')
  expect(sketch).not.toContain('3D model')
  const model = submitted.find(text => text.includes('sketch-2.png'))
  expect(model).toContain('3D model (glTF binary): drampt-sketches/sketch-2.glb')
  const video = submitted.find(text => text.includes('sketch-3.png'))
  expect(video).toContain('Video: drampt-sketches/sketch-3.mp4')

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /Dress form/ }))?.text).toBe('Dress form')
    await ui.unmount()
  }
})

test('without Python the pane says what is missing', async ($, on) => {
  on('command.register', () => ({ value: { command: 'drampt' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('process.spawn', async function* () {
    throw new Error('not found')
  })

  await $.session.start({ cwd: '/project', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'drampt' })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /Python 3/ }))?.text).toContain('needs Python 3')
  await ui.unmount()
})
