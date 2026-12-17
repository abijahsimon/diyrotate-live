import { createRenderer } from './renderer.js'
import { createScience } from './science.js'
import { createSource } from './source.js'
import { recordCanvas } from './recording.js'
import { createDemo, drawPreview } from './demo.js'

const el = id => document.getElementById(id)
const views = document.querySelector('.views')
const lab = el('labVideo')
const stage = el('labStage')
const output = el('correctedCanvas')
const rpm = el('rpmInput')
const cropEnabled = el('cropEnabled')
const size = el('cropSize')
const guide = el('cropGuide')
const record = el('recordBtn')
const download = el('exportLink')
const canRecord = typeof MediaRecorder !== 'undefined' && !!output.captureStream
const previews = document.querySelectorAll('.preview')
function showPreview() {
  drawPreview(previews[0], false)
  drawPreview(previews[1], true)
}
showPreview()
let demo

let kind = null
let demoSpeed = null
let render, science, lastTime, stopRecording, downloadURL
let center = {x: .5, y: .5}
// Center coordinates are image fractions. Radius is a fraction of the shorter
// dimension so the mask stays circular at every source and screen aspect ratio.
const crop = {x: .5, y: .5, radius: size.valueAsNumber / 200}
let followsPivot = true
const clamp = (n, low, high) => Math.max(low, Math.min(high, n))
function say(message) {
  el('statusText').textContent = message
}
function locate(element, point) {
  element.style.left = point.x * 100 + '%'
  element.style.top = point.y * 100 + '%'
}
function updateCrop() {
  const width = kind && !demo ? lab.videoWidth : 768
  const height = kind && !demo ? lab.videoHeight : 512
  if (!width || !height) return
  const enabled = cropEnabled.checked
  guide.hidden = size.disabled = !enabled
  const percent = (size.valueAsNumber - size.min) / (size.max - size.min) * 100
  size.style.setProperty('--fill', percent + '%')
  crop.radius = size.valueAsNumber / 200
  const radius = crop.radius * Math.min(width, height)
  const target = followsPivot ? center : crop
  crop.x = clamp(target.x, radius / width, 1 - radius / width)
  crop.y = clamp(target.y, radius / height, 1 - radius / height)
  locate(guide, crop)
  guide.style.width = 2 * radius / width * 100 + '%'
  // Both display layers use the same circle. The shader independently
  // masks the recorded pixels, excluding the handles and pivot guides.
  const clip = enabled ? 'circle(' + (radius / Math.hypot(width,height) * Math.SQRT2 * 100) +
    '% at ' + crop.x * 100 + '% ' + crop.y * 100 + '%)' : ''
  previews[1].style.clipPath = output.style.clipPath = clip
  el('correctedPivot').hidden = enabled &&
    Math.hypot((center.x-crop.x)*width, (center.y-crop.y)*height) > radius
}
function setCenter(point) {
  center = point
  locate(el('pivot'), point)
  locate(el('correctedPivot'), point)
  updateCrop()
}
function recenter() {
  followsPivot = true
  setCenter({x: .5, y: .5})
}
el('recenterBtn').onclick = recenter
cropEnabled.onchange = size.oninput = updateCrop

function imagePoint(event, surface) {
  const rect = surface.getBoundingClientRect()
  return {
    x: clamp((event.clientX - rect.left) / rect.width, 0, 1),
    y: clamp((event.clientY - rect.top) / rect.height, 0, 1)
  }
}
function dragOn(element, begin) {
  element.onpointerdown = event => {
    if (event.button !== 0 || !event.isPrimary || views.classList.contains('present')) return
    element.setPointerCapture(event.pointerId)
    const move = begin(event)
    element.onpointermove = next => {
      if (next.pointerId === event.pointerId) move(next)
    }
  }
  element.onlostpointercapture = () => { element.onpointermove = null }
}
dragOn(stage, event => {
  const move = next => setCenter(imagePoint(next, stage))
  move(event)
  return move
})
dragOn(guide, event => {
  const surface = el('canvasStage')
  const rect = surface.getBoundingClientRect()
  const start = imagePoint(event, surface)
  const origin = {...crop}
  const resize = event.target !== guide
  return next => {
    const point = imagePoint(next, surface)
    if (resize) {
      const dx = (point.x - origin.x) * rect.width
      const dy = (point.y - origin.y) * rect.height
      size.value = 200 * Math.hypot(dx,dy) / Math.min(rect.width,rect.height)
    } else {
      followsPivot = false
      crop.x = origin.x + point.x - start.x
      crop.y = origin.y + point.y - start.y
    }
    updateCrop()
  }
})
function arrowMove(event, point, change) {
  const delta = {ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1]}[event.key]
  if (!delta) return
  event.preventDefault()
  const step = event.shiftKey ? 10 : 1
  change({
    x: clamp(point.x + delta[0] * step / (lab.videoWidth || 768), 0, 1),
    y: clamp(point.y + delta[1] * step / (lab.videoHeight || 512), 0, 1)
  })
}
stage.onkeydown = event => arrowMove(event, center, setCenter)
guide.onkeydown = event => arrowMove(event, crop, point => {
  followsPivot = false
  Object.assign(crop, point)
  updateCrop()
})
function changeRate() {
  if (rpm.validity.valid) science?.setRate(rpm.valueAsNumber, lastTime ?? 0)
}
rpm.oninput = changeRate
rpm.onchange = () => rpm.reportValidity()
rpm.onkeydown = event => {
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
  event.preventDefault()
  const step = event.shiftKey ? 1 : .1
  const value = rpm.valueAsNumber || 0
  rpm.value = Number((value + (event.key === 'ArrowUp' ? step : -step)).toFixed(8))
  changeRate()
}

