import {createRenderer} from './renderer.js'
import {createScience} from './science.js'
import {createSource} from './source.js'
import {recordCanvas} from './recording.js'

const el = id => document.getElementById(id)
const lab = el('labVideo'), output = el('correctedCanvas'), stage = el('labStage')
const rpm = el('rpmInput'), clockwise = el('directionCW'), status = el('statusText')
const record = el('recordBtn'), download = el('exportLink')
const say = message => { if (status.textContent !== message) status.textContent = message }
const analysisCanvas = document.createElement('canvas')
const analysis = analysisCanvas.getContext('2d', {willReadFrequently: true})
let center = {x: .5, y: .5}, cursor = {...center}
let science, render, lastTime, active = false, picking = false, tracking = false
let stopRecording, downloadURL, markerFrame, markerTime, lost = false
analysisCanvas.className = 'marker-frame'
analysisCanvas.hidden = true
stage.insertBefore(analysisCanvas, el('crosshair'))
const canRecord = typeof MediaRecorder !== 'undefined' && !!output.captureStream
function signedRate() { return Number(rpm.value) * (clockwise.checked ? 1 : -1) }
function sample() {
  if (analysisCanvas.width !== 240) analysisCanvas.width = 240
  const height = Math.max(2, Math.round(240 * lab.videoHeight / lab.videoWidth))
  if (analysisCanvas.height !== height) analysisCanvas.height = height
  analysis.drawImage(lab, 0, 0, 240, height)
  return analysis.getImageData(0, 0, 240, height)
}
function crosshair(point) {
  const cross = el('crosshair')
  cross.style.left = (100 * point.x) + '%'
  cross.style.top = (100 * point.y) + '%'
}
function showActive(playing) {
  el('emptyState').hidden = playing
  output.style.visibility = playing ? 'visible' : 'hidden'
  el('crosshair').hidden = !playing
  for (const id of ['markerPickBtn', 'markerResetBtn']) el(id).disabled = !playing
  document.querySelector('.views').style.setProperty('--frame-ratio', playing ? lab.videoWidth/lab.videoHeight : 4/3)
  const ratio = playing ? lab.videoWidth + ' / ' + lab.videoHeight : '4 / 3'
  for (const node of [stage, el('canvasStage')]) node.style.aspectRatio = ratio
  el('centerReadout').value = playing ? '50%, 50%' : 'Choose a source'
}
let demoSettings
function markerControls() {
  el('markerPickBtn').textContent = picking ? 'Cancel selection' : tracking ? 'Replace marker' : 'Pick marker'
  el('markerResetBtn').hidden = !tracking
  el('labHint').textContent = picking ? 'Frozen image · select the colored dot' : tracking ? 'Marker synchronization on' : 'Camera view · select the center here'
  stage.setAttribute('aria-label', picking ? 'Frozen laboratory image. Select the colored dot with arrows and Enter, or press Escape to cancel.' : 'Laboratory frame. Click to place rotation center or adjust with arrow keys.')
}
function manual() {
  science?.resetMarker(lastTime ?? 0)
  analysisCanvas.hidden = true
  markerFrame = null
  picking = tracking = lost = false
  markerControls()
  crosshair(center)
}
function setPoint(point) {
  if (!active) return
  if (picking) {
    const frame = markerFrame
    if (Math.hypot((point.x-center.x)*frame.width, (point.y-center.y)*frame.height) < 8) {
      say('Choose a marker farther from the center.'); return
    }
    science.setMarker(point, frame.data, frame.width, frame.height, markerTime)
    if (!science.updateFrame(frame.data, frame.width, frame.height, {timeSeconds:markerTime}).found) {
      science.resetMarker(markerTime)
      say('That color appears elsewhere around the rim. Choose a more distinct dot.')
      return
    }
    markerFrame = null
    analysisCanvas.hidden = true
    picking = false; tracking = true; lost = false
    crosshair(center)
    markerControls()
    say('Marker synchronization active.')
  } else {
    manual()
    science.setCenter(point)
    center = point
    el('centerReadout').value = Math.round(point.x*100) + '%, ' + Math.round(point.y*100) + '%'
    crosshair(center)
    say('Center at ' + Math.round(point.x * 100) + '% across, ' + Math.round(point.y * 100) + '% down.')
  }
}
const source = createSource(lab, {
  onPending(kind) {
    el('stopBtn').disabled = false
    say(kind === 'camera' ? 'Opening camera…' : 'Opening video…')
  },
  onReady(kind) {
    if (!render) render = createRenderer(output)
    active = true
    center = {x: .5, y: .5}; crosshair(center)
    if (kind === 'demo') { demoSettings = [rpm.value, clockwise.checked]; el('demoBtn').textContent = 'Exit demo'; rpm.value = '6'; clockwise.checked = true }
    science = createScience({rateRpm: 0, center})
    lastTime = undefined
    record.disabled = !canRecord || !!stopRecording
    el('stopBtn').disabled = false
    showActive(true)
    say(kind === 'demo' ? 'Demo running at 6 RPM clockwise. Watch the orange marker in both views.' : 'Choose the rotation center in the laboratory view.')
  },
  onFrame(time) {
    if (lastTime === undefined) science.setRate(signedRate(), time)
    lastTime = time
    if (tracking) {
      const frame = sample()
      const result = science.updateFrame(frame.data, frame.width, frame.height, {timeSeconds:time})
      if (result.lost !== lost) {
        lost = result.lost
        say(lost ? 'Marker lost. Using the entered RPM until it returns.' : 'Marker found. Synchronization restored.')
      }
    }
    render(lab, center, science.phaseAtTime(time))
  },
  onStop() {
    stopRecording?.()
    if (demoSettings) {
      rpm.value = demoSettings[0]
      el(demoSettings[1] ? 'directionCW' : 'directionCCW').checked = true
      demoSettings = null
      el('demoBtn').textContent = 'Try a demo'
    }
    active = false
    manual()
    record.disabled = true
    el('stopBtn').disabled = true
    showActive(false)
  },
  onError: say
})
function start(kind, file) {
  if (kind !== 'demo' && (rpm.value === '' || !rpm.reportValidity())) {
    rpm.focus()
    say('Enter a rotation speed of zero or greater.')
    return
  }
  return source.start(kind, file)
}
el('cameraBtn').onclick = () => start('camera')
el('demoBtn').onclick = () => {
  if (demoSettings) { source.stop(); say('Demo closed. Use the camera or choose a video.') }
  else start('demo')
}
el('fileInput').onchange = event => {
  const file = event.target.files[0]
  if (file) start('file', file)
  event.target.value = ''
}
el('stopBtn').onclick = () => { source.stop(); say('Source stopped.') }
function rateChanged() {
  if (rpm.value === '' || !rpm.checkValidity()) return
  science?.setRate(signedRate(), lastTime ?? 0)
}
rpm.oninput = clockwise.onchange = el('directionCCW').onchange = rateChanged
stage.onclick = event => {
  const bounds = lab.getBoundingClientRect()
  const point = {x:(event.clientX-bounds.left)/bounds.width, y:(event.clientY-bounds.top)/bounds.height}
  if (point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1) setPoint(point)
}
stage.onkeydown = event => {
  if (!active) return
  if (picking && event.key === 'Escape') { el('markerPickBtn').click(); el('markerPickBtn').focus(); return }
  if (picking && ['Enter',' '].includes(event.key)) {
    event.preventDefault(); setPoint(cursor); return
  }
  const delta = {ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1]}[event.key]
  if (!delta) return
  event.preventDefault()
  const point = picking ? cursor : center
  const step = event.shiftKey ? 10 : 1
  cursor = {x:Math.max(0,Math.min(1,point.x+delta[0]*step/lab.videoWidth)), y:Math.max(0,Math.min(1,point.y+delta[1]*step/lab.videoHeight))}
  if (picking) crosshair(cursor)
  else setPoint(cursor)
}
el('markerPickBtn').onclick = () => {
  if (!active) return
  if (picking) { manual(); say('Selection canceled. Using manual RPM.'); return }
  manual()
  markerFrame = sample()
  markerTime = lastTime
  analysisCanvas.hidden = false
  picking = true
  markerControls()
  cursor = {...center}
  stage.focus()
  say('On the frozen laboratory image, select the rim marker or use arrows and Enter. Shift moves ten pixels.')
}
el('markerResetBtn').onclick = () => { manual(); say('Using the entered RPM and direction.') }
record.onclick = () => {
  if (stopRecording) { stopRecording(); return }
  try {
    stopRecording = recordCanvas(output, blob => {
      if (downloadURL) URL.revokeObjectURL(downloadURL)
      downloadURL = URL.createObjectURL(blob)
      download.href = downloadURL
      download.download = 'DIYrotate-' + new Date().toISOString().replace(/:/g,'-') + (blob.type.includes('mp4') ? '.mp4' : '.webm')
      download.hidden = false
      say('Recording ready to download.')
    }, () => {
      stopRecording = null
      record.textContent = 'Record rotating view'
      record.disabled = !active || !canRecord
    }, say)
    record.textContent = 'Stop recording'
    say('Recording the corrected view.')
  } catch (error) { say('Recording unavailable. ' + error.message) }
}
el('fullscreenBtn').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.querySelector('.views').requestFullscreen()
  } catch { say('Fullscreen is unavailable in this browser.') }
}
output.addEventListener('webglcontextlost', event => {
  event.preventDefault(); source.stop(); render = null; say('Graphics interrupted. Restart the source when graphics recover.')
})
window.addEventListener('pagehide', () => source.stop())

el('fileBtn').onclick = () => el('fileInput').click()
record.disabled = true
if (!canRecord) record.title = 'Recording is unavailable in this browser.'
el('stopBtn').disabled = true
download.hidden = true
download.classList.remove('disabled')
download.removeAttribute('aria-disabled')
showActive(false)

markerControls()
