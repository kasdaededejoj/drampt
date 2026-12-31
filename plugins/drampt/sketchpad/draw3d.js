// drampt 3D: the Draw tool (D). Two kinds, chosen at the start of its options bar:
//
// INK (the default): lines stay lines, like a pen in space. Each stroke is a real 3D line: a tube,
// lit and shaded like any piece, with a finish and shadows (1.1.10; it was flat and unlit before),
// 3D as you draw. It lands where a 2D stroke would: under the pen, on
//   - a line it starts or ends on ("Join lines"): it takes that line's depth there. A stroke from
//     one line to another lies between them, so lines join into a drawing that holds in 3D;
//   - else the piece under the pen (drawn on its surface);
//   - else the sheet: an upright plane facing you through the selected piece or the middle of the
//     view (the view's own plane in Front, Side and Top). Shift keeps the last sheet.
// E erases (rub over lines), D draws again. Closed outlines stay lines; click lines to make a form.
//
// FORMS: draw on the 3D view and what you draw becomes a piece:
//
//   a closed outline in space    → a form: Inflate (padded), Extrude (a panel) or Revolve (spun)
//   a closed outline on a piece  → a panel that follows its surface, with a thickness
//   an open line                 → a tube (cords, piping, straps), thinner where you pressed lightly
//
// An outline can take several strokes: a stroke that starts at the open end of the last line
// carries on from it, on the same plane or piece, and when the line comes back to its start the
// lines become one form (or panel). Lines drawn apart can be joined later: select them (click
// or tap with Draw on, Shift adds) and choose Inflate, Extrude or Revolve in the chip.
//
// A stroke starts on the piece under the pen; otherwise it lands on a drawing plane through
// the selected piece (or the middle of the scene) facing you, or the view's own plane in
// Front, Back, Left, Right and Top. Shift keeps the last plane, so you can orbit and draw a
// second outline across the first. The stroke is smoothed like a 2D brush stroke (steady(),
// in screen pixels). Symmetry (X, Y, Z) gives a piece its mirror images: live reflections across
// planes through the piece drawn on (turned with it), or the selected piece, or the middle of the view.
//
// Forms keep their outline in plane coordinates (`source`, in the sheet's pixels, 10 px = 1 cm)
// plus the plane (`drawn`), so Edit → Curves reshapes them and the chip switches the form.

import * as THREE from 'three'
import { simplify, flipsOf, symToggles, symAxes, SYM_TITLES } from './shape3d.js'

export const DRAW_DEFAULTS = { kind: 'ink', form: 'inflate', section: 'round', size: 1.2, thickness: 0.6, smoothing: 50, pressure: true, sym: { x: true, y: false, z: false }, peek: true,
  ink: 1, inkSym: { x: false, y: false, z: false }, snap: true }
const KEY = 'drampt.draw3d.v1'
const CLOSE_PX = 24           // a stroke ending this near its start is an outline (or 12% of its size, if more)
const JOIN_PX = 24            // a stroke starting this near the open end of the last line carries it on (touch: 34)
const PX_PER_CM = 10          // outlines are kept in sheet pixels at this scale (source.scale 10)
const r2 = v => Math.round(v * 100) / 100

// ---- geometry --------------------------------------------------------------------------------

// A tube through 3D points with a radius per point; rounded ends. `t` = { pts: [[x,y,z]], r: [] }.
// A line's cross-section (1.1.11): round (a cord), flat (a strap or tape) or square (piping).
// Its width is the same for each; flat is about a quarter as thick as it is wide.
export const SECTION_LIST = [['round', 'Round'], ['flat', 'Flat'], ['square', 'Square']]
export const SECTION_SAY = {
  round: 'Round: a cord, a drawstring, a rolled strap.',
  flat: 'Flat: a strap, a tape, a binding. It lies flat on the sheet or the piece you draw on.',
  square: 'Square: piping, a square cord, a welt.',
}
export const FORM_SAY = {
  inflate: 'Inflate: puffed up from the outline, like a padded panel or a cushion.',
  extrude: 'Extrude: a flat panel with thickness, like a patch or a leather cut-out.',
  revolve: 'Revolve: the outline spun round its middle, like a bead, a heel or a button.',
}
// Half its width and half its thickness, for a radius r.
export const sectionHalf = (profile, r) => profile === 'flat' ? [r, Math.min(r, Math.max(0.05, 0.28 * r))] : profile === 'square' ? [0.9 * r, 0.9 * r] : [r, r]

