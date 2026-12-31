// drampt effects: Drop shadow, Glow, Echo, Outline, Grain and Gradient, worn by a stroke, by a
// brush (every stroke it draws) or by a whole layer; and Adjust for pasted pictures.
//
// A stroke with effects is a group: the effect parts under the stroke, the stroke itself (its
// body), the parts over it. The group carries the stroke's data (uid, spine, twin…) plus
// data.fx, the list of effects, and data.ink, the colour it was drawn in. The parts are
// derived, never edited: built from the body and data.fx, left out of undo snapshots and the
// autosave (withoutParts), and built again whenever the body or the settings change.
//   Shadow and glow are blurs. Paper.js has none, so their parts are drawn with the canvas's
//   own shadow: the shape goes off the canvas and only its shadow lands. Every browser does
//   this, at any zoom.
//   Grain is vector dots, kept as one list (data.dots) and drawn in one go.
//   A layer's shadow and glow (layer.data.layerFx) treat the layer as one piece: they're cast
//   from the layer's picture when Paper composites it, as Photoshop's layer styles are.
// Exports: SVG gets real filters (svgEffects), the PDF a picture of each blur (blurImage),
// and echo, outline, grain and gradient stay vector paths everywhere.

const paper = window.paper

// ---- the effects ----------------------------------------------------------------------------
// Each control: [key, label, min, max, unit, step] for a slider; [key, label, [[value, label]…]]
// for a choice; [key, label, 'color'] for a colour (null: the stroke's own colour).
export const EFFECTS = {
  shadow: { label: 'Drop shadow', main: 'distance',
    defaults: { color: '#000000', opacity: 45, angle: 120, distance: 10, softness: 10 },
    controls: [['color', 'Colour', 'color'], ['opacity', 'Opacity', 0, 100, '%'], ['angle', 'Light', 0, 359, '°'],
      ['distance', 'Distance', 0, 120, 'px'], ['softness', 'Softness', 0, 80, 'px']] },
  glow: { label: 'Glow', main: 'size',
    defaults: { color: null, opacity: 85, size: 16, strength: 2 },
    controls: [['color', 'Colour', 'color'], ['opacity', 'Opacity', 0, 100, '%'], ['size', 'Size', 1, 120, 'px'],
      ['strength', 'Strength', 1, 4, '×']] },
  echo: { label: 'Echo', main: 'count',
    defaults: { count: 4, spacing: 14, dir: 'behind', angle: 0, fade: 75, scale: 100, turn: 0, hue: 0 },
    controls: [['count', 'Echoes', 1, 12, ''], ['spacing', 'Spacing', 1, 120, 'px'],
      ['dir', 'Direction', [['behind', 'Behind the stroke'], ['angle', 'At an angle']]], ['angle', 'Angle', 0, 359, '°'],
      ['fade', 'Fade', 0, 100, '%'], ['scale', 'Scale each', 50, 150, '%'], ['turn', 'Turn each', -45, 45, '°'],
      ['hue', 'Hue shift', -180, 180, '°']] },
  outline: { label: 'Outline', main: 'width',
    defaults: { color: '#ffffff', opacity: 100, width: 3 },
    controls: [['color', 'Colour', 'color'], ['opacity', 'Opacity', 0, 100, '%'], ['width', 'Width', 0.5, 30, 'px', 0.5]] },
  grain: { label: 'Grain', main: 'amount',
    defaults: { amount: 45, size: 1.2, tone: 'mixed', light: 50, spread: 0 },
    controls: [['amount', 'Amount', 1, 100, '%'], ['size', 'Grain size', 0.4, 6, 'px', 0.1],
      ['tone', 'Dots', [['mixed', 'Light and dark'], ['ink', 'In the colour']]], ['light', 'Light dots', 0, 100, '%'],
      ['spread', 'Beyond the edge', 0, 80, 'px']] },
  gradient: { label: 'Gradient', main: null,
    defaults: { to: '#ff3d7f', dir: 'along' },
    controls: [['to', 'To', 'color'], ['dir', 'Direction', [['along', 'Along the stroke'], ['across', 'Across it']]]] },
}
// Fixed order, as in Photoshop: under the stroke shadow, glow, echo, outline; over it, grain.
export const ORDER = ['shadow', 'glow', 'echo', 'outline', 'grain', 'gradient']
export const LAYER_TYPES = ['shadow', 'glow']        // a layer's style: made of the layer as one piece
export const MAX_DOTS = 4000

export const effect = (type, over = {}) => ({ type, on: true, ...EFFECTS[type].defaults, ...over })

export const FX_PRESETS = [
  { id: 'neon', name: 'Neon', fx: [effect('glow', { size: 6, opacity: 100, strength: 2 }), effect('glow', { size: 26, opacity: 70, strength: 2 })] },
  { id: 'soft-shadow', name: 'Soft shadow', fx: [effect('shadow', { opacity: 35, distance: 12, softness: 16 })] },
  { id: 'cut-paper', name: 'Cut paper', fx: [effect('outline', { width: 4 }), effect('shadow', { opacity: 40, distance: 6, softness: 6 })] },
  { id: 'grain', name: 'Grain', fx: [effect('grain', { amount: 55, size: 1.1 })] },
  { id: 'chalk', name: 'Chalk', fx: [effect('grain', { amount: 75, size: 1.6, light: 85 })] },
  { id: 'echo-trail', name: 'Echo trail', fx: [effect('echo', { count: 5, spacing: 12, fade: 80 })] },
]

