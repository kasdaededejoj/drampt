// drampt editor: a small Photoshop/Illustrator-style drawing app.
//
// Everything on the sheet is vector (Paper.js items), so the SVG export keeps
// your lines editable. The brush turns stylus pressure into filled outlines
// (perfect-freehand); the pen draws Bézier paths you can edit afterwards.
// Butterfly symmetry mirrors brush, eraser and pen strokes across the
// vertical centre line; a mirrored pair stays linked while you edit it.
//
// Runs entirely in the page. The only thing it talks to is the drampt server
// (POST /send) when you press Send, or, in the test page, Claude.

import { getStroke } from './vendor/perfect-freehand-1.2.2.mjs'

const paper = window.paper
const $ = id => document.getElementById(id)

// ---- document ------------------------------------------------------------------
const SHEET = { w: 1200, h: 1600 }          // artboard size in px (Sheet mode)
const MAX_SIDE = 2400                       // pasted pictures are kept up to this size
const HISTORY_LIMIT = 60
const STORE_KEY = 'drampt.sheet.v1'

const ACCENT = '#3b8cf6'
const SWATCHES = ['#000000', '#262626', '#4d4d4d', '#808080', '#b3b3b3', '#d9d9d9', '#ffffff',
  '#7a1f1f', '#c0392b', '#e67e22', '#f1c40f', '#27ae60', '#16a085', '#2c6fbb', '#1f2f6b',
  '#6c3483', '#c2185b', '#8d6e63', '#d7c4a3', '#f3e9dc']

const state = {
  tool: 'brush',
  color: '#000000',
  recent: [],
  brush: { size: 8, opacity: 100, smoothing: 50, pressure: true },
  eraser: { size: 30, mode: 'area' },
  pen: { width: 2, fill: false },
  symmetry: false,
}

// Canvas settings that undo and autosave cover: Sheet or Infinite, and the
// scope, an area { x, y, w, h } that Copy, Copy SVG and Send are limited to.
const doc = { mode: 'sheet', scope: null }

// Symmetry mirrors across the scope's centre line, else the sheet's.
const scopeRect = () => new paper.Rectangle(doc.scope.x, doc.scope.y, doc.scope.w, doc.scope.h)
const currentAxis = () => doc.scope ? doc.scope.x + doc.scope.w / 2 : SHEET.w / 2

paper.setup($('stage'))
paper.settings.handleSize = 7
paper.settings.hitTolerance = 4
const project = paper.project
const view = paper.view

const boardLayer = new paper.Layer({ name: '__board' })
const boardRect = new paper.Path.Rectangle({ rectangle: [0, 0, SHEET.w, SHEET.h], fillColor: 'white',
  shadowColor: new paper.Color(0, 0, 0, 0.6), shadowBlur: 24, shadowOffset: [0, 6] })
const overlay = new paper.Layer({ name: '__overlay' })
let scopeMarks = null     // the dimmed surround and frame of the scope
const axisLine = new paper.Path.Line({ from: [SHEET.w / 2, -40], to: [SHEET.w / 2, SHEET.h + 40],
  strokeColor: '#c13cff', strokeWidth: 1, dashArray: [6, 4], strokeScaling: false, visible: false })
const cursorRing = new paper.Path.Circle({ center: [0, 0], radius: 10, strokeColor: '#000',
  strokeWidth: 1, strokeScaling: false, visible: false })
const cursorRing2 = cursorRing.clone()
cursorRing2.strokeColor = '#fff'
cursorRing2.dashArray = [3, 3]
const rubber = new paper.Path({ strokeColor: ACCENT, strokeWidth: 1, strokeScaling: false })

let uidCounter = 1
const nextUid = () => `i${Date.now().toString(36)}${(uidCounter++).toString(36)}`

const contentLayers = () => project.layers.filter(l => l.data.content)
let activeLayer = null

function addLayer(name, above = activeLayer) {
  const layer = new paper.Layer({ name, insert: false })
  layer.data = { content: true, uid: nextUid() }
  layer.insertAbove(above || contentLayers().at(-1) || boardLayer)
  overlay.bringToFront()
  activeLayer = layer
  return layer
}

function layerNameSuggestion(prefix) {
  const taken = new Set(contentLayers().map(l => l.name))
  let n = 1
  while (taken.has(`${prefix} ${n}`)) n++
  return `${prefix} ${n}`
}

function editableLayer() {
  if (!activeLayer || !activeLayer.data.content) return null
  if (activeLayer.locked) { say('This layer is locked. Unlock it in the Layers panel.'); return null }
  if (!activeLayer.visible) { say('This layer is hidden. Show it in the Layers panel.'); return null }
  return activeLayer
}

const hasContent = () => contentLayers().some(l => l.visible && l.children.length > 0)

// ---- symmetry ------------------------------------------------------------------
function mirrored(item, axis) {
  const copy = item.clone({ insert: false })
  copy.scale(-1, 1, new paper.Point(axis, 0))
  return copy
}
// Pairs made before scopes existed mirror across the sheet's centre.
const axisOf = item => item.data?.axis ?? SHEET.w / 2

const findByUid = uid => uid ? project.getItem({ match: it => it.data && it.data.uid === uid }) : null

// Makes `item` and a mirrored copy a linked pair; the copy goes in the same layer.
function addTwin(item) {
  const twin = mirrored(item, axisOf(item))
  twin.data = { ...item.data, uid: nextUid(), twin: item.data.uid }
  item.data.twin = twin.data.uid
  twin.insertAbove(item)
  return twin
}

// Rebuilds an item's linked twin from it after an edit.
function syncTwin(item) {
  const twin = findByUid(item.data.twin)
  if (!twin) { delete item.data.twin; return }
  const fresh = mirrored(item, axisOf(item))
  fresh.data = { ...twin.data }
  fresh.selected = false
  twin.replaceWith(fresh)
}

function unlinkTwin(item) {
  const twin = findByUid(item.data.twin)
  if (twin) delete twin.data.twin
  delete item.data.twin
}

// ---- history (and autosave) ----------------------------------------------------
let current = null
const undoStack = []
const redoStack = []

function snapshot() {
  const layers = contentLayers()
  return JSON.stringify({ layers: layers.map(l => l.exportJSON({ asString: false })),
    active: layers.indexOf(activeLayer), mode: doc.mode, scope: doc.scope })
}

function restore(text) {
  clearSelection()
  for (const l of contentLayers()) l.remove()
  const data = JSON.parse(text)
  let layers = data.layers.map(json => {
    const layer = new paper.Layer({ insert: false })
    layer.importJSON(json)
    layer.data.content = true
    return layer
  })
  let below = boardLayer
  for (const l of layers) { l.insertAbove(below); below = l }
  if (layers.length === 0) layers = [addLayer('Layer 1', boardLayer)]
  activeLayer = layers[Math.max(0, Math.min(data.active, layers.length - 1))] || layers[0]
  overlay.bringToFront()
  doc.mode = data.mode === 'infinite' ? 'infinite' : 'sheet'
  doc.scope = data.scope || null
  refreshCanvas()
}

