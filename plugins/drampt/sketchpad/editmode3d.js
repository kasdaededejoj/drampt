// drampt 3D Edit mode: double-click an object to shape it.
//
// Tabs (only those that suit the object): Curves (the 2D outline or profile it was
// built from, edited on the object), Points (a cage of control points over a smooth
// surface), Sculpt (brushes that push the surface under the cursor), Deform
// (sliders: taper, flare, bend, twist, pinch) and Relief (raised and chased ornament,
// painted with stamp brushes; see relief3d.js). The studio hands this module what it
// needs through `api`; this module never touches the scene list directly.

import * as THREE from 'three'
import { cageFor, subdivide, cageEdges, extrudeFaces, loopCut, deleteFaces, mergePoints, edgeKey,
  applyDeformers, sculptGeometry, packOffsets, unpackOffsets, samplePath, pathFromPoints, splitSegment, flipsOf, symToggles } from './shape3d.js'
import { MOTIFS, METALS, DETAILS, motif, motifSinks, motifPreview, motifFromCanvas, makeFrame } from './relief3d.js'

const ACCENT = 0x3b8cf6, SHARP = 0xff8a1f
const DEFORMERS = { taper: 'Taper', flare: 'Flare', bend: 'Bend', twist: 'Twist', pinch: 'Pinch / Bulge' }
const DEFAULT_AMOUNT = { taper: 50, flare: 40, bend: 45, twist: 90, pinch: -30 }
const BRUSHES = [
  ['grab', 'Grab', 'g'], ['inflate', 'Inflate', 'i'], ['smooth', 'Smooth', 's'],
  ['pinch', 'Pinch', 'p'], ['flatten', 'Flatten', 'T'], ['draw', 'Draw', 'x'],
]

export function tabsFor(type) {
  if (['box', 'sphere', 'cylinder', 'cone', 'torus', 'plane', 'capsule'].includes(type)) return ['points', 'sculpt', 'deform', 'relief']
  if (['extrude', 'inflate', 'revolve'].includes(type)) return ['curves', 'sculpt', 'deform', 'relief']
  return ['sculpt', 'deform', 'relief']   // dress form, loft, imported
}
const TAB_NAMES = { curves: 'Curves', points: 'Points', sculpt: 'Sculpt', deform: 'Deform', relief: 'Relief' }

