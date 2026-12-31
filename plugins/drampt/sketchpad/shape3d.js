// drampt 3D shaping: the geometry behind Edit mode. No UI here.
//
// A shaped object is its base geometry, then (optionally) a cage subdivided into
// a smooth surface, then deformers, then sculpt offsets. Everything here is a pure
// function of plain data, so undo, autosave and the mirrored twin all rebuild the
// same surface.

import * as THREE from 'three'

const v3 = (a, b, c) => [a, b, c]
const add = (p, q) => [p[0] + q[0], p[1] + q[1], p[2] + q[2]]
const scale = (p, s) => [p[0] * s, p[1] * s, p[2] * s]
const lerp = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]
const avg = pts => scale(pts.reduce(add, [0, 0, 0]), 1 / pts.length)
export const edgeKey = (a, b) => a < b ? `${a}-${b}` : `${b}-${a}`

// ---- cages ---------------------------------------------------------------------------------
// A cage: { points: [[x,y,z]], faces: [[i, j, k, …]] (outward winding), creases: { "a-b": 0…1 }, level }

// Rings around Y from a profile of [radius, y], bottom to top; radius 0 is a pole.
function latheCage(profile, n = 8, creaseRings = []) {
  const points = [], rings = []
  for (const [r, y] of profile) {
    if (r === 0) { rings.push([points.length]); points.push(v3(0, y, 0)); continue }
    const ring = []
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; ring.push(points.length); points.push(v3(r * Math.cos(a), y, r * Math.sin(a))) }
    rings.push(ring)
  }
  const faces = []
  for (let k = 0; k + 1 < rings.length; k++) {
    const A = rings[k], B = rings[k + 1]
    for (let i = 0; i < n; i++) {
      const a0 = A[i % A.length], a1 = A[(i + 1) % A.length], b0 = B[i % B.length], b1 = B[(i + 1) % B.length]
      faces.push(A.length === 1 ? [a0, b0, b1] : B.length === 1 ? [a0, b0, a1] : [a0, b0, b1, a1])
    }
  }
  if (rings[0].length > 1) faces.push([...rings[0]])
  if (rings.at(-1).length > 1) faces.push([...rings.at(-1)].reverse())
  const creases = {}
  for (const k of creaseRings) { const R = rings[k]; for (let i = 0; i < R.length; i++) creases[edgeKey(R[i], R[(i + 1) % R.length])] = 1 }
  return { points, faces: faces.filter(f => new Set(f).size === f.length), creases }
}

function boxCage(s) {
  const points = []
  for (let i = 0; i < 8; i++) points.push(v3(i & 1 ? s : -s, i & 2 ? s : -s, i & 4 ? s : -s))
  const faces = [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]]
  const creases = {}
  for (const f of faces) for (let i = 0; i < 4; i++) creases[edgeKey(f[i], f[(i + 1) % 4])] = 1
  return { points, faces, creases }
}

function planeCage() {
  const points = [], faces = [], n = 4
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) points.push(v3(-50 + i * 100 / (n - 1), -50 + j * 100 / (n - 1), 0))
  for (let j = 0; j + 1 < n; j++) for (let i = 0; i + 1 < n; i++) faces.push([j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i])
  return { points, faces, creases: {} }
}

function torusCage(R = 30, r = 10, n = 8, m = 4) {
  const points = [], faces = []
  for (let s = 0; s < n; s++) {
    const a = s / n * Math.PI * 2
    for (let k = 0; k < m; k++) {
      const b = k / m * Math.PI * 2 + Math.PI / 4, rr = R + r * Math.SQRT2 * Math.cos(b)
      points.push(v3(rr * Math.cos(a), r * Math.SQRT2 * Math.sin(b), rr * Math.sin(a)))
    }
  }
  for (let s = 0; s < n; s++) for (let k = 0; k < m; k++) {
    const i = (S, K) => ((S + n) % n) * m + (K + m) % m
    faces.push([i(s, k), i(s, k + 1), i(s + 1, k + 1), i(s + 1, k)])
  }
  return { points, faces, creases: {} }
}

// Signed volume of a closed cage; negative means its faces point inwards.
function volume(points, faces) {
  let vol = 0
  for (const f of faces) for (let i = 1; i + 1 < f.length; i++) {
    const [a, b, c] = [points[f[0]], points[f[i]], points[f[i + 1]]]
    vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
  }
  return vol
}