export const copyFx = list => JSON.parse(JSON.stringify(list || []))
export const activeFx = list => (list || []).filter(e => e && e.on !== false && EFFECTS[e.type])

// ---- what is what -----------------------------------------------------------------------------
const dataOf = item => item && item._data
export const isFx = item => !!(item instanceof paper.Group && !(item instanceof paper.Layer) && Array.isArray(dataOf(item)?.fx))
export const partKind = item => dataOf(item)?.fxPart || null
export function inPart(item) {
  for (let it = item; it && !(it instanceof paper.Layer); it = it.parent) if (partKind(it)) return true
  return false
}
// The effect group an item belongs to (the item itself, or its body), or null.
export function ownerOf(item) {
  for (let it = item; it && !(it instanceof paper.Layer); it = it.parent) if (isFx(it)) return it
  return null
}
export const bodyItems = group => group.children.filter(c => !partKind(c))
export const bodyOf = item => (isFx(item) ? bodyItems(item)[0] || null : item)

// The drawable leaves of an item with the opacity each is drawn at (pasted SVG groups nest).
function leaves(item, out = [], alpha = 1) {
  if (!item.visible || item.clipMask || partKind(item)) return out
  const a = alpha * item.opacity
  if (item instanceof paper.Group) for (const c of item.children) leaves(c, out, a)
  else if (item instanceof paper.PathItem || item instanceof paper.Raster) out.push({ item, alpha: a })
  return out
}
const paints = it => it instanceof paper.PathItem && (it.fillColor || (it.strokeColor && it.strokeWidth > 0))
// A copy for a part: no data, no selection marks (Paper copies a selected item's box).
function copyOf(item) {
  const c = item.clone({ insert: false })
  c.data = {}; c.bounds.selected = false; c.selected = false
  return c
}

// ---- colours and directions --------------------------------------------------------------------
const hex = css => new paper.Color(css).toCSS(true)
export const hexOf = hex
const mix = (css, toward, t) => {
  const a = new paper.Color(css), b = new paper.Color(toward)
  return new paper.Color(a.red + (b.red - a.red) * t, a.green + (b.green - a.green) * t, a.blue + (b.blue - a.blue) * t).toCSS(true)
}
const rgba = ([h, a]) => { const c = new paper.Color(h); c.alpha = a; return c.toCSS(false) }
export const inkOf = item => {
  if (isFx(item) && item.data.ink) return item.data.ink
  const leaf = leaves(item).find(l => l.item instanceof paper.PathItem)?.item
  const c = leaf && (leaf.fillColor || leaf.strokeColor)
  return c && !c.gradient ? c.toCSS(true) : '#000000'
}

// Photoshop's light angle: 120° lights from the upper left and the shadow falls lower right.
// A mirrored twin (data.fxMirror) is lit from the mirrored side.
const rad = d => d * Math.PI / 180
export const lightOffset = (angle, distance, mirror) => {
  const a = rad(mirror ? 180 - angle : angle)
  return new paper.Point(-Math.cos(a) * distance, Math.sin(a) * distance)
}

// A stroke's first and last points: its spine's, or a path's own.
function endsOf(group) {
  const spine = group.data.spine
  if (spine && spine.segs.length > 1) {
    const [a, b] = [spine.segs[0], spine.segs[spine.segs.length - 1]]
    return [new paper.Point(a[0], a[1]), new paper.Point(b[0], b[1])]
  }
  const path = leaves(group).map(l => l.item).find(it => it instanceof paper.Path && it.segments.length > 1)
  return path ? [path.firstSegment.point, path.lastSegment.point] : null
}

function unionBounds(items, stroke = true) {
  let b = null
  for (const it of items) { const r = stroke ? it.strokeBounds : it.bounds; b = b ? b.unite(r) : r.clone() }
  return b
}

// ---- building the parts -------------------------------------------------------------------------
// Shadow and glow: copies of the sources (drawn off the canvas; only their shadow shows), and a
// pad, an invisible rectangle that keeps the blur inside the part's bounds (Paper sizes buffers
// and exports by bounds).
function blurPart(kind, sources, color, opacity, sigma, offset, passes = 1) {
  const kids = []
  for (const { item, alpha } of sources) {
    const c = copyOf(item)
    c.blendMode = 'normal'
    if (c instanceof paper.PathItem) {
      const fill = !!c.fillColor, stroke = !!(c.strokeColor && c.strokeWidth > 0)
      // Fill and stroke at once can't be drawn straight onto the canvas: carry the alpha in the colours.
      const black = fill && stroke ? new paper.Color(0, 0, 0, alpha) : '#000'
      c.fillColor = fill ? black : null; c.strokeColor = stroke ? black : null
      c.strokeScaling = true
      c.opacity = fill && stroke ? 1 : alpha
    } else c.opacity = alpha
    if (offset) c.translate(offset)
    kids.push(c)
  }
  if (!kids.length) return null
  const pad = new paper.Path.Rectangle({ rectangle: unionBounds(kids).expand(sigma * 6 + 4), insert: false })
  pad.data = { fxPad: true }
  const g = new paper.Group({ children: [pad, ...kids], insert: false })
  g.data = { fxPart: kind, blur: sigma, passes, shade: [hex(color), opacity / 100] }
  return g
}

