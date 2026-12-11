// drampt layout: Lite (the default) or Full.
//
// Lite: the drawing fills the window and the controls float over it: a small pill at the
// top left (the studio switch and a ⋯ menu), one at the top right (Copy, the note, Send),
// the tools in a column on the left, the tool options in one bar along the bottom, and
// Colour, Layers (in 3D, Outliner and Properties) and Effects as cards from a slim rail on
// the right. Messages show for a moment as a toast. While the pen is down everything steps
// back; Tab (3D: Shift+Tab) hides it all (Focus).
// Full: the Photoshop-style frame of bars and panels.
// On a touch screen (1.0) Lite gets finger-sized controls, ↶ ↷ in the top pill and an options bar
// that stays one row; on a phone (narrower than 700 px) the tools become a dock along the bottom,
// the cards bottom sheets (swipe down to close), and Send opens a sheet with the note.
// The page's own buttons move between the two (nothing is copied), so every handler
// works the same in both.

const KEY = 'drampt.layout'

// A menu under (or, near the bottom, over) a button, kept on screen.
export function placeMenu(menu, anchor) {
  const r = anchor.getBoundingClientRect()
  Object.assign(menu.style, { left: `${Math.max(8, r.left)}px`, top: `${r.bottom + 4}px` })
  const m = menu.getBoundingClientRect()
  if (m.bottom > innerHeight - 8) menu.style.top = `${Math.max(8, r.top - m.height - 4)}px`
  if (m.right > innerWidth - 8) menu.style.left = `${Math.max(8, innerWidth - m.width - 8)}px`
}

const svg = path => `<svg viewBox="0 0 16 16" aria-hidden="true">${path}</svg>`
const LAYERS_ICON = svg('<path d="M8 2l6 3-6 3-6-3z M2 8l6 3 6-3 M2 11l6 3 6-3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>')

// options: { $, is3d(), fit(), color(), menu(): [{ id, label, fn, checked } | { head }], undo(), redo() }
const UNDO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4L4 9l5 5M4 9h10a6 6 0 010 12h-3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
const REDO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4l5 5-5 5M20 9H10a6 6 0 000 12h3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'

