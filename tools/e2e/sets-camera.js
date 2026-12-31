// 1.0: sets, the camera (Look through, lens, blur, shots, moves), walk mode, the model,
// video recording (MP4 and the WebM fallback), Send with a video, and the 2D timelapse.
// Usage: node tools/e2e/sets-camera.js <out folder>   (drampt server running on 47717; needs WebGL)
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
  await p.evaluate(() => { localStorage.removeItem('drampt.scene.v1'); localStorage.setItem('drampt.mode', '3d') })
  await p.reload(); await p.waitForTimeout(1500)
  await p.evaluate(() => {
    drampt3d.addDressForm()
    drampt3d.addPrimitive('torus'); const t = drampt3d.descs().at(-1); t.material.finish = 'brass'; t.material.color = '#c9a45a'; t.position = [70, 30, 0]; t.rotation = [90, 0, 0]
    drampt3d.rebuildAll(); drampt3d.commit(); drampt3d.select([])
  })
  const shot = async name => p.screenshot({ path: `${out}/${name}.png` })

  // ---- Sets
  const sets = ['cove', 'runway', 'concrete', 'cube', 'void']
  for (const s of sets) {
    await p.selectOption('#prop-set', s); await p.waitForTimeout(500)
    const built = await p.evaluate(() => { let set = null; drampt3d.scene.traverse(o => { if (o.name === 'set') set = o }); return set ? set.children.length : 0 })
    check(`the ${s} set builds`, built > 1, `${built} parts`)
    await shot(`set-${s}`)
  }
  await p.selectOption('#prop-set', 'cove'); await p.waitForTimeout(300)
  const bg0 = await p.evaluate(() => drampt3d.scene.background.getHexString())
  await p.evaluate(() => { const el = document.getElementById('prop-set-color'); el.value = '#c8d8e8'; el.dispatchEvent(new Event('change')) }); await p.waitForTimeout(300)
  check('a set dial (colour) changes the set', (await p.evaluate(() => drampt3d.scene.background.getHexString())) !== bg0)
  await p.keyboard.press('Control+z'); await p.waitForTimeout(300)
  check('undo puts the set back', (await p.evaluate(() => drampt3d.scene.background.getHexString())) === bg0)
  const glb = await p.evaluate(async () => { const o = await drampt3d.exportFile('glb'); const buf = new Uint8Array(await o.blob.arrayBuffer()); const n = new DataView(buf.buffer).getUint32(12, true); return JSON.parse(new TextDecoder().decode(buf.subarray(20, 20 + n))) })
  check('the set isn\'t exported in GLB', (glb.meshes || []).length <= 4, `${(glb.meshes || []).length} meshes`)

  // ---- Camera
  await p.keyboard.press('Shift+A'); await p.click('#add-camera'); await p.waitForTimeout(300)
  const cam = await p.evaluate(() => drampt3d.descs().find(d => d.type === 'camera'))
  check('＋ Add → Camera puts a camera in the Outliner', !!cam && (await p.textContent('#outliner')).includes(cam.name))
  check('the Shots strip shows for a selected camera', await p.isVisible('#shots'))
  await p.keyboard.press('0'); await p.waitForTimeout(400)
  const frame = await p.evaluate(() => { const r = document.getElementById('camFrame').getBoundingClientRect(); return { visible: !document.getElementById('camFrame').hidden, aspect: r.width / r.height } })
  check('Look through (0) shows the frame in 9:16', frame.visible && Math.abs(frame.aspect - 9 / 16) < 0.01, JSON.stringify(frame))
  const fov50 = await p.evaluate(() => drampt3d.camera().fov)
  await p.selectOption('#cam-lens', '85'); await p.waitForTimeout(200)
  const fov85 = await p.evaluate(() => drampt3d.camera().fov)
  check('a longer lens narrows the view', fov85 < fov50 * 0.75, `${fov50.toFixed(1)}° → ${fov85.toFixed(1)}°`)
  await p.check('#cam-blur'); await p.waitForTimeout(300)
  check('background blur draws through the blur pass', await p.evaluate(() => drampt3d.cameraTools().renderView()))
  await shot('camera-look-through-blur')
  await p.uncheck('#cam-blur'); await p.waitForTimeout(200)

  // ---- Shots: two shots, played back
  const camId = cam.id
  await p.evaluate(id => drampt3d.select([id]), camId)
  await p.click('#shot-add'); await p.waitForTimeout(100)
  await p.evaluate(() => { const c = drampt3d.camera(); c.position.x += 120; drampt3d.cameraTools().viewMoved() })
  await p.click('#shot-add'); await p.waitForTimeout(300)
  const poses = await p.evaluate(async id => {
    const m = await import('./camera3d.js'), d = drampt3d.descs().find(x => x.id === id), T = m.totalTime(d)
    const at = t => m.poseAt(d, t).p.toArray().map(v => Math.round(v))
    return { T, shots: d.shots.map(s => s.p.map(Math.round)), a: at(0), mid: at(T / 2), z: at(T) }
  }, camId)
  check('the camera passes through both shots, in order', JSON.stringify(poses.a) === JSON.stringify(poses.shots[0]) && JSON.stringify(poses.z) === JSON.stringify(poses.shots[1]) &&
    poses.mid[0] > poses.a[0] && poses.mid[0] < poses.z[0], JSON.stringify(poses))
  await p.click('#shot-preview'); await p.waitForTimeout(700)
  check('▶ Preview plays the shots in the view', await p.evaluate(() => drampt3d.cameraTools().playing))
  await p.click('#shot-preview')

  // ---- Ready-made moves
  await p.selectOption('#shot-move', 'orbit'); await p.waitForTimeout(200)
  const turn = await p.evaluate(async id => { const m = await import('./camera3d.js'), d = drampt3d.descs().find(x => x.id === id), T = m.totalTime(d); return { T, d: m.poseAt(d, 0).p.distanceTo(m.poseAt(d, T).p), shots: d.shots.length } }, camId)
  check('an orbit ends where it starts', turn.shots === 16 && turn.d < 1, JSON.stringify(turn))
  await p.selectOption('#shot-move', 'turntable'); await p.waitForTimeout(200)
  const tt = await p.evaluate(id => { const d = drampt3d.descs().find(x => x.id === id); return { shots: d.shots.length, effect: d.effect } }, camId)
  const dress = await p.evaluate(() => drampt3d.descs().find(d => d.type === 'dressform').id)
  const rotY = () => p.evaluate(id => Math.round(new (drampt3d.camera().rotation.constructor)().setFromQuaternion(drampt3d.objects.get(id).quaternion).y * 100) / 100, dress)
  const r0 = await rotY()
  await p.click('#shot-preview'); await p.waitForTimeout(1500)
  const r1 = await rotY()
  await p.click('#shot-preview'); await p.waitForTimeout(100)
  const r2 = await rotY()
  check('a turntable keeps the camera still and turns the piece, then puts it back', tt.shots === 1 && tt.effect === 'turntable' && r1 !== r0 && r2 === r0, `${JSON.stringify(tt)} rotation ${r0} → ${r1} → ${r2}`)
  await p.selectOption('#shot-move', 'pushin'); await p.waitForTimeout(200)
  const push = await p.evaluate(async id => { const m = await import('./camera3d.js'), d = drampt3d.descs().find(x => x.id === id), T = m.totalTime(d)
    const dist = t => { const q = m.poseAt(d, t); return q.p.distanceTo(q.target) }; return [dist(0), dist(T)] }, camId)
  check('a push-in ends closer', push[1] < push[0] * 0.6, push.map(Math.round).join(' → '))
  await p.selectOption('#shot-move', 'orbit'); await p.waitForTimeout(200)
  await shot('shots-strip-orbit')

  // ---- Record: a 2-second draft, frame by frame, as MP4
  await p.evaluate(id => { const d = drampt3d.descs().find(x => x.id === id); d.shots = d.shots.map(s => ({ ...s, travel: 2 / 16 })) }, camId)
  const video = await p.evaluate(async id => {
    const d = drampt3d.descs().find(x => x.id === id)
    const outv = await drampt3d.cameraTools().record(d, { width: 270, height: 480, fps: 30 }, () => {})
    const head = new Uint8Array(await outv.blob.arrayBuffer())
    const has = t => { const s = new TextDecoder('latin1').decode(head); return s.includes(t) }
    const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(outv.blob)
    const meta = await new Promise(r => { v.onloadedmetadata = () => r({ duration: v.duration, w: v.videoWidth, h: v.videoHeight }); v.onerror = () => r({ error: true }) })
    return { ext: outv.ext, ftyp: new TextDecoder().decode(head.subarray(4, 8)), moov: has('moov'), ...meta, poster: outv.poster && outv.poster.type, size: outv.blob.size }
  }, camId)
  check('Record makes an MP4 (ftyp, moov) that plays', video.ext === 'mp4' && video.ftyp === 'ftyp' && video.moov && video.w === 270 && video.h === 480, JSON.stringify(video))
  check('…of the right length (2 s at 30 fps)', Math.abs(video.duration - 2) < 0.05, `${video.duration}s`)
  check('…with a poster PNG (the first frame)', video.poster === 'image/png')
  const fallback = await p.evaluate(async id => {
    const saved = window.VideoEncoder; window.VideoEncoder = undefined
    try { const d = drampt3d.descs().find(x => x.id === id); const o = await drampt3d.cameraTools().record({ ...d, shots: d.shots.slice(0, 3), loop: false }, { width: 270, height: 480, fps: 30 }, () => {}); return { ext: o.ext, size: o.blob.size } }
    finally { window.VideoEncoder = saved }
  }, camId)
  check('without a frame-by-frame encoder it records live as WebM', fallback.ext === 'webm' && fallback.size > 1000, JSON.stringify(fallback))

  // The Video panel, and Send with the video
  await p.click('#shot-video'); await p.check('#vid-draft'); await p.click('#vid-record')
  await p.waitForSelector('.ask.video .result video', { timeout: 300000 })
  await shot('video-panel')
  await p.fill('#note', 'Turntable test')
  const sent = await p.evaluate(async () => {
    const r = await fetch('/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ png: 'iVBORw0KGgo=', svg: '<svg/>', video: btoa('not a video at all'), videoExt: 'mp4' }) })
    return r.status
  })
  check('the server refuses a "video" that isn\'t one', sent === 400, String(sent))
  const [resp] = await Promise.all([p.waitForResponse(r => r.url().endsWith('/send')), p.click('#vid-send')])
  const saved = await resp.json()
  check('Send saves the MP4 and its first frame into the project', /\.mp4$/.test(saved.video || '') && /\.png$/.test(saved.png), JSON.stringify(saved))
  const fs = require('fs')
  check('…and the saved file is a real MP4', fs.existsSync(saved.video) && fs.readFileSync(saved.video).subarray(4, 8).toString() === 'ftyp')
  await p.click('#vid-close')

  // ---- Walk mode
  await p.keyboard.press('0'); await p.waitForTimeout(200)    // step out of the camera
  await p.evaluate(() => drampt3d.select([]))
  await p.keyboard.press('`'); await p.waitForTimeout(200)
  const w0 = await p.evaluate(() => drampt3d.camera().position.toArray())
  await p.keyboard.down('w'); await p.waitForTimeout(700); await p.keyboard.up('w'); await p.waitForTimeout(100)
  const w1 = await p.evaluate(() => drampt3d.camera().position.toArray())
  check('walk mode: W moves forward at eye height (165 cm)', Math.hypot(w1[0] - w0[0], w1[2] - w0[2]) > 40 && Math.abs(w1[1] - 165) < 0.5, `${w0.map(Math.round)} → ${w1.map(Math.round)}`)
  await shot('walk-mode')
  await p.keyboard.press('Escape'); await p.waitForTimeout(200)
  check('Esc leaves walk mode', await p.evaluate(() => !drampt3d.cameraTools().walking))

  // ---- The model, placed on the set
  await p.evaluate(() => drampt3d.addModel()); await p.waitForTimeout(200)
  const model = await p.evaluate(() => drampt3d.descs().at(-1))
  await p.evaluate(id => { const d = drampt3d.descs().find(x => x.id === id); d.position = [150, 40, -80]; drampt3d.rebuildAll(); drampt3d.select([id]) }, model.id)
  await p.click('#prop-place'); await p.waitForTimeout(200)
  const placed = await p.evaluate(id => { const o = drampt3d.objects.get(id), box = new (drampt3d.camera().position.constructor)()
    o.updateMatrixWorld(true); let minY = Infinity; o.traverse(c => { if (c.isMesh) { c.geometry.computeBoundingBox(); const bb = c.geometry.boundingBox.clone().applyMatrix4(c.matrixWorld); minY = Math.min(minY, bb.min.y) } })
    o.getWorldPosition(box); return { x: Math.round(box.x), z: Math.round(box.z), minY: Math.round(minY * 10) / 10, h: drampt3d.descs().find(d => d.id === id).params.height } }, model.id)
  check('＋ Add → Model, and Place on set stands it at the middle on the floor', placed.x === 0 && placed.z === 0 && Math.abs(placed.minY) < 0.6, JSON.stringify(placed))
  await p.evaluate(() => drampt3d.select([])); await p.selectOption('#prop-set', 'runway'); await p.waitForTimeout(500)
  await p.evaluate(() => { const c = drampt3d.camera(); c.position.set(80, 160, 380); drampt3d.frame() }); await p.waitForTimeout(400)
  await shot('model-on-runway')

  // ---- Reload keeps the set and the camera's shots
  await p.waitForTimeout(600); await p.reload(); await p.waitForTimeout(1800)
  const back = await p.evaluate(() => ({ set: drampt3d.settings().set?.name, shots: drampt3d.descs().find(d => d.type === 'camera')?.shots.length }))
  check('after a reload the set and the shots are back', back.set === 'runway' && back.shots === 16, JSON.stringify(back))

  // ---- 2D: the sketch timelapse
  await p.click('#mode2d'); await p.waitForTimeout(400); await p.click('#newSheet')
  const stage = async () => (await p.$('#stage')).boundingBox()
  const at = async (x, y) => { const s = await stage(); const v = await p.evaluate(([x, y]) => { const v = drampt.project.view.projectToView(new paper.Point(x, y)); return [v.x, v.y] }, [x, y]); return [s.x + v[0], s.y + v[1]] }
  const stroke = async pts => { await p.mouse.move(...await at(...pts[0])); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...await at(...q), { steps: 6 }); await p.mouse.up() }
  await p.keyboard.press('b')
  await stroke([[300, 300], [500, 420], [700, 300]]); await stroke([[300, 700], [900, 700]]); await stroke([[600, 900], [600, 1300]])
  await p.click('#exportBtn'); await p.click('#export-timelapse')
  await p.selectOption('#tl-size', '9:16'); await p.check('#tl-draft')
  await p.evaluate(() => { const r = document.getElementById('tl-length'); r.value = 4; r.dispatchEvent(new Event('input')) })
  await p.click('#tl-record')
  await p.waitForSelector('#timelapse .result video', { timeout: 120000 })
  const tl = await p.evaluate(async () => {
    const v = document.querySelector('#timelapse .result video'); await new Promise(r => { if (v.readyState >= 1) r(); else v.onloadedmetadata = r })
    const ink = async t => { v.pause(); v.currentTime = t; await new Promise(r => { v.onseeked = r }); const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; const g = c.getContext('2d'); g.drawImage(v, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 16) if (d[i] < 128) n++; return n }
    return { d: v.duration, first: await ink(0.03), mid: await ink(1.6), end: await ink(3.95) }
  })
  check('the timelapse is a video of the right length', Math.abs(tl.d - 4) < 0.05, `${tl.d}s`)
  check('its middle shows some of the drawing, but not all', tl.first < tl.mid && tl.mid < tl.end * 0.9, JSON.stringify(tl))
  await shot('timelapse-panel')

  check('no page errors', errors.length === 0, errors.join(' | '))
  await b.close()
  const failed = results.filter(r => !r).length
  console.log(`\n${results.length - failed}/${results.length} passed`)
  process.exit(failed ? 1 : 0)
})()