function outlinePart(sources, e) {
  const kids = []
  for (const { item } of sources) {
    if (!(item instanceof paper.PathItem) || !paints(item)) continue
    const c = copyOf(item)
    const stroked = c.strokeColor && c.strokeWidth > 0
    if (c.fillColor) c.fillColor = e.color
    c.strokeColor = e.color
    c.strokeWidth = (stroked ? c.strokeWidth : 0) + 2 * e.width
    c.strokeJoin = 'round'; c.strokeCap = 'round'; c.strokeScaling = true
    c.opacity = 1; c.blendMode = 'normal'
    kids.push(c)
  }
  if (!kids.length) return null
  const g = new paper.Group({ children: kids, insert: false })
  g.opacity = e.opacity / 100
  g.data = { fxPart: 'outline' }
  return g
}

function echoPart(body, e, group) {
  const ends = endsOf(group), mirror = !!group.data.fxMirror
  let dir
  if (e.dir === 'angle') { const a = rad(mirror ? 180 - e.angle : e.angle); dir = new paper.Point(Math.cos(a), -Math.sin(a)) }
  else dir = ends && ends[0].getDistance(ends[1]) > 1 ? ends[0].subtract(ends[1]).normalize() : new paper.Point(mirror ? 1 : -1, 0)
  const center = unionBounds(body, false).center
  const copies = []
  for (let i = Math.round(e.count); i >= 1; i--) {
    const fade = 1 - (e.fade / 100) * (i / Math.max(1, e.count))
    for (const b of body) {
      const c = copyOf(b)
      c.opacity *= Math.max(0, fade)
      const s = (e.scale / 100) ** i
      if (Math.abs(s - 1) > 1e-6) c.scale(s, center)
      if (e.turn) c.rotate((mirror ? -e.turn : e.turn) * i, center)
      c.translate(dir.multiply(e.spacing * i))
      if (e.hue) {
        const shift = col => { if (!col || col.gradient) return col; const k = col.clone(); k.hue = (k.hue + e.hue * i + 360) % 360; return k }
        for (const { item } of leaves(c)) if (item instanceof paper.PathItem) { item.fillColor = shift(item.fillColor); item.strokeColor = shift(item.strokeColor) }
      }
      copies.push(c)
    }
  }
  if (!copies.length) return null
  const g = new paper.Group({ children: copies, insert: false })
  g.data = { fxPart: 'echo' }
  return g
}

// Grain: dots scattered where the stroke is (or, with spread, fading out beyond its edge),
// the same dots every time for the same stroke and settings. Big strokes get bigger dots,
// never more than MAX_DOTS. Dots are [x, y, radius, tone] (tone 0 dark, 1 light, 2 the ink).
const grainCache = new Map()
function hashText(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return h >>> 0 }
function random(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), a | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function scatter(sources, e, seed) {
  const paths = sources.map(s => s.item).filter(it => it instanceof paper.PathItem && paints(it))
  if (!paths.length) return null
  const spread = e.spread || 0
  const area = unionBounds(paths).expand(spread * 3 + e.size * 2 + 2)
  const res = Math.min(2, 1024 / Math.max(area.width, area.height, 1))
  const W = Math.max(1, Math.ceil(area.width * res)), H = Math.max(1, Math.ceil(area.height * res))
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d', { willReadFrequently: true })
  // The mask: the stroke itself, or with spread its shadow (the shape off the canvas, blurred onto it).
  const shift = spread > 0 ? W + 16 : 0
  g.setTransform(res, 0, 0, res, -area.x * res - shift, -area.y * res)
  if (spread > 0) { g.shadowColor = '#000'; g.shadowBlur = spread * res; g.shadowOffsetX = shift }
  for (const p of paths) {
    const shape = new Path2D(p.pathData)
    if (p.fillColor) g.fill(shape, p.fillRule === 'evenodd' ? 'evenodd' : 'nonzero')
    if (p.strokeColor && p.strokeWidth > 0) { g.lineWidth = p.strokeWidth; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(shape) }
  }
  const px = g.getImageData(0, 0, W, H).data
  let covered = 0
  for (let i = 3; i < px.length; i += 4) covered += px[i]
  covered /= 255 * res * res
  if (covered < 0.5) return null
  const r0 = Math.max(0.2, e.size / 2)
  let n = Math.round((e.amount / 100) * 0.3 * covered / (Math.PI * r0 * r0)), r = r0
  if (n > MAX_DOTS) { r = r0 * Math.sqrt(n / MAX_DOTS); n = MAX_DOTS }
  const rand = random(seed), dots = []
  let tries = Math.min(400000, Math.ceil(n / Math.max(0.02, covered / (area.width * area.height)) * 1.6) + 64)
  while (dots.length < n * 4 && tries-- > 0) {
    const x = area.x + rand() * area.width, y = area.y + rand() * area.height
    const ix = ((x - area.x) * res) | 0, iy = ((y - area.y) * res) | 0
    if (rand() * 255 >= px[(iy * W + ix) * 4 + 3]) continue
    const tone = e.tone === 'ink' ? 2 : rand() < e.light / 100 ? 1 : 0
    dots.push(Math.round(x * 100) / 100, Math.round(y * 100) / 100, Math.round(r * (0.6 + 0.8 * rand()) * 100) / 100, tone)
  }
  return { dots, area: [area.x, area.y, area.width, area.height] }
}

