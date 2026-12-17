// Fixed overhead camera, 6 clockwise RPM. The ball is free to move independently of the disk.
const art = new Map()
function makeArt(ticks) {
  if (art.has(ticks)) return art.get(ticks)
  const backdrop = document.createElement('canvas')
  backdrop.width = 768
  backdrop.height = 512
  const bg = backdrop.getContext('2d')
  const disk = document.createElement('canvas')
  disk.width = disk.height = 400
  const d = disk.getContext('2d')
  const tau = 2 * Math.PI

  const shade = bg.createRadialGradient(384, 256, 40, 384, 256, 510)
  shade.addColorStop(0, '#123c41')
  shade.addColorStop(1, '#09272e')
  bg.fillStyle = shade
  bg.fillRect(0, 0, 768, 512)
  bg.strokeStyle = 'rgba(44, 126, 132, .42)'
  bg.lineWidth = 1
  bg.beginPath()
  for (let x = 0; x < 768; x += 32) { bg.moveTo(x + .5, 0); bg.lineTo(x + .5, 512) }
  for (let y = 0; y < 512; y += 32) { bg.moveTo(0, y + .5); bg.lineTo(768, y + .5) }
  bg.stroke()

  d.translate(200, 200)
  const metal = d.createLinearGradient(-150, -190, 150, 190)
  metal.addColorStop(0, '#087971')
  metal.addColorStop(.32, '#096b63')
  metal.addColorStop(.65, '#075b55')
  metal.addColorStop(1, '#03443f')
  d.beginPath()
  d.arc(0, 0, 190, 0, tau)
  d.fillStyle = metal
  d.shadowColor = '#001719bb'
  d.shadowBlur = 7
  d.shadowOffsetY = 4
  d.fill()
  d.shadowColor = 'transparent'
  // Seeded grain is generated once, then rotated with the metal surface.
  const grain = document.createElement('canvas')
  grain.width = grain.height = 400
  const g = grain.getContext('2d')
  const pixels = g.createImageData(400, 400)
  let seed = 1937
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const v = seed >>> 24
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = v
    pixels.data[i + 3] = 14
  }
  g.putImageData(pixels, 0, 0)
  d.save()
  d.clip()
  d.drawImage(grain, -200, -200)
  d.restore()
  function ring(radius, color, width) {
    d.beginPath()
    d.arc(0, 0, radius, 0, tau)
    d.strokeStyle = color
    d.lineWidth = width
    d.stroke()
  }
  ring(189, '#299e91', 1.5)
  ring(187, 'rgba(1, 43, 40, .65)', 1)
  for (const r of [42, 80, 118]) ring(r, '#daeee7', 1.25)
  d.strokeStyle = 'rgba(207, 232, 219, .63)'
  d.lineWidth = .7
  d.beginPath()
  d.moveTo(-127, 0); d.lineTo(127, 0)
  d.moveTo(0, -127); d.lineTo(0, 127)
  d.stroke()
  d.fillStyle = '#e4f0df'
  if (ticks) for (let i = 0; i < 144; i++) {
    d.save()
    d.rotate(i * tau / 144)
    const major = i % 36 === 0, medium = i % 6 === 0
    d.fillRect(major ? 134 : medium ? 141 : 149, major ? -1.15 : -.65,
      major ? 24 : medium ? 16 : 8, major ? 2.3 : 1.3)
    d.restore()
  }
  for (let i = 0; i < 4; i++) {
    d.save()
    d.rotate(i * tau / 4)
    const screw = d.createRadialGradient(174, -2, .3, 176, 0, 7)
    screw.addColorStop(0, '#e5e3ca')
    screw.addColorStop(.48, '#a8b9a9')
    screw.addColorStop(.72, '#59665c')
    screw.addColorStop(1, '#173c36')
    d.fillStyle = screw
    d.beginPath(); d.arc(176, 0, 7, 0, tau); d.fill()
    d.fillStyle = '#344941'
    d.fillRect(173, -.7, 6, 1.4)
    d.restore()
  }
  const result = {backdrop, disk}
  art.set(ticks, result)
  return result
}