function commit() {
  if (current !== null) undoStack.push(current)
  if (undoStack.length > HISTORY_LIMIT) undoStack.shift()
  current = snapshot()
  redoStack.length = 0
  autosave()
  refresh()
}

function undo() {
  finishPen()
  if (!undoStack.length) return
  redoStack.push(current)
  current = undoStack.pop()
  restore(current)
  autosave(); refresh()
}

function redo() {
  if (!redoStack.length) return
  undoStack.push(current)
  current = redoStack.pop()
  restore(current)
  autosave(); refresh()
}

let saveTimer = 0
function autosave() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(STORE_KEY, current) } catch (_) { /* full or blocked: fine */ }
  }, 400)
}

// ---- view: zoom and pan --------------------------------------------------------
function zoomAt(factor, viewPoint = view.center.subtract(view.bounds.topLeft).multiply(view.zoom)) {
  const before = view.viewToProject(viewPoint)
  view.zoom = Math.min(32, Math.max(0.05, view.zoom * factor))
  const after = view.viewToProject(viewPoint)
  view.center = view.center.add(before.subtract(after))
  refreshStatus()
}

// The area the view fits to: the scope, else the sheet, else (Infinite) the drawing.
function focusRect() {
  if (doc.scope) return scopeRect()
  if (doc.mode === 'sheet') return new paper.Rectangle(0, 0, SHEET.w, SHEET.h)
  return contentBounds() || new paper.Rectangle(0, 0, SHEET.w, SHEET.h)
}

function fitView() {
  const box = view.viewSize, r = focusRect()
  view.zoom = Math.min(32, Math.max(0.05, Math.min((box.width - 48) / r.width, (box.height - 48) / r.height)))
  view.center = r.center
  refreshStatus()
}

function actualSize() {
  view.zoom = 1
  view.center = focusRect().center
  refreshStatus()
}

// ---- canvas: Sheet or Infinite, and the scope ------------------------------------
function contentBounds() {
  let bounds = null
  for (const layer of contentLayers()) {
    if (!layer.visible) continue
    for (const item of layer.children) bounds = bounds ? bounds.unite(item.bounds) : item.bounds.clone()
  }
  return bounds
}

const roundRect = r => {
  const x = Math.floor(r.x), y = Math.floor(r.y)
  return { x, y, w: Math.ceil(r.x + r.width) - x, h: Math.ceil(r.y + r.height) - y }
}

// What Copy, Copy SVG and Send take: the scope, else the sheet, else the drawing plus a margin.
function exportArea() {
  if (doc.scope) return { ...doc.scope }
  if (doc.mode === 'sheet') return { x: 0, y: 0, w: SHEET.w, h: SHEET.h }
  const b = contentBounds()
  return b ? roundRect(b.expand(80)) : { x: 0, y: 0, w: SHEET.w, h: SHEET.h }
}
const areaName = () => doc.scope ? 'the scope' : doc.mode === 'sheet' ? 'the sheet' : 'the drawing'

function refreshCanvas() {
  boardRect.visible = doc.mode === 'sheet'
  $('stageWrap').classList.toggle('infinite', doc.mode === 'infinite')
  $('modeSheet').setAttribute('aria-pressed', String(doc.mode === 'sheet'))
  $('modeInfinite').setAttribute('aria-pressed', String(doc.mode === 'infinite'))
  scopeMarks?.remove(); scopeMarks = null
  if (doc.scope) {
    const r = scopeRect()
    const shade = new paper.Path.Rectangle({ rectangle: [-1e5, -1e5, 2e5, 2e5], insert: false })
      .subtract(new paper.Path.Rectangle({ rectangle: r, insert: false }), { insert: false })
    shade.fillColor = new paper.Color(0.07, 0.07, 0.07, 0.62)
    const frame = new paper.Path.Rectangle({ rectangle: r, strokeColor: ACCENT, strokeWidth: 1.5,
      dashArray: [7, 4], strokeScaling: false, insert: false })
    scopeMarks = new paper.Group({ children: [shade, frame], insert: false })
    overlay.insertChild(0, scopeMarks)
  }
  const x = currentAxis()
  const [top, bottom] = doc.scope ? [doc.scope.y, doc.scope.y + doc.scope.h]
    : doc.mode === 'sheet' ? [-40, SHEET.h + 40] : [-1e5, 1e5]
  axisLine.firstSegment.point = new paper.Point(x, top)
  axisLine.lastSegment.point = new paper.Point(x, bottom)
  refreshStatus()
}

function setMode(mode) {
  if (doc.mode === mode) return
  doc.mode = mode
  refreshCanvas(); commit(); fitView()
  say(mode === 'infinite'
    ? 'Infinite canvas: draw anywhere. Copy and Send take the whole drawing, or the scope if you set one (S).'
    : 'Sheet: a 1200 × 1600 px page. Copy and Send take the sheet, or the scope if you set one (S).')
}

function clearScope() {
  if (!doc.scope) return
  doc.scope = null
  refreshCanvas(); commit()
  say('Scope cleared. Copy and Send take ' + areaName() + ' again.')
}

// ---- selection -------------------------------------------------------------------
let selection = []        // items selected by Move
let directPath = null     // path being edited by Direct Select

function clearSelection() {
  for (const it of selection) it.bounds.selected = false
  selection = []
  if (directPath) directPath.selected = false
  directPath = null
  project.deselectAll()
}

function select(items) {
  clearSelection()
  selection = items.filter(Boolean)
  for (const it of selection) it.bounds.selected = true
}

// Topmost item under a point, in visible, unlocked content layers.
function hitItem(point, options = {}) {
  const hit = project.hitTest(point, {
    fill: true, stroke: true, segments: !!options.segments, handles: !!options.handles,
    tolerance: 6 / view.zoom,
    match: res => {
      const layer = res.item.layer
      return layer && layer.data.content && layer.visible && !layer.locked
    },
  })
  return hit
}

// The child of a layer that holds a hit item (a pasted SVG group moves as one).
function topItem(item) {
  while (item.parent && !(item.parent instanceof paper.Layer)) item = item.parent
  return item
}

// ---- stroke building (brush and eraser) ------------------------------------------
function outlinePath(points, options) {
  const outline = getStroke(points, options)
  if (outline.length < 3) return null
  const d = ['M', outline[0][0].toFixed(2), outline[0][1].toFixed(2), 'Q']
  for (let i = 0; i < outline.length; i++) {
    const [x0, y0] = outline[i], [x1, y1] = outline[(i + 1) % outline.length]
    d.push(x0.toFixed(2), y0.toFixed(2), ((x0 + x1) / 2).toFixed(2), ((y0 + y1) / 2).toFixed(2))
  }
  d.push('Z')
  const item = paper.PathItem.create(d.join(' '))
  item.remove()   // created detached; the caller decides where it goes
  return item
}

function brushOptions(isPen, last) {
  const b = state.brush
  return {
    size: b.size, thinning: b.pressure ? 0.6 : 0, smoothing: 0.5,
    streamline: 0.15 + (b.smoothing / 100) * 0.8,
    simulatePressure: b.pressure && !isPen, last,
  }
}

function eraserOptions(last) {
  return { size: state.eraser.size, thinning: 0, smoothing: 0.5, streamline: 0.3, simulatePressure: false, last }
}