function grainPart(body, sources, e, group) {
  const seed = (group.data.seed ?? hashText(String(group.data.uid || ''))) + 7919
  const key = `${seed}|${JSON.stringify(e)}|${hashText(body.map(b => b.exportJSON({ precision: 2 })).join())}`
  let made = grainCache.get(key)
  if (!made) {
    made = scatter(sources, e, seed)
    if (!made) return null
    grainCache.set(key, made)
    if (grainCache.size > 240) grainCache.delete(grainCache.keys().next().value)
  }
  const ink = inkOf(group)
  const part = new paper.Path.Rectangle({ rectangle: made.area, insert: false })
  part.data = { fxPart: 'grain', dots: made.dots, colors: [[mix(ink, '#000000', 0.55), 0.55], [mix(ink, '#ffffff', 0.8), 0.6], [hex(ink), 0.9]] }
  return part
}

// Gradient: the stroke's own fill (or line) runs from its colour to another, along or across it.
function applyGradient(body, e, group, solid) {
  const paths = body.flatMap(b => leaves(b)).map(l => l.item).filter(it => it instanceof paper.PathItem)
  if (!e) {
    for (const p of paths) {
      if (p.fillColor?.gradient) p.fillColor = solid
      if (p.strokeColor?.gradient) p.strokeColor = solid
    }
    return
  }
  const b = unionBounds(paths, false); if (!b) return
  const ends = endsOf(group)
  let u = ends && ends[0].getDistance(ends[1]) > 1 ? ends[1].subtract(ends[0]).normalize() : new paper.Point(1, 0)
  if (e.dir === 'across') u = new paper.Point(-u.y, u.x)
  const corners = [b.topLeft, b.topRight, b.bottomLeft, b.bottomRight].map(p => p.subtract(b.center).dot(u))
  const origin = b.center.add(u.multiply(Math.min(...corners))), destination = b.center.add(u.multiply(Math.max(...corners)))
  const color = { gradient: { stops: [solid, e.to] }, origin, destination }
  for (const p of paths) {
    if (p.fillColor) p.fillColor = color
    else if (p.strokeColor) p.strokeColor = color
  }
}

// ---- refreshing a group's parts ----------------------------------------------------------------
// draft: while something is being dragged or drawn. Grain is the one slow part: a draft keeps
// the grain the group already has (moved with it) and settle() makes it again afterwards.
const pending = new Set()

export function refresh(group, { draft = false } = {}) {
  if (!isFx(group)) return
  const list = activeFx(group.data.fx)
  const keepGrain = draft ? group.children.filter(c => partKind(c) === 'grain') : []
  for (const c of group.children.slice()) if (partKind(c) && !keepGrain.includes(c)) c.remove()
  const body = bodyItems(group).filter(b => !keepGrain.includes(b))
  if (!body.length) return
  const ink = inkOf(group), solid = group.data.spine?.settings?.core || ink
  applyGradient(body, list.find(e => e.type === 'gradient'), group, solid)
  const sources = body.flatMap(b => leaves(b))
  const outlines = list.filter(e => e.type === 'outline').map(e => outlinePart(sources, { ...e, color: e.color || ink })).filter(Boolean)
  const cast = sources.concat(outlines.flatMap(o => o.children.map(c => ({ item: c, alpha: o.opacity }))))
  const mirror = !!group.data.fxMirror
  const under = { shadow: [], glow: [], echo: [] }, over = []
  for (const e of list) {
    if (e.type === 'shadow') under.shadow.push(blurPart('shadow', cast, e.color || '#000000', e.opacity, e.softness / 2, lightOffset(e.angle, e.distance, mirror)))
    if (e.type === 'glow') under.glow.push(blurPart('glow', cast, e.color || ink, e.opacity, e.size / 2, null, Math.round(e.strength)))
    if (e.type === 'echo') under.echo.push(echoPart(body, e, group))
    if (e.type === 'grain' && !draft) over.push(grainPart(body, sources, e, group))
  }
  if (draft && list.some(e => e.type === 'grain')) pending.add(group)
  const below = [...under.shadow, ...under.glow, ...under.echo, ...outlines].filter(Boolean)
  if (below.length) group.insertChildren(0, below)
  const above = over.filter(Boolean)
  if (above.length) group.addChildren(above)
}

// Grain for everything that was drafted; `after(group)` for each one made (twins follow).
export function settle(after) {
  const list = [...pending]; pending.clear()
  for (const g of list) if (g.isInserted() && isFx(g)) { refresh(g); after?.(g) }
}

