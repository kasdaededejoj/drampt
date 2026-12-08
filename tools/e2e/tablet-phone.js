// 1.0: tablet and phone on the Lite layout. A tablet (iPad) and a phone (iPhone 13) profile:
// the touch-sized layout, the phone dock and sheets, pencil draws / fingers navigate (pinch, pan,
// two- and three-finger taps, touch and hold, palm), the ↶ ↷ buttons, the wheel from the Brush
// button, the touch stand-ins for keys (Straight, Delete, Pen Done, Free Transform toggles), the
// Send sheet, and 3D on a phone (pixel ratio, walk stick, finger taps, double tap to edit).
// Usage: node tools/e2e/tablet-phone.js <out folder>   (3D needs WebGL; it stops without it)
const { chromium, devices } = require('playwright')
const out = process.argv[2]
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`) }
const URL = 'http://127.0.0.1:47717/'

// synthetic pointers on an element: [{ id, type, pts: [[x, y], …] }] moved in step
async function gesture(p, sel, fingers, { hold = 0, steps } = {}) {
  await p.evaluate(async ([sel, fingers, hold, steps]) => {
    const el = document.querySelector(sel)
    const n = steps ?? Math.max(...fingers.map(f => f.pts.length))
    const fire = (type, f, [x, y]) => el.dispatchEvent(new PointerEvent(type, { pointerId: f.id, pointerType: f.type, isPrimary: f.id === fingers[0].id,
      button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y, pressure: f.type === 'pen' ? 0.6 : 0.5, bubbles: true }))
    for (const f of fingers) fire('pointerdown', f, f.pts[0])
    if (hold) await new Promise(r => setTimeout(r, hold))
    for (let i = 1; i < n; i++) for (const f of fingers) fire('pointermove', f, f.pts[Math.min(i, f.pts.length - 1)])
    for (const f of fingers) fire('pointerup', f, f.pts.at(-1))
  }, [sel, fingers, hold, steps])
  await p.waitForTimeout(80)
}
const line = (x0, y0, x1, y1, n = 12) => Array.from({ length: n }, (_, i) => [x0 + (x1 - x0) * i / (n - 1), y0 + (y1 - y0) * i / (n - 1)])
// real touches (Chrome DevTools Protocol): the browser's own pointers, so pointer capture works
async function touches(p, fingers, { hold = 0 } = {}) {
  const cdp = await p.context().newCDPSession(p)
  const n = Math.max(...fingers.map(f => f.length))
  const at = i => fingers.map((f, id) => ({ x: f[Math.min(i, f.length - 1)][0], y: f[Math.min(i, f.length - 1)][1], id }))
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) })
  if (hold) await p.waitForTimeout(hold)
  for (let i = 1; i < n; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i) })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach(); await p.waitForTimeout(80)
}
const strokes = p => p.evaluate(() => drampt.project.layers.filter(l => l.data.content).reduce((n, l) => n + l.children.filter(c => !c.data?.fxPart).length, 0))

;(async () => {
  const b = await chromium.launch()

  // =========================================== tablet
  {
    const ctx = await b.newContext({ ...devices['iPad (gen 7)'] })
    const p = await ctx.newPage()
    const errors = []; p.on('pageerror', e => errors.push(e.message))
    await p.goto(URL); await p.waitForTimeout(300)
    await p.evaluate(() => { localStorage.clear(); localStorage.setItem('drampt.mode', '2d') }); await p.reload(); await p.waitForTimeout(700)
    const rect = sel => p.evaluate(s => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && { x: r.x, y: r.y, w: r.width, h: r.height, b: r.bottom, r: r.right } }, sel)
    const shot = name => p.screenshot({ path: `${out}/${name}.png` })

    const body = await p.evaluate(() => [...document.body.classList])
    check('tablet: touch-sized Lite (body.touch, not phone)', body.includes('touch') && body.includes('lite') && !body.includes('phone'), body.join(' '))
    const tb = await rect('#tool-brush')
    check('tablet: tools are finger-sized (≥ 44 px)', tb.w >= 44 && tb.h >= 44, `${tb.w}×${tb.h}`)
    check('tablet: ↶ ↷ buttons in the top pill', await p.isVisible('#undoBtn') && await p.isVisible('#redoBtn'))
    check('tablet: Touchpad mode hidden until a hovering pencil is seen', !(await p.isVisible('#tool-hover')))

    await p.click('#moreBtn'); await p.click('#more-new'); await p.waitForTimeout(150)
    await p.keyboard.press('b')
    const s = await rect('#stage')
    const n0 = await strokes(p)
    await gesture(p, '#stage', [{ id: 21, type: 'touch', pts: line(s.x + 200, s.y + 300, s.x + 400, s.y + 380) }])
    check('before a pencil is used, a finger draws', await strokes(p) === n0 + 1)

    await p.evaluate(() => drampt.say(''))
    await p.evaluate(() => { drampt.state.color = '#d02020' })
    await p.fill('#opt-size', '18'); await p.dispatchEvent('#opt-size', 'input')
    await gesture(p, '#stage', [{ id: 31, type: 'pen', pts: line(s.x + 250, s.y + 520, s.x + 560, s.y + 520, 20) }])
    check('the pencil draws', await strokes(p) === n0 + 2)
    check('…and from then on fingers navigate (automatic)', await p.evaluate(() => drampt.state.penSeen && drampt.state.fingers === 'auto'))

    const c0 = await p.evaluate(() => [drampt.project.view.center.x, drampt.project.view.center.y])
    await gesture(p, '#stage', [{ id: 22, type: 'touch', pts: line(s.x + 600, s.y + 600, s.x + 500, s.y + 560) }])
    const c1 = await p.evaluate(() => [drampt.project.view.center.x, drampt.project.view.center.y])
    check('one finger pans the view, and draws nothing', Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) > 30 && await strokes(p) === n0 + 2, `${c0.map(Math.round)} → ${c1.map(Math.round)}`)

    const z0 = await p.evaluate(() => drampt.project.view.zoom)
    const mid = [s.x + 400, s.y + 500]
    const anchor0 = await p.evaluate(([x, y]) => { const r = document.getElementById('stage').getBoundingClientRect(); const q = drampt.project.view.viewToProject(new paper.Point(x - r.left, y - r.top)); return [q.x, q.y] }, mid)
    await gesture(p, '#stage', [
      { id: 23, type: 'touch', pts: line(mid[0] - 60, mid[1], mid[0] - 150, mid[1]) },
      { id: 24, type: 'touch', pts: line(mid[0] + 60, mid[1], mid[0] + 150, mid[1]) }])
    const z1 = await p.evaluate(() => drampt.project.view.zoom)
    const anchor1 = await p.evaluate(([x, y]) => { const r = document.getElementById('stage').getBoundingClientRect(); const q = drampt.project.view.viewToProject(new paper.Point(x - r.left, y - r.top)); return [q.x, q.y] }, mid)
    check('two fingers pinch to zoom (2.5× apart → 2.5× zoom)', Math.abs(z1 / z0 - 2.5) < 0.1, `${z0.toFixed(3)} → ${z1.toFixed(3)}`)
    check('…about the point between the fingers', Math.hypot(anchor1[0] - anchor0[0], anchor1[1] - anchor0[1]) < 2, `${anchor0.map(Math.round)} / ${anchor1.map(Math.round)}`)
    check('…and draw nothing', await strokes(p) === n0 + 2)
    await p.click('#zoomChip').catch(() => {}); await p.evaluate(() => drampt.project.view.zoom = drampt.project.view.zoom / 2.5)

    // touch and hold: the colour under the finger
    await p.evaluate(() => { drampt.state.color = '#000000' })
    const onRed = await p.evaluate(() => { const items = drampt.project.layers.filter(l => l.data.content).flatMap(l => l.children); const red = items.at(-1); const v = drampt.project.view.projectToView(red.bounds.center); const r = document.getElementById('stage').getBoundingClientRect(); return [r.left + v.x, r.top + v.y] })
    await gesture(p, '#stage', [{ id: 25, type: 'touch', pts: [onRed, onRed] }], { hold: 650 })
    check('touch and hold picks the colour under the finger', (await p.evaluate(() => drampt.state.color)).toLowerCase() === '#d02020', await p.evaluate(() => drampt.state.color))

    // taps
    await gesture(p, '#stage', [{ id: 26, type: 'touch', pts: [[s.x + 300, s.y + 300]] }, { id: 27, type: 'touch', pts: [[s.x + 360, s.y + 300]] }])
    check('a two-finger tap undoes', await strokes(p) === n0 + 1)
    await gesture(p, '#stage', [{ id: 28, type: 'touch', pts: [[s.x + 300, s.y + 300]] }, { id: 29, type: 'touch', pts: [[s.x + 360, s.y + 300]] }, { id: 30, type: 'touch', pts: [[s.x + 420, s.y + 300]] }])
    check('a three-finger tap redoes', await strokes(p) === n0 + 2)
    await p.click('#undoBtn'); await p.waitForTimeout(80)
    check('the ↶ button undoes', await strokes(p) === n0 + 1)
    await p.click('#redoBtn'); await p.waitForTimeout(80)
    check('the ↷ button redoes', await strokes(p) === n0 + 2)

    // a palm resting while the pencil draws
    const cBefore = await p.evaluate(() => drampt.project.view.center.x)
    await p.evaluate(([x, y]) => {
      const el = document.getElementById('stage')
      const ev = (type, id, kind, px, py) => new PointerEvent(type, { pointerId: id, pointerType: kind, isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, clientX: px, clientY: py, pressure: 0.5, bubbles: true })
      el.dispatchEvent(ev('pointerdown', 41, 'pen', x, y))
      el.dispatchEvent(ev('pointerdown', 42, 'touch', x + 200, y + 150))           // the palm lands
      for (let i = 1; i <= 15; i++) { el.dispatchEvent(ev('pointermove', 41, 'pen', x + i * 15, y + i * 4)); el.dispatchEvent(ev('pointermove', 42, 'touch', x + 200 - i * 6, y + 150 + i * 3)) }
      el.dispatchEvent(ev('pointerup', 42, 'touch', x + 110, y + 195))
      el.dispatchEvent(ev('pointerup', 41, 'pen', x + 225, y + 60))
    }, [s.x + 250, s.y + 650])
    await p.waitForTimeout(80)
    check('a palm resting while the pencil draws is ignored', await strokes(p) === n0 + 3 && await p.evaluate(() => drampt.project.view.center.x) === cBefore)

    // a hovering pencil shows Touchpad mode
    await p.evaluate(([x, y]) => document.getElementById('stage').dispatchEvent(new PointerEvent('pointermove', { pointerId: 43, pointerType: 'pen', buttons: 0, clientX: x, clientY: y, bubbles: true })), [s.x + 500, s.y + 500])
    check('a hovering pencil brings Touchpad mode back', await p.isVisible('#tool-hover'))

    // ⋯ → Fingers draw too
    await p.click('#moreBtn'); await p.waitForTimeout(80)
    check('⋯ has the Fingers draw too switch', await p.isVisible('#more-fingers'))
    await shot('tp-1-tablet-menu')
    await p.click('#more-fingers'); await p.waitForTimeout(80)
    await gesture(p, '#stage', [{ id: 44, type: 'touch', pts: line(s.x + 200, s.y + 760, s.x + 420, s.y + 800) }])
    check('…on, a finger draws again', await strokes(p) === n0 + 4)

    // Straight
    check('Brush options have ⟋ Straight', await p.isVisible('#opt-straight'))
    await p.click('#opt-straight')
    const wavy = Array.from({ length: 24 }, (_, i) => [s.x + 150 + i * 14, s.y + 220 + (i > 2 ? Math.sin(i / 2) * 60 : 0)])   // sets off level, then wobbles
    await gesture(p, '#stage', [{ id: 45, type: 'touch', pts: wavy }])
    const sb = await p.evaluate(() => { const l = drampt.project.layers.filter(l => l.data.content).flatMap(l => l.children).filter(c => !c.data?.fxPart).at(-1); return [l.bounds.width, l.bounds.height] })
    check('…on, a wobbly stroke goes straight (level)', sb[1] < sb[0] / 8, `${sb.map(Math.round).join(' × ')}`)
    await p.click('#opt-straight')

    // the wheel from the Brush button
    const bb = await rect('#tool-brush')
    await p.evaluate(([x, y]) => document.getElementById('tool-brush').dispatchEvent(new PointerEvent('pointerdown', { pointerId: 51, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: y, bubbles: true })), [bb.x + bb.w / 2, bb.y + bb.h / 2])
    await p.waitForTimeout(550)
    check('holding the Brush button opens the wheel', await p.isVisible('#brushWheel'))
    const cell = await rect('#wheel-pencil')
    await p.evaluate(([x, y]) => window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 51, pointerType: 'touch', buttons: 1, clientX: x, clientY: y, bubbles: true })), [cell.x + cell.w / 2, cell.y + cell.h / 2])
    await p.waitForTimeout(50)
    await shot('tp-2-tablet-wheel')
    await p.evaluate(([x, y]) => document.getElementById('tool-brush').dispatchEvent(new PointerEvent('pointerup', { pointerId: 51, pointerType: 'touch', button: 0, buttons: 0, clientX: x, clientY: y, bubbles: true })), [cell.x + cell.w / 2, cell.y + cell.h / 2])
    await p.waitForTimeout(80)
    check('…drag to a brush and let go picks it', await p.evaluate(() => drampt.state.brush.preset) === 'pencil' && !(await p.isVisible('#brushWheel')))

    // stand-ins for keys
    await p.keyboard.press('v')
    check('Move options have 🗑 Delete', await p.isVisible('#opt-delete'))
    await p.evaluate(() => drampt.select(drampt.project.layers.filter(l => l.data.content).flatMap(l => l.children).filter(c => !c.data?.fxPart).slice(-1)))
    const before = await strokes(p)
    await p.click('#opt-delete'); await p.waitForTimeout(80)
    check('…which deletes the picked stroke', await strokes(p) === before - 1)
    await p.keyboard.press('p')
    check('Pen options have ↶ Point and ✓ Done', await p.isVisible('#opt-pen-back') && await p.isVisible('#opt-pen-done'))
    await p.keyboard.press('v')
    await p.evaluate(() => drampt.select(drampt.project.layers.filter(l => l.data.content).flatMap(l => l.children).filter(c => !c.data?.fxPart).slice(-1)))
    await p.keyboard.press('t'); await p.waitForTimeout(80)
    check('Free Transform has Free proportions and From centre', await p.isVisible('#ft-free') && await p.isVisible('#ft-centre'))
    await p.keyboard.press('Escape')
    await p.keyboard.press('b')
    await shot('tp-3-tablet')
    check('tablet: no page errors', errors.length === 0, errors.join(' | '))
    await ctx.close()
  }

  // =========================================== phone
  let phone
  {
    const ctx = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 })
    const p = phone = await ctx.newPage()
    const errors = []; p.on('pageerror', e => errors.push(e.message))
    await p.goto(URL); await p.waitForTimeout(300)
    await p.evaluate(() => { localStorage.clear(); localStorage.setItem('drampt.mode', '2d'); localStorage.setItem('drampt.layout', 'full') }); await p.reload(); await p.waitForTimeout(700)
    const rect = sel => p.evaluate(s => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && { x: r.x, y: r.y, w: r.width, h: r.height, b: r.bottom, r: r.right } }, sel)
    const shot = name => p.screenshot({ path: `${out}/${name}.png` })
    const W = 390, H = 664 // iPhone 13 viewport in Playwright: 390 × 664

    const body = await p.evaluate(() => [...document.body.classList])
    check('phone: the phone layout, in Lite even when Full was saved', body.includes('phone') && body.includes('lite'), body.join(' '))
    const vh = await p.evaluate(() => innerHeight)
    const dock = await rect('#tools'), rail = await rect('.rail'), opts = await rect('#options')
    check('phone: the tools are a dock along the bottom', dock.b > vh - 20 && dock.w > dock.h * 3, JSON.stringify(dock))
    check('phone: the rail sits at the bottom right', rail.b > vh - 20 && rail.r > W - 20 && rail.x > dock.r - 2, JSON.stringify(rail))
    check('phone: the options row sits above the dock, full width', opts.b <= dock.y && opts.w > W - 40, JSON.stringify(opts))

    await p.click('#moreBtn'); await p.click('#more-new'); await p.waitForTimeout(150)
    await p.keyboard.press('b')
    const s = await rect('#stage')
    await gesture(p, '#stage', [{ id: 61, type: 'touch', pts: line(s.x + 80, s.y + 200, s.x + 300, s.y + 300) }])
    check('phone: a finger draws (no pencil)', await strokes(p) === 1)
    await shot('tp-4-phone')

    await p.click('#moreBtn'); await p.waitForTimeout(80)
    const ids = await p.evaluate(() => [...document.querySelectorAll('.menu button')].map(b => b.id))
    check('phone ⋯: Copy PNG, Copy SVG, Import, Take a photo, Fingers draw too', ['more-copy-png', 'more-copy-svg', 'more-import', 'more-photo', 'more-fingers'].every(i => ids.includes(i)), ids.join(' '))
    check('phone ⋯: no Full layout', !ids.includes('more-full'))
    const menu = await rect('.menu')
    check('phone ⋯: the menu fits the screen', menu.x >= 0 && menu.r <= W && menu.b <= vh, JSON.stringify(menu))
    await shot('tp-5-phone-menu')
    await p.keyboard.press('Escape'); await p.waitForTimeout(80)
    if (await p.isVisible('.menu')) await p.mouse.click(200, 200)

    await p.click('#tools .chip'); await p.waitForTimeout(150)
    const sheet = await rect('#panels')
    check('phone: the colour chip opens the Colour sheet from the bottom', await p.evaluate(() => document.body.classList.contains('card-color')) && sheet.b >= vh - 1 && sheet.w >= W - 1 && sheet.h > 150 && await p.isVisible('#panels > section[aria-label="Color"]'), JSON.stringify(sheet))
    await shot('tp-6-phone-colour-sheet')
    // swipe the grab handle down
    const g = await rect('#panels > .grab')
    await touches(p, [line(g.x + 20, g.y + 2, g.x + 20, g.y + 120)])
    await p.waitForTimeout(200)
    check('…a swipe down closes it', !(await p.evaluate(() => document.body.classList.contains('card-open'))))

    await p.click('#railPanel'); await p.waitForTimeout(150)
    check('phone: Layers opens as a bottom sheet', await p.evaluate(() => document.body.classList.contains('card-main')) && (await rect('#panels')).b >= vh - 1)
    await shot('tp-7-phone-layers-sheet')
    check('…showing the layers, not the colours', await p.isVisible('#panelLayers') && !(await p.isVisible('#panels > section[aria-label="Color"]')))
    const nBefore = await strokes(p)
    await gesture(p, '#stage', [{ id: 64, type: 'touch', pts: line(s.x + 100, s.y + 120, s.x + 200, s.y + 140) }])
    check('…a touch beside the sheet closes it, and draws nothing', !(await p.evaluate(() => document.body.classList.contains('card-open'))) && await strokes(p) === nBefore)

    // wheel on a phone fits
    const bb = await rect('#tool-brush')
    await p.evaluate(([x, y]) => document.getElementById('tool-brush').dispatchEvent(new PointerEvent('pointerdown', { pointerId: 63, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: y, bubbles: true })), [bb.x + bb.w / 2, bb.y + bb.h / 2])
    await p.waitForTimeout(550)
    const wr = await rect('#brushWheel')
    check('phone: the wheel opens from the Brush button and fits the screen', wr && wr.x >= 0 && wr.r <= W + 1, JSON.stringify(wr))
    await shot('tp-8-phone-wheel')
    await p.evaluate(([x, y]) => document.getElementById('tool-brush').dispatchEvent(new PointerEvent('pointerup', { pointerId: 63, pointerType: 'touch', button: 0, buttons: 0, clientX: x, clientY: y, bubbles: true })), [bb.x + bb.w / 2, bb.y + bb.h / 2])
    await p.waitForTimeout(80)
    check('…let go in the middle keeps the brush', !(await p.isVisible('#brushWheel')) && await p.evaluate(() => drampt.state.brush.preset) === 'round')

    // Send sheet
    await p.click('#send'); await p.waitForTimeout(150)
    check('phone: Send opens a sheet with a note', await p.isVisible('.sendsheet') && await p.isVisible('#sendNote'))
    await shot('tp-9-phone-send-sheet')
    await p.click('#sendCancel'); await p.waitForTimeout(80)
    check('…Cancel closes it without sending', !(await p.isVisible('.sendsheet')))
    check('phone (2D): no page errors', errors.length === 0, errors.join(' | '))

    // ---- 3D on a phone
    const webgl = await p.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
    if (!webgl) { console.log('STOP  WebGL is not available in this browser, so the 3D part cannot run.'); await b.close(); process.exit(2) }
    await p.click('#mode3d'); await p.waitForTimeout(1200)
    check('phone 3D: drawn at no more than 1.5× pixels', await p.evaluate(() => drampt3d.renderer.getPixelRatio()) <= 1.5, String(await p.evaluate(() => drampt3d.renderer.getPixelRatio())))
    const d0 = await p.evaluate(() => drampt3d.descs().length)
    await p.evaluate(() => drampt3d.addPrimitive('box')); await p.waitForTimeout(200)
    const d1 = await p.evaluate(() => drampt3d.descs().length)
    const c = await rect('#stage3d')
    await touches(p, [[[c.x + 150, c.y + 200]], [[c.x + 220, c.y + 200]]])
    check('phone 3D: a two-finger tap undoes', await p.evaluate(() => drampt3d.descs().length) === d0, `${d0} → ${d1} → ${await p.evaluate(() => drampt3d.descs().length)}`)
    await touches(p, [[[c.x + 150, c.y + 200]], [[c.x + 220, c.y + 200]], [[c.x + 290, c.y + 200]]])
    check('phone 3D: a three-finger tap redoes', await p.evaluate(() => drampt3d.descs().length) === d1)

    // double tap a piece: Edit mode
    const box = await p.evaluate(() => drampt3d.descs().at(-1).id)
    await p.evaluate(() => drampt3d.select([])); await p.keyboard.press('f').catch(() => {}); await p.waitForTimeout(300)
    const at = await p.evaluate(id => {
      const o = drampt3d.objects.get(id), m = o.children.find(c => c.isMesh); m.updateMatrixWorld()
      const v = m.position.clone().set(0, 0, 0).applyMatrix4(m.matrixWorld).project(drampt3d.camera()), r = drampt3d.renderer.domElement.getBoundingClientRect()
      return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height] }, box)
    await touches(p, [[at]])
    await p.waitForTimeout(60)
    await touches(p, [[at]])
    await p.waitForTimeout(250)
    check('phone 3D: a double tap on a piece opens Edit mode', await p.evaluate(() => drampt3d.edit().active))
    await shot('tp-10-phone-3d-edit')
    await p.keyboard.press('Escape'); await p.waitForTimeout(100)

    // walk with the stick
    await p.evaluate(() => drampt3d.select([]))
    await p.evaluate(() => drampt3d.cameraTools().startWalk()); await p.waitForTimeout(150)
    check('phone 3D: walking shows the stick', await p.isVisible('#walkStick'))
    const st = await rect('#walkStick')
    const w0 = await p.evaluate(() => drampt3d.camera().position.toArray())
    {
      const cdp = await p.context().newCDPSession(p), x = st.x + st.w / 2, y = st.y + st.h / 2
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 0 }] })
      for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 10, id: 0 }] })
      await p.waitForTimeout(600)
      await shot('tp-11-phone-walk')
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach()
    }
    const w1 = await p.evaluate(() => drampt3d.camera().position.toArray())
    check('…pushing it up walks forward', Math.hypot(w1[0] - w0[0], w1[2] - w0[2]) > 40, `${w0.map(Math.round)} → ${w1.map(Math.round)}`)
    await p.evaluate(() => drampt3d.cameraTools().stopWalk()); await p.waitForTimeout(100)
    check('…and it goes when walking stops', !(await p.isVisible('#walkStick')))
    await p.click('#mode2d'); await p.waitForTimeout(400)
    check('phone: no page errors', errors.length === 0, errors.join(' | '))
    await ctx.close()
  }

  // =========================================== a desktop is unchanged
  {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } })
    const p = await ctx.newPage()
    await p.goto(URL); await p.waitForTimeout(500)
    const body = await p.evaluate(() => [...document.body.classList])
    check('desktop: no touch or phone layout, no ↶ ↷ buttons', !body.includes('touch') && !body.includes('phone') && !(await p.isVisible('#undoBtn')))
    await ctx.close()
  }

  await b.close()
  const passed = results.filter(Boolean).length
  console.log(`${passed}/${results.length} passed`)
  process.exit(passed === results.length ? 0 : 1)
})()
