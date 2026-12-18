import test from 'node:test'
import assert from 'node:assert/strict'
import { create, reset, step, TURN, LIMIT } from '../public/physics.js'
import { spawn, CELL, SHIELD, BLOCK, ARC, MAGNET, SLOW, GAP } from '../public/spawner.js'
import { replay } from '../server.js'
function game(seed = 123) {
  const g = create()
  reset(g, seed)
  return g
}
test('fixed simulation is independent of render frequency', () => {
  function run(hz) {
    const g = game()
    for (let i = 1; i <= hz * 3; i++) {
      const target = Math.floor((i * 60) / hz)
      while (g.tick < target) step(g, g.tick === 125 ? 16 : 0)
    }
    return g
  }
  assert.deepEqual(run(60), run(144))
  assert.deepEqual(run(30), run(120))
})
test('replay requires exactly the terminal tick and canonical inputs', () => {
  const g = game()
  while (!g.dead) step(g, 0)
  assert.equal(replay(123, g.tick, []).score, g.score)
  for (const log of [
    [0, 4, 1, 8],
    [0, 20],
    [0, 0],
    [0, 3],
    [g.tick, 1],
    [0.2, 1],
    ['0', 1],
    null,
    Array.from({ length: 42 }, (_, i) => (i % 2 ? (i % 4 === 1 ? 1 : 2) : i / 2)),
  ]) {
    assert.equal(replay(123, g.tick, log), null)
  }
  assert.equal(replay(123, g.tick + 1, []), null)
  assert.equal(replay(123, g.tick - 1, []), null)
})
test('opposite and adjacent transitions end on exact face centres', () => {
  const g = game()
  for (const [cmd, x, y] of [
    [4, 0, 505],
    [8, 505, 0],
    [16, 0, 505],
    [4, 0, -505],
  ]) {
    for (let t = 0; t < TURN; t++) step(g, t ? 0 : cmd)
    assert.ok(g.x === x && g.y === y && !g.turn)
  }
})
test('powerups, shield absorption, combo cap and score clamp', () => {
  const g = game()
  for (let i = 0; i < 40; i++) spawn(g, CELL, 0, 0, 20)
  spawn(g, SHIELD, 0, 0, 20)
  spawn(g, SLOW, 0, 0, 20)
  spawn(g, MAGNET, 0, 0, 20)
  step(g, 0)
  assert.equal(g.combo, 8)
  assert.ok(g.shield && g.magnet && g.slow)
  spawn(g, ARC, 0, 0, 10)
  g.bonus = LIMIT
  step(g, 0)
  assert.ok(!g.dead && !g.shield && g.grace)
  assert.equal(g.combo, 1)
  assert.equal(g.score, LIMIT)
})
test('fast crossing and deck breach cannot tunnel', () => {
  for (const type of [ARC, BLOCK, GAP]) {
    const g = game()
    g.tick = 200000
    spawn(g, type, 0, 0, 71)
    step(g, 0)
    assert.equal(g.speed, 72)
    assert.equal(g.cause, type)
  }
})
test('128 seeded safe routes including maximum speed, no shield assistance', () => {
  let total = 0
  for (let seed = 1; seed <= 128; seed++) {
    const g = game(seed)
    if (seed % 2 === 0) g.tick = 200000
    for (let t = 0; t < 12000; t++) {
      let next = null,
        inside = false
      for (let i = 0; i < 96; i++) {
        const o = g.pool[i]
        // Wait until the trailing edge clears before changing faces.
        if (o.kind > 0 && o.kind < CELL && o.z <= 180 && o.z >= -400) inside = true
        if (o.kind === CELL && o.z > 0 && (!next || o.z < next.z)) next = o
        if (o.kind > CELL) o.kind = 0
      }
      const diff = next && !inside ? (next.side + 4 - g.side) % 4 : 0
      if (!g.turn && diff) {
        assert.notEqual(diff, 2)
        total++
      }
      step(g, g.turn || !diff ? 0 : diff === 1 ? 16 : 8)
      if (g.dead) assert.fail('seed ' + seed + ' failed at tick ' + t + ' hazard ' + g.cause)
    }
  }
  assert.ok(total > 10000)
})
