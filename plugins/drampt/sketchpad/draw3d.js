// drampt 3D: the Draw tool (D). Draw on the 3D view and what you draw becomes a piece:
//
//   a closed outline in space    → a form: Inflate (padded), Extrude (a panel) or Revolve (spun)
//   a closed outline on a piece  → a panel that follows its surface, with a thickness
//   an open line                 → a tube (cords, piping, straps), thinner where you pressed lightly
//
// A stroke starts on the piece under the pen; otherwise it lands on a drawing plane through
// the selected piece (or the middle of the scene) facing you, or the view's own plane in
// Front, Back, Left, Right and Top. Shift keeps the last plane, so you can orbit and draw a
// second outline across the first. The stroke is smoothed like a 2D brush stroke (steady(),
// in screen pixels). X symmetry gives a piece that sits to one side a Mirror X twin.
//
// Forms keep their outline in plane coordinates (`source`, in the sheet's pixels, 10 px = 1 cm)
// plus the plane (`drawn`), so Edit → Curves reshapes them and the chip switches the form.

import * as THREE from 'three'
import { simplify } from './shape3d.js'

export const DRAW_DEFAULTS = { form: 'inflate', size: 1.2, thickness: 0.6, smoothing: 50, pressure: true, symmetry: true }
const KEY = 'drampt.draw3d.v1'
const CLOSE_PX = 18           // a stroke ending this near its start is an outline
const PX_PER_CM = 10          // outlines are kept in sheet pixels at this scale (source.scale 10)
const r2 = v => Math.round(v * 100) / 100

// ---- geometry --------------------------------------------------------------------------------

