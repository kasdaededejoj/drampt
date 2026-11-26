// drampt 3D Edit mode: double-click an object to shape it.
//
// Tabs (only those that suit the object): Curves (the 2D outline or profile it was
// built from, edited on the object), Points (a cage of control points over a smooth
// surface), Sculpt (brushes that push the surface under the cursor) and Deform
// (sliders: taper, flare, bend, twist, pinch). The studio hands this module what it
// needs through `api`; this module never touches the scene list directly.

import * as THREE from 'three'
import { cageFor, subdivide, cageEdges, extrudeFaces, loopCut, deleteFaces, mergePoints, edgeKey,
  applyDeformers, sculptGeometry, packOffsets, unpackOffsets, samplePath, pathFromPoints, splitSegment } from './shape3d.js'

const ACCENT = 0x3b8cf6, SHARP = 0xff8a1f
const DEFORMERS = { taper: 'Taper', flare: 'Flare', bend: 'Bend', twist: 'Twist', pinch: 'Pinch / Bulge' }
const DEFAULT_AMOUNT = { taper: 50, flare: 40, bend: 45, twist: 90, pinch: -30 }
const BRUSHES = [
  ['grab', 'Grab', 'g'], ['inflate', 'Inflate', 'i'], ['smooth', 'Smooth', 's'],
  ['pinch', 'Pinch', 'p'], ['flatten', 'Flatten', 'T'], ['draw', 'Draw', 'x'],
]

export function tabsFor(type) {
  if (['box', 'sphere', 'cylinder', 'cone', 'torus', 'plane', 'capsule'].includes(type)) return ['points', 'sculpt', 'deform']
  if (['extrude', 'inflate', 'revolve'].includes(type)) return ['curves', 'sculpt', 'deform']
  return ['sculpt', 'deform']   // dress form, loft, imported
}
const TAB_NAMES = { curves: 'Curves', points: 'Points', sculpt: 'Sculpt', deform: 'Deform' }

export function createEditMode(api) {
  const { canvas } = api
  const overlay = new THREE.Group()            // drawn on top, follows the edited mesh
  overlay.matrixAutoUpdate = false
  overlay.renderOrder = 10
  api.scene.add(overlay)
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48),
    new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide }))
  ring.renderOrder = 11; ring.visible = false
  api.scene.add(ring)

  const ed = {
    active: false, id: null, tab: null,
    // Points
    selMode: 'points', sel: new Set(), proportional: false, propRadius: 20, xSym: true, working: null,
    // Sculpt
    brush: 'grab', radius: 60, strength: 50, falloff: 'smooth', sculptSym: true, showMesh: false, session: null,
    // Curves
    curveSel: null,
  }
  const dimmed = new Map()

  // ---- helpers
  // The edited object's description (after an undo it's a fresh copy, so make sure it has a shape record).
  const desc = () => { const d = api.descs().find(x => x.id === ed.id); if (d && !d.shape) d.shape = {}; return d }
  const obj = () => api.objects.get(ed.id)