const PRIMITIVE_SIZE = { sphere: [60, 60, 60], cylinder: [50, 70, 50], cone: [60, 70, 60], torus: [80, 20, 80], capsule: [40, 100, 40], box: [60, 60, 60], plane: [100, 100, 0] }

// The cage that replaces a primitive when its points are first edited: about the
// same size and look as the primitive.
export function cageFor(type) {
  let cage
  if (type === 'box') cage = boxCage(30)
  else if (type === 'plane') cage = planeCage()
  else if (type === 'torus') cage = torusCage()
  else if (type === 'cylinder') cage = latheCage([[25, -35], [25, 35]], 8, [0, 1])
  else if (type === 'cone') cage = latheCage([[30, -35], [0, 35]], 8, [0])
  else if (type === 'capsule') cage = latheCage([[0, -50], [20, -30], [20, 30], [0, 50]])
  else cage = latheCage([[0, -30], [30, -15], [30, 15], [0, 30]])   // sphere
  if (type !== 'plane' && volume(cage.points, cage.faces) < 0) cage.faces = cage.faces.map(f => f.slice().reverse())
  cage.level = 3
  // Scale so the smooth surface is the primitive's size (subdivision shrinks a cage).
  if (PRIMITIVE_SIZE[type] && type !== 'box' && type !== 'plane') {
    const g = subdivide(cage, 3)
    g.computeBoundingBox()
    const size = g.boundingBox.getSize(new THREE.Vector3()).toArray(), want = PRIMITIVE_SIZE[type]
    cage.points = cage.points.map(p => p.map((c, i) => c * (want[i] / (size[i] || 1))))
  }
  return cage
}

// ---- Catmull–Clark subdivision with creases ---------------------------------------------------

function step(P, F, C) {
  const edges = new Map()
  F.forEach((f, fi) => f.forEach((a, i) => {
    const b = f[(i + 1) % f.length], k = edgeKey(a, b)
    let e = edges.get(k)
    if (!e) { e = { a: Math.min(a, b), b: Math.max(a, b), faces: [] }; edges.set(k, e) }
    e.faces.push(fi)
  }))
  const facePts = F.map(f => avg(f.map(i => P[i])))
  const weight = k => (edges.get(k).faces.length < 2 ? 1 : Math.min(1, C.get(k) || 0))
  const base = P.length + facePts.length
  const edgeIndex = new Map(), edgePts = []
  for (const [k, e] of edges) {
    const mid = avg([P[e.a], P[e.b]])
    const w = weight(k)
    const smooth = e.faces.length === 2 ? avg([P[e.a], P[e.b], facePts[e.faces[0]], facePts[e.faces[1]]]) : mid
    edgeIndex.set(k, base + edgePts.length)
    edgePts.push(lerp(smooth, mid, w))
  }
  const vFaces = P.map(() => []), vEdges = P.map(() => [])
  F.forEach((f, fi) => f.forEach(v => vFaces[v].push(fi)))
  for (const [k, e] of edges) { vEdges[e.a].push(k); vEdges[e.b].push(k) }
  const moved = P.map((p, v) => {
    const es = vEdges[v], n = vFaces[v].length
    if (!es.length) return p
    let smooth = p
    if (es.length === n && n >= 3) {
      const Fa = avg(vFaces[v].map(fi => facePts[fi]))
      const Ra = avg(es.map(k => { const e = edges.get(k); return avg([P[e.a], P[e.b]]) }))
      smooth = scale(add(add(Fa, scale(Ra, 2)), scale(p, n - 3)), 1 / n)
    }
    const sharp = es.filter(k => weight(k) > 0)
    if (sharp.length < 2) return smooth
    if (sharp.length > 2) return lerp(smooth, p, Math.min(1, sharp.reduce((s, k) => s + weight(k), 0) / sharp.length))
    const [ka, kb] = sharp, other = k => { const e = edges.get(k); return e.a === v ? e.b : e.a }
    const crease = scale(add(add(scale(p, 6), P[other(ka)]), P[other(kb)]), 1 / 8)
    return lerp(smooth, crease, (weight(ka) + weight(kb)) / 2)
  })
  const faces = []
  F.forEach((f, fi) => {
    const n = f.length
    for (let i = 0; i < n; i++) {
      const v = f[i], vn = f[(i + 1) % n], vp = f[(i - 1 + n) % n]
      faces.push([v, edgeIndex.get(edgeKey(v, vn)), P.length + fi, edgeIndex.get(edgeKey(vp, v))])
    }
  })
  const creases = new Map()
  for (const [k, e] of edges) {
    const w = C.get(k) || 0
    if (w > 0) { const m = edgeIndex.get(k); creases.set(edgeKey(e.a, m), w); creases.set(edgeKey(m, e.b), w) }
  }
  return [[...moved, ...facePts, ...edgePts], faces, creases]
}

