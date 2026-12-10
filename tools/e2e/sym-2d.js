// 1.1.7: 2D symmetry modes. Centre line (as before: a linked pair), Follow (pick a line, then what
// you draw mirrors across it, following its curve; Alt-click switches), Around (copies round the
// centre, Kaleidoscope mirrors every other one), Angled (a straight line at an angle). Move picks a
// stroke with its copies; the Pen and the Eraser follow the mode; the mode is remembered.
// Usage: node tools/e2e/sym-2d.js <out folder>   (drampt server running on 47717)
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
  const errors = []; p.on('pageerror', e => { errors.push(e.message); console.log('PAGE ERROR', e.message) })
  await p.goto('http://127.0.0.1:47717/'); await p.waitForTimeout(300)
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('drampt.layout', 'full'); localStorage.setItem('drampt.mode', '2d') }); await p.reload(); await p.waitForTimeout(700)
  const shot = name => p.screenshot({ path: `${out}/${name}.png` })
  // sheet point → page point
  const toPage = (x, y) => p.evaluate(([x, y]) => { const v = drampt.project.view, pt = v.projectToView(new paper.Point(x, y)), r = document.getElementById('stage').getBoundingClientRect(); return [r.left + pt.x, r.top + pt.y] }, [x, y])
  const strokeSheet = async (pts, opts = {}) => {
    const q = []; for (const [x, y] of pts) q.push(await toPage(x, y))
    if (opts.alt) await p.keyboard.down('Alt')
    await p.mouse.move(...q[0]); await p.mouse.down()
    for (const r of q.slice(1)) await p.mouse.move(...r, { steps: 2 })
    await p.mouse.up(); if (opts.alt) await p.keyboard.up('Alt'); await sleep(120)
  }
  const clickSheet = async (x, y, opts = {}) => { const q = await toPage(x, y); if (opts.alt) await p.keyboard.down('Alt'); await p.mouse.click(...q); if (opts.alt) await p.keyboard.up('Alt'); await sleep(120) }
  const items = () => p.evaluate(() => drampt.layer().children.map(c => ({ uid: c.data.uid, set: c.data.symSet || null, twin: c.data.twin || null, cx: c.bounds.center.x, cy: c.bounds.center.y })))
  const line = (x0, y0, x1, y1, n = 20) => Array.from({ length: n + 1 }, (_, i) => [x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n])
  const clear = () => p.evaluate(() => { drampt.layer().removeChildren(); drampt.commit() })

  await p.keyboard.press('b')
  await p.click('#opt-symmetry'); await sleep(100)
  // ---- Centre line, as before
  check('Symmetry shows the modes, Centre line first and on', (await p.getAttribute('#opt-sym-centre', 'aria-pressed')) === 'true' && !!(await p.$('#opt-sym-follow')) && !!(await p.$('#opt-sym-around')) && !!(await p.$('#opt-sym-angled')))
  await strokeSheet(line(300, 300, 420, 420))
  let it = await items()
  check('Centre line: a linked mirrored pair, as before', it.length === 2 && it.some(i => i.twin) && Math.abs(it[0].cx + it[1].cx - 1200) < 2, JSON.stringify(it))
  await clear()

  // ---- Around
  await p.click('#opt-sym-around'); await sleep(100)
  const guide = await p.evaluate(() => drampt.project.layers.find(l => l.name === '__overlay').children.some(c => c.locked && c.children.length >= 8))
  check('Around: the spokes show (8 by default)', guide)
  await strokeSheet(line(600, 700, 600, 560))
  it = await items()
  const setSize = new Set(it.map(i => i.set)).size
  check('Around, Kaleidoscope on: one stroke makes 16 (8 copies, every other one mirrored), one set', it.length === 16 && setSize === 1 && it.every(i => i.set), `${it.length} items, ${setSize} sets`)
  const dist = it.map(i => Math.hypot(i.cx - 600, i.cy - 800))
  check('…all the same distance from the centre', Math.max(...dist) - Math.min(...dist) < 3, dist.map(Math.round).join(','))
  await shot('sym2d-1-around')
  await p.click('#opt-sym-kaleido'); await sleep(80)
  await p.$eval('#opt-sym-spokes', el => { el.value = 6; el.dispatchEvent(new Event('input', { bubbles: true })) })
  await clear(); await strokeSheet(line(600, 700, 640, 560))
  check('Kaleidoscope off, 6 copies: 6 strokes', (await items()).length === 6)
  // Move picks a stroke with its copies
  await p.keyboard.press('v'); await sleep(50)
  const one = (await items())[3]
  await p.evaluate(([x, y]) => { const r = document.getElementById('stage').getBoundingClientRect(); return [x, y] }, [one.cx, one.cy])
  await p.evaluate(uid => { const item = drampt.layer().children.find(c => c.data.uid === uid); drampt.select([item]) }, one.uid)
  const hitAt = await p.evaluate(uid => { const item = drampt.layer().children.find(c => c.data.uid === uid); const pt = item.getNearestPoint ? item.getNearestPoint(item.bounds.center) : item.bounds.center; return [pt.x, pt.y] }, one.uid)
  await p.evaluate(() => drampt.select([]))
  await clickSheet(...hitAt)
  check('Move: clicking one copy picks the whole set', (await p.evaluate(() => drampt.selectionCount())) === 6)
  await p.keyboard.press('Delete'); await sleep(700)          // (everything there is: Delete is a Cleanse, with its sweep)
  check('…and Delete removes them all', (await items()).length === 0)
  await p.keyboard.press('b')

  // ---- Angled
  await p.click('#opt-sym-angled'); await sleep(80)
  check('Angled: 30° by default', (await p.$eval('#opt-sym-angle', el => el.value)) === '30')
  await strokeSheet(line(400, 600, 450, 480))
  it = await items()
  // reflection across the line through (600, 800) at 30° from upright
  const a = 30 * Math.PI / 180, d = [Math.sin(a), -Math.cos(a)]
  const refl = ([x, y]) => { const v = [x - 600, y - 800], t = 2 * (v[0] * d[0] + v[1] * d[1]); return [600 + t * d[0] - v[0], 800 + t * d[1] - v[1]] }
  const want = refl([it[0].cx, it[0].cy])
  check('Angled: one mirror image across the 30° line', it.length === 2 && Math.hypot(it[1].cx - want[0], it[1].cy - want[1]) < 4, JSON.stringify({ it, want }))
  await shot('sym2d-2-angled')
  // the Pen follows the mode too
  await clear(); await p.keyboard.press('p')
  for (const [x, y] of [[300, 400], [380, 330], [420, 450]]) await clickSheet(x, y)
  await p.keyboard.press('Enter'); await sleep(100)
  check('the Pen: a path and its Angled mirror image', (await items()).length === 2)
  await clear(); await p.keyboard.press('b')

  // ---- Follow: a tree
  await p.click('#opt-symmetry'); await sleep(50)                       // off: the trunk is drawn plain
  await strokeSheet(line(600, 1300, 610, 500, 30))
  await p.click('#opt-symmetry'); await sleep(50)
  await p.click('#opt-sym-follow'); await sleep(80)
  check('Follow with no line yet: Pick line is waiting', (await p.getAttribute('#opt-sym-pick', 'aria-pressed')) === 'true')
  await clickSheet(605, 900)
  const trunkUid = (await items())[0].uid
  check('…clicking the trunk makes it the mirror', await p.evaluate(u => drampt.state.sym.line === u, trunkUid) && (await p.getAttribute('#opt-sym-pick', 'aria-pressed')) === 'false')
  await strokeSheet(line(560, 1000, 420, 820, 16))                     // a branch on the left
  it = await items()
  const br = it.slice(1)
  check('…a branch drawn on the left gets its mirror on the right', it.length === 3 && Math.abs((br[0].cx + br[1].cx) / 2 - 605) < 12 && Math.abs(br[0].cy - br[1].cy) < 6, JSON.stringify(br))
  // the branch becomes the mirror (Alt-click), then a leaf beside it
  const branch = br[0]
  await clickSheet(490, 910, { alt: true })
  check('Alt-click a branch: it becomes the mirror', await p.evaluate(u => drampt.state.sym.line === u, branch.uid))
  await strokeSheet([[470, 860], [455, 840], [440, 830], [430, 832]])      // a leaf above the branch
  it = await items()
  const leaf = it.at(-2), twin = it.at(-1)
  // the branch runs from (560,1000) to (420,820): its direction, and the leaf pair's midpoint lies on it, the pair across it
  const bd = [-140, -180], bl = Math.hypot(...bd), u = [bd[0] / bl, bd[1] / bl]
  const mid = [(leaf.cx + twin.cx) / 2, (leaf.cy + twin.cy) / 2], off = (mid[0] - 560) * -u[1] + (mid[1] - 1000) * u[0]
  const across = Math.abs(((twin.cx - leaf.cx) * u[0] + (twin.cy - leaf.cy) * u[1]))
  check('…a leaf beside the branch mirrors across the branch (not the trunk)', it.length === 5 && Math.abs(off) < 10 && across < 12, JSON.stringify({ leaf, twin, off: off.toFixed(1), across: across.toFixed(1) }))
  await shot('sym2d-3-follow-tree')
  // the Eraser follows the mode
  const before = await p.evaluate(() => drampt.layer().children.reduce((n, c) => n + (c.area ? Math.abs(c.area) : 0), 0))
  await p.keyboard.press('e'); await sleep(50)
  await strokeSheet([[445, 845], [455, 838]])
  const afterArea = await p.evaluate(() => drampt.layer().children.reduce((n, c) => n + (c.area ? Math.abs(c.area) : 0), 0))
  check('the Eraser cuts the leaf and its mirror image', afterArea < before, `${before.toFixed(0)} → ${afterArea.toFixed(0)}`)
  await p.keyboard.press('b')
  // remembered
  await p.waitForTimeout(500)
  check('the mode and its settings are remembered', await p.evaluate(() => JSON.parse(localStorage.getItem('drampt.brushes.v1')).sym.mode === 'follow'))
  // Undo takes a stroke and its copies back in one step
  const n0 = (await items()).length
  await p.keyboard.press('Control+z'); await sleep(150)
  await p.keyboard.press('Control+z'); await sleep(150)
  check('Undo takes a stroke and its mirror back in one step', (await items()).length === 3, `${n0} → ${(await items()).length}`)

  check('no page errors', errors.length === 0, errors.join(' | '))
  const passed = checks.filter(Boolean).length
  console.log(`\n${passed}/${checks.length} passed`)
  await b.close()
  process.exit(passed === checks.length ? 0 : 1)
})()
