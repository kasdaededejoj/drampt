// drampt 3D relief: raised and chased ornament (repoussé), painted like a brush.
//
// Relief is a height map painted onto an object's surface: up is raised, down is sunk.
// It shows as light and shadow (a normal map) and, with Patina, as darkened recesses
// (an oxidised-silver colour map). It never moves the surface's points, so fine work
// stays light in the browser.
//
// Where to paint without unwrapping: box mapping. Each triangle takes its texture
// coordinates from the side of the object it faces most (right, left, top, bottom,
// front, back), each side a tile of one square map. A stamp lands on every side the
// surface under it faces, so it carries across rounded edges.
//
// Heights are in cm. Layers are stored compressed (Int16, 10 µm steps, deflated) under
// a key, so undo and autosave keep only keys and the maps themselves are kept once.

import * as THREE from 'three'
import { deflateSync, inflateSync, zipSync, strToU8 } from 'three/addons/libs/fflate.module.js'

export const DETAILS = [[1024, '1024 px (light)'], [2048, '2048 px'], [4096, '4096 px (heavy)']]
const GUTTER = 8

// The six sides, as seen from outside: u runs right, v up. [axis, sign]
const SIDES = [
  { u: [2, -1], v: [1, 1] },    // right  (+x)
  { u: [2, 1], v: [1, 1] },     // left   (−x)
  { u: [0, 1], v: [2, -1] },    // top    (+y)
  { u: [0, 1], v: [2, 1] },     // bottom (−y)
  { u: [0, 1], v: [1, 1] },     // front  (+z)
  { u: [0, -1], v: [1, 1] },    // back   (−z)
]
const sideOf = (x, y, z) => {
  const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z)
  return ax >= ay && ax >= az ? (x >= 0 ? 0 : 1) : ay >= az ? (y >= 0 ? 2 : 3) : (z >= 0 ? 4 : 5)
}

// Metal relief finishes: colour, roughness and the patina colour in the recesses.
export const METALS = {
  silver: { name: 'Polished silver', color: '#d9d9d6', roughness: 0.18, patina: '#2a2724' },
  oxidised: { name: 'Oxidised silver', color: '#bdbab3', roughness: 0.32, patina: '#14110e' },
  brass: { name: 'Brass', color: '#c9a45a', roughness: 0.28, patina: '#2b2214' },
  gold: { name: 'Gold', color: '#e0b552', roughness: 0.2, patina: '#3a2a10' },
  gunmetal: { name: 'Gunmetal', color: '#5d6064', roughness: 0.35, patina: '#0c0d0f' },
}

// ---- where each side's tile sits ------------------------------------------------------
// The frame (centre and size of the object when Relief was first used) is kept, so later
// shape edits don't slide the ornament around.
export function makeFrame(geometry) {
  geometry.computeBoundingBox()
  const b = geometry.boundingBox
  const r = v => Math.round(v * 100) / 100
  return { center: b.getCenter(new THREE.Vector3()).toArray().map(r), extent: b.getSize(new THREE.Vector3()).toArray().map(v => r(Math.max(v, 1))) }
}

export function layout(frame, S) {
  const cw = Math.floor(S / 3), ch = Math.floor(S / 2)
  let k = Infinity
  for (const s of SIDES) k = Math.min(k, (cw - 2 * GUTTER) / frame.extent[s.u[0]], (ch - 2 * GUTTER) / frame.extent[s.v[0]])
  return { S, cw, ch, k, c: frame.center }
}

// A local point on a side → texel coordinates (x right, y up from the map's first row).
function toTexel(L, side, x, y, z) {
  const s = SIDES[side], p = [x, y, z]
  const du = (p[s.u[0]] - L.c[s.u[0]]) * s.u[1], dv = (p[s.v[0]] - L.c[s.v[0]]) * s.v[1]
  return [(side % 3) * L.cw + L.cw / 2 + du * L.k, Math.floor(side / 3) * L.ch + L.ch / 2 + dv * L.k]
}
const cellRect = (L, side) => {
  const x0 = (side % 3) * L.cw, y0 = Math.floor(side / 3) * L.ch
  return [x0, y0, x0 + L.cw, y0 + L.ch]
}

