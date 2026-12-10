// 1.1.4: highlighting (outlines on selected and hovered pieces, drag a box to select), Cut / Copy /
// Paste / Delete, the Sculpt tool (B), and Draw's Show depth turn.
// Usage: node tools/e2e/3d-select.js <out folder>   (needs WebGL; stops, never fakes a pass, without it)
const { chromium } = require('playwright')
const out = process.argv[2]
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`) }

;(async () => {
  const b = await chromium.launch()
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
  await ctx.addInitScript(() => { try { localStorage.setItem('drampt.layout', 'full') } catch (_) { /* fine */ } })
  const p = await ctx.newPage()
  const errors = []; p.on('pageerror', e => { errors.push(e.message); console.log('PAGE ERROR', e.message) })
  await p.goto('http://127.0.0.1:47717/'); await p.waitForTimeout(400)
  if (!await p.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))) { console.log('STOP  no WebGL'); process.exit(2) }
  await p.evaluate(() => { localStorage.removeItem('drampt.scene.v1'); localStorage.setItem('drampt.draw3d.v1', '{"kind":"forms"}'); localStorage.setItem('drampt.mode', '2d')   /* (Forms: Ink is the default since 1.1.8) */ })
  await p.reload(); await p.waitForTimeout(500)
  await p.click('#mode3d'); await p.waitForTimeout(1000)

  const D = () => p.evaluate(() => drampt3d.descs().map(d => ({ id: d.id, type: d.type, name: d.name, position: d.position })))
  // Outline meshes in the scene: { sel, hover } counts of visible ones.
  const outlines = () => p.evaluate(() => {
    const n = { sel: 0, hover: 0, boxes: 0 }
    drampt3d.scene.traverse(o => {
      if (o.isMesh && o.material?.type === 'ShaderMaterial' && o.material.uniforms?.width && o.visible) n[o.material.uniforms.opacity.value === 1 ? 'sel' : 'hover']++
      if (o.type === 'BoxHelper' && o.visible) n.boxes++
    })
    return n
  })
  const screenOf = id => p.evaluate(id => { const T = drampt3d.THREE, o = drampt3d.objects.get(id); const c = new T.Box3().setFromObject(o).getCenter(new T.Vector3()).project(drampt3d.camera()); const r = drampt3d.renderer.domElement.getBoundingClientRect(); return [r.left + (c.x + 1) / 2 * r.width, r.top + (1 - c.y) / 2 * r.height] }, id)
  const selected = () => p.evaluate(() => drampt3d.selected())

  // ---- three pieces in a row
  await p.evaluate(() => { drampt3d.addPrimitive('box'); drampt3d.addPrimitive('sphere'); drampt3d.addPrimitive('cylinder'); drampt3d.select([]); drampt3d.frame() })
  await p.waitForTimeout(400)
  let list = await D()
  const [boxId, sphereId, cylId] = list.slice(-3).map(d => d.id)

  // ---- 1. selection outline
  await p.evaluate(id => drampt3d.select([id]), boxId); await p.waitForTimeout(200)
  let o = await outlines()
  check('a selected piece has an outline, not a box', o.sel >= 1 && o.boxes === 0, JSON.stringify(o))
  // hover
  const sc = await screenOf(sphereId)
  await p.mouse.move(sc[0], sc[1]); await p.waitForTimeout(250)
  o = await outlines()
  check('the piece under the pointer lights up faintly', o.hover >= 1 && o.sel >= 1, JSON.stringify(o))
  await p.screenshot({ path: out + '/select-1-outline-hover.png' })
  const bx = (await (await p.$('#stage3d')).boundingBox())
  await p.mouse.move(bx.x + 40, bx.y + bx.height - 120); await p.waitForTimeout(250)
  o = await outlines()
  check('…and goes out when the pointer leaves it', o.hover === 0, JSON.stringify(o))

  // PNG copy carries no outline
  const vis = await p.evaluate(async () => { const c = await drampt3d.toGlb(); return !!c })
  check('a GLB still exports with a selection', vis)

  // ---- 2. drag a box to select
  const [bxs, cys] = [await screenOf(boxId), await screenOf(cylId)]
  const top = Math.min(bxs[1], cys[1]) - 80, bottom = Math.max(bxs[1], cys[1]) + 80
  const left = (await screenOf(sphereId))[0] - 8
  await p.mouse.move(bx.x + bx.width - 30, top); await p.mouse.down()
  await p.mouse.move(left, bottom, { steps: 8 }); await p.waitForTimeout(200)
  const mq = await p.isVisible('#marquee3d')
  o = await outlines()
  check('dragging on empty space draws a box, and what it touches lights up', mq && o.hover >= 2, JSON.stringify(o))
  await p.screenshot({ path: out + '/select-2-drag-box.png' })
  await p.mouse.up(); await p.waitForTimeout(200)
  const selNow = await selected()
  o = await outlines()
  check('letting go selects the pieces in the box (sphere and cylinder, not the box)', o.sel >= 2 && !(await p.isVisible('#marquee3d')) && selNow.length === 2 && selNow.includes(sphereId) && selNow.includes(cylId), JSON.stringify({ o, selNow }))
  await p.screenshot({ path: out + '/select-3-selected.png' })

  // ---- 3. cut, paste, copy, delete
  const before = (await D()).length
  await p.keyboard.press('Control+x'); await p.waitForTimeout(200)
  list = await D()
  check('Ctrl+X cuts them', list.length === before - 2 && !list.some(d => d.id === sphereId || d.id === cylId))
  await p.keyboard.press('Control+v'); await p.waitForTimeout(400)
  list = await D()
  const back = list.slice(-2)
  check('Ctrl+V pastes them back where they were', list.length === before && back.some(d => d.name.startsWith('Sphere')) && back.some(d => d.name.startsWith('Cylinder')), JSON.stringify(back))
  const sph = back.find(d => d.name.startsWith('Sphere'))
  await p.keyboard.press('Control+c'); await p.waitForTimeout(200)
  check('Ctrl+C opens the Copy list', await p.isVisible('#copy3dMenu'))
  await p.keyboard.press('Escape')
  await p.keyboard.press('Control+v'); await p.waitForTimeout(400)
  list = await D()
  const copy = list.slice(-2).find(d => d.name.startsWith('Sphere'))
  check('after Ctrl+C, Ctrl+V pastes a copy 20 cm along', list.length === before + 2 && Math.abs(copy.position[0] - sph.position[0] - 20) < 0.2 && copy.id !== sph.id, JSON.stringify([sph.position, copy.position]))
  await p.keyboard.press('Delete'); await p.waitForTimeout(200)
  check('Delete removes the selected pieces', (await D()).length === before)
  await p.evaluate(id => drampt3d.select([id]), boxId); await p.waitForTimeout(100)
  await p.click('#outlinerButtons button:has-text("Cut")'); await p.waitForTimeout(200)
  check('the Outliner has Cut…', !(await D()).some(d => d.id === boxId))
  await p.click('#outlinerButtons button:has-text("Paste")'); await p.waitForTimeout(300)
  check('…and Paste', (await D()).some(d => d.name.startsWith('Box')))
  await p.keyboard.press('Control+z'); await p.waitForTimeout(200)
  check('Undo takes the paste back', !(await D()).some(d => d.name.startsWith('Box')))
  await p.keyboard.press('Control+z'); await p.waitForTimeout(200)
  check('…and Undo again brings the cut piece back', (await D()).some(d => d.id === boxId))

  // ---- 4. Sculpt tool
  await p.evaluate(() => drampt3d.select([])); await p.waitForTimeout(100)
  const n0 = (await D()).length
  await p.keyboard.press('b'); await p.waitForTimeout(500)
  list = await D()
  let ed = await p.evaluate(() => ({ active: drampt3d.edit().active, tab: drampt3d.edit().tab, brush: drampt3d.edit().state.brush, id: drampt3d.edit().id }))
  check('B with nothing selected: a ball of clay, open on Sculpt with the Draw brush', list.length === n0 + 1 && list.at(-1).name.startsWith('Clay') && ed.active && ed.tab === 'sculpt' && ed.brush === 'draw', JSON.stringify(ed))
  check('the Sculpt button shows it is on', (await p.getAttribute('#tool3d-sculpt', 'aria-pressed')) === 'true' && (await p.getAttribute('#tool3d-select', 'aria-pressed')) === 'false')
  // a stroke with a pen pushes the clay
  const clay = list.at(-1).id
  const cc = await screenOf(clay)
  const sum0 = await p.evaluate(() => drampt3d.descs().at(-1).shape?.sculpt ? 1 : 0)
  await p.mouse.move(cc[0] - 40, cc[1]); await p.mouse.down()
  for (let i = 0; i <= 10; i++) await p.mouse.move(cc[0] - 40 + i * 8, cc[1] - 10 + i * 2)
  await p.mouse.up(); await p.waitForTimeout(300)
  check('a stroke on it sculpts it', !sum0 && await p.evaluate(() => !!drampt3d.descs().at(-1).shape?.sculpt))
  await p.screenshot({ path: out + '/select-4-sculpt-tool.png' })
  await p.keyboard.press('b'); await p.waitForTimeout(300)
  check('B again stops sculpting', !(await p.evaluate(() => drampt3d.edit().active)))
  await p.evaluate(id => drampt3d.select([id]), boxId); await p.waitForTimeout(100)
  await p.click('#tool3d-sculpt'); await p.waitForTimeout(400)
  ed = await p.evaluate(() => ({ active: drampt3d.edit().active, tab: drampt3d.edit().tab, id: drampt3d.edit().id }))
  check('with a piece selected, Sculpt opens on that piece', ed.active && ed.tab === 'sculpt' && ed.id === boxId, JSON.stringify(ed))
  await p.click('#tool3d-select'); await p.waitForTimeout(300)
  check('picking another tool leaves Sculpt', !(await p.evaluate(() => drampt3d.edit().active)) && (await p.getAttribute('#tool3d-select', 'aria-pressed')) === 'true')

  // ---- 5. Draw: Show depth
  await p.evaluate(() => { drampt3d.select([]); for (const d of drampt3d.descs()) d.hidden = true; drampt3d.rebuildAll() })
  await p.keyboard.press('d'); await p.waitForTimeout(200)
  check('Draw has Show depth, on', (await p.getAttribute('#draw3d-peek', 'aria-pressed')) === 'true')
  const C = [bx.x + bx.width / 2, bx.y + bx.height / 2]
  const circle = (cx, cy, r, n = 40) => Array.from({ length: n + 1 }, (_, i) => [cx + r * Math.cos(i / n * 2 * Math.PI), cy + r * Math.sin(i / n * 2 * Math.PI)])
  const camPos = () => p.evaluate(() => drampt3d.camera().position.toArray())
  const cam0 = await camPos()
  const pts = circle(C[0], C[1], 80)
  await p.mouse.move(...pts[0]); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...q, { steps: 2 }); await p.mouse.up()
  await p.waitForTimeout(600)
  const mid = await camPos(), turning = await p.evaluate(() => drampt3d.peeking())
  await p.screenshot({ path: out + '/select-5-show-depth.png' })
  const moved = Math.hypot(mid[0] - cam0[0], mid[1] - cam0[1], mid[2] - cam0[2])
  check('after a form is drawn the view turns to show its depth', turning && moved > 20, moved.toFixed(1))
  await p.waitForTimeout(1200)
  const end = await camPos()
  check('…and comes back to where it was', !(await p.evaluate(() => drampt3d.peeking())) && Math.hypot(end[0] - cam0[0], end[1] - cam0[1], end[2] - cam0[2]) < 0.01)
  await p.click('#draw3d-peek'); await p.waitForTimeout(100)
  const c1 = await camPos()
  const pts2 = circle(C[0] - 250, C[1], 60)
  await p.mouse.move(...pts2[0]); await p.mouse.down(); for (const q of pts2.slice(1)) await p.mouse.move(...q, { steps: 2 }); await p.mouse.up()
  await p.waitForTimeout(500)
  const c2 = await camPos()
  check('with Show depth off the view stays', Math.hypot(c2[0] - c1[0], c2[1] - c1[1], c2[2] - c1[2]) < 0.01 && (await D()).filter(d => d.type === 'inflate').length === 2)

  check('no page errors', errors.length === 0, errors.join(' | '))
  const passed = results.filter(Boolean).length
  console.log(`\n${passed}/${results.length} passed`)
  await b.close()
  process.exit(passed === results.length ? 0 : 1)
})()
