// 1.1.8 Ink: drawing in 3D with lines that stay lines. The Draw tool's Ink kind (the default):
// strokes are flat ink lines in space; a stroke that starts or ends on a line joins it at its
// depth (from one line to another, it lies between them); on a piece it follows the surface;
// Shift keeps the sheet; E erases; Forms still makes forms. Exports, Properties, Edit mode.
// Usage: node tools/e2e/ink-3d.js <out folder>   (needs WebGL; stops, never fakes a pass, without it)
const { chromium } = require('playwright')
const out = process.argv[2]
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`) }

;(async () => {
  const b = await chromium.launch()
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, acceptDownloads: true })
  await ctx.addInitScript(() => { try { localStorage.setItem('drampt.layout', 'full') } catch (_) { /* fine */ } })
  const p = await ctx.newPage()
  const errors = []; p.on('pageerror', e => { errors.push(e.message); console.log('PAGE ERROR', e.message) })
  await p.goto('http://127.0.0.1:47717/'); await p.waitForTimeout(400)
  if (!await p.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))) { console.log('STOP  no WebGL'); process.exit(2) }
  await p.evaluate(() => { localStorage.removeItem('drampt.scene.v1'); localStorage.removeItem('drampt.draw3d.v1'); localStorage.setItem('drampt.mode', '2d') })
  await p.reload(); await p.waitForTimeout(500)
  await p.click('#mode3d'); await p.waitForTimeout(1000)

  const inks = () => p.evaluate(() => drampt3d.descs().filter(d => d.type === 'ink').map(d => ({ id: d.id, mirror: d.mirror, color: d.material.color,
    pts: d.tube.pts.map(q => q.map((v, i) => v + d.position[i])), r: d.tube.r })))
  const all = () => p.evaluate(() => drampt3d.descs().map(d => ({ id: d.id, type: d.type })))
  const toPage = w => p.evaluate(w => { const T = drampt3d.THREE, v = new T.Vector3(...w).project(drampt3d.camera()), r = drampt3d.renderer.domElement.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height] }, w)
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  const stroke = async (pts, opts = {}) => {
    if (opts.shift) await p.keyboard.down('Shift')
    await p.mouse.move(...pts[0]); await p.mouse.down()
    for (const q of pts.slice(1)) await p.mouse.move(...q, { steps: 3 })
    await p.mouse.up(); if (opts.shift) await p.keyboard.up('Shift')
    await p.waitForTimeout(200)
  }
  const line = (a, b, n = 12) => Array.from({ length: n + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n])
  const square = (cx, cy, h) => [[cx - h, cy - h], ...line([cx - h, cy - h], [cx + h, cy - h]).slice(1), ...line([cx + h, cy - h], [cx + h, cy + h]).slice(1),
    ...line([cx + h, cy + h], [cx - h, cy + h]).slice(1), ...line([cx - h, cy + h], [cx - h, cy - h + 2]).slice(1)]
  const setView = async v => { await p.evaluate(v => drampt3d.setView(v), v); await p.waitForTimeout(350) }

  // ---- 1. Ink is the default
  await p.keyboard.press('d'); await p.waitForTimeout(200)
  check('D picks Draw, and Ink is the default kind', await p.evaluate(() => drampt3d.tool() === 'draw' && drampt3d.draw().options.kind === 'ink') &&
    await p.getAttribute('#draw3d-kind-ink', 'aria-pressed') === 'true' && !!(await p.$('#draw3d-ink')) && !!(await p.$('#draw3d-snap')) && !(await p.$('#draw3d-form-inflate')))
  await p.screenshot({ path: out + '/ink-1-options.png', clip: { x: 0, y: 0, width: 1440, height: 120 } })
  check('No mirror planes while Ink symmetry is off', (await p.evaluate(() => drampt3d.symPlanesShown())).length === 0)

  // ---- 2. a closed square in the Front view stays a line: on the sheet, not selected, flat ink
  await setView('front')
  const bx = await (await p.$('#stage3d')).boundingBox(), C = [bx.x + bx.width / 2, bx.y + bx.height / 2]
  await stroke(square(C[0], C[1], 110))
  let L = await inks(), types = (await all()).map(d => d.type)
  check('A closed outline stays a line (Ink, not a form)', L.length === 1 && !types.some(t => ['inflate', 'extrude', 'revolve'].includes(t)), types.join(','))
  const sq = L[0]
  const zs = sq.pts.map(q => q[2])
  check('It lies flat on the sheet (one depth, facing you)', Math.max(...zs) - Math.min(...zs) < 0.05, `z ${Math.min(...zs).toFixed(2)}…${Math.max(...zs).toFixed(2)}`)
  check('As wide as Width (1 cm to start)', Math.abs(Math.max(...sq.r) * 2 - 1) < 0.02, `${Math.max(...sq.r) * 2}`)
  check('New lines are not selected (the sheet and mirrors stay put)', (await p.evaluate(() => drampt3d.selected().length)) === 0)
  check('Ink is a real 3D line: lit and shaded, with shadows and a finish (satin)', await p.evaluate(id => { const m = drampt3d.objects.get(id).children[0], d = drampt3d.descs().find(x => x.id === id); return !m.material.isMeshBasicMaterial && m.castShadow && d.material.finish === 'satin' }, sq.id))
  check('It takes the current colour', /^#[0-9a-f]{6}$/i.test(sq.color), sq.color)

  // ---- 3. hover: a ring shows where a stroke would join
  const corner = sq.pts.reduce((a, q) => (q[0] + q[1] > a[0] + a[1] ? q : a))          // the top right
  let at = await toPage(corner)
  await p.mouse.move(at[0] + 4, at[1] + 3); await p.waitForTimeout(100)
  check('Hovering near a line shows the join ring', await p.evaluate(() => { const c = document.querySelector('#draw3dLine .snap'); return +c.getAttribute('r') > 0 && c.classList.contains('join') }))
  await p.mouse.move(C[0], C[1]); await p.waitForTimeout(80)
  check('…and hides it away from lines', await p.evaluate(() => +document.querySelector('#draw3dLine .snap').getAttribute('r') === 0))

  // ---- 4. from the side, a stroke from the corner goes back in depth
  await setView('right')
  at = await toPage(corner)
  await stroke(line(at, [at[0] + 160, at[1]]))
  L = await inks()
  const depth = L.find(l => l.id !== sq.id)
  const zd = depth.pts.map(q => q[2])
  check('A stroke started on a line joins it exactly', dist(depth.pts[0], corner) < 0.05, `${dist(depth.pts[0], corner).toFixed(3)} cm`)
  check('…and, drawn from the side, it goes into depth', Math.max(...zd) - Math.min(...zd) > 20 && Math.max(...depth.pts.map(q => Math.abs(q[0] - corner[0]))) < 0.05,
    `z span ${(Math.max(...zd) - Math.min(...zd)).toFixed(1)} cm`)

  // ---- 5. from one line to another: it lies between them, both ends joined
  await setView('persp'); await p.evaluate(() => drampt3d.frame()); await p.waitForTimeout(300)
  const far = depth.pts.at(-1)
  const other = sq.pts.reduce((a, q) => (q[1] - q[0] > a[1] - a[0] ? q : a))         // the top left
  const A = await toPage(far), B = await toPage(other)
  await stroke(line(A, B, 16).map(([x, y], i, arr) => [x, y - Math.sin(i / (arr.length - 1) * Math.PI) * 25]))
  L = await inks()
  const bridge = L.at(-1)
  check('A stroke from one line to another joins both ends', dist(bridge.pts[0], far) < 0.05 && dist(bridge.pts.at(-1), other) < 0.05,
    `${dist(bridge.pts[0], far).toFixed(3)}, ${dist(bridge.pts.at(-1), other).toFixed(3)}`)
  const zb = bridge.pts.map(q => q[2])
  check('…and runs between their depths', Math.min(...zb) <= Math.min(far[2], other[2]) + 0.5 && Math.max(...zb) >= Math.max(far[2], other[2]) - 0.5)

  // ---- 6. Shift keeps the last sheet
  const bx2 = await (await p.$('#stage3d')).boundingBox()
  const sheet = await p.evaluate(() => drampt3d.draw().sheet)
  await stroke(line([bx2.x + 200, bx2.y + 150], [bx2.x + 330, bx2.y + 210]), { shift: true })
  L = await inks()
  const kept = L.at(-1)
  const off = (q, P) => Math.abs((q[0] - P.o[0]) * P.n[0] + (q[1] - P.o[1]) * P.n[1] + (q[2] - P.o[2]) * P.n[2])
  check('The joined line set the sheet: through both its ends', off(bridge.pts[0], sheet) < 0.05 && off(bridge.pts.at(-1), sheet) < 0.05)
  check('Shift draws on that sheet', Math.max(...kept.pts.map(q => off(q, sheet))) < 0.05, `${Math.max(...kept.pts.map(q => off(q, sheet))).toFixed(3)} cm off`)
  await p.screenshot({ path: out + '/ink-2-joined.png' })

  // ---- 7. Join lines off: a stroke near a line doesn't join it
  await p.click('#draw3d-snap'); await p.waitForTimeout(100)
  at = await toPage(other)
  await stroke(line([at[0] + 3, at[1] + 2], [at[0] + 90, at[1] + 70]))
  L = await inks()
  check('With Join lines off, strokes don\'t join', dist(L.at(-1).pts[0], other) > 0.3, `${dist(L.at(-1).pts[0], other).toFixed(2)} cm`)
  await p.click('#draw3d-snap'); await p.waitForTimeout(100)

  // ---- 8. E erases: rub across a line; one undo brings it back; D draws again
  const before = (await inks()).length, gone = L.at(-1)
  await p.keyboard.press('e'); await p.waitForTimeout(100)
  check('E turns Erase on (and stays in Draw)', await p.evaluate(() => drampt3d.draw().erasing && drampt3d.tool() === 'draw') && await p.getAttribute('#draw3d-erase', 'aria-pressed') === 'true')
  const mid = await toPage(gone.pts[Math.floor(gone.pts.length / 2)])
  await stroke(line([mid[0] - 5, mid[1] + 5], [mid[0] + 5, mid[1] - 5], 4))
  L = await inks()
  check('Rubbing over a line erases it (only it)', L.length === before - 1 && !L.some(l => l.id === gone.id), `${before} → ${L.length}`)
  await p.keyboard.press('Control+z'); await p.waitForTimeout(200)
  check('One undo brings it back', (await inks()).some(l => l.id === gone.id))
  await p.keyboard.press('d'); await p.waitForTimeout(100)
  check('D draws again', await p.evaluate(() => !drampt3d.draw().erasing))

  // ---- 9. Symmetry X mirrors ink live
  await p.click('#draw3d-sym-x'); await p.waitForTimeout(100)
  await stroke(line([bx2.x + bx2.width / 2 + 120, bx2.y + 140], [bx2.x + bx2.width / 2 + 240, bx2.y + 260]))
  L = await inks()
  const sym = L.at(-1)
  check('Symmetry X gives the line a live mirror image', sym.mirror && sym.mirror.x === true && (await p.evaluate(id => drampt3d.mirrorCentres(id).length, sym.id)) === 1)
  await p.click('#draw3d-sym-x'); await p.waitForTimeout(100)

  // ---- 10. on a piece: the line follows its surface
  await p.evaluate(() => { drampt3d.descs().splice(0); drampt3d.rebuildAll(); drampt3d.commit(); drampt3d.addPrimitive('box'); drampt3d.select([]); drampt3d.setTool('draw'); drampt3d.setView('front') })
  await p.waitForTimeout(400)
  const boxSize = await p.evaluate(() => { const T = drampt3d.THREE, o = drampt3d.objects.get(drampt3d.descs()[0].id); const bb = new T.Box3().setFromObject(o); return { max: bb.max.toArray(), min: bb.min.toArray() } })
  const fc = await toPage([(boxSize.max[0] + boxSize.min[0]) / 2, (boxSize.max[1] + boxSize.min[1]) / 2, boxSize.max[2]])
  const fr = await toPage([boxSize.max[0], boxSize.max[1], boxSize.max[2]]), hw = Math.abs(fr[0] - fc[0]) * 0.6
  await stroke(line([fc[0] - hw, fc[1] - hw * 0.5], [fc[0] + hw, fc[1] + hw * 0.4]))
  L = await inks()
  const onBox = L.at(-1)
  check('A line started on a piece lies on its surface', onBox && onBox.pts.every(q => Math.abs(q[2] - boxSize.max[2] - 0.55) < 0.1), onBox && `z ${onBox.pts[0][2].toFixed(2)} vs face ${boxSize.max[2]}`)

  // ---- 11. Properties: Width and Finish; Line → form; Edit mode stays out
  await p.keyboard.press('v'); await p.waitForTimeout(150)
  const pt = await toPage(onBox.pts[Math.floor(onBox.pts.length / 2)])     // (after the switch: the options bar's height moves the view)
  await p.mouse.click(pt[0], pt[1]); await p.waitForTimeout(250)
  check('Clicking an ink line selects it', await p.evaluate(id => drampt3d.selected()[0] === id, onBox.id))
  check('Properties: Width cm and Finish, as any piece', !!(await p.$('#prop-tube-width')) && !!(await p.$('#prop-finish')))
  await p.mouse.dblclick(pt[0], pt[1]); await p.waitForTimeout(250)
  check('Double-click doesn\'t open Edit mode on ink', await p.evaluate(() => !drampt3d.edit().active))
  await p.evaluate(id => drampt3d.select([id]), onBox.id); await p.waitForTimeout(150)
  check('Line → form is offered for ink lines', !!(await p.$('#prop-lines-inflate')))

  // ---- 12. Alt + right-drag (→) sizes Ink's width, not the tube size
  await p.keyboard.press('d'); await p.waitForTimeout(100)
  const o0 = await p.evaluate(() => ({ ...drampt3d.draw().options }))
  await p.mouse.move(bx2.x + 300, bx2.y + 400); await p.keyboard.down('Alt'); await p.mouse.down({ button: 'right' })
  await p.mouse.move(bx2.x + 450, bx2.y + 400, { steps: 8 }); await p.mouse.up({ button: 'right' }); await p.keyboard.up('Alt'); await p.waitForTimeout(100)
  const o1 = await p.evaluate(() => ({ ...drampt3d.draw().options }))
  check('Alt + right-drag → widens Ink lines (and leaves Forms\' size)', o1.ink > o0.ink && o1.size === o0.size, `${o0.ink} → ${o1.ink}`)
  await p.evaluate(() => { drampt3d.draw().options.ink = 0.6 })

  // ---- 13. exports carry ink
  await p.evaluate(() => { drampt3d.descs().splice(0); drampt3d.rebuildAll(); drampt3d.commit(); drampt3d.setView('front') }); await p.waitForTimeout(300)
  await stroke(line([C[0] - 100, C[1]], [C[0] + 100, C[1] - 50]))
  const exp = await p.evaluate(async () => {
    const glb = await drampt3d.toGlb(), stl = await drampt3d.exportFile('stl')
    const text = new TextDecoder().decode(new Uint8Array(glb).slice(0, 4000))
    return { glb: glb.byteLength, stl: stl.blob.size }
  })
  check('GLB and STL carry ink lines (lit, as any piece)', exp.glb > 1000 && exp.stl > 1000, JSON.stringify(exp))

  // ---- 14. Forms still makes forms; Ink comes back
  await p.click('#draw3d-kind-forms'); await p.waitForTimeout(150)
  await stroke(square(C[0], C[1] + 60, 60))
  types = (await all()).map(d => d.type)
  check('Forms: a closed outline still becomes a form', types.includes('inflate'), types.join(','))
  await p.click('#draw3d-kind-ink'); await p.waitForTimeout(100)
  check('Ink is remembered', await p.evaluate(() => JSON.parse(localStorage.getItem('drampt.draw3d.v1')).kind === 'ink'))

  // ---- 15. a small drawing, for the eye: a box drawn as lines, seen from an angle
  await p.evaluate(() => { drampt3d.descs().splice(0); drampt3d.rebuildAll(); drampt3d.commit(); drampt3d.setView('front') }); await p.waitForTimeout(300)
  await stroke(square(C[0], C[1], 90))
  const s1 = (await inks())[0]
  const cornersOf = l => ['tl', 'tr', 'br', 'bl'].map(k => l.pts.reduce((a, q) => {
    const score = { tl: q[1] - q[0], tr: q[0] + q[1], br: q[0] - q[1], bl: -q[0] - q[1] }[k], sa = { tl: a[1] - a[0], tr: a[0] + a[1], br: a[0] - a[1], bl: -a[0] - a[1] }[k]
    return score > sa ? q : a
  }))
  const cs = cornersOf(s1)
  // From the right side, in perspective (an exact side view would put the front and back corners on one spot)
  await setView('persp'); await p.evaluate(() => drampt3d.frame()); await p.waitForTimeout(300)
  await p.evaluate(() => { const c = drampt3d.controls, cam = drampt3d.camera(), d = cam.position.distanceTo(c.target); cam.position.copy(c.target).add(new drampt3d.THREE.Vector3(d * 0.98, d * 0.12, d * 0.16)); c.update() })
  await p.waitForTimeout(300)
  for (const c of cs) { const q = await toPage(c); await stroke(line(q, [q[0] + 110, q[1] - 6])) }
  await p.evaluate(() => drampt3d.frame()); await p.waitForTimeout(300)
  await p.evaluate(() => { const c = drampt3d.controls, cam = drampt3d.camera(), d = cam.position.distanceTo(c.target); cam.position.copy(c.target).add(new drampt3d.THREE.Vector3(d * 0.62, d * 0.38, d * 0.68)); c.update() })
  await p.waitForTimeout(300)
  const backs = (await inks()).slice(1).map(l => l.pts.at(-1))
  for (let i = 0; i < 4; i++) { const a = await toPage(backs[i]), c = await toPage(backs[(i + 1) % 4]); await stroke(line(a, c, 14)) }
  const box = await inks()
  const joined = box.slice(5).every((l, i) => dist(l.pts[0], backs[i]) < 0.05 && dist(l.pts.at(-1), backs[(i + 1) % 4]) < 0.05)
  check('A box drawn as 12 lines: every edge joined at the corners', box.length === 9 && joined, `${box.length} lines`)
  await p.screenshot({ path: out + '/ink-3-box.png' })

  check('No page errors', errors.length === 0, errors.join(' | '))
  await b.close()
  const passed = results.filter(Boolean).length
  console.log(`\n${passed}/${results.length} passed`)
  process.exit(passed === results.length ? 0 : 1)
})()
