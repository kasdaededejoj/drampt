// drampt brush wheel: hold Q (or right-click and hold on the canvas) and every brush appears in a
// ring around the cursor, each with a sample stroke drawn by the brush itself. Move toward one
// (direction is what counts, not distance) and let go to pick it; let go in the middle, or press
// Esc, to keep the brush you had. A quick tap of Q leaves the wheel open: then click a brush, or
// the middle to close. With more than 12 brushes the mouse wheel turns to the next page. Each
// brush keeps its place, so the hand learns where things are.
//
// options: { items(): [{ id, name }], current(): id, choose(id), preview(id): dataURL | null,
//            onOpen(), onClose() }

const PER_PAGE = 12, R = 210, HOLE = 54, DEAD = 28

export function createWheel({ items, current, choose, preview, onOpen, onClose }) {
  let el = null, center = null, page = 0, lit = -1, sticky = false, list = []
  const pages = () => Math.max(1, Math.ceil(list.length / PER_PAGE))
  const onPage = () => list.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE)

  function wedge(i, n, r0, r1) {
    const a0 = (i - 0.5) / n * 2 * Math.PI - Math.PI / 2, a1 = (i + 0.5) / n * 2 * Math.PI - Math.PI / 2
    const P = (r, a) => `${(R + r * Math.cos(a)).toFixed(1)},${(R + r * Math.sin(a)).toFixed(1)}`
    return `M${P(r0, a0)} L${P(r1, a0)} A${r1},${r1} 0 0 1 ${P(r1, a1)} L${P(r0, a1)} A${r0},${r0} 0 0 0 ${P(r0, a0)} Z`
  }

  function render() {
    const shown = onPage(), n = shown.length
    const cur = current()
    let html = `<svg width="${2 * R}" height="${2 * R}" aria-hidden="true">`
    shown.forEach((it, i) => {
      html += `<path class="slice${i === lit ? ' lit' : ''}${it.id === cur ? ' current' : ''}" data-i="${i}" d="${wedge(i, n, HOLE, R)}"/>`
    })
    html += `<circle class="hole" cx="${R}" cy="${R}" r="${HOLE - 4}"/></svg>`
    shown.forEach((it, i) => {
      const a = i / n * 2 * Math.PI - Math.PI / 2, rm = (HOLE + R) / 2 + 10
      const src = preview(it.id)
      html += `<div class="cell${i === lit ? ' lit' : ''}" id="wheel-${it.id}" style="left:${(R + rm * Math.cos(a) - 38).toFixed(1)}px;top:${(R + rm * Math.sin(a) - 24).toFixed(1)}px">` +
        `<span class="sample">${src ? `<img src="${src}" alt="">` : ''}</span><span class="label">${escape(it.name)}</span></div>`
    })
    const hot = lit >= 0 ? shown[lit] : list.find(it => it.id === cur)
    html += `<div class="mid"><b>${escape(hot ? hot.name : '')}</b><span>${lit >= 0 ? (sticky ? 'click to pick' : 'let go to pick') : sticky ? 'click a brush' : 'move toward a brush'}</span>` +
      `${pages() > 1 ? `<span class="page">${page + 1} / ${pages()} · scroll</span>` : ''}</div>`
    el.innerHTML = html
  }

  // The slice the pointer points toward, or -1 in the middle.
  function aim(x, y) {
    const dx = x - center.x, dy = y - center.y
    if (Math.hypot(dx, dy) < DEAD) return -1
    const n = onPage().length
    let a = Math.atan2(dy, dx) + Math.PI / 2
    if (a < 0) a += 2 * Math.PI
    return Math.round(a / (2 * Math.PI / n)) % n
  }

  const onMove = ev => { if (!el) return; const i = aim(ev.clientX, ev.clientY); if (i !== lit) { lit = i; render() } }
  const onWheel = ev => {
    if (!el) return
    ev.preventDefault()
    if (pages() < 2) return
    page = (page + (ev.deltaY > 0 || ev.deltaX > 0 ? 1 : pages() - 1)) % pages()
    lit = -1; render()
  }
  const onClick = ev => {
    if (!el || !sticky) return
    ev.preventDefault(); ev.stopPropagation()
    const i = aim(ev.clientX, ev.clientY)
    if (i < 0) close(); else pick(i)
  }

  function open(x, y, { stickyOpen = false } = {}) {
    if (el) return
    list = items()
    const curIndex = list.findIndex(it => it.id === current())
    page = curIndex >= PER_PAGE ? Math.floor(curIndex / PER_PAGE) : 0
    // stay whole near the window's edges
    center = { x: Math.min(Math.max(x, R + 8), innerWidth - R - 8), y: Math.min(Math.max(y, R + 8), innerHeight - R - 8) }
    el = document.createElement('div'); el.id = 'brushWheel'; el.setAttribute('role', 'menu'); el.setAttribute('aria-label', 'Brushes')
    Object.assign(el.style, { left: `${center.x - R}px`, top: `${center.y - R}px`, width: `${2 * R}px`, height: `${2 * R}px` })
    document.body.appendChild(el)
    sticky = stickyOpen; lit = aim(x, y)
    render()
    addEventListener('pointermove', onMove, true)
    addEventListener('wheel', onWheel, { passive: false, capture: true })
    addEventListener('pointerdown', onClick, true)
    onOpen?.()
  }

  function close() {
    if (!el) return
    el.remove(); el = null; lit = -1; sticky = false
    removeEventListener('pointermove', onMove, true)
    removeEventListener('wheel', onWheel, { capture: true })
    removeEventListener('pointerdown', onClick, true)
    onClose?.()
  }

  function pick(i) {
    const it = onPage()[i]
    close()
    if (it) choose(it.id)
  }

  return {
    open, close,
    get isOpen() { return !!el },
    get isSticky() { return sticky },
    // The key or button was let go: pick what's lit, or (in the middle) nothing.
    release() { if (!el) return; if (lit >= 0) pick(lit); else close() },
    // A quick tap: keep it open for a click.
    stay() { if (!el) return; sticky = true; render() },
  }
}

const escape = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