// ---- tools -------------------------------------------------------------------------
// Each tool: { down(e), move(e), drag(e), up(e), cursor, key? }. `e.point` is in
// sheet coordinates, `e.pressure`, `e.isPen`, `e.alt`, `e.shift`, `e.viewPoint`.

const tools = {}

tools.brush = (() => {
  let points = null, live = null, liveTwin = null, layer = null, isPen = false
  function render(last) {
    const shape = outlinePath(points, brushOptions(isPen, last))
    live?.remove(); liveTwin?.remove(); live = liveTwin = null
    if (!shape) return
    shape.fillColor = state.color
    shape.opacity = state.brush.opacity / 100
    shape.data = { kind: 'brush', uid: nextUid(), axis: currentAxis() }
    layer.addChild(shape)
    live = shape
    if (state.symmetry) liveTwin = addTwin(shape)
  }
  return {
    cursor: 'none',
    down(e) {
      layer = editableLayer(); if (!layer) return
      isPen = e.isPen
      points = [[e.point.x, e.point.y, e.pressure]]
      render(false)
    },
    drag(e) {
      if (!points) return
      for (const p of e.samples) points.push([p.x, p.y, p.pressure])
      render(false)
    },
    up() {
      if (!points) return
      render(true)
      points = null; live = liveTwin = null
      commit()
    },
  }
})()

tools.eraser = (() => {
  let points = null, preview = null, layer = null
  function shapeFor(last) { return outlinePath(points, eraserOptions(last)) }
  function showPreview() {
    preview?.remove(); preview = null
    const s = shapeFor(false); if (!s) return
    const group = new paper.Group({ insert: false })
    group.addChild(s)
    if (state.symmetry) group.addChild(mirrored(s, currentAxis()))
    group.fillColor = new paper.Color(1, 0.3, 0.3, 0.35)
    overlay.addChild(group)
    preview = group
  }
  const touches = (item, shape) => item instanceof paper.Raster ||
    (item.intersects ? item.intersects(shape) : true) || shape.contains(item.bounds.center)
  let skippedPicture = false
  function eraseWith(shape, container = layer) {
    for (const item of [...container.children]) {
      if (!item.bounds.intersects(shape.bounds)) continue
      if (state.eraser.mode === 'object') {
        if (touches(item, shape)) { unlinkTwin(item); item.remove() }
        continue
      }
      if (item instanceof paper.Group) { eraseWith(shape, item); continue }   // a pasted SVG: erase inside it
      if (item instanceof paper.Raster) { skippedPicture = true; continue }
      if (!(item instanceof paper.PathItem)) continue
      unlinkTwin(item)
      if (item.fillColor && item.closed !== false) {
        const result = item.subtract(shape, { insert: false })
        if (!result || Math.abs(result.area) < 0.5) item.remove()
        else { result.data = { ...item.data }; item.replaceWith(result) }
      } else {
        eraseStroke(item, shape)
      }
    }
  }
  // Cuts an open (stroked) path where the eraser crosses it and drops the pieces inside.
  function eraseStroke(path, shape) {
    if (path instanceof paper.CompoundPath) { if (path.intersects(shape)) path.remove(); return }
    const crossings = path.getIntersections(shape)
    if (!crossings.length) {
      if (shape.contains(path.getPointAt(path.length / 2))) path.remove()
      return
    }
    if (path.closed) {
      path.splitAt(crossings[0])   // opens a closed outline at the first crossing
      if (path.closed) return
      return eraseStroke(path, shape)
    }
    const offsets = crossings.map(c => c.offset).sort((a, b) => b - a)
    const pieces = [path]
    for (const offset of offsets) {
      const rest = path.splitAt(offset)
      if (rest) pieces.push(rest)
    }
    for (const piece of pieces) {
      if (piece.length < 0.5 || shape.contains(piece.getPointAt(piece.length / 2))) piece.remove()
      else piece.data = { ...piece.data, uid: nextUid() }
    }
  }
  return {
    cursor: 'none',
    down(e) { layer = editableLayer(); if (!layer) return; points = [[e.point.x, e.point.y, 0.5]]; showPreview() },
    drag(e) { if (!points) return; for (const p of e.samples) points.push([p.x, p.y, 0.5]); showPreview() },
    up() {
      if (!points) return
      preview?.remove(); preview = null
      const shape = shapeFor(true)
      skippedPicture = false
      if (shape) {
        eraseWith(shape)
        if (state.symmetry) eraseWith(mirrored(shape, currentAxis()))
      }
      points = null
      commit()
      if (skippedPicture) say('Area erasing skips pictures. Switch the eraser to Object to remove one.')
    },
  }
})()

tools.pen = (() => {
  let path = null, twin = null, dragging = null, closing = false, layer = null
  const nearFirst = p => path && path.segments.length > 1 &&
    path.firstSegment.point.getDistance(p) < 8 / view.zoom
  function updateTwin() {
    twin?.remove(); twin = null
    if (path && state.symmetry) {
      twin = mirrored(path, currentAxis()); twin.selected = false; overlay.addChild(twin)
    }
  }
  function updateRubber(p) {
    rubber.removeSegments()
    if (!path || !p) return
    const last = path.lastSegment
    rubber.add(new paper.Segment(last.point, null, last.handleOut), new paper.Segment(p))
  }
  function finish() {
    rubber.removeSegments()
    twin?.remove(); twin = null
    if (!path) return
    const done = path; path = null; dragging = null; closing = false
    done.selected = false
    if (done.segments.length < 2) { done.remove(); refresh(); return }
    done.data = { kind: 'pen', uid: nextUid(), axis: currentAxis() }
    if (state.symmetry) addTwin(done)
    commit()
  }
  return {
    cursor: 'crosshair',
    finish,
    down(e) {
      if (!path) {
        layer = editableLayer(); if (!layer) return
        path = new paper.Path({ strokeColor: state.color, strokeWidth: state.pen.width,
          strokeCap: 'round', strokeJoin: 'round', fillColor: state.pen.fill ? state.color : null })
        layer.addChild(path)
        path.add(e.point)
        dragging = path.lastSegment
      } else if (nearFirst(e.point)) {
        path.closed = true
        closing = true
        dragging = path.firstSegment
      } else {
        path.add(e.point)
        dragging = path.lastSegment
      }
      path.selected = true
      updateRubber(null); updateTwin()
    },
    drag(e) {
      if (!dragging) return
      const v = e.point.subtract(dragging.point)
      if (closing) { dragging.handleIn = v.multiply(-1); if (!e.alt) dragging.handleOut = v }
      else { dragging.handleOut = v; if (!e.alt) dragging.handleIn = v.multiply(-1) }
      updateTwin()
    },
    up() { dragging = null; if (closing) finish() },
    move(e) {
      updateRubber(e.point)
      $('stage').style.cursor = nearFirst(e.point) ? 'cell' : 'crosshair'
    },
  }
})()
function finishPen() { tools.pen.finish() }