// The geometry with box-mapped texture coordinates (split along the side seams).
export function withBoxUV(geometry, L) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone()
  const pos = g.attributes.position.array, tris = pos.length / 9, uv = new Float32Array(tris * 6)
  for (let t = 0; t < tris; t++) {
    const o = t * 9
    const ax = pos[o + 3] - pos[o], ay = pos[o + 4] - pos[o + 1], az = pos[o + 5] - pos[o + 2]
    const bx = pos[o + 6] - pos[o], by = pos[o + 7] - pos[o + 1], bz = pos[o + 8] - pos[o + 2]
    const side = sideOf(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx)
    for (let v = 0; v < 3; v++) {
      const [tx, ty] = toTexel(L, side, pos[o + v * 3], pos[o + v * 3 + 1], pos[o + v * 3 + 2])
      uv[t * 6 + v * 2] = tx / L.S; uv[t * 6 + v * 2 + 1] = ty / L.S
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return g
}

// ---- motifs --------------------------------------------------------------------------------
// A motif is a small square height picture (0 to 1), pressed in by Stamp and Border.
const M = 128

// Box blur of a w × h array (edges clamped).
function blur(src, w, h, r) {
  if (r < 1) return src.slice()
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h), n = 2 * r + 1
  for (let y = 0; y < h; y++) {
    let s = 0
    for (let i = -r; i <= r; i++) s += src[y * w + Math.min(w - 1, Math.max(0, i))]
    for (let x = 0; x < w; x++) { tmp[y * w + x] = s / n; s += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)] }
  }
  for (let x = 0; x < w; x++) {
    let s = 0
    for (let i = -r; i <= r; i++) s += tmp[Math.min(h - 1, Math.max(0, i)) * w + x]
    for (let y = 0; y < h; y++) { out[y * w + x] = s / n; s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x] }
  }
  return out
}

// Distance (px) from each inside pixel to the nearest outside one (a two-pass chamfer).
function distanceInside(mask, size) {
  const d = new Float32Array(size * size), D = 1, Q = Math.SQRT2
  for (let i = 0; i < d.length; i++) d[i] = mask[i] > 0.5 ? 1e6 : 0
  const at = (x, y) => (x < 0 || y < 0 || x >= size || y >= size ? 0 : d[y * size + x])
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x; if (!d[i]) continue
    d[i] = Math.min(d[i], at(x - 1, y) + D, at(x, y - 1) + D, at(x - 1, y - 1) + Q, at(x + 1, y - 1) + Q)
  }
  for (let y = size - 1; y >= 0; y--) for (let x = size - 1; x >= 0; x--) {
    const i = y * size + x; if (!d[i]) continue
    d[i] = Math.min(d[i], at(x + 1, y) + D, at(x, y + 1) + D, at(x + 1, y + 1) + Q, at(x - 1, y + 1) + Q)
  }
  return d
}

// A flat white-on-black drawing → a domed height picture, like pushed metal: a rounded
// shoulder at every edge, and broad shapes (a bead, a petal) swelling to their middle.
function dome(mask, size = M) {
  const d = distanceInside(mask, size)
  let far = 0; for (const v of d) far = Math.max(far, v)
  const shoulder = size * 0.07, out = new Float32Array(size * size)
  for (let i = 0; i < out.length; i++) {
    if (!d[i]) continue
    const s = Math.min(1, d[i] / shoulder), t = d[i] / (far || 1)
    out[i] = 0.55 * Math.sqrt(s * (2 - s)) + 0.45 * Math.sqrt(t * (2 - t))   // circular profiles
  }
  const soft = blur(out, size, size, 1)
  let max = 0; for (const v of soft) max = Math.max(max, v)
  if (max > 0) for (let i = 0; i < soft.length; i++) soft[i] /= max
  return soft
}

function drawn(draw) {
  const c = document.createElement('canvas'); c.width = c.height = M
  const g = c.getContext('2d')
  g.fillStyle = '#000'; g.fillRect(0, 0, M, M)
  g.fillStyle = g.strokeStyle = '#fff'; g.lineCap = g.lineJoin = 'round'
  draw(g, M)
  const d = g.getImageData(0, 0, M, M).data, f = new Float32Array(M * M)
  for (let i = 0; i < f.length; i++) f[i] = d[i * 4] / 255
  return dome(f)
}

