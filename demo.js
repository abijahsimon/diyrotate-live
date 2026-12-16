// A fixed overhead camera viewing a disk at exactly 6 clockwise RPM.
// One full revolution takes ten seconds. The orange dot is the sync marker.
export function createDemo() {
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 512
  const ctx = canvas.getContext('2d')
  const start = performance.now()
  let handle
  function draw(now) {
    ctx.fillStyle = '#102c34'
    ctx.fillRect(0, 0, 768, 512)
    ctx.strokeStyle = '#25434b'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let x = 0; x < 768; x += 32) { ctx.moveTo(x, 0); ctx.lineTo(x, 512) }
    for (let y = 0; y < 512; y += 32) { ctx.moveTo(0, y); ctx.lineTo(768, y) }
    ctx.stroke()
    ctx.save()
    ctx.translate(384, 256)
    ctx.rotate((now - start) * Math.PI / 5000)
    ctx.fillStyle = '#4e9897'
    ctx.beginPath()
    ctx.arc(0, 0, 208, 0, 2 * Math.PI)
    ctx.fill()
    for (const radius of [64, 128, 190, 206]) {
      ctx.strokeStyle = '#afd5c9'
      ctx.beginPath()
      ctx.arc(0, 0, radius, 0, 2 * Math.PI)
      ctx.stroke()
    }
    for (let i = 0; i < 60; i++) {
      ctx.save()
      ctx.rotate(i * Math.PI / 30)
      ctx.fillStyle = '#d1e7d7'
      ctx.fillRect(i % 5 ? 195 : 183, -1, i % 5 ? 8 : 20, 2)
      ctx.restore()
    }
    ctx.fillStyle = '#ff793b'
    ctx.beginPath()
    ctx.arc(147, 0, 15, 0, 2 * Math.PI)
    ctx.fill()
    ctx.restore()
    handle = requestAnimationFrame(draw)
  }
  draw(start)
  const stream = canvas.captureStream(30)
  return {stream, stop() { cancelAnimationFrame(handle); stream.getTracks().forEach(track => track.stop()) }}
}
