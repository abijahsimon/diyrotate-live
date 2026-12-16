(() => {
  // renderer.js
  function createRenderer(canvas) {
    const gl = canvas.getContext("webgl", { alpha: false, antialias: false, preserveDrawingBuffer: false });
    if (!gl) throw new Error("WebGL is unavailable. Enable graphics acceleration or try another browser.");
    function compile(type, code) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      return shader;
    }
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, `
    attribute vec2 position;
    varying vec2 uv;
    void main() {
      gl_Position = vec4(position, 0.0, 1.0);
      uv = vec2(position.x + 1.0, 1.0 - position.y) * 0.5;
    }`));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, `
    precision highp float;
    uniform sampler2D frame;
    uniform vec2 size, center, rotation;
    varying vec2 uv;
    void main() {
      vec2 p = (uv - center) * size;
      vec2 src = center + vec2(rotation.x*p.x - rotation.y*p.y,
                                rotation.y*p.x + rotation.x*p.y) / size;
      if (any(lessThan(src, vec2(0.0))) || any(greaterThan(src, vec2(1.0))))
        gl_FragColor = vec4(0., 0., 0., 1.);
      else gl_FragColor = texture2D(frame, src);
    }`));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const attrib = gl.getAttribLocation(program, "position");
    gl.enableVertexAttribArray(attrib);
    gl.vertexAttribPointer(attrib, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const coord of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, coord, gl.CLAMP_TO_EDGE);
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
    const uniforms = Object.fromEntries(["size", "center", "rotation"].map((key) => [key, gl.getUniformLocation(program, key)]));
    return function render2(video, center2, phase) {
      const { videoWidth: width, videoHeight: height } = video;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.uniform2f(uniforms.size, width, height);
      gl.uniform2f(uniforms.center, center2.x, center2.y);
      gl.uniform2f(uniforms.rotation, Math.cos(phase), Math.sin(phase));
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
  }

  // science.js
  var TAU = 2 * Math.PI;
  function createScience({ rateRpm = 0, center: center2 = { x: 0.5, y: 0.5 } } = {}) {
    let anchorTime = 0, anchorPhase = 0, rate = rateRpm;
    let marker = null, lost2 = false;
    function phaseAtTime(seconds) {
      return anchorPhase + (seconds - anchorTime) * rate * TAU / 60;
    }
    function setRate(rpm2, seconds) {
      anchorPhase = phaseAtTime(seconds);
      anchorTime = seconds;
      rate = rpm2;
    }
    function resetMarker(seconds = anchorTime) {
      setRate(rate, seconds);
      marker = null;
      lost2 = false;
    }
    function setMarker(point, rgba, width, height, seconds = anchorTime) {
      const x = Math.max(0, Math.min(width - 1, Math.floor(point.x * width)));
      const y = Math.max(0, Math.min(height - 1, Math.floor(point.y * height)));
      const dx = x + 0.5 - center2.x * width, dy = y + 0.5 - center2.y * height;
      const offset = 4 * (y * width + x);
      marker = {
        color: rgba.slice(offset, offset + 3),
        radius: Math.hypot(dx, dy),
        offset: phaseAtTime(seconds) - Math.atan2(dy, dx)
      };
      lost2 = false;
    }
    function updateFrame(rgba, width, height, { timeSeconds = anchorTime, colorTolerance = 48 } = {}) {
      const predicted = phaseAtTime(timeSeconds);
      const missing = () => {
        lost2 = true;
        return { found: false, lost: true, reacquired: false, point: null, phase: predicted };
      };
      if (!marker) return missing();
      const cx = center2.x * width, cy = center2.y * height;
      const band = Math.max(4, 0.15 * marker.radius);
      const outer = marker.radius + band, inner = Math.max(0, marker.radius - band);
      const limit = 3 * colorTolerance ** 2;
      let sumX = 0, sumY = 0, count = 0;
      for (let y2 = Math.max(0, Math.floor(cy - outer)); y2 < Math.min(height, cy + outer); y2++) {
        const dy = y2 + 0.5 - cy;
        for (let x2 = Math.max(0, Math.floor(cx - outer)); x2 < Math.min(width, cx + outer); x2++) {
          const dx = x2 + 0.5 - cx, r2 = dx * dx + dy * dy;
          if (r2 < inner * inner || r2 > outer * outer) continue;
          const i = 4 * (y2 * width + x2);
          const err = (rgba[i] - marker.color[0]) ** 2 + (rgba[i + 1] - marker.color[1]) ** 2 + (rgba[i + 2] - marker.color[2]) ** 2;
          if (err < limit) {
            sumX += dx;
            sumY += dy;
            count++;
          }
        }
      }
      if (!count) return missing();
      const x = sumX / count, y = sumY / count;
      if (Math.hypot(x, y) < Math.max(0.5 * marker.radius, marker.radius - band)) return missing();
      const angle = Math.atan2(y, x) + marker.offset;
      anchorPhase = angle + TAU * Math.round((predicted - angle) / TAU);
      anchorTime = timeSeconds;
      const reacquired = lost2;
      lost2 = false;
      return { found: true, lost: lost2, reacquired, point: { x: (cx + x) / width, y: (cy + y) / height }, phase: anchorPhase };
    }
    return { phaseAtTime, setRate, setMarker, resetMarker, updateFrame, setCenter(point) {
      center2 = { ...point };
    } };
  }

  // demo.js
  function createDemo() {
    const canvas = document.createElement("canvas");
    canvas.width = 768;
    canvas.height = 512;
    const ctx = canvas.getContext("2d");
    const start2 = performance.now();
    let handle;
    function draw(now) {
      ctx.fillStyle = "#102c34";
      ctx.fillRect(0, 0, 768, 512);
      ctx.strokeStyle = "#25434b";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x < 768; x += 32) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 512);
      }
      for (let y = 0; y < 512; y += 32) {
        ctx.moveTo(0, y);
        ctx.lineTo(768, y);
      }
      ctx.stroke();
      ctx.save();
      ctx.translate(384, 256);
      ctx.rotate((now - start2) * Math.PI / 5e3);
      ctx.fillStyle = "#4e9897";
      ctx.beginPath();
      ctx.arc(0, 0, 208, 0, 2 * Math.PI);
      ctx.fill();
      for (const radius of [64, 128, 190, 206]) {
        ctx.strokeStyle = "#afd5c9";
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, 2 * Math.PI);
        ctx.stroke();
      }
      for (let i = 0; i < 60; i++) {
        ctx.save();
        ctx.rotate(i * Math.PI / 30);
        ctx.fillStyle = "#d1e7d7";
        ctx.fillRect(i % 5 ? 195 : 183, -1, i % 5 ? 8 : 20, 2);
        ctx.restore();
      }
      ctx.fillStyle = "#ff793b";
      ctx.beginPath();
      ctx.arc(147, 0, 15, 0, 2 * Math.PI);
      ctx.fill();
      ctx.restore();
      handle = requestAnimationFrame(draw);
    }
    draw(start2);
    const stream = canvas.captureStream(30);
    return { stream, stop() {
      cancelAnimationFrame(handle);
      stream.getTracks().forEach((track) => track.stop());
    } };
  }

  // source.js
  function createSource(video, { onPending, onReady, onFrame, onStop, onError }) {
    let generation = 0;
    let release = () => {
    };
    let frameId = null;
    const hasVideoCallback = typeof video.requestVideoFrameCallback === "function";
    function stop() {
      generation++;
      if (frameId !== null) {
        if (hasVideoCallback) video.cancelVideoFrameCallback(frameId);
        else cancelAnimationFrame(frameId);
        frameId = null;
      }
      video.onerror = video.onended = null;
      video.pause();
      video.srcObject = null;
      video.removeAttribute("src");
      video.load();
      release();
      release = () => {
      };
      onStop();
    }
    async function start2(kind, file) {
      stop();
      onPending(kind);
      const id = generation;
      function fail(message) {
        if (id === generation) {
          stop();
          onError(message);
        }
      }
      try {
        let next = function(now, metadata) {
          if (id !== generation) return;
          const time = metadata?.mediaTime ?? video.currentTime;
          try {
            if (video.readyState >= 2 && time !== previousTime) {
              onFrame(time);
              previousTime = time;
            }
            frameId = hasVideoCallback ? video.requestVideoFrameCallback(next) : requestAnimationFrame(next);
          } catch (error) {
            fail(error.message);
          }
        };
        if (kind === "file") {
          const url = URL.createObjectURL(file);
          release = () => URL.revokeObjectURL(url);
          video.src = url;
        } else {
          let stream;
          if (kind === "demo") {
            const demo = createDemo();
            stream = demo.stream;
            release = demo.stop;
          } else {
            if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera access is unavailable here. Open the viewer directly on this device or over HTTPS.");
            stream = await navigator.mediaDevices.getUserMedia({
              audio: false,
              video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }
            });
            if (id !== generation) {
              stream.getTracks().forEach((track) => track.stop());
              return;
            }
            release = () => stream.getTracks().forEach((track) => track.stop());
            stream.getVideoTracks()[0].onended = () => fail("Camera disconnected.");
          }
          video.srcObject = stream;
        }
        video.onerror = () => fail("This video could not be decoded. Try an MP4 or WebM file.");
        video.onended = () => fail("Video finished.");
        await video.play();
        if (id !== generation) return;
        onReady(kind);
        let previousTime = -1;
        next();
      } catch (error) {
        fail(error.name === "NotAllowedError" ? "Camera permission was denied. Allow camera access, open a video, or try the demo." : error.message);
      }
    }
    return { start: start2, stop };
  }

  // recording.js
  function recordCanvas(canvas, onExport, onStop, onError) {
    const stream = canvas.captureStream(30);
    let recorder;
    try {
      const mimeType = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/mp4", "video/webm"].find((type) => MediaRecorder.isTypeSupported(type));
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : {});
      const chunks = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onerror = (event) => onError(event.error?.message || "Recording interrupted.");
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        if (chunks.length) onExport(new Blob(chunks, { type: recorder.mimeType || chunks[0].type }));
        else onError("No video frames were recorded. Try a longer recording.");
        onStop();
      };
      recorder.start(1e3);
      return () => {
        if (recorder.state !== "inactive") recorder.stop();
      };
    } catch (error) {
      stream.getTracks().forEach((track) => track.stop());
      throw error;
    }
  }

  // app.js
  var el = (id) => document.getElementById(id);
  var lab = el("labVideo");
  var output = el("correctedCanvas");
  var stage = el("labStage");
  var rpm = el("rpmInput");
  var clockwise = el("directionCW");
  var status = el("statusText");
  var record = el("recordBtn");
  var download = el("exportLink");
  var say = (message) => {
    if (status.textContent !== message) status.textContent = message;
  };
  var analysisCanvas = document.createElement("canvas");
  var analysis = analysisCanvas.getContext("2d", { willReadFrequently: true });
  var center = { x: 0.5, y: 0.5 };
  var cursor = { ...center };
  var science;
  var render;
  var lastTime;
  var active = false;
  var picking = false;
  var tracking = false;
  var stopRecording;
  var downloadURL;
  var markerFrame;
  var markerTime;
  var lost = false;
  analysisCanvas.className = "marker-frame";
  analysisCanvas.hidden = true;
  stage.insertBefore(analysisCanvas, el("crosshair"));
  var canRecord = typeof MediaRecorder !== "undefined" && !!output.captureStream;
  function signedRate() {
    return Number(rpm.value) * (clockwise.checked ? 1 : -1);
  }
  function sample() {
    if (analysisCanvas.width !== 240) analysisCanvas.width = 240;
    const height = Math.max(2, Math.round(240 * lab.videoHeight / lab.videoWidth));
    if (analysisCanvas.height !== height) analysisCanvas.height = height;
    analysis.drawImage(lab, 0, 0, 240, height);
    return analysis.getImageData(0, 0, 240, height);
  }
  function crosshair(point) {
    const cross = el("crosshair");
    cross.style.left = 100 * point.x + "%";
    cross.style.top = 100 * point.y + "%";
  }
  function showActive(playing) {
    el("emptyState").hidden = playing;
    output.style.visibility = playing ? "visible" : "hidden";
    el("crosshair").hidden = !playing;
    for (const id of ["markerPickBtn", "markerResetBtn"]) el(id).disabled = !playing;
    document.querySelector(".views").style.setProperty("--frame-ratio", playing ? lab.videoWidth / lab.videoHeight : 4 / 3);
    const ratio = playing ? lab.videoWidth + " / " + lab.videoHeight : "4 / 3";
    for (const node of [stage, el("canvasStage")]) node.style.aspectRatio = ratio;
    el("centerReadout").value = playing ? "50%, 50%" : "Choose a source";
  }
  var demoSettings;
  function markerControls() {
    el("markerPickBtn").textContent = picking ? "Cancel selection" : tracking ? "Replace marker" : "Pick marker";
    el("markerResetBtn").hidden = !tracking;
    el("labHint").textContent = picking ? "Frozen image \xB7 select the colored dot" : tracking ? "Marker synchronization on" : "Camera view \xB7 select the center here";
    stage.setAttribute("aria-label", picking ? "Frozen laboratory image. Select the colored dot with arrows and Enter, or press Escape to cancel." : "Laboratory frame. Click to place rotation center or adjust with arrow keys.");
  }
  function manual() {
    science?.resetMarker(lastTime ?? 0);
    analysisCanvas.hidden = true;
    markerFrame = null;
    picking = tracking = lost = false;
    markerControls();
    crosshair(center);
  }
  function setPoint(point) {
    if (!active) return;
    if (picking) {
      const frame = markerFrame;
      if (Math.hypot((point.x - center.x) * frame.width, (point.y - center.y) * frame.height) < 8) {
        say("Choose a marker farther from the center.");
        return;
      }
      science.setMarker(point, frame.data, frame.width, frame.height, markerTime);
      if (!science.updateFrame(frame.data, frame.width, frame.height, { timeSeconds: markerTime }).found) {
        science.resetMarker(markerTime);
        say("That color appears elsewhere around the rim. Choose a more distinct dot.");
        return;
      }
      markerFrame = null;
      analysisCanvas.hidden = true;
      picking = false;
      tracking = true;
      lost = false;
      crosshair(center);
      markerControls();
      say("Marker synchronization active.");
    } else {
      manual();
      science.setCenter(point);
      center = point;
      el("centerReadout").value = Math.round(point.x * 100) + "%, " + Math.round(point.y * 100) + "%";
      crosshair(center);
      say("Center at " + Math.round(point.x * 100) + "% across, " + Math.round(point.y * 100) + "% down.");
    }
  }
  var source = createSource(lab, {
    onPending(kind) {
      el("stopBtn").disabled = false;
      say(kind === "camera" ? "Opening camera\u2026" : "Opening video\u2026");
    },
    onReady(kind) {
      if (!render) render = createRenderer(output);
      active = true;
      center = { x: 0.5, y: 0.5 };
      crosshair(center);
      if (kind === "demo") {
        demoSettings = [rpm.value, clockwise.checked];
        el("demoBtn").textContent = "Exit demo";
        rpm.value = "6";
        clockwise.checked = true;
      }
      science = createScience({ rateRpm: 0, center });
      lastTime = void 0;
      record.disabled = !canRecord || !!stopRecording;
      el("stopBtn").disabled = false;
      showActive(true);
      say(kind === "demo" ? "Demo running at 6 RPM clockwise. Watch the orange marker in both views." : "Choose the rotation center in the laboratory view.");
    },
    onFrame(time) {
      if (lastTime === void 0) science.setRate(signedRate(), time);
      lastTime = time;
      if (tracking) {
        const frame = sample();
        const result = science.updateFrame(frame.data, frame.width, frame.height, { timeSeconds: time });
        if (result.lost !== lost) {
          lost = result.lost;
          say(lost ? "Marker lost. Using the entered RPM until it returns." : "Marker found. Synchronization restored.");
        }
      }
      render(lab, center, science.phaseAtTime(time));
    },
    onStop() {
      stopRecording?.();
      if (demoSettings) {
        rpm.value = demoSettings[0];
        el(demoSettings[1] ? "directionCW" : "directionCCW").checked = true;
        demoSettings = null;
        el("demoBtn").textContent = "Try a demo";
      }
      active = false;
      manual();
      record.disabled = true;
      el("stopBtn").disabled = true;
      showActive(false);
    },
    onError: say
  });
  function start(kind, file) {
    if (kind !== "demo" && (rpm.value === "" || !rpm.reportValidity())) {
      rpm.focus();
      say("Enter a rotation speed of zero or greater.");
      return;
    }
    return source.start(kind, file);
  }
  el("cameraBtn").onclick = () => start("camera");
  el("demoBtn").onclick = () => {
    if (demoSettings) {
      source.stop();
      say("Demo closed. Use the camera or choose a video.");
    } else start("demo");
  };
  el("fileInput").onchange = (event) => {
    const file = event.target.files[0];
    if (file) start("file", file);
    event.target.value = "";
  };
  el("stopBtn").onclick = () => {
    source.stop();
    say("Source stopped.");
  };
  function rateChanged() {
    if (rpm.value === "" || !rpm.checkValidity()) return;
    science?.setRate(signedRate(), lastTime ?? 0);
  }
  rpm.oninput = clockwise.onchange = el("directionCCW").onchange = rateChanged;
  stage.onclick = (event) => {
    const bounds = lab.getBoundingClientRect();
    const point = { x: (event.clientX - bounds.left) / bounds.width, y: (event.clientY - bounds.top) / bounds.height };
    if (point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1) setPoint(point);
  };
  stage.onkeydown = (event) => {
    if (!active) return;
    if (picking && event.key === "Escape") {
      el("markerPickBtn").click();
      el("markerPickBtn").focus();
      return;
    }
    if (picking && ["Enter", " "].includes(event.key)) {
      event.preventDefault();
      setPoint(cursor);
      return;
    }
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!delta) return;
    event.preventDefault();
    const point = picking ? cursor : center;
    const step = event.shiftKey ? 10 : 1;
    cursor = { x: Math.max(0, Math.min(1, point.x + delta[0] * step / lab.videoWidth)), y: Math.max(0, Math.min(1, point.y + delta[1] * step / lab.videoHeight)) };
    if (picking) crosshair(cursor);
    else setPoint(cursor);
  };
  el("markerPickBtn").onclick = () => {
    if (!active) return;
    if (picking) {
      manual();
      say("Selection canceled. Using manual RPM.");
      return;
    }
    manual();
    markerFrame = sample();
    markerTime = lastTime;
    analysisCanvas.hidden = false;
    picking = true;
    markerControls();
    cursor = { ...center };
    stage.focus();
    say("On the frozen laboratory image, select the rim marker or use arrows and Enter. Shift moves ten pixels.");
  };
  el("markerResetBtn").onclick = () => {
    manual();
    say("Using the entered RPM and direction.");
  };
  record.onclick = () => {
    if (stopRecording) {
      stopRecording();
      return;
    }
    try {
      stopRecording = recordCanvas(output, (blob) => {
        if (downloadURL) URL.revokeObjectURL(downloadURL);
        downloadURL = URL.createObjectURL(blob);
        download.href = downloadURL;
        download.download = "DIYrotate-" + (/* @__PURE__ */ new Date()).toISOString().replace(/:/g, "-") + (blob.type.includes("mp4") ? ".mp4" : ".webm");
        download.hidden = false;
        say("Recording ready to download.");
      }, () => {
        stopRecording = null;
        record.textContent = "Record rotating view";
        record.disabled = !active || !canRecord;
      }, say);
      record.textContent = "Stop recording";
      say("Recording the corrected view.");
    } catch (error) {
      say("Recording unavailable. " + error.message);
    }
  };
  el("fullscreenBtn").onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.querySelector(".views").requestFullscreen();
    } catch {
      say("Fullscreen is unavailable in this browser.");
    }
  };
  output.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    source.stop();
    render = null;
    say("Graphics interrupted. Restart the source when graphics recover.");
  });
  window.addEventListener("pagehide", () => source.stop());
  el("fileBtn").onclick = () => el("fileInput").click();
  record.disabled = true;
  if (!canRecord) record.title = "Recording is unavailable in this browser.";
  el("stopBtn").disabled = true;
  download.hidden = true;
  download.classList.remove("disabled");
  download.removeAttribute("aria-disabled");
  showActive(false);
  markerControls();
})();
