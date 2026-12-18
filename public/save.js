export const defaults = {
  quality: 'Auto',
  scale: 1,
  cap: 'Display',
  particles: true,
  shake: true,
  palette: false,
  motion: matchMedia('(prefers-reduced-motion: reduce)').matches,
  flash: false,
  contrast: false,
  volume: 0.55,
  music: 0.42,
  mute: false,
}
export const opt = { ...defaults }
export const bindings = ['KeyA', 'KeyD', 'Space', 'KeyQ', 'KeyE']
const valid = /^(Key[A-EG-Z]|Digit[0-9]|Space|Enter|Backspace|Tab|Slash|Comma|Period)$/
export function rebind(i, code) {
  if (!valid.test(code)) return false
  const old = bindings.indexOf(code)
  if (old !== -1) bindings[old] = bindings[i]
  bindings[i] = code
  save()
  return true
}
// Versioned FNV checksum catches corrupt or casually edited local records.
// Anyone controlling the browser can recompute it. Never use as proof.
function checksum(text) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}
export let best = 0
export function save(score = 0) {
  if (Number.isSafeInteger(score) && score >= 0 && score <= 999999999) best = Math.max(score, best)
  try {
    const text = JSON.stringify({ v: 1, best, opt, bindings })
    localStorage.setItem('surfer.v1', JSON.stringify([text, checksum(text)]))
  } catch {}
}
try {
  const raw = localStorage.getItem('surfer.v1')
  if (raw) {
    if (raw.length > 2048) throw Error()
    const [text, hash] = JSON.parse(raw)
    if (typeof text !== 'string' || checksum(text) !== hash) throw Error()
    const s = JSON.parse(text)
    if (
      s.v !== 1 ||
      !Number.isSafeInteger(s.best) ||
      s.best < 0 ||
      s.best > 999999999 ||
      !Array.isArray(s.bindings) ||
      s.bindings.length !== 5 ||
      new Set(s.bindings).size !== 5 ||
      !s.bindings.every((x) => typeof x === 'string' && valid.test(x))
    )
      throw Error()
    for (const k of Object.keys(defaults)) {
      const value = s.opt[k]
      if (
        typeof value !== typeof defaults[k] ||
        (typeof value === 'number' &&
          (!Number.isFinite(value) || value < (k === 'scale' ? 0.5 : 0) || value > 1))
      )
        throw Error()
    }
    if (
      !['Auto', 'High', 'Medium', 'Low'].includes(s.opt.quality) ||
      !['Display', '60', '90', '120'].includes(s.opt.cap)
    )
      throw Error()
    for (const k of Object.keys(defaults)) opt[k] = s.opt[k]
    bindings.splice(0, 5, ...s.bindings)
    best = s.best
  }
} catch {
  try {
    localStorage.removeItem('surfer.v1')
  } catch {}
}