tools.direct = (() => {
  let target = null, kind = null, segment = null, last = null, moved = false
  return {
    cursor: 'default',
    down(e) {
      const hit = hitItem(e.point, { segments: true, handles: true })
      if (directPath) directPath.selected = false
      target = null; segment = null; kind = null; moved = false
      if (!hit || !(hit.item instanceof paper.Path)) { directPath = null; return }
      target = hit.item; directPath = target; last = e.point
      if (hit.type === 'segment') { kind = 'point'; segment = hit.segment; target.selected = false; segment.selected = true }
      else if (hit.type === 'handle-in' || hit.type === 'handle-out') {
        kind = hit.type; segment = hit.segment; target.selected = false; segment.selected = true
      } else { kind = 'path'; target.selected = true }
    },
    drag(e) {
      if (!target) return
      const delta = e.point.subtract(last); last = e.point; moved = true
      if (kind === 'point') segment.point = segment.point.add(delta)
      else if (kind === 'path') target.position = target.position.add(delta)
      else {
        const own = kind === 'handle-in' ? 'handleIn' : 'handleOut'
        const other = kind === 'handle-in' ? 'handleOut' : 'handleIn'
        segment[own] = segment[own].add(delta)
        if (!e.alt && !segment[other].isZero()) {
          segment[other] = segment[own].normalize(-segment[other].length)
        }
      }
      const owner = topItem(target)
      if (owner.data.twin) syncTwin(owner)
    },
    up() { if (target && moved) commit(); target = null },
    remove() {
      if (!directPath) return false
      const owner = topItem(directPath)
      unlinkTwin(owner); owner.remove(); directPath = null; commit(); return true
    },
  }
})()

tools.move = (() => {
  let last = null, moved = false
  function twinsOf(items) {
    const set = new Set(items)
    return items.map(it => findByUid(it.data.twin)).filter(t => t && !set.has(t))
  }
  function shift(items, delta) {
    for (const it of items) it.position = it.position.add(delta)
    for (const t of twinsOf(items)) t.position = t.position.add(new paper.Point(-delta.x, delta.y))
  }
  return {
    cursor: 'default',
    down(e) {
      const hit = hitItem(e.point)
      moved = false; last = e.point
      if (!hit) { clearSelection(); refresh(); return }
      const item = topItem(hit.item)
      if (e.shift) select(selection.includes(item) ? selection.filter(i => i !== item) : [...selection, item])
      else if (!selection.includes(item)) select([item])
      refresh()
    },
    drag(e) {
      if (!selection.length) return
      const delta = e.point.subtract(last); last = e.point; moved = true
      shift(selection, delta)
    },
    up() { if (moved) commit() },
    nudge(dx, dy) { if (!selection.length) return false; shift(selection, new paper.Point(dx, dy)); commit(); return true },
    remove() {
      if (!selection.length) return false
      for (const it of selection) { unlinkTwin(it); it.remove() }
      selection = []; commit(); return true
    },
  }
})()

tools.eyedropper = {
  cursor: 'copy',
  down(e) {
    const hit = hitItem(e.point)
    if (!hit) { setColor('#ffffff'); return }
    const item = hit.item
    if (item instanceof paper.Raster) {
      const local = item.globalToLocal(e.point).add(new paper.Point(item.width / 2, item.height / 2))
      setColor(item.getPixel(local).toCSS(true))
    } else {
      const c = (hit.type === 'stroke' ? item.strokeColor : item.fillColor) || item.strokeColor || item.fillColor
      if (c) setColor(c.toCSS(true))
    }
  },
}

tools.hand = (() => {
  let lastView = null
  return {
    cursor: 'grab',
    down(e) { lastView = e.viewPoint; $('stage').style.cursor = 'grabbing' },
    drag(e) {
      if (!lastView) return
      const d = e.viewPoint.subtract(lastView).divide(view.zoom)
      view.center = view.center.subtract(d); lastView = e.viewPoint
    },
    up() { lastView = null; $('stage').style.cursor = 'grab' },
  }
})()

tools.scope = (() => {
  let from = null, before = null, moving = false, last = null
  return {
    cursor: 'crosshair',
    down(e) {
      before = doc.scope ? { ...doc.scope } : null
      if (doc.scope && scopeRect().contains(e.point)) { moving = true; last = e.point }
      else from = e.point
    },
    drag(e) {
      if (moving) {
        const d = e.point.subtract(last); last = e.point
        doc.scope = { ...doc.scope, x: doc.scope.x + d.x, y: doc.scope.y + d.y }
      } else if (from) {
        doc.scope = roundRect(new paper.Rectangle(from, e.point))
      }
      refreshCanvas()
    },
    up() {
      const drew = !!from
      if (drew && doc.scope && (doc.scope.w < 8 || doc.scope.h < 8)) doc.scope = before
      if (moving && doc.scope) doc.scope = roundRect(scopeRect())
      from = null; moving = false
      refreshCanvas()
      if (JSON.stringify(before) === JSON.stringify(doc.scope)) return
      commit()
      if (drew) { fitView(); say(`Scoped to ${doc.scope.w} × ${doc.scope.h} px. Copy and Send now take only this area.`) }
      renderOptions()
    },
  }
})()

tools.zoom = {
  cursor: 'zoom-in',
  down(e) { zoomAt(e.alt ? 0.5 : 2, e.viewPoint) },
}

const TOOL_LIST = [
  { id: 'move', key: 'v', name: 'Move', hint: 'Click to select, Shift-click to add, drag to move. Arrows nudge, Delete removes.' },
  { id: 'direct', key: 'a', name: 'Direct Selection', hint: 'Drag points or curve handles. Alt-drag a handle to make a corner. Delete removes the path.' },
  { id: 'pen', key: 'p', name: 'Pen', hint: 'Click for corners, drag for curves (Alt for a one-sided handle). Click the first point to close; Enter or Esc to finish.' },
  { id: 'brush', key: 'b', name: 'Brush', hint: '[ and ] change the size. Pressure works with a stylus.' },
  { id: 'eraser', key: 'e', name: 'Eraser', hint: 'Area cuts strokes and shapes; Object removes whatever you touch.' },
  { id: 'eyedropper', key: 'i', name: 'Eyedropper', hint: 'Click a line, shape or picture to take its colour.' },
  { id: 'hand', key: 'h', name: 'Hand', hint: 'Drag to pan. Hold Space with any tool to pan.' },
  { id: 'scope', key: 's', name: 'Scope', hint: 'Drag to frame an area: the view focuses on it, and Copy, Copy SVG and Send take only what is inside. Drag inside the frame to move it.' },
  { id: 'zoom', key: 'z', name: 'Zoom', hint: 'Click to zoom in, Alt-click to zoom out. Ctrl/Cmd + scroll or pinch also zooms.' },
]

function setTool(id) {
  if (state.tool === 'pen' && id !== 'pen') finishPen()
  if (id !== 'move' && id !== 'direct') clearSelection()
  state.tool = id
  rubber.removeSegments()
  refreshCursor()
  renderTools(); renderOptions()
}

// ---- pointer input -----------------------------------------------------------------
const stage = $('stage')
let pointerDown = false
let spacePan = false
let panFrom = null
const capture = ev => { try { stage.setPointerCapture(ev.pointerId) } catch (_) { /* pointer already gone */ } }

