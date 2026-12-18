import { bindings } from './save.js'
let held = 0,
  pending = 0,
  swipe = 0,
  pad = 0,
  prior = 0,
  x = 0,
  y = 0,
  id = -1,
  usingPad = false
export function clear() {
  held = pending = swipe = pad = 0
  id = -1
}
export function action(bit) {
  pending = bit
}
export function read(g) {
  let m = held | pad
  if (swipe) {
    m = swipe > 0 ? 2 : 1
    swipe += swipe > 0 ? -1 : 1
  }
  if (m === 3) m = 0
  if (!g.turn) {
    m |= pending
    pending = 0
  }
  return m
}
export function poll(command) {
  if (!usingPad) return
  const pads = navigator.getGamepads(),
    p = pads[0]
  if (!p) {
    pad = 0
    return
  }
  const a = p.axes[0],
    b = p.buttons
  pad = a < -0.4 || b[14]?.pressed ? 1 : a > 0.4 || b[15]?.pressed ? 2 : 0
  const mask =
    (b[0]?.pressed ? 4 : 0) |
    (b[4]?.pressed ? 8 : 0) |
    (b[5]?.pressed ? 16 : 0) |
    (b[9]?.pressed ? 32 : 0)
  const pressed = mask & ~prior
  prior = mask
  if (pressed & 32) command('Escape')
  else if (pressed & 4) {
    if (command('Space')) action(4)
  } else if (pressed & 24) action(pressed & 8 ? 8 : 16)
}
export function install(canvas, command) {
  addEventListener('gamepadconnected', () => (usingPad = true))
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return
    const c = e.code
    if (!command(c)) return
    const i = bindings.indexOf(c)
    if (e.shiftKey && (c === 'ArrowLeft' || c === 'ArrowRight')) action(c === 'ArrowLeft' ? 8 : 16)
    else if (i === 0 || c === 'ArrowLeft') held |= 1
    else if (i === 1 || c === 'ArrowRight') held |= 2
    else if (c === 'ArrowUp' || i === 2) action(4)
    else if (i === 3 || i === 4) action(1 << i)
    else return
    e.preventDefault()
  })
  addEventListener('keyup', (e) => {
    if (e.code === bindings[0] || e.code === 'ArrowLeft') held &= ~1
    if (e.code === bindings[1] || e.code === 'ArrowRight') held &= ~2
  })
  canvas.onpointerdown = (e) => {
    id = e.pointerId
    x = e.clientX
    y = e.clientY
    canvas.setPointerCapture(id)
  }
  canvas.onpointerup = (e) => {
    if (e.pointerId !== id) return
    const dx = e.clientX - x,
      dy = e.clientY - y
    if (Math.abs(dx) > 24) swipe = dx > 0 ? 15 : -15
    else if (Math.abs(dy) < 25) action(4)
    id = -1
  }
  document.getElementById('ccw').onclick = () => action(8)
  document.getElementById('cw').onclick = () => action(16)
}
