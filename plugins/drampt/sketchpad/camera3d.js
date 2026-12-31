// drampt 3D camera: a camera you place in the scene, shots it glides between, and video.
//
// A camera is an object like any other (Outliner, Move, Rotate). Look through it to
// compose: the frame (9:16, 4:5, 1:1, 16:9) is outlined and the view moves the camera.
// Shots are stored views; the camera travels between them on a smooth curve, and
// ready-made moves (turntable, orbit, push-in, crane up, walk past, light sweep, reveal)
// fill the shots in. Video renders every frame at full size, one after another,
// then the browser encodes them (mp4.js). Walk mode looks around at eye height.

import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { createVideoWriter, recordLive } from './mp4.js'

export const FRAMES = { '9:16': [9, 16], '4:5': [4, 5], '1:1': [1, 1], '16:9': [16, 9] }
export const LENSES = [24, 35, 50, 85, 135]
const OUTPUT = { '9:16': [1080, 1920], '4:5': [1080, 1350], '1:1': [1080, 1080], '16:9': [1920, 1080] }
const FSTOPS = [1.4, 2, 2.8, 4, 5.6, 8, 16]
export const MOVES = { turntable: 'Turntable (the piece turns)', orbit: 'Orbit (the camera circles)', pushin: 'Push-in', crane: 'Crane up',
  walkpast: 'Walk past', sweep: 'Light sweep', reveal: 'Reveal' }
const DEG = Math.PI / 180

// Vertical field of view (degrees) of a frame for a lens: 36 mm (full frame) across the long side.
export function frameFov(lens, aspect) {
  const [w, h] = FRAMES[aspect] || FRAMES['16:9']
  const long = 2 * Math.atan(18 / lens)
  return (h >= w ? long : 2 * Math.atan(Math.tan(long / 2) * h / w)) / DEG
}

// The camera's body in the scene: a small dark body, a lens, and lines showing what it sees.
export function cameraBody(d) {
  const g = new THREE.Group()
  const dark = new THREE.MeshStandardMaterial({ color: 0x2b2b2e, roughness: 0.5, metalness: 0.3 })
  const body = new THREE.Mesh(new THREE.BoxGeometry(12, 8, 7), dark); body.position.z = 4
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.4, 6, 20), dark); lens.rotation.x = Math.PI / 2; lens.position.z = -2
  const [w, h] = FRAMES[d.aspect] || FRAMES['16:9'], fov = frameFov(d.lens, d.aspect) * DEG, far = 45
  const y = Math.tan(fov / 2) * far, x = y * w / h, corners = [[-x, -y], [x, -y], [x, y], [-x, y]]
  const pts = []
  for (const [cx, cy] of corners) pts.push(0, 0, -5, cx, cy, -far)
  for (let i = 0; i < 4; i++) { const [a, b] = [corners[i], corners[(i + 1) % 4]]; pts.push(a[0], a[1], -far, b[0], b[1], -far) }
  pts.push(-x * 0.4, y * 1.08, -far, 0, y * 1.35, -far, 0, y * 1.35, -far, x * 0.4, y * 1.08, -far)   // the "up" mark
  const lines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)),
    new THREE.LineBasicMaterial({ color: 0x3b8cf6, transparent: true, opacity: 0.8 }))
  g.add(body, lens, lines)
  g.userData.cameraBody = true
  return g
}

const smooth = f => f * f * (3 - 2 * f)
const v3 = a => new THREE.Vector3(...a)

// How long the shots last: each holds, then travels to the next (and back to the first, looping).
export function totalTime(d) {
  const s = d.shots || []; if (!s.length) return 0
  return s.reduce((t, shot, i) => t + (shot.hold || 0) + (i < s.length - 1 || d.loop ? shot.travel || 0 : 0), 0)
}

// Where the camera is at time t (seconds): { p, target, lens, focus }.
export function poseAt(d, t) {
  const s = d.shots || [], n = s.length
  if (!n) return null
  const closed = !!d.loop && n > 1
  const curve = pts => n > 1 ? new THREE.CatmullRomCurve3(pts.map(v3), closed, 'centripetal') : null
  const pc = curve(s.map(x => x.p)), tc = curve(s.map(x => x.t))
  const at = (i, f) => {
    const j = (i + 1) % n, u = (i + f) / (closed ? n : n - 1)
    const lerp = k => s[i][k] + (s[j][k] - s[i][k]) * f
    return { p: pc.getPoint(Math.min(1, u)), target: tc.getPoint(Math.min(1, u)), lens: lerp('lens'), focus: lerp('focus') }
  }
  let acc = 0
  for (let i = 0; i < n; i++) {
    const hold = s[i].hold || 0
    if (t < acc + hold || (i === n - 1 && !closed)) return { p: v3(s[i].p), target: v3(s[i].t), lens: s[i].lens, focus: s[i].focus }
    acc += hold
    const travel = s[i].travel || 0
    if (i < n - 1 || closed) {
      if (t < acc + travel) { const f = (t - acc) / (travel || 1); return at(i, s[i].ease === false ? f : smooth(f)) }
      acc += travel
    }
  }
  return { p: v3(s[0].p), target: v3(s[0].t), lens: s[0].lens, focus: s[0].focus }
}