// A body (detached) dressed in effects: a group carrying `data`, or the body itself when the
// list is empty.
export function dress(body, data, opts) {
  if (!data.fx || !data.fx.length) { body.data = data; return body }
  const g = new paper.Group({ insert: false })
  g.addChild(body)
  body.data = { fxBody: true }
  g.data = data
  refresh(g, opts)
  return g
}

// Gives an item (in place) a new list of effects; returns what stands there now.
export function setFx(item, list, opts) {
  list = copyFx(list)
  if (isFx(item)) {
    if (list.length) { item.data.fx = list; refresh(item, opts); return item }
    const body = bodyItems(item)
    const { fx: _a, ink, fxMirror: _b, ...data } = item.data
    applyGradient(body, null, item, item.data.spine?.settings?.core || ink)
    const out = body.length === 1 ? body[0] : new paper.Group({ children: body, insert: false })
    out.insertAbove(item); item.remove()
    out.data = data
    return out
  }
  if (!list.length) return item
  const g = new paper.Group({ insert: false })
  g.insertAbove(item)
  const data = { ...item.data, fx: list, ink: inkOf(item) }
  g.addChild(item)
  item.data = { fxBody: true }
  g.data = data
  refresh(g, opts)
  return g
}

// A new colour for a stroke with effects: the body (unless it has a fixed core, like the
// Neon tube's white) and every part that follows the stroke's colour.
export function recolor(group, css) {
  group.data.ink = css
  const core = group.data.spine?.settings?.core
  if (!core) {
    for (const b of bodyItems(group)) for (const { item } of leaves(b)) {
      if (!(item instanceof paper.PathItem)) continue
      if (item.fillColor && !(item.strokeColor && item.strokeWidth > 0)) item.fillColor = css
      else { item.strokeColor = css; if (item.fillColor) item.fillColor = css }
    }
  }
  refresh(group)
}

const allGroups = root => (root.getItems ? root.getItems({ match: isFx }) : [])

// Runs fn with every effect part taken out (undo snapshots and the autosave hold only bodies).
export function withoutParts(roots, fn) {
  const saved = []
  for (const root of roots) for (const g of root.getItems({ match: isFx })) {
    const kids = g.children.slice()
    if (!kids.some(partKind)) continue
    for (const k of kids) if (partKind(k)) k.remove()
    saved.push([g, kids])
  }
  try { return fn() } finally {
    for (const [g, kids] of saved) { g.removeChildren(); g.addChildren(kids) }
  }
}

export function refreshAll(roots, opts) { for (const root of roots) for (const g of allGroups(root)) refresh(g, opts) }

// ---- drawing ---------------------------------------------------------------------------------
// Paper draws every item through Item#draw; drampt steps in for blur parts, grain, layers with a
// style, and adjusted pictures. Everything else draws as before.
const dotPaths = new WeakMap()
const pictureCache = new WeakMap()

export function install() {
  const draw = paper.Item.prototype.draw
  paper.Item.prototype.draw = function (ctx, param, strokeMatrix) {
    const d = this._data
    if (!d || !this._visible) return draw.call(this, ctx, param, strokeMatrix)
    if (d.fxPart && d.blur != null) return drawBlur(this, draw, ctx, param, strokeMatrix)
    if (d.fxPart && d.dots) return drawDots(this, ctx)
    if (d.layerFx && this instanceof paper.Layer) return drawLayer(this, draw, ctx, param, strokeMatrix)
    if (d.adjust && this instanceof paper.Raster) {
      const pic = adjustedPicture(this)
      if (!pic) return draw.call(this, ctx, param, strokeMatrix)
      const was = this._canvas
      this._canvas = pic
      try { return draw.call(this, ctx, param, strokeMatrix) } finally { this._canvas = was }
    }
    return draw.call(this, ctx, param, strokeMatrix)
  }
  // Grain dots move, scale and mirror with their stroke.
  const transform = paper.Item.prototype.transform
  paper.Item.prototype.transform = function (matrix, ...rest) {
    const out = transform.call(this, matrix, ...rest)
    const d = this._data
    if (d && d.dots && matrix && !matrix.isIdentity()) {
      const k = Math.sqrt(Math.abs(matrix.a * matrix.d - matrix.b * matrix.c)), dots = d.dots.slice()
      for (let i = 0; i < dots.length; i += 4) {
        const p = matrix.transform(new paper.Point(dots[i], dots[i + 1]))
        dots[i] = p.x; dots[i + 1] = p.y; dots[i + 2] *= k
      }
      d.dots = dots
    }
    return out
  }
}

// The device-pixel size of one unit under a canvas transform.
const scaleOf = T => Math.sqrt(Math.abs(T.a * T.d - T.b * T.c))