const BUILT_IN = {
  vine: { name: 'Scroll vine', draw: (g, s) => {
    g.lineWidth = s * 0.08
    g.beginPath()
    for (let t = 0; t <= 1; t += 0.01) { const a = t * Math.PI * 3.2, r = s * (0.06 + 0.32 * t); g.lineTo(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r) }
    g.stroke()
    for (const [x, y, a] of [[0.78, 0.3, -0.6], [0.2, 0.62, 2.4], [0.62, 0.84, 1.2]]) {
      g.save(); g.translate(x * s, y * s); g.rotate(a); g.beginPath(); g.ellipse(0, 0, s * 0.11, s * 0.045, 0, 0, Math.PI * 2); g.fill(); g.restore()
    }
  } },
  rosette: { name: 'Rosette', draw: (g, s) => {
    for (let i = 0; i < 8; i++) { g.save(); g.translate(s / 2, s / 2); g.rotate(i * Math.PI / 4); g.beginPath(); g.ellipse(0, -s * 0.25, s * 0.09, s * 0.19, 0, 0, Math.PI * 2); g.fill(); g.restore() }
    g.fillStyle = '#000'; g.beginPath(); g.arc(s / 2, s / 2, s * 0.13, 0, Math.PI * 2); g.fill()
    g.fillStyle = '#fff'; g.beginPath(); g.arc(s / 2, s / 2, s * 0.1, 0, Math.PI * 2); g.fill()
  } },
  leaf: { name: 'Leaf', draw: (g, s) => {
    g.beginPath(); g.moveTo(s * 0.5, s * 0.06)
    g.bezierCurveTo(s * 0.86, s * 0.3, s * 0.8, s * 0.72, s * 0.5, s * 0.94)
    g.bezierCurveTo(s * 0.2, s * 0.72, s * 0.14, s * 0.3, s * 0.5, s * 0.06); g.fill()
    g.strokeStyle = '#000'; g.lineWidth = s * 0.035; g.beginPath(); g.moveTo(s * 0.5, s * 0.14); g.lineTo(s * 0.5, s * 0.86); g.stroke()
  } },
  bead: { name: 'Bead', draw: (g, s) => { g.beginPath(); g.arc(s / 2, s / 2, s * 0.4, 0, Math.PI * 2); g.fill() } },
  rope: { name: 'Rope twist', draw: (g, s) => {
    for (let i = -1; i < 3; i++) { g.save(); g.translate(s * (0.1 + i * 0.32), s / 2); g.rotate(-0.75); g.beginPath(); g.ellipse(0, 0, s * 0.34, s * 0.12, 0, 0, Math.PI * 2); g.fill(); g.restore() }
  } },
  dimple: { name: 'Hammered dimple', sink: true, draw: (g, s) => {
    const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s * 0.46)
    r.addColorStop(0, '#fff'); r.addColorStop(1, '#000'); g.fillStyle = r; g.fillRect(0, 0, s, s)
  } },
}
export const MOTIFS = Object.entries(BUILT_IN).map(([id, m]) => [id, m.name])
export const motifSinks = id => !!BUILT_IN[id]?.sink

const motifCache = new Map()
// The motif's heights, softened by `softness` (0–100). `custom`: the owner's own motifs.
export function motif(id, softness, custom = []) {
  const key = `${id}|${softness}`
  if (motifCache.has(key)) return motifCache.get(key)
  let base
  if (BUILT_IN[id]) base = drawn(BUILT_IN[id].draw)
  else {
    const own = custom.find(m => m.id === id)
    base = own ? decodeMotif(own) : drawn(BUILT_IN.bead.draw)
  }
  const out = softness > 0 ? blur(base, M, M, Math.round(softness / 100 * 8)) : base
  motifCache.set(key, out)
  return out
}

// A 2D drawing (a canvas with ink on transparent) → one of the owner's motifs, stored small.
export function motifFromCanvas(canvas, name) {
  const c = document.createElement('canvas'); c.width = c.height = M
  const g = c.getContext('2d')
  const k = Math.min((M * 0.92) / canvas.width, (M * 0.92) / canvas.height)
  const w = canvas.width * k, h = canvas.height * k
  g.drawImage(canvas, (M - w) / 2, (M - h) / 2, w, h)
  const d = g.getImageData(0, 0, M, M).data, mask = new Float32Array(M * M)
  for (let i = 0; i < mask.length; i++) mask[i] = d[i * 4 + 3] / 255
  const heights = dome(mask), bytes = new Uint8Array(M * M)
  for (let i = 0; i < bytes.length; i++) bytes[i] = Math.round(heights[i] * 255)
  return { id: `m${Date.now().toString(36)}`, name, data: b64(deflateSync(bytes)) }
}
function decodeMotif(m) {
  const bytes = inflateSync(unb64(m.data)), f = new Float32Array(M * M)
  for (let i = 0; i < f.length; i++) f[i] = bytes[i] / 255
  return f
}

