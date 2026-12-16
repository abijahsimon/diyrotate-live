import { createRenderer } from './renderer.js'
import { createRateMeter, createScience } from './science.js'
import { createSource } from './source.js'
import { recordCanvas } from './recording.js'
import { drawDemo } from './demo.js'

const el = id => document.getElementById(id)
const views = document.querySelector('.views')
const lab = el('labVideo')
const stage = el('labStage')
const output = el('correctedCanvas')
const rpm = el('rpmInput')
const clockwise = el('directionCW')
const record = el('recordBtn')
const download = el('exportLink')
const canRecord = typeof MediaRecorder !== 'undefined' && !!output.captureStream
const meter = createRateMeter()
const still = document.createElement('canvas')
still.className = 'marker-frame'
still.hidden = true
stage.insertBefore(still, el('crosshair'))
const analysisCanvas = document.createElement('canvas')
const analysis = analysisCanvas.getContext('2d', {willReadFrequently: true})
const previews = document.querySelectorAll('.preview')
drawDemo(previews[0], -.78)
drawDemo(previews[1], -.78, -.78)

let panel = 'source'
let mode = 'manual'
let kind = null
let center = {x: .5, y: .5}
let cursor = {...center}
let science, render, demoSettings, stopRecording, downloadURL
let lastTime = 0
let selection = null
let tracking = false
let lost = false
let measured = null
let readingTime = -Infinity
let drag = null

