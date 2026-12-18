import { tangent, clamp } from './physics.js'
import { CELL, SHIELD, MAGNET, GAP, BLOCK, BLADE, ARC, PULSE } from './spawner.js'
// CPU projection into one interleaved streaming buffer, one GPU draw.
const TAU = Math.PI * 2,
  WHITE = 0xf5ffff,
  LIME = 0xc4ff38,
  PINK = 0xff2867,
  BLACK = 0x070b16
const neon = [0x25efff, 0xb577ff, 0xffab42, 0x5386ff],
  accessible = [0x56b4e9, 0xcc79a7, 0xf0e442, 0xe69f00]
export function renderer(canvas, opt) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false })
  if (!gl) throw Error('WebGL 2 required. Enable hardware acceleration and reload.')
  const program = gl.createProgram()
  function shader(type, src) {
    const s = gl.createShader(type)
    gl.shaderSource(s, src)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s))
    gl.attachShader(program, s)
  }
  shader(
    gl.VERTEX_SHADER,
    `#version 300 es
 layout(location=0) in vec2 p;layout(location=1) in vec4 color;
 uniform float width;out vec4 c;
 void main(){gl_Position=vec4(p.x*2./width-1.,1.-p.y*.002,0.,1.);c=color;}`,
  )
  shader(
    gl.FRAGMENT_SHADER,
    `#version 300 es
 precision mediump float;in vec4 c;out vec4 frag;void main(){frag=c;}`,
  )
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  const width = gl.getUniformLocation(program, 'width')
  const data = new Float32Array(196608),
    packed = new Uint32Array(data.buffer)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 12, 0)
  gl.enableVertexAttribArray(1)
  gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 12, 8)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
  let blend = 1,
    n = 0,
    W = 0,
    X = 0,
    Y = 0,
    F = 0,
    C = 0,
    S = 0,
    quality = 2,
    clock = 0,
    travel = 0,
    fade = 1,
    U,
    V,
    tick
  function resize(q) {
    quality = q
    const factor = Math.min(devicePixelRatio, 1.65) * opt.scale * (q === 0 ? 0.68 : q === 1 ? 0.85 : 1)
    canvas.width = Math.max(1, Math.round(innerWidth * factor))
    canvas.height = Math.max(1, Math.round(innerHeight * factor))
    gl.viewport(0, 0, canvas.width, canvas.height)
    W = (1000 * innerWidth) / innerHeight
    gl.uniform1f(width, W)
  }
  function vertex(x, y, c, a) {
    data[n++] = x
    data[n++] = y
    packed[n++] = (c >> 16) | (c & 65280) | ((c & 255) << 16) | (clamp(a * 255, 0, 255) << 24)
  }
  function tri(x, y, u, v, r, s, c, a = 1) {
    vertex(x, y, c, a)
    vertex(u, v, c, a)
    vertex(r, s, c, a)
  }
  function quad(x, y, u, v, r, s, b, d, c, a = 1) {
    tri(x, y, u, v, r, s, c, a)
    tri(x, y, r, s, b, d, c, a)
  }
  function line(x, y, u, v, w, c, a = 1) {
    const dx = u - x,
      dy = v - y,
      k = (w * 0.5) / Math.sqrt(dx * dx + dy * dy + 0.0001),
      i = dy * k,
      j = -dx * k
    quad(x + i, y + j, u + i, v + j, u - i, v - j, x - i, y - j, c, a)
  }
  function halo(x, y, r, c, a) {
    if (!quality) return
    let u = x + r,
      v = y
    for (let i = 1; i <= 12; i++) {
      const k = (i * TAU) / 12,
        b = x + Math.cos(k) * r,
        d = y + Math.sin(k) * r
      vertex(x, y, c, a)
      vertex(u, v, c, 0)
      vertex(b, d, c, 0)
      u = b
      v = d
    }
  }
  function beam(x, y, u, v, w, c, a) {
    if (quality === 2) line(x, y, u, v, w * 5, c, a * 0.085)
    if (quality) line(x, y, u, v, w * 2.4, c, a * 0.2)
    line(x, y, u, v, w, c, a)
  }
  // Face basis includes the camera's inverse roll.
  function face(i) {
    U = tangent(i, C, S)
    V = tangent(i, -S, C)
  }
  function px(x, y, k) {
    return X + (x * U + y * V) * k
  }
  function py(x, y, k) {
    return Y + (y * U - x * V) * k
  }
  function strip(l, r, z, end, h, c, a) {
    const k = F / z,
      b = F / end
    quad(
      px(l, h, k),
      py(l, h, k),
      px(r, h, k),
      py(r, h, k),
      px(r, h, b),
      py(r, h, b),
      px(l, h, b),
      py(l, h, b),
      c,
      a * fade,
    )
  }
  function rail(x, h, z, end, w, c, a) {
    const k = F / z,
      b = F / end
    beam(px(x, h, k), py(x, h, k), px(x, h, b), py(x, h, b), Math.max(1, w * k), c, a * fade)
  }
  function cross(l, r, h, z, w, c, a) {
    const k = F / z
    line(px(l, h, k), py(l, h, k), px(r, h, k), py(r, h, k), Math.max(1, w * k), c, a * fade)
  }
  function track(z, index) {
    const end = z + 600
    z = Math.max(175, z)
    if (end <= z) return
    fade = clamp(1.13 - z / 14500, 0.06, 1)
    for (let i = 0; i < 4; i++) {
      face(i)
      const color = (opt.palette ? accessible : neon)[i]
      const windowed = index % 5 !== 0 && i !== 0
      strip(-600, 600, z, end, 600, 0x101932, windowed ? 0.29 : 0.76)
      for (let j = -1; j <= 1; j++) {
        const x = j * 327
        strip(
          x - 159,
          x + 159,
          z,
          end - 10,
          598,
          (index + j) & 1 ? 0x182643 : 0x14203a,
          windowed ? 0.4 : 0.92,
        )
        strip(x - 159, x - 154, z, end - 10, 598, color, 0.22)
        if (z < 5500) {
          cross(x - 141, x - 98, 598, z + 32, 4, color, 0.4)
          cross(x + 98, x + 141, 598, z + 32, 4, color, 0.4)
          strip(x - 148, x - 145, z + 44, end - 32, 598, BLACK, 0.78)
        }
      }
      for (let j = -1; j <= 1; j += 2) {
        rail(503 * j, 596, z, end, 6, color, 0.93)
        strip(j * 526, j * 570, z, end, 598, BLACK, 1)
        if (index % 3 === 0) strip(j * 531, j * 565, z, end - 70, 596, color, 0.85)
        if (index % 4 === 0) {
          const x = 456 * j,
            k = F / (z + 100),
            b = F / (z + 290)
          line(
            px(x - 25, 595, k),
            py(x - 25, 595, k),
            px(x, 595, b),
            py(x, 595, b),
            9 * k,
            WHITE,
            0.76 * fade,
          )
          line(
            px(x + 25, 595, k),
            py(x + 25, 595, k),
            px(x, 595, b),
            py(x, 595, b),
            9 * k,
            WHITE,
            0.76 * fade,
          )
        }
      }
      if (index % 5 === 0) {
        cross(-600, 600, 600, z, 24, BLACK, 1)
        cross(-600, 600, 590, z, 7, color, 0.86)
        for (let j = -1; j <= 1; j += 2) cross(j * 285, j * 470, 576, z, 11, WHITE, 0.94)
      }
    }
  }
  function item(o, z) {
    face(o.side)
    const k = F / z,
      x = px(o.x, 510, k),
      y = py(o.x, 510, k),
      r = (o.kind === CELL ? 39 : 65) * k
    const c =
      o.kind === CELL ? LIME : o.kind === SHIELD ? 0x44faff : o.kind === MAGNET ? 0xff67e8 : 0xffaf3e
    const a = clamp(1.6 - z / 10700, 0.12, 1)
    halo(x, y, r * 3.1, c, a * 0.63)
    if (o.kind === CELL) {
      const w = r * (0.68 + 0.18 * Math.sin(clock * 4 + o.phase))
      quad(x - w, y, x, y - r, x + w, y, x, y + r, c, a)
      tri(x - w, y, x, y - r, x, y + r, WHITE, a * 0.74)
      tri(x - w, y, x, y + r, x, y + r * 0.25, 0x53ab22, a * 0.72)
    } else {
      quad(x - r, y, x, y - r, x + r, y, x, y + r, c, a)
      const b = r * 0.54
      if (o.kind === SHIELD) {
        quad(
          x - b * 0.7,
          y - b * 0.6,
          x + b * 0.7,
          y - b * 0.6,
          x + b * 0.55,
          y + b * 0.38,
          x,
          y + b,
          BLACK,
        )
        tri(x - b * 0.7, y - b * 0.6, x - b * 0.55, y + b * 0.38, x, y + b, BLACK)
      } else if (o.kind === MAGNET) {
        for (let i = -1; i <= 1; i += 2)
          line(x + i * b * 0.48, y - b * 0.6, x + i * b * 0.48, y + b * 0.6, b * 0.4, BLACK)
        line(x - b * 0.6, y + b * 0.55, x + b * 0.6, y + b * 0.55, b * 0.4, BLACK)
      } else {
        tri(x - b * 0.65, y - b * 0.7, x + b * 0.65, y - b * 0.7, x, y, BLACK)
        tri(x - b * 0.65, y + b * 0.7, x + b * 0.65, y + b * 0.7, x, y, BLACK)
      }
    }
  }
  function hazard(o, z) {
    face(o.side)
    const pos = o.oldX + (o.x - o.oldX) * blend
    const k = F / z,
      l = pos - o.w,
      r = pos + o.w,
      a = clamp(1.6 - z / 11500, 0.25, 1)
    const red = opt.palette ? 0xff6429 : PINK
    fade = a
    if (o.kind === GAP) {
      const near = Math.max(130, z - 320)
      strip(-600, 600, near, z + 320, 596, 0x01010a, 1)
      cross(-600, 600, 596, near, 15, red, 1)
      cross(-600, 600, 596, z + 320, 15, red, 1)
      for (let j = -560; j < 600; j += 90) cross(j, j + 43, 596, z + 300, 20, WHITE, 1)
    } else if (o.kind === BLOCK) {
      const near = Math.max(z - 115, 140)
      strip(l, r, near, z + 115, 370, 0x91204c, 1)
      const b = F / near
      quad(
        px(l, 370, b),
        py(l, 370, b),
        px(r, 370, b),
        py(r, 370, b),
        px(r, 600, b),
        py(r, 600, b),
        px(l, 600, b),
        py(l, 600, b),
        0x611534,
        a,
      )
      for (let j = 0; j <= 1; j++) {
        const x = j ? r : l
        beam(px(x, 370, b), py(x, 370, b), px(x, 600, b), py(x, 600, b), 10 * b, red, a)
        line(
          px(x, 370, b),
          py(x, 370, b),
          px(-x + 2 * pos, 600, b),
          py(-x + 2 * pos, 600, b),
          14 * b,
          red,
          a,
        )
      }
      cross(l, r, 370, near, 10, WHITE, a)
    } else if (o.kind === BLADE) {
      const x = px(o.x, 500, k),
        y = py(o.x, 500, k),
        b = 115 * k
      halo(x, y, b * 1.6, red, a)
      for (let i = 0; i < 12; i++) {
        const t = clock * 6 + (i * TAU) / 12
        tri(
          x,
          y,
          x + b * Math.cos(t),
          y + b * Math.sin(t),
          x + 0.77 * b * Math.cos(t + 0.67),
          y + 0.77 * b * Math.sin(t + 0.67),
          i % 2 ? red : WHITE,
          a,
        )
      }
      line(x - 25 * k, y, x + 25 * k, y, 50 * k, BLACK, a)
    } else {
      for (let j = 0; j <= 1; j++) {
        const x = j ? r : l
        line(px(x, 600, k), py(x, 600, k), px(x, 465, k), py(x, 465, k), 24 * k, red, a)
        halo(px(x, 500, k), py(x, 500, k), 81 * k, red, a)
      }
      let x = px(l, 501, k),
        y = py(l, 501, k)
      const steps = o.kind === ARC ? 20 : 1
      for (let j = 1; j <= steps; j++) {
        const t = l + ((r - l) * j) / steps,
          h = 501 + (steps > 1 ? Math.sin(j * 39 + Math.floor(clock * (opt.flash ? 3 : 12))) * 44 : 0)
        const u = px(t, h, k),
          v = py(t, h, k)
        beam(x, y, u, v, (o.live ? 23 : 4) * k, red, o.live ? a : a * 0.32)
        if (o.live) line(x, y, u, v, 6 * k, WHITE, a)
        x = u
        y = v
      }
      if (o.kind === PULSE)
        cross(l, l + (o.w * 2 * ((tick + o.phase) % 180)) / 180, 450, z, 8, 0xffc42b, 1)
    }
  }
  const order = new Uint8Array(96),
    sparks = new Float32Array(96 * 5)
  let head = 0
  function burst(color) {
    if (!opt.particles) return
    for (let i = 0; i < 8 * (quality + 1); i++) {
      const j = head * 5
      head = (head + 1) % 96
      sparks[j] = clock
      sparks[j + 1] = Math.cos(i * 13.4)
      sparks[j + 2] = Math.sin(i * 13.4)
      sparks[j + 3] = color
      sparks[j + 4] = 160 + i * 13
    }
  }
  // Local rider coordinates, jointed silhouette and segmented armour.
  let ox, oy, scale
  function limb(a, b, c, d, w, color) {
    line(ox + a * scale, oy + b * scale, ox + c * scale, oy + d * scale, w * scale, color)
  }
  function plate(a, b, c, d, e, f, h, i, color) {
    quad(
      ox + a * scale,
      oy + b * scale,
      ox + c * scale,
      oy + d * scale,
      ox + e * scale,
      oy + f * scale,
      ox + h * scale,
      oy + i * scale,
      color,
    )
  }
  function rider(x, y, k, g, lean) {
    const dark = 0x060918,
      mid = 0x354260,
      ice = 0x9cadcf
    ox = x
    oy = y
    scale = k
    halo(x, y, k * 155, 0x04dfff, 0.46)
    for (let i = -1; i <= 1; i += 2) {
      const u = x + i * 28 * k,
        v = y + 65 * k
      tri(u - 11 * k, v, u + 11 * k, v, u + i * 69 * k, 1100, 0x15ddff, 0.34)
      beam(u, v, u + i * 69 * k, 1100, 3 * k, 0x8cffff, 0.91)
    }
    plate(-54, 56, 40, 44, 61, 62, -34, 86, LIME)
    plate(-54, 51, 43, 41, 61, 56, -36, 77, dark)
    plate(-33, 54, 30, 45, 46, 54, -31, 68, mid)
    limb(-29, 76, 15, 67, 5, WHITE)
    // crouched legs
    limb(-7, -8, 34, 13, 30, dark)
    limb(33, 8, 21, 49, 22, dark)
    limb(35, 12, 25, 36, 13, ice)
    limb(14, 48, 42, 46, 13, WHITE)
    limb(-10, -8, -36, 25, 35, dark)
    limb(-37, 18, -20, 57, 24, dark)
    plate(-47, 16, -24, 24, -14, 48, -32, 45, WHITE)
    limb(-37, 32, -21, 36, 5, LIME)
    limb(-32, 57, -3, 57, 14, dark)
    limb(-30, 60, -4, 60, 4, 0x54faff)
    ox += lean * k
    const sway = 6 * Math.sin(clock * 3)
    limb(12, -54, 44, -26, 19, dark)
    limb(41, -27, 80, -30 + sway, 15, WHITE)
    limb(73, -29 + sway, 91, -24 + sway, 13, dark)
    limb(59, -27, 67, -27, 15, LIME)
    limb(-23, -53, -54, -20, 21, mid)
    limb(-51, -24, -81, -7 - sway, 16, WHITE)
    limb(-76, -10 - sway, -94, 3 - sway, 13, dark)
    limb(-68, -15, -61, -19, 18, LIME)
    plate(-34, -65, 21, -66, 12, 3, -23, 4, dark)
    plate(-39, -58, -17, -70, -9, -41, -31, -35, WHITE)
    plate(12, -69, 31, -61, 34, -42, 6, -44, ice)
    plate(-28, -60, 18, -61, 8, -14, -19, -10, mid)
    plate(-21, -55, 12, -57, 8, -22, -13, -18, dark)
    limb(-15, -46, 5, -48, 5, LIME)
    limb(-11, -37, 3, -39, 4, LIME)
    limb(-21, -6, 9, -9, 6, ice)
    plate(-25, -91, 14, -99, 25, -73, -14, -59, dark)
    plate(-26, -88, -15, -104, 12, -105, 24, -92, WHITE)
    plate(-26, -88, 24, -92, 20, -72, -19, -67, ice)
    plate(-26, -88, 23, -91, 23, -80, -23, -76, dark)
    limb(-22, -81, 14, -85, 4, LIME)
    limb(-22, -72, -7, -70, 5, WHITE)
    if (g.shield || g.grace) {
      for (let i = 0; i < 24; i++) {
        const t = (i * TAU) / 24
        beam(
          x + 113 * k * Math.cos(t),
          y + 113 * k * Math.sin(t),
          x + 113 * k * Math.cos(t + 0.25),
          y + 113 * k * Math.sin(t + 0.25),
          3 * k,
          0x41ffff,
          0.85,
        )
      }
    }
    if (opt.particles)
      for (let j = 0; j < sparks.length; j += 5) {
        const t = clock - sparks[j]
        if (t < 0 || t > 0.46 || !sparks[j + 4]) continue
        const b = sparks[j + 4] * t,
          u = x + b * sparks[j + 1],
          v = y + b * sparks[j + 2]
        line(u, v, u + 12 * sparks[j + 1], v + 12 * sparks[j + 2], 4, sparks[j + 3], 1 - t / 0.46)
      }
  }
  function render(g, f, time, menu, shake) {
    n = 0
    blend = f
    clock = time
    tick = g.tick
    const narrow = W < 920
    const roll = ((opt.motion ? g.side : g.oldRoll + (g.roll - g.oldRoll) * f) * TAU) / 4
    const spin = opt.motion
      ? 0
      : menu
        ? -0.18 + 0.06 * Math.sin(time * 0.4)
        : 0.083 * Math.sin(time * 0.7)
    const angle = roll + spin
    C = Math.cos(angle)
    S = Math.sin(angle)
    X = W * (menu && !narrow ? 0.71 : 0.5) + shake * Math.cos(time * 168)
    Y = (menu && narrow ? 411 : narrow ? 472 : 380) + shake * Math.sin(time * 160)
    F = Math.min(820, W * 0.72)
    const camera = F * (menu && narrow ? 2.08 : Math.max(1.28, 1130 / W))
    travel = menu ? time * 330 : g.dist - (1 - f) * g.step
    gl.clearColor(0.012, 0.017, 0.06, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    halo(X, Y, 620, 0x3945ef, 0.5)
    for (let i = 0; i < 720; i++) {
      const t = i * 137.508 + angle,
        r = 12 + ((i * i * 73 + i * 419) % 850)
      const x = X + r * Math.cos(t),
        y = Y + r * Math.sin(t)
      tri(x - 1.6, y, x + 1.6, y, x, y + 3.4, WHITE, 0.9)
    }
    const base = Math.floor((travel - camera) / 600)
    for (let i = 24; i >= 0; i--) track((base + i) * 600 - travel, base + i)
    // Stable painter ordering of the fixed-size visible set.
    let count = 0
    for (let i = 0; i < g.pool.length; i++) {
      const o = g.pool[i]
      if (!o.kind || o.z + camera < 140 || o.z > 12100) continue
      let j = count
      while (j > 0 && g.pool[order[j - 1]].z < o.z) {
        order[j] = order[j - 1]
        j--
      }
      order[j] = i
      count++
    }
    for (let i = 0; i < count; i++) {
      const o = g.pool[order[i]],
        z = o.z + camera + (1 - f) * g.step
      if (o.kind >= CELL) item(o, z)
      else hazard(o, z)
    }
    face(0)
    const x = g.oldX + (g.x - g.oldX) * f,
      y = g.oldY + (g.y - g.oldY) * f
    const k = F / camera
    rider(
      px(x, -y, k),
      py(x, -y, k),
      menu && !narrow ? 1.39 : Math.min(0.94, W / 765),
      g,
      menu ? 9 : clamp((g.x - g.oldX) * C + (g.y - g.oldY) * S, -16, 16),
    )
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n)
    gl.drawArrays(gl.TRIANGLES, 0, n / 3)
  }
  return { resize, render, burst }
}