// A small picture of a motif (for the motif picker).
export function motifPreview(heights) {
  const c = document.createElement('canvas'); c.width = c.height = M
  const g = c.getContext('2d'), img = g.createImageData(M, M)
  for (let i = 0; i < M * M; i++) {
    const x = i % M, y = (i / M) | 0
    const dx = (heights[i + (x < M - 1 ? 1 : 0)] - heights[i - (x > 0 ? 1 : 0)]) * 6
    const dy = (heights[i + (y < M - 1 ? M : 0)] - heights[i - (y > 0 ? M : 0)]) * 6
    const light = Math.max(0, Math.min(1, 0.55 + 0.45 * (-dx - dy) * 0.7 + heights[i] * 0.25))
    const v = Math.round(60 + 180 * light)
    img.data.set([v, v, v * 0.97, 255], i * 4)
  }
  g.putImageData(img, 0, 0)
  return c.toDataURL()
}

const b64 = bytes => { let t = ''; for (let i = 0; i < bytes.length; i += 0x8000) t += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(t) }
const unb64 = text => { const bin = atob(text), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out }

// ---- layer storage -----------------------------------------------------------------------
const store = new Map()     // key → deflated Int16 heights
const decoded = new Map()   // key → Float32Array (a few, most recent last)
let keyCounter = 1

export function saveLayer(heights) {
  const q = new Int16Array(heights.length)
  for (let i = 0; i < q.length; i++) q[i] = Math.max(-32767, Math.min(32767, Math.round(heights[i] * 1000)))
  const key = `rl${Date.now().toString(36)}${(keyCounter++).toString(36)}`
  store.set(key, deflateSync(new Uint8Array(q.buffer), { level: 1 }))
  remember(key, heights)
  return key
}
function remember(key, heights) {
  decoded.delete(key); decoded.set(key, heights)
  while (decoded.size > 6) decoded.delete(decoded.keys().next().value)
}
// The heights stored under `key`, at S × S (resampled if stored at another size); null if unknown.
export function loadLayer(key, S) {
  let h = decoded.get(key)
  if (!h) {
    const bytes = store.get(key); if (!bytes) return null
    const raw = inflateSync(bytes), q = new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2)
    h = new Float32Array(q.length); for (let i = 0; i < q.length; i++) h[i] = q[i] / 1000
    remember(key, h)
  }
  const from = Math.round(Math.sqrt(h.length))
  return from === S ? h : resample(h, from, S)
}
function resample(src, from, to) {
  const out = new Float32Array(to * to), k = from / to
  for (let y = 0; y < to; y++) for (let x = 0; x < to; x++) out[y * to + x] = src[Math.min(from - 1, Math.floor(y * k)) * from + Math.min(from - 1, Math.floor(x * k))]
  return out
}
// Forget layers nothing refers to any more (not the scene, not undo or redo).
export function keepOnly(keys) { for (const k of [...store.keys()]) if (!keys.has(k)) { store.delete(k); decoded.delete(k) } }
export const referencedKeys = text => new Set(text.match(/rl[a-z0-9]{6,}/g) || [])

// Autosave keeps the maps in the browser's IndexedDB (localStorage is too small for them).
function idb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('drampt-relief', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('layers')
    req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error)
  })
}
const persisted = new Set()
export async function persist(keys) {
  try {
    const db = await idb(), tx = db.transaction('layers', 'readwrite'), os = tx.objectStore('layers')
    for (const k of keys) if (!persisted.has(k) && store.has(k)) { os.put(store.get(k), k); persisted.add(k) }
    for (const k of [...persisted]) if (!keys.has(k)) { os.delete(k); persisted.delete(k) }
    await new Promise(r => { tx.oncomplete = r; tx.onerror = r })
    db.close()
  } catch (_) { /* no IndexedDB here (a private window, or the test page): relief lasts until reload */ }
}
export async function restorePersisted(keys) {
  try {
    const db = await idb(), os = db.transaction('layers').objectStore('layers')
    await Promise.all([...keys].map(k => new Promise(r => {
      const req = os.get(k)
      req.onsuccess = () => { if (req.result) { store.set(k, req.result); persisted.add(k) } r() }
      req.onerror = r
    })))
    db.close()
  } catch (_) { /* nothing kept */ }
}
export const has = key => store.has(key)