// The edited mesh, with its world position worked out (a just-rebuilt object hasn't been drawn yet).
  const mesh = () => { const m = obj()?.children.find(c => c.isMesh); m?.updateWorldMatrix(true, false); return m }
  const rect = () => canvas.getBoundingClientRect()
  const ndc = ev => { const r = rect(); return new THREE.Vector2((ev.clientX - r.left) / r.width * 2 - 1, -(ev.clientY - r.top) / r.height * 2 + 1) }
  const toScreen = (localPoint, m) => {
    const v = localPoint.clone().applyMatrix4(m.matrixWorld).project(api.camera()), r = rect()
    return { x: (v.x + 1) / 2 * r.width, y: (1 - v.y) / 2 * r.height, z: v.z }
  }
  const evXY = ev => { const r = rect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top } }
  const raycaster = new THREE.Raycaster()

  // A world-space plane through `point` facing the camera; the pointer's spot on it.
  function onViewPlane(ev, point) {
    const n = new THREE.Vector3(); api.camera().getWorldDirection(n)
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, point)
    raycaster.setFromCamera(ndc(ev), api.camera())
    return raycaster.ray.intersectPlane(plane, new THREE.Vector3())
  }

  // Changes to curves or points rebuild the base, so sculpting on top can't survive.
  async function guardSculpt() {
    const d = desc()
    if (!d.shape?.sculpt) return true
    const ok = await api.ask('This form has sculpting. Editing its shape here will remove the sculpting.', 'Remove sculpting and edit')
    if (ok) { delete d.shape.sculpt; ed.session = null; api.rebuildOne(d.id); api.commit(); enterTab(ed.tab) }
    return ok
  }

  // ---- enter / leave
  function enter(id) {
    const d = api.descs().find(x => x.id === id)
    if (!d || d.type === 'light' || d.locked) return
    if (ed.active) leave(true)
    Object.assign(ed, { active: true, id, tab: tabsFor(d.type)[0], sel: new Set(), session: null, curveSel: null, working: null })
    d.shape ??= {}
    api.select([id], true)
    dimOthers()
    api.frame()
    enterTab(tabsFor(d.type)[0])
    api.say(`Editing ${d.name}. Double-click empty space, press Esc or click ✓ Done to finish.`)
  }

  function leave(quiet) {
    if (!ed.active) return
    endSculpt()
    ed.active = false
    overlay.clear(); ring.visible = false
    undim()
    api.refresh()
    if (!quiet) api.say('Done editing.')
  }

  function dimOthers() {
    undim()
    for (const [id, o] of api.objects) {
      if (id === ed.id) continue
      o.traverse(c => {
        if (!c.isMesh) return
        dimmed.set(c, { transparent: c.material.transparent, opacity: c.material.opacity, pick: c.raycast })
        c.material = c.material.clone(); c.material.transparent = true; c.material.opacity = 0.22
        c.raycast = () => {}
      })
    }
    api.invalidate()
  }
  function undim() {
    for (const [c, was] of dimmed) { c.material.transparent = was.transparent; c.material.opacity = was.opacity; c.raycast = was.pick }
    dimmed.clear(); api.invalidate()
  }

  function enterTab(tab) {
    endSculpt()
    ed.tab = tab
    ed.sel = new Set()
    if (tab === 'sculpt') startSculpt()
    drawOverlay(); api.refresh()
  }

  // ---- the overlay: points, edges, faces, curves
  function drawOverlay() {
    overlay.clear()
    if (!ed.active) return
    const m = mesh(); if (!m) return
    if (ed.tab === 'points') drawCage()
    if (ed.tab === 'curves') drawCurves()
    if (ed.tab === 'sculpt' && ed.showMesh) {
      const wire = new THREE.Mesh(m.geometry, new THREE.MeshBasicMaterial({ color: 0x1d1d1d, wireframe: true, transparent: true, opacity: 0.18, depthTest: true }))
      overlay.add(wire)
    }
    api.invalidate()
  }

  const cage = () => ed.working || desc().shape?.cage || cageFor(desc().type)

  function drawCage() {
    const c = cage(), pts = c.points
    const sel = ed.sel, mode = ed.selMode
    const positions = new Float32Array(pts.flat())
    const colors = new Float32Array(pts.length * 3)
    pts.forEach((_, i) => new THREE.Color(mode === 'points' && sel.has(i) ? ACCENT : 0xffffff).toArray(colors, i * 3))
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    const dots = new THREE.Points(g, new THREE.PointsMaterial({ size: 9, sizeAttenuation: false, vertexColors: true, depthTest: false, transparent: true }))
    dots.renderOrder = 12
    const edges = cageEdges(c), lp = [], lc = []
    for (const [a, b] of edges) {
      const k = edgeKey(a, b), sharp = (c.creases?.[k] || 0) > 0
      const col = new THREE.Color(mode === 'edges' && sel.has(k) ? ACCENT : sharp ? SHARP : 0x2a2a2a)
      lp.push(...pts[a], ...pts[b]); lc.push(...col.toArray(), ...col.toArray())
    }
    const lg = new THREE.BufferGeometry()
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3))
    lg.setAttribute('color', new THREE.Float32BufferAttribute(lc, 3))
    const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.85 }))
    lines.renderOrder = 11
    overlay.add(lines, dots)
    if (mode === 'faces' && sel.size) {
      const fp = []
      for (const fi of sel) { const f = c.faces[fi]; for (let i = 1; i + 1 < f.length; i++) fp.push(...pts[f[0]], ...pts[f[i]], ...pts[f[i + 1]]) }
      const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3))
      const faces = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.3, depthTest: false, side: THREE.DoubleSide }))
      faces.renderOrder = 10; overlay.add(faces)
    }
  }

  // Sheet px ↔ the form's local space, fixed by the source's stored centre.
  function curveMapping() {
    const d = desc(), src = d.source, f = src.scale / 100
    const z = d.type === 'extrude' ? src.depth / 2 + 0.3 : d.type === 'inflate' ? src.depth + 0.3 : 0
    return {
      to: ([x, y]) => new THREE.Vector3((x - src.center[0]) * f, -(y - src.center[1]) * f, z),
      from: v => [v.x / f + src.center[0], -v.y / f + src.center[1]],
      z,
    }
  }
  function ensurePath() {
    const src = desc().source
    if (!src.center) {
      const xs = src.points.map(p => p[0]), ys = src.points.map(p => p[1])
      src.center = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
    }
    src.path ??= pathFromPoints(src.points)
    return src.path
  }

  function drawCurves() {
    const path = ensurePath(), map = curveMapping()
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(samplePath(path).concat([samplePath(path)[0]]).map(map.to)),
      new THREE.LineBasicMaterial({ color: ACCENT, depthTest: false, transparent: true }))
    line.renderOrder = 11; overlay.add(line)
    const anchors = [], handles = [], handleLines = []
    path.segments.forEach((s, i) => {
      const a = map.to([s[0], s[1]]); anchors.push(a)
      if (ed.curveSel === i) {
        for (const [hx, hy] of [[s[2], s[3]], [s[4], s[5]]]) {
          if (!hx && !hy) continue
          const h = map.to([s[0] + hx, s[1] + hy]); handles.push(h); handleLines.push(a, h)
        }
      }
    })
    const dot = (pts, size, color) => {
      const g = new THREE.BufferGeometry().setFromPoints(pts)
      const p = new THREE.Points(g, new THREE.PointsMaterial({ size, sizeAttenuation: false, color, depthTest: false, transparent: true }))
      p.renderOrder = 12; overlay.add(p)
    }
    dot(anchors, 9, 0xffffff)
    if (ed.curveSel !== null && anchors[ed.curveSel]) dot([anchors[ed.curveSel]], 11, ACCENT)
    if (handles.length) {
      const hl = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(handleLines), new THREE.LineBasicMaterial({ color: ACCENT, depthTest: false, transparent: true }))
      hl.renderOrder = 11; overlay.add(hl); dot(handles, 7, ACCENT)
    }
  }

  // ---- live geometry while dragging (rebuild only at the end)
  function liveFromCage(c) {
    const d = desc(), m = mesh()
    let g = subdivide(c)
    if (d.shape.deform?.length) g = applyDeformers(g, d.shape.deform)
    m.geometry.dispose(); m.geometry = g
    api.syncMirror(d.id); api.invalidate()
  }

  // ---- pointer
  let drag = null

  function pickPoint(xy, c, m) {
    let best = -1, bd = 12
    c.points.forEach((p, i) => { const s = toScreen(new THREE.Vector3(...p), m); const d = Math.hypot(s.x - xy.x, s.y - xy.y); if (d < bd && s.z < 1) { bd = d; best = i } })
    return best
  }
  function pickEdge(xy, c, m) {
    let best = null, bd = 8
    for (const [a, b] of cageEdges(c)) {
      const A = toScreen(new THREE.Vector3(...c.points[a]), m), B = toScreen(new THREE.Vector3(...c.points[b]), m)
      const dx = B.x - A.x, dy = B.y - A.y, t = Math.max(0, Math.min(1, ((xy.x - A.x) * dx + (xy.y - A.y) * dy) / ((dx * dx + dy * dy) || 1)))
      const d = Math.hypot(A.x + t * dx - xy.x, A.y + t * dy - xy.y)
      if (d < bd) { bd = d; best = edgeKey(a, b) }
    }
    return best
  }
  function pickFace(ev, c, m) {
    const fp = [], owner = []
    c.faces.forEach((f, fi) => { for (let i = 1; i + 1 < f.length; i++) { fp.push(...c.points[f[0]], ...c.points[f[i]], ...c.points[f[i + 1]]); owner.push(fi) } })
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3))
    const probe = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
    probe.matrixAutoUpdate = false; probe.matrix.copy(m.matrixWorld); probe.matrixWorld.copy(m.matrixWorld)
    raycaster.setFromCamera(ndc(ev), api.camera())
    const hit = raycaster.intersectObject(probe)[0]
    return hit ? owner[hit.faceIndex] : -1
  }

  // Points of the current selection, whatever the mode.
  function selectedPointIds(c) {
    if (ed.selMode === 'points') return [...ed.sel]
    if (ed.selMode === 'edges') return [...new Set([...ed.sel].flatMap(k => k.split('-').map(Number)))]
    return [...new Set([...ed.sel].flatMap(fi => c.faces[fi] || []))]
  }
  // The mirror partner of each point (x → −x), for X symmetry.
  function partners(c) {
    const map = new Map()
    c.points.forEach((p, i) => {
      if (Math.abs(p[0]) < 0.01) return
      const j = c.points.findIndex(q => Math.abs(q[0] + p[0]) < 0.5 && Math.abs(q[1] - p[1]) < 0.5 && Math.abs(q[2] - p[2]) < 0.5)
      if (j >= 0) map.set(i, j)
    })
    return map
  }

  async function pointsDown(ev) {
    const m = mesh(), c = cage(), xy = evXY(ev)
    let hit = null
    if (ed.selMode === 'points') { const i = pickPoint(xy, c, m); if (i >= 0) hit = i }
    if (ed.selMode === 'edges') hit = pickEdge(xy, c, m)
    if (ed.selMode === 'faces') { const f = pickFace(ev, c, m); if (f >= 0) hit = f }
    if (hit === null) { if (!ev.shiftKey) ed.sel.clear(); drawOverlay(); api.refresh(); return }
    if (ev.shiftKey) ed.sel.has(hit) ? ed.sel.delete(hit) : ed.sel.add(hit)
    else if (!ed.sel.has(hit)) { ed.sel.clear(); ed.sel.add(hit) }
    drawOverlay(); api.refresh()
    if (!(await guardSculpt())) return
    const ids = selectedPointIds(c)
    if (!ids.length) return
    const start = c.points.map(p => p.slice())
    const centre = new THREE.Vector3(...ids.reduce((s, i) => s.map((v, k) => v + c.points[i][k] / ids.length), [0, 0, 0])).applyMatrix4(m.matrixWorld)
    drag = { kind: 'points', ids, start, centre, from: onViewPlane(ev, centre), inv: m.matrixWorld.clone().invert(), base: c, moved: false }
  }

  function pointsMove(ev) {
    const now = onViewPlane(ev, drag.centre); if (!now || !drag.from) return
    const toLocal = v => v.clone().applyMatrix4(drag.inv)
    const delta = toLocal(now).sub(toLocal(drag.from))
    const c = { ...drag.base, points: drag.start.map(p => p.slice()) }
    const pair = ed.xSym ? partners(drag.base) : new Map()
    const weights = new Map()
    for (const i of drag.ids) weights.set(i, 1)
    if (ed.proportional) {
      drag.start.forEach((p, j) => {
        if (weights.has(j)) return
        let best = Infinity
        for (const i of drag.ids) best = Math.min(best, Math.hypot(p[0] - drag.start[i][0], p[1] - drag.start[i][1], p[2] - drag.start[i][2]))
        if (best < ed.propRadius) { const t = 1 - (best / ed.propRadius) ** 2; weights.set(j, t * t) }
      })
    }
    for (const [j, w] of weights) {
      c.points[j] = [drag.start[j][0] + delta.x * w, drag.start[j][1] + delta.y * w, drag.start[j][2] + delta.z * w]
      const k = pair.get(j)
      if (k !== undefined && !weights.has(k)) c.points[k] = [drag.start[k][0] - delta.x * w, drag.start[k][1] + delta.y * w, drag.start[k][2] + delta.z * w]
      if (ed.xSym && Math.abs(drag.start[j][0]) < 0.01) c.points[j][0] = 0   // points on the centre line stay on it
    }
    ed.working = c; drag.moved = true
    liveFromCage(c); drawOverlay()
  }

  function commitCage(c, message) {
    const d = desc()
    d.shape.cage = { ...c, level: c.level ?? d.shape.cage?.level ?? 3 }
    ed.working = null
    api.rebuildOne(d.id); api.commit(); drawOverlay(); api.refresh()
    if (message) api.say(message)
  }

  // ---- curves pointer
  function curvesDown(ev) {
    const m = mesh(), path = ensurePath(), map = curveMapping(), xy = evXY(ev)
    const scr = p => toScreen(map.to(p), m)
    // a handle of the selected anchor?
    if (ed.curveSel !== null) {
      const s = path.segments[ed.curveSel]
      for (const [which, hx, hy] of [['in', s[2], s[3]], ['out', s[4], s[5]]]) {
        if (!hx && !hy) continue
        const h = scr([s[0] + hx, s[1] + hy])
        if (Math.hypot(h.x - xy.x, h.y - xy.y) < 10) { startCurveDrag(ev, { kind: 'handle', i: ed.curveSel, which }); return }
      }
    }
    const i = path.segments.findIndex(s => { const a = scr([s[0], s[1]]); return Math.hypot(a.x - xy.x, a.y - xy.y) < 11 })
    if (i >= 0) { ed.curveSel = i; drawOverlay(); api.refresh(); startCurveDrag(ev, { kind: 'anchor', i }); return }
    // on the line: add a point there
    const S = path.segments, n = S.length
    for (let k = 0; k < n; k++) {
      for (let t = 0.05; t < 1; t += 0.05) {
        const one = { closed: false, segments: [S[k], S[(k + 1) % n]] }
        const pts = samplePath(one, 20), p = pts[Math.round(t * (pts.length - 1))], sp = scr(p)
        if (Math.hypot(sp.x - xy.x, sp.y - xy.y) < 6) {
          guardSculpt().then(ok => {
            if (!ok) return
            desc().source.path = splitSegment(path, k, t); ed.curveSel = k + 1
            applyCurve(true); api.say('Point added. Drag it, or double-click it to switch between corner and smooth.')
          })
          return
        }
      }
    }
    ed.curveSel = null; drawOverlay(); api.refresh()
  }

  async function startCurveDrag(ev, what) {
    if (!(await guardSculpt())) return
    const m = mesh(), map = curveMapping()
    const planeLocal = new THREE.Plane(new THREE.Vector3(0, 0, 1), -map.z)
    drag = { kind: 'curve', what, m, map, plane: planeLocal.clone().applyMatrix4(m.matrixWorld), inv: m.matrixWorld.clone().invert(), moved: false }
  }

  function curvesMove(ev) {
    raycaster.setFromCamera(ndc(ev), api.camera())
    const p = raycaster.ray.intersectPlane(drag.plane, new THREE.Vector3()); if (!p) return
    const [x, y] = drag.map.from(p.applyMatrix4(drag.inv))
    const s = desc().source.path.segments[drag.what.i]
    if (drag.what.kind === 'anchor') { s[0] = x; s[1] = y }
    else {
      const [oi, ni] = drag.what.which === 'in' ? [2, 4] : [4, 2]
      s[oi] = x - s[0]; s[oi + 1] = y - s[1]
      if (!ev.altKey && (s[ni] || s[ni + 1])) {   // keep the handles in line (smooth) unless Alt
        const len = Math.hypot(s[ni], s[ni + 1]), l = Math.hypot(s[oi], s[oi + 1]) || 1
        s[ni] = -s[oi] / l * len; s[ni + 1] = -s[oi + 1] / l * len
      }
    }
    drag.moved = true
    applyCurve(false)
  }

  // Rebuild the form from its edited path (live: a quick rebuild; final: a history step).
  function applyCurve(final) {
    const src = desc().source
    src.points = samplePath(src.path)
    api.rebuildOne(desc().id, true)
    drawOverlay()
    if (final) { api.commit(); api.refresh() }
  }

  function toggleCorner(i) {
    const path = ensurePath(), S = path.segments, n = S.length, s = S[i]
    if (s[2] || s[3] || s[4] || s[5]) { s[2] = s[3] = s[4] = s[5] = 0; api.say('Corner point: a pointy edge.') }
    else {
      const prev = S[(i - 1 + n) % n], next = S[(i + 1) % n]
      const tx = next[0] - prev[0], ty = next[1] - prev[1], l = Math.hypot(tx, ty) || 1
      const len = Math.min(Math.hypot(next[0] - s[0], next[1] - s[1]), Math.hypot(prev[0] - s[0], prev[1] - s[1])) / 3
      s[2] = -tx / l * len; s[3] = -ty / l * len; s[4] = tx / l * len; s[5] = ty / l * len
      api.say('Smooth point: a curve. Drag its handles to shape it; Alt-drag a handle to break it.')
    }
    applyCurve(true)
  }

  // ---- sculpt
  function startSculpt() {
    const d = desc(), m = mesh()
    if (!m) return
    let g = m.geometry
    if (!d.shape.sculpt) {
      g = sculptGeometry(g)
      m.geometry = g
      api.syncMirror(d.id)
    }
    const pos = g.attributes.position.array
    const off = d.shape.sculpt ? unpackOffsets(d.shape.sculpt.offsets) : new Float32Array(pos.length)
    const base = new Float32Array(pos.length)
    for (let i = 0; i < pos.length; i++) base[i] = pos[i] - (off[i] || 0)
    ed.session = { g, base, neighbours: null }
    api.say(`Sculpt: ${(pos.length / 3).toLocaleString()} points. Drag on the surface. [ and ] change the brush size; hold Alt to reverse.`)
  }
  function endSculpt() { ring.visible = false; ed.session = null }

  function neighbours() {
    const s = ed.session
    if (s.neighbours) return s.neighbours
    const idx = s.g.index.array, n = s.g.attributes.position.count, sets = Array.from({ length: n }, () => new Set())
    for (let t = 0; t < idx.length; t += 3) { const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]]; sets[a].add(b).add(c); sets[b].add(a).add(c); sets[c].add(a).add(b) }
    s.neighbours = sets.map(x => [...x])
    return s.neighbours
  }

  function surfaceHit(ev) {
    const m = mesh(); if (!m || !ed.session) return null
    raycaster.setFromCamera(ndc(ev), api.camera())
    return raycaster.intersectObject(m, false)[0] || null
  }

  // World size of one screen pixel at a point.
  function pxSize(point) {
    const cam = api.camera(), h = rect().height
    if (cam.isOrthographicCamera) return (cam.top - cam.bottom) / cam.zoom / h
    return 2 * cam.position.distanceTo(point) * Math.tan(cam.fov * Math.PI / 360) / h
  }

  function placeRing(hit) {
    if (!hit) { ring.visible = false; api.invalidate(); return }
    const n = hit.face.normal.clone().transformDirection(mesh().matrixWorld)
    ring.position.copy(hit.point).addScaledVector(n, 0.2)
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n)
    ring.scale.setScalar(ed.radius * pxSize(hit.point))
    ring.material.opacity = drag ? 1 : 0.8
    ring.visible = true; api.invalidate()
  }

  const fall = t => ed.falloff === 'linear' ? 1 - t : ed.falloff === 'sharp' ? (1 - t) ** 3 : (1 - t * t) ** 2

  function sculptDown(ev) {
    const hit = surfaceHit(ev); if (!hit) return
    const m = mesh(), inv = m.matrixWorld.clone().invert()
    const scaleAvg = (m.matrixWorld.getMaxScaleOnAxis() + 1e-9)
    drag = { kind: 'sculpt', inv, rLocal: ed.radius * pxSize(hit.point) / scaleAvg, pressure: ev.pointerType === 'pen' ? Math.max(0.1, ev.pressure) : 1,
      alt: ev.altKey, smoothTemp: ev.shiftKey, last: hit.point.clone(), centre: hit.point.clone(), grab: null, moved: false }
    if (ed.brush === 'grab' && !drag.smoothTemp) {
      const c = hit.point.clone().applyMatrix4(inv)
      drag.grab = [gather(c), ed.sculptSym ? gather(new THREE.Vector3(-c.x, c.y, c.z)) : null]
      drag.planeAt = hit.point.clone()
      drag.from = onViewPlane(ev, hit.point)
    } else applyBrush(hit)
  }

  // Vertices within the brush (local space) and their falloff weights.
  function gather(c) {
    const pos = ed.session.g.attributes.position.array, r = drag.rLocal, out = []
    for (let i = 0; i < pos.length / 3; i++) {
      const d = Math.hypot(pos[i * 3] - c.x, pos[i * 3 + 1] - c.y, pos[i * 3 + 2] - c.z)
      if (d < r) out.push([i, fall(d / r)])
    }
    return out
  }

  function applyBrush(hit) {
    const g = ed.session.g, pos = g.attributes.position.array, nor = g.attributes.normal.array
    const centreLocal = hit.point.clone().applyMatrix4(drag.inv)
    const centres = [centreLocal]
    if (ed.sculptSym) centres.push(new THREE.Vector3(-centreLocal.x, centreLocal.y, centreLocal.z))
    const strength = (ed.strength / 100) * drag.pressure * (drag.alt ? -1 : 1)
    const brush = drag.smoothTemp ? 'smooth' : ed.brush
    for (const c of centres) {
      const hits = gather(c); if (!hits.length) continue
      const r = drag.rLocal
      if (brush === 'smooth') {
        const nb = neighbours(), next = []
        for (const [i, w] of hits) {
          const ns = nb[i]; let x = 0, y = 0, z = 0
          for (const j of ns) { x += pos[j * 3]; y += pos[j * 3 + 1]; z += pos[j * 3 + 2] }
          const k = Math.abs(strength) * w * 0.6
          next.push([i, pos[i * 3] + (x / ns.length - pos[i * 3]) * k, pos[i * 3 + 1] + (y / ns.length - pos[i * 3 + 1]) * k, pos[i * 3 + 2] + (z / ns.length - pos[i * 3 + 2]) * k])
        }
        for (const [i, x, y, z] of next) { pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z }
        continue
      }
      let ax = 0, ay = 0, az = 0, px = 0, py = 0, pz = 0
      for (const [i] of hits) { ax += nor[i * 3]; ay += nor[i * 3 + 1]; az += nor[i * 3 + 2]; px += pos[i * 3]; py += pos[i * 3 + 1]; pz += pos[i * 3 + 2] }
      const an = Math.hypot(ax, ay, az) || 1; ax /= an; ay /= an; az /= an; px /= hits.length; py /= hits.length; pz /= hits.length
      for (const [i, w] of hits) {
        const s = strength * w
        if (brush === 'draw') { pos[i * 3] += ax * s * r * 0.06; pos[i * 3 + 1] += ay * s * r * 0.06; pos[i * 3 + 2] += az * s * r * 0.06 }
        if (brush === 'inflate') { pos[i * 3] += nor[i * 3] * s * r * 0.05; pos[i * 3 + 1] += nor[i * 3 + 1] * s * r * 0.05; pos[i * 3 + 2] += nor[i * 3 + 2] * s * r * 0.05 }
        if (brush === 'pinch') { pos[i * 3] += (c.x - pos[i * 3]) * s * 0.12; pos[i * 3 + 1] += (c.y - pos[i * 3 + 1]) * s * 0.12; pos[i * 3 + 2] += (c.z - pos[i * 3 + 2]) * s * 0.12 }
        if (brush === 'flatten') {
          const d = (pos[i * 3] - px) * ax + (pos[i * 3 + 1] - py) * ay + (pos[i * 3 + 2] - pz) * az
          pos[i * 3] -= ax * d * Math.abs(s) * 0.3; pos[i * 3 + 1] -= ay * d * Math.abs(s) * 0.3; pos[i * 3 + 2] -= az * d * Math.abs(s) * 0.3
        }
      }
    }
    g.attributes.position.needsUpdate = true
    g.computeVertexNormals()
    drag.moved = true
    api.syncMirror(ed.id); api.invalidate()
  }

  function sculptMove(ev) {
    if (drag.grab) {
      const now = onViewPlane(ev, drag.planeAt); if (!now || !drag.from) return
      const d = now.clone().applyMatrix4(drag.inv).sub(drag.from.clone().applyMatrix4(drag.inv))
      drag.from = now
      const pos = ed.session.g.attributes.position.array
      drag.grab.forEach((set, k) => {
        if (!set) return
        const dx = k ? -d.x : d.x
        for (const [i, w] of set) { pos[i * 3] += dx * w; pos[i * 3 + 1] += d.y * w; pos[i * 3 + 2] += d.z * w }
      })
      ed.session.g.attributes.position.needsUpdate = true
      ed.session.g.computeVertexNormals()
      drag.moved = true
      api.syncMirror(ed.id); api.invalidate()
      return
    }
    const hit = surfaceHit(ev); placeRing(hit)
    if (hit) applyBrush(hit)
  }

  function sculptUp(stroke) {
    if (!stroke.moved) return
    const g = ed.session.g, pos = g.attributes.position.array, off = new Float32Array(pos.length)
    for (let i = 0; i < pos.length; i++) off[i] = pos[i] - ed.session.base[i]
    const d = desc()
    d.shape.sculpt = { offsets: packOffsets(off) }
    api.commit({ keepGeometry: true })
  }

  // ---- canvas events (only while editing; the studio's own handlers stand aside)
  canvas.addEventListener('pointerdown', ev => {
    if (!ed.active || ev.button !== 0 || api.navigating()) return
    if (ed.tab === 'points') pointsDown(ev)
    else if (ed.tab === 'curves') curvesDown(ev)
    else if (ed.tab === 'sculpt') sculptDown(ev)
    if (drag || ed.tab === 'sculpt') { try { canvas.setPointerCapture(ev.pointerId) } catch (_) { /* fine */ } }
  })
  canvas.addEventListener('pointermove', ev => {
    if (!ed.active) return
    if (ed.tab === 'sculpt' && !drag) placeRing(surfaceHit(ev))
    if (!drag) return
    if (drag.kind === 'points') pointsMove(ev)
    else if (drag.kind === 'curve') curvesMove(ev)
    else if (drag.kind === 'sculpt') sculptMove(ev)
  })
  const up = () => {
    if (!ed.active || !drag) return
    const d = drag; drag = null
    if (d.kind === 'points' && d.moved) commitCage(ed.working)
    if (d.kind === 'curve' && d.moved) applyCurve(true)
    if (d.kind === 'sculpt') sculptUp(d)
  }
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)
  canvas.addEventListener('pointerleave', () => { if (ed.active && ed.tab === 'sculpt' && !drag) placeRing(null) })

  // Double-click: an anchor toggles corner/smooth; empty space leaves Edit mode.
  function dblclick(ev) {
    if (!ed.active) return false
    if (ed.tab === 'curves' && ed.curveSel !== null) {
      const s = ensurePath().segments[ed.curveSel], a = toScreen(curveMapping().to([s[0], s[1]]), mesh()), xy = evXY(ev)
      if (Math.hypot(a.x - xy.x, a.y - xy.y) < 12) { guardSculpt().then(ok => ok && toggleCorner(ed.curveSel)); return true }
    }
    raycaster.setFromCamera(ndc(ev), api.camera())
    const onObject = raycaster.intersectObject(obj(), true).length > 0
    if (!onObject) { leave(); return true }
    return true
  }

  // ---- operations (buttons and keys)
  const ops = {
    async extrude() {
      if (ed.selMode !== 'faces' || !ed.sel.size) { api.say('Select faces first (3), then Extrude.'); return }
      if (!(await guardSculpt())) return
      const c = extrudeFaces(cage(), [...ed.sel], 10)
      const fresh = c.faces.length - (c.faces.length - ed.sel.size)
      ed.sel = new Set([...ed.sel]); void fresh
      commitCage(c, 'Extruded 10 cm. Drag the selected faces to pull them further.')
    },
    async loopCut() {
      const k = ed.selMode === 'edges' ? [...ed.sel][0] : null
      if (!k) { api.say('Select an edge first (2), then Loop cut.'); return }
      if (!(await guardSculpt())) return
      const [a, b] = k.split('-').map(Number), c = loopCut(cage(), a, b)
      if (!c) { api.say('Loop cut needs an edge between four-sided faces.'); return }
      ed.sel.clear(); commitCage(c, 'Loop added across the faces.')
    },
    async crease(weight) {
      if (ed.selMode !== 'edges' || !ed.sel.size) { api.say('Select edges first (2), then Sharp or Smooth.'); return }
      if (!(await guardSculpt())) return
      const c = { ...cage(), creases: { ...cage().creases } }
      for (const k of ed.sel) { if (weight > 0) c.creases[k] = weight; else delete c.creases[k] }
      commitCage(c, weight > 0 ? 'Sharp edge: it stays crisp.' : 'Smooth edge: it rounds off.')
    },
    async remove() {
      if (ed.selMode !== 'faces' || !ed.sel.size) { api.say('Select faces to delete (3).'); return }
      if (!(await guardSculpt())) return
      const c = deleteFaces(cage(), [...ed.sel]); ed.sel.clear(); commitCage(c, 'Faces deleted.')
    },
    async merge() {
      const ids = selectedPointIds(cage())
      if (ids.length < 2) { api.say('Select two or more points to merge.'); return }
      if (!(await guardSculpt())) return
      const c = mergePoints(cage(), ids); ed.sel.clear(); commitCage(c, 'Points merged.')
    },
    selectAll() {
      const c = cage()
      ed.sel = new Set(ed.selMode === 'points' ? c.points.map((_, i) => i) : ed.selMode === 'edges' ? cageEdges(c).map(([a, b]) => edgeKey(a, b)) : c.faces.map((_, i) => i))
      drawOverlay(); api.refresh()
    },
    setMode(m) { ed.selMode = m; ed.sel.clear(); drawOverlay(); api.refresh() },
  }

  function addDeformer(type) {
    const d = desc()
    d.shape.deform = [...(d.shape.deform || []), { type, axis: 1, amount: DEFAULT_AMOUNT[type], start: 0, end: 100, on: true }]
    api.rebuildOne(d.id, true); api.commit(); api.refresh()
  }

  // ---- keys (return true when used)
  function keydown(ev) {
    if (!ed.active) return false
    const key = ev.key, lower = key.toLowerCase(), mod = ev.metaKey || ev.ctrlKey
    if (key === 'Escape' || (key === 'Tab' && !mod)) { ev.preventDefault(); leave(); return true }
    if (ed.tab === 'points') {
      if (!mod && ['1', '2', '3'].includes(key)) { ops.setMode(['points', 'edges', 'faces'][Number(key) - 1]); return true }
      if (!mod && lower === 'e' && ev.shiftKey) { ops.crease(1); return true }
      if (!mod && lower === 'e') { ops.extrude(); return true }
      if (mod && lower === 'r') { ev.preventDefault(); ops.loopCut(); return true }
      if (mod && lower === 'a') { ev.preventDefault(); ops.selectAll(); return true }
      if (!mod && (lower === 'x' || key === 'Delete' || key === 'Backspace')) { ev.preventDefault(); ops.remove(); return true }
      if (!mod && lower === 'm') { ops.merge(); return true }
      if (!mod && lower === 'o') { ed.proportional = !ed.proportional; api.refresh(); return true }
      if (!mod && (key === '[' || key === ']')) { ed.propRadius = Math.max(2, ed.propRadius + (key === ']' ? 5 : -5)); api.refresh(); return true }
    }
    if (ed.tab === 'curves' && !mod && (key === 'Delete' || key === 'Backspace') && ed.curveSel !== null) {
      ev.preventDefault()
      const path = ensurePath()
      if (path.segments.length <= 3) { api.say('A shape needs at least three points.'); return true }
      guardSculpt().then(ok => { if (!ok) return; path.segments.splice(ed.curveSel, 1); ed.curveSel = null; applyCurve(true) })
      return true
    }
    if (ed.tab === 'sculpt' && !mod) {
      if (key === '[' || key === ']') { ed.radius = Math.max(4, Math.min(400, Math.round(ed.radius * (key === ']' ? 1.2 : 1 / 1.2)))); api.refresh(); return true }
      const b = BRUSHES.find(([, , k]) => k === key || (k === 'T' && ev.shiftKey && lower === 't'))
      if (b) { ed.brush = b[0]; api.refresh(); return true }
    }
    return false
  }

  // ---- the Edit bar (options bar) and Properties
  function renderOptions(bar) {
    const d = desc()
    const add = html => { bar.insertAdjacentHTML('beforeend', html); return bar.lastElementChild }
    add(`<span class="toolname">Editing</span><span class="readout">${escapeHtml(d.name)}</span>`)
    const tabs = add('<div class="seg" role="tablist" aria-label="Edit tabs"></div>')
    for (const t of tabsFor(d.type)) {
      const b = document.createElement('button'); b.id = `edit-tab-${t}`; b.textContent = TAB_NAMES[t]
      b.setAttribute('role', 'tab'); b.setAttribute('aria-pressed', String(ed.tab === t))
      b.addEventListener('click', () => enterTab(t)); tabs.appendChild(b)
    }
    add('<span class="sep"></span>')
    const btn = (id, label, title, fn, pressed) => {
      const b = add(`<button id="${id}" class="text" title="${title}"${pressed !== undefined ? ` aria-pressed="${pressed}"` : ''}>${label}</button>`)
      b.addEventListener('click', fn); return b
    }
    if (ed.tab === 'points') {
      const modes = add('<div class="seg" role="group" aria-label="Select"></div>')
      for (const [m, label, k] of [['points', 'Points', 1], ['edges', 'Edges', 2], ['faces', 'Faces', 3]]) {
        const b = document.createElement('button'); b.id = `sel-${m}`; b.textContent = label; b.title = `${label} (${k})`
        b.setAttribute('aria-pressed', String(ed.selMode === m)); b.addEventListener('click', () => ops.setMode(m)); modes.appendChild(b)
      }
      btn('op-extrude', 'Extrude', 'Pull the selected faces out (E)', ops.extrude)
      btn('op-loopcut', 'Loop cut', 'Add an edge loop across the selected edge (Ctrl/Cmd+R)', ops.loopCut)
      btn('op-sharp', 'Sharp', 'Make the selected edges crisp (Shift+E)', () => ops.crease(1))
      btn('op-smooth', 'Smooth', 'Let the selected edges round off', () => ops.crease(0))
      btn('op-merge', 'Merge', 'Merge the selected points (M)', ops.merge)
      btn('op-delete', 'Delete', 'Delete the selected faces (X)', ops.remove)
      add('<span class="sep"></span>')
      btn('op-xsym', '⟷ X symmetry', 'Move each point and its mirror partner together', () => { ed.xSym = !ed.xSym; api.refresh() }, ed.xSym)
      btn('op-prop', 'Proportional', 'Move nearby points too, fading with distance (O)', () => { ed.proportional = !ed.proportional; api.refresh() }, ed.proportional)
    }
    if (ed.tab === 'sculpt') {
      const brushes = add('<div class="seg" role="group" aria-label="Brush"></div>')
      for (const [b, label, k] of BRUSHES) {
        const el = document.createElement('button'); el.id = `brush-${b}`; el.textContent = label; el.title = `${label} (${k === 'T' ? 'Shift+T' : k.toUpperCase()})`
        el.setAttribute('aria-pressed', String(ed.brush === b)); el.addEventListener('click', () => { ed.brush = b; api.refresh() }); brushes.appendChild(el)
      }
      const slider = (id, label, value, min, max, unit, fn) => {
        const el = add(`<label for="${id}">${label} <input type="range" id="${id}" min="${min}" max="${max}" value="${value}"><span class="val">${value}${unit}</span></label>`)
        const input = el.querySelector('input'), val = el.querySelector('.val')
        input.addEventListener('input', () => { fn(Number(input.value)); val.textContent = `${input.value}${unit}` })
      }
      slider('sculpt-radius', 'Radius', ed.radius, 4, 400, 'px', v => { ed.radius = v })
      slider('sculpt-strength', 'Strength', ed.strength, 1, 100, '%', v => { ed.strength = v })
      btn('sculpt-xsym', '⟷ X symmetry', 'Sculpt both sides at once', () => { ed.sculptSym = !ed.sculptSym; api.refresh() }, ed.sculptSym)
      btn('sculpt-mesh', 'Show mesh', 'Show the surface wireframe', () => { ed.showMesh = !ed.showMesh; drawOverlay(); api.refresh() }, ed.showMesh)
    }
    if (ed.tab === 'curves') {
      btn('curve-corner', 'Corner ⇄ Smooth', 'Switch the selected point between a pointy corner and a smooth curve (or double-click it)',
        () => { if (ed.curveSel === null) { api.say('Click a point on the outline first.'); return } guardSculpt().then(ok => ok && toggleCorner(ed.curveSel)) })
    }
    if (ed.tab === 'deform') {
      for (const [t, label] of Object.entries(DEFORMERS)) btn(`deform-add-${t}`, `＋ ${label}`, `Add a ${label} deformer`, () => addDeformer(t))
    }
    add('<span class="sep"></span>')
    btn('edit-done', '✓ Done', 'Finish editing (Esc, or double-click empty space)', () => leave())
    add(`<span class="hint">${hint()}</span>`)
  }

  function hint() {
    if (ed.tab === 'points') return 'Drag points, edges or faces. Orange edges are sharp. Right-drag orbits.'
    if (ed.tab === 'sculpt') return 'Drag on the surface. Alt reverses, Shift smooths, [ and ] resize. Stylus pressure sets strength.'
    if (ed.tab === 'curves') return 'Drag points and handles; Alt-drag a handle for a corner; double-click a point for corner ⇄ smooth; click the line to add a point; Delete removes one.'
    return 'Stack deformers; each bends the whole form. Changes apply live.'
  }

  function renderProperties(box) {
    const d = desc()
    const row = html => { box.insertAdjacentHTML('beforeend', html); return box.lastElementChild }
    row(`<h3>${TAB_NAMES[ed.tab]}: ${escapeHtml(d.name)}</h3>`)
    if (ed.tab === 'points') {
      const c = cage()
      row(`<p class="note">${c.points.length} points · ${c.faces.length} faces${d.shape.cage ? '' : ' (not edited yet)'}. Selected: ${ed.sel.size} ${ed.selMode}.</p>`)
      const lvl = row(`<label class="prop" for="prop-subdiv"><span>Smoothness</span><select id="prop-subdiv">${[0, 1, 2, 3].map(l => `<option value="${l}">Level ${l}</option>`).join('')}</select></label>`)
      const sel = lvl.querySelector('select'); sel.value = String(c.level ?? 3)
      sel.addEventListener('change', async () => { if (!(await guardSculpt())) return; commitCage({ ...cage(), level: Number(sel.value) }) })
      const pr = row(`<label class="prop" for="prop-propradius"><span>Proportional radius cm</span><input type="number" id="prop-propradius" value="${ed.propRadius}" step="1"></label>`)
      pr.querySelector('input').addEventListener('change', e => { ed.propRadius = Math.max(1, Number(e.target.value) || 20) })
    }
    if (ed.tab === 'sculpt') {
      const fo = row(`<label class="prop" for="prop-falloff"><span>Falloff</span><select id="prop-falloff"><option value="smooth">Smooth</option><option value="sharp">Sharp</option><option value="linear">Linear</option></select></label>`)
      const s = fo.querySelector('select'); s.value = ed.falloff; s.addEventListener('change', () => { ed.falloff = s.value })
      row(`<p class="note">${(mesh()?.geometry.attributes.position.count || 0).toLocaleString()} points on the surface.${d.shape.sculpt ? ' Sculpted.' : ''}</p>`)
      if (d.shape.sculpt) row('<button id="sculpt-clear" class="text">Remove all sculpting</button>').addEventListener('click', () => {
        delete d.shape.sculpt; ed.session = null; api.rebuildOne(d.id); api.commit(); enterTab('sculpt')
      })
    }
    if (ed.tab === 'curves') {
      row(`<p class="note">${ensurePath().segments.length} points on the outline. ${ed.curveSel === null ? 'Click a point to select it.' : `Point ${ed.curveSel + 1} selected.`}</p>`)
    }
    if (ed.tab === 'deform') {
      const list = d.shape.deform || []
      if (!list.length) row('<p class="note">No deformers yet. Add one from the bar above.</p>')
      list.forEach((def, i) => {
        const card = row(`<div class="deformer"><div class="deformer-head"><input type="checkbox" id="def-on-${i}" ${def.on !== false ? 'checked' : ''} aria-label="On"><strong>${DEFORMERS[def.type]}</strong>
          <span class="grow"></span><button class="text" id="def-up-${i}" title="Earlier">↑</button><button class="text" id="def-remove-${i}" title="Remove">✕</button></div></div>`)
        const live = () => { api.rebuildOne(d.id, true) }
        const done = () => { api.commit() }
        card.querySelector(`#def-on-${i}`).addEventListener('change', e => { def.on = e.target.checked; live(); done() })
        card.querySelector(`#def-remove-${i}`).addEventListener('click', () => { list.splice(i, 1); live(); done(); api.refresh() })
        card.querySelector(`#def-up-${i}`).addEventListener('click', () => { if (i) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; live(); done(); api.refresh() } })
        const axis = document.createElement('label'); axis.className = 'prop'
        axis.innerHTML = `<span>Axis</span><select id="def-axis-${i}"><option value="0">X</option><option value="1">Y (up)</option><option value="2">Z</option></select>`
        card.appendChild(axis)
        const as = axis.querySelector('select'); as.value = String(def.axis)
        as.addEventListener('change', () => { def.axis = Number(as.value); live(); done() })
        const slider = (key, label, min, max, unit) => {
          const el = document.createElement('label'); el.className = 'prop'
          el.innerHTML = `<span>${label}</span><input type="range" id="def-${key}-${i}" min="${min}" max="${max}" value="${def[key]}"><span class="val">${def[key]}${unit}</span>`
          const input = el.querySelector('input'), val = el.querySelector('.val')
          input.addEventListener('input', () => { def[key] = Number(input.value); val.textContent = `${input.value}${unit}`; live() })
          input.addEventListener('change', done)
          card.appendChild(el)
        }
        const range = { taper: [0, 200, '%'], flare: [-90, 200, '%'], bend: [-180, 180, '°'], twist: [-360, 360, '°'], pinch: [-90, 150, '%'] }[def.type]
        slider('amount', 'Amount', ...range)
        slider('start', 'From', 0, 100, '%')
        slider('end', 'To', 0, 100, '%')
      })
    }
  }

  const escapeHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

  // Keep the overlay on the mesh as the object moves, and refresh after rebuilds.
  function beforeRender() {
    if (!ed.active) return
    const m = mesh(); if (!m) return
    overlay.matrix.copy(m.matrixWorld); overlay.matrixWorld.copy(m.matrixWorld)
  }
  function afterRebuild(id) {
    if (!ed.active) return
    if (!api.objects.has(ed.id)) { leave(true); return }
    if (id === ed.id || id === undefined) {
      dimOthers()
      if (ed.tab === 'sculpt' && !drag) startSculpt()
      if (!drag) drawOverlay()
    }
  }

  return {
    get active() { return ed.active }, get id() { return ed.id }, get tab() { return ed.tab }, state: ed,
    enter, leave, enterTab, dblclick, keydown, renderOptions, renderProperties, beforeRender, afterRebuild, ops,
  }
}