function toEvent(ev, samples) {
  const viewPoint = new paper.Point(ev.offsetX, ev.offsetY)
  const isPen = ev.pointerType === 'pen'
  const pressure = isPen ? Math.max(0.05, ev.pressure) : 0.5
  const pts = (samples && samples.length ? samples : [ev]).map(s => {
    const p = view.viewToProject(new paper.Point(s.offsetX, s.offsetY))
    p.pressure = isPen ? Math.max(0.05, s.pressure) : 0.5
    return p
  })
  return { point: view.viewToProject(viewPoint), viewPoint, isPen, pressure, samples: pts,
    alt: ev.altKey, shift: ev.shiftKey }
}

stage.addEventListener('pointerdown', ev => {
  if (ev.button === 1 || spacePan) {               // middle button or Space: pan
    panFrom = new paper.Point(ev.offsetX, ev.offsetY); capture(ev); return
  }
  if (ev.button !== 0) return
  capture(ev)
  pointerDown = true
  tools[state.tool].down?.(toEvent(ev))
})

stage.addEventListener('pointermove', ev => {
  const e = toEvent(ev, ev.getCoalescedEvents ? ev.getCoalescedEvents() : null)
  $('cursorLabel').textContent = `X ${Math.round(e.point.x)}  Y ${Math.round(e.point.y)}`
  if (panFrom) {
    view.center = view.center.subtract(e.viewPoint.subtract(panFrom).divide(view.zoom)); panFrom = e.viewPoint; return
  }
  placeRing(e.point)
  if (pointerDown) tools[state.tool].drag?.(e)
  else tools[state.tool].move?.(e)
})

function endPointer(ev) {
  if (panFrom) { panFrom = null; return }
  if (!pointerDown) return
  pointerDown = false
  tools[state.tool].up?.(toEvent(ev))
}
stage.addEventListener('pointerup', endPointer)
stage.addEventListener('pointercancel', endPointer)
stage.addEventListener('pointerleave', () => { cursorRing.visible = cursorRing2.visible = false })
stage.addEventListener('dblclick', () => { if (state.tool === 'pen') finishPen() })

stage.addEventListener('wheel', ev => {
  ev.preventDefault()
  if (ev.ctrlKey || ev.metaKey) {
    zoomAt(Math.exp(-ev.deltaY * 0.01), new paper.Point(ev.offsetX, ev.offsetY))
  } else {
    view.center = view.center.add(new paper.Point(ev.deltaX, ev.deltaY).divide(view.zoom))
  }
}, { passive: false })

function placeRing(point) {
  const show = (state.tool === 'brush' || state.tool === 'eraser') && !spacePan
  cursorRing.visible = cursorRing2.visible = show
  if (!show) return
  const r = (state.tool === 'brush' ? state.brush.size : state.eraser.size) / 2
  for (const ring of [cursorRing, cursorRing2]) {
    ring.scale(Math.max(r, 0.5) / (ring.bounds.width / 2 || 1))
    ring.position = point
  }
}

function refreshCursor() {
  stage.style.cursor = spacePan ? 'grab' : tools[state.tool].cursor
  axisLine.visible = state.symmetry
}

// ---- keyboard -------------------------------------------------------------------------
// True while a text field or menu has the keyboard (sliders and buttons don't).
const typing = () => {
  const el = document.activeElement
  if (!el) return false
  if (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true
  return el.tagName === 'INPUT' && /^(text|search|number|)$/.test(el.getAttribute('type') || '')
}

document.addEventListener('keydown', ev => {
  const mod = ev.metaKey || ev.ctrlKey
  const key = ev.key.toLowerCase()
  if (typing()) { if (ev.key === 'Escape') document.activeElement.blur(); return }

  if (key === ' ' && !spacePan) { spacePan = true; refreshCursor(); ev.preventDefault(); return }
  if (mod && key === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); return }
  if (mod && key === 'y') { ev.preventDefault(); redo(); return }
  if (mod && (key === '=' || key === '+')) { ev.preventDefault(); zoomAt(1.25); return }
  if (mod && key === '-') { ev.preventDefault(); zoomAt(0.8); return }
  if (mod && key === '0') { ev.preventDefault(); fitView(); return }
  if (mod && key === '1') { ev.preventDefault(); actualSize(); return }
  if (mod && key === 'c') { ev.preventDefault(); ev.shiftKey ? copySvg() : copyPng(); return }
  if (mod) return

  if (ev.key === 'Enter' || ev.key === 'Escape') {
    if (state.tool === 'pen') finishPen()
    else { clearSelection(); refresh() }
    return
  }
  if (ev.key === 'Delete' || ev.key === 'Backspace') {
    ev.preventDefault()
    if (!tools.move.remove()) tools.direct.remove()
    return
  }
  const arrows = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }
  if (arrows[key]) {
    const [dx, dy] = arrows[key], step = ev.shiftKey ? 10 : 1
    if (tools.move.nudge(dx * step, dy * step)) ev.preventDefault()
    return
  }
  if (key === '[' || key === ']') {
    const target = state.tool === 'eraser' ? state.eraser : state.brush
    const step = target.size < 10 ? 1 : target.size < 50 ? 5 : 10
    target.size = Math.max(1, Math.min(300, target.size + (key === ']' ? step : -step)))
    renderOptions(); return
  }
  if (key === 'x') { setColor(state.color.toLowerCase() === '#ffffff' ? '#000000' : '#ffffff'); return }
  if (key === 'd') { setColor('#000000'); return }
  const tool = TOOL_LIST.find(t => t.key === key)
  if (tool) setTool(tool.id)
})

document.addEventListener('keyup', ev => {
  if (ev.key === ' ') { spacePan = false; panFrom = null; refreshCursor() }
})

// ---- paste and drop -------------------------------------------------------------------
const SVG_TEXT = /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i

// Pasted work goes into the scope, else the sheet, else (Infinite) the middle of the view.
function fitIntoSheet(item) {
  const area = doc.scope ? scopeRect()
    : doc.mode === 'sheet' ? new paper.Rectangle(0, 0, SHEET.w, SHEET.h) : view.bounds
  const margin = Math.min(40, area.width / 10)
  const scale = Math.min(1, (area.width - margin * 2) / item.bounds.width, (area.height - margin * 2) / item.bounds.height)
  if (scale < 1) item.scale(scale)
  item.position = area.center
}

function placeSvg(text) {
  const item = project.importSVG(text, { insert: false, expandShapes: true })
  if (!item) throw new Error('unreadable SVG')
  addLayer(layerNameSuggestion('SVG'))
  activeLayer.addChild(item)
  // An imported SVG often starts with an invisible clip/background rect; keep it as is.
  fitIntoSheet(item)
  item.data = { kind: 'svg', uid: nextUid() }
  commit()
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('unreadable image'))
    img.src = src
  })
}

async function placeRaster(file) {
  const url = URL.createObjectURL(file)
  try {
    const img = await loadImage(url)
    const s = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
    const c = document.createElement('canvas')
    c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s)
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
    const src = c.toDataURL('image/png')
    await loadImage(src)
    const raster = new paper.Raster({ source: src, insert: false })
    await new Promise(r => { if (raster.loaded) r(); else raster.onLoad = r })
    addLayer(layerNameSuggestion('Image'))
    activeLayer.addChild(raster)
    raster.data = { kind: 'image', uid: nextUid() }
    // Show the picture at sheet scale: a 2400 px render fills the sheet, not 2× it.
    fitIntoSheet(raster)
    commit()
  } finally {
    URL.revokeObjectURL(url)
  }
}