// A blur part is drawn once into a picture of its own, at screen resolution, and the picture
// is put on the canvas each frame until the zoom or the part changes (parts are made new when
// their stroke changes). Copying a picture is far cheaper than blurring again. The pictures
// share a memory budget (the least recently used go first); off-screen parts aren't drawn.
const blurCache = new Map()
let blurBytes = 0
const BLUR_BUDGET = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches && innerWidth < 700 ? 64e6 : 160e6   // (a phone: less memory)
function drawBlur(item, draw, ctx, param, strokeMatrix) {
  const d = item._data, T = ctx.getTransform(), k = scaleOf(T), b = item.getBounds()
  const xs = [], ys = []
  for (const [x, y] of [[b.left, b.top], [b.right, b.top], [b.left, b.bottom], [b.right, b.bottom]]) { xs.push(T.a * x + T.c * y + T.e); ys.push(T.b * x + T.d * y + T.f) }
  const x0 = Math.floor(Math.min(...xs)), y0 = Math.floor(Math.min(...ys))
  const W = Math.ceil(Math.max(...xs)) - x0 + 1, H = Math.ceil(Math.max(...ys)) - y0 + 1
  if (x0 > ctx.canvas.width || y0 > ctx.canvas.height || x0 + W < 0 || y0 + H < 0) return
  // (panning moves the picture to the nearest pixel, at most half a device pixel out: a blur never shows it)
  const key = [T.a, T.b, T.c, T.d, b.x, b.y, b.width, b.height].map(v => v.toFixed(3)).join()
  let entry = blurCache.get(item)
  if (entry) blurCache.delete(item)
  if (!entry || entry.key !== key) {
    if (entry) blurBytes -= entry.bytes
    entry = null
    const bytes = W * H * 4
    if (bytes > BLUR_BUDGET / 4) { drawBlurNow(item, draw, ctx, param, strokeMatrix, T, k, Math.max(0, x0 + W)); return }
    const c = document.createElement('canvas'); c.width = W; c.height = H
    drawBlurNow(item, draw, c.getContext('2d'), param, strokeMatrix, new DOMMatrix([T.a, T.b, T.c, T.d, T.e - x0, T.f - y0]), k, W)
    entry = { key, canvas: c, dx: x0 - T.e, dy: y0 - T.f, bytes }
    blurBytes += bytes
    for (const [old, e] of blurCache) { if (blurBytes <= BLUR_BUDGET) break; blurCache.delete(old); blurBytes -= e.bytes }
  }
  blurCache.set(item, entry)
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'
  ctx.drawImage(entry.canvas, Math.round(T.e + entry.dx), Math.round(T.f + entry.dy))
  ctx.restore()
}

// The blur itself: the shape drawn off to the left (right of it is `right`), its shadow landing in place.
function drawBlurNow(item, draw, ctx, param, strokeMatrix, T, k, right) {
  const d = item._data, shift = right + 64
  ctx.save()
  ctx.setTransform(T.a, T.b, T.c, T.d, T.e - shift, T.f)
  ctx.shadowColor = rgba(d.shade); ctx.shadowBlur = d.blur * 2 * k
  ctx.shadowOffsetX = shift; ctx.shadowOffsetY = 0
  for (let i = 0; i < (d.passes || 1); i++) draw.call(item, ctx, param, strokeMatrix)
  ctx.restore()
}

function drawDots(item, ctx) {
  if (!(item._opacity > 0)) return
  const d = item._data
  let paths = dotPaths.get(d.dots)
  if (!paths) {
    paths = [new Path2D(), new Path2D(), new Path2D()]
    for (let i = 0; i < d.dots.length; i += 4) {
      const p = paths[d.dots[i + 3]], x = d.dots[i], y = d.dots[i + 1], r = d.dots[i + 2]
      p.moveTo(x + r, y); p.arc(x, y, r, 0, Math.PI * 2)
    }
    dotPaths.set(d.dots, paths)
  }
  ctx.save()
  ctx.globalAlpha = Math.min(1, item._opacity)
  paths.forEach((p, t) => { ctx.fillStyle = rgba(d.colors[t]); ctx.fill(p) })
  ctx.restore()
}

// A layer's shadow and glow: Paper composites a layer with an opacity or blend through a buffer
// of its own; drampt has it do that once per effect with the canvas shadow set, the layer's
// picture landing off the canvas and only its shadow on it. Then the layer itself.
function layerEffects(list) {
  return list.filter(e => LAYER_TYPES.includes(e.type)).map(e => ({
    sigma: (e.type === 'shadow' ? e.softness : e.size) / 2,
    offset: e.type === 'shadow' ? lightOffset(e.angle, e.distance, false) : new paper.Point(0, 0),
    shade: [hex(e.color || (e.type === 'shadow' ? '#000000' : '#ffffff')), e.opacity / 100],
    passes: e.type === 'glow' ? Math.round(e.strength) : 1,
  }))
}