export function subdivide(cage, levels = cage.level ?? 3) {
  let P = cage.points, F = cage.faces, C = new Map(Object.entries(cage.creases || {}))
  for (let l = 0; l < levels; l++) [P, F, C] = step(P, F, C)
  const pos = []
  for (const f of F) for (let i = 1; i + 1 < f.length; i++) for (const j of [f[0], f[i], f[i + 1]]) pos.push(...P[j])
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  autoSmoothNormals(geo)
  return geo
}

// Normals for a triangle soup that stay crisp across creases: a corner averages only
// the faces within `angle` of its own (Blender's auto smooth).
export function autoSmoothNormals(geo, angle = 40) {
  const pos = geo.attributes.position.array, count = pos.length / 3
  const faceN = [], byPos = new Map()
  const key = i => `${Math.round(pos[i * 3] * 1000)},${Math.round(pos[i * 3 + 1] * 1000)},${Math.round(pos[i * 3 + 2] * 1000)}`
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  for (let t = 0; t < count / 3; t++) {
    a.fromArray(pos, t * 9); b.fromArray(pos, t * 9 + 3); c.fromArray(pos, t * 9 + 6)
    const n = c.clone().sub(b).cross(a.clone().sub(b))   // length ∝ area: bigger faces weigh more
    faceN.push(n)
    for (let k = 0; k < 3; k++) { const kk = key(t * 3 + k); (byPos.get(kk) || byPos.set(kk, []).get(kk)).push(t) }
  }
  const cos = Math.cos(angle * Math.PI / 180), normals = new Float32Array(pos.length)
  for (let i = 0; i < count; i++) {
    const own = faceN[Math.floor(i / 3)], ownN = own.clone().normalize(), sum = new THREE.Vector3()
    for (const t of byPos.get(key(i))) { const n = faceN[t]; if (n.clone().normalize().dot(ownN) >= cos) sum.add(n) }
    sum.normalize().toArray(normals, i * 3)
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
}

export function recomputeNormals(geo) {
  if (geo.index) geo.computeVertexNormals(); else autoSmoothNormals(geo)
}

// ---- cage editing operations (Points tab) ------------------------------------------------------

export function cageEdges(cage) {
  const seen = new Map()
  cage.faces.forEach(f => f.forEach((a, i) => { const b = f[(i + 1) % f.length]; const k = edgeKey(a, b); if (!seen.has(k)) seen.set(k, [Math.min(a, b), Math.max(a, b)]) }))
  return [...seen.values()]
}

// Pulls the selected faces out along their average normal, with side walls.
export function extrudeFaces(cage, faceIds, distance = 10) {
  const sel = new Set(faceIds), points = cage.points.map(p => p.slice()), faces = cage.faces.map(f => f.slice())
  const normal = [0, 0, 0]
  for (const fi of sel) {
    const f = faces[fi], p0 = points[f[0]], p1 = points[f[1]], p2 = points[f[2]]
    const u = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], w = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]]
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    const l = Math.hypot(...n) || 1; for (let i = 0; i < 3; i++) normal[i] += n[i] / l
  }
  const nl = Math.hypot(...normal) || 1
  const offset = normal.map(c => c / nl * distance)
  const copy = new Map()
  for (const fi of sel) for (const v of faces[fi]) if (!copy.has(v)) { copy.set(v, points.length); points.push(add(points[v], offset)) }
  // Boundary edges of the selection get side walls.
  const count = new Map()
  for (const fi of sel) { const f = faces[fi]; f.forEach((a, i) => { const b = f[(i + 1) % f.length]; const k = edgeKey(a, b); count.set(k, (count.get(k) || 0) + 1) }) }
  for (const fi of sel) {
    const f = faces[fi]
    f.forEach((a, i) => {
      const b = f[(i + 1) % f.length]
      if (count.get(edgeKey(a, b)) === 1) faces.push([a, b, copy.get(b), copy.get(a)])
    })
    faces[fi] = f.map(v => copy.get(v))
  }
  const creases = { ...cage.creases }
  return { ...cage, points, faces, creases }
}

