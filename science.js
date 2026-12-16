// Coordinates are fractions of image edges (x right, y down). Phase is
// clockwise platform motion in radians. No dependency on browser or frame rate.
const TAU = 2 * Math.PI
export function createScience({ rateRpm = 0, center = {x: .5, y: .5} } = {}) {
  let anchorTime = 0, anchorPhase = 0, rate = rateRpm
  let marker = null, lost = false
  function phaseAtTime(seconds) {
    return anchorPhase + (seconds - anchorTime) * rate * TAU / 60
  }
  function setRate(rpm, seconds) {
    anchorPhase = phaseAtTime(seconds)
    anchorTime = seconds
    rate = rpm
  }
  function resetMarker(seconds = anchorTime) {
    setRate(rate, seconds)
    marker = null
    lost = false
  }
  function setMarker(point, rgba, width, height, seconds = anchorTime) {
    const x = Math.max(0, Math.min(width-1, Math.floor(point.x * width)))
    const y = Math.max(0, Math.min(height-1, Math.floor(point.y * height)))
    const dx = x + .5 - center.x * width, dy = y + .5 - center.y * height
    const offset = 4 * (y * width + x)
    marker = {
      color: rgba.slice(offset, offset+3),
      radius: Math.hypot(dx, dy),
      offset: phaseAtTime(seconds) - Math.atan2(dy, dx)
    }
    lost = false
  }
  function updateFrame(rgba, width, height, {timeSeconds = anchorTime, colorTolerance = 48} = {}) {
    const predicted = phaseAtTime(timeSeconds)
    const missing = () => {
      lost = true
      return {found:false, lost:true, reacquired:false, point:null, phase:predicted}
    }
    if (!marker) return missing()
    const cx = center.x * width, cy = center.y * height
    const band = Math.max(4, .15 * marker.radius)
    const outer = marker.radius + band, inner = Math.max(0, marker.radius - band)
    const limit = 3 * colorTolerance ** 2
    let sumX = 0, sumY = 0, count = 0
    for (let y = Math.max(0, Math.floor(cy-outer)); y < Math.min(height, cy+outer); y++) {
      const dy = y + .5 - cy
      for (let x = Math.max(0, Math.floor(cx-outer)); x < Math.min(width, cx+outer); x++) {
        const dx = x + .5 - cx, r2 = dx*dx + dy*dy
        if (r2 < inner*inner || r2 > outer*outer) continue
        const i = 4 * (y * width + x)
        const err = (rgba[i]-marker.color[0])**2 + (rgba[i+1]-marker.color[1])**2 + (rgba[i+2]-marker.color[2])**2
        if (err < limit) { sumX += dx; sumY += dy; count++ }
      }
    }
    if (!count) return missing()
    const x = sumX/count, y = sumY/count
    // Color spread around the ring has an unreliable bearing.
    if (Math.hypot(x,y) < Math.max(.5 * marker.radius, marker.radius-band)) return missing()
    const angle = Math.atan2(y, x) + marker.offset
    anchorPhase = angle + TAU * Math.round((predicted-angle)/TAU)
    anchorTime = timeSeconds
    const reacquired = lost
    lost = false
    return {found:true, lost, reacquired, point:{x:(cx+x)/width, y:(cy+y)/height}, phase:anchorPhase}
  }
  return {phaseAtTime, setRate, setMarker, resetMarker, updateFrame, setCenter(point) {center = {...point}}}
}