// A ready-made move around a subject { center, radius, size }: { shots, loop, effect }.
export function makeMove(kind, subject, d, fromDir) {
  const c = subject.center, r = Math.max(subject.radius, 5), size = subject.size || new THREE.Vector3(r * 2, r * 2, r * 2)
  const [w, h] = FRAMES[d.aspect] || FRAMES['16:9']
  const vfov = frameFov(d.lens, d.aspect) * DEG, hfov = 2 * Math.atan(Math.tan(vfov / 2) * w / h)
  // far enough that the piece's height fits the frame's height and its width the frame's width
  const across = Math.max(size.x, size.z)
  const dist = Math.max(size.y / 2 / Math.tan(vfov / 2), across / 2 / Math.tan(hfov / 2)) * 1.12 + across / 2
  const dir = (fromDir || new THREE.Vector3(0, 0, 1)).clone().setY(0).normalize()
  const side = new THREE.Vector3(dir.z, 0, -dir.x)
  const shot = (p, t, extra = {}) => ({ p: p.toArray().map(v => Math.round(v * 10) / 10), t: t.toArray().map(v => Math.round(v * 10) / 10),
    lens: d.lens, focus: Math.round(p.distanceTo(t)), hold: 0, travel: 2, ease: true, ...extra })
  const eye = c.clone().add(new THREE.Vector3(0, r * 0.15, 0))
  if (kind === 'turntable') {   // the camera stays; the piece turns once (a seamless loop)
    return { shots: [shot(eye.clone().addScaledVector(dir, dist), c, { hold: 8 })], loop: false, effect: 'turntable' }
  }
  if (kind === 'orbit') {
    const k = 16, shots = []
    for (let i = 0; i < k; i++) {
      const a = i / k * Math.PI * 2
      const p = eye.clone().addScaledVector(dir, Math.cos(a) * dist).addScaledVector(side, Math.sin(a) * dist)
      shots.push(shot(p, c, { travel: 8 / k, ease: false }))
    }
    return { shots, loop: true, effect: null }
  }
  if (kind === 'pushin') {
    const detail = c.clone().add(new THREE.Vector3(0, r * 0.35, 0))
    return { shots: [shot(eye.clone().addScaledVector(dir, dist * 1.45), c, { travel: 5 }),
      shot(detail.clone().addScaledVector(dir, dist * 0.5), detail, { hold: 0.8 })], loop: false, effect: null }
  }
  if (kind === 'crane') {
    const low = c.clone().addScaledVector(dir, dist * 1.1); low.y = Math.min(20, c.y * 0.3)
    const high = c.clone().addScaledVector(dir, dist * 0.85); high.y = c.y + r * 1.7
    return { shots: [shot(low, c, { travel: 6 }), shot(high, c, { hold: 0.5 })], loop: false, effect: null }
  }
  if (kind === 'walkpast') {
    const a = eye.clone().addScaledVector(dir, dist * 0.9).addScaledVector(side, -dist * 0.95)
    const b = eye.clone().addScaledVector(dir, dist * 0.9).addScaledVector(side, dist * 0.95)
    return { shots: [shot(a, c.clone().addScaledVector(side, -r * 0.35), { travel: 6, ease: false }), shot(b, c.clone().addScaledVector(side, r * 0.35))], loop: false, effect: null }
  }
  if (kind === 'sweep') return { shots: [shot(eye.clone().addScaledVector(dir, dist), c, { hold: 6 })], loop: false, effect: 'sweep' }
  return { shots: [shot(eye.clone().addScaledVector(dir, dist * 1.15), c, { travel: 6 }), shot(eye.clone().addScaledVector(dir, dist * 0.95), c, { hold: 0.5 })],
    loop: false, effect: 'reveal' }
}

