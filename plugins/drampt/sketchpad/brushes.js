// drampt brush presets: each turns a list of input points into one vector item.
//
// A point is { x, y, pressure, altitude, azimuth } in sheet coordinates.
// `altitude` is the pen's angle above the surface (π/2 = upright, the mouse's
// value); `azimuth` is the direction it leans, or null when it doesn't lean.
// A mouse or touchpad has no pressure or tilt, so it draws an even line at the Size, as in
// Photoshop, and sliders stand in for tilt.

import { getStroke } from './vendor/perfect-freehand-1.2.2.mjs'

const paper = window.paper

// Fineliner nibs: real pen sizes (mm) and the line width drawn (px).
export const NIBS = [[0.05, 1], [0.1, 1.5], [0.3, 2.5], [0.5, 3.5], [0.8, 5], [1.2, 7]]
const nibPx = mm => (NIBS.find(([n]) => n === mm) || NIBS[2])[1]

// Effect brushes (after Topstitch) draw with one of the five builders and wear effects
// (fx.js): `builder` names the builder, `fx` the effects every stroke gets, `core` a fixed
// colour for the line itself (the Neon tube's white; its glow takes your colour).
const fxOf = (type, o) => ({ type, on: true, ...o })
export const PRESETS = {
  round: { name: 'Round', kind: 'brush', size: 8, opacity: 100, smoothing: 10 },
  fineliner: { name: 'Fineliner', kind: 'fineliner', nib: 0.3, smoothing: 10 },
  pencil: { name: 'Sketch Pencil', kind: 'pencil', size: 3, opacity: 85, smoothing: 10, shade: 0 },
  marker: { name: 'Chisel Marker', kind: 'marker', size: 14, opacity: 60, smoothing: 10, angle: 45 },
  stitch: { name: 'Topstitch', kind: 'stitch', type: 'single', stitch: 6, gap: 3, needle: 6, weight: 1.2 },
  glowpen: { name: 'Glow pen', kind: 'fineliner', builder: 'fineliner', nib: 0.5, smoothing: 10, effectBrush: true,
    fx: [fxOf('glow', { color: null, opacity: 90, size: 12, strength: 2 })] },
  neon: { name: 'Neon tube', kind: 'brush', builder: 'round', size: 4, opacity: 100, smoothing: 10, core: '#ffffff', effectBrush: true,
    fx: [fxOf('glow', { color: null, opacity: 100, size: 6, strength: 3 }), fxOf('glow', { color: null, opacity: 80, size: 30, strength: 2 })] },
  shadowmarker: { name: 'Shadow marker', kind: 'marker', builder: 'marker', size: 18, opacity: 100, smoothing: 10, angle: 45, blend: 'normal', effectBrush: true,
    fx: [fxOf('shadow', { color: '#000000', opacity: 40, angle: 120, distance: 7, softness: 8 })] },
  grainpencil: { name: 'Grain pencil', kind: 'pencil', builder: 'pencil', size: 7, opacity: 90, smoothing: 10, shade: 35, effectBrush: true,
    fx: [fxOf('grain', { amount: 70, size: 1.2, tone: 'mixed', light: 75, spread: 0 })] },
  spray: { name: 'Spray', kind: 'brush', builder: 'round', size: 26, opacity: 30, smoothing: 10, effectBrush: true,
    fx: [fxOf('grain', { amount: 40, size: 1.3, tone: 'ink', light: 0, spread: 22 })] },
  echobrush: { name: 'Echo brush', kind: 'brush', builder: 'round', size: 10, opacity: 100, smoothing: 10, effectBrush: true,
    fx: [fxOf('echo', { count: 4, spacing: 16, dir: 'behind', angle: 0, fade: 80, scale: 100, turn: 0, hue: 0 })] },
}
// The builder a preset draws with (an effect brush's base brush).
export const baseOf = name => PRESETS[name]?.builder || name

// Pressure feel (stylus): how hard you press for width. Soft gives a full line from a light
// touch, Firm needs a harder press. `thin` (%) is the width at the lightest touch.
export const FEELS = { soft: 0.6, normal: 1, firm: 1.6 }
export function feelPressure(p, s) {
  const thin = (s.thin ?? 5) / 100
  return thin + (1 - thin) * Math.pow(Math.max(0, Math.min(1, p)), FEELS[s.feel] ?? 1)
}

// Kinds drawn as filled outlines (recolouring sets their fill, not a stroke).
export const FILLED_KINDS = new Set(['brush', 'fineliner', 'pencil', 'marker'])

// The width the cursor ring shows for a preset.
export function presetSize(name, s) {
  name = baseOf(name)
  if (name === 'fineliner') return nibPx(s.nib)
  if (name === 'stitch') return s.type === 'single' ? s.weight * 3 : s.needle + s.weight
  return name === 'pencil' ? s.size * (1 + 2 * s.shade / 100) : s.size
}