function updateRatio() {
  views.style.setProperty('--ratio', lab.videoWidth && kind && !demo ? lab.videoWidth/lab.videoHeight : 1.5)
  updateCrop()
}
lab.onresize = updateRatio
function updateSourceControls(pending) {
  const current = pending || kind
  const camera = current === 'camera'
  const file = current === 'file'
  el('cameraBtn').textContent = camera ? pending ? 'Cancel' : 'Stop camera' : 'Use camera'
  el('fileLabel').textContent = file ? pending ? 'Cancel' : 'Stop video' : 'Choose video'
  el('uploadIcon').toggleAttribute('hidden', file)
  el('demoBtn').textContent = current === 'demo' ? 'Exit demo' : 'Try a demo'
  document.body.classList.toggle('playing', !!kind)
  document.body.classList.toggle('demo', kind === 'demo')
  record.disabled = !kind || !canRecord || !!stopRecording
}
let pending = null
const source = createSource(lab, {
  onPending(type) {
    pending = type
    updateSourceControls(type)
    say(type === 'camera' ? 'Opening camera…' : 'Opening video…')
  },
  onReady(type) {
    if (!render) render = createRenderer(output)
    pending = null
    kind = type
    if (kind === 'demo') {
      demo = createDemo(previews[0])
      demoSpeed = rpm.value
      rpm.value = '6'
    }
    science = createScience()
    lastTime = undefined
    cropEnabled.checked = kind === 'demo'
    size.value = size.defaultValue
    recenter()
    updateRatio()
    updateSourceControls()
    say(kind === 'demo' ? 'Coriolis effect · Compare the gold trails at 6 and 0 rev/min.' : '')
  },
  onFrame(time, launchTime) {
    if (lastTime === undefined) science.setRate(rpm.validity.valid ? rpm.valueAsNumber : 0, time)
    lastTime = time
    const frame = demo ? demo(time, launchTime, center, science.phaseAtTime) : lab
    render(frame, center, science.phaseAtTime(time), cropEnabled.checked ? crop : null)
  },
  onStop() {
    stopRecording?.()
    if (demo) {
      demo = null
      showPreview()
    }
    if (demoSpeed !== null) rpm.value = demoSpeed
    demoSpeed = null
    pending = kind = science = null
    cropEnabled.checked = true
    size.value = size.defaultValue
    recenter()
    updateRatio()
    updateSourceControls()
    say('')
  },
  onError: say
})
function choose(type) {
  if ((pending || kind) === type) {
    source.stop()
    return
  }
  if (!rpm.reportValidity()) return
  if (type === 'file') el('fileInput').click()
  else source.start(type)
}
el('cameraBtn').onclick = () => choose('camera')
el('fileBtn').onclick = () => choose('file')
el('demoBtn').onclick = () => choose('demo')
el('fileInput').onchange = event => {
  const file = event.target.files[0]
  if (file) source.start('file', file)
  event.target.value = ''
}

function recordLabel(label, recording) {
  record.setAttribute('aria-label', label)
  record.title = label
  record.setAttribute('aria-pressed', String(recording))
}
function exportVideo(blob) {
  if (downloadURL) URL.revokeObjectURL(downloadURL)
  downloadURL = URL.createObjectURL(blob)
  download.href = downloadURL
  const extension = blob.type.includes('mp4') ? '.mp4' : '.webm'
  download.download = 'DIYrotate-' + new Date().toISOString().replace(/:/g,'-') + extension
  download.hidden = false
  say('Recording ready to export.')
}
if (!canRecord) recordLabel('Recording unavailable in this browser', false)
record.onclick = () => {
  if (stopRecording) {
    record.disabled = true
    stopRecording()
    return
  }
  try {
    stopRecording = recordCanvas(output, exportVideo, () => {
      stopRecording = null
      recordLabel('Record rotating view', false)
      record.disabled = !kind
    }, say)
    recordLabel('Stop recording', true)
    say('Recording the rotating frame.')
  } catch (error) { say('Recording unavailable. ' + error.message) }
}
function present(enabled) {
  views.classList.toggle('present', enabled)
  const label = enabled ? 'Exit fullscreen' : 'Enter fullscreen'
  el('fullscreenBtn').title = label
  el('fullscreenBtn').setAttribute('aria-label', label)
}
el('fullscreenBtn').onclick = async () => {
  if (document.fullscreenElement) return document.exitFullscreen()
  if (views.classList.contains('present')) return present(false)
  present(true)
  try {
    await views.requestFullscreen()
  } catch {
    // Keep the viewport-filling layout on devices without native fullscreen.
    el('fullscreenBtn').focus()
  }
}
document.addEventListener('fullscreenchange', () => present(!!document.fullscreenElement))
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !document.fullscreenElement) present(false)
})
output.addEventListener('webglcontextlost', event => {
  event.preventDefault()
  source.stop()
  render = null
  say('Graphics interrupted. Restart the source when graphics recover.')
})
window.addEventListener('pagehide', () => source.stop())
recenter()
