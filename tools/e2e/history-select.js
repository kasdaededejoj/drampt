// 1.1.5: Select all (Ctrl/Cmd+A), Delete after Select all as a Cleanse, Shift+C Cleanse, and the
// History dial (Ctrl/Cmd + right-drag in a circle: anticlockwise undoes, clockwise redoes; Esc
// goes back), in 2D and 3D. 3D needs WebGL: without it that part stops and says so.
// Usage: node tools/e2e/history-select.js <out folder>   (drampt server running on 47717)
const { chromium } = require('playwright')
const out = process.argv[2]
const checks = []
const check = (name, ok, detail = '') => { checks.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`) }
const sleep = ms => new Promise(r => setTimeout(r, ms))

;(async () => {
  const b = await chromium.launch()
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
  await ctx.addInitScript(() => { try { localStorage.setItem('drampt.layout', 'full') } catch (_) { /* fine */ } })
  const p = await ctx.newPage()
  const errors = []; p.on('pageerror', e => errors.push(e.message))
  await p.goto('http://127.0.0.1:47717/'); await p.waitForTimeout(300)
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('drampt.layout', 'full'); localStorage.setItem('drampt.mode', '2d') }); await p.reload(); await p.waitForTimeout(700)
  const shot = name => p.screenshot({ path: `${out}/${name}.png` })
  const r = await p.$eval('#stage', el => { const b = el.getBoundingClientRect(); return [b.x, b.y, b.width, b.height] })
  const stroke = async (x, y) => { await p.mouse.move(r[0] + x, r[1] + y); await p.mouse.down(); for (let i = 1; i < 20; i++) await p.mouse.move(r[0] + x + i * 12, r[1] + y + Math.sin(i / 3) * 30); await p.mouse.up() }
  const items = () => p.evaluate(() => drampt.allItems())
  // A circle round (cx, cy), `turns` of a turn (negative: anticlockwise on screen), with Ctrl and the right button.
  async function wind(cx, cy, turns, { keep = true, esc = false } = {}) {
    const R = 70, n = Math.max(8, Math.round(Math.abs(turns) * 48))
    await p.keyboard.down('Control')
    await p.mouse.move(cx, cy); await p.mouse.down({ button: 'right' })
    for (let i = 0; i <= n; i++) {
      const a = -Math.PI / 2 + Math.sign(turns) * (i / n) * Math.abs(turns) * 2 * Math.PI
      await p.mouse.move(cx + Math.cos(a) * R, cy + Math.sin(a) * R)
    }
    const ring = await p.evaluate(() => { const d = document.getElementById('historyDial'); return d && { n: d.querySelector('b').textContent, label: d.querySelector('span').textContent } })
    if (esc) await p.keyboard.press('Escape')
    if (keep) await p.mouse.up({ button: 'right' })
    await p.keyboard.up('Control')
    await sleep(150)
    return ring
  }

  // ======== 2D ========
  await p.keyboard.press('b')
  for (let i = 0; i < 5; i++) await stroke(420, 160 + i * 80)
  check('five strokes drawn', (await items()) === 5)

  // Select all
  await p.keyboard.press('Control+a'); await sleep(100)
  check('Ctrl+A picks everything, with Move', (await p.evaluate(() => drampt.selectionCount())) === 5 && (await p.evaluate(() => drampt.state.tool)) === 'move')
  await shot('hs-1-select-all-2d')
  // Delete after Select all: a Cleanse (the sweep)
  await p.keyboard.press('Delete'); await sleep(150)
  const sweeping = await p.evaluate(() => drampt.project.layers.find(l => l.name === '__overlay').children.length > 0)
  await sleep(600)
  check('Delete after Select all is a Cleanse: the sweep, then a clean sheet', sweeping && (await items()) === 0, await p.textContent('#toast'))
  await p.keyboard.press('Control+z'); await sleep(200)
  check('…one undo brings it all back', (await items()) === 5)
  // Delete with only some picked: an ordinary delete
  await p.keyboard.press('v'); await p.evaluate(() => drampt.select([drampt.layer().children[0]])); await sleep(80)
  const one = await p.evaluate(() => drampt.selectionCount())
  await p.keyboard.press('Delete'); await sleep(100)
  check('Delete with one stroke picked deletes just it, at once', one === 1 && (await items()) === 4)
  // Shift+C
  await p.keyboard.press('Shift+C'); await sleep(750)
  check('Shift+C is Cleanse', (await items()) === 0)
  await p.keyboard.press('Control+z'); await sleep(200)
  check('…and undoes in one step', (await items()) === 4)
  // one more stroke, so nothing is left to redo. The history, newest first: 5 (the new stroke),
  // 4 (after the delete), 5, 4, 3, 2, 1, 0 (the empty sheet)
  await p.keyboard.press('b'); await stroke(700, 600); await sleep(100)
  const h0 = await items()
  const C = [r[0] + r[2] / 2, r[1] + r[3] / 2]
  // anticlockwise half a turn: 4 steps back
  let ring = await wind(C[0], C[1], -0.55, { keep: false })
  const mid = await items()
  await shot('hs-2-history-dial-2d')
  await p.mouse.up({ button: 'right' }); await p.keyboard.up('Control'); await sleep(150)
  check('the History dial: half a turn anticlockwise undoes 4 steps, live', h0 === 5 && mid === 3 && ring && ring.n === '\u22124', JSON.stringify({ h0, mid, ring }))
  check('…its ring shows the count and what it does', ring && /Undo 4/.test(ring.label))
  ring = await wind(C[0], C[1], 0.3)
  check('a quarter turn clockwise redoes 2', (await items()) === 5 && ring?.n === '+2', JSON.stringify(ring))
  ring = await wind(C[0], C[1], -0.75, { esc: true })
  check('Esc while winding goes back to where you started', (await items()) === 5, JSON.stringify(ring))
  ring = await wind(C[0], C[1], -3)
  check('winding past the start stops at the start of the history', (await items()) <= 1 && /start of the history/.test(ring?.label || ''), JSON.stringify(ring))
  ring = await wind(C[0], C[1], 3)
  check('…and winding forward past the end stops at the end', (await items()) === 5 && /Nothing more to redo/.test(ring?.label || ''), JSON.stringify(ring))
  check('the brush wheel did not open', !(await p.$('#brushWheel')))
  check('no ring left behind', !(await p.$('#historyDial')))

  // ======== 3D ========
  await p.click('#mode3d'); await p.waitForTimeout(900)
  if (!await p.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))) { console.log('STOP  no WebGL for the 3D part') }
  else {
    await p.evaluate(() => { localStorage.removeItem('drampt.scene.v1'); for (const t of ['box', 'sphere', 'cylinder']) drampt3d.addPrimitive(t); drampt3d.addLight('point'); drampt3d.frame() })
    await sleep(300)
    const pieces = () => p.evaluate(() => drampt3d.descs().filter(d => !['light', 'camera', 'folder'].includes(d.type)).length)
    const n0 = await pieces()
    await p.keyboard.press('Control+a'); await sleep(100)
    const sel = await p.evaluate(() => drampt3d.selected().map(id => drampt3d.descs().find(d => d.id === id).type))
    check('3D: Ctrl+A selects every piece, not the light', sel.length === n0 && !sel.includes('light'), JSON.stringify(sel))
    await shot('hs-3-select-all-3d')
    await p.keyboard.press('Delete'); await sleep(150)
    const band = await p.$('.cleanse-band')
    await sleep(650)
    check('3D: Delete after Select all is a Cleanse (the band); the light stays', !!band && (await pieces()) === 0 && await p.evaluate(() => drampt3d.descs().some(d => d.type === 'light')))
    await p.keyboard.press('Control+z'); await sleep(200)
    check('3D: one undo brings the pieces back', (await pieces()) === n0)
    await p.keyboard.press('Shift+C'); await sleep(750)
    check('3D: Shift+C is Cleanse', (await pieces()) === 0)
    await p.keyboard.press('Control+z'); await sleep(200)
    const box = await (await p.$('#stage3d')).boundingBox(), c3 = [box.x + box.width - 220, box.y + 200]
    const cam0 = await p.evaluate(() => drampt3d.camera().position.toArray())
    const h3 = await p.evaluate(() => drampt3d.descs().length)
    ring = await wind(c3[0], c3[1], -0.3, { keep: false })
    const mid3 = await p.evaluate(() => drampt3d.descs().length)
    await shot('hs-4-history-dial-3d')
    await p.mouse.up({ button: 'right' }); await p.keyboard.up('Control'); await sleep(150)
    const cam1 = await p.evaluate(() => drampt3d.camera().position.toArray())
    check('3D: the History dial winds back (Ctrl + right-drag), and the view does not orbit', mid3 < h3 && ring?.n === '\u22122' && cam0.every((v, i) => Math.abs(v - cam1[i]) < 1e-6), JSON.stringify({ h3, mid3, ring }))
    ring = await wind(c3[0], c3[1], 0.3)
    check('3D: clockwise winds forward again', (await p.evaluate(() => drampt3d.descs().length)) === h3, JSON.stringify(ring))
    // plain right-drag still orbits
    await p.mouse.move(c3[0], c3[1]); await p.mouse.down({ button: 'right' }); await p.mouse.move(c3[0] + 120, c3[1] + 20, { steps: 6 }); await p.mouse.up({ button: 'right' }); await sleep(300)
    const cam2 = await p.evaluate(() => drampt3d.camera().position.toArray())
    check('3D: right-drag without Ctrl still orbits', cam2.some((v, i) => Math.abs(v - cam1[i]) > 1))
  }

  check('no page errors', errors.length === 0, errors.join(' | '))
  const passed = checks.filter(Boolean).length
  console.log(`\n${passed}/${checks.length} passed`)
  await b.close()
  process.exit(passed === checks.length ? 0 : 1)
})()
