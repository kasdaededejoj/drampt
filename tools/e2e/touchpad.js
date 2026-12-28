// 0.12.0 Touchpad mode: Ctrl/Cmd+B (or N); the current brush draws with no button held; Enter or
// a click switches drawing and erasing; ↶ ↷ buttons; one stroke per run; the settle start and the trimmed dash; pans
// split strokes; Steady; erasing; typing; Lite stepping back. Pressure feel and remembered
// brushes are here too (they're about the pen and the hand as well).
// Usage: node tools/e2e/touchpad.js <out folder>   (drampt server running on 47717)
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
  const toPage = (x, y) => p.evaluate(([x, y]) => { const r = document.getElementById('stage').getBoundingClientRect(), v = paper.view.projectToView(new paper.Point(x, y)); return [r.x + v.x, r.y + v.y] }, [x, y])
  const count = () => p.evaluate(() => drampt.layer().children.length)
  // a hand on a touchpad: one event every 16 ms, at drawing pace
  const glide = async (pts, ms = 16) => { for (const [x, y] of pts) { const [a, c] = await toPage(x, y); await p.mouse.move(a, c); await sleep(ms) } }
  const wave = (x, y, n = 30, step = 10, amp = 40) => Array.from({ length: n }, (_, i) => [x + i * step, y + Math.sin(i / 4) * amp])

  // ---- on, drawing, freezing
  await p.keyboard.press('b'); await p.evaluate(() => { drampt.state.presets.round.size = 10; drampt.state.color = '#1f2f6b' })
  const prevented = await p.evaluate(() => { const ev = new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true, cancelable: true }); document.dispatchEvent(ev); return ev.defaultPrevented })
  check('Ctrl+B turns Touchpad mode on (the browser\'s own Ctrl+B is held back)', prevented && await p.evaluate(() => drampt.state.tool) === 'hover' && (await p.textContent('#opt-ink')).includes('Touchpad'))
  check('…the canvas edge glows while it\'s on', await p.evaluate(() => document.body.classList.contains('touchpad')))
  let n = await count()
  await glide([[400, 300]]); await sleep(200)           // arrive and settle
  await glide(wave(400, 300))
  check('moving over the canvas, no button held, draws with the current brush', (await count()) === n + 1)
  await shot('touchpad-1-drawing')
  await p.keyboard.press('Enter'); await sleep(50)
  check('Enter freezes: the chip says frozen', (await p.textContent('#opt-ink')).includes('frozen'))
  n = await count()
  await glide(wave(400, 600))
  check('…and frozen, moving draws nothing', (await count()) === n)
  await shot('touchpad-2-frozen')
  await p.keyboard.press('Enter'); await glide(wave(400, 600))
  check('Enter again resumes, into a new stroke', (await count()) === n + 1)
  await p.keyboard.press('Enter')                                  // (frozen: move to empty space without drawing)
  const [cx, cy] = await toPage(1000, 1400); await p.mouse.move(cx, cy, { steps: 4 }); await p.mouse.click(cx, cy)
  check('a click switches to erasing (tiki-taka)', (await p.evaluate(() => drampt.state.touchpad.erase)) === true && (await p.textContent('#opt-ink')).includes('erasing'))
  await p.mouse.click(cx, cy)
  check('…and a click again back to drawing', (await p.evaluate(() => drampt.state.touchpad.erase)) === false && (await p.textContent('#opt-ink')).includes('drawing'))
  await p.keyboard.press('Escape')
  check('Esc freezes (and stays in the mode)', (await p.textContent('#opt-ink')).includes('frozen') && await p.evaluate(() => drampt.state.tool) === 'hover')
  n = await count()
  await p.keyboard.press('Control+z'); await sleep(100)
  check('one undo takes back one run', (await count()) === n - 1)
  await p.click('#opt-tp-redo'); await sleep(100)
  check('the ↷ Redo button in the bar puts it back', (await count()) === n)
  await p.click('#opt-tp-undo'); await sleep(100)
  check('the ↶ Undo button in the bar takes it back', (await count()) === n - 1)
  await p.click('#opt-tp-redo'); await sleep(100)
  await p.keyboard.press('Enter')

  // ---- the settle start, the dash out, pans
  const [ox, oy] = await toPage(-200, 900)                // off the sheet, still on the canvas
  n = await count()
  await p.mouse.move(5, 450)                              // leave the canvas (over the tools)
  await p.evaluate(() => document.getElementById('stage').dispatchEvent(new PointerEvent('pointerleave')))
  // a quick pass across the canvas, as on the way to a toolbar
  for (let i = 0; i <= 12; i++) { const [x, y] = await toPage(100 + i * 90, 1200); await p.mouse.move(x, y); await sleep(8) }
  check('a quick pass across the canvas draws nothing (the ink waits for the cursor to settle)', (await count()) === n)
  await sleep(200); await glide(wave(300, 1300))
  check('…settling, the ink starts', (await count()) === n + 1)
  const len = () => p.evaluate(() => Math.round(drampt.layer().lastChild.bounds.right))
  // a fast dash to the edge, then off the canvas: the dash is dropped
  for (let i = 1; i <= 8; i++) { const [x, y] = await toPage(590 + i * 120, 1300); await p.mouse.move(x, y); await sleep(4) }
  await p.evaluate(() => document.getElementById('stage').dispatchEvent(new PointerEvent('pointerleave')))
  await sleep(50)
  check('the fast dash off the canvas is trimmed from the stroke\'s end', (await len()) < 700, `right edge ${await len()}`)
  await p.mouse.move(cx, cy); await sleep(200); await glide(wave(300, 1450, 10))
  n = await count()
  await p.mouse.wheel(0, 240); await sleep(80)            // a two-finger scroll mid-stroke
  await glide(wave(500, 1450, 10))
  check('a two-finger scroll mid-stroke splits the stroke (no line across the pan)', (await count()) === n + 1)
  await p.mouse.wheel(0, -240); await p.keyboard.press('Enter')

  // ---- Steady
  const turns = () => p.evaluate(() => { const g = drampt.layer().lastChild, sp = g.data.spine; return sp ? sp.segs.length : -1 })
  const jitter = (x, y) => Array.from({ length: 50 }, (_, i) => [x + i * 8, y + (i % 2 ? 7 : -7)])
  await p.evaluate(() => { drampt.state.touchpad.steady = 0 })
  await p.keyboard.press('Enter'); await glide([[200, 300]]); await sleep(200); await glide(jitter(200, 300)); await p.keyboard.press('Enter')
  const rough = await turns()
  await p.evaluate(() => { drampt.state.touchpad.steady = 24 })
  await p.keyboard.press('Enter'); await glide([[200, 380]]); await sleep(200); await glide(jitter(200, 380)); await p.keyboard.press('Enter')
  const smooth = await turns()
  check('Steady smooths a wobbly hand: fewer turns than with Steady off', smooth > 0 && smooth < rough, `${rough} → ${smooth} core points`)

  // ---- erasing, leaving, typing
  await p.keyboard.press('e')
  check('E switches the mode to erasing', await p.evaluate(() => drampt.state.touchpad.erase) && (await p.textContent('#opt-ink')).includes('erasing'))
  const area0 = await p.evaluate(() => drampt.layer().children.reduce((a, c) => a + Math.abs(c.area || 0), 0))
  await p.keyboard.press('Enter'); await glide([[420, 330]]); await sleep(200)
  await glide(Array.from({ length: 30 }, (_, i) => [420 + (i % 2) * 6, 250 + i * 6]))
  await p.keyboard.press('Enter'); await sleep(100)
  const area1 = await p.evaluate(() => drampt.layer().children.reduce((a, c) => a + Math.abs(c.area || 0), 0))
  check('…and hovering erases', area1 < area0 - 50, `${Math.round(area0)} → ${Math.round(area1)}`)
  await p.keyboard.press('b')
  await p.click('#note'); await p.keyboard.press('Control+b'); await p.keyboard.press('Enter')
  check('typing in the note: Ctrl+B and Enter are left to the note', await p.evaluate(() => drampt.state.tool) === 'hover')
  await p.keyboard.press('Escape')
  await p.keyboard.press('Control+b')
  check('Ctrl+B again turns it off, back to the Brush', await p.evaluate(() => drampt.state.tool) === 'brush' && !(await p.evaluate(() => document.body.classList.contains('touchpad'))))

  // ---- Lite steps back while the ink flows
  await p.keyboard.press('Control+b'); await glide([[300, 1500]]); await sleep(200)
  await glide(wave(300, 1500, 8))
  const back = await p.evaluate(() => [document.body.classList.contains('drawing'), Number(getComputedStyle(document.getElementById('tools')).opacity)])
  await p.keyboard.press('Enter'); await sleep(300)
  check('Lite: the tools step back while the ink flows, and return when it freezes', back[0] && back[1] < 0.5 && !(await p.evaluate(() => document.body.classList.contains('drawing'))), JSON.stringify(back))
  await p.keyboard.press('Control+b')

  // ---- Pressure feel (a stylus) and brushes remembered
  const penStroke = (y, pressure) => p.evaluate(([y, pressure]) => {
    const st = document.getElementById('stage'), r = st.getBoundingClientRect()
    const ev = (type, i) => new PointerEvent(type, { pointerId: 9, pointerType: 'pen', isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: r.left + 300 + i * 4, clientY: r.top + y, pressure, bubbles: true })
    st.dispatchEvent(ev('pointerdown', 0)); for (let i = 1; i < 60; i++) st.dispatchEvent(ev('pointermove', i)); st.dispatchEvent(ev('pointerup', 60))
    return Math.round(drampt.layer().lastChild.bounds.height * 10) / 10
  }, [y, pressure])
  await p.evaluate(() => { drampt.state.presets.round.size = 30 })
  const widths = {}
  for (const feel of ['soft', 'normal', 'firm']) { await p.evaluate(f => { drampt.state.presets.round.feel = f }, feel); widths[feel] = await penStroke({ soft: 200, normal: 260, firm: 320 }[feel], 0.3) }
  check('Pressure feel: at a light press Soft is widest, then Normal, then Firm', widths.soft > widths.normal && widths.normal > widths.firm, JSON.stringify(widths))
  await p.evaluate(() => { drampt.state.presets.round.feel = 'normal'; drampt.state.presets.round.thin = 80 })
  const thin = await penStroke(380, 0.05)
  check('Thinnest sets the line at the lightest touch', thin > widths.firm, `${thin} px`)
  await p.evaluate(() => { drampt.state.presets.round.thin = 5 })
  check('the Feel controls show once a stylus has been used', await p.isVisible('#opt-feel'))
  await shot('touchpad-3-pressure-feel')
  await p.evaluate(() => { drampt.state.presets.round.size = 17 })
  await p.click('#opt-fx').catch(() => {})
  await p.selectOption('#opt-preset', 'glowpen'); await p.selectOption('#opt-preset', 'round')
  await p.waitForTimeout(500)
  await p.reload(); await p.waitForTimeout(800)
  check('brushes are remembered after a reload (size, the brush, Pressure feel seen)', await p.evaluate(() => drampt.state.presets.round.size === 17 && drampt.state.brush.preset === 'round' && drampt.state.penSeen))
  await p.keyboard.press('b'); await p.click('#opt-reset')
  check('↺ Reset puts the brush back to how it ships', await p.evaluate(() => drampt.state.presets.round.size === 8))

  check('no page errors', errors.length === 0, errors.join(' | '))
  await b.close()
  const failed = checks.filter(c => !c).length
  console.log(`\n${checks.length - failed}/${checks.length} passed`)
  process.exit(failed ? 1 : 0)
})()