function say(message) {
  el('statusText').textContent = message
}
function pressed(id, value) {
  el(id).setAttribute('aria-pressed', String(value))
}
function locate(node, point) {
  node.style.left = point.x * 100 + '%'
  node.style.top = point.y * 100 + '%'
}
function signedRate() {
  return rpm.valueAsNumber * (clockwise.checked ? 1 : -1)
}
function formatRate(value) {
  if (value === null) return 'Measuring…'
  if (Math.abs(value) < .05) return '0 RPM'
  return Math.abs(value).toFixed(2) + ' RPM ' + (value > 0 ? '↻ CW' : '↺ CCW')
}
function updateReadout() {
  const lock = el('lock')
  lock.hidden = !kind || mode !== 'auto'
  lock.classList.toggle('lost', lost)
  lock.textContent = lost ? 'Marker lost' : tracking ? 'Tracking locked' : 'Select a marker'
  el('rate').textContent = !kind ? '' : tracking && !lost ? formatRate(measured) : 'Manual · ' + formatRate(signedRate())
  el('measurement').textContent = lost ? 'Using manual RPM' : tracking ? formatRate(measured) : ''
  el('swatch').hidden = !tracking
}
function editing() {
  return !!kind && panel === 'calibrate' && !views.classList.contains('present')
}
function updateControls() {
  const calibrating = editing()
  el('sourcePanel').hidden = panel !== 'source'
  el('calibration').hidden = panel !== 'calibrate'
  el('sourceBtn').setAttribute('aria-expanded', String(panel === 'source'))
  el('calibrateBtn').setAttribute('aria-expanded', String(panel === 'calibrate'))
  pressed('observeBtn', panel === 'observe')
  pressed('manualMode', mode === 'manual')
  pressed('autoMode', mode === 'auto')
  el('manualPanel').hidden = mode !== 'manual'
  el('autoPanel').hidden = mode !== 'auto'
  el('markerPickBtn').disabled = el('centerBtn').disabled = !kind
  el('markerPickBtn').textContent = selection ? 'Cancel selection' : tracking ? 'Replace marker' : 'Pick marker'
  el('labHint').textContent = selection ? 'Frozen image' : 'Fixed camera'
  el('centerReadout').value = Math.round(center.x * 100) + '%, ' + Math.round(center.y * 100) + '%'
  el('prompt').hidden = !calibrating
  el('prompt').textContent = selection ? 'Select the colored dot on the rim' : tracking ? 'Tracking marker · drag the center to recalibrate' : 'Tap or drag to place the center'
  stage.tabIndex = calibrating ? 0 : -1
  stage.classList.toggle('editing', calibrating)
  stage.setAttribute('aria-label', selection ? 'Choose a marker with arrow keys and Enter. Escape cancels.' : 'Laboratory frame. In calibration, use arrow keys to move the center.')
  still.hidden = !selection
  el('crosshair').hidden = !calibrating
  locate(el('crosshair'), selection ? cursor : center)
  el('markerBox').hidden = !calibrating || !tracking || lost
  updateReadout()
}
function clearMarker() {
  selection = null
  tracking = lost = false
  measured = null
  readingTime = -Infinity
  science?.resetMarker(lastTime)
  meter.reset()
}
function setFocus(focus) {
  views.classList.toggle('focus', focus)
  pressed('compareBtn', !focus)
  pressed('focusBtn', focus)
}
function openPanel(next) {
  if (panel === 'calibrate' && next !== 'source' && !rpm.reportValidity()) return
  if (selection) cancelPick()
  panel = next
  if (next === 'calibrate') setFocus(false)
  updateControls()
  if (next === 'observe' && !kind) setFocus(false)
  if (!kind && next !== 'source') say('Choose a source to start the experiment.')
  else if (next === 'observe') say('Open Calibrate to adjust rotation or Source to switch video.')
  else if (next === 'calibrate') say('Place the crosshair on the axle. Arrow keys move one pixel, Shift moves ten.')
  else say('Choose a camera, a video file or the built-in demo.')
}
el('sourceBtn').onclick = () => openPanel(panel === 'source' && kind ? 'observe' : 'source')
el('calibrateBtn').onclick = () => openPanel(panel === 'calibrate' ? 'observe' : 'calibrate')
el('observeBtn').onclick = () => openPanel('observe')
el('compareBtn').onclick = () => setFocus(false)
el('focusBtn').onclick = () => {
  if (panel === 'calibrate') openPanel('observe')
  if (panel === 'calibrate') return
  setFocus(true)
}
function setMode(next) {
  if (mode === next || !rpm.reportValidity()) return
  clearMarker()
  mode = next
  updateControls()
  say(mode === 'auto' ? 'Pick a distinct dot near the rim. Manual RPM applies until tracking locks.' : 'Enter the platform speed and direction as seen by the camera.')
}
el('manualMode').onclick = () => setMode('manual')
el('autoMode').onclick = () => setMode('auto')
function rateChanged() {
  if (!rpm.checkValidity()) {
    el('rate').textContent = 'Enter a valid RPM'
    return
  }
  science?.setRate(signedRate(), lastTime)
  updateReadout()
}
rpm.oninput = clockwise.onchange = el('directionCCW').onchange = rateChanged
rpm.onchange = () => {
  if (!rpm.checkValidity()) rpm.reportValidity()
}
function sample(image = lab) {
  const height = Math.max(2, Math.round(240 * lab.videoHeight / lab.videoWidth))
  if (analysisCanvas.width !== 240) analysisCanvas.width = 240
  if (analysisCanvas.height !== height) analysisCanvas.height = height
  analysis.drawImage(image, 0, 0, 240, height)
  return analysis.getImageData(0, 0, 240, height)
}
function cancelPick() {
  selection = null
  updateControls()
  say('Selection canceled. Using manual RPM.')
}
el('markerPickBtn').onclick = () => {
  if (selection) return cancelPick()
  clearMarker()
  still.width = lab.videoWidth
  still.height = lab.videoHeight
  still.getContext('2d').drawImage(lab, 0, 0)
  selection = {frame: sample(still), time: lastTime}
  cursor = {...center}
  updateControls()
  stage.focus()
  say('Choose the marker on the frozen image. Use arrow keys and Enter, or Escape to cancel.')
}
function pick(point) {
  const {frame, time} = selection
  const {data, width, height} = frame
  if (Math.hypot((point.x-center.x)*width, (point.y-center.y)*height) < 8) {
    el('prompt').textContent = 'Select a dot farther from the center'
    return
  }
  science.setMarker(point, data, width, height, time)
  const match = science.updateFrame(data, width, height, {timeSeconds: time})
  if (!match.found) {
    science.resetMarker(lastTime)
    el('prompt').textContent = 'Choose a more distinct color'
    say('That color appears elsewhere on the rim. Try a different marker.')
    return
  }
  const x = Math.min(width-1, Math.floor(point.x*width))
  const y = Math.min(height-1, Math.floor(point.y*height))
  const offset = 4 * (y*width+x)
  el('swatch').style.backgroundColor = 'rgb(' + data.slice(offset, offset+3).join(',') + ')'
  locate(el('markerBox'), match.point)
  selection = null
  tracking = true
  updateControls()
  say('Marker synchronization active. Observe hides the calibration guides.')
}
function track(time) {
  const frame = sample()
  const result = science.updateFrame(frame.data, frame.width, frame.height, {timeSeconds: time})
  if (result.lost !== lost) {
    lost = result.lost
    meter.reset()
    measured = null
    readingTime = -Infinity
    updateControls()
    say(lost ? 'Marker lost. Using manual RPM until it returns.' : 'Marker found. Synchronization restored.')
  }
  if (lost) return
  if (editing()) locate(el('markerBox'), result.point)
  const rate = meter.sample(result.phase, time)
  if (time - readingTime >= .2) {
    measured = rate
    readingTime = time
    updateReadout()
  }
}