// ---- the tools, wired to the studio through `api` ------------------------------------------
export function createCameraTools(api) {
  const { scene, renderer, controls, wrap, canvas, persp } = api
  const viewCam = new THREE.PerspectiveCamera(40, 1, 1, 20000)   // the view while looking through
  const offCam = new THREE.PerspectiveCamera(40, 1, 1, 20000)    // renders video frames
  let lookId = null, saved = null, playing = null, recording = null, walking = null, shotSel = null
  let composer = null, composerFor = null

  const desc = id => api.descs().find(d => d.id === id && d.type === 'camera')
  const selectedCamera = () => { const s = api.selected(); return s.length === 1 ? desc(s[0]) : null }
  const current = () => desc(lookId) || selectedCamera()

  // ---- poses: a camera object ↔ a position and a point it looks at
  function poseOf(d) {
    const o = api.objects.get(d.id); o.updateMatrixWorld(true)
    const p = o.getWorldPosition(new THREE.Vector3()), q = o.getWorldQuaternion(new THREE.Quaternion())
    return { p, target: p.clone().add(new THREE.Vector3(0, 0, -1).applyQuaternion(q).multiplyScalar(d.focus || 300)) }
  }
  function setPose(d, p, target) {
    const o = api.objects.get(d.id)
    const m = new THREE.Matrix4().lookAt(p, target, new THREE.Vector3(0, 1, 0))
    const q = new THREE.Quaternion().setFromRotationMatrix(m)
    o.parent.updateMatrixWorld(true)
    const parentQ = o.parent.getWorldQuaternion(new THREE.Quaternion())
    o.position.copy(o.parent.worldToLocal(p.clone()))
    o.quaternion.copy(parentQ.invert().multiply(q))
    d.position = o.position.toArray().map(v => Math.round(v * 10) / 10)
    d.rotation = [o.rotation.x, o.rotation.y, o.rotation.z].map(r => Math.round(r / DEG * 10) / 10)
    d.focus = Math.max(10, Math.round(p.distanceTo(target)))
  }
  const viewPose = () => ({ p: (walking ? persp : viewCam).position.clone(), target: walking ? walkTarget() : controls.target.clone() })

  // ---- Look through: the frame, the field of view, and the view moving the camera
  const overlay = document.createElement('div'); overlay.id = 'camFrame'; overlay.hidden = true
  wrap.appendChild(overlay)
  function frameRect(d) {
    const W = wrap.clientWidth, H = wrap.clientHeight, [fw, fh] = FRAMES[d.aspect] || FRAMES['16:9'], a = fw / fh
    const h = Math.max(60, Math.min(H - 2 * 72, (W - 64) / a)), w = h * a
    return { x: (W - w) / 2, y: (H - h) / 2, w, h, W, H }
  }
  function fitView() {
    const d = desc(lookId); if (!d) return
    const r = frameRect(d)
    viewCam.aspect = r.W / r.H
    viewCam.fov = 2 * Math.atan(Math.tan(frameFov(d.lens, d.aspect) * DEG / 2) * r.H / r.h) / DEG
    viewCam.updateProjectionMatrix()
    Object.assign(overlay.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` })
    overlay.dataset.label = `${d.name} · ${d.lens} mm · ${d.aspect}${d.blur ? ` · f/${d.fstop}` : ''}`
  }
  function look(id) {
    const d = desc(id); if (!d) return
    if (walking) stopWalk()
    if (!lookId) saved = { p: persp.position.clone(), target: controls.target.clone() }
    lookId = id
    const { p, target } = poseOf(d)
    viewCam.position.copy(p); viewCam.up.set(0, 1, 0); viewCam.lookAt(target)
    controls.target.copy(target)
    api.setCamera(viewCam)
    api.objects.get(id).visible = false
    overlay.hidden = false
    fitView(); api.invalidate(); refresh()
    api.say(`Looking through ${d.name}: orbit, pan and zoom move the camera. ＋ Shot keeps this view; Esc or 0 to step out.`)
  }
  function unlook() {
    if (!lookId) return
    stopPreview()
    const o = api.objects.get(lookId); if (o) o.visible = !desc(lookId)?.hidden
    lookId = null; overlay.hidden = true
    api.setCamera(persp)
    if (saved) { persp.position.copy(saved.p); controls.target.copy(saved.target) }
    controls.update(); api.invalidate(); refresh()
  }
  // After orbiting, panning or zooming through the camera, the camera keeps the new view.
  let writeTimer = 0
  function viewMoved() {
    if (!lookId || playing || recording) return
    clearTimeout(writeTimer)
    writeTimer = setTimeout(() => { const d = desc(lookId); if (!d) return; setPose(d, viewCam.position.clone(), controls.target.clone()); api.commit() }, 250)
  }
  controls.addEventListener('end', viewMoved)

  // ---- background blur (depth of field)
  const apertureOf = d => 0.00022 * (1.4 / (d.fstop || 2.8)) ** 1.2
  function composerFor_(cam, w, h, d) {
    const c = new EffectComposer(renderer)
    c.addPass(new RenderPass(scene, cam))
    const bokeh = new BokehPass(scene, cam, { focus: d.focus, aperture: apertureOf(d), maxblur: 0.012 })
    c.addPass(bokeh); c.addPass(new OutputPass())
    c.setSize(w, h)
    c.bokeh = bokeh
    return c
  }
  // Draws the view through the camera with blur, if it has blur on. Returns true if it drew.
  function renderView() {
    const d = desc(lookId)
    if (!d || !d.blur) return false
    const size = renderer.getSize(new THREE.Vector2())
    const key = `${size.x}x${size.y}`
    if (!composer || composerFor !== key) { composer?.dispose(); composer = composerFor_(viewCam, size.x, size.y, d); composer.setPixelRatio(renderer.getPixelRatio()); composerFor = key }
    composer.bokeh.uniforms.focus.value = d.focus
    composer.bokeh.uniforms.aperture.value = apertureOf(d)
    composer.render()
    return true
  }

  // ---- effects: light sweep and reveal
  let fx = null
  function startEffect(kind, subject) {
    stopEffect()
    if (!kind) return
    fx = { kind, subject, exposure: renderer.toneMappingExposure, lights: [], env: scene.environmentIntensity,
      background: scene.background?.isColor ? scene.background.clone() : null, fog: scene.fog?.color.clone() }
    if (kind === 'turntable') fx.pieces = api.pieces().map(o => [o, o.position.clone(), o.quaternion.clone()])
    if (kind === 'sweep') {
      scene.traverse(o => { if (o.isLight) { fx.lights.push([o, o.intensity]); o.intensity *= 0.3 } })
      scene.environmentIntensity *= 0.45
      fx.light = new THREE.DirectionalLight(0xffffff, 3.2)
      fx.light.castShadow = true; fx.light.shadow.mapSize.set(2048, 2048); fx.light.shadow.bias = -0.0004; fx.light.shadow.normalBias = 1.2
      const r = subject.radius * 2
      Object.assign(fx.light.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 4000 })
      scene.add(fx.light, fx.light.target)
    }
  }
  function effectAt(u, camPos) {
    if (!fx) return
    const { center: c, radius: r } = fx.subject
    if (fx.kind === 'sweep') {
      const toCam = camPos.clone().sub(c).setY(0).normalize(), side = new THREE.Vector3(toCam.z, 0, -toCam.x)
      const a = (-70 + 140 * u) * DEG
      fx.light.position.copy(c).addScaledVector(toCam, Math.cos(a) * r * 3).addScaledVector(side, Math.sin(a) * r * 3).add(new THREE.Vector3(0, r * 1.6, 0))
      fx.light.target.position.copy(c)
    }
    if (fx.kind === 'turntable') {   // each piece turns about the vertical line through the subject's centre
      const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), u * Math.PI * 2)
      for (const [o, p0, q0] of fx.pieces) {
        o.position.copy(p0).sub(c).applyQuaternion(turn).add(c)
        o.quaternion.copy(turn).multiply(q0)
      }
      api.updateMirrors()
    }
    if (fx.kind === 'reveal') {   // out of the dark: the exposure and the background rise together
      const k = Math.max(0.02, smooth(Math.min(1, u / 0.7)) ** 1.4)
      renderer.toneMappingExposure = fx.exposure * k
      if (fx.background) scene.background.copy(fx.background).multiplyScalar(k)
      if (fx.fog) scene.fog.color.copy(fx.fog).multiplyScalar(k)
    }
  }
  function stopEffect() {
    if (!fx) return
    for (const [l, i] of fx.lights) l.intensity = i
    scene.environmentIntensity = fx.env
    renderer.toneMappingExposure = fx.exposure
    for (const [o, p0, q0] of fx.pieces || []) { o.position.copy(p0); o.quaternion.copy(q0) }
    if (fx.pieces) api.updateMirrors()
    if (fx.background && scene.background?.isColor) scene.background.copy(fx.background)
    if (fx.fog && scene.fog) scene.fog.color.copy(fx.fog)
    if (fx.light) { scene.remove(fx.light, fx.light.target); fx.light.dispose() }
    fx = null; api.invalidate()
  }

  // ---- Preview: the shots, played in the view
  function preview() {
    const d = current(); if (!d || !d.shots?.length) { api.say('Add a shot (＋ Shot) or pick a Move first.'); return }
    if (playing) { stopPreview(); return }
    if (lookId !== d.id) look(d.id)
    const total = totalTime(d)
    startEffect(d.effect, api.subject())
    controls.enabled = false
    playing = { d, start: performance.now(), total }
    const tick = () => {
      if (!playing) return
      let t = (performance.now() - playing.start) / 1000
      if (t > total) { if (d.loop && total > 0) { playing.start = performance.now(); t = 0 } else { stopPreview(); return } }
      const pose = poseAt(d, t)
      viewCam.position.copy(pose.p); viewCam.lookAt(pose.target); controls.target.copy(pose.target)
      effectAt(total ? t / total : 0, pose.p)
      api.invalidate()
      playing.raf = requestAnimationFrame(tick)
    }
    tick(); refresh()
  }
  function stopPreview() {
    if (!playing) return
    cancelAnimationFrame(playing.raf); playing = null
    controls.enabled = true; stopEffect(); refresh()
  }

  // ---- shots and moves
  function addShot() {
    const d = current(); if (!d) return
    const { p, target } = lookId || walking ? viewPose() : poseOf(d)
    const shot = { p: p.toArray().map(v => Math.round(v * 10) / 10), t: target.toArray().map(v => Math.round(v * 10) / 10),
      lens: d.lens, focus: Math.round(p.distanceTo(target)), hold: 0, travel: 2, ease: true }
    d.shots = [...(d.shots || []), shot]
    shotSel = d.shots.length - 1
    if (walking) setPose(d, p, target)
    api.commit(); refresh()
    api.say(`Shot ${d.shots.length} kept. Move the view and ＋ Shot again; ▶ Preview plays them.`)
  }
  function jumpTo(i) {
    const d = current(); const s = d?.shots?.[i]; if (!s) return
    shotSel = i
    setPose(d, v3(s.p), v3(s.t))
    if (lookId === d.id) { viewCam.position.fromArray(s.p); viewCam.lookAt(v3(s.t)); controls.target.fromArray(s.t) }
    api.commit(); refresh()
  }
  function applyMove(kind) {
    const d = current(); if (!d) return
    const subject = api.subject()
    if (!subject) { api.say('Add something to film first.'); return }
    const from = poseOf(d).p.sub(subject.center)
    const m = makeMove(kind, subject, d, from.lengthSq() > 1 ? from : null)
    d.shots = m.shots; d.loop = m.loop; d.effect = m.effect; shotSel = 0
    setPose(d, v3(m.shots[0].p), v3(m.shots[0].t))
    if (lookId === d.id) { viewCam.position.fromArray(m.shots[0].p); viewCam.lookAt(v3(m.shots[0].t)); controls.target.fromArray(m.shots[0].t) }
    api.commit(); refresh()
    api.say(`${MOVES[kind]}: ${d.shots.length} shot${d.shots.length === 1 ? '' : 's'}, ${totalTime(d).toFixed(1)} s. ▶ Preview to watch it; ● Video to record it.`)
  }

  // ---- the Shots strip along the bottom of the view
  const strip = document.createElement('div'); strip.id = 'shots'; strip.hidden = true
  wrap.appendChild(strip)
  function refresh() {
    const d = current()
    strip.hidden = !d || !api.visible()
    if (strip.hidden) return
    const shots = d.shots || []
    if (shotSel !== null && shotSel >= shots.length) shotSel = null
    strip.innerHTML = `
      <span class="camname"></span>
      <button id="shot-look" class="text" aria-pressed="${lookId === d.id}" title="Look through this camera (0)">◉ Look through</button>
      <span class="sep"></span>
      <span class="chips">${shots.map((_, i) => `<button class="chip${i === shotSel ? ' on' : ''}" data-i="${i}" title="Shot ${i + 1}: click to go there">${i + 1}</button>`).join('')}</span>
      <button id="shot-add" class="text" title="Keep this view as a shot">＋ Shot</button>
      ${shotSel !== null ? `<label>Hold <input id="shot-hold" type="number" min="0" step="0.5" value="${shots[shotSel].hold}"> s</label>
        <label>Travel <input id="shot-travel" type="number" min="0.2" step="0.5" value="${shots[shotSel].travel}"> s</label>
        <button id="shot-remove" class="text" title="Remove this shot">✕</button>` : ''}
      <span class="sep"></span>
      <label>Move <select id="shot-move"><option value="">Choose…</option>${Object.entries(MOVES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label><input id="shot-loop" type="checkbox" ${d.loop ? 'checked' : ''}> Loop</label>
      <button id="shot-preview" class="text">${playing ? '■ Stop' : '▶ Preview'}</button>
      <span class="readout" id="shot-time">${totalTime(d).toFixed(1)} s</span>
      <button id="shot-video" class="primary" title="Record this camera's shots as a video">● Video…</button>`
    strip.querySelector('.camname').textContent = d.name
    const on = (id, ev, fn) => strip.querySelector(id)?.addEventListener(ev, fn)
    on('#shot-look', 'click', () => (lookId === d.id ? unlook() : look(d.id)))
    on('#shot-add', 'click', addShot)
    strip.querySelectorAll('.chip').forEach(b => b.addEventListener('click', () => jumpTo(Number(b.dataset.i))))
    on('#shot-hold', 'change', e => { shots[shotSel].hold = Math.max(0, Number(e.target.value) || 0); api.commit(); refresh() })
    on('#shot-travel', 'change', e => { shots[shotSel].travel = Math.max(0.2, Number(e.target.value) || 2); api.commit(); refresh() })
    on('#shot-remove', 'click', () => { shots.splice(shotSel, 1); shotSel = null; api.commit(); refresh() })
    on('#shot-move', 'change', e => { if (e.target.value) applyMove(e.target.value) })
    on('#shot-loop', 'change', e => { d.loop = e.target.checked; api.commit(); refresh() })
    on('#shot-preview', 'click', preview)
    on('#shot-video', 'click', openVideo)
  }

  // ---- Properties of a selected camera
  function renderProperties(box, d) {
    const row = html => { box.insertAdjacentHTML('beforeend', html); return box.lastElementChild }
    const choice = (label, id, value, options, fn) => {
      const el = row(`<label class="prop" for="${id}"><span>${label}</span><select id="${id}">${options.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>`)
      const s = el.querySelector('select'); s.value = String(value); s.addEventListener('change', () => { fn(s.value); s.blur() })
    }
    const change = () => { api.rebuildOne(d.id); if (lookId === d.id) { api.objects.get(d.id).visible = false; fitView() } api.commit(); api.invalidate() }
    choice('Lens', 'cam-lens', d.lens, LENSES.map(l => [l, `${l} mm`]), v => { d.lens = Number(v); for (const s of d.shots || []) s.lens = d.lens; change() })
    choice('Frame', 'cam-aspect', d.aspect, Object.keys(FRAMES).map(k => [k, { '9:16': '9:16 Reels, TikTok, Stories', '4:5': '4:5 Instagram feed', '1:1': '1:1 Square', '16:9': '16:9 Wide' }[k]]), v => { d.aspect = v; change() })
    const blur = row(`<label class="prop" for="cam-blur"><span>Background blur</span><input type="checkbox" id="cam-blur" ${d.blur ? 'checked' : ''}></label>`)
    blur.querySelector('input').addEventListener('change', e => { d.blur = e.target.checked; change(); api.refresh() })
    if (d.blur) {
      choice('Aperture', 'cam-fstop', d.fstop, FSTOPS.map(f => [f, `f/${f}`]), v => { d.fstop = Number(v); change() })
      const f = row(`<label class="prop" for="cam-focus"><span>Focus cm</span><input type="number" id="cam-focus" step="10" value="${d.focus}"></label>`)
      f.querySelector('input').addEventListener('change', e => { d.focus = Math.max(10, Number(e.target.value) || 300); change() })
    }
    row(`<button id="cam-look" class="text">${lookId === d.id ? 'Step out of camera (0)' : '◉ Look through camera (0)'}</button>`)
      .addEventListener('click', () => (lookId === d.id ? unlook() : look(d.id)))
    row('<button id="cam-video" class="text">● Video…</button>').addEventListener('click', openVideo)
    row(`<p class="note">${(d.shots || []).length} shots · ${totalTime(d).toFixed(1)} s. The Shots strip at the bottom keeps views and plays them.</p>`)
  }

  // ---- Video: the panel, recording frame by frame, saving and sending
  function openVideo() {
    const cams = api.descs().filter(x => x.type === 'camera')
    if (!cams.length) { api.say('Add a camera first (＋ Add → Camera).'); return }
    const d0 = current() || cams[0]
    document.getElementById('video3d')?.remove()
    const el = document.createElement('div'); el.id = 'video3d'; el.className = 'ask video'
    el.innerHTML = `<h3>Video</h3>
      <label class="prop">Camera <select id="vid-cam">${cams.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('')}</select></label>
      <p class="note" id="vid-info"></p>
      <label class="prop">Frames per second <select id="vid-fps"><option>30</option><option>60</option></select></label>
      <label class="prop"><span>Draft (half size, quick)</span><input type="checkbox" id="vid-draft"></label>
      <div class="progress" hidden><div class="bar"></div><span class="label"></span></div>
      <div class="result" hidden></div>
      <div class="ask-buttons"><button class="text" id="vid-close">Close</button><button class="primary" id="vid-record">● Record</button></div>`
    wrap.appendChild(el)
    const sel = el.querySelector('#vid-cam'); sel.value = d0.id
    const info = () => {
      const d = desc(sel.value), [W, H] = OUTPUT[d.aspect], draft = el.querySelector('#vid-draft').checked
      const total = totalTime(d)
      el.querySelector('#vid-info').textContent = total
        ? `${draft ? W / 2 : W} × ${draft ? H / 2 : H} (${d.aspect}), ${total.toFixed(1)} s from ${d.shots.length} shot${d.shots.length === 1 ? '' : 's'}${d.loop ? ', looping' : ''}${d.effect ? `, ${MOVES[d.effect]}` : ''}.`
        : 'This camera has no shots yet: add shots (＋ Shot) or pick a Move in the Shots strip.'
      el.querySelector('#vid-record').disabled = !total
    }
    info()
    sel.addEventListener('change', info); el.querySelector('#vid-draft').addEventListener('change', info)
    el.querySelector('#vid-close').addEventListener('click', () => { if (recording) recording.cancel = true; el.remove() })
    el.querySelector('#vid-record').addEventListener('click', async () => {
      const d = desc(sel.value), draft = el.querySelector('#vid-draft').checked, fps = Number(el.querySelector('#vid-fps').value)
      let [W, H] = OUTPUT[d.aspect]; if (draft) { W /= 2; H /= 2 }
      el.querySelector('#vid-record').disabled = true
      const bar = el.querySelector('.progress'); bar.hidden = false
      const out = await record(d, { width: W, height: H, fps }, (i, n) => {
        bar.querySelector('.bar').style.width = `${(i / n * 100).toFixed(1)}%`; bar.querySelector('.label').textContent = `Frame ${i} of ${n}`
      })
      bar.hidden = true; el.querySelector('#vid-record').disabled = false
      if (!out) { api.say('Recording stopped.'); return }
      showResult(el, d, out)
    })
  }

  function showResult(el, d, out) {
    const box = el.querySelector('.result'); box.hidden = false
    const url = URL.createObjectURL(out.blob)
    const name = `drampt-${d.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}.${out.ext}`
    box.innerHTML = `<video src="${url}" controls loop muted playsinline></video>
      <p class="note">${out.ext.toUpperCase()}, ${(out.blob.size / 1048576).toFixed(1)} MB${out.ext === 'webm' ? ' (recorded live: this browser has no frame-by-frame video encoder)' : ''}.</p>
      <div class="ask-buttons"><button class="text" id="vid-save">Save video</button>${api.canSend() ? '<button class="primary" id="vid-send">Send</button>' : ''}</div>`
    box.querySelector('video').play().catch(() => {})
    box.querySelector('#vid-save').addEventListener('click', () => api.saveFile(name, out.blob))
    box.querySelector('#vid-send')?.addEventListener('click', async () => {
      const b = box.querySelector('#vid-send'); b.disabled = true
      try { await api.sendVideo({ video: out.blob, ext: out.ext, poster: out.poster }); api.say('Sent: the video and its first frame are in your project.') }
      catch (_) { api.say('Not sent: is Claude Code still open? The video is still here; Save video keeps a copy.') }
      b.disabled = false
    })
    api.lastVideo = out
  }

  // Renders every frame at full size and encodes it. Returns { blob, ext, poster } or null if cancelled.
  async function record(d, { width, height, fps }, progress) {
    stopPreview()
    const total = totalTime(d), frames = Math.max(1, Math.round(total * fps))
    const subject = api.subject()
    recording = { cancel: false }
    const ratio = renderer.getPixelRatio(), size = renderer.getSize(new THREE.Vector2())
    api.setBusy(true); api.showHelpers(false)
    renderer.setPixelRatio(1); renderer.setSize(width, height, false)
    offCam.aspect = width / height; offCam.updateProjectionMatrix()
    const comp = d.blur ? composerFor_(offCam, width, height, d) : null
    startEffect(d.effect, subject)
    const draw = i => {
      const pose = poseAt(d, i / fps)
      offCam.fov = frameFov(pose.lens || d.lens, d.aspect); offCam.updateProjectionMatrix()
      offCam.position.copy(pose.p); offCam.lookAt(pose.target)
      effectAt(total ? i / fps / total : 0, pose.p)
      if (comp) { comp.bokeh.uniforms.focus.value = pose.focus || d.focus; comp.render() } else renderer.render(scene, offCam)
    }
    let out = null, poster = null
    try {
      const writer = await createVideoWriter({ width, height, fps })
      if (writer) {
        for (let i = 0; i < frames; i++) {
          if (recording.cancel) { writer.cancel(); return null }
          draw(i)
          if (i === 0) poster = await new Promise(r => canvas.toBlob(r, 'image/png'))
          await writer.add(canvas, i)
          if (i % 5 === 0) { progress(i, frames); await new Promise(r => setTimeout(r, 0)) }
        }
        progress(frames, frames)
        out = await writer.finish()
      } else {
        out = await recordLive(canvas, { fps, frames, shouldStop: () => recording.cancel,
          play: async i => { draw(i); if (i === 0) poster = await new Promise(r => canvas.toBlob(r, 'image/png')); progress(i, frames) } })
        if (recording.cancel) return null
      }
    } finally {
      stopEffect(); comp?.dispose()
      renderer.setPixelRatio(ratio); renderer.setSize(size.x, size.y, false)
      api.showHelpers(true); api.setBusy(false); recording = null
      api.invalidate()
    }
    return { ...out, poster }
  }

  // ---- Walk mode: W/A/S/D at eye height, the mouse looks around (` to start, Esc to stop)
  const keysDown = new Set()
  // (touch) an on-screen stick moves; a drag on the view looks round
  const stick = { x: 0, y: 0, el: null }
  function showStick() {
    if (!matchMedia('(pointer: coarse)').matches || stick.el) return
    const el = stick.el = document.createElement('div')
    el.className = 'walkstick'; el.id = 'walkStick'; el.setAttribute('aria-label', 'Walk: drag to move')
    el.innerHTML = '<span class="knob"></span>'
    document.body.appendChild(el)
    const knob = el.firstChild
    let id = null
    const at = ev => {
      const r = el.getBoundingClientRect(), R = r.width / 2
      let dx = ev.clientX - r.left - R, dy = ev.clientY - r.top - R
      const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d }
      stick.x = dx / R; stick.y = dy / R
      knob.style.transform = `translate(${dx}px, ${dy}px)`
    }
    el.addEventListener('pointerdown', ev => { ev.stopPropagation(); id = ev.pointerId; try { el.setPointerCapture(id) } catch (_) { /* gone already */ } at(ev) })
    el.addEventListener('pointermove', ev => { if (ev.pointerId === id) at(ev) })
    const off = () => { id = null; stick.x = stick.y = 0; knob.style.transform = '' }
    el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off)
  }
  function hideStick() { stick.el?.remove(); stick.el = null; stick.x = stick.y = 0 }
  function walkTarget() { return persp.position.clone().add(new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(walking.pitch, walking.yaw, 0, 'YXZ')).multiplyScalar(200)) }
  function startWalk() {
    if (lookId) unlook()
    const dir = controls.target.clone().sub(persp.position).normalize()
    walking = { yaw: Math.atan2(-dir.x, -dir.z), pitch: Math.asin(Math.max(-0.99, Math.min(0.99, dir.y))) * 0.3, last: performance.now(), raf: 0 }
    persp.position.y = api.eyeHeight()
    controls.enabled = false
    const step = now => {
      if (!walking) return
      const dt = Math.min(0.1, (now - walking.last) / 1000); walking.last = now
      const speed = (keysDown.has('shift') ? 450 : 160) * dt
      const fwd = new THREE.Vector3(-Math.sin(walking.yaw), 0, -Math.cos(walking.yaw)), right = new THREE.Vector3(-fwd.z, 0, fwd.x)
      const move = new THREE.Vector3()
      if (keysDown.has('w') || keysDown.has('arrowup')) move.add(fwd)
      if (keysDown.has('s') || keysDown.has('arrowdown')) move.sub(fwd)
      if (keysDown.has('d') || keysDown.has('arrowright')) move.add(right)
      if (keysDown.has('a') || keysDown.has('arrowleft')) move.sub(right)
      if (stick.x || stick.y) move.addScaledVector(fwd, -stick.y).addScaledVector(right, stick.x)
      if (move.lengthSq()) { persp.position.addScaledVector(move.clampLength(0, 1), speed); api.invalidate() }
      persp.position.y = api.eyeHeight()
      persp.rotation.set(walking.pitch, walking.yaw, 0, 'YXZ')
      walking.raf = requestAnimationFrame(step)
    }
    walking.raf = requestAnimationFrame(step)
    showStick()
    try { canvas.requestPointerLock?.()?.catch?.(() => {}) } catch (_) { /* drag to look instead */ }
    api.say(stick.el ? 'Walk: the stick moves you, a drag on the view looks round. Another tool stops. ＋ Shot keeps the view for a selected camera.'
      : 'Walk: W/A/S/D to move (Shift faster), the mouse looks around (or drag). Esc stops. ＋ Shot keeps the view for a selected camera.')
    api.invalidate(); refresh()
  }
  function stopWalk() {
    if (!walking) return
    cancelAnimationFrame(walking.raf)
    controls.target.copy(walkTarget()); walking = null; keysDown.clear(); hideStick()
    if (document.pointerLockElement === canvas) document.exitPointerLock()
    controls.enabled = true; controls.update(); api.invalidate()
  }
  const look_ = (dx, dy) => { walking.yaw -= dx * 0.0025; walking.pitch = Math.max(-1.3, Math.min(1.3, walking.pitch - dy * 0.0025)); api.invalidate() }
  let dragLook = null
  canvas.addEventListener('pointerdown', ev => { if (walking && document.pointerLockElement !== canvas) dragLook = { x: ev.clientX, y: ev.clientY } })
  addEventListener('pointerup', () => { dragLook = null })
  addEventListener('pointermove', ev => {
    if (!walking) return
    if (document.pointerLockElement === canvas) look_(ev.movementX, ev.movementY)
    else if (dragLook) { look_(ev.clientX - dragLook.x, ev.clientY - dragLook.y); dragLook = { x: ev.clientX, y: ev.clientY } }
  })

  // Keys (return true when used).
  function keydown(ev) {
    const key = ev.key.toLowerCase(), mod = ev.metaKey || ev.ctrlKey
    if (walking) {
      if (key === 'escape') { stopWalk(); api.setTool('select'); return true }
      if (!mod && ['w', 'a', 's', 'd', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) { keysDown.add(key); ev.preventDefault(); return true }
    }
    if (mod || ev.altKey) return false
    if (key === '`') { if (walking) { stopWalk(); api.setTool('select') } else api.setTool('walk'); return true }
    if (key === '0' && !ev.code.startsWith('Numpad')) {
      const d = selectedCamera() || desc(lookId) || api.descs().find(x => x.type === 'camera')
      if (lookId) unlook(); else if (d) look(d.id); else api.say('Add a camera first (＋ Add → Camera).')
      return true
    }
    if (key === 'escape' && (playing || lookId)) { if (playing) stopPreview(); else unlook(); return true }
    return false
  }
  function keyup(ev) { keysDown.delete(ev.key.toLowerCase()) }

  const escapeHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

  return {
    look, unlook, get looking() { return lookId }, get walking() { return !!walking }, stick, get playing() { return !!playing },
    startWalk, stopWalk, renderView, fitView, refresh, renderProperties, keydown, keyup, openVideo, record, preview, stopPreview,
    addShot, applyMove, jumpTo, viewMoved, viewCam,
  }
}