function place(task) {
  say('Placing…')
  Promise.resolve().then(task)
    .then(() => say('Placed on a new layer: draw over it, or move it with V.'))
    .catch(() => say('That file could not be read as an image or SVG.'))
}

function placeFile(file) {
  if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) return file.text().then(placeSvg)
  return placeRaster(file)
}

document.addEventListener('paste', ev => {
  const data = ev.clipboardData; if (!data) return
  const item = [...data.items].find(i => i.kind === 'file' && i.type.startsWith('image/'))
  const text = data.getData('text/plain')
  if (item) { ev.preventDefault(); place(() => placeFile(item.getAsFile())); return }
  if (typing()) return
  if (SVG_TEXT.test(text)) { ev.preventDefault(); place(() => placeSvg(text)) }
})

const wrap = $('stageWrap')
wrap.addEventListener('dragover', ev => { ev.preventDefault(); wrap.classList.add('dropping') })
wrap.addEventListener('dragleave', () => wrap.classList.remove('dropping'))
wrap.addEventListener('drop', ev => {
  ev.preventDefault(); wrap.classList.remove('dropping')
  const file = [...ev.dataTransfer.files].find(f => f.type.startsWith('image/') || /\.svg$/i.test(f.name))
  if (file) place(() => placeFile(file)); else say('Drop an image or an SVG file.')
})

