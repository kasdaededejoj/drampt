// 3D shape editing: double-click Edit mode, Points, Sculpt, Deform, Curves, Loft,
// export/import, Blender keys. Usage: node tools/e2e/3d-shape.js <out folder>
const { chromium } = require('playwright')
const out = process.argv[2]
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`) }

;(async () => {
  const b = await chromium.launch()
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, acceptDownloads: true })
  await ctx.addInitScript(() => { try { localStorage.setItem('drampt.layout', 'full') } catch (_) { /* fine */ } })   // these tests use the Full layout
  const p = await ctx.newPage()
  const errors = []; p.on('pageerror', e => errors.push(e.message))
  await p.goto('http://127.0.0.1:47717/'); await p.waitForTimeout(400)
  if (!await p.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))) { console.log('STOP  no WebGL'); process.exit(2) }
  await p.evaluate(() => { localStorage.removeItem('drampt.scene.v1'); localStorage.setItem('drampt.mode', '2d') })
  await p.reload(); await p.waitForTimeout(500); await p.click('#newSheet')

  // 2D shapes for Curves and Loft (closed pen paths)
  const stage = async () => (await p.$('#stage')).boundingBox()
  const at2d = async (x, y) => { const s = await stage(); const v = await p.evaluate(([x, y]) => { const v = drampt.project.view.projectToView(new paper.Point(x, y)); return [v.x, v.y] }, [x, y]); return [s.x + v[0], s.y + v[1]] }
  const penShape = async pts => { await p.keyboard.press('p'); for (const pt of [...pts, pts[0]]) { const [x, y] = await at2d(...pt); await p.mouse.click(x, y) } }
  await penShape([[500, 300], [700, 300], [760, 700], [440, 700]])                  // a panel
  await penShape([[200, 900], [400, 900], [400, 1000], [200, 1000]])                 // loft sections
  await penShape([[230, 1100], [370, 1100], [370, 1180], [230, 1180]])
  await penShape([[180, 1250], [420, 1250], [420, 1380], [180, 1380]])
  await p.keyboard.press('v'); { const [x, y] = await at2d(600, 300); await p.mouse.click(x, y) }

  await p.click('#mode3d'); await p.waitForTimeout(1000)
  const D = () => p.evaluate(() => drampt3d.descs().map(d => ({ id: d.id, type: d.type, shape: d.shape ? Object.keys(d.shape) : [] })))
  const canvasBox = async () => (await p.$('#stage3d')).boundingBox()
  const screenOf = (id, local) => p.evaluate(([id, local]) => {
    const o = drampt3d.objects.get(id), m = o.children.find(c => c.isMesh); m.updateMatrixWorld()
    const v = new m.position.constructor(...local).applyMatrix4(m.matrixWorld).project(drampt3d.camera()), r = drampt3d.renderer.domElement.getBoundingClientRect()
    return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height] }, [id, local])
  const centreOf = id => p.evaluate(id => { const o = drampt3d.objects.get(id), box = new (drampt3d.camera().position.constructor)(); const b3 = o.children[0].geometry; b3.computeBoundingBox(); const c = b3.boundingBox.getCenter(box); return [c.x, c.y, c.z] }, id)
  const sizeOf = id => p.evaluate(id => { const g = drampt3d.objects.get(id).children.find(c => c.isMesh).geometry; g.computeBoundingBox(); const s = g.boundingBox.max.clone().sub(g.boundingBox.min); return [+s.x.toFixed(1), +s.y.toFixed(1), +s.z.toFixed(1)] }, id)
  const edit = () => p.evaluate(() => { const e = drampt3d.edit(); return { active: e.active, tab: e.tab, id: e.id } })
  const dbl = async (x, y) => { await p.mouse.dblclick(x, y); await p.waitForTimeout(250) }

  // ---- Points on a box
  await p.keyboard.press('Shift+A'); await p.click('#add-box'); await p.waitForTimeout(150)
  const box = (await D()).at(-1).id
  await p.keyboard.press('Escape'); await p.keyboard.press('f'); await p.waitForTimeout(300)
  { const [x, y] = await screenOf(box, [0, 0, 30]); await dbl(x, y) }
  let e = await edit()
  check('Double-click a box enters Edit mode on Points', e.active && e.tab === 'points' && e.id === box, JSON.stringify(e))
  const dotCount = await p.evaluate(() => { let n = 0; drampt3d.scene.traverse(o => { if (o.isPoints && o.visible && o.material.size === 9) n += o.geometry.attributes.position.count }); return n })
  check('The cage points show on the object (8 for a box)', dotCount === 8, `${dotCount}`)
  check('Others fade and the Edit bar shows Points / Sculpt / Deform', await p.evaluate(() => ['points', 'sculpt', 'deform'].every(t => document.getElementById(`edit-tab-${t}`)) && !document.getElementById('edit-tab-curves')))
  await p.screenshot({ path: out + '/shape-1-edit-points.png' })

  // drag the top-front-right corner up; its mirror partner follows
  const before = await sizeOf(box)
  { const [x, y] = await screenOf(box, [30, 30, 30]); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x, y - 70, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(150) }
  const cage = await p.evaluate(id => drampt3d.descs().find(d => d.id === id).shape.cage?.points, box)
  const moved = cage && cage[7][1] > 31, partner = cage && Math.abs(cage[6][1] - cage[7][1]) < 0.01
  check('Dragging a point moves it (and X symmetry moves its partner)', moved && partner, cage ? `p7 y ${cage[7][1].toFixed(1)}, p6 y ${cage[6][1].toFixed(1)}` : 'no cage')
  await p.keyboard.press('Control+z'); await p.waitForTimeout(150)
  check('Undo restores the box', JSON.stringify(await sizeOf(box)) === JSON.stringify(before))
  // creases: all smooth rounds it; sharp brings it back
  await p.keyboard.press('2'); await p.keyboard.press('Control+a'); await p.click('#op-smooth'); await p.waitForTimeout(200)
  const rounded = await sizeOf(box)
  await p.keyboard.press('Control+a'); await p.click('#op-sharp'); await p.waitForTimeout(200)
  const sharp = await sizeOf(box)
  check('Smooth edges round the box; Sharp makes it crisp again', rounded[0] < 58 && sharp[0] > 59.5, `${rounded} → ${sharp}`)
  // two sharp edges on a smooth box, for the screenshot
  await p.keyboard.press('Control+a'); await p.click('#op-smooth'); await p.waitForTimeout(150)
  { const r = await canvasBox(); await p.mouse.click(r.x + 30, r.y + r.height - 30) }   // clear the selection
  for (const pair of [[[30, 30, -30], [30, 30, 30]], [[30, -30, 30], [30, 30, 30]]]) {
    const a = await screenOf(box, pair[0]), c = await screenOf(box, pair[1])
    await p.keyboard.down('Shift'); await p.mouse.click((a[0] + c[0]) / 2, (a[1] + c[1]) / 2); await p.keyboard.up('Shift')
  }
  await p.click('#op-sharp'); await p.waitForTimeout(200)
  await p.screenshot({ path: out + '/shape-2-points-sharp-edges.png' })
  // extrude the top face; loop cut
  await p.keyboard.press('3')
  { const [x, y] = await screenOf(box, [0, 28, 0]); await p.mouse.click(x, y) }
  const facesBefore = await p.evaluate(id => drampt3d.descs().find(d => d.id === id).shape.cage.faces.length, box)
  await p.keyboard.press('e'); await p.waitForTimeout(200)
  const facesAfter = await p.evaluate(id => drampt3d.descs().find(d => d.id === id).shape.cage.faces.length, box)
  check('Extrude adds faces', facesAfter === facesBefore + 4, `${facesBefore} → ${facesAfter}`)
  await p.keyboard.press('2')
  { const a = await screenOf(box, [30, -30, 30]), c = await screenOf(box, [30, 30, 30]); await p.mouse.click((a[0] + c[0]) / 2, (a[1] + c[1]) / 2 + 10) }
  await p.keyboard.press('Control+r'); await p.waitForTimeout(200)
  const facesLoop = await p.evaluate(id => drampt3d.descs().find(d => d.id === id).shape.cage.faces.length, box)
  check('Loop cut adds faces', facesLoop > facesAfter, `${facesAfter} → ${facesLoop}`)
  // leave by double-clicking empty space, come back with Tab, leave with Esc
  { const r = await canvasBox(); await dbl(r.x + 40, r.y + 40) }
  check('Double-click empty space leaves Edit mode', !(await edit()).active)
  await p.keyboard.press('Tab'); check('Tab enters Edit mode on the selection', (await edit()).active)
  await p.keyboard.press('Escape'); check('Esc leaves Edit mode', !(await edit()).active)

  // ---- Sculpt the dress form
  await p.keyboard.press('Shift+A'); await p.click('#add-dressform'); await p.waitForTimeout(200)
  const form = (await D()).at(-1).id
  await p.keyboard.press('f'); await p.waitForTimeout(300)
  { const [x, y] = await screenOf(form, [0, 40, 22]); await dbl(x, y) }
  e = await edit(); check('Double-click the dress form opens Sculpt', e.active && e.tab === 'sculpt', JSON.stringify(e))
  const offs = () => p.evaluate(id => { const d = drampt3d.descs().find(x => x.id === id); if (!d.shape.sculpt) return null
    const bin = atob(d.shape.sculpt.offsets), a = new Int16Array(new Uint8Array([...bin].map(c => c.charCodeAt(0))).buffer); let L = 0, R = 0, n = 0
    const pos = drampt3d.objects.get(id).children[0].geometry.attributes.position.array
    for (let i = 0; i < a.length; i += 3) { const m = Math.hypot(a[i], a[i + 1], a[i + 2]) / 100; if (m > 0.01) { n++; if (pos[i] > 0) R = Math.max(R, m); else L = Math.max(L, m) } }
    return { L: +L.toFixed(2), R: +R.toFixed(2), n } }, form)
  { const [x, y] = await screenOf(form, [8, 40, 20]); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 25, y - 10, { steps: 6 })
    await p.screenshot({ path: out + '/shape-3-sculpt-grab.png' }); await p.mouse.move(x + 45, y - 20, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(200) }
  const o1 = await offs()
  check('Grab moves the surface under the brush', o1 && o1.n > 10, JSON.stringify(o1))
  check('X Symmetry sculpts the other side the same', o1 && Math.abs(o1.L - o1.R) < 0.3 * Math.max(o1.L, o1.R), JSON.stringify(o1))
  await p.click('#brush-inflate')
  { const [x, y] = await screenOf(form, [0, 25, 18]); await p.mouse.move(x - 20, y); await p.mouse.down(); await p.mouse.move(x + 20, y, { steps: 10 }); await p.mouse.up(); await p.waitForTimeout(200) }
  const o2 = await offs(); check('Inflate changes more of the surface', o2.n > o1.n, `${o1.n} → ${o2.n} points`)
  // pressure: a light stylus stroke moves less than a firm one
  await p.click('#brush-draw')
  const stroke = async (pressure, local) => { const [x, y] = await screenOf(form, local); await p.evaluate(([x, y, pr]) => { const c = drampt3d.renderer.domElement
    const ev = (t, dx) => new PointerEvent(t, { pointerId: 5, pointerType: 'pen', isPrimary: true, button: 0, buttons: t === 'pointerup' ? 0 : 1, clientX: x + dx, clientY: y, pressure: pr, bubbles: true })
    c.dispatchEvent(ev('pointerdown', 0)); for (let i = 1; i <= 6; i++) c.dispatchEvent(ev('pointermove', i * 2)); c.dispatchEvent(ev('pointerup', 12)) }, [x, y, pressure]); await p.waitForTimeout(150) }
  const sumOff = () => p.evaluate(id => { const bin = atob(drampt3d.descs().find(x => x.id === id).shape.sculpt.offsets), a = new Int16Array(new Uint8Array([...bin].map(c => c.charCodeAt(0))).buffer); let s = 0; for (const v of a) s += Math.abs(v); return s / 100 }, form)
  const s0 = await sumOff(); await stroke(0.15, [0, 12, 20]); const s1 = await sumOff(); await stroke(1, [0, 30, 20]); const s2 = await sumOff()
  check('Stylus pressure sets strength (light < firm)', (s1 - s0) < (s2 - s1), `light ${(s1 - s0).toFixed(1)} vs firm ${(s2 - s1).toFixed(1)}`)
  await p.click('#sculpt-mesh'); await p.waitForTimeout(150); await p.screenshot({ path: out + '/shape-3b-sculpt-show-mesh.png' }); await p.click('#sculpt-mesh')
  await p.keyboard.press('Escape')

  // ---- Deform a cylinder
  await p.keyboard.press('Shift+A'); await p.click('#add-cylinder'); await p.waitForTimeout(150)
  const cyl = (await D()).at(-1).id
  await p.keyboard.press('f'); await p.waitForTimeout(300)
  { const [x, y] = await screenOf(cyl, [0, 0, 25]); await dbl(x, y) }
  await p.click('#edit-tab-deform'); await p.click('#deform-add-taper'); await p.waitForTimeout(150)
  const topWidth = () => p.evaluate(id => { const g = drampt3d.objects.get(id).children[0].geometry; g.computeBoundingBox(); const top = g.boundingBox.max.y; const pos = g.attributes.position; let w = 0; for (let i = 0; i < pos.count; i++) if (pos.getY(i) > top - 2) w = Math.max(w, Math.abs(pos.getX(i))); return +(2 * w).toFixed(1) }, cyl)
  const tw = await topWidth(); check('Taper 50 % narrows the top', tw < 30, `top width ${tw} cm`)
  await p.click('#deform-add-bend'); await p.waitForTimeout(150)
  const bent = await p.evaluate(id => { const g = drampt3d.objects.get(id).children[0].geometry; g.computeBoundingBox(); return +(g.boundingBox.max.x - g.boundingBox.min.x).toFixed(1) }, cyl)
  check('Bend moves the top sideways', bent > 35, `width ${bent} cm`)
  await p.screenshot({ path: out + '/shape-5-deform.png' })
  await p.keyboard.press('Escape')

  // ---- Curves on an Extrude
  await p.click('#mode2d'); await p.waitForTimeout(200); await p.keyboard.press('v'); { const [x, y] = await at2d(600, 300); await p.mouse.click(x, y) }
  await p.click('#mode3d'); await p.waitForTimeout(600)
  await p.keyboard.press('Shift+A'); await p.click('#add-extrude'); await p.waitForTimeout(200)
  const ext = (await D()).at(-1).id
  await p.keyboard.press('f'); await p.waitForTimeout(300)
  { const [x, y] = await screenOf(ext, [0, 0, 1.5]); await dbl(x, y) }
  e = await edit(); check('An Extrude opens on Curves', e.active && e.tab === 'curves', JSON.stringify(e))
  const w0 = (await sizeOf(ext))[0]
  // bottom-right anchor of the panel: sheet (760,700) → local
  const anchorLocal = await p.evaluate(id => { const s = drampt3d.descs().find(d => d.id === id).source, f = s.scale / 100; return [(760 - s.center[0]) * f, -(700 - s.center[1]) * f, s.depth / 2 + 0.3] }, ext)
  { const [x, y] = await screenOf(ext, anchorLocal); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 60, y, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(250) }
  const w1 = (await sizeOf(ext))[0]
  check('Dragging an outline point reshapes the form', w1 > w0 + 3, `${w0} → ${w1} cm wide`)
  { const [x, y] = await screenOf(ext, await p.evaluate(id => { const s = drampt3d.descs().find(d => d.id === id).source, f = s.scale / 100, a = s.path.segments[0]; return [(a[0] - s.center[0]) * f, -(a[1] - s.center[1]) * f, s.depth / 2 + 0.3] }, ext)); await p.mouse.click(x, y); await dbl(x, y) }
  const smooth = await p.evaluate(id => { const a = drampt3d.descs().find(d => d.id === id).source.path.segments[0]; return !!(a[2] || a[3] || a[4] || a[5]) }, ext)
  check('Double-clicking a point makes it smooth (handles appear)', smooth)
  await p.screenshot({ path: out + '/shape-4-curves.png' })
  // sculpt, then try to edit curves: asked first; Cancel keeps the sculpt
  await p.click('#edit-tab-sculpt'); await p.waitForTimeout(400)
  { const [x, y] = await screenOf(ext, [0, 0, 1.5]); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 20, y, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(200) }
  await p.click('#edit-tab-curves'); await p.waitForTimeout(200)
  { const a0 = await p.evaluate(id => { const s = drampt3d.descs().find(d => d.id === id).source, f = s.scale / 100, a = s.path.segments[1]; return [(a[0] - s.center[0]) * f, -(a[1] - s.center[1]) * f, s.depth / 2 + 0.3] }, ext)
    const [x, y] = await screenOf(ext, a0); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 10, y, { steps: 2 }); await p.mouse.up() }
  await p.waitForTimeout(200)
  const asked = await p.$('#ask3d'); check('Editing curves after sculpting asks first', !!asked)
  if (asked) await p.click('#ask-cancel')
  check('Cancel keeps the sculpting', await p.evaluate(id => !!drampt3d.descs().find(d => d.id === id).shape.sculpt, ext))
  await p.keyboard.press('Escape')

  // ---- Loft from three sections (select them in 2D)
  await p.click('#mode2d'); await p.waitForTimeout(200); await p.keyboard.press('v')
  for (const [i, pt] of [[0, [300, 900]], [1, [300, 1100]], [2, [300, 1250]]].entries()) { const [x, y] = await at2d(...pt[1]); if (i) await p.keyboard.down('Shift'); await p.mouse.click(x, y); await p.keyboard.up('Shift') }
  await p.click('#mode3d'); await p.waitForTimeout(600)
  await p.keyboard.press('Shift+A'); await p.click('#add-loft'); await p.waitForTimeout(300)
  const loft = (await D()).at(-1)
  check('Loft from three selected shapes', loft.type === 'loft' && Math.abs((await sizeOf(loft.id))[1] - 40) < 1, `${loft.type} ${await sizeOf(loft.id)}`)

  // ---- Export (3D and 2D) and import back
  const sig = fmt => p.evaluate(async fmt => { const o = await drampt3d.exportFile(fmt); const b = new Uint8Array(await o.blob.arrayBuffer()); return { size: b.length, head: String.fromCharCode(...b.slice(0, 5)), text: fmt === 'obj' ? (await o.blob.text()).includes('\nv ') : null } }, fmt)
  const glb = await sig('glb'), obj = await sig('obj'), stl = await sig('stl'), usdz = await sig('usdz')
  check('Export GLB', glb.head.startsWith('glTF'), glb.head)
  check('Export OBJ', obj.text === true, `${obj.size} bytes`)
  check('Export STL (binary)', stl.size > 84 && (stl.size - 84) % 50 === 0, `${stl.size} bytes`)
  check('Export USDZ (a zip)', usdz.head.startsWith('PK'), usdz.head)
  const n0 = (await D()).length
  for (const fmt of ['obj', 'glb', 'stl']) {
    await p.evaluate(async fmt => { const o = await drampt3d.exportFile(fmt); await drampt3d.importFile(new File([o.blob], `back.${fmt}`)) }, fmt)
    await p.waitForTimeout(300)
  }
  const imported = (await D()).slice(n0)
  check('Import OBJ, GLB and STL', imported.length === 3 && imported.every(d => d.type === 'imported'), imported.map(d => d.type).join(','))
  await p.click('#exportBtn'); await p.waitForTimeout(150); await p.screenshot({ path: out + '/shape-6-export-3d.png', clip: { x: 0, y: 0, width: 900, height: 520 } })
  await p.keyboard.press('Escape'); await p.click('#stage3d', { position: { x: 5, y: 5 } }).catch(() => {})
  await p.click('#mode2d'); await p.waitForTimeout(300)
  const sig2 = fmt => p.evaluate(async fmt => { let blob; window.dramptSave = async (n, b) => { blob = b }; await drampt.exportAs(fmt); delete window.dramptSave; const a = new Uint8Array(await blob.arrayBuffer()); return String.fromCharCode(...a.slice(0, 5)) + ' ' + a.length }, fmt)
  const pdf = await sig2('pdf'), jpg = await sig2('jpeg'), png = await sig2('png'), svg = await sig2('svg')
  check('Export PDF', pdf.startsWith('%PDF'), pdf)
  check('Export JPEG, PNG and SVG', jpg.charCodeAt(0) === 0xff && png.startsWith('\x89PNG') && svg.startsWith('<svg'), `${jpg.slice(0, 1).charCodeAt(0).toString(16)} ${png.slice(1, 4)} ${svg.slice(0, 4)}`)
  await p.click('#exportBtn'); await p.waitForTimeout(150); await p.screenshot({ path: out + '/shape-6-export-2d.png', clip: { x: 0, y: 0, width: 900, height: 420 } })
  await p.click('#exportBtn')

  // ---- Blender keys
  await p.click('#mode3d'); await p.waitForTimeout(500)
  await p.evaluate(id => drampt3d.select([id]), box)
  await p.selectOption('#prop-keymap', 'blender').catch(async () => { await p.evaluate(() => drampt3d.select([])); await p.selectOption('#prop-keymap', 'blender') })
  await p.evaluate(id => drampt3d.select([id]), box)
  const toolNow = () => p.evaluate(() => document.querySelector('#tools [aria-pressed="true"]')?.id)
  await p.keyboard.press('g'); const tg = await toolNow(); await p.keyboard.press('r'); const tr = await toolNow(); await p.keyboard.press('s'); const ts = await toolNow()
  check('Blender keys: G / R / S', tg === 'tool3d-move' && tr === 'tool3d-rotate' && ts === 'tool3d-scale', `${tg} ${tr} ${ts}`)
  await p.keyboard.press('Tab'); const inEdit = (await edit()).active; await p.keyboard.press('Tab')
  check('Blender keys: Tab enters Edit mode', inEdit)
  const n1 = (await D()).length; await p.evaluate(id => drampt3d.select([id]), box); await p.keyboard.press('x')
  check('Blender keys: X deletes', (await D()).length === n1 - 1)

  // Synthetic stylus events can't take pointer capture in OrbitControls: a test-only error.
  const real = errors.filter(m => !/PointerCapture/.test(m))
  check('no page errors', real.length === 0, real.slice(0, 3).join(' | '))
  await b.close()
  const failed = results.filter(r => !r).length
  console.log(`\n${results.length - failed}/${results.length} passed`)
  process.exit(failed ? 1 : 0)
})()