export function setupLayout({ $, is3d, fit, color, menu, undo, redo }) {
  const body = document.body
  // ---- the device: a touch screen, and a phone-sized one (kept up to date on rotation)
  const coarse = matchMedia('(pointer: coarse)')
  const device = () => {
    const touch = coarse.matches, phone = touch ? innerWidth < 700 : false
    const changed = body.classList.contains('touch') !== touch || body.classList.contains('phone') !== phone
    body.classList.toggle('touch', touch); body.classList.toggle('phone', phone)
    return changed
  }
  device()
  const lite = () => body.classList.contains('lite')
  const typing = () => { const el = document.activeElement; return el && (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && /^(text|search|number|)$/.test(el.getAttribute('type') || ''))) }

  // ---- the floating pieces (built once; empty and hidden in Full)
  const make = (cls, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; body.appendChild(d); return d }
  const tl = make('lpill tl'), tr = make('lpill tr')
  const more = document.createElement('button'); more.id = 'moreBtn'; more.className = 'more'; more.textContent = '⋯'
  more.title = 'New, Sheet or Infinite, Export, more tools, Focus, Full layout'; more.setAttribute('aria-label', 'Menu')
  const copy = document.createElement('button'); copy.id = 'copyMenuBtn'; copy.className = 'text'; copy.textContent = 'Copy ▾'
  copy.title = 'Copy the sheet (or scope, or 3D view) as PNG or SVG; in 3D also as GLB, OBJ, STL or USDZ'
  const rail = make('rail', `<button id="railColor" title="Colour"><span class="dot"></span></button><button id="railPanel" title="Layers">${LAYERS_ICON}</button>` +
    '<button id="railFx" class="fx" title="Effects: shadow, glow, echo, grain, outline, gradient">fx</button>')
  const zoom = make('zoomchip'); zoom.id = 'zoomChip'; zoom.title = 'Fit the view'
  // undo and redo where a finger can reach them (shown on touch screens)
  const undoBtn = document.createElement('button'); undoBtn.id = 'undoBtn'; undoBtn.className = 'undo'; undoBtn.innerHTML = UNDO
  undoBtn.title = 'Undo (two-finger tap)'; undoBtn.setAttribute('aria-label', 'Undo')
  const redoBtn = document.createElement('button'); redoBtn.id = 'redoBtn'; redoBtn.className = 'undo'; redoBtn.innerHTML = REDO
  redoBtn.title = 'Redo (three-finger tap)'; redoBtn.setAttribute('aria-label', 'Redo')
  undoBtn.addEventListener('click', () => undo?.()); redoBtn.addEventListener('click', () => redo?.())
  const toast = make('toast'); toast.id = 'toast'; toast.hidden = true
  const focusChip = make('focuschip'); focusChip.textContent = 'Tab: show the tools'

  // Moved between the top bar and the pills; a placeholder keeps each one's place in Full.
  const moved = [[$('topbar').querySelector('.mark'), tl], [$('mode2d').parentElement, tl], [$('note'), tr], [$('send'), tr]]
  const homes = moved.map(([el]) => { const c = document.createComment('home'); el.before(c); return c })

  function apply(mode, remember = true) {
    if (body.classList.contains('phone')) { mode = 'lite'; remember = false }     // a phone has room for Lite only
    body.classList.toggle('lite', mode === 'lite')
    closeMenus(); closeCard()
    if (mode === 'lite') {
      moved.forEach(([el, pill]) => pill.appendChild(el))
      tl.appendChild(more); tl.appendChild(undoBtn); tl.appendChild(redoBtn); tr.insertBefore(copy, $('note'))
    } else {
      moved.forEach(([el], i) => homes[i].after(el))
      more.remove(); copy.remove(); undoBtn.remove(); redoBtn.remove()
      body.classList.remove('focus', 'drawing')
    }
    if (remember) try { localStorage.setItem(KEY, mode) } catch (_) { /* fine */ }
    requestAnimationFrame(() => { fit(); syncChips() })
  }

  // ---- menus: ⋯ and Copy ▾
  function closeMenus() { document.getElementById('liteMenu')?.remove() }
  function openMenu(anchor, items) {
    if (document.getElementById('liteMenu')?.dataset.for === anchor.id) { closeMenus(); return }
    closeMenus()
    const m = document.createElement('div'); m.id = 'liteMenu'; m.className = 'menu'; m.dataset.for = anchor.id; m.setAttribute('role', 'menu')
    for (const it of items) {
      if (it.head) { m.insertAdjacentHTML('beforeend', `<span class="menuhead">${it.head}</span>`); continue }
      const b = document.createElement('button'); b.id = it.id; b.setAttribute('role', 'menuitem')
      b.textContent = (it.checked ? '✓ ' : '') + it.label
      b.addEventListener('click', () => { closeMenus(); it.fn() })
      m.appendChild(b)
    }
    body.appendChild(m); placeMenu(m, anchor)
  }
  more.addEventListener('click', () => openMenu(more, menu()))
  copy.addEventListener('click', () => openMenu(copy, [
    { id: 'lite-copy-png', label: 'Copy PNG (Ctrl/Cmd+C)', fn: () => $('copyPng').click() },
    { id: 'lite-copy-svg', label: 'Copy SVG (Ctrl/Cmd+Shift+C)', fn: () => $('copySvg').click() },
  ]))
  document.addEventListener('pointerdown', ev => {
    if (!ev.target.closest('#liteMenu, #moreBtn, #copyMenuBtn')) closeMenus()
    if (body.classList.contains('card-open') && !ev.target.closest('#panels, .rail, .menu, input[type="color"]')) closeCard()
  })

  // ---- cards: Colour, Layers (3D: Outliner and Properties), and Effects
  const CARD_BUTTONS = { color: '#railColor', main: '#railPanel', fx: '#railFx' }
  function openCard(kind) {
    if (body.classList.contains(`card-${kind}`)) { closeCard(); return }
    closeCard()
    body.classList.add('card-open', `card-${kind}`)
    rail.querySelector(CARD_BUTTONS[kind]).setAttribute('aria-pressed', 'true')
  }
  function closeCard() {
    if (panels.style.transform) panels.style.transform = ''
    body.classList.remove('card-open', 'card-color', 'card-main', 'card-fx')
    rail.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', 'false'))
  }
  // On a phone a card is a bottom sheet: drag it down by its top to close it.
  const panels = $('panels')
  const grab = document.createElement('div'); grab.className = 'grab'; grab.setAttribute('aria-hidden', 'true')
  panels.prepend(grab)
  let swipe = null
  panels.addEventListener('pointerdown', ev => {
    if (!body.classList.contains('phone') || ev.clientY - panels.getBoundingClientRect().top > 44) return
    swipe = { y: ev.clientY, id: ev.pointerId }
    try { panels.setPointerCapture(ev.pointerId) } catch (_) { /* gone already */ }
  })
  addEventListener('pointermove', ev => {
    if (!swipe || ev.pointerId !== swipe.id) return
    const dy = Math.max(0, ev.clientY - swipe.y); panels.style.transform = dy ? `translateY(${dy}px)` : ''
  })
  addEventListener('pointercancel', ev => { if (swipe && ev.pointerId === swipe.id) { swipe = null; panels.style.transform = '' } })
  addEventListener('pointerup', ev => {
    if (!swipe || ev.pointerId !== swipe.id) return
    const dy = ev.clientY - swipe.y; swipe = null
    if (dy > 70) closeCard(); else panels.style.transform = ''
  })
  // On a phone, Send opens a sheet with the note (the note has no room in the top pill).
  const sheet = make('sendsheet', `<div class="grab"></div><label for="sendNote">Note for Claude (optional)</label>
    <textarea id="sendNote" rows="3" maxlength="300" placeholder="What should Claude look at?"></textarea>
    <div class="row"><button class="text" id="sendCancel">Cancel</button><button class="primary" id="sendGo">Send</button></div>`)
  sheet.hidden = true
  let sending = false
  $('send').addEventListener('click', ev => {
    if (!body.classList.contains('phone') || sending) return
    ev.stopImmediatePropagation(); ev.preventDefault()
    $('sendNote').value = $('note').value; sheet.hidden = false
  }, true)
  $('sendCancel').addEventListener('click', () => { sheet.hidden = true })
  $('sendGo').addEventListener('click', () => {
    $('note').value = $('sendNote').value; sheet.hidden = true
    sending = true; try { $('send').click() } finally { sending = false }
  })
  $('railColor').addEventListener('click', () => openCard('color'))
  $('railPanel').addEventListener('click', () => openCard('main'))
  $('railFx').addEventListener('click', () => openCard('fx'))

  // ---- chips and the toast follow the (hidden) status bar
  let toastTimer = 0
  function showToast(text, ms = 3200) {
    if (!lite() || !text) return
    toast.textContent = text; toast.hidden = false
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.hidden = true }, ms)
  }
  function syncChips() {
    zoom.textContent = $('zoomLabel').textContent
    rail.querySelector('.dot').style.background = color()
    $('railPanel').title = is3d() ? 'Outliner and Properties' : 'Layers'
    $('railFx').hidden = is3d()
  }
  new MutationObserver(() => showToast($('status').textContent)).observe($('status'), { childList: true, characterData: true, subtree: true })
  new MutationObserver(syncChips).observe($('zoomLabel'), { childList: true, characterData: true, subtree: true })
  zoom.addEventListener('click', fit)

  // ---- the options bar: its hint behind an ⓘ; open Properties when 3D Edit mode starts
  let editCard = false
  const options = $('options')
  new MutationObserver(() => {
    syncChips()
    const hint = options.querySelector('.hint')
    if (hint && !options.querySelector('.info')) {
      const i = document.createElement('button'); i.className = 'info'; i.textContent = 'i'; i.title = hint.textContent
      i.setAttribute('aria-label', 'What this tool does')
      i.addEventListener('click', () => showToast(hint.textContent, 7000))
      options.appendChild(i)
    }
    const editing = !!options.querySelector('#edit-done')
    if (editing && !editCard && lite()) { editCard = true; if (!body.classList.contains('card-main')) openCard('main') }
    if (!editing) editCard = false
  }).observe(options, { childList: true })
  // the bar's height, for what sits above it (the Shots strip, the toast)
  new ResizeObserver(() => document.documentElement.style.setProperty('--opt-h', `${options.offsetHeight}px`)).observe(options)

  // ---- while the pen is down everything steps back
  for (const id of ['stage', 'stage3d']) $(id).addEventListener('pointerdown', ev => { if (ev.button === 0 && lite()) body.classList.add('drawing') })
  addEventListener('pointerup', () => body.classList.remove('drawing'))
  addEventListener('pointercancel', () => body.classList.remove('drawing'))

  // ---- keys: Focus (Tab in 2D, Shift+Tab in 3D, where Tab opens Edit mode); Esc closes a card
  document.addEventListener('keydown', ev => {
    if (!lite() || typing()) return
    if (ev.key === 'Escape' && (body.classList.contains('card-open') || document.getElementById('liteMenu'))) {
      closeMenus(); closeCard(); ev.preventDefault(); ev.stopImmediatePropagation(); return
    }
    if (ev.key === 'Tab' && !ev.ctrlKey && !ev.metaKey && !ev.altKey && (is3d() ? ev.shiftKey : !ev.shiftKey)) {
      ev.preventDefault(); ev.stopImmediatePropagation(); toggleFocus()
    }
  }, { capture: true })
  function toggleFocus() {
    body.classList.toggle('focus')
    focusChip.textContent = body.classList.contains('touch') ? 'Tap here to show the tools' : is3d() ? 'Shift+Tab: show the tools' : 'Tab: show the tools'
    closeMenus(); closeCard()
  }

  focusChip.addEventListener('click', () => { if (body.classList.contains('focus')) toggleFocus() })   // (on touch, a tap brings the tools back)

  let initial = 'lite'
  try { initial = localStorage.getItem(KEY) === 'full' ? 'full' : 'lite' } catch (_) { /* fine */ }
  apply(initial)
  // turning a tablet, or a window crossing 700 px: the layout follows
  addEventListener('resize', () => { if (device()) apply(body.classList.contains('lite') ? 'lite' : 'full', false); else requestAnimationFrame(syncChips) })
  coarse.addEventListener?.('change', () => { if (device()) apply(initial, false) })
  $('layoutBtn').addEventListener('click', () => apply('lite'))

  return {
    get lite() { return lite() }, get touch() { return body.classList.contains('touch') }, get phone() { return body.classList.contains('phone') },
    apply, openCard, closeCard, toggleFocus, sync: syncChips,
    // the view's fit leaves room for the floating pieces
    margins: () => (body.classList.contains('phone') ? { x: 24, y: 200 } : lite() ? { x: 150, y: 140 } : { x: 48, y: 48 }),
    exportAnchor: () => (lite() ? more : $('exportBtn')),
  }
}