// ---- surfaces: an object's composite heights and its two maps -------------------------
// relief = { size, frame, layers: [{ id, name, data, opacity, visible, sunk }], active, patina }
export function createReliefManager(renderer) {
  const surfaces = new Map()   // object id → surface

  function signature(desc) {
    const r = desc.relief
    return JSON.stringify([r.size, r.frame, r.patina, desc.material.color, desc.material.finish,
      r.layers.map(l => [l.data, l.opacity, l.visible, l.sunk])])
  }

  // The surface for an object, brought up to date with its description.
  function sync(desc) {
    const r = desc.relief, S = r.size
    let s = surfaces.get(desc.id)
    if (s && s.sig === signature(desc) && !s.missing) return s   // (missing: maps still loading from autosave)
    if (!s || s.S !== S) {
      s?.nTex.dispose(); s?.cTex.dispose()
      const nData = new Uint8Array(S * S * 4), cData = new Uint8Array(S * S * 4)
      const nTex = new THREE.DataTexture(nData, S, S), cTex = new THREE.DataTexture(cData, S, S)
      for (const t of [nTex, cTex]) {
        t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter
        t.anisotropy = renderer?.capabilities.getMaxAnisotropy?.() || 1
      }
      cTex.colorSpace = THREE.SRGBColorSpace
      s = { id: desc.id, S, nData, cData, nTex, cTex, comp: new Float32Array(S * S) }
      surfaces.set(desc.id, s)
    }
    s.L = layout(r.frame, S)
    s.heights = r.layers.map(l => (l.data ? loadLayer(l.data, S) : null))
    s.missing = r.layers.some((l, i) => l.data && !s.heights[i])
    s.layers = r.layers
    const metal = METALS[desc.material.finish]
    s.base = new THREE.Color(desc.material.color)                // (three keeps colours linear)
    s.patinaColor = new THREE.Color(metal?.patina || '#1d1a17')
    s.patina = (r.patina ?? 60) / 100
    s.blurR = Math.max(2, Math.round(0.5 * s.L.k))
    refresh(s, 0, 0, S, S)
    s.nTex.needsUpdate = s.cTex.needsUpdate = true
    s.sig = signature(desc)
    return s
  }

  // Recomputes the composite, normals and colours inside a rectangle of texels.
  function refresh(s, x0, y0, x1, y1) {
    const S = s.S, R = s.blurR, k = s.L.k
    const cx0 = Math.max(0, x0 - R - 2), cy0 = Math.max(0, y0 - R - 2), cx1 = Math.min(S, x1 + R + 2), cy1 = Math.min(S, y1 + R + 2)
    const live = s.layers.map((l, i) => l.visible !== false && s.heights[i] ? [s.heights[i], (l.opacity ?? 100) / 100 * (l.sunk ? -1 : 1)] : null).filter(Boolean)
    for (let y = cy0; y < cy1; y++) for (let x = cx0; x < cx1; x++) {
      const i = y * S + x; let h = 0
      for (const [arr, w] of live) h += arr[i] * w
      s.comp[i] = h
    }
    const w = x1 - x0, h = y1 - y0
    const avg = blurRect(s.comp, S, x0, y0, w, h, R)
    const base = s.base, pc = s.patinaColor, patina = s.patina
    const toSRGB = v => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055))
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = y * S + x, c = s.comp
      const sx = (c[y * S + Math.min(S - 1, x + 1)] - c[y * S + Math.max(0, x - 1)]) * k / 2
      const sy = (c[Math.min(S - 1, y + 1) * S + x] - c[Math.max(0, y - 1) * S + x]) * k / 2
      const len = Math.hypot(sx, sy, 1)
      s.nData[i * 4] = Math.round((-sx / len * 0.5 + 0.5) * 255)
      s.nData[i * 4 + 1] = Math.round((-sy / len * 0.5 + 0.5) * 255)
      s.nData[i * 4 + 2] = Math.round((1 / len * 0.5 + 0.5) * 255)
      s.nData[i * 4 + 3] = 255
      // Patina: darker where the surface sits below its surroundings (and in sunk ground).
      const cav = Math.min(1, Math.max(0, (avg[(y - y0) * w + (x - x0)] - c[i]) / 0.12) + Math.max(0, -c[i] / 0.6))
      const t = Math.min(1, patina * cav)
      s.cData[i * 4] = toSRGB(base.r + (pc.r - base.r) * t)
      s.cData[i * 4 + 1] = toSRGB(base.g + (pc.g - base.g) * t)
      s.cData[i * 4 + 2] = toSRGB(base.b + (pc.b - base.b) * t)
      s.cData[i * 4 + 3] = 255
    }
  }

  // Sends a changed rectangle to the GPU (the whole map when the stroke ends, for mipmaps).
  function upload(s, rect) {
    if (!rect || !renderer) { s.nTex.needsUpdate = s.cTex.needsUpdate = true; return }
    const [x0, y0, x1, y1] = rect
    const region = new THREE.Box2(new THREE.Vector2(x0, y0), new THREE.Vector2(x1, y1)), at = new THREE.Vector2(x0, y0)
    for (const t of [s.nTex, s.cTex]) renderer.copyTextureToTexture(t, t, region, at)
  }

  // Puts the relief on a freshly built mesh: box UVs, normal map and colour map.
  function apply(mesh, desc) {
    const s = sync(desc)
    mesh.geometry = withBoxUV(mesh.geometry, s.L)
    const mat = mesh.material, metal = METALS[desc.material.finish]
    mat.normalMap = s.nTex; mat.normalScale = new THREE.Vector2(1, 1)
    mat.map = s.cTex; mat.color = new THREE.Color('#ffffff')
    if (metal) { mat.metalness = 1; mat.roughness = metal.roughness; mat.sheen = 0 }
    mat.needsUpdate = true
    return s
  }

  // ---- painting ---------------------------------------------------------------------------
  // A stroke paints into a copy of the active layer; `end` stores it under a new key.
  function beginStroke(desc) {
    const s = sync(desc), r = desc.relief, i = r.active
    const src = s.heights[i]
    s.heights[i] = src ? src.slice() : new Float32Array(s.S * s.S)
    return { s, i, dirty: null }
  }

  // One stamp at a local surface point. b: { kind, motif (heights), radius (cm), amount (cm),
  //   dir (the stroke's direction, [x, y, z]) or fixedAngle (radians), flip (mirrored), sink, strength }
  function stamp(st, point, normal, b) {
    const s = st.s, L = s.L, hs = s.heights[st.i]
    const n = normal, main = sideOf(n.x, n.y, n.z)
    const mag = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)], len = Math.hypot(n.x, n.y, n.z) || 1
    for (let side = 0; side < 6; side++) {
      const axis = side >> 1, sign = side % 2 ? -1 : 1
      if (side !== main && !(mag[axis] / len > 0.35 && Math.sign([n.x, n.y, n.z][axis]) === sign)) continue
      const [tx, ty] = toTexel(L, side, point.x, point.y, point.z)
      const dirU = b.dir ? b.dir[SIDES[side].u[0]] * SIDES[side].u[1] : 1, dirV = b.dir ? b.dir[SIDES[side].v[0]] * SIDES[side].v[1] : 0
      const angle = b.fixedAngle ?? Math.atan2(dirV, dirU)
      paint(hs, L, side, tx, ty, b.radius * L.k, angle, b, st)
    }
  }

  function paint(hs, L, side, cx, cy, rT, angle, b, st) {
    const S = L.S, [qx0, qy0, qx1, qy1] = cellRect(L, side)
    const reach = Math.ceil(rT * 1.42) + 1
    const x0 = Math.max(qx0, Math.floor(cx - reach)), x1 = Math.min(qx1, Math.ceil(cx + reach))
    const y0 = Math.max(qy0, Math.floor(cy - reach)), y1 = Math.min(qy1, Math.ceil(cy + reach))
    if (x1 <= x0 || y1 <= y0) return
    const cos = Math.cos(-angle), sin = Math.sin(-angle), amt = b.amount
    const sample = (mx, my) => {   // the motif at (mx, my) in −1…1, bilinear
      const fx = (mx * 0.5 + 0.5) * (M - 1), fy = (my * 0.5 + 0.5) * (M - 1)
      if (fx < 0 || fy < 0 || fx > M - 1 || fy > M - 1) return 0
      const ix = Math.min(M - 2, fx | 0), iy = Math.min(M - 2, fy | 0), ax = fx - ix, ay = fy - iy, m = b.motif
      return (m[iy * M + ix] * (1 - ax) + m[iy * M + ix + 1] * ax) * (1 - ay) + (m[(iy + 1) * M + ix] * (1 - ax) + m[(iy + 1) * M + ix + 1] * ax) * ay
    }
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const dx = (x + 0.5 - cx) / rT, dy = (y + 0.5 - cy) / rT
      const d2 = dx * dx + dy * dy
      const i = y * S + x
      if (b.kind === 'stamp') {
        let mx = dx * cos - dy * sin, my = dx * sin + dy * cos
        if (b.flip) my = -my     // a mirrored stamp: its angle is already turned, so flip across the stroke
        const a = sample(mx, -my); if (a <= 0) continue
        hs[i] = b.sink ? Math.min(hs[i], -a * amt) : Math.max(hs[i], a * amt)
        continue
      }
      if (d2 >= 1) continue
      const w = (1 - d2) * (1 - d2)
      if (b.kind === 'groove') hs[i] = Math.min(hs[i], -amt * (1 - Math.sqrt(d2)))          // a V-cut
      else if (b.kind === 'swell') hs[i] += amt * w * 0.12 * (b.sink ? -1 : 1)              // emboss / deboss
      else if (b.kind === 'erase') hs[i] *= 1 - Math.min(1, b.strength * w * 0.5)
      else if (b.kind === 'smooth') {
        const l = hs[y * S + Math.max(x - 1, 0)], r = hs[y * S + Math.min(x + 1, S - 1)]
        const u = hs[Math.max(y - 1, 0) * S + x], dn = hs[Math.min(y + 1, S - 1) * S + x]
        hs[i] += ((l + r + u + dn) / 4 - hs[i]) * Math.min(1, b.strength * w)
      }
    }
    if (b.kind === 'ground') {   // matting: small punched dimples scattered over the disc, on the ground only (not on raised work)
      const dimple = Math.max(1.2, rT * 0.07), count = Math.round((rT * rT) / (dimple * dimple * 3) * b.strength)
      for (let k = 0; k < count; k++) {
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * rT * 0.95
        const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r
        for (let y = Math.max(y0, Math.floor(py - dimple)); y < Math.min(y1, Math.ceil(py + dimple)); y++) {
          for (let x = Math.max(x0, Math.floor(px - dimple)); x < Math.min(x1, Math.ceil(px + dimple)); x++) {
            const q = ((x + 0.5 - px) ** 2 + (y + 0.5 - py) ** 2) / (dimple * dimple)
            if (q < 1 && hs[y * S + x] <= amt * 0.1) hs[y * S + x] = Math.min(hs[y * S + x], -amt * 0.35 * (1 - q))
          }
        }
      }
    }
    st.dirty = st.dirty ? [Math.min(st.dirty[0], x0), Math.min(st.dirty[1], y0), Math.max(st.dirty[2], x1), Math.max(st.dirty[3], y1)] : [x0, y0, x1, y1]
  }

  // Shows what the stroke has painted so far.
  function show(st) {
    if (!st.dirty) return
    const [x0, y0, x1, y1] = st.dirty
    refresh(st.s, x0, y0, x1, y1)
    upload(st.s, st.dirty)
    st.all = st.all ? [Math.min(st.all[0], x0), Math.min(st.all[1], y0), Math.max(st.all[2], x1), Math.max(st.all[3], y1)] : st.dirty
    st.dirty = null
  }

  // Ends a stroke: the layer is stored under a new key (what undo and autosave keep).
  function endStroke(st, desc) {
    show(st)
    upload(st.s, null)
    const layer = desc.relief.layers[st.i]
    layer.data = saveLayer(st.s.heights[st.i])
    st.s.sig = signature(desc)
    return !!st.all
  }

  // Tiles a motif over every side of the active layer (Wrap pattern), rows offset like brickwork.
  function wrap(desc, b, gapFactor) {
    const st = beginStroke(desc), L = st.s.L, step = b.radius * 2 * gapFactor * L.k
    for (let side = 0; side < 6; side++) {
      const [qx0, qy0, qx1, qy1] = cellRect(L, side)
      let row = 0
      for (let y = qy0 + step / 2; y < qy1; y += step * 0.87, row++) {
        for (let x = qx0 + step / 2 + (row % 2 ? step / 2 : 0); x < qx1; x += step) paint(st.s.heights[st.i], L, side, x, y, b.radius * L.k, 0, b, st)
      }
    }
    endStroke(st, desc)
    return st
  }

  // Clears one layer (or resizes every layer to a new detail).
  function clearLayer(desc, i) { desc.relief.layers[i].data = null }

  // For export: the maps as canvases (OBJ's image files, USDZ) and a flat copy of the colour.
  function canvasOf(tex) {
    const { data, width, height } = tex.image
    const c = document.createElement('canvas'); c.width = width; c.height = height
    const img = new ImageData(width, height)
    for (let y = 0; y < height; y++) img.data.set(data.subarray(y * width * 4, (y + 1) * width * 4), (height - 1 - y) * width * 4)
    c.getContext('2d').putImageData(img, 0, 0)
    return c
  }
  function canvasTexture(tex) {
    const t = new THREE.CanvasTexture(canvasOf(tex))
    t.colorSpace = tex.colorSpace
    return t
  }

  return { sync, apply, beginStroke, stamp, show, endStroke, wrap, clearLayer, canvasOf, canvasTexture, surface: id => surfaces.get(id),
    // A stamp's fixed angle on the side facing `n`, as a direction in the piece (for its mirror images).
    angleToDir(n, angle) {
      const side = SIDES[sideOf(n.x, n.y, n.z)], d = [0, 0, 0]
      d[side.u[0]] += Math.cos(angle) * side.u[1]; d[side.v[0]] += Math.sin(angle) * side.v[1]
      return d
    },
    forget: id => { const s = surfaces.get(id); if (s) { s.nTex.dispose(); s.cTex.dispose(); surfaces.delete(id) } } }
}