function drawLayer(layer, draw, ctx, param, strokeMatrix) {
  const effects = layerEffects(activeFx(layer._data.layerFx))
  if (effects.length && layer._opacity > 0) {
    const pr = param.pixelRatio || 1, had = param.offset, prev = had || new paper.Point(0, 0)
    const top = param.matrices[param.matrices.length - 1].appended(layer._matrix)
    const r = param.viewMatrix ? param.viewMatrix.appended(top) : top
    const g = layer.getStrokeBounds(r)
    const opacity = layer._opacity
    if (g.width && g.height) {
      for (const e of effects) {
        const dx = (r.a * e.offset.x + r.c * e.offset.y) * pr, dy = (r.b * e.offset.x + r.d * e.offset.y) * pr
        const k = scaleOf(r) * pr
        const shift = Math.max(0, (g.right - prev.x) * pr) + Math.abs(dx) + 64
        param.offset = prev.add(new paper.Point(shift / pr, 0))
        ctx.save()
        ctx.shadowColor = rgba(e.shade); ctx.shadowBlur = e.sigma * 2 * k
        ctx.shadowOffsetX = shift + dx; ctx.shadowOffsetY = dy
        layer._opacity = Math.min(opacity, 0.99999)      // always through the buffer
        try { for (let i = 0; i < e.passes; i++) draw.call(layer, ctx, param, strokeMatrix) } finally {
          layer._opacity = opacity
          ctx.restore()
          param.offset = had
        }
      }
    }
  }
  if (!layer._fxOnly) draw.call(layer, ctx, param, strokeMatrix)
}

// ---- pictures: Adjust ----------------------------------------------------------------------------
export const ADJUST = [['brightness', 'Brightness', -100, 100], ['contrast', 'Contrast', -100, 100],
  ['saturation', 'Saturation', -100, 100], ['hue', 'Hue', -180, 180], ['warmth', 'Warmth', -100, 100]]
export const adjustNeutral = a => !a || (!a.bw && ADJUST.every(([k]) => !a[k]))

// The picture with its adjustments, made from the original and kept until they change.
export function adjustedPicture(raster) {
  const a = raster._data?.adjust
  if (adjustNeutral(a)) return null
  const source = raster._canvas || (raster._loaded && raster._image)
  if (!source || !raster.width) return null
  const key = JSON.stringify(a)
  const hit = pictureCache.get(source)
  if (hit && hit.key === key) return hit.canvas
  const c = document.createElement('canvas'); c.width = raster.width; c.height = raster.height
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(source, 0, 0)
  const img = g.getImageData(0, 0, c.width, c.height), px = img.data
  // Hue and saturation as one colour matrix (the CSS filter formulas), then a lookup table
  // for brightness and contrast, and warmth as a red/blue shift.
  const h = rad(a.hue || 0), cos = Math.cos(h), sin = Math.sin(h), s = 1 + (a.bw ? -1 : (a.saturation || 0) / 100)
  const hm = [0.213 + cos * 0.787 - sin * 0.213, 0.715 - cos * 0.715 - sin * 0.715, 0.072 - cos * 0.072 + sin * 0.928,
    0.213 - cos * 0.213 + sin * 0.143, 0.715 + cos * 0.285 + sin * 0.140, 0.072 - cos * 0.072 - sin * 0.283,
    0.213 - cos * 0.213 - sin * 0.787, 0.715 - cos * 0.715 + sin * 0.715, 0.072 + cos * 0.928 + sin * 0.072]
  const sm = [0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s, 0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s,
    0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s]
  const m = [0, 1, 2].flatMap(i => [0, 1, 2].map(j => sm[i * 3] * hm[j] + sm[i * 3 + 1] * hm[3 + j] + sm[i * 3 + 2] * hm[6 + j]))
  const cv = (a.contrast || 0) * 2.55, f = (259 * (cv + 255)) / (255 * (259 - cv)), b = (a.brightness || 0) * 1.6, w = (a.warmth || 0) * 0.35
  const lut = new Uint8ClampedArray(256)
  for (let i = 0; i < 256; i++) lut[i] = f * (i + b - 128) + 128
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], gg = px[i + 1], bb = px[i + 2]
    px[i] = lut[Math.max(0, Math.min(255, m[0] * r + m[1] * gg + m[2] * bb + w)) | 0]
    px[i + 1] = lut[Math.max(0, Math.min(255, m[3] * r + m[4] * gg + m[5] * bb)) | 0]
    px[i + 2] = lut[Math.max(0, Math.min(255, m[6] * r + m[7] * gg + m[8] * bb - w)) | 0]
  }
  g.putImageData(img, 0, 0)
  pictureCache.set(source, { key, canvas: c })
  return c
}

// ---- exports -------------------------------------------------------------------------------------
// A detached copy made ready for SVG: blur parts record the area their blur covers (and lose
// their pad), adjusted pictures carry their adjusted pixels.
export function forExport(item) {
  const walk = it => {
    const d = it._data
    if (d?.fxPart && d.blur != null) {
      const pad = it.children.find(c => c._data?.fxPad)
      if (pad) { const b = pad.bounds; d.region = [b.x, b.y, b.width, b.height].map(v => Math.round(v * 100) / 100); pad.remove() }
      return
    }
    if (it instanceof paper.Raster && d?.adjust) {
      const pic = adjustedPicture(it)
      if (pic) { const c = document.createElement('canvas'); c.width = pic.width; c.height = pic.height; c.getContext('2d').drawImage(pic, 0, 0); it.setImage(c) }
      return
    }
    if (it.children) for (const c of it.children.slice()) walk(c)
  }
  walk(item)
  return item
}

const num = v => (Math.round(v * 100) / 100).toString()
const NS = 'http://www.w3.org/2000/svg'