// Adds an edge loop across the ring of quads that crosses edge (a, b), at t = 0.5.
export function loopCut(cage, a, b) {
  const points = cage.points.map(p => p.slice()), faces = cage.faces.map(f => f.slice())
  const mids = new Map()
  const mid = (x, y) => { const k = edgeKey(x, y); if (!mids.has(k)) { mids.set(k, points.length); points.push(lerp(points[x], points[y], 0.5)) } return mids.get(k) }
  const done = new Set()
  const walk = (x, y) => {
    for (;;) {
      const fi = faces.findIndex((f, i) => !done.has(i) && f.length === 4 && f.some((v, j) => edgeKey(v, f[(j + 1) % 4]) === edgeKey(x, y)))
      if (fi < 0) return
      done.add(fi)
      const f = faces[fi], j = f.findIndex((v, j) => edgeKey(v, f[(j + 1) % 4]) === edgeKey(x, y))
      const [p0, p1, p2, p3] = [f[j], f[(j + 1) % 4], f[(j + 2) % 4], f[(j + 3) % 4]]
      const m1 = mid(p0, p1), m2 = mid(p2, p3)
      faces[fi] = [p0, m1, m2, p3]
      faces.push([m1, p1, p2, m2])
      x = p2; y = p3
    }
  }
  walk(a, b); walk(b, a)
  if (!mids.size) return null
  const creases = {}
  for (const [k, w] of Object.entries(cage.creases || {})) {
    const [x, y] = k.split('-').map(Number), m = mids.get(k)
    if (m === undefined) creases[k] = w; else { creases[edgeKey(x, m)] = w; creases[edgeKey(m, y)] = w }
  }
  return { ...cage, points, faces, creases }
}

export function deleteFaces(cage, faceIds) {
  const drop = new Set(faceIds)
  return compact({ ...cage, faces: cage.faces.filter((_, i) => !drop.has(i)) })
}

export function mergePoints(cage, ids) {
  if (ids.length < 2) return cage
  const target = ids[0], set = new Set(ids)
  const points = cage.points.map(p => p.slice())
  points[target] = avg(ids.map(i => points[i]))
  const faces = cage.faces.map(f => f.map(v => set.has(v) ? target : v).filter((v, i, arr) => v !== arr[(i + 1) % arr.length]))
    .filter(f => f.length >= 3)
  return compact({ ...cage, points, faces })
}

// Drops points no face uses and renumbers.
function compact(cage) {
  const used = [...new Set(cage.faces.flat())].sort((x, y) => x - y), map = new Map(used.map((v, i) => [v, i]))
  const creases = {}
  for (const [k, w] of Object.entries(cage.creases || {})) {
    const [x, y] = k.split('-').map(Number)
    if (map.has(x) && map.has(y)) creases[edgeKey(map.get(x), map.get(y))] = w
  }
  return { ...cage, points: used.map(v => cage.points[v]), faces: cage.faces.map(f => f.map(v => map.get(v))), creases }
}

// ---- deformers (Deform tab) --------------------------------------------------------------------
// { type: taper|flare|bend|twist|pinch, axis: 0|1|2, amount, start, end (0–100 % along the axis), on }

const OTHER = [[1, 2], [0, 2], [0, 1]]
const BEND_TOWARD = [1, 0, 1]

