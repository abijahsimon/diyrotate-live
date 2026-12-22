import {demoClock} from './demo.js'

// Each session owns its source, frame callback and release function. A stale
// camera permission response can never replace a newer source.
export function createSource(video, {onPending, onReady, onFrame, onStop, onError}) {
  let generation = 0
  let release = () => {}
  let frameId = null
  const hasVideoCallback = typeof video.requestVideoFrameCallback === 'function'
  let demoId = null
  let pausedAt = null, held = 0
  function togglePause() {
    const now = performance.now()
    if (pausedAt === null) pausedAt = now
    else {
      held += now - pausedAt
      pausedAt = null
    }
    return pausedAt !== null
  }
  function stop() {
    pausedAt = null
    held = 0
    generation++
    if (demoId !== null) cancelAnimationFrame(demoId)
    demoId = null
    if (frameId !== null) {
      if (hasVideoCallback) video.cancelVideoFrameCallback(frameId)
      else cancelAnimationFrame(frameId)
      frameId = null
    }
    video.onerror = video.onended = null
    video.pause()
    video.srcObject = null
    video.removeAttribute('src')
    video.load()
    release()
    release = () => {}
    onStop()
  }
  async function start(kind, file) {
    stop()
    onPending(kind)
    const id = generation
    function fail(message) {
      if (id === generation) { stop(); onError(message) }
    }
    try {
      if (kind === 'demo') {
        onReady(kind)
        const start = performance.now()
        // Freeze both clocks for one second at the end of each four-second run.
        function animate(now) {
          if (id !== generation) return
          const clock = demoClock(Math.max(0, (pausedAt ?? now) - start - held) / 1000)
          try {
            onFrame(clock.time, clock.start)
            demoId = requestAnimationFrame(animate)
          } catch (error) { fail(error.message) }
        }
        animate(start)
        return
      }
      if (kind === 'file') {
        const url = URL.createObjectURL(file)
        release = () => URL.revokeObjectURL(url)
        video.src = url
      } else {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access is unavailable here. Open the viewer directly on this device or over HTTPS.')
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false, video: {facingMode: {ideal: 'environment'}, width: {ideal: 1280}, height: {ideal: 720}}
        })
        if (id !== generation) { stream.getTracks().forEach(track => track.stop()); return }
        release = () => stream.getTracks().forEach(track => track.stop())
        stream.getVideoTracks()[0].onended = () => fail('Camera disconnected.')
        video.srcObject = stream
      }
      video.onerror = () => fail('This video could not be decoded. Try an MP4 or WebM file.')
      if (kind !== 'file') video.onended = () => fail('Video finished.')
      await video.play()
      if (id !== generation) return
      onReady(kind)
      let previousTime = -1
      function next(now, metadata) {
        if (id !== generation) return
        const time = metadata?.mediaTime ?? video.currentTime
        try {
          if (!video.paused && !video.seeking && video.readyState >= 2 && time !== previousTime) {
            onFrame(time)
            previousTime = time
          }
          frameId = hasVideoCallback ? video.requestVideoFrameCallback(next) : requestAnimationFrame(next)
        } catch (error) { fail(error.message) }
      }
      next()
    } catch (error) {
      fail(error.name === 'NotAllowedError' ? 'Camera permission was denied. Allow camera access, open a video, or try the demo.' : error.message)
    }
  }
  return {start, stop, togglePause}
}
