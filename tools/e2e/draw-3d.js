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
  await p.evaluate(() => { localStorage.removeItem('drampt.scene.v1'); localStorage.setItem('drampt.draw3d.v1', '{"kind":"forms"}'); localStorage.setItem('drampt.mode', '2d')   /* (Forms: Ink is the default since 1.1.8) */ })
  await p.reload(); await p.waitForTimeout(500)
  await p.click('#mode3d'); await p.waitForTimeout(1000)

  const D = () => p.evaluate(() => drampt3d.descs().map(d => ({ id: d.id, type: d.type, mirror: d.mirror, drawn: d.drawn, name: d.name })))
  const box = async () => (await p.$('#stage3d')).boundingBox()
  const sizeOf = id => p.evaluate(id => { const g = drampt3d.objects.get(id).children.find(c => c.isMesh).geometry; g.computeBoundingBox(); const s = g.boundingBox.max.clone().sub(g.boundingBox.min); return [+s.x.toFixed(1), +s.y.toFixed(1), +s.z.toFixed(1)] }, id)
  const screenCentre = id => p.evaluate(id => { const T = drampt3d.THREE, o = drampt3d.objects.get(id); const c = new T.Box3().setFromObject(o).getCenter(new T.Vector3()).project(drampt3d.camera()); const r = drampt3d.renderer.domElement.getBoundingClientRect(); return [r.left + (c.x + 1) / 2 * r.width, r.top + (1 - c.y) / 2 * r.height] }, id)
  const circle = (cx, cy, r, n = 48) => Array.from({ length: n + 1 }, (_, i) => [cx + r * Math.cos(i / n * 2 * Math.PI), cy + r * Math.sin(i / n * 2 * Math.PI)])
  const stroke = async pts => { await p.mouse.move(...pts[0]); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...q, { steps: 2 }); await p.mouse.up(); await p.waitForTimeout(250) }

  await p.keyboard.press('d')
  await p.evaluate(() => { drampt3d.draw().options.peek = false })   // (Show depth turns the view; 3d-select.js checks it)
  check('D picks the Draw tool, with its options', await p.evaluate(() => drampt3d.tool() === 'draw') && !!(await p.$('#draw3d-form-inflate')) && !!(await p.$('#draw3d-size')))
  const bx = await box(), C = [bx.x + bx.width / 2, bx.y + bx.height / 2]

  // ---- 1. a closed outline in space → Inflate, where it was drawn, facing the camera
  let n0 = (await D()).length
  // live line while drawing
  await p.mouse.move(C[0] + 70, C[1]); await p.mouse.down()
  for (const q of circle(C[0], C[1], 70).slice(1, 30)) await p.mouse.move(...q, { steps: 2 })
  await p.waitForTimeout(60)
  const live = await p.evaluate(() => drampt3d.draw().live.points)
  const flat = await p.evaluate(() => (document.querySelector('#draw3dLine .main').getAttribute('points') || '').length)
  const gridOn = await p.evaluate(() => drampt3d.scene.children.some(c => c.type === 'GridHelper' && c.visible && !c.matrixAutoUpdate))
  await p.screenshot({ path: out + '/draw3d-1-drawing.png' })
  for (const q of circle(C[0], C[1], 70).slice(30)) await p.mouse.move(...q, { steps: 2 })
  await p.mouse.up(); await p.waitForTimeout(300)
  check('the line is 3D while drawing (a shaded tube growing under the pen, no flat line), over a plane grid', live > 10 && flat === 0 && gridOn, `${live} points, flat ${flat}, grid ${gridOn}`)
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
  check('X symmetry: a piece to one side gets a mirror image across X', side.mirror?.x === true && twins >= 1, `mirror ${JSON.stringify(side.mirror)}, twins ${twins}`)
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
  check('…drawn to one side of the form (at the centre line), it gets a mirror image across X', panel.mirror?.x === true && Math.abs(panel.mirror.at[0]) < 0.5, JSON.stringify(panel.mirror))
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
  check('…a form off the centre line: the mirror crosses the form\'s own middle', pair.length === 1 && pair[0].type === 'tube' && pair[0].mirror?.x === true && Math.abs(pair[0].mirror.at[0] - 80) < 0.5, JSON.stringify(pair))
  await p.keyboard.press('Control+z'); await p.waitForTimeout(200)
  check('…and one undo takes back both', (await D()).length === n0)

  // ---- 9. Alt + right-drag in Draw (1.1.11 arrows): → sizes the tube, ↑ the Smoothing
  await p.keyboard.press('d')
  const s0 = await p.evaluate(() => drampt3d.draw().options.size)
  await p.mouse.move(C[0], C[1]); await p.keyboard.down('Alt'); await p.mouse.down({ button: 'right' })
  const arr = await p.evaluate(() => document.getElementById('penArrows')?.textContent || '')
  await p.mouse.move(C[0] + 150, C[1], { steps: 6 }); await p.mouse.up({ button: 'right' }); await p.keyboard.up('Alt')
  const s1b = await p.evaluate(() => drampt3d.draw().options)
  check('Alt + right-drag → makes the tube wider; nothing drawn', s1b.size > s0 * 1.8 && s1b.smoothing === 50 && /Tube/.test(arr) && /Smoothing/.test(arr), `${s0} → ${s1b.size} cm`)
  await p.mouse.move(C[0], C[1]); await p.keyboard.down('Alt'); await p.mouse.down({ button: 'right' }); await p.mouse.move(C[0] + 5, C[1] - 60, { steps: 6 }); await p.mouse.up({ button: 'right' }); await p.keyboard.up('Alt')
  const s1c = await p.evaluate(() => drampt3d.draw().options)
  check('…↑ raises the Smoothing only', s1c.smoothing === 80 && s1c.size === s1b.size, `${s1c.smoothing}`)
  const alt = async dx => { await p.evaluate(() => { drampt3d.draw().options.size = 3 }); await p.mouse.move(C[0], C[1]); await p.keyboard.down('Alt'); await p.mouse.down({ button: 'right' }); await p.mouse.move(C[0] + dx, C[1], { steps: 6 }); await p.mouse.up({ button: 'right' }); await p.keyboard.up('Alt'); return p.evaluate(() => drampt3d.draw().options.size) }
  const [w1, w2] = [await alt(100), await alt(-100)]
  check('…→ and ← change the width by the same amount (symmetrical, as Photoshop)', Math.abs((w1 - 3) - (3 - w2)) < 0.02 && w1 > 3, `3 → ${w1} / ${w2} cm`)
  await p.evaluate(() => { drampt3d.draw().options.size = 1 }); await p.mouse.move(C[0], C[1]); await p.keyboard.down('Alt'); await p.mouse.down({ button: 'right' }); await p.mouse.move(C[0] + 300, C[1], { steps: 8 }); await p.mouse.up({ button: 'right' }); await p.keyboard.up('Alt')
  const wf = await p.evaluate(() => drampt3d.draw().options.size)
  check('…and one long drag goes a long way (1 → about 10 cm in 300 px)', wf >= 9, `1 → ${wf} cm`)
  await p.evaluate(() => { drampt3d.draw().options.size = 1.2; drampt3d.draw().options.smoothing = 50 })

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

  // ---- 12. (1.1.2) an outline drawn in several strokes: each starts where the last ended and
  // carries it on, on the same plane, even over a piece; back at the start, one form
  await p.evaluate(() => { drampt3d.descs().splice(0); drampt3d.rebuildAll(); drampt3d.commit(); drampt3d.setView('persp'); drampt3d.addPrimitive('box'); drampt3d.setTool('draw') })
  await p.waitForTimeout(300)
  const boxId = (await D()).at(-1).id
  await p.evaluate(id => {     // the box on the centre line, the view back far enough to draw round it
    const T = drampt3d.THREE, d = drampt3d.descs().find(x => x.id === id); d.position[0] = 0; drampt3d.rebuildAll(); drampt3d.commit()
    drampt3d.select([id]); drampt3d.frame()
    const cam = drampt3d.camera(), c = new T.Box3().setFromObject(drampt3d.objects.get(id)).getCenter(new T.Vector3())
    cam.position.sub(c).multiplyScalar(3).add(c); cam.updateMatrixWorld()
  }, boxId)
  await p.waitForTimeout(300)
  const bs = await p.evaluate(id => { const T = drampt3d.THREE, b = new T.Box3().setFromObject(drampt3d.objects.get(id)), r = drampt3d.renderer.domElement.getBoundingClientRect(), xs = [], ys = []
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) { const v = new T.Vector3(x, y, z).project(drampt3d.camera()); xs.push(r.left + (v.x + 1) / 2 * r.width); ys.push(r.top + (1 - v.y) / 2 * r.height) }
    return { l: Math.min(...xs), t: Math.min(...ys), r: Math.max(...xs), b: Math.max(...ys) } }, boxId)
  const bc = [(bs.l + bs.r) / 2, (bs.t + bs.b) / 2]
  const TL = [bs.l - 90, bs.t - 70], TR = [bc[0] - 10, bs.t - 70], BR = [bc[0] - 10, bc[1]], BL = [bs.l - 90, bc[1]]   // BR is over the box
  const edge = (a, b, n = 14) => Array.from({ length: n + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n])
  n0 = (await D()).length
  await stroke(edge(TL, TR)); await stroke(edge([TR[0] + 3, TR[1] + 2], BR)); await stroke(edge([BR[0] + 2, BR[1] - 3], BL))
  const three = await p.evaluate(n0 => ({ added: drampt3d.descs().slice(n0).map(d => d.type), chain: drampt3d.draw().chain }), n0)
  check('strokes that start where the last ended are one line (3 tubes so far)', three.added.join() === 'tube,tube,tube' && three.chain?.ids.length === 3 && three.chain.mode === 'plane', JSON.stringify(three))
  const onePlane = await p.evaluate(n0 => {
    const T = drampt3d.THREE, ts = drampt3d.descs().slice(n0), pts = ts.flatMap(d => d.tube.pts.map(q => new T.Vector3(...q).add(new T.Vector3(...d.position))))
    const pl = new T.Plane().setFromCoplanarPoints(pts[0], pts[Math.floor(pts.length / 2)], pts.at(-1)); return Math.max(...pts.map(q => Math.abs(pl.distanceToPoint(q))))
  }, n0)
  check('…on one plane, even where a stroke started over the box', onePlane < 0.3, `${onePlane.toFixed(2)} cm off the plane`)
  await p.screenshot({ path: out + '/draw3d-8-strokes.png' })
  await stroke(edge([BL[0] + 2, BL[1] + 2], [TL[0], TL[1] + 4]))
  list = await D()
  const joined = list.slice(n0)
  check('back at the start, the strokes become one form, replacing the lines', joined.length === 1 && joined[0].type === 'inflate' && !!joined[0].drawn && list.find(d => d.id === boxId), JSON.stringify(joined.map(d => d.type)))
  const jsz = await sizeOf(joined[0].id), cmPerPx = await p.evaluate(([a, b]) => { const T = drampt3d.THREE, d = drampt3d.descs().at(-1); const P = new T.Plane().setFromNormalAndCoplanarPoint(new T.Vector3(...d.drawn.n), new T.Vector3(...d.drawn.o)); const rc = new T.Raycaster(), r = drampt3d.renderer.domElement.getBoundingClientRect(); const at = ([x, y]) => { rc.setFromCamera(new T.Vector2((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1), drampt3d.camera()); return rc.ray.intersectPlane(P, new T.Vector3()) }; return at(a).distanceTo(at(b)) / Math.hypot(a[0] - b[0], a[1] - b[1]) }, [TL, TR])
  const wantW = (TR[0] - TL[0]) * cmPerPx, wantH = (BL[1] - TL[1]) * cmPerPx
  check('…as big as the outline drawn', Math.abs(jsz[0] - wantW) < wantW * 0.12 && Math.abs(jsz[1] - wantH) < wantH * 0.12, `${jsz[0]}×${jsz[1]} cm, drawn ${wantW.toFixed(1)}×${wantH.toFixed(1)}`)
  check('the chip offers the forms and Keep lines', await p.isVisible('#draw3d-keep') && await p.isVisible('#draw3d-extrude'))
  await p.screenshot({ path: out + '/draw3d-9-joined.png' })
  await p.click('#draw3d-keep'); await p.waitForTimeout(250)
  check('Keep lines brings the four lines back', (await D()).slice(n0).map(d => d.type).join() === 'tube,tube,tube,tube')
  await p.keyboard.press('Control+z'); await p.waitForTimeout(250)
  check('…so does Undo, after the form', (await D()).slice(n0).map(d => d.type).join() === 'inflate')
  await p.keyboard.press('Control+y'); await p.waitForTimeout(250)
  if ((await D()).slice(n0).length !== 4) await p.evaluate(() => drampt3d.redo())

  // click or tap with Draw on: select lines (Shift adds), then make a form from them in the chip
  const lineIds = (await D()).slice(n0).map(d => d.id)
  const onLine = id => p.evaluate(id => { const T = drampt3d.THREE, d = drampt3d.descs().find(x => x.id === id), o = drampt3d.objects.get(id); o.updateMatrixWorld(); const q = d.tube.pts[Math.floor(d.tube.pts.length / 2)]; const v = new T.Vector3(...q).applyMatrix4(o.matrixWorld).project(drampt3d.camera()); const r = drampt3d.renderer.domElement.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height] }, id)
  { const [lx, ly] = await onLine(lineIds[0]); await p.mouse.click(lx, ly + 4); await p.waitForTimeout(150) }   // (4 px off the line: still the line)
  const sel1 = await p.evaluate(() => document.querySelector('#draw3dChip .chiplabel')?.textContent)
  const active1 = await p.evaluate(() => document.querySelectorAll('#outliner li.active').length)
  check('with Draw on, a click on a line (or 4 px off it) selects it, and the chip offers to make a form', active1 === 1 && sel1 === 'Line → form' && (await D()).slice(n0).length === 4, `${active1} selected, chip ${sel1}`)
  for (const id of lineIds.slice(1)) { await p.keyboard.down('Shift'); await p.mouse.click(...await onLine(id)); await p.keyboard.up('Shift'); await p.waitForTimeout(120) }
  const label4 = await p.textContent('#draw3dChip .chiplabel').catch(() => '')
  check('…Shift-click adds the others (4 lines)', label4 === '4 lines → form' && (await p.$('#prop-lines-extrude')) !== null, label4)
  await p.screenshot({ path: out + '/draw3d-10-lines-selected.png' })
  await p.click('#draw3d-lines-extrude'); await p.waitForTimeout(250)
  const made = (await D()).slice(n0)
  check('…Extrude: the selected lines, joined end to end, make one form', made.length === 1 && made[0].type === 'extrude', JSON.stringify(made.map(d => d.type)))
  const esz = await sizeOf(made[0].id)
  check('…the size of the outline they make', Math.abs(esz[0] - wantW) < wantW * 0.15 && Math.abs(esz[1] - wantH) < wantH * 0.15, `${esz[0]}×${esz[1]} cm`)
  await p.screenshot({ path: out + '/draw3d-11-lines-to-form.png' })
  await p.keyboard.press('Control+z'); await p.waitForTimeout(250)
  check('Undo brings the lines back', (await D()).slice(n0).length === 4)
  const empty = [bs.r + 160, bs.b + 120]
  await p.mouse.click(...empty); await p.waitForTimeout(150)
  check('a click on nothing selects nothing, and draws nothing', (await p.evaluate(() => document.querySelectorAll('#outliner li.active').length)) === 0 && (await D()).slice(n0).length === 4)

  // ---- 13. one stroke that nearly closes is still an outline (its ends 12% of its size apart)
  n0 = (await D()).length
  const ring = (cx, cy, r, gap) => Array.from({ length: 41 }, (_, i) => { const a = gap / 2 + (2 * Math.PI - gap) * i / 40; return [cx + r * Math.cos(a), cy + r * Math.sin(a)] })
  await stroke(ring(bs.r + 260, bc[1] - 60, 110, 0.3))
  check('a stroke ending a little short of its start (33 px on a 220 px loop) is an outline', (await D()).slice(n0).map(d => d.type).join() === 'inflate')
  n0 = (await D()).length
  await stroke(ring(bs.l - 260, bc[1] + 120, 80, 1.6))
  check('…a C with a wide gap stays a line', (await D()).slice(n0).every(d => d.type === 'tube'))

  // ---- 14. 2D "From your drawing": a brush stroke gives the line drawn (not its ink's outline),
  // and several open strokes selected together join into one outline
  await p.click('#mode2d'); await p.waitForTimeout(300)
  await p.keyboard.press('b')
  const toScreen2d = pts => p.evaluate(pts => { const r = document.getElementById('stage').getBoundingClientRect(); return pts.map(([x, y]) => { const v = drampt.project.view.projectToView(new paper.Point(x, y)); return [r.left + v.x, r.top + v.y] }) }, pts)
  const sheetC = await p.evaluate(() => [drampt.project.view.center.x, drampt.project.view.center.y])
  const area = pts => Math.abs(pts.reduce((a, q, i) => { const n = pts[(i + 1) % pts.length]; return a + q[0] * n[1] - n[0] * q[1] }, 0) / 2)
  const R = 60
  await stroke(await toScreen2d(Array.from({ length: 37 }, (_, i) => { const a = 0.25 + (2 * Math.PI - 0.5) * i / 36; return [sheetC[0] + R * Math.cos(a), sheetC[1] + R * Math.sin(a)] })))
  await p.evaluate(() => drampt.select([drampt.layer().lastChild]))
  await p.click('#mode3d'); await p.waitForTimeout(600)
  await p.keyboard.press('Shift+A'); await p.click('#add-inflate'); await p.waitForTimeout(300)
  let fromDrawing = await p.evaluate(() => drampt3d.descs().at(-1))
  const a1 = area(fromDrawing.source.points)
  check('From your drawing: an open brush stroke gives the shape it outlines, not a sliver', fromDrawing.type === 'inflate' && a1 > 0.8 * Math.PI * R * R, `area ${Math.round(a1)} px², circle ${Math.round(Math.PI * R * R)}`)
  await p.click('#mode2d'); await p.waitForTimeout(300)
  const top = Array.from({ length: 19 }, (_, i) => [sheetC[0] + 200 - 70 * Math.cos(Math.PI * i / 18), sheetC[1] - 50 * Math.sin(Math.PI * i / 18)])
  const bottom = Array.from({ length: 19 }, (_, i) => [sheetC[0] + 200 - 70 * Math.cos(Math.PI * i / 18), sheetC[1] + 2 + 50 * Math.sin(Math.PI * i / 18)])
  await stroke(await toScreen2d(top)); await stroke(await toScreen2d(bottom))
  await p.evaluate(() => { const c = drampt.layer().children; drampt.select([c[c.length - 2], c[c.length - 1]]) })
  await p.click('#mode3d'); await p.waitForTimeout(600)
  await p.keyboard.press('Shift+A'); await p.click('#add-extrude'); await p.waitForTimeout(300)
  fromDrawing = await p.evaluate(() => drampt3d.descs().at(-1))
  const a2 = area(fromDrawing.source.points)
  check('…two open strokes selected together join into one outline', fromDrawing.type === 'extrude' && a2 > 0.8 * Math.PI * 70 * 50 && fromDrawing.source.uid.split('+').length === 2, `area ${Math.round(a2)} px², ellipse ${Math.round(Math.PI * 70 * 50)}, uid ${fromDrawing.source.uid}`)
  await p.keyboard.press('f'); await p.waitForTimeout(300)
  await p.screenshot({ path: out + '/draw3d-12-from-2d-strokes.png' })

  check('no page errors', errors.length === 0, errors.join(' | '))
  await b.close()
  const failed = results.filter(r => !r).length
  console.log(`\n${results.length - failed}/${results.length} passed`)
  process.exit(failed ? 1 : 0)
})()