export function applyDeformers(geo, list) {
  const active = (list || []).filter(d => d.on !== false)
  if (!active.length) return geo
  const pos = geo.attributes.position
  geo.computeBoundingBox()
  const box = geo.boundingBox, min = box.min.toArray(), max = box.max.toArray(), center = box.getCenter(new THREE.Vector3()).toArray()
  for (const d of active) {
    const a = d.axis, [o1, o2] = OTHER[a], lo = min[a], len = (max[a] - min[a]) || 1
    const s0 = lo + len * d.start / 100, s1 = lo + len * d.end / 100, span = (s1 - s0) || 1
    const u = v => Math.max(0, Math.min(1, (v - s0) / span))
    for (let i = 0; i < pos.count; i++) {
      const p = [pos.getX(i), pos.getY(i), pos.getZ(i)], t = u(p[a])
      if (d.type === 'taper' || d.type === 'flare' || d.type === 'pinch') {
        let s
        if (d.type === 'taper') s = 1 + (d.amount / 100 - 1) * t
        else if (d.type === 'flare') s = 1 + (d.amount / 100) * t * t
        else { const c = (s0 + s1) / 2, w = Math.abs(span) / 2 || 1; s = 1 + (d.amount / 100) * Math.exp(-(((p[a] - c) / w) ** 2) * 2) }
        p[o1] = center[o1] + (p[o1] - center[o1]) * s
        p[o2] = center[o2] + (p[o2] - center[o2]) * s
      } else if (d.type === 'twist') {
        const ang = d.amount * Math.PI / 180 * t, c = Math.cos(ang), sn = Math.sin(ang)
        const x = p[o1] - center[o1], y = p[o2] - center[o2]
        p[o1] = center[o1] + x * c - y * sn
        p[o2] = center[o2] + x * sn + y * c
      } else if (d.type === 'bend') {
        const theta = d.amount * Math.PI / 180
        if (Math.abs(theta) < 1e-4 || p[a] < s0) { pos.setXYZ(i, ...p); continue }
        const b = BEND_TOWARD[a], R = span / theta, X = p[b] - center[b]
        const along = Math.min(p[a], s1) - s0, beyond = Math.max(0, p[a] - s1), phi = theta * along / span
        p[b] = center[b] + R - (R - X) * Math.cos(phi) + beyond * Math.sin(phi)
        p[a] = s0 + (R - X) * Math.sin(phi) + beyond * Math.cos(phi)
      }
      pos.setXYZ(i, ...p)
    }
  }
  pos.needsUpdate = true
  recomputeNormals(geo)
  return geo
}

// ---- sculpt-ready mesh (Sculpt tab) ---------------------------------------------------------------

// Shared corners merged into one indexed mesh (positions only).
export function mergeByPosition(geo) {
  const src = geo.index ? geo.toNonIndexed() : geo
  const pos = src.attributes.position.array, map = new Map(), out = [], idx = []
  for (let i = 0; i < pos.length / 3; i++) {
    const k = `${Math.round(pos[i * 3] * 1000)},${Math.round(pos[i * 3 + 1] * 1000)},${Math.round(pos[i * 3 + 2] * 1000)}`
    let j = map.get(k)
    if (j === undefined) { j = out.length / 3; map.set(k, j); out.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]) }
    idx.push(j)
  }
  const tris = []
  for (let t = 0; t < idx.length; t += 3) if (idx[t] !== idx[t + 1] && idx[t + 1] !== idx[t + 2] && idx[t] !== idx[t + 2]) tris.push(idx[t], idx[t + 1], idx[t + 2])
  return { pos: out, idx: tris }   // plain arrays: callers wrap them in typed arrays
}

// Each triangle split into four (shared edge midpoints), until there are enough vertices.
export function sculptGeometry(geo, target = 30000) {
  let { pos, idx } = mergeByPosition(geo)
  for (let level = 0; pos.length / 3 < target && level < 7; level++) {
    const mids = new Map(), next = []
    const mid = (a, b) => {
      const k = a < b ? a * 4194304 + b : b * 4194304 + a
      let m = mids.get(k)
      if (m === undefined) { m = pos.length / 3; mids.set(k, m); pos.push((pos[a * 3] + pos[b * 3]) / 2, (pos[a * 3 + 1] + pos[b * 3 + 1]) / 2, (pos[a * 3 + 2] + pos[b * 3 + 2]) / 2) }
      return m
    }
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]], ab = mid(a, b), bc = mid(b, c), ca = mid(c, a)
      next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca)
    }
    idx = next
    if (idx.length / 3 > 400000) break
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  out.setIndex(idx)
  out.computeVertexNormals()
  return out
}