export function tubeGeometry(t, sides = 14) {
  const pts = t.pts.map(p => new THREE.Vector3(...p))
  if (pts.length < 2) return new THREE.SphereGeometry(t.r?.[0] || 0.5, 16, 12)
  if (t.profile === 'flat' || t.profile === 'square') return profiledTube(t, pts)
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

// A flat or square line. Its flat side faces the way it was drawn: per point, the surface it was
// drawn on (t.ups); else the sheet (t.up); else the plane its points lie in most nearly. Each ring
// is a rounded rectangle (a superellipse); the ends close with a short rounded edge.
function sectionUp(t, pts) {
  if (t.up) return new THREE.Vector3(...t.up).normalize()
  const c = new THREE.Vector3(); for (const p of pts) c.add(p); c.divideScalar(pts.length)
  let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0
  for (const p of pts) { const x = p.x - c.x, y = p.y - c.y, z = p.z - c.z; xx += x * x; xy += x * y; xz += x * z; yy += y * y; yz += y * z; zz += z * z }
  const tr = xx + yy + zz || 1, v = new THREE.Vector3(0.31, 0.83, 0.47)
  for (let i = 0; i < 64; i++) {        // the direction the points spread least along
    v.set((tr - xx) * v.x - xy * v.y - xz * v.z, -xy * v.x + (tr - yy) * v.y - yz * v.z, -xz * v.x - yz * v.y + (tr - zz) * v.z)
    const l = v.length(); if (!l) return new THREE.Vector3(0, 0, 1); v.divideScalar(l)
  }
  return v
}
function profiledTube(t, pts) {
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal')
  const n = Math.max(8, Math.min(600, Math.round(curve.getLength() / 0.4)))
  const ups = t.ups?.length === pts.length ? t.ups.map(u => new THREE.Vector3(...u).normalize()) : null
  const up0 = ups ? null : sectionUp(t, pts)
  const lerp = (arr, u) => { const k = u * (arr.length - 1), i = Math.floor(k), f = k - i; return i >= arr.length - 1 ? arr.at(-1) : arr[i] * (1 - f) + arr[i + 1] * f }
  const upAt = u => { if (!ups) return up0; const k = u * (ups.length - 1), i = Math.floor(k); return i >= ups.length - 1 ? ups.at(-1) : ups[i].clone().lerp(ups[i + 1], k - i).normalize() }
  const e = t.profile === 'square' ? 8 : 6, SIDES = 24, CAP = 4
  const rings = []                       // [centre, width axis, thickness axis, half width, half thickness]
  let prevW = null
  const frame = u => {
    const T = curve.getTangentAt(u), W = new THREE.Vector3().crossVectors(T, upAt(u))
    if (W.lengthSq() < 1e-6) W.copy(prevW || new THREE.Vector3(1, 0, 0).cross(T).lengthSq() > 1e-6 ? new THREE.Vector3(1, 0, 0).cross(T) : new THREE.Vector3(0, 1, 0).cross(T))
    W.normalize(); if (prevW && W.dot(prevW) < 0) W.negate()
    prevW = W
    return [T, W, new THREE.Vector3().crossVectors(T, W).normalize()]
  }
  const body = []
  for (let i = 0; i <= n; i++) { const u = i / n, [T, W, H] = frame(u), [hx, hy] = sectionHalf(t.profile, lerp(t.r, u)); body.push([curve.getPointAt(u), W, H, hx, hy, T]) }
  const cap = (ring, dir, k) => {        // k: 1 → the body's edge, 0 → the tip
    const [c, W, H, hx, hy, T] = ring, ed = Math.min(hx, hy), a = (1 - k) * Math.PI / 2
    return [c.clone().addScaledVector(T, dir * Math.sin(a) * ed), W, H, hx - ed + ed * Math.cos(a), hy - ed + ed * Math.cos(a)]
  }
  for (let k = 0; k < CAP; k++) rings.push(cap(body[0], -1, k / CAP))
  rings.push(...body)
  for (let k = CAP - 1; k >= 0; k--) rings.push(cap(body.at(-1), 1, k / CAP))
  const pos = [], idx = [], sp = (v, p) => Math.sign(v) * Math.abs(v) ** (2 / p)
  for (const [c, W, H, hx, hy] of rings) {
    for (let s = 0; s < SIDES; s++) {
      const a = (s / SIDES) * Math.PI * 2, x = sp(Math.cos(a), e) * hx, y = sp(Math.sin(a), e) * hy
      pos.push(c.x + x * W.x + y * H.x, c.y + x * W.y + y * H.y, c.z + x * W.z + y * H.z)
    }
  }
  for (let j = 0; j < rings.length - 1; j++) {
    for (let s = 0; s < SIDES; s++) {
      const a = j * SIDES + s, b = j * SIDES + (s + 1) % SIDES, c = a + SIDES, d = b + SIDES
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

// Whether a line (screen points {x, y}) comes back to its start: its ends within CLOSE_PX, or
// 12% of its size for a big outline, and the line itself much longer than the gap.
export function comesBack(pts) {
  if (pts.length < 3) return false
  let length = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  pts.forEach((p, i) => {
    if (i) length += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y)
    x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y)
  })
  const gap = Math.hypot(pts[0].x - pts.at(-1).x, pts[0].y - pts.at(-1).y)
  return length > 60 && length > 3 * gap && gap <= Math.max(CLOSE_PX, 0.12 * Math.hypot(x1 - x0, y1 - y0))
}

const pairKey = () => Math.random().toString(36).slice(2, 8)
const clone = d => JSON.parse(JSON.stringify(d))
const b64 = buf => { const bytes = new Uint8Array(buf.buffer || buf); let t = ''; for (let i = 0; i < bytes.length; i += 0x8000) t += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(t) }

// ---- the tool --------------------------------------------------------------------------------

export function createDrawTool(api) {
  const { canvas, wrap, steady, joinLines } = api   // steady(), joinLines(): from brushes.js, passed in by app.js
  const opt = { ...DRAW_DEFAULTS }
  try { Object.assign(opt, JSON.parse(localStorage.getItem(KEY) || '{}')) } catch (_) { /* first visit */ }
  if (typeof opt.symmetry === 'boolean') { opt.sym = { x: opt.symmetry, y: false, z: false }; delete opt.symmetry }   // (saved before 1.1.6)
  opt.sym = { x: !!opt.sym?.x, y: false, z: !!opt.sym?.z }
  opt.inkSym = { x: !!opt.inkSym?.x, y: false, z: !!opt.inkSym?.z }
  if (opt.kind !== 'forms') opt.kind = 'ink'
  const ink = () => opt.kind === 'ink'
  let eraseOn = false, rub = null, inkCount = 0     // Ink: erasing (E), the rub in progress, lines drawn this visit
  const snapPx = pen => pen ? 18 : 12
  const remember = () => { try { localStorage.setItem(KEY, JSON.stringify(opt)) } catch (_) { /* storage blocked */ } }

  const raycaster = new THREE.Raycaster()
  const ndc = (x, y) => { const r = canvas.getBoundingClientRect(); return new THREE.Vector2((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1) }
  const local = ev => { const r = canvas.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top } }
  const rayAt = (x, y) => { const r = canvas.getBoundingClientRect(); raycaster.setFromCamera(ndc(x + r.left, y + r.top), api.camera()); return raycaster }

  // The live line, drawn over the canvas (and the mirrored one, dashed).
  const NS = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(NS, 'svg')
  svg.id = 'draw3dLine'
  svg.innerHTML = '<polyline class="main"/>' + '<polyline class="twin"/>'.repeat(7) + '<circle class="snap" r="0"/>'
  wrap.appendChild(svg)
  const ring = svg.lastElementChild                       // Ink: where a stroke would join a line; the eraser
  const [lineMain, ...lineTwins] = [...svg.children].slice(0, 8)
  const fitSvg = () => Object.assign(svg.style, { left: `${canvas.offsetLeft}px`, top: `${canvas.offsetTop}px`, width: `${canvas.clientWidth}px`, height: `${canvas.clientHeight}px` })
  function showRing(xy, r, kind) {
    if (!xy) { ring.setAttribute('r', '0'); return }
    fitSvg()
    ring.setAttribute('cx', xy.x.toFixed(1)); ring.setAttribute('cy', xy.y.toFixed(1)); ring.setAttribute('r', String(r))
    ring.setAttribute('class', `snap ${kind}`)
  }

  // The live line is 3D from the first point: a shaded tube that grows under the pen, on the plane
  // or the piece, with its mirror images (symmetry). It takes the stroke's place when the pen
  // lifts (a tube, a form or a panel). The flat line above shows only until it has two points.
  const liveGroup = new THREE.Group(); liveGroup.renderOrder = 4
  api.scene.add(liveGroup)
  let liveMat = null, liveRaf = 0, liveInfo = { points: 0, mirrors: 0 }
  const liveRadius = p => stroke?.ink ? (opt.ink / 2) * (opt.pressure && stroke.pen ? 0.3 + 0.7 * Math.min(1, p.pressure) : 1)
    : (opt.size / 2) * (opt.pressure && stroke?.pen ? 0.35 + 0.65 * Math.min(1, p.pressure) : 1)
  function clearLive() {
    cancelAnimationFrame(liveRaf); liveRaf = 0
    for (const m of [...liveGroup.children]) { liveGroup.remove(m) }
    liveGroup.userData.geo?.dispose(); liveGroup.userData.geo = null
    liveInfo = { points: 0, mirrors: 0 }
  }
  function buildLive() {
    liveRaf = 0
    if (!stroke) return
    const pts = [], rs = [], ns = []
    for (const p of stroke.pts) {
      if (!p.w) continue
      const r = liveRadius(p), w = p.n ? p.w.clone().addScaledVector(p.n, sectionHalf(opt.section, r)[1] * 0.5) : p.w
      const last = pts.at(-1)
      if (last && last.distanceTo(w) < Math.max(0.05, r * 0.25)) continue
      pts.push(w); rs.push(r); ns.push(p.n)
    }
    if (pts.length < 2) return
    for (let i = 1; i < pts.length - 1; i++) pts[i] = pts[i].clone().multiplyScalar(0.5).addScaledVector(pts[i - 1], 0.25).addScaledVector(pts[i + 1], 0.25)   // (a little steadier)
    const geo = tubeGeometry({ pts: pts.map(v => v.toArray()), r: rs, profile: opt.section,
      up: stroke.P?.n?.toArray(), ups: ns.every(Boolean) ? ns.map(v => v.toArray()) : undefined }, 10)
    for (const m of [...liveGroup.children]) liveGroup.remove(m)
    liveGroup.userData.geo?.dispose(); liveGroup.userData.geo = geo
    if (!liveMat) liveMat = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0 })
    liveMat.color.set(api.color?.() || '#222222')
    const main = new THREE.Mesh(geo, liveMat); main.castShadow = true
    liveGroup.add(main)
    const spec = mirrorFor(stroke, pts), mats = spec ? mirrorMats(spec) : []
    for (const M of mats) { const m = new THREE.Mesh(geo, liveMat); m.matrixAutoUpdate = false; m.matrix.copy(M); liveGroup.add(m) }
    liveInfo = { points: pts.length, mirrors: mats.length }
    lineMain.setAttribute('points', ''); for (const l of lineTwins) l.setAttribute('points', '')
    api.invalidate()
  }

  // The drawing plane's grid, shown while a stroke is on a plane.
  const grid = new THREE.GridHelper(200, 20, 0x3b8cf6, 0x9ec4fa)
  grid.material.transparent = true; grid.material.opacity = 0.35; grid.material.depthWrite = false
  grid.matrixAutoUpdate = false; grid.visible = false; grid.renderOrder = 5
  api.scene.add(grid)

  let stroke = null, lastPlane = null, chip = null
  // The open line being drawn in strokes: { mode, P (plane) or objId (piece), ids (its tubes and
  // their twins), w (its points, end to end, in the scene) }. The next stroke can carry it on.
  let chain = null
  const toScreen = w => {
    const q = w.clone().project(api.camera()), r = canvas.getBoundingClientRect()
    return { x: (q.x + 1) / 2 * r.width, y: (1 - q.y) / 2 * r.height }
  }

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

  function makePlane(C = api.centre()) {
    const cam = api.camera()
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
    if (ink()) { inkDown(ev); return }
    const xy = local(ev), link = linkAt(xy, ev.pointerType === 'mouse' ? JOIN_PX : 34)
    stroke = { id: ev.pointerId, pts: [], pen: ev.pointerType !== 'mouse' }
    if (link) {               // carrying the last line on: the same plane, or the same piece
      Object.assign(stroke, { mode: chain.mode, link: link.end })
      if (link.obj) stroke.obj = link.obj
      else { stroke.P = chain.P; showGrid(stroke.P) }
    } else {
      const on = surfaceAt(xy.x, xy.y)
      stroke.mode = on ? 'surface' : 'plane'
      if (on) { stroke.obj = on.obj; stroke.part = on.hit.object }
      else { stroke.P = ev.shiftKey && lastPlane ? lastPlane : makePlane(); lastPlane = stroke.P; showGrid(stroke.P) }
    }
    stroke.frame = symFrame(stroke)
    addPoint(ev)
  }, { capture: true })

  // Ink: a stroke starts on a line (taking its depth), else on the piece under the pen, else on
  // the sheet. With Erase on, it rubs lines out instead.
  function inkDown(ev) {
    const xy = local(ev), pen = ev.pointerType !== 'mouse'
    showRing(null)
    if (eraseOn) { rub = { id: ev.pointerId, ids: new Set(), pen, at: xy }; rubAt(xy); return }
    stroke = { id: ev.pointerId, pts: [], pen, ink: true }
    const keep = ev.shiftKey && lastPlane          // Shift keeps the last sheet: no joining, no surface
    const from = !keep && opt.snap ? api.lineAt(xy.x, xy.y, { near: snapPx(pen) }) : null
    const on = keep || from ? null : surfaceAt(xy.x, xy.y)
    if (keep) { Object.assign(stroke, { mode: 'plane', keep: true, P: lastPlane }); showGrid(stroke.P) }
    else if (from) { Object.assign(stroke, { mode: 'plane', from: from.w, P: makePlane(from.w) }); showGrid(stroke.P) }
    else if (on) Object.assign(stroke, { mode: 'surface', obj: on.obj, part: on.hit.object })
    else { stroke.mode = 'plane'; stroke.P = makePlane(); lastPlane = stroke.P; showGrid(stroke.P) }
    stroke.frame = symFrame(stroke)
    addPoint(ev)
  }

  // Ink's eraser: every ink line the pen passes over (within a few pixels, not hidden behind a
  // piece) goes, in one step when the pen lifts. Lines vanish as you rub; Esc brings them back.
  function rubAt(xy) {
    const from = rub.at, n = Math.max(1, Math.ceil(Math.hypot(xy.x - from.x, xy.y - from.y) / 4))
    for (let i = 1; i <= n; i++) {
      const x = from.x + (xy.x - from.x) * i / n, y = from.y + (xy.y - from.y) * i / n
      const h = api.lineAt(x, y, { near: rub.pen ? 14 : 9, ink: true })
      if (h && !rub.ids.has(h.id)) { rub.ids.add(h.id); const o = api.objectOf(h.id); if (o) o.visible = false; api.invalidate() }
    }
    rub.at = xy
    showRing(xy, rub.pen ? 14 : 9, 'rub')
  }
  function endRub(cancelled) {
    const r = rub; rub = null
    if (!r) return
    if (cancelled || !r.ids.size) { for (const id of r.ids) { const o = api.objectOf(id); if (o) o.visible = true } api.invalidate(); return }
    api.removePieces([...r.ids])
    api.say(`Erased ${r.ids.size === 1 ? 'a line' : `${r.ids.size} lines`}. Ctrl/Cmd+Z brings ${r.ids.size === 1 ? 'it' : 'them'} back; D draws again.`)
  }
  // While the pen hovers (no button): the ring shows where a stroke would join a line, or the eraser.
  function hover(xy, pen) {
    if (eraseOn) { showRing(xy, pen ? 14 : 9, 'rub'); return }
    const h = opt.snap ? api.lineAt(xy.x, xy.y, { near: snapPx(pen) }) : null
    showRing(h && toScreen(h.w), 7, 'join')
  }

  // Whether a stroke starting at xy carries on the last line (from its end, or back from its start).
  function linkAt(xy, near) {
    const c = chain; if (!c) return null
    const all = api.descs()
    if (!c.ids.every(id => all.some(d => d.id === id))) { chain = null; return null }   // (undone or deleted)
    let obj = null
    if (c.mode === 'surface') { obj = api.surfaces().find(o => o.userData.id === c.objId); if (!obj) return null }
    else if (Math.abs(api.camera().getWorldDirection(new THREE.Vector3()).dot(c.P.n)) < 0.25) return null   // its plane is edge on now
    const a = toScreen(c.w[0]), b = toScreen(c.w.at(-1))
    const da = Math.hypot(a.x - xy.x, a.y - xy.y), db = Math.hypot(b.x - xy.x, b.y - xy.y)
    if (Math.min(da, db) > near) return null
    return { end: db <= da ? 'end' : 'start', obj }
  }

  function addPoint(ev) {
    for (const e of ev.getCoalescedEvents?.().length ? ev.getCoalescedEvents() : [ev]) {
      const xy = local(e), last = stroke.pts.at(-1)
      if (last && Math.hypot(xy.x - last.x, xy.y - last.y) < 1.5) continue
      const p = stroke.pen && e.pressure > 0 ? e.pressure : 1
      const h = stroke.mode === 'surface' ? hitOn(stroke.obj, xy.x, xy.y) : null
      const w = stroke.mode === 'surface' ? h?.p : onPlane(stroke.P, xy.x, xy.y)
      stroke.pts.push({ x: xy.x, y: xy.y, pressure: p, w, n: h?.n })
    }
    preview()
  }

  function preview() {
    fitSvg()
    if (stroke.ink && opt.snap && !stroke.keep && stroke.pts.length > 3) {      // where it would end on a line
      const q = stroke.pts.at(-1), h = api.lineAt(q.x, q.y, { near: snapPx(stroke.pen) })
      showRing(h && toScreen(h.w), 7, 'join')
    }
    if (stroke.pts.filter(p => p.w).length >= 2) { liveRaf ||= requestAnimationFrame(buildLive); return }     // 3D from here on (Ink and Forms)
    const s = steady(stroke.pts, opt.smoothing)
    lineMain.setAttribute('points', s.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '))
    lineMain.style.strokeWidth = stroke.pts.length ? 2 : 0
    const ws = stroke.pts.filter(p => p.w).map(p => p.w), spec = ws.length ? mirrorFor(stroke, ws) : null
    const mats = spec ? mirrorMats(spec) : [], cam = api.camera(), r = canvas.getBoundingClientRect(), q = new THREE.Vector3()
    lineTwins.forEach((line, k) => line.setAttribute('points', k >= mats.length ? '' : ws.map(w => {
      q.copy(w).applyMatrix4(mats[k]).project(cam)
      return `${((q.x + 1) / 2 * r.width).toFixed(1)},${((1 - q.y) / 2 * r.height).toFixed(1)}`
    }).join(' ')))
  }

  canvas.addEventListener('pointermove', ev => {
    if (sizing) { sizeMove(ev); return }
    if (!stroke && api.active() && ev.pointerType === 'pen' && ev.altKey && (ev.buttons & 2) === 2) { sizeStart(ev, true); return }
    if (rub && ev.pointerId === rub.id) {
      ev.stopImmediatePropagation()
      for (const e of ev.getCoalescedEvents?.().length ? ev.getCoalescedEvents() : [ev]) rubAt(local(e))
      return
    }
    if (!stroke && ink() && api.active() && ev.pointerType !== 'touch' && !ev.buttons) hover(local(ev), ev.pointerType === 'pen')
    if (!stroke || ev.pointerId !== stroke.id) return
    ev.stopImmediatePropagation()
    addPoint(ev)
  }, { capture: true })
  const end = ev => {
    if (sizing && !sizing.hover) { sizeEnd(ev.type === 'pointercancel'); return }
    if (rub && ev.pointerId === rub.id) { ev.stopImmediatePropagation(); showRing(null); endRub(ev.type === 'pointercancel'); return }
    if (!stroke || ev.pointerId !== stroke.id) return
    ev.stopImmediatePropagation()
    const s = stroke; stroke = null
    clearLine()
    if (ev.type === 'pointercancel') return
    const p0 = s.pts[0]
    if (p0 && !s.pts.some(p => Math.hypot(p.x - p0.x, p.y - p0.y) > 5)) { tapped(ev); return }   // a click, not a stroke
    const before = new Set(api.descs().map(d => d.id))
    finish(s)
    // Show depth: a new form or panel (not a line, which may go on) turns the view a little and back.
    const fresh = api.descs().find(d => !before.has(d.id) && d.type !== 'tube' && d.type !== 'ink')
    if (opt.peek && fresh) {
      const o = api.objectOf(fresh.id)
      api.peek?.(o && new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()))
    }
  }
  canvas.addEventListener('pointerup', end, { capture: true })
  canvas.addEventListener('pointercancel', end, { capture: true })
  canvas.addEventListener('pointerleave', () => { if (!rub) showRing(null) })

  function clearLine() { lineMain.setAttribute('points', ''); for (const l of lineTwins) l.setAttribute('points', ''); clearLive(); showRing(null); grid.visible = false; api.invalidate() }
  function cancel() {
    if (rub) { showRing(null); endRub(true); api.say('Erasing cancelled.'); return true }
    if (!stroke) return false; stroke = null; clearLine(); api.say('Stroke cancelled.'); return true
  }

  // A click or tap with Draw on selects the piece under it (Shift adds), as the Select tool does.
  // Lines selected this way can be joined into a form, from the chip beside them.
  function tapped(ev) {
    const ids = api.clickSelect(ev), all = api.descs()
    const lines = ids.map(id => all.find(d => d.id === id)).filter(d => d?.type === 'tube' || d?.type === 'ink')
    if (lines.length && lines.length === ids.length) openLinesChip(ids, local(ev))
  }

  // ---- turning a stroke into a piece
  function finish(s) {
    const pts = steady(s.pts, opt.smoothing)
    let length = 0
    for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)
    if (pts.length < 3 || length < 8) return
    if (s.ink) { chain = null; return inkFrom(s, pts) }
    if (s.link) return carryOn(s, pts)
    chain = null
    if (comesBack(pts)) return s.mode === 'plane' ? formFrom(s, pts.map(p => onPlane(s.P, p.x, p.y)).filter(Boolean), pts.at(-1)) : panelFrom(s, pts)
    const made = tubeFrom(s, pts)
    if (made) chain = { mode: s.mode, P: s.P, objId: s.obj?.userData.id, ids: made.list.map(d => d.id), w: made.w }
  }

  // ---- Ink: a stroke kept as a line in space
  const inkR = (p, s) => (opt.ink / 2) * (opt.pressure && s.pen ? 0.3 + 0.7 * Math.min(1, p.pressure) : 1)
  // The plane through two points on lines (a stroke from one line to another), turned to face you
  // as squarely as it can; none when one point is almost straight behind the other.
  function planeBetween(A, B) {
    const cam = api.camera(); cam.updateMatrixWorld()
    const d = B.clone().sub(A).normalize(), toCam = cam.getWorldDirection(new THREE.Vector3()).negate()
    const N = toCam.addScaledVector(d, -toCam.dot(d))
    if (N.length() < 0.25) return null
    N.normalize()
    const V = new THREE.Vector3().crossVectors(N, d).normalize()
    return { o: A.clone(), u: d, v: V, n: N, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(N, A) }
  }
  function inkFrom(s, pts) {
    const q = pts.at(-1)
    let to = opt.snap && !s.keep ? api.lineAt(q.x, q.y, { near: snapPx(s.pen) }) : null
    let out, up = null
    if (s.mode === 'surface') {
      const cast = nearPart(s.obj, boxOf(pts.map(p => [p.x, p.y]), 24))
      out = pts.map(p => { const r = inkR(p, s), h = cast(p.x, p.y); return h && { w: h.p.addScaledVector(h.n, sectionHalf(opt.section, r)[1] + 0.05), r, n: h.n.clone() } }).filter(Boolean)
    } else {
      let P = s.P
      if (s.from && to && to.w.distanceTo(s.from) > 0.5) P = planeBetween(s.from, to.w) || P
      else if (!s.from && to) P = makePlane(to.w)
      const land = P => pts.map(p => { const w = onPlane(P, p.x, p.y); return w && { w, r: inkR(p, s) } }).filter(Boolean)
      out = land(P)
      if (P !== s.P && out.length < pts.length * 0.9) { P = s.P; to = null; out = land(P) }   // (that depth is behind you here)
      lastPlane = P; up = P.n
    }
    if (out.length < 2) { if (s.mode === 'surface') api.say('That line is off the piece: draw it over the surface.'); return }
    if (s.from) out[0].w.copy(s.from)
    if (to) out.at(-1).w.copy(to.w)
    const kept = [out[0]]                     // points closer than a fraction of the width add nothing
    for (const p of out.slice(1, -1)) if (p.w.distanceTo(kept.at(-1).w) >= Math.max(0.03, p.r * 0.3)) kept.push(p)
    kept.push(out.at(-1))
    const centre = new THREE.Vector3(); for (const p of kept) centre.add(p.w); centre.divideScalar(kept.length)
    const desc = { type: 'ink', tube: { pts: kept.map(p => p.w.clone().sub(centre).toArray().map(r2)), r: kept.map(p => r2(Math.max(0.02, p.r))), ...facing(kept, up) },
      position: centre.toArray().map(r2), rotation: [0, 0, 0], scale: [1, 1, 1] }
    api.addDrawn([desc], mirrorFor(s, kept.map(p => p.w)) || false, [], { select: false })
    inkCount++
    if (s.from && to) api.say('Joined between two lines: it lies at their depths.')
    else if (s.from || to) api.say(`Joined to a line, at its depth.${inkCount < 4 ? ' Turn the view (right-drag) to see it from the side.' : ''}`)
    else if (inkCount === 1) api.say('A line in space. Turn the view (right-drag) and draw from it: a stroke that starts or ends on a line joins it, at its depth.')
  }

  // A stroke that starts at the open end of the last line carries it on. When the line comes
  // back to where it started, its strokes become one form (in space) or panel (on a piece); the
  // chip beside it can keep them as lines instead, and Undo brings the lines back too.
  function carryOn(s, pts) {
    const c = chain, made = tubeFrom(s, pts)
    if (!made) return
    c.w = s.link === 'end' ? [...c.w, ...made.w] : [...made.w.slice().reverse(), ...c.w]
    c.ids.push(...made.list.map(d => d.id))
    const scr = c.w.map(toScreen)
    if (!comesBack(scr)) return
    chain = null
    const all = api.descs(), join = { ids: c.ids, lines: c.ids.map(id => all.find(d => d.id === id)).filter(Boolean).map(clone) }
    if (s.mode === 'plane') formFrom(s, c.w, scr.at(-1), join)
    else panelFrom(s, scr, join)
  }

  // The form a closed outline (points in the scene, on the plane P) makes: Inflate, or the form
  // chosen in the options bar.
  function formDesc(P, world, mode = opt.form) {
    let uv = world.map(w => { const d = w.clone().sub(P.o); return [d.dot(P.u), d.dot(P.v)] })
    if (uv.length < 3) return null
    uv = simplifyLoop(uv, 0.08)
    const points = uv.map(([a, b]) => [r2(a * PX_PER_CM), r2(-b * PX_PER_CM)])
    const w = Math.max(...uv.map(p => p[0])) - Math.min(...uv.map(p => p[0])), h = Math.max(...uv.map(p => p[1])) - Math.min(...uv.map(p => p[1]))
    if (points.length < 3 || Math.max(w, h) < 0.5) return null
    const desc = {
      type: mode, source: { points, scale: PX_PER_CM, depth: defaultDepth(mode, w, h), size: [r2(w), r2(h)] },
      drawn: { o: P.o.toArray().map(r2), u: P.u.toArray(), v: P.v.toArray(), n: P.n.toArray() },
    }
    placeDrawnForm(desc)
    return desc
  }
  const FORMED = { inflate: 'Inflated', extrude: 'Extruded', revolve: 'Revolved' }

  // A closed outline in space. `join`: the lines it was drawn as ({ ids, lines }), which it replaces.
  function formFrom(s, world, at, join = null) {
    const desc = formDesc(s.P, world); if (!desc) return
    const list = addWithTwin(desc, s, world, join?.ids)
    openChip(list, at, join?.lines)
    api.say(`${FORMED[desc.type]} your outline${join ? ` (${join.ids.length > 1 ? 'its strokes joined' : 'joined'})` : ''}. Switch the form in the chip or Properties; double-click it to edit the outline.`)
  }

  // Selected lines (tubes) joined into one outline and made a form: the plane that fits them best,
  // facing you. Lines with a mirrored copy give the form one; a live Mirror X stays live.
  function linesToForm(ids, mode = opt.form) {
    const all = api.descs(), ds = ids.map(id => all.find(d => d.id === id)).filter(d => d?.type === 'tube' || d?.type === 'ink')
    if (!ds.length) { api.say('Select lines first: click them with Draw on, Shift-click for more.'); return null }
    const paths = ds.map(d => {
      const o = api.objectOf(d.id); o.updateMatrixWorld(true)
      return d.tube.pts.map(p => new THREE.Vector3(...p).applyMatrix4(o.matrixWorld))
    })
    const loop = joinLines(paths, (a, b) => a.distanceTo(b))
    const P = planeThrough(loop)
    const desc = formDesc(P, loop, mode)
    if (!desc) { api.say('Those lines are too small or too straight to make a form.'); return null }
    const twins = ds.map(d => d.pair && all.find(x => x.pair === d.pair && x !== d && !ids.includes(x.id))).filter(Boolean)
    const replace = [...ds.map(d => d.id), ...twins.map(d => d.id)]
    const lines = replace.map(id => clone(all.find(d => d.id === id)))
    let list
    if (ds.some(d => d.mirror)) list = api.addDrawn([desc], ds.find(d => d.mirror).mirror, replace)
    else if (twins.length) {
      const one = ds.find(d => d.pair === twins[0].pair), cx = (one.position[0] + twins[0].position[0]) / 2
      const twin = mirroredDrawnForm(desc, cx)
      desc.pair = twin.pair = pairKey()
      list = api.addDrawn([desc, twin], false, replace)
    } else list = api.addDrawn([desc], false, replace)
    if (api.active()) openChip(list, toScreen(loop.at(-1)), lines)     // (from Properties with another tool: Undo brings the lines back)
    api.say(`${FORMED[mode]} ${ds.length === 1 ? 'your line' : `${ds.length} lines`} into one form. Keep lines in the chip, or Undo, brings them back.`)
    return list
  }
  // The plane through points in the scene (Newell's normal), turned to face you, its across
  // axis level with the view; or the view's own plane for a line too straight to have one.
  function planeThrough(pts) {
    const c = new THREE.Vector3(), N = new THREE.Vector3(), box = new THREE.Box3().setFromPoints(pts)
    for (const p of pts) c.add(p)
    c.divideScalar(pts.length)
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length]
      N.x += (a.y - b.y) * (a.z + b.z); N.y += (a.z - b.z) * (a.x + b.x); N.z += (a.x - b.x) * (a.y + b.y)
    })
    const cam = api.camera(); cam.updateMatrixWorld()
    const toCam = cam.isPerspectiveCamera ? cam.position.clone().sub(c) : cam.getWorldDirection(new THREE.Vector3()).negate()
    const size = box.getSize(new THREE.Vector3()).length()
    if (N.length() < 1e-3 * size * size) N.copy(toCam)
    N.normalize(); if (N.dot(toCam) < 0) N.negate()
    const U = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
    U.addScaledVector(N, -U.dot(N))
    if (U.lengthSq() < 1e-4) U.set(1, 0, 0).addScaledVector(N, -N.x)
    U.normalize()
    const V = new THREE.Vector3().crossVectors(N, U).normalize()
    const T = api.target(), o = T.clone().addScaledVector(N, -N.dot(T.clone().sub(c)))     // through the middle of the view, if it can
    return { o, u: U, v: V, n: N, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(N, c) }
  }

  // quiet: change the descriptions only (the piece panel's preview rebuilds and puts them back).
  function switchForm(id, mode, quiet = false) {
    const all = api.descs(), d = all.find(x => x.id === id); if (!d?.drawn || d.type === mode) return
    const twin = d.pair && all.find(x => x.pair === d.pair && x !== d && x.drawn)   // its mirrored copy changes with it
    for (const x of [d, twin].filter(Boolean)) {
      const [w, h] = x.source.size || [10, 10]
      x.type = mode; x.source.depth = defaultDepth(mode, w, h)
      if (x.shape) delete x.shape.sculpt
      placeDrawnForm(x)
      x.name = api.rename(x.name, { inflate: 'Inflate', extrude: 'Extrude', revolve: 'Revolve' }[mode])
      if (!quiet) api.rebuildOne(x.id)
    }
    if (quiet) return
    api.commit()
    if (chip?.id === id) openChip(chip.list, null, chip.lines)
  }

  // Symmetry mirrors across planes through the middle of what you drew on, in its own directions
  // (so a turned piece mirrors along itself), or, on a drawing plane, through the selected piece
  // or the middle of the view. Each mirror image is a live reflection of the piece (its `mirror`).
  // An axis whose mirror the piece already straddles (drawn across the middle), or lies on, adds nothing.
  function symFrame(s) {
    if (s.mode !== 'surface') return api.symFrame()
    const part = s.part || s.obj        // the part drawn on (a dress form's torso, not its stand)
    part.updateMatrixWorld(true)
    return { at: new THREE.Box3().setFromObject(part).getCenter(new THREE.Vector3()), q: part.getWorldQuaternion(new THREE.Quaternion()) }
  }
  function mirrorFor(s, pts) {
    const sym = s.ink ? opt.inkSym : opt.sym
    const axes = ['x', 'y', 'z'].filter(a => sym[a]); if (!axes.length || !pts.length) return null
    const { at, q } = s.frame || symFrame(s), qi = q.clone().invert(), v = new THREE.Vector3()
    const lo = { x: Infinity, y: Infinity, z: Infinity }, hi = { x: -Infinity, y: -Infinity, z: -Infinity }
    for (const p of pts) { v.copy(p).sub(at).applyQuaternion(qi); for (const a of axes) { lo[a] = Math.min(lo[a], v[a]); hi[a] = Math.max(hi[a], v[a]) } }
    const keep = axes.filter(a => (lo[a] >= -0.5 && hi[a] > 0.5) || (hi[a] <= 0.5 && lo[a] < -0.5))   // to one side, not across or on it
    if (!keep.length) return null
    const spec = { at: at.toArray().map(r2) }
    for (const a of keep) spec[a] = true
    if (Math.abs(Math.abs(q.w) - 1) > 1e-5) spec.frame = q.toArray().map(c => Math.round(c * 1e6) / 1e6)
    return spec
  }
  function mirrorMats(spec) {
    const F = new THREE.Matrix4().compose(new THREE.Vector3(...spec.at), spec.frame ? new THREE.Quaternion(...spec.frame) : new THREE.Quaternion(), new THREE.Vector3(1, 1, 1))
    const Fi = F.clone().invert()
    return flipsOf(spec).map(f => F.clone().multiply(new THREE.Matrix4().makeScale(...f)).multiply(Fi))
  }
  // Returns the pieces added. `pts`: the piece's points in the scene. `replace`: pieces it takes the place of (in the same step).
  function addWithTwin(desc, s, pts, replace = []) {
    return api.addDrawn([desc], mirrorFor(s, pts) || false, replace)
  }

  // A closed outline on a piece: a panel on its surface.
  function panelFrom(s, pts, join = null) {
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
    const list = addWithTwin(desc, s, used.map(j => hits[j].p), join?.ids)
    if (join) openChip(list, pts.at(-1), join.lines)
    api.say(`A panel on the piece${join ? ', from your strokes' : ''}. Change its finish and colour in Properties; double-click it to sculpt or add relief.`)
  }

  // An open line: a tube. On a piece it floats half its width above the surface.
  // The cross-section and which way the line faces (kept, so a flat line stays flat to what it
  // was drawn on, now or after its section is changed).
  function facing(list, up) {
    const f = {}
    if (opt.section && opt.section !== 'round') f.profile = opt.section
    if (list.every(p => p.n)) f.ups = list.map(p => p.n.toArray().map(r2))
    else if (up) f.up = up.toArray().map(r2)
    return f
  }
  function tubeFrom(s, pts) {
    const out = [], cast = s.mode === 'surface' ? nearPart(s.obj, boxOf(pts.map(p => [p.x, p.y]), 24)) : null
    for (const p of pts) {
      let w, n = null
      const r = (opt.size / 2) * (opt.pressure && s.pen ? 0.35 + 0.65 * Math.min(1, p.pressure) : 1)
      if (s.mode === 'surface') { const h = cast(p.x, p.y); if (!h) continue; n = h.n.clone(); w = h.p.addScaledVector(h.n, sectionHalf(opt.section, r)[1] * 0.5) }
      else w = onPlane(s.P, p.x, p.y)
      if (!w) continue
      const last = out.at(-1)
      if (last && last.w.distanceTo(w) < Math.max(0.05, r * 0.25)) continue
      out.push({ w, r, n })
    }
    if (out.length < 2) return
    const centre = new THREE.Vector3(); for (const p of out) centre.add(p.w); centre.divideScalar(out.length)
    const desc = { type: 'tube', tube: { pts: out.map(p => p.w.clone().sub(centre).toArray().map(r2)), r: out.map(p => r2(p.r)), ...facing(out, s.mode === 'surface' ? null : s.P?.n) },
      position: centre.toArray().map(r2), rotation: [0, 0, 0], scale: [1, 1, 1] }
    const list = addWithTwin(desc, s, out.map(p => p.w))
    api.say(`A tube ${opt.size} cm wide. Start the next stroke at its end to carry the line on: back at the start, it becomes a form.`)
    return { list, w: out.map(p => p.w) }
  }

  // ---- the chip beside a new form: Inflate · Extrude · Revolve (and Keep lines, when it was
  // made from lines); or beside selected lines: Make a form, Inflate · Extrude · Revolve
  const FORMS = [['inflate', 'Inflate'], ['extrude', 'Extrude'], ['revolve', 'Revolve']]
  function chipAt(label) {
    const el = document.createElement('div')
    el.id = 'draw3dChip'; el.className = 'seg'; el.setAttribute('role', 'group'); el.setAttribute('aria-label', label)
    const button = (text, id, fn, pressed) => {
      const b = document.createElement('button')
      b.textContent = text; b.id = id
      if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed))
      b.addEventListener('click', fn); el.appendChild(b)
    }
    return { el, button }
  }
  function openChip(list, at, lines = null) {
    const desc = list[0], old = chip; closeChip()
    const { el, button } = chipAt('Form')
    if (desc.drawn) for (const [mode, label] of FORMS) button(label, `draw3d-${mode}`, () => switchForm(desc.id, mode), desc.type === mode)
    if (lines) button('Keep lines', 'draw3d-keep', () => keepLines(list, lines))
    if (!el.children.length) return
    place(el, at || old?.at)
    chip = { el, id: desc.id, at: at || old?.at, list, lines }
  }
  function openLinesChip(ids, at) {
    closeChip()
    const { el, button } = chipAt('Make a form')
    el.insertAdjacentHTML('beforeend', `<span class="chiplabel">${ids.length === 1 ? 'Line' : `${ids.length} lines`} → form</span>`)
    for (const [mode, label] of FORMS) button(label, `draw3d-lines-${mode}`, () => { closeChip(); linesToForm(ids, mode) })
    place(el, at)
    chip = { el, id: null, at, lines: null }
  }
  // Back to the lines a form was made from (they replace it, in one step).
  function keepLines(list, lines) {
    closeChip()
    api.addDrawn(lines.map(clone), false, list.map(d => d.id))
    api.say('Kept as lines. Click them with Draw on (Shift-click for more) to make a form later.')
  }
  function place(el, at) {
    const xy = at || { x: 40, y: 40 }
    wrap.appendChild(el)
    // beside the end of the stroke; to its left when the right side has no room (the rail is there)
    const w = el.offsetWidth, h = el.offsetHeight, x = canvas.offsetLeft + xy.x, y = canvas.offsetTop + xy.y
    const left = x + 14 + w > wrap.clientWidth - 96 ? x - 14 - w : x + 14
    el.style.left = `${Math.max(8, left)}px`
    el.style.top = `${Math.max(8, Math.min(wrap.clientHeight - h - 90, y + 14))}px`
  }
  function closeChip() { chip?.el.remove(); chip = null }

  // ---- Alt + right-drag (or Alt + the pen's side button, hovering): up/down Size, diagonal Smoothing
  let sizing = null
  // Alt + right-drag (or Alt + the pen's side button): arrows round the pen tip (1.1.11). → ← the
  // line's width (or the tube's), ↑ ↓ Smoothing; one at a time; a sample shows the line. Esc puts back.
  function sizeStart(ev, hover = false) {
    const key = ink() ? 'ink' : 'size'
    sizing = { from: [ev.clientX, ev.clientY], key, start: { [key]: opt[key], smoothing: opt.smoothing }, axis: null, hover }
    api.arrows?.show(ev.clientX, ev.clientY, sizeLabels())
    api.arrowsNews?.('draw', api.say)
    sizeShow()
  }
  const sizeLabels = () => ({ h: `${sizing.key === 'ink' ? 'Width' : 'Tube'} ${opt[sizing.key]} cm`, v: `Smoothing ${opt.smoothing} %` })
  function sizeMove(ev) {
    if (sizing.hover && !(ev.buttons & 2)) { sizeEnd(false); return }
    const dx = ev.clientX - sizing.from[0], dy = sizing.from[1] - ev.clientY
    if (!sizing.axis) {
      if (Math.hypot(dx, dy) < 10) return
      sizing.axis = api.arrowAxis ? api.arrowAxis(dx, dy, { h: 1, v: 1 }) : Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v'
    }
    if (sizing.axis === 'h') opt[sizing.key] = r2(Math.max(0.1, Math.min(20, sizing.start[sizing.key] + (api.reach ? api.reach(dx) : dx) / 100)))     // (the same both ways, faster further out)
    else opt.smoothing = Math.max(0, Math.min(100, Math.round(sizing.start.smoothing + dy / 2)))
    sizeShow()
  }
  function sizeShow() {
    const px = Math.max(1, opt[sizing.key] * 6)
    api.arrows?.update(sizeLabels(), sizing.axis, api.sampleWave?.(px, opt.smoothing, api.color?.() || '#222'))
  }
  function sizeEnd(cancelled) {
    const s = sizing; if (!s) return
    if (cancelled) Object.assign(opt, s.start)
    api.arrows?.hide(); sizing = null; remember(); api.refreshOptions()
  }
  canvas.addEventListener('pointerdown', ev => {
    if (!api.active() || !ev.altKey || !(ev.button === 2 || (ev.buttons & 2) === 2 || ev.ctrlKey || ev.shiftKey)) return
    ev.preventDefault(); ev.stopImmediatePropagation()
    try { canvas.setPointerCapture(ev.pointerId) } catch (_) { /* fine */ }
    sizeStart(ev)
  }, { capture: true })

  // ---- the options bar (while Draw is the tool)
  function setKind(kind) { opt.kind = kind === 'forms' ? 'forms' : 'ink'; eraseOn = false; chain = null; closeChip(); showRing(null); remember(); api.refreshOptions() }
  function setErase(on) { if (!ink()) return; eraseOn = !!on; showRing(null); api.refreshOptions() }
  function renderOptions(add) {
    const kinds = add('<div class="seg" role="group" aria-label="What a line becomes" title="Ink: lines stay lines, like a pen in space. Forms: what you draw becomes a solid piece"></div>')
    for (const [kind, label, title] of [['ink', 'Ink', 'Lines stay lines, like a pen in space: turn the view and draw from them'],
      ['forms', 'Forms', 'Closed outlines become forms, open lines tubes']]) {
      const b = document.createElement('button')
      b.textContent = label; b.id = `draw3d-kind-${kind}`; b.title = title; b.setAttribute('aria-pressed', String(opt.kind === kind))
      b.addEventListener('click', () => setKind(kind))
      kinds.appendChild(b)
    }
    const range = (id, label, key, min, max, step, unit, title = label) => {
      const el = add(`<label class="opt" for="${id}" title="${title}">${label} <input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${opt[key]}"><span class="val">${opt[key]} ${unit}</span></label>`)
      const input = el.querySelector('input'), val = el.querySelector('.val')
      input.addEventListener('input', () => { opt[key] = Number(input.value); val.textContent = `${opt[key]} ${unit}` })
      input.addEventListener('change', () => { remember(); input.blur() })
    }
    const toggle = (id, label, key, title) => add(`<button id="${id}" class="text" aria-pressed="${opt[key]}" title="${title}">${label}</button>`)
      .addEventListener('click', () => { opt[key] = !opt[key]; remember(); api.refreshOptions() })
    if (ink()) {
      range('draw3d-ink', 'Width', 'ink', 0.1, 5, 0.1, 'cm', 'How wide the line is, at full pressure (Alt + right-drag on the view changes it too)')
      range('draw3d-smoothing', 'Smoothing', 'smoothing', 0, 100, 1, '%')
      toggle('draw3d-pressure', 'Pressure', 'pressure', 'Lines are thinner where the pen presses lightly')
      toggle('draw3d-snap', 'Join lines', 'snap', 'A stroke that starts or ends on a line joins it, at its depth; from one line to another, it lies between them. A ring shows where it joins')
      add(`<button id="draw3d-erase" class="text" aria-pressed="${eraseOn}" title="Rub over lines to remove them (E); D draws again">Erase</button>`)
        .addEventListener('click', () => setErase(!eraseOn))
      symToggles(add, opt.inkSym, 'draw3d', () => { remember(); api.refreshOptions() })
      return
    }
    add('<span class="optlabel" title="What a closed outline drawn in space becomes: draw it in one stroke, or in several that meet end to end">Outlines become</span>')
    const seg = add('<div class="seg" role="group" aria-label="Outlines become" title="What a closed outline drawn in space becomes"></div>')
    for (const [mode, label] of [['inflate', 'Inflate'], ['extrude', 'Extrude'], ['revolve', 'Revolve']]) {
      const b = document.createElement('button')
      b.textContent = label; b.id = `draw3d-form-${mode}`; b.setAttribute('aria-pressed', String(opt.form === mode))
      b.addEventListener('click', () => { opt.form = mode; remember(); api.refreshOptions() })
      seg.appendChild(b)
    }
    range('draw3d-size', 'Tube', 'size', 0.1, 10, 0.1, 'cm')
    range('draw3d-thickness', 'Panel', 'thickness', 0.2, 5, 0.1, 'cm')
    range('draw3d-smoothing', 'Smoothing', 'smoothing', 0, 100, 1, '%')
    toggle('draw3d-pressure', 'Pressure', 'pressure', 'Tubes are thinner where the pen presses lightly')
    symToggles(add, opt.sym, 'draw3d', () => { remember(); api.refreshOptions() })
    toggle('draw3d-peek', 'Show depth', 'peek', 'After a form or panel is made, the view turns a little and back, so you see it is 3D')
  }

  // ---- the Draw panel (Alt+Q on the Draw tool or over the view while drawing): every option, each
  // with a plain line, and what a line looks like across (round, flat, square), drawn.
  function panelRows(kit = {}) {
    const changed = () => { remember(); api.refreshOptions() }
    const rows = []
    rows.push({ type: 'seg', label: 'Draw as', keys: ['draw-kind'], help: 'Ink: lines stay lines in space, like a pen. Forms: what you draw becomes solid.',
      options: [{ value: 'ink', label: 'Ink', help: 'Ink: lines stay lines in space. Turn the view and draw from them: they join at their depth.' },
        { value: 'forms', label: 'Forms', help: 'Forms: a closed outline becomes a solid form, an open line a tube.' }],
      value: () => opt.kind, set: v => setKind(v) })
    const thumbs = kit.sectionThumbs?.() || {}
    rows.push({ type: 'cards', label: 'Cross-section', help: 'The shape you would see if you cut the line across.',
      options: SECTION_LIST.map(([v, l]) => ({ value: v, label: l, help: SECTION_SAY[v], img: thumbs[v] ? `<img src="${thumbs[v]}" alt="">` : '' })),
      value: () => opt.section || 'round', set: v => { opt.section = v; changed() } })
    const range = (label, key, min, max, step, unit, help, keys) => rows.push({ type: 'range', label, unit, min, max, step, help, keys,
      value: () => opt[key], set: v => { opt[key] = v; api.refreshOptions() }, commit: changed })
    if (ink()) range('Width', 'ink', 0.1, 5, 0.1, ' cm', 'How wide the line is at full pressure. Alt + right-drag on the view changes it too.', ['size-down', 'size-up'])
    else {
      rows.push({ type: 'seg', label: 'Outlines become', help: 'What a closed outline drawn in space becomes.',
        options: FORMS.map(([m, l]) => ({ value: m, label: l, help: FORM_SAY[m] })), value: () => opt.form, set: v => { opt.form = v; changed() } })
      range('Tube', 'size', 0.1, 10, 0.1, ' cm', 'How thick an open line\'s tube is. Alt + right-drag on the view changes it too.', ['size-down', 'size-up'])
      range('Panel', 'thickness', 0.2, 5, 0.1, ' cm', 'How thick a panel drawn on a piece is, like the fabric it stands for.')
    }
    range('Smoothing', 'smoothing', 0, 100, 1, ' %', 'Evens out the wobble of your hand. 0 keeps every wiggle.', ['smooth-down', 'smooth-up'])
    rows.push({ type: 'toggle', label: 'Pressure', keys: ['pressure'], help: `${ink() ? 'Lines' : 'Tubes'} are thinner where the pen presses lightly.`, value: () => opt.pressure, set: v => { opt.pressure = v; changed() } })
    if (ink()) rows.push({ type: 'toggle', label: 'Join lines', help: 'A stroke that starts or ends on a line joins it, at its depth. A ring shows where.', value: () => opt.snap, set: v => { opt.snap = v; changed() } })
    else rows.push({ type: 'toggle', label: 'Show depth', help: 'After a form is made, the view turns a little and back, so you see it is 3D.', value: () => opt.peek, set: v => { opt.peek = v; changed() } })
    const sym = () => ink() ? opt.inkSym : opt.sym
    rows.push({ type: 'actions', label: 'Symmetry', keys: ['sym-x', 'sym-z'], help: 'Draw one side and get its mirror image as you draw.',
      actions: symAxes(sym()).map(a => ({ label: a.toUpperCase(), cls: `xaxis ${a}`, pressed: !!sym()[a], help: `Symmetry ${SYM_TITLES[a]}.`, run: () => { sym()[a] = !sym()[a]; changed() } })) })
    if (ink()) rows.push({ type: 'toggle', label: 'Erase', keyText: 'E', help: 'Rub over lines to remove them. D draws again.', value: () => eraseOn, set: v => setErase(v) })
    return rows
  }

  // Left-hand keys (1.1.11): 1/2 width, 3/4 Smoothing, 5 Pressure, Alt+1/2/3 symmetry X/Y/Z, G Ink or
  // Forms. Returns the readout's text, or null for a key Draw has no use for.
  function adjust(action) {
    const changed = text => { remember(); api.refreshOptions(); return text }
    const key = ink() ? 'ink' : 'size', max = ink() ? 5 : 10
    if (action === 'size-down' || action === 'size-up') {
      opt[key] = Math.round(Math.max(0.1, Math.min(max, opt[key] * (action === 'size-up' ? 1.1 : 1 / 1.1) + (action === 'size-up' ? 0.05 : -0.05))) * 10) / 10
      return changed(`${ink() ? 'Width' : 'Tube'} ${opt[key]} cm`)
    }
    if (action === 'smooth-down' || action === 'smooth-up') { opt.smoothing = Math.max(0, Math.min(100, opt.smoothing + (action === 'smooth-up' ? 5 : -5))); return changed(`Smoothing ${opt.smoothing} %`) }
    if (action === 'pressure') { opt.pressure = !opt.pressure; return changed(`Pressure ${opt.pressure ? 'on' : 'off'}`) }
    if (action.startsWith('sym-')) {
      const a = action.slice(4), sym = ink() ? opt.inkSym : opt.sym
      if (a === 'y') return 'No Y symmetry in 3D: Alt+1 is X, Alt+3 is Z'
      sym[a] = !sym[a]
      return changed(`Symmetry ${a.toUpperCase()} ${sym[a] ? 'on' : 'off'}`)
    }
    if (action === 'draw-kind') { setKind(ink() ? 'forms' : 'ink'); return `Draw: ${ink() ? 'Ink' : 'Forms'}` }
    return null
  }

  function keydown(ev) {
    if (ev.key === 'Escape' && sizing) { sizeEnd(true); return true }
    if (ev.key === 'Escape' && cancel()) return true
    if (ev.key === 'Escape' && chip) { closeChip(); return true }
    if (ev.key === 'Escape') chain = null     // (the next stroke starts a new line; Esc goes on to deselect)
    const plain = !ev.metaKey && !ev.ctrlKey && !ev.altKey
    if (ink() && plain && ev.key.toLowerCase() === 'e' && !stroke) { setErase(true); api.say('Erasing: rub over lines to remove them. D draws again.'); return true }
    if (ink() && plain && ev.key.toLowerCase() === 'd' && eraseOn) { setErase(false); api.say('Drawing.'); return true }
    if (ev.key === 'Alt' && sizing?.hover) return true
    return false
  }
  function keyup(ev) { if (ev.key === 'Alt' && sizing?.hover) sizeEnd(false) }

  return {
    options: opt, renderOptions, keydown, keyup, switchForm, linesToForm, setKind, setErase, panelRows, adjust,
    get drawing() { return !!stroke || !!rub },
    get erasing() { return eraseOn },
    get sheet() { return lastPlane && { o: lastPlane.o.toArray(), n: lastPlane.n.toArray() } },   // (the sheet Shift keeps)
    get live() { return { ...liveInfo } },
    get chain() { return chain && { mode: chain.mode, ids: chain.ids.slice(), points: chain.w.length } },
    stop() { cancel(); closeChip(); chain = null; eraseOn = false; showRing(null); if (sizing) sizeEnd(true) },
  }
}
