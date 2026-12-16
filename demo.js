// The grid is fixed to the room. The scale and orange marker turn with
// the platform at one revolution per ten seconds.
function drawDisk(ctx, angle) {
  ctx.save()
  ctx.translate(384, 256)
  ctx.rotate(angle)
  function circle(radius, color, width) {
    ctx.beginPath()
    ctx.arc(0, 0, radius, 0, 2 * Math.PI)
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.stroke()
  }
  circle(214, '#76adae', 2)
  ctx.fillStyle = '#15525b'
  ctx.fill()
  circle(205, '#43898e', 9)
  circle(177, '#529699', 1)
  circle(144, '#38797f', 1)
  circle(96, '#38797f', 1)
  circle(48, '#38797f', 1)
  for (let i = 0; i < 120; i++) {
    ctx.save()
    ctx.rotate(i * Math.PI / 60)
    const major = i % 10 === 0
    ctx.fillStyle = major ? '#e8ffff' : '#9bcacc'
    ctx.fillRect(-1, -199, major ? 3 : 1.5, major ? 18 : 8)
    if (major) {
      ctx.font = '15px system-ui'
      ctx.textAlign = 'center'
      ctx.fillText(i*3 + '°', 0, -155)
      ctx.fillStyle = '#38797f'
      ctx.fillRect(0, -142, 1, 134)
    }
    ctx.restore()
  }
  circle(7, '#bde3df', 2)
  ctx.translate(127, 0)
  circle(18, '#ffe0b4', 2)
  ctx.fillStyle = '#ff793b'
  ctx.fill()
  ctx.restore()
}

export function drawDemo(canvas, angle, correction = 0) {
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#060b0e'
  ctx.fillRect(0, 0, 768, 512)
  ctx.save()
  ctx.translate(384, 256)
  ctx.rotate(-correction)
  ctx.translate(-384, -256)
  ctx.fillStyle = '#10242c'
  ctx.fillRect(0, 0, 768, 512)
  ctx.strokeStyle = '#213b44'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let x = 0; x < 768; x += 32) { ctx.moveTo(x, 0); ctx.lineTo(x, 512) }
  for (let y = 0; y < 512; y += 32) { ctx.moveTo(0, y); ctx.lineTo(768, y) }
  ctx.stroke()
  drawDisk(ctx, angle)
  ctx.restore()
}

export function createDemo() {
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 512
  const start = performance.now()
  let handle
  function draw(now) {
    drawDemo(canvas, (now - start) * Math.PI / 5000)
    handle = requestAnimationFrame(draw)
  }
  draw(start)
  const stream = canvas.captureStream(30)
  return {
    stream,
    stop() {
      cancelAnimationFrame(handle)
      stream.getTracks().forEach(track => track.stop())
    }
  }
}
