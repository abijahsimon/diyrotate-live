import {createDemo} from './demo.js'

// Each session owns its source, frame callback and release function. A stale
// camera permission response can never replace a newer source.
export function createSource(video, {onPending, onReady, onFrame, onStop, onError}) {
  let generation = 0
  let release = () => {}
  let frameId = null
  const hasVideoCallback = typeof video.requestVideoFrameCallback === 'function'
  function stop() {
    generation++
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
      if (kind === 'file') {
        const url = URL.createObjectURL(file)
        release = () => URL.revokeObjectURL(url)
        video.src = url
      } else {
        let stream
        if (kind === 'demo') {
          const demo = createDemo()
          stream = demo.stream
          release = demo.stop
        } else {
          if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access is unavailable here. Open the viewer directly on this device or over HTTPS.')
          stream = await navigator.mediaDevices.getUserMedia({
            audio: false, video: {facingMode: {ideal: 'environment'}, width: {ideal: 1280}, height: {ideal: 720}}
          })
          if (id !== generation) { stream.getTracks().forEach(track => track.stop()); return }
          release = () => stream.getTracks().forEach(track => track.stop())
          stream.getVideoTracks()[0].onended = () => fail('Camera disconnected.')
        }
        video.srcObject = stream
      }
      video.onerror = () => fail('This video could not be decoded. Try an MP4 or WebM file.')
      video.onended = () => fail('Video finished.')
      await video.play()
      if (id !== generation) return
      onReady(kind)
      let previousTime = -1
      function next(now, metadata) {
        if (id !== generation) return
        const time = metadata?.mediaTime ?? video.currentTime
        try {
          if (video.readyState >= 2 && time !== previousTime) {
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
  return {start, stop}
}
