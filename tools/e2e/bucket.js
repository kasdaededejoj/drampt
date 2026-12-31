// Paint Bucket (G), as in Photoshop. Run from the folder the server runs in:
//   node tools/e2e/bucket.js <out-dir>
const { chromium } = require('playwright')
const out = process.argv[2] || '.'
const URL = 'http://127.0.0.1:47717/'
const results = []
const check = (name, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`) }

;(async () => {
  const b = await chromium.launch()
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })).newPage()
  const errors = []; p.on('pageerror', e => errors.push(e.message))
  await p.goto(URL); await p.waitForTimeout(300)
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('drampt.mode', '2d'); localStorage.setItem('drampt.layout', 'full') })
  await p.reload(); await p.waitForTimeout(700)
  const toPage = async (x, y) => { const bx = await (await p.$('#stage')).boundingBox(); const v = await p.evaluate(([x, y]) => { const q = drampt.project.view.projectToView(new paper.Point(x, y)); return [q.x, q.y] }, [x, y]); return [bx.x + v[0], bx.y + v[1]] }
  const click = async (x, y) => { await p.mouse.click(...await toPage(x, y)); await p.waitForTimeout(200) }
  const draw = async pts => { await p.mouse.move(...await toPage(...pts[0])); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...await toPage(...q)); await p.mouse.up(); await p.waitForTimeout(150) }
  const circle = (cx, cy, r, n = 60) => Array.from({ length: n + 4 }, (_, i) => [cx + r * Math.cos(i / n * 2 * Math.PI), cy + r * Math.sin(i / n * 2 * Math.PI)])
  const items = () => p.evaluate(() => drampt.layer().children.map(c => ({ kind: c.data.kind, w: Math.round(c.bounds.width), h: Math.round(c.bounds.height), color: c.fillColor?.toCSS(true), opacity: c.opacity, parts: c.children?.length || 0 })))
  const fills = async () => (await items()).filter(i => i.kind === 'fill')
  const set = o => p.evaluate(o => Object.assign(drampt.state.bucket, o), o)
  const colour = c => p.evaluate(c => { drampt.state.color = c }, c)
  // is the sheet point covered by the topmost fill?
  const inFill = (x, y) => p.evaluate(([x, y]) => drampt.layer().children.filter(c => c.data.kind === 'fill').some(c => c.contains(new paper.Point(x, y))), [x, y])

  await p.keyboard.press('b'); await p.evaluate(() => { drampt.state.presets.round.size = 10 })
  await draw(circle(600, 600, 250)); await draw(circle(600, 600, 100))       // a ring
  await p.keyboard.press('g'); await p.waitForTimeout(100)
  check('G picks the Paint Bucket', (await p.evaluate(() => drampt.state.tool)) === 'bucket' && !!(await p.$('#opt-bk-tolerance')))
  const d = await p.evaluate(() => drampt.state.bucket)
  check('Photoshop\'s defaults: Tolerance 32, Contiguous, not All Layers, Opacity 100 %', d.tolerance === 32 && d.contiguous && !d.allLayers && d.opacity === 100, JSON.stringify(d))

  await colour('#c0392b'); await click(600, 425)                              // in the ring
  let f = await fills()
  check('a click fills the area of like colour, out to the lines', f.length === 1 && Math.abs(f[0].w - 492) < 6 && f[0].color === '#c0392b', JSON.stringify(f))
  check('…and leaves the hole (the inner circle) open', (await inFill(600, 425)) && !(await inFill(600, 600)) && !(await inFill(150, 150)))
  check('…tucked behind the line art, so the lines stay on top', (await items())[0].kind === 'fill')
  await colour('#1f2f6b'); await click(600, 425)
  f = await fills()
  check('filling it again replaces the colour (no stack of shapes)', f.length === 1 && f[0].color === '#1f2f6b', JSON.stringify(f))
  await p.keyboard.press('Control+z'); await p.waitForTimeout(150)
  check('one undo brings the old colour back', (await fills())[0]?.color === '#c0392b')
  await colour('#27ae60'); await click(600, 600)                              // the middle
  f = await fills()
  check('the middle fills by itself', f.length === 2 && f.some(i => Math.abs(i.w - 192) < 6 && i.color === '#27ae60'), JSON.stringify(f.map(i => i.w)))

  await set({ contiguous: false }); await colour('#f1c40f'); await click(150, 150)
  f = await fills()
  check('Contiguous off fills that colour everywhere (the outside, not the filled ring)', f.length === 3 && (await inFill(150, 150)) && f.some(i => i.w >= 1198 && i.color === '#f1c40f'), JSON.stringify(f.map(i => [i.w, i.color])))
  await p.keyboard.press('Control+z'); await set({ contiguous: true })

  await set({ tolerance: 255 }); await colour('#8d6e63'); await click(150, 150)
  check('Tolerance 255 takes every colour: the whole sheet', (await fills()).some(i => i.w >= 1198 && i.h >= 1598 && i.parts === 1))
  await p.keyboard.press('Control+z'); await set({ tolerance: 32 })

  // line art on one layer, colour on another
  await p.evaluate(() => { drampt.state.bucket.allLayers = false }); await p.click('button[title^="New layer"]').catch(() => {}); await p.waitForTimeout(150)
  await set({ allLayers: false }); await colour('#2c6fbb'); await click(600, 425)
  check('All Layers off: an empty new layer fills the whole sheet', (await fills()).some(i => i.w >= 1198))
  await p.keyboard.press('Control+z'); await p.waitForTimeout(150)
  await set({ allLayers: true }); await click(600, 425)
  f = await fills()
  check('All Layers on: the edges come from the layer below, the fill lands on this one', f.length === 1 && Math.abs(f[0].w - 492) < 6, JSON.stringify(f))
  await set({ allLayers: false })

  await p.keyboard.press('Shift+Digit5'); await p.waitForTimeout(80)
  check('number keys set Opacity, as in Photoshop (Shift+5: 50 %)', (await p.evaluate(() => drampt.state.bucket.opacity)) === 50)
  await p.evaluate(() => { drampt.state.bucket.opacity = 100; drampt.state.color = '#000000' })
  await p.keyboard.down('Alt'); await click(600, 425); await p.keyboard.up('Alt')
  check('Alt-click picks the colour under the pointer', (await p.evaluate(() => drampt.state.color)) === '#2c6fbb', await p.evaluate(() => drampt.state.color))
  const svg = await p.evaluate(() => drampt.toSvg())
  check('the fill is a vector shape in the SVG', /fill="#2c6fbb"/.test(svg) && !/<image/.test(svg))
  await p.screenshot({ path: out + '/bucket-1.png' })
  check('no page errors', errors.length === 0, errors.join(' | '))
  const passed = results.filter(Boolean).length
  console.log(`\n${passed}/${results.length} passed`)
  await b.close()
  process.exit(passed === results.length ? 0 : 1)
})()
