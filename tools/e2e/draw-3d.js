// 1.1 Draw in 3D: the Draw tool (D). Closed outlines become forms (Inflate, Extrude, Revolve),
// outlines on a piece become panels, open lines become tubes; X symmetry; Curves; exports; pen.
// Usage: node tools/e2e/draw-3d.js <out folder>   (needs WebGL; stops, never fakes a pass, without it)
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

  const D = () => p.evaluate(() => drampt3d.descs().map(d => ({ id: d.id, type: d.type, mirror: d.mirror, drawn: d.drawn, name: d.name })))
  const box = async () => (await p.$('#stage3d')).boundingBox()
  const sizeOf = id => p.evaluate(id => { const g = drampt3d.objects.get(id).children.find(c => c.isMesh).geometry; g.computeBoundingBox(); const s = g.boundingBox.max.clone().sub(g.boundingBox.min); return [+s.x.toFixed(1), +s.y.toFixed(1), +s.z.toFixed(1)] }, id)
  const screenCentre = id => p.evaluate(id => { const T = drampt3d.THREE, o = drampt3d.objects.get(id); const c = new T.Box3().setFromObject(o).getCenter(new T.Vector3()).project(drampt3d.camera()); const r = drampt3d.renderer.domElement.getBoundingClientRect(); return [r.left + (c.x + 1) / 2 * r.width, r.top + (1 - c.y) / 2 * r.height] }, id)
  const circle = (cx, cy, r, n = 48) => Array.from({ length: n + 1 }, (_, i) => [cx + r * Math.cos(i / n * 2 * Math.PI), cy + r * Math.sin(i / n * 2 * Math.PI)])
  const stroke = async pts => { await p.mouse.move(...pts[0]); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...q, { steps: 2 }); await p.mouse.up(); await p.waitForTimeout(250) }

  await p.keyboard.press('d')
  check('D picks the Draw tool, with its options', await p.evaluate(() => drampt3d.tool() === 'draw') && !!(await p.$('#draw3d-form-inflate')) && !!(await p.$('#draw3d-size')))
  const bx = await box(), C = [bx.x + bx.width / 2, bx.y + bx.height / 2]

  // ---- 1. a closed outline in space → Inflate, where it was drawn, facing the camera
  let n0 = (await D()).length
  // live line while drawing
  await p.mouse.move(C[0] + 70, C[1]); await p.mouse.down()
  for (const q of circle(C[0], C[1], 70).slice(1, 30)) await p.mouse.move(...q, { steps: 2 })
  const live = await p.evaluate(() => (document.querySelector('#draw3dLine .main').getAttribute('points') || '').split(' ').length)
  const gridOn = await p.evaluate(() => drampt3d.scene.children.some(c => c.type === 'GridHelper' && c.visible && !c.matrixAutoUpdate))
  await p.screenshot({ path: out + '/draw3d-1-drawing.png' })
  for (const q of circle(C[0], C[1], 70).slice(30)) await p.mouse.move(...q, { steps: 2 })
  await p.mouse.up(); await p.waitForTimeout(300)
  check('a line follows the pen while drawing, over a plane grid', live > 20 && gridOn, `${live} points, grid ${gridOn}`)
  let list = await D(), form = list.at(-1)
  check('a closed outline in space becomes an Inflate', list.length === n0 + 1 && form.type === 'inflate' && !!form.drawn, JSON.stringify(form))
  const sc = await screenCentre(form.id)
  check('…centred where it was drawn', Math.hypot(sc[0] - C[0], sc[1] - C[1]) < 12, `${sc.map(Math.round)} vs ${C.map(Math.round)}`)
  const facing = await p.evaluate(n => { const T = drampt3d.THREE, cam = drampt3d.camera(); const d = cam.position.clone().sub(new T.Vector3(0, 90, 0)); d.y = 0; return new T.Vector3(...n).dot(d.normalize()) }, form.drawn.n)
  check('…on an upright plane facing the camera', facing > 0.99, facing.toFixed(3))
  const sz = await sizeOf(form.id)
  check('…padded: thick in the middle, about the outline\'s size', sz[2] > 4 && Math.abs(sz[0] - sz[1]) < sz[0] * 0.15, JSON.stringify(sz))
  check('it straddles the centre, so X symmetry adds no twin', form.mirror === false)
  check('the chip offers Inflate · Extrude · Revolve', await p.isVisible('#draw3dChip') && (await p.getAttribute('#draw3d-inflate', 'aria-pressed')) === 'true')
  await p.screenshot({ path: out + '/draw3d-2-inflate.png' })

  // ---- 2. the chip switches the form
  await p.click('#draw3d-extrude'); await p.waitForTimeout(250)
  let d1 = (await D()).find(d => d.id === form.id), s1 = await sizeOf(form.id)
  check('Extrude: a flat panel with thickness', d1.type === 'extrude' && s1[2] < sz[2] && s1[2] > 0.5, JSON.stringify(s1))
  await p.click('#draw3d-revolve'); await p.waitForTimeout(250)
  d1 = (await D()).find(d => d.id === form.id); const s2 = await sizeOf(form.id)
  check('Revolve: spun round, as deep as it is wide', d1.type === 'revolve' && Math.abs(s2[0] - s2[2]) < 1, JSON.stringify(s2))
  await p.screenshot({ path: out + '/draw3d-3-revolve.png' })
  await p.keyboard.press('Control+z'); await p.waitForTimeout(250)
  check('undo goes back to Extrude', (await D()).find(d => d.id === form.id)?.type === 'extrude')
  await p.click('#draw3d-inflate').catch(() => {}); await p.waitForTimeout(200)
  if ((await D()).find(d => d.id === form.id)?.type !== 'inflate') await p.evaluate(id => drampt3d.draw().switchForm(id, 'inflate'), form.id)

  // ---- 3. X symmetry: drawn to one side → a mirrored twin; undo removes both
  n0 = (await D()).length
  await stroke(circle(C[0] + 330, C[1] - 40, 45))
  list = await D(); const side = list.at(-1)
  const twins = await p.evaluate(() => drampt3d.scene.children.find(c => c.type === 'Group' && c.children.some(k => k.userData?.id))?.children.filter(k => !k.matrixAutoUpdate).length)
  check('X symmetry: a piece to one side gets a Mirror X twin', side.mirror === true && twins >= 1, `mirror ${side.mirror}, twins ${twins}`)
  await p.screenshot({ path: out + '/draw3d-4-symmetry.png' })
  await p.keyboard.press('Control+z'); await p.waitForTimeout(250)
  check('undo removes it and its twin', (await D()).length === n0)

  // ---- 4. an open line → a tube, as wide as the size; a light pen thinner
  n0 = (await D()).length
  await stroke(Array.from({ length: 30 }, (_, i) => [C[0] - 300 + i * 8, C[1] + 180 + Math.sin(i / 5) * 20]))
  list = await D(); const tube = list.at(-1)
  const tw = await p.evaluate(id => drampt3d.descs().find(d => d.id === id).tube.r, tube.id)
  check('an open line becomes a tube', tube.type === 'tube' && list.length === n0 + 1)
  check('…as wide as the Size (1.2 cm)', Math.abs(Math.max(...tw) * 2 - 1.2) < 0.01, `${Math.max(...tw) * 2} cm`)
  const penTube = await p.evaluate(([x0, y0]) => {
    const c = document.getElementById('stage3d')
    const ev = (type, i, pressure) => new PointerEvent(type, { pointerId: 9, pointerType: 'pen', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x0 + i * 8, clientY: y0, pressure, bubbles: true, cancelable: true })
    c.dispatchEvent(ev('pointerdown', 0, 0.2)); for (let i = 1; i < 30; i++) c.dispatchEvent(ev('pointermove', i, 0.2)); c.dispatchEvent(ev('pointerup', 29, 0))
    const d = drampt3d.descs().at(-1); return { type: d.type, w: Math.max(...d.tube.r) * 2 }
  }, [C[0] - 300, C[1] + 260])
  check('…and thinner where a pen pressed lightly', penTube.type === 'tube' && penTube.w < 0.8, `${penTube.w.toFixed(2)} cm at pressure 0.2`)
  await p.screenshot({ path: out + '/draw3d-5-tubes.png' })

  // ---- 5. Front view: the plane is the front plane
  await p.click('#view-front'); await p.waitForTimeout(300)
  await stroke(circle(C[0] - 250, C[1] - 150, 40))
  const front = (await D()).at(-1)
  check('in the Front view, outlines land on the front plane', front.drawn && Math.abs(front.drawn.n[2] - 1) < 0.001, JSON.stringify(front.drawn?.n))

  // ---- 7. double-click a drawn form: Curves; moving a point reshapes it
  await p.click('#view-persp'); await p.waitForTimeout(300); await p.keyboard.press('d')
  await p.evaluate(id => { drampt3d.select([id]) }, form.id); await p.keyboard.press('f'); await p.waitForTimeout(400)
  { const [x, y] = await screenCentre(form.id); await p.mouse.dblclick(x, y); await p.waitForTimeout(300) }
  const e = await p.evaluate(() => { const e = drampt3d.edit(); return { active: e.active, tab: e.tab } })
  check('double-click opens a drawn form on Curves', e.active && e.tab === 'curves', JSON.stringify(e))
  const wBefore = (await sizeOf(form.id))[0]
  const anchor = await p.evaluate(id => {
    const T = drampt3d.THREE, d = drampt3d.descs().find(x => x.id === id), s = d.source, f = s.scale / 100
    let best = s.path.segments[0]; for (const a of s.path.segments) if (a[0] > best[0]) best = a
    const m = drampt3d.objects.get(id).children[0]; m.updateMatrixWorld()
    const v = new T.Vector3((best[0] - s.center[0]) * f, -(best[1] - s.center[1]) * f, s.depth + 0.3).applyMatrix4(m.matrixWorld).project(drampt3d.camera())
    const r = drampt3d.renderer.domElement.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]
  }, form.id)
  await p.mouse.move(...anchor); await p.mouse.down(); await p.mouse.move(anchor[0] + 70, anchor[1], { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(300)
  const wAfter = (await sizeOf(form.id))[0]
  check('…and dragging a point reshapes it', wAfter > wBefore + 2, `${wBefore} → ${wAfter} cm`)
  await p.screenshot({ path: out + '/draw3d-7-curves.png' })
  await p.keyboard.press('Escape'); await p.waitForTimeout(200)

  // ---- 8. exports carry drawn pieces
  const sig = fmt => p.evaluate(async fmt => { const o = await drampt3d.exportFile(fmt); const b = new Uint8Array(await o.blob.arrayBuffer()); return { size: b.length, head: String.fromCharCode(...b.slice(0, 4)) } }, fmt)
  const glb = await sig('glb'), stl = await sig('stl')
  check('drawn pieces export to GLB and STL', glb.head === 'glTF' && glb.size > 20000 && stl.size > 20000, `glb ${glb.size} B, stl ${stl.size} B`)

  // ---- 6. a closed outline on the dress form → a panel on its surface
  await p.evaluate(() => { drampt3d.descs().splice(0); drampt3d.rebuildAll(); drampt3d.commit(); drampt3d.addDressForm(); drampt3d.setTool('draw') }); await p.waitForTimeout(300)
  await p.click('#view-front'); await p.waitForTimeout(300)
  const formId = (await D()).at(-1).id
  await p.evaluate(id => { drampt3d.select([id]) }, formId); await p.keyboard.press('f'); await p.waitForTimeout(400)
  await p.evaluate(() => drampt3d.select([]))
  const fc = await screenCentre(formId)
  n0 = (await D()).length
  await stroke(circle(fc[0] - 40, fc[1] - 60, 35))
  list = await D(); const panel = list.at(-1)
  check('an outline on the dress form becomes a panel', panel.type === 'panel' && list.length === n0 + 1, panel.type)
  const gap = await p.evaluate(([pid, fid]) => {
    const T = drampt3d.THREE, cam = drampt3d.camera(), rc = new T.Raycaster()
    const pm = drampt3d.objects.get(pid).children[0], fm = drampt3d.objects.get(fid)
    pm.updateMatrixWorld(); const pos = pm.geometry.attributes.position, half = pos.count / 2
    let worst = 0, n = 0
    for (let i = half; i < pos.count; i += Math.max(1, Math.floor(half / 40))) {
      const v = new T.Vector3().fromBufferAttribute(pos, i).applyMatrix4(pm.matrixWorld)
      rc.setFromCamera(new T.Vector2().copy(v.clone().project(cam)), cam)
      const h = rc.intersectObject(fm, true)[0]; if (!h) continue
      const nrm = h.normal.clone().applyNormalMatrix(new T.Matrix3().getNormalMatrix(h.object.matrixWorld)).normalize()
      worst = Math.max(worst, h.point.distanceTo(v) * Math.abs(nrm.dot(rc.ray.direction))); n++   // straight out from the surface
    }
    return { worst, n }
  }, [panel.id, formId])
  check('…its inner face lies on the form (within 0.5 cm)', gap.n > 10 && gap.worst < 0.5, `${gap.worst.toFixed(2)} cm over ${gap.n} points`)
  check('…drawn to one side of the form (at the centre line), it gets a Mirror X twin', panel.mirror === true)
  await p.click('#view-persp'); await p.waitForTimeout(300)
  await p.screenshot({ path: out + '/draw3d-6-panel.png' })
  await p.click('#view-front'); await p.waitForTimeout(300)

  // a tube drawn over the dress form floats on it
  const fc2 = await screenCentre(formId)
  await stroke(Array.from({ length: 16 }, (_, i) => [fc2[0] - 24 + i * 3, fc2[1] - 110]))
  const strap = (await D()).at(-1)
  const strapGap = await p.evaluate(([tid, fid]) => {
    const T = drampt3d.THREE, d = drampt3d.descs().find(x => x.id === tid), o = drampt3d.objects.get(tid), cam = drampt3d.camera(), rc = new T.Raycaster()
    o.updateMatrixWorld(); let worst = 0
    for (const q of d.tube.pts) { const v = new T.Vector3(...q).applyMatrix4(o.matrixWorld); rc.setFromCamera(new T.Vector2().copy(v.clone().project(cam)), cam); const h = rc.intersectObject(drampt3d.objects.get(fid), true)[0]; if (h) worst = Math.max(worst, h.point.distanceTo(v)) }
    return worst
  }, [strap.id, formId])
  check('a line on the form becomes a tube lying on its surface', strap.type === 'tube' && strapGap < 1.2, `${strapGap.toFixed(2)} cm off`)

  // a dress form away from the centre line: the twin is mirrored across the form's own middle
  await p.evaluate(id => { const d = drampt3d.descs().find(x => x.id === id); d.position[0] = 80; drampt3d.rebuildAll(); drampt3d.commit() }, formId)
  await p.evaluate(id => drampt3d.select([id]), formId); await p.keyboard.press('f'); await p.waitForTimeout(300); await p.evaluate(() => drampt3d.select([]))
  const fc3 = await screenCentre(formId)
  n0 = (await D()).length
  await stroke(Array.from({ length: 12 }, (_, i) => [fc3[0] + 8 + i * 2, fc3[1] - 100 + i * 3]))
  const pair = await p.evaluate(n0 => drampt3d.descs().slice(n0).map(d => ({ type: d.type, x: d.position[0], mirror: d.mirror })), n0)
  check('…a form off the centre line: the twin is a copy mirrored across the form\'s middle', pair.length === 2 && pair.every(d => d.type === 'tube' && !d.mirror) && Math.abs(pair[0].x + pair[1].x - 160) < 0.5, JSON.stringify(pair))
  await p.keyboard.press('Control+z'); await p.waitForTimeout(200)
  check('…and one undo takes back both', (await D()).length === n0)

  // ---- 9. Alt + right-drag in Draw: up sizes the tube, diagonal the Smoothing
  await p.keyboard.press('d')
  const s0 = await p.evaluate(() => drampt3d.draw().options.size)
  await p.mouse.move(C[0], C[1]); await p.keyboard.down('Alt'); await p.mouse.down({ button: 'right' }); await p.mouse.move(C[0], C[1] - 150, { steps: 6 }); await p.mouse.up({ button: 'right' }); await p.keyboard.up('Alt')
  const s1b = await p.evaluate(() => drampt3d.draw().options)
  check('Alt + right-drag up makes the tube wider; nothing drawn', s1b.size > s0 * 1.8 && s1b.smoothing === 50, `${s0} → ${s1b.size} cm`)
  await p.evaluate(() => { drampt3d.draw().options.size = 1.2 })

  // ---- 10. Esc while drawing cancels; Shift keeps the plane
  n0 = (await D()).length
  await p.mouse.move(C[0], C[1]); await p.mouse.down(); for (let i = 1; i < 10; i++) await p.mouse.move(C[0] + i * 10, C[1])
  await p.keyboard.press('Escape'); await p.mouse.up(); await p.waitForTimeout(200)
  check('Esc while drawing cancels the stroke', (await D()).length === n0)

  // ---- 11. touch: with a pencil, fingers orbit (no stroke)
  await p.click('#view-persp'); await p.waitForTimeout(300)
  n0 = (await D()).length
  const cdp = await ctx.newCDPSession(p)
  await p.evaluate(() => { drampt.state.penSeen = true; drampt.state.fingers = 'auto' })
  const touch = async (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] })
  const cam0 = await p.evaluate(() => drampt3d.camera().position.toArray().map(v => Math.round(v)))
  await touch('touchStart', C[0], C[1]); for (let i = 1; i < 12; i++) await touch('touchMove', C[0] + i * 12, C[1]); await touch('touchEnd'); await p.waitForTimeout(400)
  const cam1 = await p.evaluate(() => drampt3d.camera().position.toArray().map(v => Math.round(v)))
  check('with a pencil in use, a finger orbits and draws nothing', (await D()).length === n0 && JSON.stringify(cam0) !== JSON.stringify(cam1), `${cam0} → ${cam1}`)

  check('no page errors', errors.length === 0, errors.join(' | '))
  await b.close()
  const failed = results.filter(r => !r).length
  console.log(`\n${results.length - failed}/${results.length} passed`)
  process.exit(failed ? 1 : 0)
})()
