// drampt brush presets: each turns a list of input points into one vector item.
//
// A point is { x, y, pressure, altitude, azimuth } in sheet coordinates.
// `altitude` is the pen's angle above the surface (π/2 = upright, the mouse's
// value); `azimuth` is the direction it leans, or null when it doesn't lean.
// With a mouse there is no pressure or tilt, so speed stands in for pressure
// (speedPressure below: slow is heavy, fast is light) and sliders stand in for tilt.

import { getStroke } from './vendor/perfect-freehand-1.2.2.mjs'

const paper = window.paper

// Fineliner nibs: real pen sizes (mm) and the line width drawn (px).
export const NIBS = [[0.05, 1], [0.1, 1.5], [0.3, 2.5], [0.5, 3.5], [0.8, 5], [1.2, 7]]
const nibPx = mm => (NIBS.find(([n]) => n === mm) || NIBS[2])[1]

export const PRESETS = {
  round: { name: 'Round', kind: 'brush', size: 8, opacity: 100, smoothing: 50 },
  fineliner: { name: 'Fineliner', kind: 'fineliner', nib: 0.3, smoothing: 60 },
  pencil: { name: 'Sketch Pencil', kind: 'pencil', size: 3, opacity: 85, smoothing: 40, shade: 0 },
  marker: { name: 'Chisel Marker', kind: 'marker', size: 14, opacity: 60, smoothing: 50, angle: 45 },
  stitch: { name: 'Topstitch', kind: 'stitch', type: 'single', stitch: 6, gap: 3, needle: 6, weight: 1.2 },
}

// Kinds drawn as filled outlines (recolouring sets their fill, not a stroke).
export const FILLED_KINDS = new Set(['brush', 'fineliner', 'pencil', 'marker'])

// The width the cursor ring shows for a preset.
export function presetSize(name, s) {
  if (name === 'fineliner') return nibPx(s.nib)
  if (name === 'stitch') return s.type === 'single' ? s.weight * 3 : s.needle + s.weight
  return name === 'pencil' ? s.size * (1 + 2 * s.shade / 100) : s.size
}

const streamline = smoothing => 0.15 + (smoothing / 100) * 0.8

// Mouse and touchpad: pressure from speed, the distance between samples (smoothed),
// whatever the brush size: about 3 px a sample is a slow, heavy line; 40 px light.
export function speedPressure(pts) {
  let pr = 0.75
  return pts.map((p, i) => {
    const d = i ? Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0
    const target = 1 - Math.min(1, Math.max(0, d - 3) / 37) * 0.75
    pr = i ? pr + (target - pr) * 0.35 : target
    return { ...p, pressure: pr }
  })
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

// A perfect-freehand outline as a detached Paper path.
export function outlinePath(points, options) {
  const outline = getStroke(points, options)
  if (outline.length < 3) return null
  const d = ['M', outline[0][0].toFixed(2), outline[0][1].toFixed(2), 'Q']
  for (let i = 0; i < outline.length; i++) {
    const [x0, y0] = outline[i], [x1, y1] = outline[(i + 1) % outline.length]
    d.push(x0.toFixed(2), y0.toFixed(2), ((x0 + x1) / 2).toFixed(2), ((y0 + y1) / 2).toFixed(2))
  }
  d.push('Z')
  const item = paper.PathItem.create(d.join(' '))
  item.remove()
  return item
}

// ---- presets ----------------------------------------------------------------------
// Each: (points, settings, context) → a detached Paper item, or null.
// context: { color, isPen, last, pressureOn, seed }

function round(pts, s, c) {
  const input = c.pressureOn && !c.isPen ? speedPressure(pts) : pts
  const item = outlinePath(input, { size: s.size, thinning: c.pressureOn ? 0.6 : 0, smoothing: 0.5,
    streamline: streamline(s.smoothing), simulatePressure: false, last: c.last })
  if (!item) return null
  item.fillColor = c.color
  item.opacity = s.opacity / 100
  return item
}

// A technical pen: an even line with flat ends. A stylus moves it at most ±15 %.
function fineliner(pts, s, c) {
  const item = outlinePath(pts, { size: nibPx(s.nib), thinning: c.isPen ? 0.15 : 0, smoothing: 0.6,
    streamline: streamline(s.smoothing), simulatePressure: false, last: c.last,
    start: { taper: 0, cap: true }, end: { taper: 0, cap: true } })
  if (!item) return null
  item.fillColor = c.color
  return item
}

// Smooth noise in [-1, 1] by distance along a stroke, the same every time for a seed.
const noise = (seed, t, f) => 0.55 * Math.sin(t * f + seed) + 0.3 * Math.sin(t * f * 2.7 + seed * 2.3) + 0.15 * Math.sin(t * f * 6.1 + seed * 0.7)

// The points moved sideways (along the stroke's normal) by a wobbling amount;
// the wobble follows distance travelled, so it looks the same at any drawing speed.
function shiftAlong(pts, amp, seed, freq) {
  let travelled = 0
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]
    if (i) travelled += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y)
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1
    const off = amp * noise(seed, travelled, freq)
    return { ...p, x: p.x - (dy / len) * off, y: p.y + (dx / len) * off }
  })
}

