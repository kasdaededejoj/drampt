// 1.1.6: 3D symmetry on X, Y and Z. Mirror in Properties (live mirror images, up to 8), Draw's
// X · Y · Z toggles (mirrors through the plane's middle; an axis a piece straddles or lies on adds
// nothing), Edit mode's shared toggles (Sculpt on Z), the faint mirror planes, and scenes saved
// before 1.1.6 (`mirror: true`). Needs WebGL: it stops, never fakes a pass, without it.
// Usage: node tools/e2e/sym-3d.js <out folder>   (drampt server running on 47717)
const { chromium } = require('playwright')
const out = process.argv[2]
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`) }
const near = (a, b, t = 0.6) => Math.abs(a - b) <= t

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
  const D = id => p.evaluate(id => drampt3d.descs().find(d => d.id === id), id)
  const copies = id => p.evaluate(id => drampt3d.mirrorCentres(id), id)
  const planes = () => p.evaluate(() => drampt3d.symPlanesShown().join(''))

  // ---- 1. Mirror in Properties
  const ids = await p.evaluate(() => {
    drampt3d.addDressForm(); const form = drampt3d.descs().at(-1).id
    drampt3d.addPrimitive('sphere'); const s = drampt3d.descs().at(-1)
    s.position = [40, 150, 25]; s.scale = [0.3, 0.3, 0.3]; drampt3d.rebuildAll(); drampt3d.select([]); drampt3d.frame(); drampt3d.select([s.id])
    return { form, sphere: s.id }
  })
  await p.waitForTimeout(300)
  check('Properties shows Mirror with X · Z, and no Y (top ⇄ bottom)', !!(await p.$('#prop-mirror-sym-x')) && !(await p.$('#prop-mirror-sym-y')) && !!(await p.$('#prop-mirror-sym-z')))
  await p.click('#prop-mirror-sym-x'); await p.waitForTimeout(150)
  let d = await D(ids.sphere), c = await copies(ids.sphere)
  check('X: one mirror image, across the middle of the scene', d.mirror?.x && c.length === 1 && near(c[0][0], -40) && near(c[0][1], 150) && near(c[0][2], 25), JSON.stringify({ m: d.mirror, c }))
  const midY = d.mirror.at[1]
  check('…its Y plane is set at the middle height of the other pieces (the dress form\'s torso)', midY > 100 && midY < 160, String(midY))
  await p.click('#prop-mirror-sym-z'); await p.waitForTimeout(150)
  c = await copies(ids.sphere)
  const has = (x, y, z) => c.some(q => near(q[0], x) && near(q[1], y) && near(q[2], z))
  check('X and Z: three mirror images (front and back, left and right)', c.length === 3 && has(-40, 150, 25) && has(40, 150, -25) && has(-40, 150, -25), JSON.stringify(c))
  check('…and the X and Z mirror planes show', (await planes()) === 'xz')
  await p.screenshot({ path: out + '/sym-1-mirror-xz.png' })
  // a mirror saved with Y (from before) still draws, and offers Y so it can be turned off
  await p.evaluate(id => { const d = drampt3d.descs().find(x => x.id === id); d.mirror.y = true; drampt3d.rebuildAll(); drampt3d.select([id]) }, ids.sphere); await p.waitForTimeout(150)
  c = await copies(ids.sphere)
  check('a saved Y mirror still shows (seven images), with a Y toggle', c.length === 7 && c.some(q => near(q[1], 2 * midY - 150)) && !!(await p.$('#prop-mirror-sym-y')), JSON.stringify(c.map(q => q[1])))
  await p.click('#prop-mirror-sym-y'); await p.waitForTimeout(150)
  check('…turning it off takes the Y toggle away', !(await p.$('#prop-mirror-sym-y')) && (await copies(ids.sphere)).length === 3)
  await p.click('#prop-mirror-sym-x'); await p.click('#prop-mirror-sym-z'); await p.waitForTimeout(150)
  check('all off: no mirror, no planes', !(await D(ids.sphere)).mirror && (await copies(ids.sphere)).length === 0 && (await planes()) === '')
  // a scene saved before 1.1.6
  await p.evaluate(id => { const d = drampt3d.descs().find(x => x.id === id); d.mirror = true; drampt3d.rebuildAll() }, ids.sphere)
  c = await copies(ids.sphere)
  check('a saved Mirror X (from before) still mirrors across X', c.length === 1 && near(c[0][0], -40), JSON.stringify(c))
  await p.evaluate(id => drampt3d.select([id]), ids.sphere); await p.waitForTimeout(100)
  check('…and shows as X on', (await p.getAttribute('#prop-mirror-sym-x', 'aria-pressed')) === 'true')
  await p.click('#prop-mirror-sym-z'); await p.waitForTimeout(150)
  d = await D(ids.sphere); c = await copies(ids.sphere)
  check('…adding Z keeps X, now with a centre', d.mirror?.x && d.mirror?.z && Array.isArray(d.mirror.at) && c.length === 3, JSON.stringify(d.mirror))
  // exports carry every image
  const meshes = await p.evaluate(async () => { const r = await drampt3d.exportFile('stl'); const buf = await r.blob.arrayBuffer(); return new DataView(buf).getUint32(80, true) })
  const alone = await p.evaluate(async id => { const d = drampt3d.descs().find(x => x.id === id); const m = d.mirror; d.mirror = false; drampt3d.rebuildAll(); const r = await drampt3d.exportFile('stl'); d.mirror = m; drampt3d.rebuildAll(); return new DataView(await r.blob.arrayBuffer()).getUint32(80, true) }, ids.sphere)
  check('STL export includes the mirror images', meshes > alone, `${alone} → ${meshes} triangles`)

  // ---- 2. Draw: X · Z
  await p.evaluate(() => { for (const d of drampt3d.descs()) d.hidden = true; drampt3d.rebuildAll(); drampt3d.select([]) })
  await p.keyboard.press('d'); await p.waitForTimeout(200)
  await p.evaluate(() => { drampt3d.draw().options.peek = false })
  check('Draw shows X · Z, no Y, X on by default', (await p.getAttribute('#draw3d-sym-x', 'aria-pressed')) === 'true' && !(await p.$('#draw3d-sym-y')))
  await p.click('#draw3d-sym-z'); await p.waitForTimeout(100)
  check('…the planes show while Draw is on', (await planes()) === 'xz')
  await p.click('#view-front'); await p.waitForTimeout(300)
  const box = await (await p.$('#stage3d')).boundingBox(), C = [box.x + box.width / 2, box.y + box.height / 2]
  const target = await p.evaluate(() => { const r = drampt3d.renderer.domElement.getBoundingClientRect(); return [r.width, r.height] })
  const circle = (cx, cy, r, n = 40) => Array.from({ length: n + 1 }, (_, i) => [cx + r * Math.cos(i / n * 2 * Math.PI), cy + r * Math.sin(i / n * 2 * Math.PI)])
  const stroke = async pts => { await p.mouse.move(...pts[0]); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...q, { steps: 2 }); await p.mouse.up(); await p.waitForTimeout(300) }
  await stroke(circle(C[0] + 160, C[1] - 120, 50))
  let drawn = await p.evaluate(() => drampt3d.descs().at(-1))
  c = await copies(drawn.id)
  check('a form drawn up and to the right, X Z on: mirrored across X only (never upside down); Z (it lies on that plane) adds nothing',
    drawn.type === 'inflate' && drawn.mirror?.x && !drawn.mirror?.y && !drawn.mirror?.z && c.length === 1, JSON.stringify({ m: drawn.mirror, c }))
  await p.screenshot({ path: out + '/sym-2-draw-x.png' })
  check('…a new form is selected, so the next stroke\'s mirrors cross at its middle', (await p.evaluate(() => drampt3d.selected()))[0] === drawn.id)
  await p.evaluate(() => drampt3d.select([])); await p.waitForTimeout(100)
  await stroke(circle(C[0] + 160, C[1], 40))
  drawn = await p.evaluate(() => drampt3d.descs().at(-1))
  check('a form drawn across the Y middle: mirrored across X only', drawn.mirror?.x && !drawn.mirror?.y && (await copies(drawn.id)).length === 1, JSON.stringify(drawn.mirror))
  await p.keyboard.press('Control+z'); await p.keyboard.press('Control+z'); await p.waitForTimeout(200)
  await p.click('#draw3d-sym-z'); await p.waitForTimeout(100)
  check('Draw remembers its axes', await p.evaluate(() => JSON.parse(localStorage.getItem('drampt.draw3d.v1')).sym.x === true))

  // ---- 3. Edit mode: one set of toggles for Points, Sculpt and Relief; Sculpt on Y
  await p.evaluate(() => { for (const d of drampt3d.descs()) d.hidden = false; drampt3d.rebuildAll() })
  await p.click('#view-persp'); await p.waitForTimeout(200)
  const sph = await p.evaluate(() => { drampt3d.addPrimitive('sphere'); const s = drampt3d.descs().at(-1); s.position = [200, 60, 0]; s.mirror = false; drampt3d.rebuildAll(); drampt3d.select([s.id]); drampt3d.frame(); return s.id })
  await p.waitForTimeout(300)
  await p.keyboard.press('Tab'); await p.waitForTimeout(300); await p.click('#edit-tab-sculpt'); await p.waitForTimeout(300)
  check('Sculpt has X · Z, no Y (X on)', (await p.getAttribute('#sculpt-sym-x', 'aria-pressed')) === 'true' && !(await p.$('#sculpt-sym-y')))
  await p.click('#sculpt-sym-x'); await p.click('#sculpt-sym-z'); await p.waitForTimeout(150)
  check('…the Z plane shows through the piece', (await planes()) === 'z')
  await p.screenshot({ path: out + '/sym-3-sculpt-z.png' })
  const sc = await p.evaluate(id => { const T = drampt3d.THREE, o = drampt3d.objects.get(id); const v = new T.Vector3(0, 18, 26).applyMatrix4(o.children.find(c => c.isMesh).matrixWorld).project(drampt3d.camera()); const r = drampt3d.renderer.domElement.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height] }, sph)
  await p.mouse.move(sc[0] - 20, sc[1]); await p.mouse.down(); for (let i = 0; i <= 10; i++) await p.mouse.move(sc[0] - 20 + i * 4, sc[1]); await p.mouse.up(); await p.waitForTimeout(300)
  const halves = await p.evaluate(() => {
    const s = drampt3d.edit().state.session, pos = s.g.attributes.position.array, base = s.base
    let up = 0, down = 0
    for (let i = 0; i < pos.length; i += 3) { const d = Math.hypot(pos[i] - base[i], pos[i + 1] - base[i + 1], pos[i + 2] - base[i + 2]); if (base[i + 2] > 1) up += d; else if (base[i + 2] < -1) down += d }
    return { up, down }
  })
  check('a stroke on the front half sculpts the back half the same (Z)', halves.up > 1 && Math.abs(halves.up - halves.down) < 0.25 * halves.up, JSON.stringify(halves))
  await p.click('#edit-tab-points').catch(() => {}); await p.waitForTimeout(200)
  const onPoints = await p.evaluate(() => drampt3d.edit().tab)
  if (onPoints === 'points') check('Points shares the same toggles (Z on, X off)', (await p.getAttribute('#op-sym-z', 'aria-pressed')) === 'true' && (await p.getAttribute('#op-sym-x', 'aria-pressed')) === 'false')
  await p.keyboard.press('Escape'); await p.waitForTimeout(150); await p.keyboard.press('v'); await p.waitForTimeout(150)
  check('leaving Edit mode (with Select) hides the planes', !(await p.evaluate(() => drampt3d.edit().active)) && (await planes()) === '')

  check('no page errors', errors.length === 0, errors.join(' | '))
  const passed = results.filter(Boolean).length
  console.log(`\n${passed}/${results.length} passed`)
  await b.close()
  process.exit(passed === results.length ? 0 : 1)
})()
