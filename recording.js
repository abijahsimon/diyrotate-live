// Record only the corrected render surface at presentation time (silent video).
export function recordCanvas(canvas, onExport, onStop, onError) {
  const stream = canvas.captureStream(30)
  let recorder
  try {
    const mimeType = ['video/webm;codecs=vp9','video/webm;codecs=vp8','video/mp4','video/webm']
      .find(type => MediaRecorder.isTypeSupported(type))
    recorder = new MediaRecorder(stream, mimeType ? {mimeType} : {})
    const chunks = []
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
    recorder.onerror = event => onError(event.error?.message || 'Recording interrupted.')
    recorder.onstop = () => {
      stream.getTracks().forEach(track => track.stop())
      if (chunks.length) onExport(new Blob(chunks, {type: recorder.mimeType || chunks[0].type}))
      else onError('No video frames were recorded. Try a longer recording.')
      onStop()
    }
    recorder.start(1000)
    return () => { if (recorder.state !== 'inactive') recorder.stop() }
  } catch (error) {
    stream.getTracks().forEach(track => track.stop())
    throw error
  }
}