function setCenter(point) {
  if (tracking) {
    clearMarker()
    say('Center changed. Pick the marker again to resume automatic tracking.')
  }
  science.setCenter(point)
  center = point
  updateControls()
}
el('centerBtn').onclick = () => {
  if (selection) cancelPick()
  setCenter({x: .5, y: .5})
  stage.focus()
  say('Center reset to the middle of the image. Drag the crosshair to the axle.')
}
function pointerPosition(event) {
  const rect = stage.getBoundingClientRect()
  const clamp = value => Math.max(0, Math.min(1, value))
  return {x: clamp((event.clientX-rect.left)/rect.width), y: clamp((event.clientY-rect.top)/rect.height)}
}
function magnify(point) {
  const lens = el('loupe')
  lens.hidden = false
  lens.style.right = point.x < .5 ? '8px' : 'auto'
  lens.style.left = point.x < .5 ? 'auto' : '8px'
  const context = lens.getContext('2d')
  const size = Math.min(lab.videoWidth, lab.videoHeight) / 9
  context.fillStyle = '#10171a'
  context.fillRect(0,0,112,112)
  context.drawImage(lab, point.x*lab.videoWidth-size/2, point.y*lab.videoHeight-size/2, size,size,0,0,112,112)
  context.fillStyle = 'white'
  context.fillRect(55,42,2,28)
  context.fillRect(42,55,28,2)
}
stage.onpointerdown = event => {
  if (!editing() || !event.isPrimary || event.button !== 0) return
  stage.setPointerCapture(event.pointerId)
  drag = event.pointerId
  if (!selection) {
    const point = pointerPosition(event)
    setCenter(point)
    magnify(point)
  }
}
stage.onpointermove = event => {
  if (drag !== event.pointerId || !editing()) return
  const point = pointerPosition(event)
  if (selection) locate(el('crosshair'), point)
  else {
    setCenter(point)
    magnify(point)
  }
}
stage.onpointerup = event => {
  if (event.pointerId === drag && editing() && selection) pick(pointerPosition(event))
}
stage.onlostpointercapture = () => {
  drag = null
  el('loupe').hidden = true
}
stage.onkeydown = event => {
  if (!editing()) return
  if (selection && event.key === 'Escape') {
    cancelPick()
    el('markerPickBtn').focus()
    return
  }
  if (selection && ['Enter',' '].includes(event.key)) {
    event.preventDefault()
    pick(cursor)
    return
  }
  const delta = {ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1]}[event.key]
  if (!delta) return
  event.preventDefault()
  const point = selection ? cursor : center
  const step = event.shiftKey ? 10 : 1
  cursor = {
    x: Math.max(0, Math.min(1, point.x + delta[0]*step/lab.videoWidth)),
    y: Math.max(0, Math.min(1, point.y + delta[1]*step/lab.videoHeight))
  }
  if (selection) locate(el('crosshair'), cursor)
  else setCenter(cursor)
}