// Sculpt offsets travel as base64 of Int16 hundredths of a centimetre.
export function packOffsets(offsets) {
  const q = new Int16Array(offsets.length)
  for (let i = 0; i < offsets.length; i++) q[i] = Math.max(-32767, Math.min(32767, Math.round(offsets[i] * 100)))
  let s = ''; const bytes = new Uint8Array(q.buffer)
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
export function unpackOffsets(text) {
  const bin = atob(text), bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  const q = new Int16Array(bytes.buffer), out = new Float32Array(q.length)
  for (let i = 0; i < q.length; i++) out[i] = q[i] / 100
  return out
}

// ---- curves (Curves tab) and loft ------------------------------------------------------------------
// A path is { segments: [[x, y, inX, inY, outX, outY]], closed } in sheet pixels; handles relative.

export function samplePath(path, perSegment = 14) {
  const S = path.segments, n = S.length, pts = []
  const count = path.closed ? n : n - 1
  for (let i = 0; i < count; i++) {
    const a = S[i], b = S[(i + 1) % n]
    const p0 = [a[0], a[1]], p1 = [a[0] + a[4], a[1] + a[5]], p2 = [b[0] + b[2], b[1] + b[3]], p3 = [b[0], b[1]]
    const straight = !a[4] && !a[5] && !b[2] && !b[3]
    const steps = straight ? 1 : perSegment
    for (let s = 0; s < steps; s++) {
      const t = s / steps, u = 1 - t
      pts.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
        u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]])
    }
  }
  if (!path.closed) pts.push([S[n - 1][0], S[n - 1][1]])
  return pts
}

// Douglas–Peucker: a long polyline down to the points that matter (older forms kept
// only points; this turns them into a path with a sensible number of anchors).
export function simplify(points, tolerance = 3) {
  if (points.length < 4) return points
  const keep = new Uint8Array(points.length); keep[0] = keep[points.length - 1] = 1
  const stack = [[0, points.length - 1]]
  while (stack.length) {
    const [s, e] = stack.pop(); let best = -1, at = -1
    const [x1, y1] = points[s], [x2, y2] = points[e], dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1
    for (let i = s + 1; i < e; i++) { const d = Math.abs(dy * points[i][0] - dx * points[i][1] + x2 * y1 - y2 * x1) / l; if (d > best) { best = d; at = i } }
    if (best > tolerance) { keep[at] = 1; stack.push([s, at], [at, e]) }
  }
  return points.filter((_, i) => keep[i])
}

export const pathFromPoints = points => ({ closed: true, segments: simplify(points).map(([x, y]) => [x, y, 0, 0, 0, 0]) })

// Splits segment i at t and returns a new path (de Casteljau), for "click a segment to add a point".
export function splitSegment(path, i, t = 0.5) {
  const S = path.segments.map(s => s.slice()), n = S.length, a = S[i], b = S[(i + 1) % n]
  const P0 = [a[0], a[1]], P1 = [a[0] + a[4], a[1] + a[5]], P2 = [b[0] + b[2], b[1] + b[3]], P3 = [b[0], b[1]]
  const L = (p, q) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
  const A = L(P0, P1), B = L(P1, P2), C = L(P2, P3), D = L(A, B), E = L(B, C), M = L(D, E)
  a[4] = A[0] - a[0]; a[5] = A[1] - a[1]
  b[2] = C[0] - b[0]; b[3] = C[1] - b[1]
  S.splice(i + 1, 0, [M[0], M[1], D[0] - M[0], D[1] - M[1], E[0] - M[0], E[1] - M[1]])
  return { ...path, segments: S }
}

