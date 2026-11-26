// drampt PDF export: the 2D sheet as a vector PDF (Illustrator opens it as editable
// paths). Paths, fills, strokes, dashes, opacity and blend modes (the
// marker's multiply, and each layer's) are written as PDF drawing commands; pasted pictures as JPEG images.
// 1 sheet pixel = 0.75 pt (96 px per inch).

const K = 0.75
const num = v => (Math.round(v * 1000) / 1000).toString()

export async function sheetToPdf(paper, layers, area, { transparent = false } = {}) {
  const ops = [], states = new Map(), images = []
  const BM = { multiply: 'Multiply', screen: 'Screen', overlay: 'Overlay', darken: 'Darken', lighten: 'Lighten' }
  const gs = (alpha, blend) => {
    const bm = BM[blend] || null
    const key = `${alpha.toFixed(3)}|${bm}`
    if (!states.has(key)) states.set(key, { name: `GS${states.size}`, alpha, bm })
    return states.get(key).name
  }
  ops.push(`${K} 0 0 ${-K} ${num(-area.x * K)} ${num((area.y + area.h) * K)} cm`)
  if (!transparent) ops.push(`1 1 1 rg ${area.x} ${area.y} ${area.w} ${area.h} re f`)

  const color = c => c ? [c.red, c.green, c.blue].map(num).join(' ') : null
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

  // A layer's blend mode applies to everything in it (a close match to a blended group).
  async function draw(item, alpha, blend = 'normal') {
    if (!item.visible) return
    const a = alpha * (item.opacity ?? 1)
    const b = item.blendMode && item.blendMode !== 'normal' ? item.blendMode : blend
    const m = item.matrix
    const pushed = m && !m.isIdentity()
    ops.push('q')
    if (pushed) ops.push(`${num(m.a)} ${num(m.b)} ${num(m.c)} ${num(m.d)} ${num(m.tx)} ${num(m.ty)} cm`)
    if (item instanceof paper.Group || item instanceof paper.Layer) {
      for (const child of item.children) await draw(child, a, b)
    } else if (item instanceof paper.Raster) {
      const img = await jpegOf(item)
      if (img) {
        images.push(img)
        const w = item.width, h = item.height
        ops.push(`/${gs(a, b)} gs`)
        // Raster's own matrix already applied; its image is centred on its position.
        ops.push(`${w} 0 0 ${-h} ${num(-w / 2)} ${num(h / 2)} cm /${img.name} Do`)
      }
    } else if (item instanceof paper.PathItem) {
      const fill = item.fillColor, stroke = item.strokeColor && item.strokeWidth > 0 ? item.strokeColor : null
      if (fill || stroke) {
        ops.push(`/${gs(a * (fill?.alpha ?? stroke?.alpha ?? 1), b)} gs`)
        if (fill) ops.push(`${color(fill)} rg`)
        if (stroke) {
          ops.push(`${color(stroke)} RG ${num(item.strokeWidth)} w`)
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
    const canvas = raster.getSubCanvas(new paper.Rectangle(0, 0, raster.width, raster.height))
    const flat = document.createElement('canvas'); flat.width = canvas.width; flat.height = canvas.height
    const g = flat.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, flat.width, flat.height); g.drawImage(canvas, 0, 0)
    const blob = await new Promise(r => flat.toBlob(r, 'image/jpeg', 0.9))
    if (!blob) return null
    return { name: `Im${images.length}`, w: flat.width, h: flat.height, bytes: new Uint8Array(await blob.arrayBuffer()) }
  }

  for (const layer of layers) if (layer.visible && layer.children.length) await draw(layer, 1)

  // ---- assemble the file
  const enc = new TextEncoder(), chunks = [], offsets = []
  let length = 0
  const write = x => { const b = typeof x === 'string' ? enc.encode(x) : x; chunks.push(b); length += b.length }
  const obj = (n, body) => { offsets[n] = length; write(`${n} 0 obj\n`); for (const part of [].concat(body)) write(part); write('\nendobj\n') }
  const content = enc.encode(ops.join('\n'))
  const W = num(area.w * K), H = num(area.h * K)
  const firstImage = 5, firstState = firstImage + images.length
  const stateList = [...states.values()]
  const xobjects = images.map((im, i) => `/${im.name} ${firstImage + i} 0 R`).join(' ')
  const extg = stateList.map((s, i) => `/${s.name} ${firstState + i} 0 R`).join(' ')

  write('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>')
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>')
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents 4 0 R /Resources << /XObject << ${xobjects} >> /ExtGState << ${extg} >> >> >>`)
  obj(4, [`<< /Length ${content.length} >>\nstream\n`, content, '\nendstream'])
  images.forEach((im, i) => obj(firstImage + i, [`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>\nstream\n`, im.bytes, '\nendstream']))
  stateList.forEach((s, i) => obj(firstState + i, `<< /Type /ExtGState /ca ${num(s.alpha)} /CA ${num(s.alpha)}${s.bm ? ` /BM /${s.bm}` : ''} >>`))
  const count = firstState + stateList.length
  const xref = length
  write(`xref\n0 ${count}\n0000000000 65535 f \n`)
  for (let n = 1; n < count; n++) write(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`)
  write(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(chunks, { type: 'application/pdf' })
}
