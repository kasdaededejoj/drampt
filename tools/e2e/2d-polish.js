// 0.8.0 2D polish: Shift straight lines, Alt + right-drag brush size, Direct Selection
// symmetry and core points, Simplify, T for Free Transform, X and Delete, layer upgrades.
// Usage: node tools/e2e/2d-polish.js <out folder>   (drampt server running on 47717)
const { chromium } = require('playwright')
const out = process.argv[2]
const checks = []
const check = (name, ok, detail = '') => { checks.push([ok, name, detail]); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`) }

;(async () => {
  const b = await chromium.launch()
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
  await ctx.addInitScript(() => { try { localStorage.setItem('drampt.layout', 'full') } catch (_) { /* fine */ } })   // these tests use the Full layout
  const p = await ctx.newPage()
  const errors = []; p.on('pageerror', e => errors.push(e.message))
  await p.goto('http://127.0.0.1:47717/'); await p.waitForTimeout(500)
  await p.click('#newSheet')

  const box = async () => (await p.$('#stage')).boundingBox()
  const toPage = async (x, y) => { const bx = await box(); const v = await p.evaluate(([x, y]) => { const v = drampt.project.view.projectToView(new paper.Point(x, y)); return [v.x, v.y] }, [x, y]); return [bx.x + v[0], bx.y + v[1]] }
  const move = async (x, y, steps = 1) => { const [a, c] = await toPage(x, y); await p.mouse.move(a, c, { steps }) }
  const stroke = async (pts, steps = 8) => {
    await move(...pts[0]); await p.mouse.down()
    for (const pt of pts.slice(1)) await move(...pt, steps)
    await p.mouse.up()
  }
  const items = () => p.evaluate(() => drampt.layer().children.map(i => ({ kind: i.data.kind, uid: i.data.uid, spine: i.data.spine ? i.data.spine.segs.length : 0,
    b: [Math.round(i.bounds.x), Math.round(i.bounds.y), Math.round(i.bounds.width), Math.round(i.bounds.height)] })))
  const status = () => p.textContent('#status')

  // ---- 1. Shift straight lines
  await p.keyboard.press('b')
  await stroke([[200, 200], [300, 240], [400, 200]])
  let n = (await items()).length
  await p.keyboard.down('Shift'); await move(400, 600); await p.mouse.down(); await p.mouse.up(); await p.keyboard.up('Shift')
  let list = await items()
  const line = list.at(-1)
  check('Shift-click draws one straight stroke from the last stroke\'s end', list.length === n + 1 && line.b[1] <= 205 && line.b[1] + line.b[3] >= 595 && line.b[2] < 30, JSON.stringify(line.b))
  n = list.length
  await p.keyboard.down('Shift')
  await move(200, 800); await p.mouse.down()
  for (const [x, y] of [[230, 806], [300, 795], [400, 810], [520, 792], [700, 804]]) await move(x, y, 4)
  await p.mouse.up(); await p.keyboard.up('Shift')
  list = await items()
  const level = list.at(-1)
  check('Shift-drag stays level', list.length === n + 1 && level.b[3] <= 16 && level.b[2] >= 480, JSON.stringify(level.b))
  await p.screenshot({ path: out + '/polish-1-shift-lines.png' })

  // ---- 1b. Alt + right-drag: arrows round the pen tip (1.1.11): → ← size, ↑ ↓ Smoothing, ↗ ↙ opacity
  await p.evaluate(() => { window.__ctx = null; document.addEventListener('contextmenu', e => { window.__ctx = e.defaultPrevented }) })
  const size0 = await p.evaluate(() => drampt.state.presets.round.size)
  const op0 = await p.evaluate(() => drampt.state.presets.round.opacity)
  const sm0 = await p.evaluate(() => drampt.state.presets.round.smoothing)
  n = (await items()).length
  await move(700, 400)
  const [hx, hy] = await toPage(700, 400)
  const arrowsNow = () => p.evaluate(() => { const a = document.getElementById('penArrows'); if (!a) return null
    return { arrows: [...a.querySelectorAll('.pa')].map(e => e.textContent).join(''), labels: Object.fromEntries([...a.querySelectorAll('.pl')].map(e => [e.dataset.axis, e.textContent])),
      lit: [...a.querySelectorAll('.pa.lit')].map(e => e.dataset.axis).join(''), sample: !!a.querySelector('.psample:not([hidden])') } })
  await p.keyboard.down('Alt'); await p.mouse.down({ button: 'right' })
  const first = await arrowsNow()
  check('Alt + right-click: the arrows appear at once, each setting named', !!first && first.arrows === '→←↑↓↗↙' && /^Size/.test(first.labels.h) && /^Smoothing/.test(first.labels.v) && /^Opacity/.test(first.labels.d), JSON.stringify(first))
  await p.mouse.move(hx + 150, hy, { steps: 6 })
  const mid = await p.evaluate(() => drampt.state.presets.round.size)
  await p.waitForTimeout(80)
  const during = await arrowsNow()
  await p.screenshot({ path: out + '/polish-2-brush-resize.png' })
  await p.mouse.move(hx + 150, hy - 60, { steps: 4 })
  const drift = await p.evaluate(() => ({ ...drampt.state.presets.round }))
  await p.mouse.up({ button: 'right' }); await p.keyboard.up('Alt')
  check('→ makes the brush bigger', mid >= size0 * 1.8, `${size0} → ${mid}px`)
  check('…its arrow lights, its label shows the value, and a sample of the brush shows', during.lit === 'hh' && during.labels.h === `Size ${mid} px` && during.sample, JSON.stringify(during))
  check('drifting up while sizing leaves Smoothing and opacity alone (one at a time)', drift.smoothing === sm0 && drift.opacity === op0, JSON.stringify(drift))
  check('no stroke drawn, no context menu, the arrows gone', (await items()).length === n && (await p.evaluate(() => window.__ctx)) !== false && !(await p.$('#penArrows')))
  const optSize = await p.inputValue('#opt-size')
  check('the options bar slider follows', Number(optSize) === mid, optSize)
  await p.keyboard.down('Alt'); await p.mouse.down({ button: 'right' }); await p.mouse.move(hx - 120, hy, { steps: 5 })
  const smaller = await p.evaluate(() => drampt.state.presets.round.size)
  await p.keyboard.press('Escape'); await p.mouse.up({ button: 'right' }); await p.keyboard.up('Alt')
  check('← makes it smaller; Esc puts it back', smaller < mid && (await p.evaluate(() => drampt.state.presets.round.size)) === mid, `${mid} → ${smaller} → ${await p.evaluate(() => drampt.state.presets.round.size)}`)
  const drag = async (ddx, ddy) => {
    await p.keyboard.down('Alt'); await p.mouse.down({ button: 'right' })
    await p.mouse.move(hx + ddx, hy + ddy, { steps: 6 })
    const r = await p.evaluate(() => { const ps = drampt.state.presets.round; return { size: ps.size, opacity: ps.opacity, smoothing: ps.smoothing } })
    await p.mouse.up({ button: 'right' }); await p.keyboard.up('Alt'); await p.mouse.move(hx, hy)
    return r
  }
  await p.evaluate(() => { drampt.state.presets.round.opacity = 100; drampt.state.presets.round.smoothing = 50 })
  await p.mouse.move(hx, hy)
  const up = await drag(10, -120)
  check('↑ changes the Smoothing only', up.smoothing === 100 && up.size === mid && up.opacity === 100, JSON.stringify(up))
  const down = await drag(-8, 80)
  check('…↓ lowers it', down.smoothing < up.smoothing && down.size === mid, `${up.smoothing} → ${down.smoothing}`)
  await p.evaluate(() => { drampt.state.presets.round.opacity = 40; drampt.state.presets.round.smoothing = 50 })
  const ne = await drag(90, -90)
  await p.screenshot({ path: out + '/polish-2b-brush-smoothing.png' })
  check('↗ changes the opacity only', ne.opacity > 40 && ne.size === mid && ne.smoothing === 50, JSON.stringify(ne))
  const sw = await drag(-70, 70)
  check('…↙ lowers it', sw.opacity < ne.opacity && sw.size === mid, `${ne.opacity} → ${sw.opacity}`)
  await p.evaluate(() => { drampt.state.presets.round.smoothing = 50; drampt.state.presets.round.opacity = 100 })
  // as in Photoshop, the width follows the pen evenly: back left takes off what right added
  await p.evaluate(() => { drampt.state.presets.round.size = 100 })
  const wider = (await drag(30, 0)).size
  await p.evaluate(() => { drampt.state.presets.round.size = 100 })
  const thinner = (await drag(-30, 0)).size
  check('→ and ← change the width by the same amount (symmetrical, as Photoshop)', wider > 100 && Math.abs((wider - 100) - (100 - thinner)) <= 1, `100 → ${wider} / ${thinner}`)
  await p.evaluate(() => { drampt.state.presets.round.size = 8 })
  const far = (await drag(200, 0)).size
  check('…and speeds up the further you go: one 200 px drag takes 8 px to the largest, 300', far === 300, `8 → ${far}`)
  await p.evaluate(() => { drampt.state.presets.round.size = 100 })
  const fine = (await drag(14, 0)).size
  check('…while a small move is a fine change', fine > 100 && fine < 140, `100 → ${fine}`)
  await p.evaluate(m => { drampt.state.presets.round.size = m }, mid)
  // a pen with its side button set to right-click (buttons 2), Alt held, moving right
  const penSize = await p.evaluate(() => {
    const c = document.getElementById('stage'), r = c.getBoundingClientRect()
    const ev = (type, x, buttons) => new PointerEvent(type, { pointerId: 7, pointerType: 'pen', isPrimary: true, button: type === 'pointerdown' ? 2 : -1, buttons,
      clientX: r.left + x, clientY: r.top + 400, pressure: 0.5, altKey: true, bubbles: true })
    drampt.state.presets.round.size = 20
    const before = drampt.state.presets.round.size
    c.dispatchEvent(ev('pointerdown', 300, 2)); c.dispatchEvent(ev('pointermove', 370, 2)); c.dispatchEvent(ev('pointerup', 370, 0))
    return [before, drampt.state.presets.round.size]
  })
  check('a pen side button (buttons 2) with Alt: → sizes too', penSize[1] > penSize[0], penSize.join(' → '))
  await p.evaluate(s => { drampt.state.presets.round.size = s; drampt.state.presets.round.opacity = 100 }, size0)

  // ---- 3. T opens Free Transform
  await p.keyboard.press('v')
  await p.keyboard.press('t')
  check('T opens Free Transform', !!(await p.$('#ft-commit')))
  await p.keyboard.press('Escape')
  check('Esc closes it', !(await p.$('#ft-commit')))
  // Alt-drag a side handle: it resizes from the centre, both sides at once (as Photoshop)
  {
    const it = await p.evaluate(() => { const i = drampt.layer().lastChild; drampt.select([i]); const b = i.bounds; return { l: b.left, r: b.right, cx: b.center.x, cy: b.center.y } })
    await p.keyboard.press('t'); await p.waitForTimeout(100)
    const [x0, y0] = await toPage(it.r, it.cy)
    await p.keyboard.down('Alt'); await p.mouse.move(x0, y0); await p.mouse.down(); await p.mouse.move(x0 + 60, y0, { steps: 6 }); await p.mouse.up(); await p.keyboard.up('Alt')
    await p.keyboard.press('Enter'); await p.waitForTimeout(100)
    const b1 = await p.evaluate(() => { const b = drampt.layer().lastChild.bounds; return { l: b.left, r: b.right, cx: b.center.x } })
    check('Free Transform: Alt-drag a side resizes from the centre, both sides (as Photoshop)', b1.r > it.r + 20 && b1.l < it.l - 20 && Math.abs(b1.cx - it.cx) < 1.5, `${JSON.stringify(it)} → ${JSON.stringify(b1)}`)
    await p.keyboard.press('Control+z'); await p.waitForTimeout(100)
  }

  // ---- 4. Core points: a brush stroke shows a few spine anchors; dragging one reshapes it
  await p.click('#newSheet')
  await p.keyboard.press('b')
  await stroke([[200, 500], [350, 380], [500, 330], [650, 380], [800, 500]], 10)
  const st = (await items()).at(-1)
  check('a new brush stroke stores its spine', st.spine >= 2, `${st.spine} anchors`)
  await p.keyboard.press('a')
  await move(500, 335); await p.mouse.down(); await p.mouse.up()
  const shown = await p.evaluate(() => drampt.spineInfo())
  check('Direct Selection shows ≤ 12 core points', shown && shown.points <= 12 && shown.points >= 2, JSON.stringify(shown))
  const outlinePts = await p.evaluate(() => { const it = drampt.layer().children.at(-1); return it.segments ? it.segments.length : 0 })
  check('…instead of the outline\'s many', outlinePts > 30, `${outlinePts} outline points`)
  const anchor = await p.evaluate(() => { const s = drampt.spineInfo(); return s.anchors[Math.floor(s.anchors.length / 2)] })
  const before = (await items()).at(-1).b
  await move(anchor[0], anchor[1]); await p.mouse.down(); await move(anchor[0], anchor[1] - 150, 6); await p.mouse.up()
  const after = (await items()).at(-1).b
  check('dragging a core point reshapes the outline', after[1] < before[1] - 100, `top ${before[1]} → ${after[1]}`)
  await p.screenshot({ path: out + '/polish-3-core-points.png' })
  // Stroke width
  await p.evaluate(() => { const el = document.getElementById('opt-width'); el.value = 250; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')) })
  const wide = (await items()).at(-1).b
  check('Stroke width scales the stroke', wide[3] > after[3] + 5, `${after[3]} → ${wide[3]}`)
  // Delete removes only the picked point
  const k0 = (await p.evaluate(() => drampt.spineInfo())).points
  const a2 = (await p.evaluate(() => drampt.spineInfo())).anchors[1]
  await move(a2[0], a2[1]); await p.mouse.down(); await p.mouse.up()
  await p.keyboard.press('Delete')
  const k1 = await p.evaluate(() => drampt.spineInfo())
  check('Delete on a picked point removes only it', k1 && k1.points === k0 - 1 && (await items()).length === 1, `${k0} → ${k1 && k1.points}`)

  // ---- 5. Simplify a path without a spine (a stroke from before 0.8.0)
  await p.keyboard.press('b')
  await stroke([[200, 900], [400, 1000], [600, 900], [800, 1000]], 12)
  await p.evaluate(() => { delete drampt.layer().children.at(-1).data.spine })
  await p.keyboard.press('a')
  const onOld = await p.evaluate(() => { const pt = drampt.layer().children.at(-1).segments[5].point; return [pt.x, pt.y] })
  await move(...onOld)
  await p.mouse.down(); await p.mouse.up()
  const pts0 = await p.evaluate(() => drampt.pointsOfSelected())
  await p.click('#opt-simplify').catch(() => {})
  const pts1 = await p.evaluate(() => drampt.pointsOfSelected())
  check('Simplify reduces a path\'s points', pts1 > 0 && pts1 < pts0 * 0.8, `${pts0} → ${pts1}`)

  // ---- 6. Direct Selection symmetry: one pen path crossing the centre line (x 600)
  await p.click('#newSheet')
  await p.keyboard.press('p')
  for (const [x, y] of [[420, 300], [600, 260], [780, 300], [760, 700], [440, 700]]) { await move(x, y); await p.mouse.down(); await p.mouse.up() }
  await move(420, 300); await p.mouse.down(); await p.mouse.up()       // close
  await p.keyboard.press('a')
  if (!(await p.evaluate(() => drampt.state.symmetry))) await p.click('#opt-symmetry').catch(async () => { await move(420, 300); await p.mouse.down(); await p.mouse.up(); await p.click('#opt-symmetry') })
  await move(420, 300); await p.mouse.down(); await move(360, 330, 6); await p.mouse.up()
  const segs = await p.evaluate(() => drampt.layer().children.at(-1).segments.map(s => [Math.round(s.point.x), Math.round(s.point.y)]))
  const right = segs.find(([x, y]) => x > 700 && y < 400)
  check('dragging a point moves its mirror partner in the same path', right && Math.abs(right[0] - 840) <= 2 && Math.abs(right[1] - 330) <= 2, JSON.stringify(segs))
  const mid0 = segs.find(([x, y]) => y < 280)
  await move(600, 260); await p.mouse.down(); await move(640, 230, 4); await p.mouse.up()
  const top = await p.evaluate(() => { const s = drampt.layer().children.at(-1).segments.find(s => s.point.y < 250); return s && [Math.round(s.point.x), Math.round(s.point.y)] })
  check('a point on the centre line stays on it', top && top[0] === 600 && top[1] < 240, JSON.stringify([mid0, top]))
  await p.screenshot({ path: out + '/polish-4-direct-symmetry.png' })

  // ---- 7. Pen: Backspace takes back the last point
  await p.keyboard.press('p')
  for (const [x, y] of [[200, 1000], [300, 1100], [400, 1000]]) { await move(x, y); await p.mouse.down(); await p.mouse.up() }
  await p.keyboard.press('Backspace')
  await p.keyboard.press('Enter')
  const penPts = await p.evaluate(() => drampt.layer().children.at(-1).segments.length)
  check('Pen: Backspace removes the last point placed', penPts === 2, `${penPts} points`)

  // ---- 8. X and the scope
  await p.keyboard.press('s')
  await stroke([[300, 300], [900, 900]])
  check('a scope is set', !!(await p.evaluate(() => drampt.doc.scope)))
  await p.keyboard.press('x')
  check('X in the Scope tool clears the scope', !(await p.evaluate(() => drampt.doc.scope)))
  await stroke([[300, 300], [900, 900]])
  await p.keyboard.press('b')
  const c0 = await p.evaluate(() => drampt.state.color)
  await p.keyboard.press('x')
  check('X in other tools swaps black and white (and keeps the scope)', (await p.evaluate(() => drampt.state.color)) !== c0 && !!(await p.evaluate(() => drampt.doc.scope)))
  await p.keyboard.press('x')
  await p.keyboard.press('Shift+X')
  check('Shift+X clears the scope from any tool', !(await p.evaluate(() => drampt.doc.scope)), await status())

  // ---- 9. Layers
  await p.click('#newSheet')
  await p.keyboard.press('b')
  await p.evaluate(() => { drampt.state.presets.round.size = 40 })
  await stroke([[200, 300], [1000, 300]], 10)
  await p.click('#layerNew')
  await stroke([[200, 700], [1000, 700]], 10)
  await p.waitForTimeout(500)
  const thumbInk = await p.evaluate(() => [...document.querySelectorAll('#layerList canvas.thumb')].map(c => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let dark = 0
    for (let i = 0; i < d.length; i += 4) if (d[i] < 128) dark++
    return dark
  }))
  check('each layer row has a thumbnail of its contents', thumbInk.length === 2 && thumbInk.every(v => v > 0), JSON.stringify(thumbInk))
  const names = () => p.evaluate(() => [...document.querySelectorAll('#layerList li .name')].map(e => e.textContent))
  const n0 = await names()
  await p.locator('#layerList li').nth(1).dragTo(p.locator('#layerList li').nth(0), { targetPosition: { x: 60, y: 3 } })
  const n1 = await names()
  check('dragging a row reorders the layers', n1[0] === n0[1] && n1[1] === n0[0], `${n0} → ${n1}`)
  await p.click('#layerDuplicate')
  const n2 = await names()
  check('Duplicate layer adds a copy', n2.length === 3 && n2.some(n => /copy$/.test(n)), n2.join(', '))
  await p.selectOption('#layerBlend', 'multiply')
  const svg = await p.evaluate(() => drampt.toSvg())
  check('a layer\'s blend mode is in the SVG', /mix-blend-mode:\s*multiply/.test(svg))
  const pdfText = await p.evaluate(async () => { const blob = await drampt.sheetToPdf(); return new TextDecoder('latin1').decode(await blob.arrayBuffer()) })
  check('…and in the PDF', /\/BM \/Multiply/.test(pdfText))
  const items0 = await p.evaluate(() => drampt.allItems())
  await p.click('#layerMerge')
  const n3 = await names()
  check('Merge down joins the layer into the one below, keeping its items', n3.length === 2 && (await p.evaluate(() => drampt.allItems())) === items0, `${n3} items ${items0}`)
  await p.click('#layerGroup')
  const n4 = await p.evaluate(() => [...document.querySelectorAll('#layerList li')].map(li => (li.classList.contains('group') ? 'G:' : li.classList.contains('inside') ? '  ' : '') + li.querySelector('.name').textContent))
  check('Group puts the layer in a group', n4.some(t => t.startsWith('G:')) && n4.some(t => t.startsWith('  ')), JSON.stringify(n4))
  await p.locator('#layerList li.group .vis').click()
  check('hiding the group hides what is inside', !(await p.evaluate(() => drampt.toSvg().includes('<path'))) || (await p.evaluate(() => drampt.visibleItems())) < items0, String(await p.evaluate(() => drampt.visibleItems())))
  await p.locator('#layerList li.group .vis').click()
  await p.locator('#layerList li:not(.group)').first().click({ modifiers: ['Alt'] })
  const sel = await p.evaluate(() => drampt.selectionCount())
  check('Alt-click on a layer row selects its contents with Move', sel > 0 && (await p.evaluate(() => drampt.state.tool)) === 'move', `${sel} selected`)
  await p.screenshot({ path: out + '/polish-5-layers.png' })
  await p.locator('#panelLayers').screenshot({ path: out + '/polish-5b-layers-panel.png' })
  // undo and reload keep groups
  await p.reload(); await p.waitForTimeout(600)
  const n5 = await p.evaluate(() => [...document.querySelectorAll('#layerList li')].map(li => li.className))
  check('groups survive a reload', n5.some(c => c.includes('group')), JSON.stringify(n5))

  // ---- Hold Z and move up or down to zoom (any tool); a tap picks the Zoom tool
  await p.keyboard.press('b')
  const zoom = () => p.evaluate(() => drampt.project.view.zoom)
  await move(600, 800)
  const z0 = await zoom(), countZ = (await items()).length
  await p.keyboard.down('z')
  { const [x, y] = await toPage(600, 800); await p.mouse.move(x, y - 160, { steps: 8 }) }
  const z1 = await zoom()
  await p.keyboard.up('z')
  check('hold Z and move up zooms in, with no stroke drawn', z1 > z0 * 1.8 && (await items()).length === countZ, `${z0.toFixed(2)} → ${z1.toFixed(2)}`)
  check('…and the tool stays the Brush', (await p.evaluate(() => drampt.state.tool)) === 'brush')
  await p.keyboard.down('z')
  { const box0 = await box(); await p.mouse.move(box0.x + 500, box0.y + 300); await p.mouse.move(box0.x + 500, box0.y + 500, { steps: 8 }) }
  await p.keyboard.up('z')
  check('…and moving down zooms out', (await zoom()) < z1 * 0.6, `${z1.toFixed(2)} → ${(await zoom()).toFixed(2)}`)
  await p.keyboard.press('z')
  check('a tap of Z picks the Zoom tool', (await p.evaluate(() => drampt.state.tool)) === 'zoom')
  { const box0 = await box(); const z2 = await zoom(); await p.mouse.move(box0.x + 500, box0.y + 400); await p.mouse.down(); await p.mouse.move(box0.x + 500, box0.y + 250, { steps: 6 }); await p.mouse.up()
    check('the Zoom tool zooms smoothly on a drag up', (await zoom()) > z2 * 1.5, `${z2.toFixed(2)} → ${(await zoom()).toFixed(2)}`) }

  check('no page errors', errors.length === 0, errors.join(' | '))
  await b.close()
  const failed = checks.filter(c => !c[0]).length
  console.log(`\n${checks.length - failed}/${checks.length} passed`)
  process.exit(failed ? 1 : 0)
})()