// Box blur of a rectangle of an S × S map (reads around it, edges clamped).
function blurRect(src, S, x0, y0, w, h, r) {
  const ys = Math.max(0, y0 - r), ye = Math.min(S, y0 + h + r), rows = ye - ys, n = 2 * r + 1
  const tmp = new Float32Array(rows * w), out = new Float32Array(w * h)
  const cx = x => Math.min(S - 1, Math.max(0, x)), cy = y => Math.min(ye - 1, Math.max(ys, y)) - ys
  for (let y = ys; y < ye; y++) {
    const row = y * S; let s = 0
    for (let i = x0 - r; i <= x0 + r; i++) s += src[row + cx(i)]
    for (let x = x0; x < x0 + w; x++) { tmp[(y - ys) * w + x - x0] = s / n; s += src[row + cx(x + r + 1)] - src[row + cx(x - r)] }
  }
  for (let x = 0; x < w; x++) {
    let s = 0
    for (let i = y0 - r; i <= y0 + r; i++) s += tmp[cy(i) * w + x]
    for (let y = y0; y < y0 + h; y++) { out[(y - y0) * w + x] = s / n; s += tmp[cy(y + r + 1) * w + x] - tmp[cy(y - r) * w + x] }
  }
  return out
}

// OBJ with relief: the model, a material file and the maps, in one zip.
export async function objZip(objText, materials) {
  const files = {}
  let mtl = '# drampt relief materials\n'
  for (const m of materials) {
    mtl += `newmtl ${m.name}\nKd 1 1 1\nmap_Kd ${m.name}_color.png\nnorm ${m.name}_normal.png\nmap_Bump ${m.name}_normal.png\n\n`
    for (const [suffix, canvas] of [['color', m.color], ['normal', m.normal]]) {
      const blob = await new Promise(r => canvas.toBlob(r, 'image/png'))
      files[`${m.name}_${suffix}.png`] = new Uint8Array(await blob.arrayBuffer())
    }
  }
  files['drampt.obj'] = strToU8(`mtllib drampt.mtl\n${objText}`)
  files['drampt.mtl'] = strToU8(mtl)
  return new Blob([zipSync(files, { level: 6 })], { type: 'application/zip' })
}