// ---- export: SVG and PNG ----------------------------------------------------------------
function toSvg() {
  const area = exportArea(), box = new paper.Rectangle(area.x, area.y, area.w, area.h)
  const parts = []
  for (const layer of contentLayers()) {
    if (!layer.visible) continue
    // Only what reaches into the area travels; the viewBox crops the rest.
    const copy = layer.clone({ insert: false, deep: false })
    for (const item of layer.children) if (item.bounds.intersects(box)) copy.addChild(item.clone({ insert: false }))
    if (copy.children.length) parts.push(copy.exportSVG({ asString: true, precision: 2 }))
  }
  // Drop Paper.js bookkeeping so the file opens cleanly in Illustrator and Figma.
  const body = parts.join('')
    .replace(/ data-paper-data="[^"]*"/g, '')
    .replace(/ xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, '')
    .replace(/ stroke-width="none"/g, '')
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ` +
    `width="${area.w}" height="${area.h}" viewBox="${area.x} ${area.y} ${area.w} ${area.h}">` +
    `<rect x="${area.x}" y="${area.y}" width="${area.w}" height="${area.h}" fill="#ffffff"/>${body}</svg>`
}

async function toPngCanvas() {
  const area = exportArea()
  const scale = Math.min(2, 8000 / Math.max(area.w, area.h))   // 2×, capped at 8000 px a side
  const svg = toSvg()
  const img = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg))
  const c = document.createElement('canvas')
  c.width = Math.round(area.w * scale); c.height = Math.round(area.h * scale)
  const g = c.getContext('2d')
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height)
  g.drawImage(img, 0, 0, c.width, c.height)
  return c
}
const toPngBlob = () => toPngCanvas().then(c => new Promise(r => c.toBlob(r, 'image/png')))

async function copyPng() {
  if (!hasContent()) { say('Nothing to copy yet.'); return }
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': toPngBlob() })])
    say(`Copied ${areaName()} as a PNG.`)
  } catch (_) { say('This browser blocked copying the image. Use Copy SVG or Send.') }
}

async function copySvg() {
  if (!hasContent()) { say('Nothing to copy yet.'); return }
  try { await navigator.clipboard.writeText(toSvg()); say(`Copied ${areaName()} as SVG.`) }
  catch (_) { say('This browser blocked copying. Use Send.') }
}

// Send: to the project through the drampt server, or (test page) to whatever
// `window.dramptSend` does.
async function send() {
  finishPen()
  if (!hasContent()) { say('Draw or paste something first.'); return }
  const button = $('send')
  button.disabled = true
  say('Sending…')
  try {
    if (window.dramptSend) { await window.dramptSend({ toSvg, toPngBlob, note: $('note').value.trim(), say }); return }
    const png = (await toPngCanvas()).toDataURL('image/png').split(',')[1]
    const res = await fetch('/send', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ png, svg: toSvg(), note: $('note').value }) })
    if (!res.ok) throw new Error(String(res.status))
    const saved = await res.json()
    say(`Sent. Saved ${saved.png} and .svg in your project.`)
    $('note').value = ''
  } catch (_) {
    say('Not sent: is Claude Code still open? Your sheet is still here.')
  } finally {
    button.disabled = false
  }
}

// ---- UI: tools strip ---------------------------------------------------------------------
const ICONS = {
  move: '<path d="M5 3l12 8-5.5 1.2L15 19l-2.2 1-3.4-6.6L5 17z" fill="currentColor"/>',
  direct: '<path d="M5 3l12 8-5.5 1.2L15 19l-2.2 1-3.4-6.6L5 17z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  pen: '<path d="M12 3l6 9-3 7H9l-3-7z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><path d="M12 3v7.4M9 21h6" stroke="currentColor" stroke-width="1.6"/>',
  brush: '<path d="M20 3c-4 2-8.5 6.5-10.5 10l1.5 1.5C14.5 12.5 19 8 21 4z" fill="currentColor"/><path d="M8.5 14c-2 0-3.5 1.5-3.5 3.5 0 1.2-.6 2-2 2.5 3 1 6.5.2 7-2.5.3-1.6-.2-2.7-1.5-3.5z" fill="currentColor"/>',
  eraser: '<path d="M3 15l9-9 7 7-6 6H8z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M7.5 10.5l7 7" stroke="currentColor" stroke-width="1.6"/><path d="M13 19h8" stroke="currentColor" stroke-width="1.6"/>',
  eyedropper: '<path d="M14.5 5.5l4 4M16.5 3.5a2.1 2.1 0 013 3l-2 2-3-3z" fill="currentColor" stroke="currentColor" stroke-width="1.2"/><path d="M13.5 6.5l-8 8-1 4 4-1 8-8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  hand: '<path d="M8 12V5.5a1.5 1.5 0 013 0V11m0-6.5a1.5 1.5 0 013 0V11m0-5a1.5 1.5 0 013 0v7c0 4-2.5 7-6.5 7S5 17.5 4 15l-1-3a1.5 1.5 0 012.6-1.4L8 13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  scope: '<path d="M7 3v4H3M17 3v4h4M7 21v-4H3M17 21v-4h4" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="9" y="9" width="6" height="6" fill="none" stroke="currentColor" stroke-width="1.3" stroke-dasharray="2 1.5"/>',
  zoom: '<circle cx="10" cy="10" r="6" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M14.5 14.5L20 20M7.5 10h5M10 7.5v5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  eye: '<path d="M1.5 8S4 3 8 3s6.5 5 6.5 5S12 13 8 13 1.5 8 1.5 8z" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="8" cy="8" r="2" fill="currentColor"/>',
  lock: '<rect x="3" y="7" width="10" height="7" rx="1" fill="currentColor"/><path d="M5 7V5a3 3 0 016 0v2" fill="none" stroke="currentColor" stroke-width="1.4"/>',
  plus: '<path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.5"/>',
  trash: '<path d="M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.7 9h5.6l.7-9" fill="none" stroke="currentColor" stroke-width="1.3"/>',
  up: '<path d="M8 3l-4.5 5h3V13h3V8h3z" fill="currentColor"/>',
  down: '<path d="M8 13l-4.5-5h3V3h3v5h3z" fill="currentColor"/>',
}
const icon = (name, box = 24) => `<svg viewBox="0 0 ${box} ${box}" aria-hidden="true">${ICONS[name]}</svg>`

function renderTools() {
  const strip = $('tools')
  strip.innerHTML = ''
  TOOL_LIST.forEach((t, i) => {
    if (i === 2 || i === 5) strip.insertAdjacentHTML('beforeend', '<span class="divider"></span>')
    const b = document.createElement('button')
    b.id = `tool-${t.id}`
    b.innerHTML = icon(t.id)
    b.title = `${t.name} (${t.key.toUpperCase()})`
    b.setAttribute('aria-label', t.name)
    b.setAttribute('aria-pressed', String(state.tool === t.id))
    b.addEventListener('click', () => setTool(t.id))
    strip.appendChild(b)
  })
  const chip = document.createElement('button')
  chip.className = 'chip'
  chip.title = 'Colour (D black, X black/white)'
  chip.style.background = state.color
  chip.addEventListener('click', () => $('colorInput')?.click())
  strip.appendChild(chip)
}

// ---- UI: options bar -----------------------------------------------------------------------
function slider(label, value, min, max, unit, onInput, id) {
  return { label, value, min, max, unit, onInput, id }
}

function renderOptions() {
  const bar = $('options')
  bar.innerHTML = ''
  const t = TOOL_LIST.find(x => x.id === state.tool)
  const add = html => { bar.insertAdjacentHTML('beforeend', html); return bar.lastElementChild }
  add(`<span class="toolname">${t.name}</span>`)

  const sliders = []
  if (t.id === 'brush') {
    sliders.push(slider('Size', state.brush.size, 1, 300, 'px', v => { state.brush.size = v }, 'opt-size'))
    sliders.push(slider('Opacity', state.brush.opacity, 5, 100, '%', v => { state.brush.opacity = v }, 'opt-opacity'))
    sliders.push(slider('Smoothing', state.brush.smoothing, 0, 100, '%', v => { state.brush.smoothing = v }, 'opt-smoothing'))
  }
  if (t.id === 'eraser') sliders.push(slider('Size', state.eraser.size, 1, 300, 'px', v => { state.eraser.size = v }, 'opt-size'))
  if (t.id === 'pen') sliders.push(slider('Stroke', state.pen.width, 0.5, 40, 'px', v => { state.pen.width = v }, 'opt-stroke'))

  for (const s of sliders) {
    const el = add(`<label for="${s.id}">${s.label} <input type="range" id="${s.id}" min="${s.min}" max="${s.max}" step="${s.min < 1 ? 0.5 : 1}" value="${s.value}"><span class="val">${s.value}${s.unit}</span></label>`)
    const input = el.querySelector('input'), val = el.querySelector('.val')
    input.addEventListener('input', () => { const v = Number(input.value); s.onInput(v); val.textContent = `${v}${s.unit}` })
  }

  if (t.id === 'brush') {
    const b = add(`<button id="opt-pressure" class="text" aria-pressed="${state.brush.pressure}" title="Line width follows stylus pressure and speed">Pressure</button>`)
    b.addEventListener('click', () => { state.brush.pressure = !state.brush.pressure; renderOptions() })
  }
  if (t.id === 'eraser') {
    const el = add(`<label for="opt-mode">Mode <select id="opt-mode"><option value="area">Area</option><option value="object">Object</option></select></label>`)
    const sel = el.querySelector('select'); sel.value = state.eraser.mode
    sel.addEventListener('change', () => { state.eraser.mode = sel.value })
  }
  if (t.id === 'pen') {
    const b = add(`<button id="opt-fill" class="text" aria-pressed="${state.pen.fill}" title="Fill closed shapes with the current colour">Fill</button>`)
    b.addEventListener('click', () => { state.pen.fill = !state.pen.fill; renderOptions() })
  }
  if (t.id === 'brush' || t.id === 'eraser' || t.id === 'pen') {
    add('<span class="sep"></span>')
    const b = add(`<button id="opt-symmetry" class="text" aria-pressed="${state.symmetry}" title="Butterfly symmetry: mirror across the vertical centre line">⟷ Symmetry</button>`)
    b.addEventListener('click', () => { state.symmetry = !state.symmetry; refreshCursor(); renderOptions() })
  }
  if (t.id === 'scope') {
    add(`<span class="readout">${doc.scope ? `${doc.scope.w} × ${doc.scope.h} px` : 'No scope set'}</span>`)
    const fit = add('<button id="opt-scope-fit" class="text" title="Fit the view to the scope (Ctrl/Cmd+0)">Fit view</button>')
    fit.disabled = !doc.scope; fit.addEventListener('click', fitView)
    const clear = add('<button id="opt-scope-clear" class="text" title="Remove the scope">Clear scope</button>')
    clear.disabled = !doc.scope; clear.addEventListener('click', () => { clearScope(); renderOptions() })
  }
  if (t.id === 'hand' || t.id === 'zoom') {
    add('<button id="opt-fit" class="text" title="Fit the view (Ctrl/Cmd+0)">Fit</button>').addEventListener('click', fitView)
    add('<button id="opt-100" class="text" title="Actual size (Ctrl/Cmd+1)">100%</button>').addEventListener('click', actualSize)
  }
  add('<span class="sep"></span>')
  add(`<span class="hint">${t.hint}</span>`)
}

// ---- UI: colour panel ------------------------------------------------------------------------
function setColor(css) {
  const c = new paper.Color(css)
  state.color = c.toCSS(true)
  state.recent = [state.color, ...state.recent.filter(x => x !== state.color)].slice(0, 10)
  renderColor(); renderTools()
  // Recolour what is selected, as Illustrator does.
  const items = selection.length ? selection : directPath ? [directPath] : []
  if (items.length) {
    for (const it of items) {
      if (it.data.kind === 'brush' || (it.fillColor && !it.strokeColor)) it.fillColor = state.color
      else { it.strokeColor = state.color; if (it.fillColor) it.fillColor = state.color }
      if (it.data.twin) syncTwin(it)
    }
    commit()
  }
}

function renderColor() {
  const panel = $('colorPanel')
  panel.innerHTML = `
    <div class="colorRow">
      <input type="color" id="colorInput" value="${state.color}" aria-label="Colour picker">
      <input type="text" id="hexInput" value="${state.color}" maxlength="7" aria-label="Hex colour" spellcheck="false">
    </div>
    <div class="swatches" id="swatches"></div>
    ${state.recent.length ? '<span class="swatchLabel">Recent</span><div class="swatches" id="recent"></div>' : ''}`
  const fill = (id, list) => {
    const box = $(id); if (!box) return
    for (const css of list) {
      const b = document.createElement('button')
      b.style.background = css; b.title = css; b.setAttribute('aria-label', `Colour ${css}`)
      b.addEventListener('click', () => setColor(css))
      box.appendChild(b)
    }
  }
  fill('swatches', SWATCHES); fill('recent', state.recent)
  $('colorInput').addEventListener('change', e => setColor(e.target.value))
  $('hexInput').addEventListener('change', e => {
    const v = e.target.value.trim()
    if (/^#?[0-9a-f]{6}$/i.test(v)) setColor(v.startsWith('#') ? v : `#${v}`)
    else e.target.value = state.color
  })
}