// perfect-freehand's streamline makes the ink trail behind the pen; most of the smoothing is
// done by steady() before the stroke is built, so this stays light, and is nothing at 0 %.
const streamline = smoothing => (smoothing / 100) * 0.35

// Size is the widest a stroke gets: full pressure (or a slow mouse) draws exactly the Size, as
// in Photoshop; lighter pressure draws thinner. (perfect-freehand's width at full pressure is
// size × (1 + thinning).) Strokes drawn before this rule (spines without `fit`) keep their width.
const fitted = (size, thinning, c) => (c.given && !c.fit) ? size : size / (1 + thinning)

// Smoothing: each point moves to the average of the line around it, over up to 48 screen px at
// 100 %, with the window shrinking toward both ends so the ends stay put. The tip stays under the
// pen (no lag); the last stretch settles as you carry on drawing.
export function steady(pts, smoothing, zoom = 1) {
  if (!(smoothing > 0) || pts.length < 3) return pts
  const R = (smoothing / 100) * 48 / zoom
  const L = [0]
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y))
  const total = L.at(-1)
  return pts.map((p, i) => {
    const r = Math.min(R, L[i], total - L[i])
    if (r < 0.01) return p
    const k = 2 / (r * r)                  // a Gaussian with sigma = r / 2
    let sx = 0, sy = 0, sw = 0
    for (let j = i; j >= 0 && L[i] - L[j] <= r; j--) { const w = Math.exp(-((L[i] - L[j]) ** 2) * k); sx += pts[j].x * w; sy += pts[j].y * w; sw += w }
    for (let j = i + 1; j < pts.length && L[j] - L[i] <= r; j++) { const w = Math.exp(-((L[j] - L[i]) ** 2) * k); sx += pts[j].x * w; sy += pts[j].y * w; sw += w }
    return { ...p, x: sx / sw, y: sy / sw }
  })
}

// Mouse and touchpad: full pressure all along, so the line is exactly the Size however fast
// the hand moves.
export const fullPressure = pts => pts.map(p => ({ ...p, pressure: 1 }))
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
// context: { color, isPen, last, pressureOn, seed, given, scale }
//   given: the points already carry the pressure to draw (a stroke rebuilt from its spine)
//   scale: multiplies the preset's width (Stroke Width in Direct Selection)

function round(pts, s, c) {
  const input = !c.isPen && !c.given ? fullPressure(pts) : pts
  const thinning = c.pressureOn ? 0.6 : 0
  const item = outlinePath(input, { size: fitted(s.size * (c.scale ?? 1), thinning, c), thinning, smoothing: 0.5,
    streamline: streamline(s.smoothing), simulatePressure: false, last: c.last })
  if (!item) return null
  item.fillColor = c.color
  item.opacity = s.opacity / 100
  return item
}