// Relief brushes: [id, name, default size (px), default spacing (% of the size)]
const RELIEF_BRUSHES = [
  ['stamp', 'Stamp', 40, 70], ['border', 'Border', 18, 100], ['engrave', 'Engrave', 5, 15],
  ['emboss', 'Emboss', 50, 20], ['ground', 'Ground', 40, 50], ['smooth', 'Smooth', 40, 25], ['erase', 'Erase', 40, 25],
]
const RB = Object.fromEntries(RELIEF_BRUSHES.map(([id, name, size, spacing]) => [id, { name, size, spacing }]))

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
    selMode: 'points', sel: new Set(), proportional: false, propRadius: 20, working: null,
    sym: { x: true, y: false, z: false },     // Points, Sculpt and Relief share it; in the piece's own directions
    // Sculpt
    brush: 'grab', radius: 60, strength: 50, falloff: 'smooth', showMesh: false, session: null, pressureOn: true,
    // Curves
    curveSel: null,
    // Relief
    rbrush: 'stamp', rsize: Object.fromEntries(RELIEF_BRUSHES.map(([id, , size]) => [id, size])),
    rspacing: Object.fromEntries(RELIEF_BRUSHES.map(([id, , , sp]) => [id, sp])),
    rdepth: 60, rmotif: 'rosette', rsink: false, rfollow: true, rangle: 0, rsoft: 0, rgap: 110,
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
  // `tab`: open on this tab (the Sculpt tool opens on Sculpt).
  function enter(id, tab = null) {
    const d = api.descs().find(x => x.id === id)
    if (!d || ['light', 'folder', 'camera'].includes(d.type) || d.locked) return
    if (d.type === 'ink') { api.say('An ink line stays a line: move it, recolour it or change its width in Properties. To shape it, make it a form (Properties → Line → form).'); return }
    if (ed.active) leave(true)
    const first = tab && tabsFor(d.type).includes(tab) ? tab : d.relief ? 'relief' : tabsFor(d.type)[0]
    Object.assign(ed, { active: true, id, tab: first, sel: new Set(), session: null, curveSel: null, working: null })
    d.shape ??= {}
    api.select([id], true)
    dimOthers()
    api.frame()
    if (d.relief) api.rebuildOne(id, true)   // relief shows while its tab is open, and outside Edit mode
    enterTab(first)
    api.say(`Editing ${d.name}. Double-click empty space, press Esc or click ✓ Done to finish.`)
  }

  function leave(quiet) {
    if (!ed.active) return
    endSculpt()
    ed.active = false
    overlay.clear(); ring.visible = false
    undim()
    if (desc()?.relief) api.rebuildOne(ed.id, true)
    api.refresh()
    if (!quiet) api.say('Done editing.')
  }

  function dimOthers() {
    undim()
    for (const [id, o] of api.objects) {
      if (id === ed.id || o.userData.folder) continue   // (a folder's objects are dimmed on their own)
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
    const was = ed.tab
    ed.tab = tab
    ed.sel = new Set()
    // Points, Curves and Sculpt work on the plain surface; the relief comes back with its tab.
    if (desc()?.relief && (was === 'relief') !== (tab === 'relief')) api.rebuildOne(ed.id, true)
    if (tab === 'sculpt' && !ed.session) startSculpt()   // (the rebuild may have started it)
    else if (tab !== 'sculpt' && TAB_SAY[tab]) api.say(TAB_SAY[tab])   // (so the status line isn't left on the last tab's message)
    drawOverlay(); api.refresh()
  }
  const TAB_SAY = {
    points: 'Points: drag points, edges or faces. Esc or ✓ Done to finish.',
    curves: 'Curves: drag the outline\'s points; double-click a point for a sharp corner.',
    deform: 'Deform: add a Taper, Flare, Bend, Twist or Pinch; each bends the whole form.',
    relief: 'Relief: paint ornament on the surface; choose the motif and finish in Properties.',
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
  // Each point's mirror partners, one map per mirror image (`flips`, from flipsOf): x → −x for
  // X, and so on. A point on a mirror plane is its own partner there, so it has none.
  function partners(c, flips) {
    return flips.map(f => {
      const map = new Map()
      c.points.forEach((p, i) => {
        const m = [p[0] * f[0], p[1] * f[1], p[2] * f[2]]
        if (Math.hypot(m[0] - p[0], m[1] - p[1], m[2] - p[2]) < 0.02) return
        const j = c.points.findIndex(q => Math.abs(q[0] - m[0]) < 0.5 && Math.abs(q[1] - m[1]) < 0.5 && Math.abs(q[2] - m[2]) < 0.5)
        if (j >= 0) map.set(i, j)
      })
      return { f, map }
    })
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
    const flips = flipsOf(ed.sym), pairs = partners(drag.base, flips), axes = [0, 1, 2].filter(k => ed.sym['xyz'[k]])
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
      for (const { f, map } of pairs) {
        const k = map.get(j)
        if (k !== undefined && !weights.has(k)) c.points[k] = [drag.start[k][0] + delta.x * w * f[0], drag.start[k][1] + delta.y * w * f[1], drag.start[k][2] + delta.z * w * f[2]]
      }
      for (const a of axes) if (Math.abs(drag.start[j][a]) < 0.01) c.points[j][a] = 0   // points on a mirror plane stay on it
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
    const m = mesh(); if (!m || (!ed.session && ed.tab !== 'relief')) return null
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
    ring.scale.setScalar(brushPx() * pxSize(hit.point))
    ring.material.opacity = drag ? 1 : 0.8
    ring.visible = true; api.invalidate()
  }

  const brushPx = () => ed.tab === 'relief' ? ed.rsize[ed.rbrush] : ed.radius

  const fall = t => ed.falloff === 'linear' ? 1 - t : ed.falloff === 'sharp' ? (1 - t) ** 3 : (1 - t * t) ** 2

  function sculptDown(ev) {
    const hit = surfaceHit(ev); if (!hit) return
    const m = mesh(), inv = m.matrixWorld.clone().invert()
    const scaleAvg = (m.matrixWorld.getMaxScaleOnAxis() + 1e-9)
    drag = { kind: 'sculpt', inv, rLocal: ed.radius * pxSize(hit.point) / scaleAvg, pressure: ev.pointerType === 'pen' && ed.pressureOn ? Math.max(0.1, ev.pressure) : 1,
      alt: ev.altKey, smoothTemp: ev.shiftKey, last: hit.point.clone(), centre: hit.point.clone(), grab: null, moved: false }
    if (ed.brush === 'grab' && !drag.smoothTemp) {
      const c = hit.point.clone().applyMatrix4(inv)
      drag.grab = [[1, 1, 1], ...flipsOf(ed.sym)].map(f => ({ f, set: gather(new THREE.Vector3(c.x * f[0], c.y * f[1], c.z * f[2])) }))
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
    for (const f of flipsOf(ed.sym)) {
      const m = new THREE.Vector3(centreLocal.x * f[0], centreLocal.y * f[1], centreLocal.z * f[2])
      if (!centres.some(c => c.distanceTo(m) < drag.rLocal * 0.25)) centres.push(m)     // (a dab on a mirror plane works once)
    }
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
      for (const { f, set } of drag.grab) for (const [i, w] of set) { pos[i * 3] += d.x * f[0] * w; pos[i * 3 + 1] += d.y * f[1] * w; pos[i * 3 + 2] += d.z * f[2] * w }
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

  // ---- relief
  // The object's relief record, made on the first stroke: the frame is the surface as it is now.
  function ensureRelief() {
    const d = desc()
    if (d.relief) return d.relief
    d.relief = { size: 2048, frame: makeFrame(mesh().geometry), patina: 60, active: 0,
      layers: [{ id: `L${Date.now().toString(36)}`, name: 'Relief 1', data: null, opacity: 100, visible: true, sunk: false }] }
    api.rebuildOne(d.id, true)
    return d.relief
  }

  const customMotifs = () => api.motifs()

  // What one dab of the current brush does (see relief3d.js stamp()).
  function reliefBrush(stroke, dir) {
    const r = stroke.rLocal, depth = (ed.rdepth / 100) * stroke.pressure, k = ed.rbrush
    if (k === 'stamp' || k === 'border') {
      return { kind: 'stamp', motif: motif(ed.rmotif, ed.rsoft, customMotifs()), radius: r, amount: depth * r * 0.35,
        dir, fixedAngle: ed.rfollow && dir ? undefined : ed.rangle * Math.PI / 180, sink: ed.rsink !== stroke.alt }
    }
    if (k === 'engrave') return { kind: 'groove', radius: r, amount: depth * r * 0.6 }
    if (k === 'emboss') return { kind: 'swell', radius: r, amount: depth * r * 0.35, sink: stroke.alt }
    if (k === 'ground') return { kind: 'ground', radius: r, amount: depth * r * 0.12, strength: 0.6 }
    return { kind: k, radius: r, strength: depth }
  }

  // One dab at a local point, and its mirror images with symmetry on (X, Y, Z). A stamp's
  // direction is mirrored too; an odd number of mirrors turns the motif over (flip).
  function dab(stroke, p, n, dir) {
    const b = reliefBrush(stroke, dir ? dir.toArray() : null)
    api.relief.stamp(stroke.st, p, n, b)
    const flips = flipsOf(ed.sym); if (!flips.length) return
    const d0 = b.fixedAngle !== undefined ? api.relief.angleToDir(n, b.fixedAngle) : b.dir
    for (const f of flips) {
      const mp = new THREE.Vector3(p.x * f[0], p.y * f[1], p.z * f[2])
      if (mp.distanceTo(p) < 1e-3) continue                                   // on the mirror plane: it is its own mirror
      const odd = f[0] * f[1] * f[2] < 0
      const mb = { ...b, flip: odd ? !b.flip : !!b.flip, dir: d0 ? [d0[0] * f[0], d0[1] * f[1], d0[2] * f[2]] : null, fixedAngle: undefined }
      api.relief.stamp(stroke.st, mp, new THREE.Vector3(n.x * f[0], n.y * f[1], n.z * f[2]), mb)
    }
  }

  function localHit(hit, inv) {
    const p = hit.point.clone().applyMatrix4(inv)
    const n = hit.face.normal.clone()
    return { p, n }
  }

  function reliefDown(ev) {
    let hit = surfaceHit(ev); if (!hit) return
    if (!desc().relief) { ensureRelief(); hit = surfaceHit(ev); if (!hit) return }
    const m = mesh(), inv = m.matrixWorld.clone().invert()
    const { p, n } = localHit(hit, inv)
    const stroke = { kind: 'relief', inv, st: api.relief.beginStroke(desc()), moved: false, alt: ev.altKey,
      rLocal: ed.rsize[ed.rbrush] * pxSize(hit.point) / (m.matrixWorld.getMaxScaleOnAxis() + 1e-9),
      pressure: ev.pointerType === 'pen' && ed.pressureOn ? Math.max(0.1, ev.pressure) : 1, last: p, pending: null }
    drag = stroke
    // Stamps that follow the stroke wait for its direction; a click alone stamps upright.
    if ((ed.rbrush === 'stamp' || ed.rbrush === 'border') && ed.rfollow) stroke.pending = { p, n }
    else dab(stroke, p, n, null)
    api.relief.show(stroke.st); api.invalidate()
  }

  function reliefMove(ev) {
    const hit = surfaceHit(ev); placeRing(hit)
    if (!hit) return
    const { p, n } = localHit(hit, drag.inv)
    const step = Math.max(drag.rLocal * 2 * (ed.rspacing[ed.rbrush] / 100), drag.rLocal * 0.08)
    const seg = p.clone().sub(drag.last), len = seg.length()
    if (len < step) return
    const dir = seg.clone().normalize()
    if (drag.pending) { dab(drag, drag.pending.p, drag.pending.n, dir); drag.pending = null }
    let at = drag.last.clone()
    for (let t = step; t <= len + 1e-6; t += step) { at = drag.last.clone().addScaledVector(dir, t); dab(drag, at, n, dir) }
    drag.last = at
    drag.moved = true
    api.relief.show(drag.st); api.invalidate()
  }

  function reliefUp(stroke) {
    if (stroke.pending) dab(stroke, stroke.pending.p, stroke.pending.n, null)
    if (api.relief.endStroke(stroke.st, desc())) api.commit()
    api.invalidate()
  }

  function wrapPattern() {
    const d = desc(); if (!d) return
    ensureRelief()
    const m = mesh(), box = new THREE.Box3().setFromObject(m), centre = box.getCenter(new THREE.Vector3())
    const r = ed.rsize.stamp * pxSize(centre) / (m.matrixWorld.getMaxScaleOnAxis() + 1e-9)
    api.relief.wrap(d, { kind: 'stamp', motif: motif(ed.rmotif, ed.rsoft, customMotifs()), radius: r, amount: (ed.rdepth / 100) * r * 0.35,
      fixedAngle: ed.rangle * Math.PI / 180, sink: ed.rsink }, ed.rgap / 100)
    api.commit(); api.invalidate()
    api.say('Pattern wrapped over the whole object on this relief layer. Erase, or add a layer, to keep parts plain.')
  }

  async function useDrawingAsStamp() {
    const picked = await api.pick2DStamp()
    if (!picked) { api.say('Select a drawing in 2D first (Move tool, V), then come back and press Use 2D drawing.'); return }
    const m = motifFromCanvas(picked.canvas, picked.name)
    api.addMotif(m)
    ed.rmotif = m.id; ed.rbrush = ed.rbrush === 'border' ? 'border' : 'stamp'
    api.refresh(); api.say(`"${m.name}" is a stamp now: press it onto the surface.`)
  }

  // ---- brush size on the surface: Alt + right-drag (Sculpt and Relief), as in 2D (1.1.11 arrows)
  // Arrows round the pen tip: → ← the brush size, ↑ ↓ Strength (Sculpt) or Depth (Relief). The
  // first few pixels pick one, kept until you let go; the ring on the surface shows the size. Esc puts back.
  let resizing = null
  function resizeStart(ev) {
    const hit = surfaceHit(ev)
    const isRelief = ed.tab === 'relief'
    const start = isRelief ? { size: ed.rsize[ed.rbrush], side: ed.rdepth } : { size: ed.radius, side: ed.strength }
    resizing = { from: [ev.clientX, ev.clientY], start, isRelief, axis: null }
    if (hit) placeRing(hit)
    api.arrows?.show(ev.clientX, ev.clientY, resizeLabels())
    api.arrowsNews?.('edit', api.say)
    resizeShow()
  }
  const resizeLabels = () => resizing.isRelief ? { h: `Brush ${ed.rsize[ed.rbrush]} px`, v: `Depth ${ed.rdepth} %` } : { h: `Brush ${ed.radius} px`, v: `Strength ${ed.strength} %` }
  function resizeMove(ev) {
    const r = resizing, { from, start, isRelief } = r
    const dx = ev.clientX - from[0], dy = from[1] - ev.clientY
    if (!r.axis) { if (Math.hypot(dx, dy) < 10) return; r.axis = Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v' }
    if (r.axis === 'h') {
      const size = Math.max(isRelief ? 1 : 4, Math.min(400, Math.round(start.size + (api.reach ? api.reach(dx) : dx))))     // (the same both ways, faster further out)
      if (isRelief) ed.rsize[ed.rbrush] = size; else ed.radius = size
    } else {
      const side = Math.max(1, Math.min(100, Math.round(start.side + dy / 2)))
      if (isRelief) ed.rdepth = side; else ed.strength = side
    }
    resizeShow()
  }
  function resizeShow() {
    const r = resizing, size = r.isRelief ? ed.rsize[ed.rbrush] : ed.radius
    api.arrows?.update(resizeLabels(), r.axis)
    if (ring.visible) ring.scale.setScalar(size * pxSize(ring.position))
    api.invalidate(); api.refreshOptions()
  }
  function resizeEnd(cancel) {
    const r = resizing; if (!r) return
    if (cancel) { if (r.isRelief) { ed.rsize[ed.rbrush] = r.start.size; ed.rdepth = r.start.side } else { ed.radius = r.start.size; ed.strength = r.start.side } }
    api.arrows?.hide(); resizing = null
    api.refresh(); api.say(cancel ? 'Brush put back.' : 'Brush set.')
  }

  // ---- canvas events (only while editing; the studio's own handlers stand aside)
  // Alt + right-drag is caught first, before the view's orbit (which also uses the right button).
  canvas.addEventListener('pointerdown', ev => {
    if (!ed.active || !(ed.tab === 'sculpt' || ed.tab === 'relief') || !ev.altKey) return
    if (!(ev.button === 2 || (ev.buttons & 2) === 2 || ev.ctrlKey || ev.shiftKey)) return
    ev.preventDefault(); ev.stopImmediatePropagation()
    try { canvas.setPointerCapture(ev.pointerId) } catch (_) { /* fine */ }
    resizeStart(ev)
  }, { capture: true })
  canvas.addEventListener('pointerdown', ev => {
    if (!ed.active || ev.button !== 0 || api.navigating()) return
    if (resizing) return
    if (ed.tab === 'points') pointsDown(ev)
    else if (ed.tab === 'curves') curvesDown(ev)
    else if (ed.tab === 'sculpt') sculptDown(ev)
    else if (ed.tab === 'relief') reliefDown(ev)
    if (drag || ed.tab === 'sculpt' || ed.tab === 'relief') { try { canvas.setPointerCapture(ev.pointerId) } catch (_) { /* fine */ } }
  })
  canvas.addEventListener('pointermove', ev => {
    if (!ed.active) return
    // a Wacom-style pen: Alt + the side button while hovering sizes the brush; letting go ends it
    const sizing = (ed.tab === 'sculpt' || ed.tab === 'relief') && ev.pointerType === 'pen' && ev.altKey && (ev.buttons & 2) === 2
    if (!resizing && !drag && sizing) { resizeStart(ev); resizing.hover = true; return }
    if (resizing?.hover && !(ev.buttons & 2)) { resizeEnd(false); return }
    if (resizing) { resizeMove(ev); return }
    if ((ed.tab === 'sculpt' || ed.tab === 'relief') && !drag) placeRing(surfaceHit(ev))
    if (!drag) return
    if (drag.kind === 'points') pointsMove(ev)
    else if (drag.kind === 'curve') curvesMove(ev)
    else if (drag.kind === 'sculpt') sculptMove(ev)
    else if (drag.kind === 'relief') reliefMove(ev)
  })
  const up = ev => {
    if (resizing) { resizeEnd(ev?.type === 'pointercancel'); return }
    if (!ed.active || !drag) return
    const d = drag; drag = null
    if (d.kind === 'points' && d.moved) commitCage(ed.working)
    if (d.kind === 'curve' && d.moved) applyCurve(true)
    if (d.kind === 'sculpt') sculptUp(d)
    if (d.kind === 'relief') reliefUp(d)
  }
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)
  canvas.addEventListener('pointerleave', () => { if (ed.active && (ed.tab === 'sculpt' || ed.tab === 'relief') && !drag) placeRing(null) })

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

  // ---- left-hand keys (1.1.11): in Sculpt 1/2 brush size, 3/4 Strength; in Relief 1/2 size, 3/4
  // Depth; 5 Pressure; Alt+1/2/3 symmetry X/Y/Z (Points, Sculpt, Relief share it). Points keeps
  // 1, 2, 3 for points, edges, faces. Returns the readout's text; false for a key it leaves alone.
  function adjust(action) {
    if (!ed.active) return false
    const done = text => { api.refresh(); return text }
    if (action.startsWith('sym-') && ['points', 'sculpt', 'relief'].includes(ed.tab)) {
      if (action === 'sym-y') return 'No Y symmetry in 3D: Alt+1 is X, Alt+3 is Z'
      const a = action.slice(4); ed.sym[a] = !ed.sym[a]
      return done(`Symmetry ${a.toUpperCase()} ${ed.sym[a] ? 'on' : 'off'}`)
    }
    if (ed.tab === 'points' || ed.tab === 'curves' || ed.tab === 'deform') return false
    const relief = ed.tab === 'relief', up = action.endsWith('-up')
    if (action === 'size-down' || action === 'size-up') {
      const k = up ? 1.1 : 1 / 1.1
      if (relief) { ed.rsize[ed.rbrush] = Math.max(1, Math.min(400, Math.round(ed.rsize[ed.rbrush] * k) + (up ? 1 : -1))); return done(`Brush ${ed.rsize[ed.rbrush]} px`) }
      ed.radius = Math.max(4, Math.min(400, Math.round(ed.radius * k) + (up ? 1 : -1))); return done(`Brush ${ed.radius} px`)
    }
    if (action === 'smooth-down' || action === 'smooth-up') {
      if (relief) { ed.rdepth = Math.max(1, Math.min(100, ed.rdepth + (up ? 5 : -5))); return done(`Depth ${ed.rdepth} %`) }
      ed.strength = Math.max(1, Math.min(100, ed.strength + (up ? 5 : -5))); return done(`Strength ${ed.strength} %`)
    }
    if (action === 'pressure') { ed.pressureOn = !ed.pressureOn; return done(`Pressure ${ed.pressureOn ? 'on' : 'off'}`) }
    return false
  }

  // ---- keys (return true when used)
  function keydown(ev) {
    if (!ed.active) return false
    const key = ev.key, lower = key.toLowerCase(), mod = ev.metaKey || ev.ctrlKey
    if (resizing) { ev.preventDefault(); if (key === 'Escape') resizeEnd(true); return true }
    if (key === 'Escape' || (key === 'Tab' && !mod)) { ev.preventDefault(); leave(); return true }
    if (ed.tab === 'relief' && !mod && (key === '[' || key === ']')) {
      ed.rsize[ed.rbrush] = Math.max(1, Math.min(400, Math.round(ed.rsize[ed.rbrush] * (key === ']' ? 1.2 : 1 / 1.2)) + (key === ']' ? 1 : 0)))
      api.refresh(); return true
    }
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
      symToggles(add, ed.sym, 'op', () => api.refresh())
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
      symToggles(add, ed.sym, 'sculpt', () => api.refresh())
      btn('sculpt-mesh', 'Show mesh', 'Show the surface wireframe', () => { ed.showMesh = !ed.showMesh; drawOverlay(); api.refresh() }, ed.showMesh)
    }
    if (ed.tab === 'relief') {
      const brushes = add('<div class="seg" role="group" aria-label="Relief brush"></div>')
      for (const [b, label] of RELIEF_BRUSHES) {
        const el = document.createElement('button'); el.id = `relief-${b}`; el.textContent = label
        el.title = { stamp: 'Press a motif where you click or drag (repoussé punch)', border: 'Repeat a motif end to end along the stroke (beading, scroll bands)',
          engrave: 'Cut a fine groove (chasing, liner)', emboss: 'Raise a soft area (Alt: lower it)', ground: 'Punch a fine matted texture (matting punch)',
          smooth: 'Soften the relief', erase: 'Remove relief' }[b]
        el.setAttribute('aria-pressed', String(ed.rbrush === b)); el.addEventListener('click', () => { ed.rbrush = b; api.refresh() }); brushes.appendChild(el)
      }
      const slider = (id, label, value, min, max, unit, fn) => {
        const el = add(`<label for="${id}">${label} <input type="range" id="${id}" min="${min}" max="${max}" value="${value}"><span class="val">${value}${unit}</span></label>`)
        const input = el.querySelector('input'), val = el.querySelector('.val')
        input.addEventListener('input', () => { fn(Number(input.value)); val.textContent = `${input.value}${unit}` })
      }
      slider('relief-size', 'Size', ed.rsize[ed.rbrush], 1, 300, 'px', v => { ed.rsize[ed.rbrush] = v })
      slider('relief-depth', ed.rbrush === 'smooth' || ed.rbrush === 'erase' ? 'Strength' : 'Depth', ed.rdepth, 1, 100, '%', v => { ed.rdepth = v })
      slider('relief-spacing', 'Spacing', ed.rspacing[ed.rbrush], 5, 300, '%', v => { ed.rspacing[ed.rbrush] = v })
      if (ed.rbrush === 'stamp' || ed.rbrush === 'border') {
        btn('relief-sink', ed.rsink ? 'Sunk' : 'Raised', 'Raised (pushed out) or sunk (pressed in); Alt swaps while you paint', () => { ed.rsink = !ed.rsink; api.refresh() }, ed.rsink)
      }
      symToggles(add, ed.sym, 'relief', () => api.refresh())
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
    if (ed.tab === 'sculpt') return 'Drag on the surface. Alt reverses, Shift smooths, [ and ] resize; Alt + right-drag sizes the brush. Stylus pressure sets strength.'
    if (ed.tab === 'relief') return 'Paint ornament on the surface. Pick a motif, finish and patina in Properties. Alt reverses; [ and ] or Alt + right-drag size the brush; stylus pressure sets depth.'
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
    if (ed.tab === 'relief') renderReliefProperties(d, row)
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

  // Relief in Properties: motif, the look (finish, patina, detail) and the relief layers.
  function renderReliefProperties(d, row) {
    const r = d.relief
    const sub = t => row(`<h4>${t}</h4>`)
    sub('Motif')
    const grid = row('<div class="motifs" role="group" aria-label="Motif"></div>')
    const all = [...MOTIFS, ...customMotifs().map(m => [m.id, m.name])]
    for (const [id, name] of all) {
      const b = document.createElement('button'); b.id = `motif-${id}`; b.title = name; b.setAttribute('aria-label', name)
      b.setAttribute('aria-pressed', String(ed.rmotif === id))
      b.innerHTML = `<img alt="" src="${motifPreview(motif(id, 0, customMotifs()))}"><span>${escapeHtml(name)}</span>`
      b.addEventListener('click', () => { ed.rmotif = id; if (motifSinks(id) !== ed.rsink && MOTIFS.some(([m]) => m === id)) ed.rsink = motifSinks(id); if (!['stamp', 'border'].includes(ed.rbrush)) ed.rbrush = 'stamp'; api.refresh() })
      grid.appendChild(b)
    }
    row('<button id="relief-use-drawing" class="text" title="Turn the drawing selected in 2D into a stamp">Use 2D drawing as stamp</button>').addEventListener('click', useDrawingAsStamp)
    const follow = row(`<label class="prop" for="relief-follow"><span>Turn with the stroke</span><input type="checkbox" id="relief-follow" ${ed.rfollow ? 'checked' : ''}></label>`)
    follow.querySelector('input').addEventListener('change', e => { ed.rfollow = e.target.checked; api.refresh() })
    const range = (id, label, value, min, max, unit, fn) => {
      const el = row(`<label class="prop" for="${id}"><span>${label}</span><input type="range" id="${id}" min="${min}" max="${max}" value="${value}"><span class="val">${value}${unit}</span></label>`)
      const input = el.querySelector('input'), val = el.querySelector('.val')
      input.addEventListener('input', () => { val.textContent = `${input.value}${unit}`; fn(Number(input.value), false) })
      input.addEventListener('change', () => fn(Number(input.value), true))
    }
    if (!ed.rfollow) range('relief-angle', 'Angle', ed.rangle, -180, 180, '°', v => { ed.rangle = v })
    range('relief-soft', 'Softness', ed.rsoft, 0, 100, '%', v => { ed.rsoft = v })
    range('relief-gap', 'Pattern spacing', ed.rgap, 60, 300, '%', v => { ed.rgap = v })
    row('<button id="relief-wrap" class="text" title="Tile the motif over the whole object, in brick rows">Wrap pattern</button>').addEventListener('click', wrapPattern)

    sub('Look')
    const fin = row(`<label class="prop" for="relief-finish"><span>Metal</span><select id="relief-finish"><option value="">Keep current finish</option>${Object.entries(METALS).map(([k, m]) => `<option value="${k}">${m.name}</option>`).join('')}</select></label>`)
    const fs = fin.querySelector('select'); fs.value = METALS[d.material.finish] ? d.material.finish : ''
    fs.addEventListener('change', () => { if (!fs.value) return; d.material.finish = fs.value; d.material.color = METALS[fs.value].color; api.rebuildOne(d.id, true); api.commit(); api.refresh() })
    const setPatina = (v, done) => { ensureRelief().patina = v; if (done) { api.rebuildOne(d.id, true); api.commit() } }
    range('relief-patina', 'Patina', r?.patina ?? 60, 0, 100, '%', setPatina)
    const det = row(`<label class="prop" for="relief-detail"><span>Detail</span><select id="relief-detail">${DETAILS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>`)
    const ds = det.querySelector('select'); ds.value = String(r?.size ?? 2048)
    ds.addEventListener('change', () => { ensureRelief().size = Number(ds.value); api.rebuildOne(d.id, true); api.commit(); api.refresh() })

    sub('Relief layers')
    if (!r) { row('<p class="note">Paint on the object to start its first relief layer.</p>'); return }
    const list = row('<ul class="reliefLayers"></ul>')
    r.layers.slice().reverse().forEach(layer => {
      const i = r.layers.indexOf(layer)
      const li = document.createElement('li'); li.className = i === r.active ? 'active' : ''
      li.innerHTML = `<input type="checkbox" class="rl-vis" aria-label="Show" ${layer.visible !== false ? 'checked' : ''}><span class="name"></span>
        <select class="rl-sign" aria-label="Raised or sunk"><option value="raised">Raised</option><option value="sunk">Sunk</option></select>
        <input type="range" class="rl-opacity" min="0" max="100" value="${layer.opacity ?? 100}" aria-label="Opacity">
        <button class="text rl-clear" title="Clear this layer">Clear</button>`
      li.querySelector('.name').textContent = layer.name
      li.querySelector('.rl-sign').value = layer.sunk ? 'sunk' : 'raised'
      const change = () => { api.rebuildOne(d.id, true); api.commit(); api.refresh() }
      li.addEventListener('click', ev => { if (ev.target.closest('input,select,button')) return; r.active = i; api.refresh() })
      li.querySelector('.rl-vis').addEventListener('change', e => { layer.visible = e.target.checked; change() })
      li.querySelector('.rl-sign').addEventListener('change', e => { layer.sunk = e.target.value === 'sunk'; change() })
      li.querySelector('.rl-opacity').addEventListener('change', e => { layer.opacity = Number(e.target.value); change() })
      li.querySelector('.rl-clear').addEventListener('click', () => { layer.data = null; change() })
      li.querySelector('.name').addEventListener('dblclick', () => {
        const input = document.createElement('input'); input.value = layer.name; input.setAttribute('aria-label', 'Relief layer name')
        li.querySelector('.name').replaceWith(input); input.focus(); input.select()
        input.addEventListener('blur', () => { const v = input.value.trim(); if (v) layer.name = v; api.commit(); api.refresh() })
        input.addEventListener('keydown', e => { if (e.key === 'Enter') input.blur() })
      })
      list.appendChild(li)
    })
    const buttons = row('<div class="rowButtons"></div>')
    const mk = (id, label, fn) => { const b = document.createElement('button'); b.id = id; b.className = 'text'; b.textContent = label; b.addEventListener('click', fn); buttons.appendChild(b) }
    mk('relief-layer-add', '＋ Layer', () => {
      r.layers.push({ id: `L${Date.now().toString(36)}`, name: `Relief ${r.layers.length + 1}`, data: null, opacity: 100, visible: true, sunk: false })
      r.active = r.layers.length - 1; api.rebuildOne(d.id, true); api.commit(); api.refresh()
    })
    mk('relief-layer-delete', 'Delete layer', () => {
      if (r.layers.length === 1) { r.layers[0].data = null } else { r.layers.splice(r.active, 1); r.active = Math.max(0, r.active - 1) }
      api.rebuildOne(d.id, true); api.commit(); api.refresh()
    })
    row(`<p class="note">Painting goes on the highlighted layer. ${r.size}² map${api.relief.surface(d.id)?.missing ? ' · some layers are still loading' : ''}.</p>`)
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
    enter, leave, enterTab, dblclick, keydown, adjust, renderOptions, renderProperties, beforeRender, afterRebuild, ops, wrapPattern,
  }
}