// ---- UI: layers panel ------------------------------------------------------------------------
function renderLayers() {
  const list = $('layerList')
  list.innerHTML = ''
  for (const layer of contentLayers().slice().reverse()) {
    const li = document.createElement('li')
    li.className = layer === activeLayer ? 'active' : ''
    li.innerHTML = `
      <button class="vis ${layer.visible ? '' : 'off'}" title="${layer.visible ? 'Hide' : 'Show'} layer" aria-label="Toggle visibility">${icon('eye', 16)}</button>
      <button class="lock ${layer.locked ? '' : 'off'}" title="${layer.locked ? 'Unlock' : 'Lock'} layer" aria-label="Toggle lock">${icon('lock', 16)}</button>
      <span class="name"></span>`
    li.querySelector('.name').textContent = layer.name
    li.querySelector('.vis').addEventListener('click', ev => { ev.stopPropagation(); layer.visible = !layer.visible; commit() })
    li.querySelector('.lock').addEventListener('click', ev => { ev.stopPropagation(); layer.locked = !layer.locked; commit() })
    li.addEventListener('click', () => { activeLayer = layer; clearSelection(); refresh() })
    li.querySelector('.name').addEventListener('dblclick', () => {
      const input = document.createElement('input')
      input.value = layer.name; input.setAttribute('aria-label', 'Layer name')
      li.querySelector('.name').replaceWith(input); input.focus(); input.select()
      const done = () => { const v = input.value.trim(); if (v && v !== layer.name) { layer.name = v; commit() } else refresh() }
      input.addEventListener('blur', done)
      input.addEventListener('keydown', e => { if (e.key === 'Enter') input.blur(); if (e.key === 'Escape') { input.value = layer.name; input.blur() } })
    })
    list.appendChild(li)
  }

  const op = $('layerOpacity')
  const pct = Math.round((activeLayer?.opacity ?? 1) * 100)
  op.innerHTML = `<label for="layerOpacityInput">Opacity <input type="range" id="layerOpacityInput" min="0" max="100" value="${pct}"><span>${pct}%</span></label>`
  const input = op.querySelector('input'), label = op.querySelector('span')
  input.addEventListener('input', () => { if (activeLayer) activeLayer.opacity = input.value / 100; label.textContent = `${input.value}%` })
  input.addEventListener('change', commit)

  const buttons = $('layerButtons')
  if (!buttons.childElementCount) {
    const make = (name, title, fn) => {
      const b = document.createElement('button'); b.innerHTML = icon(name, 16); b.title = title
      b.setAttribute('aria-label', title); b.addEventListener('click', fn); buttons.appendChild(b)
    }
    make('plus', 'New layer', () => { addLayer(layerNameSuggestion('Layer')); commit() })
    make('up', 'Move layer up', () => moveLayer(1))
    make('down', 'Move layer down', () => moveLayer(-1))
    make('trash', 'Delete layer', deleteLayer)
  }
}

function moveLayer(dir) {
  const layers = contentLayers(), i = layers.indexOf(activeLayer), j = i + dir
  if (i < 0 || j < 0 || j >= layers.length) return
  if (dir > 0) activeLayer.insertAbove(layers[j]); else activeLayer.insertBelow(layers[j])
  commit()
}

function deleteLayer() {
  const layers = contentLayers()
  if (!activeLayer) return
  const i = layers.indexOf(activeLayer)
  for (const it of activeLayer.getItems({ match: () => true })) if (it.data?.twin) unlinkTwin(it)
  activeLayer.remove()
  const left = contentLayers()
  activeLayer = left[Math.max(0, i - 1)] || addLayer('Layer 1', boardLayer)
  clearSelection()
  commit()
}

// ---- refresh ------------------------------------------------------------------------------------
function say(text) { $('status').textContent = text }

function refreshStatus() {
  $('zoomLabel').textContent = `${Math.round(view.zoom * 100)}%`
  const a = exportArea()
  $('sizeLabel').textContent = doc.scope ? `Scope ${a.w} × ${a.h} px`
    : doc.mode === 'sheet' ? `Sheet ${a.w} × ${a.h} px` : 'Infinite canvas'
}

function refresh() {
  renderLayers()
  refreshStatus()
  const any = hasContent()
  for (const id of ['copyPng', 'copySvg', 'send']) $(id).disabled = !any
}

// ---- top bar --------------------------------------------------------------------------------------
$('copyPng').addEventListener('click', copyPng)
$('copySvg').addEventListener('click', copySvg)
$('send').addEventListener('click', send)
$('note').addEventListener('keydown', e => { if (e.key === 'Enter') send() })
$('modeSheet').addEventListener('click', () => setMode('sheet'))
$('modeInfinite').addEventListener('click', () => setMode('infinite'))
$('newSheet').addEventListener('click', () => {
  finishPen(); clearSelection()
  for (const l of contentLayers()) l.remove()
  activeLayer = null
  addLayer('Layer 1', boardLayer)
  doc.scope = null
  refreshCanvas()
  commit()
  say('New sheet. Undo brings the last one back.')
})
$('togglePanels').addEventListener('click', () => {
  const app = $('app')
  if (window.innerWidth <= 760) app.classList.toggle('show-panels')
  else app.classList.toggle('no-panels')
  setTimeout(() => view.viewSize = new paper.Size(stage.clientWidth, stage.clientHeight), 0)
})
new ResizeObserver(() => {
  view.viewSize = new paper.Size(stage.clientWidth, stage.clientHeight)
}).observe(wrap)

// ---- start ------------------------------------------------------------------------------------------
function start() {
  let restored = false
  try {
    const saved = localStorage.getItem(STORE_KEY)
    if (saved) { restore(saved); restored = contentLayers().length > 0 }
  } catch (_) { /* nothing saved, or storage blocked */ }
  if (!restored) addLayer('Layer 1', boardLayer)
  current = snapshot()
  renderTools(); renderOptions(); renderColor(); refresh(); refreshCursor()
  view.viewSize = new paper.Size(stage.clientWidth, stage.clientHeight)
  refreshCanvas()
  fitView()
  say(restored && hasContent() ? 'Your last sheet is back. New starts a fresh one.' :
    'Draw, or paste / drop a render, photo or SVG (Ctrl/Cmd+V).')
}

// For the test page and for automated checks.
window.drampt = { toSvg, toPngBlob, hasContent, setTool, state, doc, project, say, commit, undo, redo, exportArea }

start()