// A tube through 3D points with a radius per point; rounded ends. `t` = { pts: [[x,y,z]], r: [] }.
export function tubeGeometry(t, sides = 14) {
  const pts = t.pts.map(p => new THREE.Vector3(...p))
  if (pts.length < 2) return new THREE.SphereGeometry(t.r?.[0] || 0.5, 16, 12)
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal')
  const length = curve.getLength()
  const n = Math.max(8, Math.min(600, Math.round(length / 0.4)))
  const frames = curve.computeFrenetFrames(n, false)
  const radiusAt = u => {               // the radius along the curve, from the per-point radii
    const r = t.r, k = u * (r.length - 1), i = Math.floor(k), f = k - i
    return i >= r.length - 1 ? r.at(-1) : r[i] * (1 - f) + r[i + 1] * f
  }
  const rings = []                       // [centre, normal, binormal, radius]
  const r0 = radiusAt(0), r1 = radiusAt(1), CAP = 6
  const start = curve.getPointAt(0), end = curve.getPointAt(1)
  for (let k = CAP; k >= 1; k--) {       // the rounded start: a half sphere
    const a = (k / CAP) * Math.PI / 2
    rings.push([start.clone().addScaledVector(frames.tangents[0], -Math.sin(a) * r0), frames.normals[0], frames.binormals[0], Math.cos(a) * r0])
  }
  for (let i = 0; i <= n; i++) rings.push([curve.getPointAt(i / n), frames.normals[i], frames.binormals[i], radiusAt(i / n)])
  for (let k = 1; k <= CAP; k++) {
    const a = (k / CAP) * Math.PI / 2
    rings.push([end.clone().addScaledVector(frames.tangents[n], Math.sin(a) * r1), frames.normals[n], frames.binormals[n], Math.cos(a) * r1])
  }
  const pos = [], idx = []
  for (const [c, nrm, bin, r] of rings) {
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a)
      pos.push(c.x + r * (cs * nrm.x + sn * bin.x), c.y + r * (cs * nrm.y + sn * bin.y), c.z + r * (cs * nrm.z + sn * bin.z))
    }
  }
  for (let j = 0; j < rings.length - 1; j++) {
    for (let s = 0; s < sides; s++) {
      const a = j * sides + s, b = j * sides + (s + 1) % sides, c = a + sides, d = b + sides
      idx.push(a, c, b, b, c, d)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

// How much a drawn outline puffs (Inflate) or how thick it is (Extrude), from its size in cm.
export function defaultDepth(mode, w, h) {
  const m = Math.min(w, h)
  if (mode === 'inflate') return r2(Math.max(0.5, Math.min(40, m * 0.3)))
  if (mode === 'extrude') return r2(Math.max(0.3, Math.min(6, m * 0.12)))
  return 3
}

// Where a drawn form sits and how it's turned, from its plane and outline (`desc.drawn`,
// `desc.source`). Revolve spins round the plane's centre line when the outline lies to one
// side of it (a half profile beside a dress form); otherwise round its own middle.
export function placeDrawnForm(desc) {
  const { o, u, v, n } = desc.drawn, src = desc.source
  const U = new THREE.Vector3(...u), V = new THREE.Vector3(...v), N = new THREE.Vector3(...n)
  const xs = src.points.map(p => p[0]), ys = src.points.map(p => p[1])
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2
  let cx = (Math.min(...xs) + Math.max(...xs)) / 2
  delete src.center
  if (desc.type === 'revolve') {
    const tol = 0.5 * PX_PER_CM
    if (Math.min(...xs) >= -tol || Math.max(...xs) <= tol) { cx = 0; src.center = [0, cy] }   // (left of the line: the same profile, mirrored)
  }
  const at = new THREE.Vector3(...o).addScaledVector(U, cx / PX_PER_CM).addScaledVector(V, -cy / PX_PER_CM)
  const e = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(U, V, N))
  desc.position = at.toArray().map(r2)
  desc.rotation = [e.x, e.y, e.z].map(a => r2(a * 180 / Math.PI))
  desc.scale = [1, 1, 1]
}

// A drawn form mirrored across the upright plane x = cx: the plane's origin and axes reflected
// (the across axis turned round so the basis stays right-handed) and the outline flipped to match.
export function mirroredDrawnForm(desc, cx) {
  const d = JSON.parse(JSON.stringify(desc)), { o, u, v } = d.drawn
  const U = new THREE.Vector3(u[0], -u[1], -u[2]), V = new THREE.Vector3(-v[0], v[1], v[2])
  d.drawn = { o: [r2(2 * cx - o[0]), o[1], o[2]], u: U.toArray(), v: V.toArray(), n: new THREE.Vector3().crossVectors(U, V).toArray() }
  d.source.points = d.source.points.map(([x, y]) => [-x, y])
  delete d.source.path; delete d.source.center
  placeDrawnForm(d)
  return d
}

// Douglas–Peucker for a closed loop: split at the point farthest from the start, so a loop
// whose end lands on its start isn't simplified down to nothing.
export function simplifyLoop(pts, tolerance) {
  if (pts.length < 4) return pts
  let far = 1, best = -1
  pts.forEach(([x, y], i) => { const d = Math.hypot(x - pts[0][0], y - pts[0][1]); if (d > best) { best = d; far = i } })
  const a = simplify(pts.slice(0, far + 1), tolerance), b = simplify(pts.slice(far), tolerance)
  const loop = [...a, ...b.slice(1)]
  const [x0, y0] = loop[0], [x1, y1] = loop.at(-1)
  return Math.hypot(x1 - x0, y1 - y0) < 1e-6 ? loop.slice(0, -1) : loop
}

const b64 = buf => { const bytes = new Uint8Array(buf.buffer || buf); let t = ''; for (let i = 0; i < bytes.length; i += 0x8000) t += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(t) }

// ---- the tool --------------------------------------------------------------------------------

export function createDrawTool(api) {
  const { canvas, wrap, steady } = api   // steady(): the 2D brushes' smoothing (brushes.js), passed in by app.js
  const opt = { ...DRAW_DEFAULTS }
  try { Object.assign(opt, JSON.parse(localStorage.getItem(KEY) || '{}')) } catch (_) { /* first visit */ }
  const remember = () => { try { localStorage.setItem(KEY, JSON.stringify(opt)) } catch (_) { /* storage blocked */ } }

  const raycaster = new THREE.Raycaster()
  const ndc = (x, y) => { const r = canvas.getBoundingClientRect(); return new THREE.Vector2((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1) }
  const local = ev => { const r = canvas.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top } }
  const rayAt = (x, y) => { const r = canvas.getBoundingClientRect(); raycaster.setFromCamera(ndc(x + r.left, y + r.top), api.camera()); return raycaster }

  // The live line, drawn over the canvas (and the mirrored one, dashed).
  const NS = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(NS, 'svg')
  svg.id = 'draw3dLine'
  svg.innerHTML = '<polyline class="main"/><polyline class="twin"/>'
  wrap.appendChild(svg)
  const [lineMain, lineTwin] = svg.children

  // The drawing plane's grid, shown while a stroke is on a plane.
  const grid = new THREE.GridHelper(200, 20, 0x3b8cf6, 0x9ec4fa)
  grid.material.transparent = true; grid.material.opacity = 0.35; grid.material.depthWrite = false
  grid.matrixAutoUpdate = false; grid.visible = false; grid.renderOrder = 5
  api.scene.add(grid)

  let stroke = null, lastPlane = null, chip = null

  // Pieces a stroke can land on: every shown solid object (the mirrors are reflections, not pieces).
  function surfaceAt(x, y) {
    const hits = rayAt(x, y).intersectObjects(api.surfaces(), true)
    for (const h of hits) { let o = h.object; while (o && !o.userData.id) o = o.parent; if (o && h.object.visible) return { hit: h, obj: o } }
    return null
  }
  // A quick caster for one piece near a screen box (x0, y0, x1, y1): a panel casts thousands of
  // rays, and a whole dress form is tens of thousands of triangles. The triangles near the box are
  // sorted into 12 px screen cells once; each cast then tests only those under its pixel.
  // Returns cast(x, y) → { p, n, facing } or null, like hitOn.
  function nearPart(obj, [x0, y0, x1, y1]) {
    const cam = api.camera(), w = canvas.clientWidth, h = canvas.clientHeight, CELL = 12
    const tris = [], cells = new Map(), v = new THREE.Vector3(), nm = new THREE.Matrix3()
    obj.updateMatrixWorld(true)
    obj.traverse(m => {
      if (!m.isMesh || !m.visible) return
      const g = m.geometry, P = g.attributes.position, N = g.attributes.normal, I = g.index
      nm.getNormalMatrix(m.matrixWorld)
      const n = I ? I.count : P.count, at = i => I ? I.getX(i) : i
      const world = [], normal = [], scr = new Float32Array(P.count * 2)
      for (let i = 0; i < P.count; i++) {
        world.push(new THREE.Vector3().fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld))
        normal.push(N ? new THREE.Vector3().fromBufferAttribute(N, i).applyMatrix3(nm).normalize() : null)
        v.copy(world[i]).project(cam); scr[i * 2] = (v.x + 1) / 2 * w; scr[i * 2 + 1] = (1 - v.y) / 2 * h
      }
      for (let t = 0; t < n; t += 3) {
        const k = [at(t), at(t + 1), at(t + 2)]
        const xs = k.map(i => scr[i * 2]), ys = k.map(i => scr[i * 2 + 1])
        const lx = Math.min(...xs), hx = Math.max(...xs), ly = Math.min(...ys), hy = Math.max(...ys)
        if (hx < x0 || lx > x1 || hy < y0 || ly > y1) continue
        const tri = { v: k.map(i => world[i]), n: k.map(i => normal[i]) }
        if (!N) { const f = new THREE.Triangle(...tri.v).getNormal(new THREE.Vector3()); tri.n = [f, f, f] }
        tris.push(tri)
        for (let cx = Math.floor(Math.max(lx, x0) / CELL); cx <= Math.floor(Math.min(hx, x1) / CELL); cx++) {
          for (let cy = Math.floor(Math.max(ly, y0) / CELL); cy <= Math.floor(Math.min(hy, y1) / CELL); cy++) {
            const key = cx * 100003 + cy
            if (!cells.has(key)) cells.set(key, [])
            cells.get(key).push(tri)
          }
        }
      }
    })
    const hit = new THREE.Vector3(), bary = new THREE.Vector3()
    return (x, y) => {
      const list = cells.get(Math.floor(x / CELL) * 100003 + Math.floor(y / CELL)); if (!list) return null
      const ray = rayAt(x, y).ray
      let best = null, bd = Infinity
      for (const t of list) {
        if (!ray.intersectTriangle(t.v[0], t.v[1], t.v[2], false, hit)) continue
        const d = hit.distanceToSquared(ray.origin)
        if (d < bd) { bd = d; best = { t, p: hit.clone() } }
      }
      if (!best) return null
      THREE.Triangle.getBarycoord(best.p, ...best.t.v, bary)
      const nrm = new THREE.Vector3().addScaledVector(best.t.n[0], bary.x).addScaledVector(best.t.n[1], bary.y).addScaledVector(best.t.n[2], bary.z).normalize()
      if (nrm.dot(ray.direction) > 0) nrm.negate()
      return { p: best.p, n: nrm, facing: -nrm.dot(ray.direction) }
    }
  }
  const boxOf = (pts, pad) => [Math.min(...pts.map(p => p[0])) - pad, Math.min(...pts.map(p => p[1])) - pad, Math.max(...pts.map(p => p[0])) + pad, Math.max(...pts.map(p => p[1])) + pad]

  function hitOn(obj, x, y) {
    const h = rayAt(x, y).intersectObject(obj, true)[0]
    if (!h) return null
    const nrm = (h.normal || h.face.normal).clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(h.object.matrixWorld)).normalize()
    if (nrm.dot(raycaster.ray.direction) > 0) nrm.negate()
    return { p: h.point.clone(), n: nrm, facing: -nrm.dot(raycaster.ray.direction) }   // 1: square on, 0: edge on
  }

  function makePlane() {
    const cam = api.camera(), C = api.centre()
    let N
    if (api.viewName() !== 'persp') N = cam.position.clone().sub(api.target()).normalize()
    else {
      const d = cam.position.clone().sub(C).normalize()
      N = Math.asin(Math.max(-1, Math.min(1, d.y))) > 55 * Math.PI / 180 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(d.x, 0, d.z).normalize()
    }
    cam.updateMatrixWorld()
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
    const U = right.addScaledVector(N, -right.dot(N)).normalize()
    if (U.lengthSq() < 0.5) U.set(1, 0, 0)
    const V = new THREE.Vector3().crossVectors(N, U).normalize()
    return { o: C.clone(), u: U, v: V, n: N, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(N, C) }
  }
  function onPlane(P, x, y) { return rayAt(x, y).ray.intersectPlane(P.plane, new THREE.Vector3()) }
  function showGrid(P) {
    grid.matrix.makeBasis(P.u, P.n, P.v.clone().negate()).setPosition(P.o)
    grid.matrixWorldNeedsUpdate = true; grid.visible = true; api.invalidate()
  }

  // ---- pointer
  const wants = ev => api.active() && !sizing &&
    (ev.pointerType === 'touch' ? api.fingersDraw() : ev.button === 0 && !ev.altKey)

  canvas.addEventListener('pointerdown', ev => {
    if (!wants(ev)) return
    ev.preventDefault(); ev.stopImmediatePropagation()
    closeChip()
    try { canvas.setPointerCapture(ev.pointerId) } catch (_) { /* synthetic events */ }
    const xy = local(ev), on = surfaceAt(xy.x, xy.y)
    stroke = { id: ev.pointerId, pts: [], pen: ev.pointerType !== 'mouse', mode: on ? 'surface' : 'plane' }
    if (on) stroke.obj = on.obj
    else { stroke.P = ev.shiftKey && lastPlane ? lastPlane : makePlane(); lastPlane = stroke.P; showGrid(stroke.P) }
    stroke.cx = mirrorLine(stroke)
    addPoint(ev)
  }, { capture: true })

  function addPoint(ev) {
    for (const e of ev.getCoalescedEvents?.().length ? ev.getCoalescedEvents() : [ev]) {
      const xy = local(e), last = stroke.pts.at(-1)
      if (last && Math.hypot(xy.x - last.x, xy.y - last.y) < 1.5) continue
      const p = stroke.pen && e.pressure > 0 ? e.pressure : 1
      const w = stroke.mode === 'surface' ? hitOn(stroke.obj, xy.x, xy.y)?.p : onPlane(stroke.P, xy.x, xy.y)
      stroke.pts.push({ x: xy.x, y: xy.y, pressure: p, w })
    }
    preview()
  }

  function preview() {
    Object.assign(svg.style, { left: `${canvas.offsetLeft}px`, top: `${canvas.offsetTop}px`, width: `${canvas.clientWidth}px`, height: `${canvas.clientHeight}px` })
    const s = steady(stroke.pts, opt.smoothing)
    lineMain.setAttribute('points', s.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '))
    lineMain.style.strokeWidth = stroke.pts.length ? 2 : 0
    const ws = stroke.pts.filter(p => p.w), cx = stroke.cx
    const oneSide = ws.length && (ws.every(p => p.w.x > cx + 0.5) || ws.every(p => p.w.x < cx - 0.5))
    if (opt.symmetry && oneSide) {
      const cam = api.camera(), r = canvas.getBoundingClientRect()
      lineTwin.setAttribute('points', stroke.pts.filter(p => p.w).map(p => {
        const q = new THREE.Vector3(2 * cx - p.w.x, p.w.y, p.w.z).project(cam)
        return `${((q.x + 1) / 2 * r.width).toFixed(1)},${((1 - q.y) / 2 * r.height).toFixed(1)}`
      }).join(' '))
    } else lineTwin.setAttribute('points', '')
  }

  canvas.addEventListener('pointermove', ev => {
    if (sizing) { sizeMove(ev); return }
    if (!stroke && api.active() && ev.pointerType === 'pen' && ev.altKey && (ev.buttons & 2) === 2) { sizeStart(ev, true); return }
    if (!stroke || ev.pointerId !== stroke.id) return
    ev.stopImmediatePropagation()
    addPoint(ev)
  }, { capture: true })
  const end = ev => {
    if (sizing && !sizing.hover) { sizeEnd(ev.type === 'pointercancel'); return }
    if (!stroke || ev.pointerId !== stroke.id) return
    ev.stopImmediatePropagation()
    const s = stroke; stroke = null
    clearLine()
    if (ev.type === 'pointercancel') return
    finish(s)
  }
  canvas.addEventListener('pointerup', end, { capture: true })
  canvas.addEventListener('pointercancel', end, { capture: true })

  function clearLine() { lineMain.setAttribute('points', ''); lineTwin.setAttribute('points', ''); grid.visible = false; api.invalidate() }
  function cancel() { if (!stroke) return false; stroke = null; clearLine(); api.say('Stroke cancelled.'); return true }

  // ---- turning a stroke into a piece
  function finish(s) {
    const pts = steady(s.pts, opt.smoothing)
    let length = 0
    for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)
    if (pts.length < 3 || length < 8) return
    const closed = length > 60 && Math.hypot(pts[0].x - pts.at(-1).x, pts[0].y - pts.at(-1).y) <= CLOSE_PX
    if (closed && s.mode === 'plane') return formFrom(s, pts)
    if (closed) return panelFrom(s, pts)
    return tubeFrom(s, pts)
  }

  // A closed outline in space: Inflate (or the default form chosen in the options bar).
  function formFrom(s, pts) {
    const P = s.P
    let uv = pts.map(p => onPlane(P, p.x, p.y)).filter(Boolean).map(w => { const d = w.clone().sub(P.o); return [d.dot(P.u), d.dot(P.v)] })
    if (uv.length < 3) return
    uv = simplifyLoop(uv, 0.08)
    const points = uv.map(([a, b]) => [r2(a * PX_PER_CM), r2(-b * PX_PER_CM)])
    const w = Math.max(...uv.map(p => p[0])) - Math.min(...uv.map(p => p[0])), h = Math.max(...uv.map(p => p[1])) - Math.min(...uv.map(p => p[1]))
    if (Math.max(w, h) < 0.5) return
    const mode = opt.form
    const desc = {
      type: mode, source: { points, scale: PX_PER_CM, depth: defaultDepth(mode, w, h), size: [r2(w), r2(h)] },
      drawn: { o: P.o.toArray().map(r2), u: P.u.toArray(), v: P.v.toArray(), n: P.n.toArray() },
    }
    placeDrawnForm(desc)
    const xs = uv.map(([a, b]) => P.o.x + P.u.x * a + P.v.x * b)
    const made = addWithTwin(desc, s, xs, cx => mirroredDrawnForm(desc, cx))
    openChip(made, pts.at(-1))
    api.say(`${{ inflate: 'Inflated', extrude: 'Extruded', revolve: 'Revolved' }[mode]} your outline. Switch the form in the chip or Properties; double-click it to edit the outline.`)
  }

  function switchForm(id, mode) {
    const d = api.descs().find(x => x.id === id); if (!d?.drawn || d.type === mode) return
    const [w, h] = d.source.size || [10, 10]
    d.type = mode; d.source.depth = defaultDepth(mode, w, h)
    if (d.shape) delete d.shape.sculpt
    placeDrawnForm(d)
    d.name = api.rename(d.name, { inflate: 'Inflate', extrude: 'Extrude', revolve: 'Revolve' }[mode])
    api.rebuildOne(d.id); api.commit()
    if (chip?.id === id) openChip(d, null)
  }

  // X symmetry mirrors across the middle of what you drew on: the piece's centre, or the drawing
  // plane's (the selected piece, or the middle of the scene). Across the scene's centre line it's
  // a live Mirror X twin; elsewhere a mirrored copy. A piece drawn across the middle has no twin.
  function mirrorLine(s) { return s.mode === 'surface' ? new THREE.Box3().setFromObject(s.obj).getCenter(new THREE.Vector3()).x : s.P.o.x }
  function addWithTwin(desc, s, xs, twinAt) {
    if (!opt.symmetry) return api.addDrawn([desc], false)
    const cx = mirrorLine(s)
    if (Math.min(...xs) < cx - 0.5 && Math.max(...xs) > cx + 0.5) return api.addDrawn([desc], false)
    if (Math.abs(cx) < 0.5) return api.addDrawn([desc], true)
    return api.addDrawn([desc, twinAt(cx)], false)
  }

  // A closed outline on a piece: a panel on its surface.
  function panelFrom(s, pts) {
    let outline = simplifyLoop(pts.map(p => [p.x, p.y]), 1.2)
    if (outline.length > 160) outline = outline.filter((_, i) => i % Math.ceil(outline.length / 160) === 0)
    const cast = nearPart(s.obj, boxOf(outline, 24))
    // The outline filled with fine triangles (screen pixels), one cast per corner.
    const fill = loop => {
      let tris = Array.from(new THREE.ShapeGeometry(new THREE.Shape(loop.map(([x, y]) => new THREE.Vector2(x, -y))), 1).toNonIndexed().attributes.position.array)
      while (tris.length / 9 < 2500) {     // finer, so the panel follows the curve of the piece
        const next = []
        for (let i = 0; i < tris.length; i += 9) {
          const a = tris.slice(i, i + 3), b = tris.slice(i + 3, i + 6), c = tris.slice(i + 6, i + 9)
          const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0]
          const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a)
          next.push(...a, ...ab, ...ca, ...ab, ...b, ...bc, ...ca, ...bc, ...c, ...ab, ...bc, ...ca)
        }
        tris = next
      }
      const index = new Map(), xy = [], hits = [], tri = []
      for (let i = 0; i < tris.length; i += 3) {
        const x = tris[i], y = -tris[i + 1], k = `${Math.round(x * 10)},${Math.round(y * 10)}`
        let j = index.get(k)
        if (j === undefined) { j = hits.length; index.set(k, j); xy.push([x, y]); hits.push(cast(x, y)) }
        tri.push(j)
      }
      return { xy, hits, tri }
    }
    // A panel covers the part of the piece that faces you. Where the outline runs past that (off
    // the piece, or round its side, where the surface turns edge-on and a pixel is centimetres
    // deep), it is drawn in: each such point slides toward the nearest place that faces you, so
    // the rim is a clean line. Turn the view to carry a panel round the side.
    const faces = h => h && h.facing > 0.3
    let F = fill(outline)
    const good = F.xy.filter((_, j) => faces(F.hits[j]))
    if (!good.length) { api.say('That outline is off the piece: draw it over the surface.'); return }
    let moved = 0
    outline = outline.map(([x, y]) => {
      if (faces(cast(x, y))) return [x, y]
      let near = good[0], nd = Infinity
      for (const g of good) { const d = (g[0] - x) ** 2 + (g[1] - y) ** 2; if (d < nd) { nd = d; near = g } }
      let lo = 0, hi = 1
      for (let it = 0; it < 10; it++) { const t = (lo + hi) / 2; if (faces(cast(x + (near[0] - x) * t, y + (near[1] - y) * t))) hi = t; else lo = t }
      moved++
      return [x + (near[0] - x) * hi, y + (near[1] - y) * hi]
    })
    if (moved) F = fill(outline)
    const { hits, tri } = F
    const kept = []
    for (let t = 0; t < tri.length; t += 3) {
      const [a, b, c] = [tri[t], tri[t + 1], tri[t + 2]]
      if (!hits[a] || !hits[b] || !hits[c] || a === b || b === c || a === c) continue
      const nrm = new THREE.Vector3().addVectors(hits[a].n, hits[b].n).add(hits[c].n)
      const face = new THREE.Vector3().subVectors(hits[b].p, hits[a].p).cross(new THREE.Vector3().subVectors(hits[c].p, hits[a].p))
      kept.push(...(face.dot(nrm) >= 0 ? [a, b, c] : [a, c, b]))
    }
    if (kept.length < 9) { api.say('That outline is mostly off the piece: draw it over the surface.'); return }
    const thick = opt.thickness, used = [...new Set(kept)], at = new Map(used.map((j, i) => [j, i]))
    const centre = new THREE.Vector3(); for (const j of used) centre.add(hits[j].p); centre.divideScalar(used.length)
    const pos = new Float32Array(used.length * 6), n = used.length
    used.forEach((j, i) => {
      const { p, n: nrm } = hits[j]
      pos.set(p.clone().addScaledVector(nrm, thick).sub(centre).toArray(), i * 3)                // the outer face
      pos.set(p.clone().addScaledVector(nrm, 0.15).sub(centre).toArray(), (n + i) * 3)          // the inner face, just off the surface
    })
    const idx = [], edges = new Map()
    for (let t = 0; t < kept.length; t += 3) {
      const [a, b, c] = [at.get(kept[t]), at.get(kept[t + 1]), at.get(kept[t + 2])]
      idx.push(a, b, c, n + a, n + c, n + b)
      for (const [x, y] of [[a, b], [b, c], [c, a]]) {
        const k = x < y ? `${x},${y}` : `${y},${x}`
        edges.set(k, edges.has(k) ? null : [x, y])
      }
    }
    for (const e of edges.values()) if (e) { const [a, b] = e; idx.push(a, n + a, n + b, a, n + b, b) }   // the edge, all round
    const panel = (pos, idx, at) => ({ type: 'panel', mesh: { pos: b64(pos), idx: b64(new Uint32Array(idx)) }, position: at.map(r2),
      rotation: [0, 0, 0], scale: [1, 1, 1], on: s.obj.userData.id })
    const desc = panel(pos, idx, centre.toArray())
    addWithTwin(desc, s, used.map(j => hits[j].p.x), cx => {           // mirrored: x flipped, each triangle turned the other way
      const mpos = pos.slice(); for (let i = 0; i < mpos.length; i += 3) mpos[i] = -mpos[i]
      const midx = []; for (let t = 0; t < idx.length; t += 3) midx.push(idx[t], idx[t + 2], idx[t + 1])
      return panel(mpos, midx, [2 * cx - centre.x, centre.y, centre.z])
    })
    api.say('A panel on the piece. Change its finish and colour in Properties; double-click it to sculpt or add relief.')
  }

  // An open line: a tube. On a piece it floats half its width above the surface.
  function tubeFrom(s, pts) {
    const out = [], cast = s.mode === 'surface' ? nearPart(s.obj, boxOf(pts.map(p => [p.x, p.y]), 24)) : null
    for (const p of pts) {
      let w
      const r = (opt.size / 2) * (opt.pressure && s.pen ? 0.35 + 0.65 * Math.min(1, p.pressure) : 1)
      if (s.mode === 'surface') { const h = cast(p.x, p.y); if (!h) continue; w = h.p.addScaledVector(h.n, r * 0.5) }
      else w = onPlane(s.P, p.x, p.y)
      if (!w) continue
      const last = out.at(-1)
      if (last && last.w.distanceTo(w) < Math.max(0.05, r * 0.25)) continue
      out.push({ w, r })
    }
    if (out.length < 2) return
    const centre = new THREE.Vector3(); for (const p of out) centre.add(p.w); centre.divideScalar(out.length)
    const desc = { type: 'tube', tube: { pts: out.map(p => p.w.clone().sub(centre).toArray().map(r2)), r: out.map(p => r2(p.r)) },
      position: centre.toArray().map(r2), rotation: [0, 0, 0], scale: [1, 1, 1] }
    addWithTwin(desc, s, out.map(p => p.w.x), cx => ({ ...desc, position: [r2(2 * cx - centre.x), desc.position[1], desc.position[2]],
      tube: { pts: desc.tube.pts.map(([x, y, z]) => [-x, y, z]), r: desc.tube.r } }))
    api.say(`A tube ${opt.size} cm wide. Size, Smoothing and Pressure are in the options bar.`)
  }

  // ---- the chip beside a new form: Inflate · Extrude · Revolve
  function openChip(desc, at) {
    const old = chip; closeChip()
    const el = document.createElement('div')
    el.id = 'draw3dChip'; el.className = 'seg'; el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'Form')
    for (const [mode, label] of [['inflate', 'Inflate'], ['extrude', 'Extrude'], ['revolve', 'Revolve']]) {
      const b = document.createElement('button')
      b.textContent = label; b.id = `draw3d-${mode}`; b.setAttribute('aria-pressed', String(desc.type === mode))
      b.addEventListener('click', () => switchForm(desc.id, mode))
      el.appendChild(b)
    }
    const xy = at || old?.at || { x: 40, y: 40 }
    wrap.appendChild(el)
    // beside the end of the stroke; to its left when the right side has no room (the rail is there)
    const w = el.offsetWidth, h = el.offsetHeight, x = canvas.offsetLeft + xy.x, y = canvas.offsetTop + xy.y
    const left = x + 14 + w > wrap.clientWidth - 96 ? x - 14 - w : x + 14
    el.style.left = `${Math.max(8, left)}px`
    el.style.top = `${Math.max(8, Math.min(wrap.clientHeight - h - 90, y + 14))}px`
    chip = { el, id: desc.id, at: xy }
  }
  function closeChip() { chip?.el.remove(); chip = null }

  // ---- Alt + right-drag (or Alt + the pen's side button, hovering): up/down Size, diagonal Smoothing
  let sizing = null
  function sizeStart(ev, hover = false) {
    const hud = document.createElement('div'); hud.id = 'brushHud'; wrap.appendChild(hud)
    sizing = { from: [ev.clientX, ev.clientY], start: { size: opt.size, smoothing: opt.smoothing }, axis: null, hud, hover, xy: local(ev) }
    sizeShow()
  }
  function sizeMove(ev) {
    if (sizing.hover && !(ev.buttons & 2)) { sizeEnd(false); return }
    const dx = ev.clientX - sizing.from[0], dy = sizing.from[1] - ev.clientY
    if (!sizing.axis) {
      if (Math.hypot(dx, dy) < 10) return
      const a = Math.atan2(Math.abs(dy), Math.abs(dx)) * 180 / Math.PI
      sizing.axis = a >= 60 ? 'v' : 'd'     // (nothing goes sideways: level counts as diagonal)
    }
    if (sizing.axis === 'v') opt.size = r2(Math.max(0.1, Math.min(20, sizing.start.size * 2 ** (dy / 150))))
    else opt.smoothing = Math.max(0, Math.min(100, Math.round(sizing.start.smoothing + Math.sign(dy) * Math.hypot(dx, dy) / 2)))
    sizeShow()
  }
  function sizeShow() {
    const s = sizing, a = `↕ Size ${opt.size} cm`, b = `⤢ Smoothing ${opt.smoothing} %`
    s.hud.textContent = s.axis === 'v' ? a : s.axis === 'd' ? b : `${a} · ${b}`
    Object.assign(s.hud.style, { left: `${canvas.offsetLeft + s.xy.x + 16}px`, top: `${canvas.offsetTop + s.xy.y - 12}px` })
  }
  function sizeEnd(cancelled) {
    const s = sizing; if (!s) return
    if (cancelled) Object.assign(opt, s.start)
    s.hud.remove(); sizing = null; remember(); api.refreshOptions()
  }
  canvas.addEventListener('pointerdown', ev => {
    if (!api.active() || !ev.altKey || !(ev.button === 2 || (ev.buttons & 2) === 2 || ev.ctrlKey || ev.shiftKey)) return
    ev.preventDefault(); ev.stopImmediatePropagation()
    try { canvas.setPointerCapture(ev.pointerId) } catch (_) { /* fine */ }
    sizeStart(ev)
  }, { capture: true })

  // ---- the options bar (while Draw is the tool)
  function renderOptions(add) {
    const seg = add('<div class="seg" role="group" aria-label="Outlines become" title="What a closed outline drawn in space becomes"></div>')
    for (const [mode, label] of [['inflate', 'Inflate'], ['extrude', 'Extrude'], ['revolve', 'Revolve']]) {
      const b = document.createElement('button')
      b.textContent = label; b.id = `draw3d-form-${mode}`; b.setAttribute('aria-pressed', String(opt.form === mode))
      b.addEventListener('click', () => { opt.form = mode; remember(); api.refreshOptions() })
      seg.appendChild(b)
    }
    const range = (id, label, key, min, max, step, unit) => {
      const el = add(`<label class="opt" for="${id}" title="${label}">${label} <input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${opt[key]}"><span class="val">${opt[key]} ${unit}</span></label>`)
      const input = el.querySelector('input'), val = el.querySelector('.val')
      input.addEventListener('input', () => { opt[key] = Number(input.value); val.textContent = `${opt[key]} ${unit}` })
      input.addEventListener('change', () => { remember(); input.blur() })
    }
    range('draw3d-size', 'Tube', 'size', 0.1, 10, 0.1, 'cm')
    range('draw3d-thickness', 'Panel', 'thickness', 0.2, 5, 0.1, 'cm')
    range('draw3d-smoothing', 'Smoothing', 'smoothing', 0, 100, 1, '%')
    const toggle = (id, label, key, title) => add(`<button id="${id}" class="text" aria-pressed="${opt[key]}" title="${title}">${label}</button>`)
      .addEventListener('click', () => { opt[key] = !opt[key]; remember(); api.refreshOptions() })
    toggle('draw3d-pressure', 'Pressure', 'pressure', 'Tubes are thinner where the pen presses lightly')
    toggle('draw3d-symmetry', 'X symmetry', 'symmetry', 'A piece drawn to one side gets a mirrored twin (Mirror X)')
  }

  function keydown(ev) {
    if (ev.key === 'Escape' && sizing) { sizeEnd(true); return true }
    if (ev.key === 'Escape' && cancel()) return true
    if (ev.key === 'Escape' && chip) { closeChip(); return true }
    if (ev.key === 'Alt' && sizing?.hover) return true
    return false
  }
  function keyup(ev) { if (ev.key === 'Alt' && sizing?.hover) sizeEnd(false) }

  return {
    options: opt, renderOptions, keydown, keyup, switchForm,
    get drawing() { return !!stroke },
    stop() { cancel(); closeChip(); if (sizing) sizeEnd(true) },
  }
}