function paint(ctx, angle, ticks) {
  const {backdrop, disk} = makeArt(ticks)
  ctx.drawImage(backdrop, 0, 0)
  ctx.save()
  ctx.translate(384, 256)
  ctx.scale(1.16, 1.16)
  ctx.rotate(angle)
  ctx.drawImage(disk, -200, -200)
  ctx.restore()
}

const flight = 4
export function demoClock(seconds) {
  const cycle = flight + 1
  const start = Math.floor(seconds / cycle) * flight
  return {time: start + Math.min(seconds % cycle, flight), start}
}
const omega = 2 * Math.PI / 10
const launch = t => ({x: 384 + 49 * t, y: 256})

// Express a laboratory position in the axes at the instant of observation.
function relativePosition(point, pivot, phase) {
  const x = point.x - pivot.x, y = point.y - pivot.y
  const c = Math.cos(phase), s = Math.sin(phase)
  return {x: pivot.x + c*x + s*y, y: pivot.y - s*x + c*y}
}

function drawTrail(ctx, points) {
  const ball = points[points.length - 1]
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(points[0].x, points[0].y)
  for (const point of points) ctx.lineTo(point.x, point.y)
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.strokeStyle = '#092f34b3'
  ctx.lineWidth = 8
  ctx.stroke()
  ctx.strokeStyle = '#ffdd78'
  ctx.lineWidth = 4.5
  ctx.stroke()
  const fill = ctx.createRadialGradient(ball.x-5, ball.y-6, 1, ball.x, ball.y, 14)
  fill.addColorStop(0, '#fff6cd')
  fill.addColorStop(.37, '#ffaf37')
  fill.addColorStop(.78, '#fa711b')
  fill.addColorStop(1, '#b83c07')
  ctx.beginPath()
  ctx.arc(ball.x, ball.y, 13, 0, 2*Math.PI)
  ctx.fillStyle = fill
  ctx.shadowColor = '#001d20'
  ctx.shadowBlur = 6
  ctx.shadowOffsetY = 3
  ctx.fill()
  ctx.restore()
}

// A tick-free snapshot of the same launch in the two frames.
export function drawPreview(canvas, rotating) {
  const ctx = canvas.getContext('2d')
  const t = 3.6
  paint(ctx, rotating ? 0 : omega*t, false)
  const pivot = {x:384, y:256}
  drawTrail(ctx, Array.from({length: 121}, (_, i) => {
    const time = t*i/120
    return relativePosition(launch(time), pivot, rotating ? omega*time : 0)
  }))
}

export function createDemo(canvas) {
  const lab = canvas.getContext('2d')
  const frame = document.createElement('canvas')
  frame.width = canvas.width
  frame.height = canvas.height
  const ctx = frame.getContext('2d')
  let lastStart, phases = []
  return (time, start, center, phaseAtTime) => {
    const elapsed = time - start
    const phase = phaseAtTime(time)
    if (start !== lastStart) {
      phases = []
      lastStart = start
    }
    const origin = {x:center.x * canvas.width, y:center.y * canvas.height}
    const ball = launch(elapsed)
    // Sample each phase once so speed changes cannot rewrite earlier motion.
    while (phases.length / 60 < elapsed) {
      phases.push(phaseAtTime(start + phases.length / 60))
    }
    const trail = phases.map((angle, i) => relativePosition(launch(i / 60), origin, angle))
    trail.push(relativePosition(ball, origin, phase))
    paint(lab, time * omega, true)
    ctx.drawImage(canvas, 0, 0)
    drawTrail(lab, [launch(0), ball])
    // Undo just the current view transform before the shared WebGL pass.
    // The recorded canvas consequently includes the rotating trail and crop.
    ctx.save()
    ctx.translate(origin.x, origin.y)
    ctx.rotate(phase)
    ctx.translate(-origin.x, -origin.y)
    drawTrail(ctx, trail)
    ctx.restore()
    return frame
  }
}