// After Paper's SVG export: blur parts get their filters, grain its dots as paths, layers with
// a style their shadow and glow. Returns the filter definitions to put in <defs>.
export function svgEffects(root, area) {
  const doc = root.ownerDocument, defs = []
  let n = 0
  const make = (tag, attrs) => { const el = doc.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); return el }
  const merge = nodes => `<feMerge>${nodes.map(i => `<feMergeNode in="${i}"/>`).join('')}</feMerge>`
  const shadow = (s, i, dx = 0, dy = 0) => `<feGaussianBlur in="SourceAlpha" stdDeviation="${num(s.sigma)}" result="b${i}"/>` +
    (dx || dy ? `<feOffset in="b${i}" dx="${num(dx)}" dy="${num(dy)}" result="o${i}"/>` : '') +
    `<feFlood flood-color="${s.shade[0]}" flood-opacity="${num(s.shade[1])}"/><feComposite in2="${dx || dy ? `o${i}` : `b${i}`}" operator="in" result="s${i}"/>`
  for (const el of [root, ...root.querySelectorAll('[data-paper-data]')]) {
    const raw = el.getAttribute('data-paper-data')
    if (!raw || !/"(fxPart|layerFx)"/.test(raw)) continue
    let d; try { d = JSON.parse(raw) } catch (_) { continue }
    if (d.fxPart && d.blur != null) {
      const id = `fx${++n}`, [x, y, w, h] = d.region || [area.x, area.y, area.w, area.h]
      const one = shadow({ sigma: d.blur, shade: d.shade }, 0)
      defs.push(`<filter id="${id}" filterUnits="userSpaceOnUse" x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" color-interpolation-filters="sRGB">` +
        one + ((d.passes || 1) > 1 ? merge(Array(d.passes).fill('s0')) : '') + '</filter>')
      el.setAttribute('filter', `url(#${id})`)
    } else if (d.fxPart === 'grain' && d.dots) {
      const g = make('g', {})
      for (let t = 0; t < 3; t++) {
        let path = ''
        for (let i = 0; i < d.dots.length; i += 4) {
          if (d.dots[i + 3] !== t) continue
          const x = d.dots[i], y = d.dots[i + 1], r = d.dots[i + 2]
          path += `M${num(x - r)},${num(y)}a${num(r)},${num(r)} 0 1,0 ${num(2 * r)},0a${num(r)},${num(r)} 0 1,0 ${num(-2 * r)},0`
        }
        if (path) g.appendChild(make('path', { d: path, fill: d.colors[t][0], 'fill-opacity': num(d.colors[t][1]) }))
      }
      el.replaceWith(g)
    } else if (d.layerFx) {
      const effects = layerEffects(activeFx(d.layerFx))
      if (!effects.length) continue
      const id = `fx${++n}`, reach = Math.max(...effects.map(e => e.sigma * 3 + Math.abs(e.offset.x) + Math.abs(e.offset.y))) + 8
      const body = effects.map((e, i) => shadow(e, i, e.offset.x, e.offset.y)).join('')
      const layers = effects.flatMap((e, i) => Array(e.passes).fill(`s${i}`)).concat('SourceGraphic')
      defs.push(`<filter id="${id}" filterUnits="userSpaceOnUse" x="${num(area.x - reach)}" y="${num(area.y - reach)}" width="${num(area.w + 2 * reach)}" height="${num(area.h + 2 * reach)}" color-interpolation-filters="sRGB">${body}${merge(layers)}</filter>`)
      el.setAttribute('filter', `url(#${id})`)
    }
  }
  return defs.join('')
}

// For the PDF: a blur part, or a layer's style alone, as a picture { canvas, rect } in sheet
// units (PDF has no blur).
function render(item, rect, effectsOnly = false) {
  const res = Math.min(2, 2400 / Math.max(rect.width, rect.height, 1))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.ceil(rect.width * res)); c.height = Math.max(1, Math.ceil(rect.height * res))
  const ctx = c.getContext('2d')
  const m = new paper.Matrix().scale(res).translate(-rect.x, -rect.y)
  ctx.save(); m.applyToContext(ctx)
  item._fxOnly = effectsOnly
  try { item.draw(ctx, new paper.Base({ matrices: [m], offset: new paper.Point(0, 0), pixelRatio: 1 })) } finally { delete item._fxOnly; ctx.restore() }
  return { canvas: c, rect }
}
export function blurImage(part) {
  const pad = part.children.find(c => c._data?.fxPad)
  return render(part, (pad || part).bounds)
}
export function layerStyleImage(layer) {
  const effects = layerEffects(activeFx(layer.data.layerFx))
  if (!effects.length || !layer.children.length) return null
  const reach = Math.max(...effects.map(e => e.sigma * 3 + Math.abs(e.offset.x) + Math.abs(e.offset.y))) + 8
  const [opacity, blend] = [layer._opacity, layer._blendMode]      // the PDF applies these itself
  layer._opacity = 1; layer._blendMode = 'normal'
  try { return render(layer, layer.strokeBounds.expand(reach * 2), true) } finally { layer._opacity = opacity; layer._blendMode = blend }
}
export const dotsOf = item => item._data?.dots ? { dots: item._data.dots, colors: item._data.colors } : null
