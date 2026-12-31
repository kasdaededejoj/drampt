// 0.12.0 brush wheel: hold Q (or right-click and hold) for a ring of every brush around the
// cursor; move toward one and let go; the middle or Esc changes nothing; a tap leaves it open;
// fixed places; your own brushes (＋ Save brush) on the next page; staying on screen; Touchpad
// mode keeps still while choosing.
// Usage: node tools/e2e/brush-wheel.js <out folder>   (drampt server running on 47717)
const { chromium } = require('playwright')
const out = process.argv[2]
const checks = []
const check = (name, ok, detail = '') => { checks.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`) }
const sleep = ms => new Promise(r => setTimeout(r, ms))

;(async () => {
  const b = await chromium.launch()
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
  const p = await ctx.newPage()
  const errors = []; p.on('pageerror', e => errors.push(e.message))
  await p.goto('http://127.0.0.1:47717/'); await p.waitForTimeout(300)
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('drampt.mode', '2d') }); await p.reload(); await p.waitForTimeout(700)
  const shot = name => p.screenshot({ path: `${out}/${name}.png` })
  const brush = () => p.evaluate(() => drampt.state.brush.preset)
  const C = [720, 460]
  // the direction of the n-th of 12 slices, clockwise from the top
  const toward = (i, r = 130) => { const a = i / 12 * 2 * Math.PI - Math.PI / 2; return [C[0] + r * Math.cos(a), C[1] + r * Math.sin(a)] }

  await p.keyboard.press('b'); await p.evaluate(() => { drampt.state.color = '#c2185b' })
  // a drawing underneath, for the screenshot
  const r = await p.$eval('#stage', el => { const b = el.getBoundingClientRect(); return [b.x, b.y] })
  await p.mouse.move(r[0] + 520, r[1] + 300); await p.mouse.down(); for (let i = 1; i < 30; i++) await p.mouse.move(r[0] + 520 + i * 14, r[1] + 300 + Math.sin(i / 4) * 50); await p.mouse.up()

  // ---- hold Q, move, let go
  await p.mouse.move(...C); await p.keyboard.down('q'); await sleep(80)
  const slices = await p.evaluate(() => [...document.querySelectorAll('#brushWheel .cell')].map(c => c.id.replace('wheel-', '')))
  check('holding Q shows 12 brushes in a ring', slices.length === 12, slices.join(','))
  const drawn = await p.evaluate(() => [...document.querySelectorAll('#brushWheel .cell img')].filter(img => img.naturalWidth > 0).length)
  check('…each with a sample stroke drawn by the brush itself', drawn === 12, `${drawn} samples`)
  const wc = await p.$eval('#brushWheel', el => { const b = el.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })
  check('…centred on the cursor', Math.abs(wc[0] - C[0]) < 2 && Math.abs(wc[1] - C[1]) < 2, JSON.stringify(wc))
  await p.mouse.move(...toward(7), { steps: 5 })            // toward the 8th slice: Neon tube
  check('moving toward a brush lights it', await p.evaluate(() => document.querySelector('#brushWheel .cell.lit')?.id) === 'wheel-neon')
  await shot('wheel-1-open')
  await p.keyboard.up('q'); await sleep(60)
  check('letting go picks it', !(await p.isVisible('#brushWheel')) && (await brush()) === 'neon')

  // ---- the middle, Esc
  await p.mouse.move(...C); await p.keyboard.down('q'); await sleep(60)
  await p.mouse.move(C[0] + 8, C[1] + 6); await p.keyboard.up('q')
  check('letting go in the middle changes nothing', (await brush()) === 'neon' && !(await p.isVisible('#brushWheel')))
  await p.keyboard.down('q'); await p.mouse.move(...toward(1), { steps: 4 }); await p.keyboard.press('Escape'); await p.keyboard.up('q')
  check('Esc closes it and changes nothing', (await brush()) === 'neon' && !(await p.isVisible('#brushWheel')))

  // ---- a tap leaves it open; a click picks
  await p.mouse.move(...C); await p.keyboard.press('q'); await sleep(60)
  check('a quick tap of Q leaves the wheel open', await p.isVisible('#brushWheel'))
  await p.mouse.click(...toward(0))                          // straight up: Fineliner
  check('…then a click picks', (await brush()) === 'fineliner' && !(await p.isVisible('#brushWheel')))

  // ---- the Eraser, fixed places
  await p.mouse.move(...C); await p.keyboard.down('q'); await p.mouse.move(...toward(10), { steps: 4 }); await p.keyboard.up('q')
  check('the Eraser is on the wheel', await p.evaluate(() => drampt.state.tool) === 'eraser')
  const again = []
  for (let k = 0; k < 2; k++) { await p.mouse.move(...C); await p.keyboard.down('q'); await sleep(40); again.push(await p.evaluate(() => [...document.querySelectorAll('#brushWheel .cell')].map(c => c.id).join())); await p.keyboard.press('Escape'); await p.keyboard.up('q') }
  check('each brush keeps its place every time', again[0] === again[1] && again[0] === slices.map(s => 'wheel-' + s).join())

  // ---- right-click and hold
  await p.keyboard.press('b')
  await p.mouse.move(...C); await p.mouse.down({ button: 'right' }); await sleep(60)
  const viaRight = await p.isVisible('#brushWheel')
  await p.mouse.move(...toward(2), { steps: 4 }); await p.mouse.up({ button: 'right' })
  check('right-click and hold opens it; letting go picks', viaRight && (await brush()) === 'marker')
  const size0 = await p.evaluate(() => drampt.state.presets.marker.size)
  await p.mouse.move(...C); await p.keyboard.down('Alt'); await p.mouse.down({ button: 'right' }); await p.mouse.move(C[0] + 120, C[1], { steps: 6 }); await p.mouse.up({ button: 'right' }); await p.keyboard.up('Alt')
  check('Alt + right-drag → still changes the brush size (no wheel)', (await p.evaluate(() => drampt.state.presets.marker.size)) > size0)

  // ---- near the window's edge
  await p.mouse.move(1430, 880); await p.keyboard.down('q'); await sleep(60)
  const edge = await p.$eval('#brushWheel', el => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom] })
  check('near the window\'s edge the ring stays whole on screen', edge[0] >= 0 && edge[1] >= 0 && edge[2] <= 1440 && edge[3] <= 900, JSON.stringify(edge))
  await p.keyboard.press('Escape'); await p.keyboard.up('q')

  // ---- your own brushes: ＋ Save brush, the next page
  for (const name of ['Cuff seam', 'Logo glow', 'Ink wash']) {
    await p.click('#opt-save-brush'); await p.fill('#opt-brush-name', name); await p.press('#opt-brush-name', 'Enter'); await sleep(60)
  }
  check('＋ Save brush adds yours to the Brush menu under Yours', await p.evaluate(() => [...document.querySelectorAll('#opt-preset optgroup[label="Yours"] option')].map(o => o.textContent).join()) === 'Cuff seam,Logo glow,Ink wash')
  await p.selectOption('#opt-preset', 'round')          // (the wheel opens on the page of the brush in hand)
  await p.mouse.move(...C); await p.keyboard.down('q'); await sleep(60)
  const page1 = await p.textContent('#brushWheel .mid')
  await p.mouse.wheel(0, 120); await sleep(60)
  const page2 = await p.evaluate(() => [...document.querySelectorAll('#brushWheel .cell .label')].map(l => l.textContent).join())
  check('with more than 12 brushes, scrolling turns to your brushes', /1 \/ 2/.test(page1) && page2 === 'Cuff seam,Logo glow,Ink wash', page2)
  await shot('wheel-2-your-brushes')
  await p.mouse.move(...[C[0] + 120, C[1] + 60], { steps: 4 }); await p.keyboard.up('q')
  check('…and picking one works', (await brush()).startsWith('mine-'))
  await p.reload(); await p.waitForTimeout(700)
  check('your brushes are still there after a reload', await p.evaluate(() => Object.values(drampt.state.presets).filter(v => v.mine).length) === 3)

  // ---- Touchpad mode keeps still while choosing
  await p.keyboard.press('b'); await p.selectOption('#opt-preset', 'round')
  await p.evaluate(() => { drampt.state.touchpad.start = 'instant'; drampt.state.touchpad.steady = 0 })
  await p.keyboard.press('Control+b')
  await p.mouse.move(...C); await sleep(50)
  const n = await p.evaluate(() => drampt.layer().children.length)
  await p.keyboard.down('q'); await p.mouse.move(...toward(4), { steps: 8 }); await p.keyboard.up('q'); await sleep(60)
  check('in Touchpad mode, choosing a brush draws nothing, and the mode stays on', await p.evaluate(() => drampt.layer().children.length) === n && await p.evaluate(() => drampt.state.tool) === 'hover' && (await brush()) === 'glowpen')
  await p.keyboard.press('Control+b')

  check('no page errors', errors.length === 0, errors.join(' | '))
  await b.close()
  const failed = checks.filter(c => !c).length
  console.log(`\n${checks.length - failed}/${checks.length} passed`)
  process.exit(failed ? 1 : 0)
})()
