// 0.8.0 3D: Relief (keris-style ornament) and Outliner folders.
// Usage: node tools/e2e/3d-relief.js <out folder>   (drampt server running on 47717; needs WebGL)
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

  // 2D: a sheath outline (symmetric about x 600) and a small motif drawing
  const stage = async () => (await p.$('#stage')).boundingBox()
  const at2d = async (x, y) => { const s = await stage(); const v = await p.evaluate(([x, y]) => { const v = drampt.project.view.projectToView(new paper.Point(x, y)); return [v.x, v.y] }, [x, y]); return [s.x + v[0], s.y + v[1]] }
  const penShape = async pts => { await p.keyboard.press('p'); for (const pt of [...pts, pts[0]]) { const [x, y] = await at2d(...pt); await p.mouse.click(x, y) } }
  await penShape([[520, 180], [680, 180], [700, 520], [660, 1120], [600, 1420], [540, 1120], [500, 520]])
  await p.keyboard.press('v'); { const [x, y] = await at2d(680, 180); await p.mouse.click(x, y) }

  await p.click('#mode3d'); await p.waitForTimeout(1000)
  const canvasBox = async () => (await p.$('#stage3d')).boundingBox()
  const screenOf = (id, local) => p.evaluate(([id, local]) => {
    const o = drampt3d.objects.get(id), m = o.children.find(c => c.isMesh); m.updateMatrixWorld()
    const v = new m.position.constructor(...local).applyMatrix4(m.matrixWorld).project(drampt3d.camera()), r = drampt3d.renderer.domElement.getBoundingClientRect()
    return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height] }, [id, local])
  const edit = () => p.evaluate(() => { const e = drampt3d.edit(); return { active: e.active, tab: e.tab, id: e.id } })
  const desc = id => p.evaluate(id => JSON.parse(JSON.stringify(drampt3d.descs().find(d => d.id === id))), id)
  // Non-zero texels of a relief layer (or of the composite): count and bounding box.
  const heights = (id, which = 'comp') => p.evaluate(([id, which]) => {
    const s = drampt3d.relief.surface(id); if (!s) return null
    const h = which === 'comp' ? s.comp : s.heights[which]; if (!h) return { n: 0 }
    let n = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, max = 0
    for (let i = 0; i < h.length; i++) if (Math.abs(h[i]) > 1e-4) { n++; const x = i % s.S, y = (i / s.S) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); max = Math.max(max, Math.abs(h[i])) }
    return { n, w: x1 - x0 + 1, h: y1 - y0 + 1, S: s.S, max: +max.toFixed(3) }
  }, [id, which])
  const paint = async (id, locals, steps = 6) => {
    const pts = []; for (const l of locals) pts.push(await screenOf(id, l))
    await p.mouse.move(...pts[0]); await p.mouse.down()
    for (const pt of pts.slice(1)) await p.mouse.move(...pt, { steps })
    await p.mouse.up(); await p.waitForTimeout(200)
  }

  // ---- The Relief tab on every kind of object
  await p.keyboard.press('Shift+A'); await p.click('#add-extrude'); await p.waitForTimeout(300)
  const sheath = (await p.evaluate(() => drampt3d.descs().at(-1).id))
  await p.evaluate(id => { const d = drampt3d.descs().find(x => x.id === id); d.source.depth = 4; drampt3d.rebuildAll(); drampt3d.commit() }, sheath)
  await p.keyboard.press('Shift+A'); await p.click('#add-box'); await p.waitForTimeout(150)
  const box = await p.evaluate(() => drampt3d.descs().at(-1).id)
  await p.keyboard.press('Shift+A'); await p.click('#add-dressform'); await p.waitForTimeout(150)
  const form = await p.evaluate(() => drampt3d.descs().at(-1).id)
  const tabs = []
  for (const id of [box, form, sheath]) {
    await p.evaluate(id => { drampt3d.select([id]); drampt3d.frame(); drampt3d.edit().enter(id) }, id); await p.waitForTimeout(200)
    tabs.push(!!(await p.$('#edit-tab-relief')))
    await p.keyboard.press('Escape'); await p.waitForTimeout(100)
  }
  check('the Relief tab is there for a box, a dress form and an extruded form', tabs.every(Boolean), JSON.stringify(tabs))

  // ---- Paint on the sheath: front view, Relief tab
  await p.evaluate(([box, form]) => { for (const id of [box, form]) drampt3d.descs().find(d => d.id === id).hidden = true; drampt3d.rebuildAll(); drampt3d.commit() }, [box, form])
  await p.evaluate(id => { drampt3d.select([id]); drampt3d.setView('front'); drampt3d.frame() }, sheath); await p.waitForTimeout(300)
  await p.evaluate(id => drampt3d.edit().enter(id), sheath); await p.waitForTimeout(200)
  await p.click('#edit-tab-relief'); await p.waitForTimeout(200)
  check('Edit → Relief shows the relief brushes', await p.evaluate(() => ['stamp', 'border', 'engrave', 'emboss', 'ground', 'smooth', 'erase'].every(b => document.getElementById(`relief-${b}`))))
  const zFront = await p.evaluate(id => { const g = drampt3d.objects.get(id).children[0].geometry; g.computeBoundingBox(); return g.boundingBox.max.z }, sheath)
  const yTop = await p.evaluate(id => { const g = drampt3d.objects.get(id).children[0].geometry; g.computeBoundingBox(); return [g.boundingBox.min.y, g.boundingBox.max.y] }, sheath)
  const Y = t => yTop[0] + (yTop[1] - yTop[0]) * t
  await p.click('#relief-stamp'); await p.click('#motif-rosette')
  await p.evaluate(() => { drampt3d.edit().state.rsize.stamp = 26 })
  await paint(sheath, [[0, Y(0.82), zFront]])
  const one = await heights(sheath)
  check('a Stamp raises the map under the click, and nowhere far away', one && one.n > 50 && one.w < one.S * 0.12 && one.h < one.S * 0.12, JSON.stringify(one))
  check('the stroke made a relief layer and an undo step', (await desc(sheath)).relief?.layers[0].data?.startsWith('rl'))

  // Border of beads down each edge (X symmetry mirrors it), engraved lines, a floral band
  await p.click('#relief-border'); await p.click('#motif-bead')
  await p.evaluate(() => { drampt3d.edit().state.rsize.border = 7 })
  const before = await heights(sheath)
  await paint(sheath, [[5.6, Y(0.93), zFront], [6.2, Y(0.7), zFront], [5.2, Y(0.45), zFront], [3, Y(0.2), zFront]], 10)
  const border = await heights(sheath)
  check('Border repeats along the stroke (a long, narrow band)', border.n > before.n * 1.5 && border.h > border.w * 0.7, `${before.n} → ${border.n} texels, ${border.w}×${border.h}`)
  await p.click('#relief-engrave'); await p.evaluate(() => { drampt3d.edit().state.rsize.engrave = 3 })
  await paint(sheath, [[-5, Y(0.62), zFront], [5, Y(0.62), zFront]], 10)
  await paint(sheath, [[-4.4, Y(0.58), zFront], [4.4, Y(0.58), zFront]], 10)
  await p.click('#relief-stamp'); await p.click('#motif-vine'); await p.evaluate(() => { drampt3d.edit().state.rsize.stamp = 20 })
  await paint(sheath, [[0, Y(0.52), zFront], [0, Y(0.3), zFront]], 8)
  await p.click('#relief-ground'); await p.evaluate(() => { drampt3d.edit().state.rsize.ground = 14 })
  await paint(sheath, [[-3, Y(0.72), zFront], [3, Y(0.72), zFront]], 6)

  // Oxidised silver with patina: recesses darker than with no patina
  await p.selectOption('#relief-finish', 'oxidised'); await p.waitForTimeout(400)
  const dark = async () => p.evaluate(id => { const s = drampt3d.relief.surface(id); let min = 255, sum = 0, n = 0; for (let i = 0; i < s.comp.length; i++) if (Math.abs(s.comp[i]) > 1e-4) { const v = s.cData[i * 4]; min = Math.min(min, v); sum += v; n++ } return { min, mean: Math.round(sum / n) } }, sheath)
  await p.evaluate(() => { const el = document.getElementById('relief-patina'); el.value = 100; el.dispatchEvent(new Event('change')) }); await p.waitForTimeout(400)
  const withPatina = await dark()
  await p.evaluate(() => { const el = document.getElementById('relief-patina'); el.value = 0; el.dispatchEvent(new Event('change')) }); await p.waitForTimeout(400)
  const noPatina = await dark()
  check('Patina darkens the recesses', withPatina.min < noPatina.min - 40 && withPatina.mean < noPatina.mean, `min ${noPatina.min} → ${withPatina.min}, mean ${noPatina.mean} → ${withPatina.mean}`)
  await p.evaluate(() => { const el = document.getElementById('relief-patina'); el.value = 75; el.dispatchEvent(new Event('change')) }); await p.waitForTimeout(400)
  await p.evaluate(id => { drampt3d.setView('persp'); const c = drampt3d.camera(); c.position.set(70, 120, 170); drampt3d.frame() }, sheath); await p.waitForTimeout(500)
  await p.screenshot({ path: out + '/relief-1-sheath-edit.png' })
  await p.locator('#panel3d').screenshot({ path: out + '/relief-2-properties.png' })

  // Relief layers: a second layer, its opacity changes the result
  await p.click('#relief-layer-add'); await p.waitForTimeout(200)
  await p.evaluate(id => { drampt3d.setView('front'); drampt3d.frame() }, sheath); await p.waitForTimeout(300)
  await p.click('#relief-emboss'); await p.evaluate(() => { drampt3d.edit().state.rsize.emboss = 40 })
  const base = await heights(sheath)
  await paint(sheath, [[0, Y(0.12), zFront], [0, Y(0.16), zFront]], 4)
  const layered = await heights(sheath)
  const layers = (await desc(sheath)).relief.layers
  check('a second relief layer takes the new painting', layers.length === 2 && !!layers[1].data && layered.n > base.n, `${layers.length} layers, ${base.n} → ${layered.n}`)
  const sumAt = () => p.evaluate(id => { const s = drampt3d.relief.surface(id); let t = 0; for (const v of s.comp) t += Math.abs(v); return t }, sheath)
  const full = await sumAt()
  await p.evaluate(() => { const el = document.querySelectorAll('.reliefLayers .rl-opacity')[0]; el.value = 0; el.dispatchEvent(new Event('change')) }); await p.waitForTimeout(400)
  const off = await sumAt()
  check('a relief layer\'s opacity changes the result', off < full * 0.95, `${full.toFixed(1)} → ${off.toFixed(1)}`)
  await p.keyboard.press('Control+z'); await p.waitForTimeout(400)
  check('undo brings the opacity back', Math.abs((await sumAt()) - full) < full * 0.01)
  await p.keyboard.press('Control+z'); await p.waitForTimeout(500)
  const undone = await heights(sheath)
  check('undo takes back a stroke', Math.abs(undone.n - base.n) < base.n * 0.02, `${layered.n} → ${undone.n} (before ${base.n})`)

  // Alt + right-drag sizes the brush in Relief (and Sculpt)
  const s0 = await p.evaluate(() => drampt3d.edit().state.rsize[drampt3d.edit().state.rbrush])
  { const [x, y] = await screenOf(sheath, [0, Y(0.5), zFront]); await p.mouse.move(x, y); await p.keyboard.down('Alt'); await p.mouse.down({ button: 'right' }); await p.mouse.move(x + 150, y, { steps: 6 }); await p.mouse.up({ button: 'right' }); await p.keyboard.up('Alt') }
  const s1 = await p.evaluate(() => drampt3d.edit().state.rsize[drampt3d.edit().state.rbrush])
  const camMoved = await p.evaluate(() => drampt3d.camera().position.toArray().map(v => Math.round(v)))
  check('Alt + right-drag → makes the Relief brush bigger (no orbit)', s1 >= s0 * 1.8, `${s0} → ${s1}px`)
  await p.click('#edit-tab-sculpt'); await p.waitForTimeout(400)
  const r0 = await p.evaluate(() => drampt3d.edit().state.radius)
  { const [x, y] = await screenOf(sheath, [0, Y(0.5), zFront]); await p.mouse.move(x, y); await p.keyboard.down('Alt'); await p.mouse.down({ button: 'right' }); await p.mouse.move(x - 100, y, { steps: 6 }); await p.mouse.up({ button: 'right' }); await p.keyboard.up('Alt') }
  const r1 = await p.evaluate(() => drampt3d.edit().state.radius)
  check('…and the Sculpt brush smaller toward ←', r1 < r0, `${r0} → ${r1}px`)
  const st0 = await p.evaluate(() => drampt3d.edit().state.strength)
  { const [x, y] = await screenOf(sheath, [0, Y(0.5), zFront]); await p.mouse.move(x, y); await p.keyboard.down('Alt'); await p.mouse.down({ button: 'right' }); await p.mouse.move(x + 4, y - 40, { steps: 6 }); await p.mouse.up({ button: 'right' }); await p.keyboard.up('Alt') }
  const st1 = await p.evaluate(() => ({ s: drampt3d.edit().state.strength, r: drampt3d.edit().state.radius }))
  check('…↑ raises the Strength only', st1.s === Math.min(100, st0 + 20) && st1.r === r1, `${st0} → ${st1.s}, radius ${st1.r}`)
  check('the view didn\'t orbit', JSON.stringify(camMoved) === JSON.stringify(await p.evaluate(() => drampt3d.camera().position.toArray().map(v => Math.round(v)))))
  await p.click('#edit-tab-relief'); await p.waitForTimeout(300)

  // Use a 2D drawing as a stamp
  await p.click('#relief-use-drawing'); await p.waitForTimeout(300)
  const motifs = await p.evaluate(() => drampt3d.settings().motifs || [])
  check('Use 2D drawing as stamp makes a motif from the selected 2D drawing', motifs.length === 1 && (await p.evaluate(() => drampt3d.edit().state.rmotif)) === motifs[0].id, JSON.stringify(motifs.map(m => m.name)))

  // Wrap pattern on the box
  await p.keyboard.press('Escape')
  await p.evaluate(([box]) => { drampt3d.descs().find(d => d.id === box).hidden = false; drampt3d.rebuildAll(); drampt3d.commit() }, [box])
  await p.evaluate(id => { drampt3d.select([id]); drampt3d.setView('persp'); drampt3d.frame(); drampt3d.edit().enter(id) }, box); await p.waitForTimeout(200)
  await p.click('#edit-tab-relief'); await p.click('#motif-leaf'); await p.evaluate(() => { drampt3d.edit().state.rsize.stamp = 12 })
  await p.click('#relief-wrap'); await p.waitForTimeout(800)
  const wrapped = await heights(box)
  check('Wrap pattern tiles the motif over the whole object', wrapped && wrapped.n > wrapped.S * wrapped.S * 0.08, wrapped && `${(wrapped.n / (wrapped.S * wrapped.S) * 100).toFixed(0)}% of the map`)
  await p.keyboard.press('Escape'); await p.waitForTimeout(300)
  check('leaving Edit mode keeps the relief on the object', await p.evaluate(id => !!drampt3d.objects.get(id).children[0].material.normalMap, box))

  // Export: GLB with a normal map; OBJ as a zip with the maps; STL says relief isn't in it
  const glb = await p.evaluate(async () => { const out = await drampt3d.exportFile('glb'); const buf = new Uint8Array(await out.blob.arrayBuffer()); const len = new DataView(buf.buffer).getUint32(12, true); return JSON.parse(new TextDecoder().decode(buf.subarray(20, 20 + len))) })
  const withNormal = (glb.materials || []).filter(m => m.normalTexture).length
  check('GLB export carries the relief normal map (and the patina colour map)', withNormal >= 2 && (glb.materials || []).some(m => m.normalTexture && m.pbrMetallicRoughness?.baseColorTexture), `${withNormal} materials with normal maps, ${glb.images?.length} images`)
  const obj = await p.evaluate(async () => { const out = await drampt3d.exportFile('obj'); return { ext: out.ext, size: out.blob.size } })
  check('OBJ export with relief is a zip with the material and maps', obj.ext === 'zip' && obj.size > 2000, JSON.stringify(obj))

  // ---- Outliner folders
  await p.evaluate(([a, b]) => drampt3d.select([a, b]), [sheath, box])
  await p.keyboard.press('Control+g'); await p.waitForTimeout(300)
  const folder = await p.evaluate(() => { const f = drampt3d.descs().find(d => d.type === 'folder'); return f && { id: f.id, children: f.children } })
  check('Ctrl/Cmd+G puts the selected objects in a folder', folder && folder.children.length === 2, JSON.stringify(folder))
  const worldX = id => p.evaluate(id => { const v = new (drampt3d.camera().position.constructor)(); drampt3d.objects.get(id).getWorldPosition(v); return Math.round(v.x) }, id)
  const x0 = await worldX(sheath)
  await p.fill('#prop-pos-x', '50'); await p.press('#prop-pos-x', 'Enter'); await p.waitForTimeout(200)
  check('moving the folder moves everything in it', (await worldX(sheath)) === x0 + 50, `${x0} → ${await worldX(sheath)}`)
  await p.locator('#outliner li.folder .vis').click(); await p.waitForTimeout(200)
  const vis = await p.evaluate(id => { let o = drampt3d.objects.get(id), v = true; while (o) { v = v && o.visible; o = o.parent } return v }, sheath)
  check('hiding the folder hides what is in it', !vis)
  const glbHidden = await p.evaluate(async () => { const out = await drampt3d.exportFile('glb'); return out ? out.blob.size : 0 })
  await p.locator('#outliner li.folder .vis').click(); await p.waitForTimeout(200)
  await p.evaluate(id => drampt3d.select([id]), folder.id)
  await p.click('#prop-isolate'); await p.waitForTimeout(200)
  const formShown = await p.evaluate(id => drampt3d.objects.get(id).visible, form)
  await p.click('#prop-isolate'); await p.waitForTimeout(200)
  check('Isolate shows the folder alone', !formShown)
  await p.evaluate(() => drampt3d.select([]))
  await p.evaluate(id => { drampt3d.setView('persp'); drampt3d.frame() }, sheath); await p.waitForTimeout(400)
  await p.locator('#panel3d').screenshot({ path: out + '/relief-3-outliner-folders.png' })

  // ---- Reload keeps relief (IndexedDB) and folders
  await p.waitForTimeout(800)
  await p.reload(); await p.waitForTimeout(1800)
  for (let i = 0; i < 20 && await p.evaluate(id => drampt3d.relief.surface(id)?.missing, sheath); i++) await p.waitForTimeout(500)
  const back = await p.evaluate(id => { const s = drampt3d.relief.surface(id); let n = 0; if (s) for (const v of s.comp) if (Math.abs(v) > 1e-4) n++
    const d = drampt3d.descs().find(x => x.id === id)
    return { n, folder: drampt3d.descs().some(d => d.type === 'folder'), surface: !!s, missing: s?.missing, layers: d?.relief?.layers.map(l => l.data), shown: drampt3d.objects.get(id)?.visible } }, sheath)
  check('after a reload the relief and the folder are back', back.n > 100 && back.folder, JSON.stringify(back))
  // a clean final picture: the sheath alone, front three-quarter, oxidised silver
  await p.evaluate(([box, form, sheath]) => {
    for (const d of drampt3d.descs()) if (d.id === box || d.id === form) d.hidden = true
    drampt3d.rebuildAll(); drampt3d.commit(); drampt3d.select([]); drampt3d.setView('persp')
    const c = drampt3d.camera(); c.position.set(60, 140, 190); drampt3d.frame()
  }, [box, form, sheath]); await p.waitForTimeout(800)
  await p.screenshot({ path: out + '/relief-4-sheath.png' })

  // (1.1.3) Zoom by clicking: hold Z and click or drag; moving alone doesn't zoom; a tap picks Zoom
  { const r = await canvasBox(), cx = r.x + r.width / 2, cy = r.y + r.height / 2; await p.mouse.move(cx, cy)
    const dist = () => p.evaluate(() => { const c = drampt3d.camera(); return c.position.distanceTo(drampt3d.target ? drampt3d.target() : new drampt3d.THREE.Vector3()) })
    const n0 = await p.evaluate(() => drampt3d.descs().length)
    const d0 = await dist()
    await p.keyboard.down('z'); await p.mouse.move(cx, cy - 150, { steps: 8 })
    const dHover = await dist()
    check('3D: holding Z and only moving the pointer no longer zooms', Math.abs(dHover - d0) < 0.01 * d0, `${d0.toFixed(0)} → ${dHover.toFixed(0)}`)
    await p.mouse.down(); await p.mouse.move(cx, cy - 300, { steps: 8 }); await p.mouse.up()
    const d1 = await dist()
    check('3D: hold Z and drag up brings the view closer', d1 < d0 * 0.6, `${d0.toFixed(0)} → ${d1.toFixed(0)}`)
    await p.mouse.click(cx, cy); const d2 = await dist()
    await p.keyboard.down('Alt'); await p.mouse.click(cx, cy); await p.keyboard.up('Alt'); const d3 = await dist()
    await p.keyboard.up('z')
    check('3D: hold Z and click zooms in a step, Alt-click out; nothing selected or drawn', d2 < d1 * 0.9 && d3 > d2 * 1.15 && (await p.evaluate(() => drampt3d.descs().length)) === n0, `${d1.toFixed(0)} → ${d2.toFixed(0)} → ${d3.toFixed(0)}`)
    check('3D: using Z this way keeps the tool', await p.evaluate(() => document.getElementById('tool3d-dolly').getAttribute('aria-pressed') !== 'true'))
    await p.keyboard.press('z')
    check('3D: a tap of Z picks the Zoom tool', await p.evaluate(() => document.getElementById('tool3d-dolly').getAttribute('aria-pressed') === 'true')) }

  check('no page errors', errors.length === 0, errors.join(' | '))
  await b.close()
  const failed = results.filter(r => !r).length
  console.log(`\n${results.length - failed}/${results.length} passed`)
  process.exit(failed ? 1 : 0)
})()