// Points evenly spaced by length around a closed outline.
function resample(points, count) {
  const pts = [...points, points[0]], lens = [0]
  for (let i = 1; i < pts.length; i++) lens.push(lens[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  const total = lens.at(-1), out = []
  for (let k = 0, j = 1; k < count; k++) {
    const d = total * k / count
    while (j < lens.length - 1 && lens[j] < d) j++
    const t = (d - lens[j - 1]) / ((lens[j] - lens[j - 1]) || 1)
    out.push([pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * t, pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * t])
  }
  return out
}

// Loft: 2–5 closed outlines (sheet px) stacked up the Y axis `gap` cm apart, a smooth
// skin between them, closed at both ends. Each outline lies flat (in X–Z).
export function loftGeometry(sections, scaleCm = 10, gap = 20) {
  const f = scaleCm / 100, M = 64
  let rings = sections.map(pts => {
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length
    let r = resample(pts, M).map(([x, y]) => [(x - cx) * f, -(y - cy) * f])
    const area = r.reduce((s, p, i) => { const q = r[(i + 1) % M]; return s + p[0] * q[1] - q[0] * p[1] }, 0)
    if (area < 0) r = r.reverse()
    return r
  })
  for (let k = 1; k < rings.length; k++) {   // line up each ring's start with the one below
    let best = 0, bestD = Infinity
    for (let s = 0; s < M; s++) {
      let d = 0; for (let i = 0; i < M; i += 4) { const p = rings[k][(i + s) % M], q = rings[k - 1][i]; d += (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 }
      if (d < bestD) { bestD = d; best = s }
    }
    rings[k] = rings[k].map((_, i) => rings[k][(i + best) % M])
  }
  const rows = [], per = 8, n = rings.length
  const cr = (p0, p1, p2, p3, t) => 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t)
  for (let k = 0; k < n - 1; k++) for (let s = 0; s < per + (k === n - 2 ? 1 : 0); s++) {
    const t = s / per, R = j => rings[Math.max(0, Math.min(n - 1, j))]
    rows.push(rings[0].map((_, i) => [cr(R(k - 1)[i][0], R(k)[i][0], R(k + 1)[i][0], R(k + 2)[i][0], t), (k + t) * gap,
      cr(R(k - 1)[i][1], R(k)[i][1], R(k + 1)[i][1], R(k + 2)[i][1], t)]))
  }
  const pos = []
  const tri = (a, b, c) => pos.push(...a, ...b, ...c)
  for (let r = 0; r + 1 < rows.length; r++) for (let i = 0; i < M; i++) {
    const a = rows[r][i], b = rows[r][(i + 1) % M], c = rows[r + 1][(i + 1) % M], d = rows[r + 1][i]
    tri(a, d, c); tri(a, c, b)
  }
  for (const [row, flip] of [[rows[0], true], [rows.at(-1), false]]) {
    const c = avg(row)
    for (let i = 0; i < M; i++) flip ? tri(c, row[i], row[(i + 1) % M]) : tri(c, row[(i + 1) % M], row[i])
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  autoSmoothNormals(geo, 60)
  return geo
}

// ---- symmetry on X, Y and Z ----------------------------------------------------------------
// The mirror images an axis set makes, each as [sx, sy, sz] (−1 flips that axis), not counting
// the original: X and Z on gives [−1, 1, 1], [1, 1, −1] and [−1, 1, −1].
export function flipsOf(sym) {
  const axes = ['x', 'y', 'z'].filter(a => sym && sym[a]), out = []
  for (let k = 1; k < 1 << axes.length; k++) {
    const f = [1, 1, 1]
    axes.forEach((a, i) => { if (k & (1 << i)) f['xyz'.indexOf(a)] = -1 })
    out.push(f)
  }
  return out
}
export const SYM_COLORS = { x: '#e5484d', y: '#3fb950', z: '#3b8cf6' }
export const SYM_TITLES = { x: 'X: left and right', y: 'Y: top and bottom', z: 'Z: front and back' }
// 3D symmetry uses upright mirrors only: X (left and right) and Z (front and back). Y (top and
// bottom) is offered just where a saved piece already has it, so it can be turned off.
export const symAxes = sym => ['x', 'y', 'z'].filter(a => a !== 'y' || sym?.y)
// The X · Z toggles, in each axis's colour (the colours of the move handles). `onChange` runs
// after a toggle. Ids are `${prefix}-sym-x` and so on.
export function symToggles(add, sym, prefix, onChange, label = 'Symmetry') {
  const g = add(`<div class="seg symseg" role="group" aria-label="${label || 'Mirror'}" title="Mirror on X (left and right) and Z (front and back)">${label ? `<span class="symlabel">${label}</span>` : ''}</div>`)
  for (const a of symAxes(sym)) {
    const b = document.createElement('button')
    b.className = 'axisbtn'; b.dataset.a = a; b.id = `${prefix}-sym-${a}`; b.textContent = a.toUpperCase(); b.title = SYM_TITLES[a]
    b.setAttribute('aria-pressed', String(!!sym[a]))
    b.addEventListener('click', () => { sym[a] = !sym[a]; onChange() })
    g.appendChild(b)
  }
  return g
}
