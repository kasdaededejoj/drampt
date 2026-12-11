// 1.1.1 Right sizes in every export: GLB and USDZ in metres, STL and OBJ in millimetres, and
// import reading each format in its own unit (with the other units tried when a size makes no
// sense). 1.2 adds Bake to surface here.
// Usage: node tools/e2e/3d-print.js <out folder>   (needs WebGL; stops, never fakes a pass, without it)
const { chromium } = require('playwright')
const fs = require('fs')
const out = process.argv[2]
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`) }
const near = (a, b, tol) => Math.abs(a - b) <= tol

// Extents of a model file, read the way other apps read it (no drampt code involved).
function span(pts) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
  for (const q of pts) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], q[i]); hi[i] = Math.max(hi[i], q[i]) }
  return { size: hi.map((h, i) => +(h - lo[i]).toFixed(4)), lo, hi }
}
function stlPoints(buf) {
  const n = buf.readUInt32LE(80), pts = []
  for (let t = 0; t < n; t++) for (let v = 0; v < 3; v++) { const o = 84 + t * 50 + 12 + v * 12; pts.push([buf.readFloatLE(o), buf.readFloatLE(o + 4), buf.readFloatLE(o + 8)]) }
  return pts
}
const objPoints = text => text.split('\n').filter(l => l.startsWith('v ')).map(l => l.trim().split(/\s+/).slice(1, 4).map(Number))
function glbParts(buf) {
  const len = buf.readUInt32LE(12), json = JSON.parse(buf.subarray(20, 20 + len).toString('utf8'))
  // each mesh: its POSITION accessor's min and max, through the scale and place of every node above it
  // (the pieces here aren't turned, so scale and translation are enough)
  const parts = []
  const walk = (i, S, T) => {
    const n = json.nodes[i], m = n.matrix   // three.js writes a matrix (column-major) unless asked for TRS
    const s = m ? [m[0], m[5], m[10]] : n.scale || [1, 1, 1], t = m ? [m[12], m[13], m[14]] : n.translation || [0, 0, 0]
    const T2 = T.map((v, k) => v + S[k] * t[k]), S2 = S.map((v, k) => v * s[k])
    if (n.mesh !== undefined) {
      const acc = json.accessors[json.meshes[n.mesh].primitives[0].attributes.POSITION]
      parts.push({ size: acc.max.map((m, k) => +((m - acc.min[k]) * Math.abs(S2[k])).toFixed(4)), at: T2.map(v => +v.toFixed(4)) })
    }
    for (const c of n.children || []) walk(c, S2, T2)
  }
  for (const i of json.scenes[json.scene || 0].nodes) walk(i, [1, 1, 1], [0, 0, 0])
  return parts
}
function usdzInfo(buf) {
  const text = buf.toString('latin1')
  const mpu = (text.match(/metersPerUnit\s*=\s*([\d.]+)/) || [])[1]
  const m = text.match(/point3f\[\] points = \[([^\]]*)\]/)
  const pts = m ? [...m[1].matchAll(/\(([^)]*)\)/g)].map(x => x[1].split(',').map(Number)) : []
  return { metersPerUnit: Number(mpu), ...span(pts) }
}

;(async () => {
  const b = await chromium.launch()
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://127.0.0.1:47717' })
  await ctx.addInitScript(() => { try { localStorage.setItem('drampt.layout', 'full') } catch (_) { /* fine */ } })
  const p = await ctx.newPage()
  const errors = []; p.on('pageerror', e => { errors.push(e.message); console.log('PAGE ERROR', e.message) })
  await p.goto('http://127.0.0.1:47717/'); await p.waitForTimeout(400)
  if (!await p.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))) { console.log('STOP  no WebGL'); process.exit(2) }
  await p.evaluate(() => { localStorage.removeItem('drampt.scene.v1'); localStorage.setItem('drampt.mode', '2d') })
  await p.reload(); await p.waitForTimeout(500)
  await p.click('#mode3d'); await p.waitForTimeout(1000)

  // Export through the menu's own code (drampt.exportAs), catching the file instead of saving it.
  const exportAs = fmt => p.evaluate(async fmt => {
    let blob, name
    window.dramptSave = async (n, b) => { blob = b; name = n }
    await drampt.exportAs(fmt); delete window.dramptSave
    const bytes = new Uint8Array(await blob.arrayBuffer()); let bin = ''
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return { name, b64: btoa(bin), said: document.getElementById('status').textContent }
  }, fmt)
  const importBack = (b64, name) => p.evaluate(async ([b64, name]) => {
    const bin = atob(b64), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i)
    const before = drampt3d.descs().length
    await drampt3d.importFile(new File([a], name))
    const d = drampt3d.descs()[before]; if (!d) return null
    const T = drampt3d.THREE, s = new T.Box3().setFromObject(drampt3d.objects.get(d.id)).getSize(new T.Vector3())
    const size = [s.x, s.y, s.z].map(v => +v.toFixed(2))
    const said = document.getElementById('status').textContent
    drampt3d.undo()   // take it out again, so each import is measured alone
    return { size, said }
  }, [b64, name])

  // ---- a 60 cm box, the default
  await p.evaluate(() => drampt3d.addPrimitive('box')); await p.waitForTimeout(300)
  const boxId = await p.evaluate(() => drampt3d.descs().at(-1).id)
  const cm = await p.evaluate(id => { const T = drampt3d.THREE, s = new T.Box3().setFromObject(drampt3d.objects.get(id)).getSize(new T.Vector3()); return s.x }, boxId)
  check('the box is 60 cm in the studio', near(cm, 60, 0.01), `${cm}`)

  const glb = await exportAs('glb'), glbBuf = Buffer.from(glb.b64, 'base64'), gp = glbParts(glbBuf)
  check('GLB is in metres: the 60 cm box is 0.6 across', gp.length === 1 && gp[0].size.every(v => near(v, 0.6, 0.001)), JSON.stringify(gp))
  check('the message says GLB is in metres', /GLB, in metres/.test(glb.said), glb.said)
  const send = await p.evaluate(async () => { const g = new Uint8Array(await drampt3d.toGlb()); let bin = ''; for (let i = 0; i < g.length; i += 0x8000) bin += String.fromCharCode(...g.subarray(i, i + 0x8000)); return btoa(bin) })
  const sp = glbParts(Buffer.from(send, 'base64'))
  check('Send\'s .glb is in metres too', sp.length === 1 && sp[0].size.every(v => near(v, 0.6, 0.001)), JSON.stringify(sp))

  const stl = await exportAs('stl'), stlBuf = Buffer.from(stl.b64, 'base64'), ss = span(stlPoints(stlBuf))
  check('STL is in millimetres: the box is 600 across', ss.size.every(v => near(v, 600, 0.01)), JSON.stringify(ss.size))
  check('the message says STL is in millimetres, as slicers read it', /STL, in millimetres, as slicers read it/.test(stl.said), stl.said)

  const obj = await exportAs('obj'), objText = Buffer.from(obj.b64, 'base64').toString('utf8'), os = span(objPoints(objText))
  check('OBJ is in millimetres: the box is 600 across', os.size.every(v => near(v, 600, 0.01)), JSON.stringify(os.size))
  check('the message says to choose mm in CLO3D or Marvelous Designer', /OBJ, in millimetres: choose mm/.test(obj.said), obj.said)

  const usdz = await exportAs('usdz'), us = usdzInfo(Buffer.from(usdz.b64, 'base64'))
  check('USDZ is in metres (metersPerUnit 1, the box 0.6 across)', us.metersPerUnit === 1 && us.size.every(v => near(v, 0.6, 0.001)), `metersPerUnit ${us.metersPerUnit}, ${JSON.stringify(us.size)}`)

  // ---- position counts too: a Mirror X twin 50 cm either side of the middle
  await p.evaluate(id => { const d = drampt3d.descs().find(x => x.id === id); d.position = [50, 0, 0]; d.mirror = true; drampt3d.rebuildAll() }, boxId)
  await p.waitForTimeout(200)
  const gm = glbParts(Buffer.from((await exportAs('glb')).b64, 'base64'))
  const xs = gm.map(q => q.at[0]).sort((a, c) => a - c)
  check('GLB places the piece and its mirror twin at ±0.5 m', gm.length === 2 && near(xs[0], -0.5, 0.001) && near(xs[1], 0.5, 0.001), JSON.stringify(gm))
  const sm = span(stlPoints(Buffer.from((await exportAs('stl')).b64, 'base64')))
  check('STL places them at ±500 mm (from -800 to 800)', near(sm.lo[0], -800, 0.01) && near(sm.hi[0], 800, 0.01), `${sm.lo[0]} … ${sm.hi[0]}`)
  await p.evaluate(id => { const d = drampt3d.descs().find(x => x.id === id); d.position = [0, 0, 0]; d.mirror = false; drampt3d.rebuildAll() }, boxId)
  await p.waitForTimeout(200)

  // ---- import reads each back at its own size
  for (const [fmt, file] of [['glb', glb], ['stl', stl], ['obj', obj]]) {
    const back = await importBack(file.b64, `back.${fmt}`)
    const unit = fmt === 'glb' ? 'metres' : 'millimetres'
    check(`a drampt ${fmt.toUpperCase()} comes back at 60 cm, read as ${unit}`, back && back.size.every(v => near(v, 60, 0.05)) && back.said.includes(`read as ${unit}`), back && `${back.size} · ${back.said}`)
  }

  // ---- files from elsewhere: units guessed when the format's own one makes no sense
  const stlOf = (s, tris = 12) => {  // a cube of side s, as a binary STL
    const v = [[0, 0, 0], [s, 0, 0], [s, s, 0], [0, s, 0], [0, 0, s], [s, 0, s], [s, s, s], [0, s, s]]
    const f = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [2, 3, 7], [2, 7, 6], [1, 2, 6], [1, 6, 5], [0, 4, 7], [0, 7, 3]]
    const buf = Buffer.alloc(84 + tris * 50); buf.writeUInt32LE(tris, 80)
    f.forEach((t, i) => t.forEach((k, j) => v[k].forEach((c, a) => buf.writeFloatLE(c, 84 + i * 50 + 12 + j * 12 + a * 4))))
    return buf.toString('base64')
  }
  const fromMm = await importBack(stlOf(30), 'button-mm.stl')
  check('a 30 mm STL from a slicer comes in at 3 cm', fromMm && fromMm.size.every(v => near(v, 3, 0.01)) && fromMm.said.includes('read as millimetres'), fromMm && `${fromMm.size} · ${fromMm.said}`)
  const fromM = await importBack(stlOf(1.7), 'body-m.stl')
  check('a 1.7 STL in metres (Blender) comes in at 170 cm, read as metres', fromM && fromM.size.every(v => near(v, 170, 0.05)) && fromM.said.includes('read as metres'), fromM && `${fromM.size} · ${fromM.said}`)
  const objMm = Buffer.from(['v 0 0 0', 'v 1700 0 0', 'v 0 1700 0', 'v 0 0 400', 'f 1 2 3', 'f 1 3 4', 'f 1 2 4', 'f 2 3 4'].join('\n')).toString('base64')
  const fromClo = await importBack(objMm, 'avatar-mm.obj')
  check('a 1700 mm OBJ (a CLO3D avatar) comes in 170 cm tall, not shrunk', fromClo && near(fromClo.size[1], 170, 0.05), fromClo && `${fromClo.size} · ${fromClo.said}`)
  const old = await p.evaluate(async () => {   // a GLB written in centimetres (drampt before 1.1.1)
    const T = drampt3d.THREE
    const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js').catch(() => ({}))
    return !!GLTFExporter && T.REVISION
  }).catch(() => false)
  if (old) {
    const oldGlb = await p.evaluate(async () => {
      const T = drampt3d.THREE, { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js')
      const g = new Uint8Array(await new GLTFExporter().parseAsync(new T.Mesh(new T.BoxGeometry(65, 65, 65)), { binary: true }))
      let bin = ''; for (let i = 0; i < g.length; i += 0x8000) bin += String.fromCharCode(...g.subarray(i, i + 0x8000)); return btoa(bin)
    })
    const back = await importBack(oldGlb, 'old-cm.glb')
    check('a GLB in centimetres (drampt before 1.1.1) still comes in at 65 cm', back && back.size.every(v => near(v, 65, 0.05)) && back.said.includes('read as centimetres'), back && `${back.size} · ${back.said}`)
  }

  // ---- the Export menu names each unit
  await p.click('#exportBtn'); await p.waitForTimeout(200)
  const menu = await p.textContent('#exportMenu')
  check('the Export menu names the units', /GLB.*\(metres\)/.test(menu) && /OBJ.*\(mm\)/.test(menu) && /STL.*\(mm\)/.test(menu) && /USDZ.*\(metres\)/.test(menu), menu.replace(/\s+/g, ' ').slice(0, 200))
  await p.screenshot({ path: out + '/print-1-export-menu.png', clip: { x: 0, y: 0, width: 900, height: 520 } })
  await p.keyboard.press('Escape')

  // ---- (1.1.3) Ctrl/Cmd+C in 3D: a numbered Copy list at the top right; a number copies
  if (!(await p.evaluate(() => drampt3d.descs().some(d => d.type === 'box')))) await p.evaluate(() => drampt3d.addPrimitive('box'))
  await p.mouse.click(700, 500); await p.keyboard.press('Escape')
  await p.keyboard.press('Control+c'); await p.waitForTimeout(200)
  const items = await p.$$eval('#copy3dMenu button', bs => bs.map(b => b.textContent.replace(/\s+/g, ' ').trim()))
  const where = await p.evaluate(() => { const r = document.getElementById('copy3dMenu').getBoundingClientRect(); return { left: r.left, top: r.top } })
  check('Ctrl+C opens the Copy list, numbered 1 to 6 in order, at the top right', items.length === 6 && items.every((t, i) => t.startsWith(String(i + 1))) && /^1PNG/.test(items[0]) && /^3GLB/.test(items[2]) && /^6USDZ/.test(items[5]) && where.left > 900 && where.top < 120, `${items.join(' | ')} at ${Math.round(where.left)},${Math.round(where.top)}`)
  await p.screenshot({ path: out + '/print-2-copy-list.png', clip: { x: 640, y: 0, width: 800, height: 520 } })
  await p.keyboard.press('3'); await p.waitForTimeout(2500)
  const clip = await p.evaluate(() => navigator.clipboard.readText()).catch(e => 'ERR ' + e.message)
  const glbOk = /\.glb$/.test(clip) && fs.existsSync(clip) && fs.readFileSync(clip).subarray(0, 4).toString() === 'glTF'
  check('…3 saves a GLB in drampt-sketches and copies its full path', glbOk && clip.includes('drampt-sketches') && !(await p.$('#copy3dMenu')), `${clip} · ${await p.textContent('#status')}`)
  await p.keyboard.press('Control+c'); await p.waitForTimeout(150); await p.keyboard.press('5'); await p.waitForTimeout(2500)
  const clip5 = await p.evaluate(() => navigator.clipboard.readText()).catch(() => '')
  check('…5 copies an STL\'s path', /\.stl$/.test(clip5) && fs.existsSync(clip5) && fs.statSync(clip5).size > 84, clip5)
  await p.keyboard.press('Control+c'); await p.waitForTimeout(150); await p.keyboard.press('1'); await p.waitForTimeout(800)
  const png = await p.evaluate(async () => { const items = await navigator.clipboard.read(); return items[0]?.types.join(',') }).catch(e => 'ERR ' + e.message)
  check('…1 copies the view as a PNG image', /image\/png/.test(png), png)
  await p.keyboard.press('Control+c'); await p.waitForTimeout(150); await p.keyboard.press('Escape'); await p.waitForTimeout(100)
  check('…Esc closes the list', !(await p.$('#copy3dMenu')))

  check('no page errors', errors.length === 0, errors.join(' | '))
  console.log(`\n${results.filter(Boolean).length}/${results.length} passed`)
  await b.close()
  process.exit(results.every(Boolean) ? 0 : 1)
})()
