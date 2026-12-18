// Centimetres throughout. Surface indices increase from deck to starboard.
// Each row has a guaranteed clear face; the following safe face is at most
// one quarter-turn away. Masks below specify hazards relative to that face.
const patterns = [
  [2, 2, 4, 6],
  [4, 2, 8, 2],
  [6, 12, 10, 6],
  [10, 6, 12, 14],
  [14, 12, 14, 10],
]
export const LASER = 1,
  SWEEP = 2,
  PULSE = 3,
  BLOCK = 4,
  GAP = 5,
  BLADE = 6,
  ARC = 7
export const CELL = 8,
  SHIELD = 9,
  SLOW = 10,
  MAGNET = 11
export function random(g, n) {
  let x = g.rng
  x ^= x << 13
  x ^= x >>> 17
  x ^= x << 5
  g.rng = x >>> 0
  return Math.floor((g.rng * n) / 4294967296)
}
export function spawn(g, kind, side, x, z) {
  const pool = g.pool
  for (let i = 0; i < pool.length; i++) {
    const o = pool[i]
    if (o.kind) continue
    o.kind = kind
    o.side = side
    o.base = o.x = o.oldX = x
    o.z = z
    o.phase = random(g, 180)
    o.w =
      kind === BLOCK
        ? 120
        : kind === BLADE
          ? 115
          : kind === GAP || kind === ARC
            ? 600
            : kind === SWEEP
              ? 165
              : 190
    o.depth = kind === GAP ? 320 : kind === BLOCK ? 115 : kind === BLADE ? 40 : 32
    o.live = true
    return
  }
  throw Error('Pool bound exceeded')
}
export function populate(g) {
  while (g.next < 16000) {
    const row = g.row++,
      level = Math.min(4, Math.floor(g.tick / 1000))
    if (row % 4 === 0) g.pattern = Math.max(0, level - 1) + random(g, 2)
    const mask = row === 1 ? 8 : patterns[g.pattern][row % 4]
    if (row === 1) g.safe = random(g, 2) ? 1 : 3
    if (row > 1 && random(g, 5) < level + 2) g.safe = (g.safe + (random(g, 2) ? 1 : 3)) & 3
    for (let i = 1; i < 4; i++) {
      if (!(mask & (1 << i))) continue
      const type = row <= 1 ? LASER : 1 + random(g, Math.min(7, 4 + Math.floor(row / 3)))
      spawn(
        g,
        type,
        row === 1 ? 0 : (g.safe + i) & 3,
        type === GAP || type === ARC || row === 1 ? 0 : 320 * (random(g, 3) - 1),
        g.next,
      )
    }
    const lane = row < 2 ? 0 : 300 * (random(g, 3) - 1)
    for (let i = 0; i < 4; i++) spawn(g, CELL, g.safe, lane, g.next - 1500 + 500 * i)
    if (row % 3 === 2) spawn(g, SHIELD + random(g, 3), g.safe, lane, g.next + 440)
    g.next += Math.max(3000, 4200 - Math.floor(g.tick / 5))
  }
}
export function animate(o, tick) {
  o.oldX = o.x
  const p = (tick + o.phase) % 180
  if (o.kind === BLOCK || o.kind === SWEEP) o.x = (Math.abs(p - 90) - 45) * 8
  if (o.kind === PULSE) o.live = p < 115
}
