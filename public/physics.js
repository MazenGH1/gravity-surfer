import { populate, animate, CELL, SHIELD, SLOW, MAGNET, GAP, BLADE, BLOCK, ARC } from './spawner.js'
export const LIMIT = 999999999,
  TURN = 12
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
export const ease = (t) => t * t * (3 - 2 * t)
export function create() {
  return {
    pool: Array.from({ length: 96 }, () => ({
      kind: 0,
      x: 0,
      oldX: 0,
      z: 0,
      side: 0,
      base: 0,
      w: 0,
      depth: 0,
      phase: 0,
      live: false,
    })),
  }
}
export function reset(g, seed) {
  for (const o of g.pool) o.kind = 0
  Object.assign(g, {
    rng: seed || 1,
    tick: 0,
    dist: 0,
    score: 0,
    bonus: 0,
    cells: 0,
    streak: 0,
    combo: 1,
    best: 1,
    side: 0,
    angle: 0,
    from: 0,
    turn: 0,
    roll: 0,
    oldRoll: 0,
    x: 0,
    y: -505,
    oldX: 0,
    oldY: -505,
    startX: 0,
    startY: 0,
    lane: 0,
    step: 0,
    speed: 30,
    next: 3300,
    row: 0,
    safe: 0,
    pattern: 0,
    shield: 0,
    slow: 0,
    magnet: 0,
    grace: 0,
    dead: false,
    event: 0,
    cause: 0,
  })
  populate(g)
}
// Dot products against the face tangent and inward normal, without trig.
export function tangent(side, x, y) {
  return side === 0 ? x : side === 1 ? y : side === 2 ? -x : -y
}
export function height(side, x, y) {
  return 600 + tangent((side + 1) & 3, x, y)
}
// Slab intersection for a swept point vs a box Minkowski-expanded by the
// forgiving rider half extents. Relative motion also accounts for sliding gates.
function contact(g, o, reach, width, depth) {
  const a = tangent(o.side, g.oldX, g.oldY) - o.oldX
  const b = tangent(o.side, g.x, g.y) - o.x
  const h = height(o.side, g.oldX, g.oldY),
    k = height(o.side, g.x, g.y)
  let lo = Math.max(0, (o.z - depth) / g.step),
    hi = Math.min(1, (o.z + depth) / g.step)
  if (a === b) {
    if (Math.abs(a) > width) return false
  } else {
    const u = (-width - a) / (b - a),
      v = (width - a) / (b - a)
    lo = Math.max(lo, Math.min(u, v))
    hi = Math.min(hi, Math.max(u, v))
  }
  if (h === k) return h <= reach && lo <= hi
  if (k < h) lo = Math.max(lo, (reach - h) / (k - h))
  else hi = Math.min(hi, (reach - h) / (k - h))
  return lo <= hi
}
// Input bits: held left/right, then one-tick opposite, port, starboard.
export function step(g, mask) {
  if (g.dead) return
  g.tick = Math.min(g.tick + 1, 2147483647)
  g.event = 0
  if (g.grace) g.grace--
  if (g.slow) g.slow--
  if (g.magnet) g.magnet--
  // v(t) = 30 + floor(43t/(t+3000)) cm/tick. Hard cap 72.
  g.speed = Math.min(72, 30 + Math.floor((43 * g.tick) / (g.tick + 3000)))
  g.step = g.slow ? Math.floor(g.speed * 0.58) : g.speed
  g.dist = Math.min(99999999999, g.dist + g.step)
  g.oldX = g.x
  g.oldY = g.y
  g.oldRoll = g.roll
  if (!g.turn && mask & 28) {
    const d = mask & 4 ? 2 : mask & 8 ? -1 : 1
    g.startX = g.x
    g.startY = g.y
    g.from = g.roll
    g.angle = g.from + d
    g.side = (g.side + d + 4) & 3
    g.turn = TURN
    g.event |= 1
  }
  g.lane = clamp(g.lane + ((mask & 2 ? 1 : 0) - (mask & 1 ? 1 : 0)) * 21, -450, 450)
  const tx = tangent(g.side, g.lane, 505),
    ty = tangent(g.side, -505, g.lane)
  // Smoothstep has zero endpoint velocity. Unwrapped quarter-turns interpolate
  // on one axis only, so neither the 0/360 seam nor gimbal lock is involved.
  const f = g.turn ? ease(1 - --g.turn / TURN) : 1
  g.x = Math.round(g.startX + (tx - g.startX) * f)
  g.y = Math.round(g.startY + (ty - g.startY) * f)
  g.roll = g.from + (g.angle - g.from) * f
  if (!g.turn) {
    const wrap = g.roll - g.side
    g.roll -= wrap
    g.oldRoll -= wrap
    g.angle = g.from = g.roll
  }
  for (let i = 0; i < g.pool.length; i++) {
    const o = g.pool[i]
    if (!o.kind) continue
    animate(o, g.tick)
    const item = o.kind >= CELL
    if (o.kind === CELL && g.magnet && o.z < 950 && o.z > 0) {
      o.side = g.side
      o.x = Math.round(o.x + (g.lane - o.x) * 0.42)
    }
    if (item && contact(g, o, 190, 103, 90)) {
      if (o.kind === CELL) {
        g.cells = Math.min(LIMIT, g.cells + 1)
        g.streak = Math.min(99, g.streak + 1)
        g.combo = Math.min(8, 1 + Math.floor(g.streak / 5))
        g.best = Math.max(g.best, g.combo)
        g.bonus = Math.min(LIMIT, g.bonus + 25 * g.combo)
        g.event |= 2
      } else {
        if (o.kind === SHIELD) g.shield = 1
        if (o.kind === SLOW) g.slow = 300
        if (o.kind === MAGNET) g.magnet = 480
        g.event |= 4
      }
      o.kind = 0
      continue
    }
    const reach = o.kind === GAP ? 108 : o.kind === BLOCK ? 275 : o.kind === BLADE ? 250 : 191
    if (!item && !g.grace && o.live && contact(g, o, reach, o.w + 31, o.depth + 34)) {
      g.combo = 1
      g.streak = 0
      g.event |= 8
      if (g.shield) {
        g.shield = 0
        g.grace = 85
      } else {
        g.dead = true
        g.cause = o.kind
      }
    }
    // Floating origin: scenery is always relative to the rider.
    o.z -= g.step
    if (o.z < -1400) o.kind = 0
  }
  g.next -= g.step
  populate(g)
  g.score = Math.min(LIMIT, g.bonus + Math.floor(g.dist / 100))
}
