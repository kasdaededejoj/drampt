// drampt layout: Lite (the default) or Full.
//
// Lite: the drawing fills the window and the controls float over it: a small pill at the
// top left (the studio switch and a ⋯ menu), one at the top right (Copy, the note, Send),
// the tools in a column on the left, the tool options in one bar along the bottom, and
// Colour, Layers (in 3D, Outliner and Properties) and Effects as cards from a slim rail on
// the right. Messages show for a moment as a toast. While the pen is down everything steps
// back; Tab (3D: Shift+Tab) hides it all (Focus).
// Full: the Photoshop-style frame of bars and panels.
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

// options: { $, is3d(), fit(), color(), menu(): [{ id, label, fn, checked } | { head }] }
export function setupLayout({ $, is3d, fit, color, menu }) {
  const body = document.body
  const lite = () => body.classList.contains('lite')
  const typing = () => { const el = document.activeElement; return el && (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && /^(text|search|number|)$/.test(el.getAttribute('type') || ''))) }

  // ---- the floating pieces (built once; empty and hidden in Full)
  const make = (cls, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; body.appendChild(d); return d }
  const tl = make('lpill tl'), tr = make('lpill tr')
  const more = document.createElement('button'); more.id = 'moreBtn'; more.className = 'more'; more.textContent = '⋯'
  more.title = 'New, Sheet or Infinite, Export, more tools, Focus, Full layout'; more.setAttribute('aria-label', 'Menu')
  const copy = document.createElement('button'); copy.id = 'copyMenuBtn'; copy.className = 'text'; copy.textContent = 'Copy ▾'
  copy.title = 'Copy the sheet (or scope, or 3D view) as PNG or SVG'
  const rail = make('rail', `<button id="railColor" title="Colour"><span class="dot"></span></button><button id="railPanel" title="Layers">${LAYERS_ICON}</button>` +
    '<button id="railFx" class="fx" title="Effects: shadow, glow, echo, grain, outline, gradient">fx</button>')
  const zoom = make('zoomchip'); zoom.id = 'zoomChip'; zoom.title = 'Fit the view'
  const toast = make('toast'); toast.id = 'toast'; toast.hidden = true
  const focusChip = make('focuschip'); focusChip.textContent = 'Tab: show the tools'

  // Moved between the top bar and the pills; a placeholder keeps each one's place in Full.
  const moved = [[$('topbar').querySelector('.mark'), tl], [$('mode2d').parentElement, tl], [$('note'), tr], [$('send'), tr]]
  const homes = moved.map(([el]) => { const c = document.createComment('home'); el.before(c); return c })

  function apply(mode) {
    body.classList.toggle('lite', mode === 'lite')
    closeMenus(); closeCard()
    if (mode === 'lite') {
      moved.forEach(([el, pill]) => pill.appendChild(el))
      tl.appendChild(more); tr.insertBefore(copy, $('note'))
    } else {
      moved.forEach(([el], i) => homes[i].after(el))
      more.remove(); copy.remove()
      body.classList.remove('focus', 'drawing')
    }
    try { localStorage.setItem(KEY, mode) } catch (_) { /* fine */ }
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
    body.classList.remove('card-open', 'card-color', 'card-main', 'card-fx')
    rail.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', 'false'))
  }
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
    focusChip.textContent = is3d() ? 'Shift+Tab: show the tools' : 'Tab: show the tools'
    closeMenus(); closeCard()
  }

  let initial = 'lite'
  try { initial = localStorage.getItem(KEY) === 'full' ? 'full' : 'lite' } catch (_) { /* fine */ }
  apply(initial)
  $('layoutBtn').addEventListener('click', () => apply('lite'))

  return {
    get lite() { return lite() }, apply, openCard, closeCard, toggleFocus, sync: syncChips,
    // the view's fit leaves room for the floating pieces
    margins: () => (lite() ? { x: 150, y: 140 } : { x: 48, y: 48 }),
    exportAnchor: () => (lite() ? more : $('exportBtn')),
  }
}
