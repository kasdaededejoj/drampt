// drampt PDF export: the 2D sheet as a vector PDF (Illustrator opens it as editable
// paths). Paths, fills, strokes, dashes, opacity and blend modes (the
// marker's multiply, and each layer's) are written as PDF drawing commands; gradient fills
// as PDF shadings; pasted pictures as JPEG images.
// Effects (fx.js) come in through `effects`: grain dots are written as vector circles; PDF
// has no blur, so a shadow or glow is a picture (with transparency) under the vector lines.
// 1 sheet pixel = 0.75 pt (96 px per inch).

const K = 0.75
const num = v => (Math.round(v * 1000) / 1000).toString()

// zlib-compressed bytes (PDF's FlateDecode), or null where the browser can't.
async function deflate(bytes) {
  if (typeof CompressionStream === 'undefined') return null
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

export async function sheetToPdf(paper, layers, area, { transparent = false, effects = null } = {}) {
  const ops = [], states = new Map(), images = [], patterns = []
  const BM = { multiply: 'Multiply', screen: 'Screen', overlay: 'Overlay', darken: 'Darken', lighten: 'Lighten' }
  const gs = (alpha, blend) => {
    const bm = BM[blend] || null
    const key = `${alpha.toFixed(3)}|${bm}`
    if (!states.has(key)) states.set(key, { name: `GS${states.size}`, alpha, bm })
    return states.get(key).name
  }
  const base = [K, 0, 0, -K, -area.x * K, (area.y + area.h) * K]
  ops.push(`${base.map(num).join(' ')} cm`)
  if (!transparent) ops.push(`1 1 1 rg ${area.x} ${area.y} ${area.w} ${area.h} re f`)

  const color = c => c ? [c.red, c.green, c.blue].map(num).join(' ') : null
  // A gradient becomes a shading pattern (in the page's own space).
  function paint(c, stroke) {
    if (!c.gradient) return stroke ? `${color(c)} RG` : `${color(c)} rg`
    const name = `P${patterns.length}`, stops = c.gradient.stops
    const at = (s, i) => s.offset ?? i / Math.max(1, stops.length - 1)
    const two = (a, b) => `<< /FunctionType 2 /Domain [0 1] /C0 [${color(a.color)}] /C1 [${color(b.color)}] /N 1 >>`
    const fn = stops.length <= 2 ? two(stops[0], stops[stops.length - 1])
      : `<< /FunctionType 3 /Domain [0 1] /Functions [${stops.slice(1).map((s, i) => two(stops[i], s)).join(' ')}] /Bounds [${stops.slice(1, -1).map((s, i) => num(at(s, i + 1))).join(' ')}] /Encode [${stops.slice(1).map(() => '0 1').join(' ')}] >>`
    const o = c.origin, d = c.destination
    const shading = c.gradient.radial
      ? `<< /ShadingType 3 /ColorSpace /DeviceRGB /Coords [${num(o.x)} ${num(o.y)} 0 ${num(o.x)} ${num(o.y)} ${num(o.getDistance(d))}] /Function ${fn} /Extend [true true] >>`
      : `<< /ShadingType 2 /ColorSpace /DeviceRGB /Coords [${[o.x, o.y, d.x, d.y].map(num).join(' ')}] /Function ${fn} /Extend [true true] >>`
    patterns.push({ name, body: `<< /PatternType 2 /Shading ${shading} /Matrix [${base.map(num).join(' ')}] >>` })
    return stroke ? `/Pattern CS /${name} SCN` : `/Pattern cs /${name} scn`
  }

  function pathOps(path) {
    const segs = path.segments; if (!segs.length) return
    const p = s => `${num(s.point.x)} ${num(s.point.y)}`
    ops.push(`${p(segs[0])} m`)
    const curve = (a, b) => {
      const c1 = a.point.add(a.handleOut), c2 = b.point.add(b.handleIn)
      ops.push(a.handleOut.isZero() && b.handleIn.isZero() ? `${p(b)} l` : `${num(c1.x)} ${num(c1.y)} ${num(c2.x)} ${num(c2.y)} ${p(b)} c`)
    }
    for (let i = 1; i < segs.length; i++) curve(segs[i - 1], segs[i])
    if (path.closed) { curve(segs[segs.length - 1], segs[0]); ops.push('h') }
  }

  // A picture with transparency (a blur), placed over `rect` in the current space.
  async function picture({ canvas, rect }, alpha, blend) {
    const w = canvas.width, h = canvas.height
    const px = canvas.getContext('2d').getImageData(0, 0, w, h).data
    const rgb = new Uint8Array(w * h * 3), mask = new Uint8Array(w * h)
    for (let i = 0, j = 0; i < px.length; i += 4, j++) { rgb[j * 3] = px[i]; rgb[j * 3 + 1] = px[i + 1]; rgb[j * 3 + 2] = px[i + 2]; mask[j] = px[i + 3] }
    const img = { name: `Im${images.length}`, w, h, rgb, mask }
    images.push(img)
    ops.push('q', `/${gs(alpha, blend)} gs`, `${num(rect.width)} 0 0 ${num(-rect.height)} ${num(rect.x)} ${num(rect.y + rect.height)} cm /${img.name} Do`, 'Q')
  }

  // Grain: each dot a filled circle, one fill per tone.
  function dots({ dots: list, colors }, alpha, blend) {
    const k = 0.5523
    for (let t = 0; t < 3; t++) {
      const out = []
      for (let i = 0; i < list.length; i += 4) {
        if (list[i + 3] !== t) continue
        const x = list[i], y = list[i + 1], r = list[i + 2], q = r * k
        out.push(`${num(x + r)} ${num(y)} m`,
          `${num(x + r)} ${num(y + q)} ${num(x + q)} ${num(y + r)} ${num(x)} ${num(y + r)} c`,
          `${num(x - q)} ${num(y + r)} ${num(x - r)} ${num(y + q)} ${num(x - r)} ${num(y)} c`,
          `${num(x - r)} ${num(y - q)} ${num(x - q)} ${num(y - r)} ${num(x)} ${num(y - r)} c`,
          `${num(x + q)} ${num(y - r)} ${num(x + r)} ${num(y - q)} ${num(x + r)} ${num(y)} c`)
      }
      if (!out.length) continue
      ops.push(`/${gs(alpha * colors[t][1], blend)} gs`, `${color(new paper.Color(colors[t][0]))} rg`, ...out, 'f')
    }
  }

  // A layer's blend mode applies to everything in it (a close match to a blended group).
  async function draw(item, alpha, blend = 'normal') {
    if (!item.visible) return
    const a = alpha * (item.opacity ?? 1)
    const b = item.blendMode && item.blendMode !== 'normal' ? item.blendMode : blend
    const d = item._data || {}
    if (effects && d.fxPart && d.blur != null) { await picture(effects.blurImage(item), a, b); return }
    if (effects && d.fxPart && d.dots) { dots(effects.dotsOf(item), a, b); return }
    if (effects && d.layerFx && item instanceof paper.Layer) { const pic = effects.layerStyleImage(item); if (pic) await picture(pic, a, b) }
    const m = item.matrix
    const pushed = m && !m.isIdentity()
    ops.push('q')
    if (pushed) ops.push(`${num(m.a)} ${num(m.b)} ${num(m.c)} ${num(m.d)} ${num(m.tx)} ${num(m.ty)} cm`)
    if (item instanceof paper.Group || item instanceof paper.Layer) {
      // a clip mask (The Turn's Clip to scope, a pasted SVG's clip): everything after it is cut by it
      const clip = item.children.find(c => c.clipMask)
      if (clip) { for (const part of clip instanceof paper.CompoundPath ? clip.children : [clip]) pathOps(part); ops.push('W n') }
      for (const child of item.children) if (child !== clip) await draw(child, a, b)
    } else if (item instanceof paper.Raster) {
      const img = await jpegOf(item)
      if (img) {
        images.push(img)
        const w = item.width, h = item.height
        ops.push(`/${gs(a, b)} gs`)
        // Raster's own matrix already applied; its image is centred on its position.
        ops.push(`${w} 0 0 ${-h} ${num(-w / 2)} ${num(h / 2)} cm /${img.name} Do`)
      }
    } else if (item instanceof paper.PathItem && !item.clipMask) {
      const fill = item.fillColor, stroke = item.strokeColor && item.strokeWidth > 0 ? item.strokeColor : null
      if (fill || stroke) {
        const solid = c => c && !c.gradient ? c.alpha ?? 1 : 1
        ops.push(`/${gs(a * (fill ? solid(fill) : solid(stroke)), b)} gs`)
        if (fill) ops.push(paint(fill, false))
        if (stroke) {
          ops.push(`${paint(stroke, true)} ${num(item.strokeWidth)} w`)
          ops.push(`${{ butt: 0, round: 1, square: 2 }[item.strokeCap] ?? 0} J ${{ miter: 0, round: 1, bevel: 2 }[item.strokeJoin] ?? 0} j`)
          if (item.dashArray?.length) ops.push(`[${item.dashArray.map(num).join(' ')}] 0 d`)
        }
        const parts = item instanceof paper.CompoundPath ? item.children : [item]
        for (const part of parts) pathOps(part)
        const evenOdd = item.fillRule === 'evenodd' ? '*' : ''
        ops.push(fill && stroke ? `B${evenOdd}` : fill ? `f${evenOdd}` : 'S')
      }
    }
    ops.push('Q')
  }

  async function jpegOf(raster) {
    const canvas = effects?.picture?.(raster) || raster.getSubCanvas(new paper.Rectangle(0, 0, raster.width, raster.height))
    const flat = document.createElement('canvas'); flat.width = canvas.width; flat.height = canvas.height
    const g = flat.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, flat.width, flat.height); g.drawImage(canvas, 0, 0)
    const blob = await new Promise(r => flat.toBlob(r, 'image/jpeg', 0.9))
    if (!blob) return null
    return { name: `Im${images.length}`, w: flat.width, h: flat.height, jpeg: new Uint8Array(await blob.arrayBuffer()) }
  }

  for (const layer of layers) if (layer.visible && layer.children.length) await draw(layer, 1)

  // ---- assemble the file
  const enc = new TextEncoder(), chunks = [], offsets = []
  let length = 0
  const write = x => { const b = typeof x === 'string' ? enc.encode(x) : x; chunks.push(b); length += b.length }
  const obj = (n, body) => { offsets[n] = length; write(`${n} 0 obj\n`); for (const part of [].concat(body)) write(part); write('\nendobj\n') }
  const stream = async (n, dict, bytes, packed) => {
    const z = packed ? null : await deflate(bytes)
    const head = [dict, z && '/Filter /FlateDecode', `/Length ${(z || bytes).length}`].filter(Boolean).join(' ')
    obj(n, [`<< ${head} >>\nstream\n`, z || bytes, '\nendstream'])
  }
  const W = num(area.w * K), H = num(area.h * K)
  // Object numbers: 1–4 the catalog, pages, page and content; then images (and their masks),
  // graphics states and patterns.
  let next = 5
  const imageRefs = images.map(im => ({ im, ref: next++, mask: im.mask ? next++ : 0 }))
  const stateList = [...states.values()].map(s => ({ s, ref: next++ }))
  const patternRefs = patterns.map(p => ({ p, ref: next++ }))
  const dict = (list, f) => list.map(f).join(' ')

  write('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>')
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>')
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents 4 0 R /Resources << ` +
    `/XObject << ${dict(imageRefs, r => `/${r.im.name} ${r.ref} 0 R`)} >> /ExtGState << ${dict(stateList, r => `/${r.s.name} ${r.ref} 0 R`)} >> ` +
    `/Pattern << ${dict(patternRefs, r => `/${r.p.name} ${r.ref} 0 R`)} >> >> >>`)
  await stream(4, '', enc.encode(ops.join('\n')))
  for (const { im, ref, mask } of imageRefs) {
    const head = `/Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /BitsPerComponent 8`
    if (im.jpeg) await stream(ref, `${head} /ColorSpace /DeviceRGB /Filter /DCTDecode`, im.jpeg, true)
    else {
      await stream(ref, `${head} /ColorSpace /DeviceRGB /SMask ${mask} 0 R`, im.rgb)
      await stream(mask, `${head} /ColorSpace /DeviceGray`, im.mask)
    }
  }
  for (const { s, ref } of stateList) obj(ref, `<< /Type /ExtGState /ca ${num(s.alpha)} /CA ${num(s.alpha)}${s.bm ? ` /BM /${s.bm}` : ''} >>`)
  for (const { p, ref } of patternRefs) obj(ref, p.body)
  const count = next
  const xref = length
  write(`xref\n0 ${count}\n0000000000 65535 f \n`)
  for (let n = 1; n < count; n++) write(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`)
  write(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(chunks, { type: 'application/pdf' })
}