// A technical pen: an even line with flat ends. A light stylus touch thins it by up to a quarter.
function fineliner(pts, s, c) {
  const thinning = c.isPen ? 0.15 : 0
  const item = outlinePath(pts, { size: fitted(nibPx(s.nib) * (c.scale ?? 1), thinning, c), thinning, smoothing: 0.6,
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
  const size = s.size * (c.scale ?? 1) * (1 + 2 * t), opacity = (s.opacity / 100) * (1 - 0.5 * t)
  const opts = extra => ({ thinning: 0.7, smoothing: 0.5, streamline: streamline(s.smoothing),
    simulatePressure: false, last: c.last, ...extra, size: fitted(extra.size, 0.7, c) })
  if (!c.isPen && !c.given) pts = fullPressure(pts)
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
  const sm = pts            // (smoothed by steady() as it is drawn)
  const nib = sm.map((p, i) => {
    let pr = 1
    if (c.pressureOn && (c.isPen || c.given)) pr = p.pressure
    const w = s.size * (c.scale ?? 1) * (0.6 + 0.4 * pr)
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
  item.blendMode = s.blend || 'multiply'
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
  if (pts.length > 2 && !c.given) path.simplify(2.5)
  return stitchAlong(path, { ...s, weight: s.weight * (c.scale ?? 1) }, c.color)
}

const BUILDERS = { round, fineliner, pencil, marker, stitch }

export function buildStroke(name, pts, settings, context) {
  if (!pts.length) return null
  if (settings.core) context = { ...context, color: settings.core }
  return BUILDERS[settings.builder || baseOf(name)](pts, settings, context)
}

// Lines (arrays of points) put end to end, nearest end first, each turned round where that
// joins it better: the order they were selected in needn't be the order round the outline.
export function joinLines(lines, dist) {
  const rest = lines.map(l => l.slice()), out = rest.shift() || []
  while (rest.length) {
    const end = out.at(-1)
    let best = 0, flip = false, bd = Infinity
    rest.forEach((l, i) => {
      const a = dist(l[0], end), b = dist(l.at(-1), end)
      if (a < bd) { bd = a; best = i; flip = false }
      if (b < bd) { bd = b; best = i; flip = true }
    })
    const l = rest.splice(best, 1)[0]
    out.push(...(flip ? l.reverse() : l))
  }
  return out
}

// ---- spines: a stroke's core points ----------------------------------------------------
// A brush stroke is stored as its outline, hundreds of points down both sides. Its spine
// is the line you drew, simplified to a few Bézier anchors, plus the pressure at each
// anchor. Direct Selection edits the spine; strokeFromSpine draws the outline again with
// the same preset, settings and seed.
//   spine: { preset, settings, isPen, pressureOn, seed, closed, k, segs: [[x, y, inX, inY, outX, outY]], w: [pressure] }

const r2 = v => Math.round(v * 100) / 100

// The pressure each input point was drawn with (mice: full, as the presets draw them).
function drawnPressures(name, pts, c) {
  return pts.map(p => c.isPen ? p.pressure : 1)
}

export function spineOf(name, pts, settings, c) {
  if (pts.length < 2) return null
  const path = new paper.Path({ segments: pts.map(p => [p.x, p.y]), insert: false })
  path.simplify(2.5)
  const pressures = drawnPressures(name, pts, c)
  const w = path.segments.map(seg => {
    let best = 0, bestD = Infinity
    pts.forEach((p, i) => { const d = (p.x - seg.point.x) ** 2 + (p.y - seg.point.y) ** 2; if (d < bestD) { bestD = d; best = i } })
    // a short average, so one jittery sample doesn't set the width
    const from = Math.max(0, best - 2), to = Math.min(pts.length, best + 3)
    let sum = 0; for (let i = from; i < to; i++) sum += pressures[i]
    return r2(sum / (to - from))
  })
  const { fx: _effects, ...kept } = settings      // a stroke's effects live on the stroke (fx.js)
  return { preset: name, settings: kept, isPen: c.isPen, pressureOn: c.pressureOn, seed: c.seed, closed: false, k: 1, fit: true,
    segs: path.segments.map(s => [s.point.x, s.point.y, s.handleIn.x, s.handleIn.y, s.handleOut.x, s.handleOut.y].map(r2)), w }
}

export function spinePath(spine) {
  const path = new paper.Path({ insert: false, closed: !!spine.closed,
    segments: spine.segs.map(([x, y, ix, iy, ox, oy]) => new paper.Segment(new paper.Point(x, y), new paper.Point(ix, iy), new paper.Point(ox, oy))) })
  return path
}

// The spine with a path's current anchors (after an edit), keeping the widths matched by index.
export function spineFromPath(spine, path, widths = spine.w) {
  return { ...spine, closed: path.closed, w: widths.slice(),
    segs: path.segments.map(s => [s.point.x, s.point.y, s.handleIn.x, s.handleIn.y, s.handleOut.x, s.handleOut.y].map(r2)) }
}

// The spine moved, scaled, rotated or mirrored with its stroke.
export function transformSpine(spine, m) {
  const k = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1
  return { ...spine, k: r2(spine.k * k),
    segs: spine.segs.map(([x, y, ix, iy, ox, oy]) => {
      const p = m.transform(new paper.Point(x, y))
      const hi = m.transform(new paper.Point(x + ix, y + iy)).subtract(p)
      const ho = m.transform(new paper.Point(x + ox, y + oy)).subtract(p)
      return [p.x, p.y, hi.x, hi.y, ho.x, ho.y].map(r2)
    }) }
}

export function strokeFromSpine(spine, color) {
  const path = spinePath(spine)
  const length = path.length
  if (!(length > 0)) return null
  const offsets = path.segments.map(s => s.location.offset)
  if (path.closed) offsets.push(length)
  const widths = path.closed ? [...spine.w, spine.w[0]] : spine.w
  const widthAt = o => {
    let i = 1
    while (i < offsets.length - 1 && offsets[i] < o) i++
    const a = offsets[i - 1], b = offsets[i], t = b > a ? (o - a) / (b - a) : 0
    return widths[i - 1] + (widths[i] - widths[i - 1]) * Math.min(1, Math.max(0, t))
  }
  const n = Math.max(2, Math.ceil(length / 2.5)), pts = []
  for (let i = 0; i <= n; i++) {
    const o = Math.min(length, (length * i) / n), p = path.getPointAt(o)
    pts.push({ x: p.x, y: p.y, pressure: widthAt(o), altitude: Math.PI / 2, azimuth: null })
  }
  // The spine is already smooth: don't smooth it again (that would shorten the ends).
  const settings = { ...spine.settings, smoothing: 0 }
  return buildStroke(spine.preset, pts, settings,
    { color, isPen: spine.isPen, last: true, pressureOn: spine.pressureOn, seed: spine.seed, given: true, fit: !!spine.fit, scale: spine.k })
}

// ---- Paint Bucket: which pixels a click fills, and the outline round them ------------------
// `data` is ImageData.data (w × h). As in Photoshop: a pixel is taken when every channel is
// within `tolerance` (0–255) of the pixel clicked; contiguous takes only the ones joined to
// it. Colours are weighed by their alpha, so see-through pixels differ from painted ones.
export function floodMask(data, w, h, x, y, tolerance, contiguous) {
  const at = i => { const a = data[i + 3] / 255; return [data[i] * a, data[i + 1] * a, data[i + 2] * a, data[i + 3]] }
  const [r, g, b, a] = at((y * w + x) * 4)
  const match = p => {
    const i = p * 4, al = data[i + 3] / 255
    return Math.abs(data[i + 3] - a) <= tolerance && Math.abs(data[i] * al - r) <= tolerance &&
      Math.abs(data[i + 1] * al - g) <= tolerance && Math.abs(data[i + 2] * al - b) <= tolerance
  }
  const mask = new Uint8Array(w * h)
  if (!contiguous) { for (let p = 0; p < w * h; p++) if (match(p)) mask[p] = 1; return mask }
  const stack = [y * w + x]
  while (stack.length) {                    // whole runs of a row at a time
    let p = stack.pop()
    if (mask[p] || !match(p)) continue
    const row = p - p % w, end = row + w - 1
    while (p > row && !mask[p - 1] && match(p - 1)) p--
    let up = false, down = false
    for (; p <= end && !mask[p] && match(p); p++) {
      mask[p] = 1
      if (p >= w) { const q = p - w, ok = !mask[q] && match(q); if (ok && !up) stack.push(q); up = ok }
      if (p < w * (h - 1)) { const q = p + w, ok = !mask[q] && match(q); if (ok && !down) stack.push(q); down = ok }
    }
  }
  return mask
}

// One pixel wider all round, so the fill tucks under the soft edge of a line (no pale halo).
export function growMask(mask, w, h) {
  const out = mask.slice()
  for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) {
    if (!mask[p]) continue
    if (x) out[p - 1] = 1
    if (x < w - 1) out[p + 1] = 1
    if (y) out[p - w] = 1
    if (y < h - 1) out[p + w] = 1
  }
  return out
}

// The mask's outline as loops of corner points, outer edges one way round and holes the other,
// so a nonzero fill leaves the holes open. `eps` (px) straightens the pixel staircase.
export function traceMask(mask, w, h, eps = 1) {
  const W = w + 1, next = new Map()         // corner → corners its edges lead to
  const edge = (a, b) => { const l = next.get(a); if (l) l.push(b); else next.set(a, [b]) }
  for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) {
    if (!mask[p]) continue
    const c = y * W + x
    if (!y || !mask[p - w]) edge(c, c + 1)
    if (x === w - 1 || !mask[p + 1]) edge(c + 1, c + 1 + W)
    if (y === h - 1 || !mask[p + w]) edge(c + 1 + W, c + W)
    if (!x || !mask[p - 1]) edge(c + W, c)
  }
  const loops = []
  for (const start of next.keys()) {
    while (next.get(start)?.length) {
      const pts = []
      let c = start
      do { pts.push([c % W, Math.floor(c / W)]); const to = next.get(c).pop(); c = to } while (c !== start && next.get(c)?.length)
      const loop = simplifyLoop(pts, eps)
      if (loop.length > 2) loops.push(loop)
    }
  }
  return loops
}
function simplifyLoop(pts, eps) {
  if (pts.length < 4) return pts
  let far = 1, d = 0                       // split the loop at its two most distant points
  for (let i = 1; i < pts.length; i++) { const k = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (k > d) { d = k; far = i } }
  return [...simplifyRun(pts.slice(0, far + 1), eps).slice(0, -1), ...simplifyRun([...pts.slice(far), pts[0]], eps).slice(0, -1)]
}
function simplifyRun(pts, eps) {           // Ramer–Douglas–Peucker
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1
  const stack = [[0, pts.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop(), [ax, ay] = pts[a], dx = pts[b][0] - ax, dy = pts[b][1] - ay, len = Math.hypot(dx, dy) || 1
    let at = 0, worst = eps
    for (let i = a + 1; i < b; i++) { const k = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / len; if (k > worst) { worst = k; at = i } }
    if (at) { keep[at] = 1; stack.push([a, at], [at, b]) }
  }
  return pts.filter((_, i) => keep[i])
}