function setRatio() {
  if (kind && lab.videoWidth && lab.videoHeight) {
    views.style.setProperty('--ratio', lab.videoWidth / lab.videoHeight)
  } else views.style.removeProperty('--ratio')
}
lab.onresize = setRatio
const source = createSource(lab, {
  onPending(type) {
    el('stopBtn').hidden = false
    el('stopBtn').textContent = 'Cancel'
    say(type === 'camera' ? 'Opening camera…' : 'Opening video…')
  },
  onReady(type) {
    if (!render) render = createRenderer(output)
    kind = type
    center = {x: .5, y: .5}
    if (kind === 'demo') {
      demoSettings = [rpm.value, clockwise.checked]
      rpm.value = '6'
      clockwise.checked = true
    }
    science = createScience({center})
    lastTime = undefined
    document.body.classList.add('active')
    el('sourceName').textContent = {camera:'Live camera', file:'Video file', demo:'Demo'}[kind]
    el('stopBtn').textContent = kind === 'demo' ? 'Exit demo' : 'Stop video'
    el('demoBtn').hidden = kind === 'demo'
    record.disabled = !canRecord || !!stopRecording
    setRatio()
    openPanel('calibrate')
    if (kind === 'demo') say('The disk turns clockwise at 6 RPM. Try Auto tracking with the orange dot.')
  },
  onFrame(time) {
    if (lastTime === undefined) science.setRate(signedRate(), time)
    lastTime = time
    if (tracking) track(time)
    render(lab, center, science.phaseAtTime(time))
  },
  onStop() {
    stopRecording?.()
    clearMarker()
    if (demoSettings) {
      rpm.value = demoSettings[0]
      el(demoSettings[1] ? 'directionCW' : 'directionCCW').checked = true
      demoSettings = null
    }
    science = null
    kind = null
    center = {x:.5, y:.5}
    panel = 'source'
    if (views.classList.contains('present')) el('exitPresentation').click()
    record.disabled = true
    document.body.classList.remove('active')
    el('sourceName').textContent = 'Demo preview'
    el('stopBtn').hidden = true
    el('demoBtn').hidden = false
    setRatio()
    setFocus(false)
    updateControls()
  },
  onError: say
})
function start(type, file) {
  if (!rpm.checkValidity()) {
    openPanel('calibrate')
    setMode('manual')
    rpm.reportValidity()
    return
  }
  source.start(type, file)
}
el('cameraBtn').onclick = () => start('camera')
el('fileBtn').onclick = () => el('fileInput').click()
el('demoBtn').onclick = () => start('demo')
el('fileInput').onchange = event => {
  const file = event.target.files[0]
  if (file) start('file', file)
  event.target.value = ''
}
el('stopBtn').onclick = () => {
  source.stop()
  mode = 'manual'
  updateControls()
  say('Choose a source to start again.')
}
function exportVideo(blob) {
  if (downloadURL) URL.revokeObjectURL(downloadURL)
  downloadURL = URL.createObjectURL(blob)
  download.href = downloadURL
  download.download = 'DIYrotate-' + new Date().toISOString().replace(/:/g,'-') + (blob.type.includes('mp4') ? '.mp4' : '.webm')
  download.hidden = false
  say('Recording ready. Export the video before starting another recording.')
}
if (!canRecord) record.textContent = 'Recording unavailable'
record.onclick = () => {
  if (stopRecording) {
    stopRecording()
    record.disabled = true
    return
  }
  try {
    stopRecording = recordCanvas(output, exportVideo, () => {
      stopRecording = null
      record.textContent = 'Record rotating view'
      record.classList.remove('recording')
      record.disabled = !kind || !canRecord
    }, say)
    record.textContent = 'Stop recording'
    record.classList.add('recording')
    say('Recording the rotating frame without audio.')
  } catch (error) { say('Recording unavailable. ' + error.message) }
}
function presentation(enabled) {
  views.classList.toggle('present', enabled)
  el('exitPresentation').hidden = !enabled
  updateControls()
  el(enabled ? 'exitPresentation' : 'fullscreenBtn').focus()
}
el('fullscreenBtn').onclick = async () => {
  if (selection) cancelPick()
  presentation(true)
  try {
    await views.requestFullscreen()
  } catch {
    // Keep the viewport-filling presentation for browsers without fullscreen.
    el('exitPresentation').focus()
  }
}
el('exitPresentation').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen()
  else presentation(false)
}
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement) presentation(false)
})
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && views.classList.contains('present') && !document.fullscreenElement) presentation(false)
})
output.addEventListener('webglcontextlost', event => {
  event.preventDefault()
  source.stop()
  render = null
  say('Graphics interrupted. Restart the source when graphics recover.')
})
window.addEventListener('pagehide', () => source.stop())
updateControls()