// Graphite: a main strand and three grain strands that drift across it. Tilting the pen (or the
// Shade slider) widens it into side shading and lightens it.
function pencil(pts, s, c) {
  const tilted = pts.filter(p => p.altitude < Math.PI / 2 - 0.02)
  const avgAlt = tilted.length ? tilted.reduce((n, p) => n + p.altitude, 0) / tilted.length : Math.PI / 2
  const tiltT = clamp((0.9 - avgAlt) / 0.9, 0, 1)
  const t = c.isPen && tiltT > 0 ? tiltT : s.shade / 100
  const size = s.size * (1 + 2 * t), opacity = (s.opacity / 100) * (1 - 0.5 * t)
  const opts = extra => ({ thinning: 0.7, smoothing: 0.5, streamline: streamline(s.smoothing),
    simulatePressure: false, last: c.last, ...extra })
  if (!c.isPen) pts = speedPressure(pts)
  const main = outlinePath(pts, opts({ size }))
  if (!main) return null
  main.opacity = opacity * 0.75
  const parts = [main]
  for (const k of [1, 2, 3]) {
    const grain = outlinePath(shiftAlong(pts, Math.max(1, size * 0.55), c.seed + k * 17, 0.16 + k * 0.07),
      opts({ size: size * 0.4 }))
    if (grain) { grain.opacity = opacity * 0.5; parts.push(grain) }
  }
  const group = new paper.Group({ children: parts, insert: false })
  for (const p of parts) p.fillColor = c.color
  return group
}

// A chisel-tipped marker: the nib's flat edge sweeps along the stroke. Each step
// is a quad, all wound the same way, so the shape fills solid with no holes.
function marker(pts, s, c) {
  const a = 1 - (s.smoothing / 100) * 0.85
  const sm = []
  for (const p of pts) {
    const prev = sm[sm.length - 1]
    sm.push(prev ? { ...p, x: prev.x + (p.x - prev.x) * a, y: prev.y + (p.y - prev.y) * a } : { ...p })
  }
  const speeds = speedPressure(sm)
  const nib = sm.map((p, i) => {
    let pr = 1
    if (c.pressureOn) pr = c.isPen ? p.pressure : speeds[i].pressure
    const w = s.size * (0.6 + 0.4 * pr)
    const tilted = c.isPen && p.azimuth != null && p.altitude < Math.PI / 2 - 0.02
    const theta = tilted ? p.azimuth + Math.PI / 2 : (s.angle * Math.PI) / 180
    return new paper.Point(Math.cos(theta) * w / 2, Math.sin(theta) * w / 2)
  })
  const quads = []
  const quad = pointsList => {
    const q = new paper.Path({ segments: pointsList, closed: true, insert: false })
    if (q.area < 0) q.reverse()
    if (Math.abs(q.area) > 0.01) quads.push(q)
  }
  if (sm.length === 1) {
    const p = new paper.Point(sm[0].x, sm[0].y), n = nib[0], side = n.rotate(90).normalize(0.75)
    quad([p.add(n).add(side), p.add(n).subtract(side), p.subtract(n).subtract(side), p.subtract(n).add(side)])
  }
  for (let i = 1; i < sm.length; i++) {
    const p0 = new paper.Point(sm[i - 1].x, sm[i - 1].y), p1 = new paper.Point(sm[i].x, sm[i].y)
    quad([p0.add(nib[i - 1]), p1.add(nib[i]), p1.subtract(nib[i]), p0.subtract(nib[i - 1])])
  }
  if (!quads.length) return null
  const item = new paper.CompoundPath({ children: quads, fillRule: 'nonzero', insert: false })
  item.fillColor = c.color
  item.opacity = s.opacity / 100
  item.blendMode = 'multiply'
  return item
}

// A path moved sideways by `d` (positive: to the left of travel), sampled and smoothed.
export function offsetPath(path, d) {
  const out = new paper.Path({ insert: false })
  const length = path.length
  const step = Math.max(1, Math.min(4, length / 60))
  for (let o = 0; o <= length; o += step) {
    const at = Math.min(o, length - 0.001)
    const normal = path.getNormalAt(at)
    out.add(path.getPointAt(at).add(normal ? normal.multiply(d) : new paper.Point(0, 0)))
  }
  if (path.closed) out.closed = true
  if (out.segments.length > 2) out.simplify(0.8)
  return out
}

// Topstitch along a path: single or double needle (dashed), or zigzag.
export function stitchAlong(path, s, color) {
  if (!path || path.length < 1) return null
  const dashed = p => {
    p.strokeColor = color; p.strokeWidth = s.weight; p.strokeCap = 'butt'
    p.dashArray = [s.stitch, s.gap]; p.fillColor = null
    return p
  }
  if (s.type === 'zigzag') {
    const zig = new paper.Path({ insert: false })
    let k = 0
    for (let o = 0; o <= path.length; o += s.stitch / 2) {
      const at = Math.min(o, path.length - 0.001)
      const normal = path.getNormalAt(at) || new paper.Point(0, 0)
      zig.add(path.getPointAt(at).add(normal.multiply((k++ % 2 ? 1 : -1) * s.needle / 2)))
    }
    zig.strokeColor = color; zig.strokeWidth = s.weight; zig.strokeJoin = 'miter'; zig.fillColor = null
    return zig
  }
  if (s.type === 'double') {
    return new paper.Group({ children: [dashed(offsetPath(path, s.needle / 2)), dashed(offsetPath(path, -s.needle / 2))], insert: false })
  }
  return dashed(path)
}

function stitch(pts, s, c) {
  const path = new paper.Path({ segments: pts.map(p => [p.x, p.y]), insert: false })
  if (pts.length > 2) path.simplify(2.5)
  return stitchAlong(path, s, c.color)
}

const BUILDERS = { round, fineliner, pencil, marker, stitch }

export function buildStroke(name, pts, settings, context) {
  if (!pts.length) return null
  return BUILDERS[name](pts, settings, context)
}
