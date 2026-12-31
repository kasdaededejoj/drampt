// Brush presets, erasers, Hover Draw and Free Transform, with mouse and stylus.
// Usage: node tools/e2e/brushes.js <out folder>   (drampt server running on 47717)
const { chromium } = require('playwright')
const out = process.argv[2]
const checks = []
const check = (name, ok, detail = '') => { checks.push([ok, name, detail]); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`) }

;(async () => {
  const b = await chromium.launch()
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
  await ctx.addInitScript(() => { try { localStorage.setItem('drampt.layout', 'full') } catch (_) { /* fine */ } })   // these tests use the Full layout
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://127.0.0.1:47717' })
  const p = await ctx.newPage()
  const errors = []; p.on('pageerror', e => errors.push(e.message))
  await p.goto('http://127.0.0.1:47717/'); await p.waitForTimeout(500)
  await p.click('#newSheet')

  const box = async () => (await p.$('#stage')).boundingBox()
  const toPage = async (x, y) => { const bx = await box(); const v = await p.evaluate(([x, y]) => { const v = drampt.project.view.projectToView(new paper.Point(x, y)); return [v.x, v.y] }, [x, y]); return [bx.x + v[0], bx.y + v[1]] }
  const mouseStroke = async (pts, steps = 8) => {
    const [x0, y0] = await toPage(...pts[0]); await p.mouse.move(x0, y0); await p.mouse.down()
    for (const pt of pts.slice(1)) { const [x, y] = await toPage(...pt); await p.mouse.move(x, y, { steps }) }
    await p.mouse.up()
  }
  // A stylus stroke: pressure rises then falls; the pen leans (tiltX 40°).
  const penStroke = async (pts, tiltX = 40) => {
    const page = await Promise.all(pts.map(pt => toPage(...pt)))
    await p.evaluate(([page, tiltX]) => {
      const c = document.getElementById('stage')
      const n = 60, seg = page.length - 1
      const at = i => { const t = i / n * seg, k = Math.min(seg - 1, Math.floor(t)), f = t - k
        return [page[k][0] + (page[k + 1][0] - page[k][0]) * f, page[k][1] + (page[k + 1][1] - page[k][1]) * f] }
      const ev = (type, i) => { const [x, y] = at(i); return new PointerEvent(type, { pointerId: 9, pointerType: 'pen', isPrimary: true, button: 0,
        buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y, pressure: 0.15 + 0.8 * Math.sin(Math.PI * i / n), tiltX, tiltY: 0, bubbles: true }) }
      c.dispatchEvent(ev('pointerdown', 0)); for (let i = 1; i <= n; i++) c.dispatchEvent(ev('pointermove', i)); c.dispatchEvent(ev('pointerup', n))
    }, [page, tiltX])
  }
  const items = () => p.evaluate(() => drampt.project.layers.filter(l => l.data.content).flatMap(l => l.children).map(i => ({ kind: i.data.kind, cls: i.className, uid: i.data.uid, twin: i.data.twin || null,
    b: [Math.round(i.bounds.x), Math.round(i.bounds.y), Math.round(i.bounds.width), Math.round(i.bounds.height)] })))
  const count = async () => (await items()).length
  const preset = async name => { await p.selectOption('#opt-preset', name); await p.waitForTimeout(50) }

  // 1. Every preset, mouse (left) and stylus (right)
  await p.keyboard.press('b')
  const rows = [['round', 'brush'], ['fineliner', 'fineliner'], ['pencil', 'pencil'], ['marker', 'marker'], ['stitch', 'stitch']]
  let y = 160
  for (const [name, kind] of rows) {
    await preset(name)
    let n = await count(); await mouseStroke([[140, y], [300, y - 40], [460, y + 20], [560, y - 10]])
    let list = await items(); check(`${name}: mouse stroke adds one ${kind}`, list.length === n + 1 && list.at(-1).kind === kind)
    n = list.length; await penStroke([[660, y], [820, y - 40], [980, y + 20], [1080, y - 10]])
    list = await items(); check(`${name}: stylus stroke adds one ${kind}`, list.length === n + 1 && list.at(-1).kind === kind)
    y += 150
  }
  await p.keyboard.press('Control+0'); await p.waitForTimeout(100)
  await p.screenshot({ path: out + '/shot-1-presets.png' })

  // 2. Fineliner stays even with a mouse; the pencil responds to mouse speed
  await preset('fineliner'); await p.selectOption('#opt-nib', '1.2')
  await mouseStroke([[150, 1000], [550, 1000]], 30)
  const fl = (await items()).at(-1); check('fineliner 1.2 mm: even 7 px line with a mouse', Math.abs(fl.b[3] - 7) <= 1.5, `height ${fl.b[3]}px`)
  await p.selectOption('#opt-nib', '0.05'); await mouseStroke([[150, 1040], [550, 1040]], 30)
  const fl2 = (await items()).at(-1); check('fineliner 0.05 mm: hairline', fl2.b[3] <= 2.5, `height ${fl2.b[3]}px`)
  await preset('pencil')
  // thickness of the main strand across its middle third, from a vertical scan
  const thickness = () => p.evaluate(() => { const main = drampt.layer().lastChild.children[0], b = main.bounds; let sum = 0, k = 0
    for (let x = b.x + b.width / 3; x < b.x + 2 * b.width / 3; x += 4) { const line = new paper.Path.Line({ from: [x, b.y - 5], to: [x, b.bottom + 5], insert: false })
      const ys = main.getIntersections(line).map(c => c.point.y); if (ys.length >= 2) { sum += Math.max(...ys) - Math.min(...ys); k++ } } return k ? sum / k : 0 })
  await mouseStroke([[650, 1000], [1050, 1000]], 120); const slow = await thickness()
  await mouseStroke([[650, 1060], [1050, 1060]], 4); const fast = await thickness()
  check('pencil with a mouse: the same weight slow or fast (no speed-as-pressure)', slow > 0 && Math.abs(slow - fast) < slow * 0.1, `thickness slow ${slow.toFixed(2)} vs fast ${fast.toFixed(2)}`)

  // 3. Symmetry with the marker gives a linked pair
  await preset('marker'); await p.click('#opt-symmetry')
  let n = await count(); await mouseStroke([[300, 1200], [420, 1260], [520, 1220]])
  let list = await items(); check('marker + symmetry: a linked mirrored pair', list.length === n + 2 && list.at(-1).twin === list.at(-2).uid)
  await p.click('#opt-symmetry')

  // 4. Double-needle topstitch
  await preset('stitch'); await p.selectOption('#opt-stitch-type', 'double')
  await mouseStroke([[150, 1350], [400, 1320], [650, 1360]])
  const dbl = await p.evaluate(() => { const g = drampt.layer().lastChild; return { cls: g.className, n: g.children?.length, dash: g.children?.[0]?.dashArray } })
  check('double needle: two dashed lines', dbl.cls === 'Group' && dbl.n === 2 && dbl.dash?.length === 2, JSON.stringify(dbl))

  // 5. Stitch along a pen path
  await p.keyboard.press('p')
  for (const pt of [[750, 1300], [950, 1400], [1100, 1300]]) { const [x, y] = await toPage(...pt); await p.mouse.click(x, y) }
  await p.keyboard.press('Enter')
  await p.keyboard.press('a'); { const [x, y] = await toPage(850, 1350); await p.mouse.click(x, y) }
  n = await count(); await p.fill('#opt-distance', '8'); await p.dispatchEvent('#opt-distance', 'input')
  await p.click('#opt-stitch-along'); list = await items()
  check('Stitch along path adds a topstitch beside the pen path', list.length === n + 1 && list.at(-1).kind === 'stitch')
  await p.screenshot({ path: out + '/shot-2-stitch-along.png' })
  await p.fill('#note', 'All brush presets, double needle, stitch along path'); await p.click('#send'); await p.waitForFunction(() => /Sent|Not sent/.test(document.getElementById('status').textContent), null, { timeout: 15000 }).catch(() => {})
  const sent = await p.textContent('#status'); check('Send saves PNG + SVG', /Saved drampt-sketches\/sketch-.*\.png/.test(sent), sent)

  // 6. Path eraser: erase part of one of two crossing lines
  await p.click('#layerButtons button[title="New layer"]')
  await p.keyboard.press('p')
  for (const pt of [[200, 1480], [600, 1480]]) { const [x, y] = await toPage(...pt); await p.mouse.click(x, y) }
  await p.keyboard.press('Enter')
  for (const pt of [[400, 1420], [400, 1540]]) { const [x, y] = await toPage(...pt); await p.mouse.click(x, y) }
  await p.keyboard.press('Enter')
  await p.keyboard.press('e'); await p.selectOption('#opt-mode', 'path')
  await p.fill('#opt-size', '30'); await p.dispatchEvent('#opt-size', 'input')
  const before = await p.evaluate(() => drampt.layer().children.map(c => Math.round(c.length)))
  await p.screenshot({ path: out + '/shot-3a-path-eraser-before.png' })
  await mouseStroke([[330, 1480], [470, 1480]], 10)
  const after = await p.evaluate(() => drampt.layer().children.map(c => ({ len: Math.round(c.length), vertical: c.bounds.width < 2 })))
  const vert = after.filter(a => a.vertical)
  check('Path eraser: the horizontal line is cut in two', after.filter(a => !a.vertical).length === 2, JSON.stringify(after))
  check('Path eraser: the crossing vertical line is untouched', vert.length === 1 && vert[0].len === 120, `before ${before}`)
  await p.screenshot({ path: out + '/shot-3b-path-eraser-after.png' })

  // 7. Touchpad mode (N, 0.12.0): the brush draws with no button held; hold D to lift; Esc
  // freezes and Enter resumes (the settle start and Steady are covered in touchpad.js)
  await p.evaluate(() => { drampt.state.touchpad.start = 'instant'; drampt.state.touchpad.steady = 0 })
  await p.keyboard.press('b'); await p.keyboard.press('n')      // (from the Eraser it would erase)
  const hoverMove = async (pts) => { for (const pt of pts) { const [x, y] = await toPage(...pt); await p.mouse.move(x, y, { steps: 6 }) } }
  n = await count(); await hoverMove([[700, 1450], [800, 1460], [860, 1430], [920, 1480], [980, 1440]])
  const inkingPill = await p.textContent('#opt-ink')
  check('Touchpad mode: moving with no button draws one stroke, no click needed', (await count()) === n + 1, inkingPill)
  await p.screenshot({ path: out + '/shot-4a-hover-inking.png' })
  await p.keyboard.down('d'); const grownAt = await count()
  await hoverMove([[1020, 1500], [1060, 1530]])
  const liftedPill = await p.textContent('#opt-ink')
  check('Touchpad mode: holding D lifts the pen', (await count()) === grownAt, liftedPill)
  await p.screenshot({ path: out + '/shot-4b-hover-lifted.png' })
  await p.keyboard.up('d')
  await hoverMove([[1080, 1500], [1120, 1460], [1150, 1500]])
  check('Touchpad mode: releasing D starts a new stroke', (await count()) === grownAt + 1)
  await p.keyboard.press('Escape'); const stopped = await count()
  await hoverMove([[1000, 1400], [900, 1380]])
  check('Touchpad mode: Esc freezes the ink', (await count()) === stopped && (await p.textContent('#opt-ink')).includes('frozen'))
  await p.keyboard.press('n')
  check('N again turns Touchpad mode off, back to the Brush', (await p.evaluate(() => drampt.state.tool)) === 'brush')
  await p.click('.swatches button[title="#c0392b"]'); await p.keyboard.press('d')
  check('D in other tools still resets the colour to black', (await p.evaluate(() => drampt.state.color)) === '#000000')

  // 8. Free Transform on a mirrored pair
  await p.click('#newSheet'); await p.keyboard.press('b'); await preset('round'); await p.click('#opt-symmetry')
  await mouseStroke([[350, 400], [300, 700], [380, 1000]]); await p.click('#opt-symmetry')
  await p.keyboard.press('v'); { const [x, y] = await toPage(300, 700); await p.mouse.click(x, y) }
  const pre = (await items()); await p.keyboard.press('Control+t'); await p.waitForTimeout(50)
  check('Ctrl+T shows the transform options', (await p.textContent('#options')).includes('Free Transform'))
  const corner = await p.evaluate(() => { const b = drampt.project.layers.find(l => l.data.content).children[0].bounds; return [b.right, b.bottom] })
  { const [x, y] = await toPage(...corner); const [x2, y2] = await toPage(corner[0] + 120, corner[1] + 240)
    await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x2, y2, { steps: 8 }) }
  await p.screenshot({ path: out + '/shot-5-free-transform.png' })
  await p.mouse.up(); await p.keyboard.press('Enter')
  const post = await items()
  const grew = post[0].b[2] > pre[0].b[2] * 1.2 && post[0].b[3] > pre[0].b[3] * 1.2
  const mirrorOk = Math.abs((post[0].b[0] + post[0].b[2] / 2) + (post[1].b[0] + post[1].b[2] / 2) - 1200) < 3
  check('Free Transform: corner drag scales in proportion', grew, `${pre[0].b} → ${post[0].b}`)
  check('Free Transform: the mirror half follows', mirrorOk, `${post[1].b}`)
  await p.keyboard.press('Control+z')
  const undone = await items(); check('Free Transform: one undo restores it', JSON.stringify(undone[0].b) === JSON.stringify(pre[0].b))
  await p.keyboard.press('Control+t'); { const [x, y] = await toPage(300, 700); const [x2, y2] = await toPage(500, 700); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x2, y2, { steps: 5 }); await p.mouse.up() }
  await p.keyboard.press('Escape')
  check('Free Transform: Esc cancels', JSON.stringify((await items())[0].b) === JSON.stringify(pre[0].b))

  // ---- size, smoothing, and Alt + the pen's side button while hovering
  await p.keyboard.press('Control+a').catch(() => {}); await p.keyboard.press('b')
  await p.evaluate(() => { drampt.project.view.zoom = 1; drampt.project.view.center = new paper.Point(600, 800); drampt.state.symmetry = false })
  const penLine = (pts, pressure, id = 61) => p.evaluate(([pts, pressure, id]) => {
    const el = document.getElementById('stage'), r = el.getBoundingClientRect(), v = drampt.project.view
    const f = (t, [x, y]) => { const q = v.projectToView(new paper.Point(x, y)); el.dispatchEvent(new PointerEvent(t, { pointerId: id, pointerType: 'pen', isPrimary: true, button: t === 'pointermove' ? -1 : 0, buttons: t === 'pointerup' ? 0 : 1, clientX: r.left + q.x, clientY: r.top + q.y, pressure, bubbles: true })) }
    f('pointerdown', pts[0]); pts.slice(1).forEach(q => f('pointermove', q))
    const live = drampt.project.layers.filter(l => l.data.content).flatMap(l => l.children).at(-1).bounds
    f('pointerup', pts.at(-1))
    const it = drampt.project.layers.filter(l => l.data.content).flatMap(l => l.children).at(-1)
    return { h: it.bounds.height, liveEnd: live.x + live.width }
  }, [pts, pressure, id])
  await p.evaluate(() => { drampt.state.brush.preset = 'round'; drampt.state.brush.pressure = true; Object.assign(drampt.state.presets.round, { size: 20, smoothing: 50 }) })
  const full = await penLine(Array.from({ length: 50 }, (_, i) => [300 + i * 6, 400]), 1)
  check('Size is the widest a stroke gets: full pen pressure draws exactly the Size (20 px)', Math.abs(full.h - 20) < 1, full.h.toFixed(1))
  const light = await penLine(Array.from({ length: 50 }, (_, i) => [300 + i * 6, 500]), 0.3, 62)
  check('…lighter pressure draws thinner', light.h < 15, light.h.toFixed(1))
  await p.evaluate(() => { Object.assign(drampt.state.presets.round, { size: 4, smoothing: 100 }) })
  const shaky = Array.from({ length: 120 }, (_, i) => [300 + i * 4, 700 + ((i * 7919) % 13 - 6) * 0.8])
  const sm = await penLine(shaky, 1, 63)
  check('Smoothing: the line under the pen keeps up (no lag) at 100 %', Math.abs(sm.liveEnd - shaky.at(-1)[0]) < 4, `tip ${sm.liveEnd.toFixed(1)} vs pen ${shaky.at(-1)[0]}`)
  const mid = await p.evaluate(() => { const it = drampt.project.layers.filter(l => l.data.content).flatMap(l => l.children).at(-1); const ys = []
    for (let x = 420; x <= 660; x += 4) { const hits = it.getIntersections(new paper.Path.Line({ from: [x, 0], to: [x, 3000], insert: false })).map(h => h.point.y); if (hits.length >= 2) ys.push((Math.min(...hits) + Math.max(...hits)) / 2) }
    return Math.max(...ys) - Math.min(...ys) })
  check('…and takes out a shaky hand (±5 px wobble → under 2 px)', mid < 2, mid.toFixed(2))
  await p.evaluate(() => { Object.assign(drampt.state.presets.round, { size: 20, smoothing: 50 }) })
  await p.evaluate(() => {
    const el = document.getElementById('stage'), r = el.getBoundingClientRect()
    const f = (x, buttons) => el.dispatchEvent(new PointerEvent('pointermove', { pointerId: 64, pointerType: 'pen', altKey: true, buttons, clientX: r.left + x, clientY: r.top + 500, pressure: 0, bubbles: true }))
    f(500, 0); f(500, 2); for (let x = 510; x <= 640; x += 10) f(x, 2)
  })
  const hovering = await p.evaluate(() => [drampt.state.presets.round.size, !!document.getElementById('penArrows')])
  await p.evaluate(() => { const el = document.getElementById('stage'), r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointermove', { pointerId: 64, pointerType: 'pen', altKey: true, buttons: 0, clientX: r.left + 640, clientY: r.top + 500, bubbles: true })) })
  check('Alt + the pen\'s side button while hovering sizes the brush (→ bigger, 1.1.11 arrows)', hovering[0] > 30 && hovering[1], `20 → ${hovering[0]}`)
  check('…and letting go of the side button ends it', !(await p.evaluate(() => !!document.getElementById('penArrows'))))

  // ---- Photoshop feel: a mouse draws an even line at the Size whatever the speed, Smoothing 10 %
  await p.waitForTimeout(500); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(700)   // (let the pending save land first)
  const d0 = await p.evaluate(() => ({ sm: Object.values(drampt.state.presets).filter(s => 'smoothing' in s).map(s => s.smoothing), steady: drampt.state.touchpad.steady }))
  check('Photoshop defaults: Smoothing 10 % on every brush, no Steady string', d0.sm.every(v => v === 10) && d0.steady === 0, JSON.stringify(d0))
  await p.evaluate(() => { drampt.setTool('brush'); drampt.state.brush.preset = 'round'; drampt.state.brush.pressure = true; drampt.state.presets.round.size = 20 })
  const widths = await p.evaluate(() => {
    const el = document.getElementById('stage'), r = el.getBoundingClientRect(), v = drampt.project.view
    const f = (t, x, y) => { const q = v.projectToView(new paper.Point(x, y)); el.dispatchEvent(new PointerEvent(t, { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: t === 'pointermove' ? -1 : 0, buttons: t === 'pointerup' ? 0 : 1, clientX: r.left + q.x, clientY: r.top + q.y, bubbles: true })) }
    let x = 200; f('pointerdown', x, 600)
    for (let i = 0; i < 40; i++) f('pointermove', x += 4, 600)      // slow
    for (let i = 0; i < 10; i++) f('pointermove', x += 40, 600)     // fast
    f('pointerup', x, 600)
    const it = drampt.project.layers.filter(l => l.data.content).flatMap(l => l.children).at(-1)
    return [280, 700].map(at => { const ys = it.getIntersections(new paper.Path.Line({ from: [at, 0], to: [at, 3000], insert: false })).map(h => h.point.y); return Math.max(...ys) - Math.min(...ys) })
  })
  check('a mouse draws an even line at the Size, slow or fast', widths.every(w => Math.abs(w - 20) < 1), widths.map(w => w.toFixed(1)).join(' / '))
  await p.waitForTimeout(500); await p.evaluate(() => localStorage.setItem('drampt.brushes.v1', JSON.stringify({ presets: { round: { size: 8, opacity: 100, smoothing: 50 }, pencil: { size: 3, opacity: 85, smoothing: 72, shade: 0 } }, touchpad: { steady: 12 } })))
  await p.reload(); await p.waitForTimeout(700)
  const m = await p.evaluate(() => [drampt.state.presets.round.smoothing, drampt.state.presets.pencil.smoothing, drampt.state.touchpad.steady])
  check('saved brushes left at the old defaults move to the new ones; your own values stay', m[0] === 10 && m[1] === 72 && m[2] === 0, JSON.stringify(m))

  check('no page errors', errors.length === 0, errors.join(' | '))
  await b.close()
  const failed = checks.filter(c => !c[0]).length
  console.log(`\n${checks.length - failed}/${checks.length} passed`)
  process.exit(failed ? 1 : 0)
})()
