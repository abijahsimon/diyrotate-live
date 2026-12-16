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
  function createRateMeter() {
    const windowSeconds = 1, maxGap = 0.4, minDuration = 0.25;
    let samples = [], lastPhase = null, unwrapped = 0;
    function reset() {
      samples = [];
      lastPhase = null;
      unwrapped = 0;
    }
    function sample2(phaseRadians, timeSeconds) {
      if (!Number.isFinite(phaseRadians) || !Number.isFinite(timeSeconds)) {
        reset();
        return null;
      }
      const previous = samples.at(-1);
      if (previous && (timeSeconds < previous.time || timeSeconds - previous.time > maxGap)) reset();
      else if (previous && timeSeconds === previous.time) return null;
      if (lastPhase === null) unwrapped = phaseRadians;
      else {
        const delta = phaseRadians - lastPhase;
        unwrapped += Math.atan2(Math.sin(delta), Math.cos(delta));
      }
      lastPhase = phaseRadians;
      samples.push({ time: timeSeconds, phase: unwrapped });
      while (samples.length > 1 && timeSeconds - samples[0].time > windowSeconds) samples.shift();
      if (samples.length < 3 || timeSeconds - samples[0].time < minDuration) return null;
      let meanT = 0, meanP = 0;
      for (const s of samples) {
        meanT += s.time - timeSeconds;
        meanP += s.phase - unwrapped;
      }
      meanT /= samples.length;
      meanP /= samples.length;
      let covariance = 0, variance = 0;
      for (const s of samples) {
        const dt = s.time - timeSeconds - meanT;
        covariance += dt * (s.phase - unwrapped - meanP);
        variance += dt * dt;
      }
      return variance > 0 ? covariance / variance * 60 / TAU : null;
    }
    return { sample: sample2, reset };
  }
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
  function drawDisk(ctx, angle) {
    ctx.save();
    ctx.translate(384, 256);
    ctx.rotate(angle);
    function circle(radius, color, width) {
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, 2 * Math.PI);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    circle(214, "#76adae", 2);
    ctx.fillStyle = "#15525b";
    ctx.fill();
    circle(205, "#43898e", 9);
    circle(177, "#529699", 1);
    circle(144, "#38797f", 1);
    circle(96, "#38797f", 1);
    circle(48, "#38797f", 1);
    for (let i = 0; i < 120; i++) {
      ctx.save();
      ctx.rotate(i * Math.PI / 60);
      const major = i % 10 === 0;
      ctx.fillStyle = major ? "#e8ffff" : "#9bcacc";
      ctx.fillRect(-1, -199, major ? 3 : 1.5, major ? 18 : 8);
      if (major) {
        ctx.font = "15px system-ui";
        ctx.textAlign = "center";
        ctx.fillText(i * 3 + "\xB0", 0, -155);
        ctx.fillStyle = "#38797f";
        ctx.fillRect(0, -142, 1, 134);
      }
      ctx.restore();
    }
    circle(7, "#bde3df", 2);
    ctx.translate(127, 0);
    circle(18, "#ffe0b4", 2);
    ctx.fillStyle = "#ff793b";
    ctx.fill();
    ctx.restore();
  }
  function drawDemo(canvas, angle, correction = 0) {
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#060b0e";
    ctx.fillRect(0, 0, 768, 512);
    ctx.save();
    ctx.translate(384, 256);
    ctx.rotate(-correction);
    ctx.translate(-384, -256);
    ctx.fillStyle = "#10242c";
    ctx.fillRect(0, 0, 768, 512);
    ctx.strokeStyle = "#213b44";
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
    drawDisk(ctx, angle);
    ctx.restore();
  }
  function createDemo() {
    const canvas = document.createElement("canvas");
    canvas.width = 768;
    canvas.height = 512;
    const start2 = performance.now();
    let handle;
    function draw(now) {
      drawDemo(canvas, (now - start2) * Math.PI / 5e3);
      handle = requestAnimationFrame(draw);
    }
    draw(start2);
    const stream = canvas.captureStream(30);
    return {
      stream,
      stop() {
        cancelAnimationFrame(handle);
        stream.getTracks().forEach((track2) => track2.stop());
      }
    };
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
    async function start2(kind2, file) {
      stop();
      onPending(kind2);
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
        if (kind2 === "file") {
          const url = URL.createObjectURL(file);
          release = () => URL.revokeObjectURL(url);
          video.src = url;
        } else {
          let stream;
          if (kind2 === "demo") {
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
              stream.getTracks().forEach((track2) => track2.stop());
              return;
            }
            release = () => stream.getTracks().forEach((track2) => track2.stop());
            stream.getVideoTracks()[0].onended = () => fail("Camera disconnected.");
          }
          video.srcObject = stream;
        }
        video.onerror = () => fail("This video could not be decoded. Try an MP4 or WebM file.");
        video.onended = () => fail("Video finished.");
        await video.play();
        if (id !== generation) return;
        onReady(kind2);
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
        stream.getTracks().forEach((track2) => track2.stop());
        if (chunks.length) onExport(new Blob(chunks, { type: recorder.mimeType || chunks[0].type }));
        else onError("No video frames were recorded. Try a longer recording.");
        onStop();
      };
      recorder.start(1e3);
      return () => {
        if (recorder.state !== "inactive") recorder.stop();
      };
    } catch (error) {
      stream.getTracks().forEach((track2) => track2.stop());
      throw error;
    }
  }

  // app.js
  var el = (id) => document.getElementById(id);
  var views = document.querySelector(".views");
  var lab = el("labVideo");
  var stage = el("labStage");
  var output = el("correctedCanvas");
  var rpm = el("rpmInput");
  var clockwise = el("directionCW");
  var record = el("recordBtn");
  var download = el("exportLink");
  var canRecord = typeof MediaRecorder !== "undefined" && !!output.captureStream;
  var meter = createRateMeter();
  var still = document.createElement("canvas");
  still.className = "marker-frame";
  still.hidden = true;
  stage.insertBefore(still, el("crosshair"));
  var analysisCanvas = document.createElement("canvas");
  var analysis = analysisCanvas.getContext("2d", { willReadFrequently: true });
  var previews = document.querySelectorAll(".preview");
  drawDemo(previews[0], -0.78);
  drawDemo(previews[1], -0.78, -0.78);
  var panel = "source";
  var mode = "manual";
  var kind = null;
  var center = { x: 0.5, y: 0.5 };
  var cursor = { ...center };
  var science;
  var render;
  var demoSettings;
  var stopRecording;
  var downloadURL;
  var lastTime = 0;
  var selection = null;
  var tracking = false;
  var lost = false;
  var measured = null;
  var readingTime = -Infinity;
  var drag = null;
  function say(message) {
    el("statusText").textContent = message;
  }
  function pressed(id, value) {
    el(id).setAttribute("aria-pressed", String(value));
  }
  function locate(node, point) {
    node.style.left = point.x * 100 + "%";
    node.style.top = point.y * 100 + "%";
  }
  function signedRate() {
    return rpm.valueAsNumber * (clockwise.checked ? 1 : -1);
  }
  function formatRate(value) {
    if (value === null) return "Measuring\u2026";
    if (Math.abs(value) < 0.05) return "0 RPM";
    return Math.abs(value).toFixed(2) + " RPM " + (value > 0 ? "\u21BB CW" : "\u21BA CCW");
  }
  function updateReadout() {
    const lock = el("lock");
    lock.hidden = !kind || mode !== "auto";
    lock.classList.toggle("lost", lost);
    lock.textContent = lost ? "Marker lost" : tracking ? "Tracking locked" : "Select a marker";
    el("rate").textContent = !kind ? "" : tracking && !lost ? formatRate(measured) : "Manual \xB7 " + formatRate(signedRate());
    el("measurement").textContent = lost ? "Using manual RPM" : tracking ? formatRate(measured) : "";
    el("swatch").hidden = !tracking;
  }
  function editing() {
    return !!kind && panel === "calibrate" && !views.classList.contains("present");
  }
  function updateControls() {
    const calibrating = editing();
    el("sourcePanel").hidden = panel !== "source";
    el("calibration").hidden = panel !== "calibrate";
    el("sourceBtn").setAttribute("aria-expanded", String(panel === "source"));
    el("calibrateBtn").setAttribute("aria-expanded", String(panel === "calibrate"));
    pressed("observeBtn", panel === "observe");
    pressed("manualMode", mode === "manual");
    pressed("autoMode", mode === "auto");
    el("manualPanel").hidden = mode !== "manual";
    el("autoPanel").hidden = mode !== "auto";
    el("markerPickBtn").disabled = el("centerBtn").disabled = !kind;
    el("markerPickBtn").textContent = selection ? "Cancel selection" : tracking ? "Replace marker" : "Pick marker";
    el("labHint").textContent = selection ? "Frozen image" : "Fixed camera";
    el("centerReadout").value = Math.round(center.x * 100) + "%, " + Math.round(center.y * 100) + "%";
    el("prompt").hidden = !calibrating;
    el("prompt").textContent = selection ? "Select the colored dot on the rim" : tracking ? "Tracking marker \xB7 drag the center to recalibrate" : "Tap or drag to place the center";
    stage.tabIndex = calibrating ? 0 : -1;
    stage.classList.toggle("editing", calibrating);
    stage.setAttribute("aria-label", selection ? "Choose a marker with arrow keys and Enter. Escape cancels." : "Laboratory frame. In calibration, use arrow keys to move the center.");
    still.hidden = !selection;
    el("crosshair").hidden = !calibrating;
    locate(el("crosshair"), selection ? cursor : center);
    el("markerBox").hidden = !calibrating || !tracking || lost;
    updateReadout();
  }
  function clearMarker() {
    selection = null;
    tracking = lost = false;
    measured = null;
    readingTime = -Infinity;
    science?.resetMarker(lastTime);
    meter.reset();
  }
  function setFocus(focus) {
    views.classList.toggle("focus", focus);
    pressed("compareBtn", !focus);
    pressed("focusBtn", focus);
  }
  function openPanel(next) {
    if (panel === "calibrate" && next !== "source" && !rpm.reportValidity()) return;
    if (selection) cancelPick();
    panel = next;
    if (next === "calibrate") setFocus(false);
    updateControls();
    if (next === "observe" && !kind) setFocus(false);
    if (!kind && next !== "source") say("Choose a source to start the experiment.");
    else if (next === "observe") say("Open Calibrate to adjust rotation or Source to switch video.");
    else if (next === "calibrate") say("Place the crosshair on the axle. Arrow keys move one pixel, Shift moves ten.");
    else say("Choose a camera, a video file or the built-in demo.");
  }
  el("sourceBtn").onclick = () => openPanel(panel === "source" && kind ? "observe" : "source");
  el("calibrateBtn").onclick = () => openPanel(panel === "calibrate" ? "observe" : "calibrate");
  el("observeBtn").onclick = () => openPanel("observe");
  el("compareBtn").onclick = () => setFocus(false);
  el("focusBtn").onclick = () => {
    if (panel === "calibrate") openPanel("observe");
    if (panel === "calibrate") return;
    setFocus(true);
  };
  function setMode(next) {
    if (mode === next || !rpm.reportValidity()) return;
    clearMarker();
    mode = next;
    updateControls();
    say(mode === "auto" ? "Pick a distinct dot near the rim. Manual RPM applies until tracking locks." : "Enter the platform speed and direction as seen by the camera.");
  }
  el("manualMode").onclick = () => setMode("manual");
  el("autoMode").onclick = () => setMode("auto");
  function rateChanged() {
    if (!rpm.checkValidity()) {
      el("rate").textContent = "Enter a valid RPM";
      return;
    }
    science?.setRate(signedRate(), lastTime);
    updateReadout();
  }
  rpm.oninput = clockwise.onchange = el("directionCCW").onchange = rateChanged;
  rpm.onchange = () => {
    if (!rpm.checkValidity()) rpm.reportValidity();
  };
  function sample(image = lab) {
    const height = Math.max(2, Math.round(240 * lab.videoHeight / lab.videoWidth));
    if (analysisCanvas.width !== 240) analysisCanvas.width = 240;
    if (analysisCanvas.height !== height) analysisCanvas.height = height;
    analysis.drawImage(image, 0, 0, 240, height);
    return analysis.getImageData(0, 0, 240, height);
  }
  function cancelPick() {
    selection = null;
    updateControls();
    say("Selection canceled. Using manual RPM.");
  }
  el("markerPickBtn").onclick = () => {
    if (selection) return cancelPick();
    clearMarker();
    still.width = lab.videoWidth;
    still.height = lab.videoHeight;
    still.getContext("2d").drawImage(lab, 0, 0);
    selection = { frame: sample(still), time: lastTime };
    cursor = { ...center };
    updateControls();
    stage.focus();
    say("Choose the marker on the frozen image. Use arrow keys and Enter, or Escape to cancel.");
  };
  function pick(point) {
    const { frame, time } = selection;
    const { data, width, height } = frame;
    if (Math.hypot((point.x - center.x) * width, (point.y - center.y) * height) < 8) {
      el("prompt").textContent = "Select a dot farther from the center";
      return;
    }
    science.setMarker(point, data, width, height, time);
    const match = science.updateFrame(data, width, height, { timeSeconds: time });
    if (!match.found) {
      science.resetMarker(lastTime);
      el("prompt").textContent = "Choose a more distinct color";
      say("That color appears elsewhere on the rim. Try a different marker.");
      return;
    }
    const x = Math.min(width - 1, Math.floor(point.x * width));
    const y = Math.min(height - 1, Math.floor(point.y * height));
    const offset = 4 * (y * width + x);
    el("swatch").style.backgroundColor = "rgb(" + data.slice(offset, offset + 3).join(",") + ")";
    locate(el("markerBox"), match.point);
    selection = null;
    tracking = true;
    updateControls();
    say("Marker synchronization active. Observe hides the calibration guides.");
  }
  function track(time) {
    const frame = sample();
    const result = science.updateFrame(frame.data, frame.width, frame.height, { timeSeconds: time });
    if (result.lost !== lost) {
      lost = result.lost;
      meter.reset();
      measured = null;
      readingTime = -Infinity;
      updateControls();
      say(lost ? "Marker lost. Using manual RPM until it returns." : "Marker found. Synchronization restored.");
    }
    if (lost) return;
    if (editing()) locate(el("markerBox"), result.point);
    const rate = meter.sample(result.phase, time);
    if (time - readingTime >= 0.2) {
      measured = rate;
      readingTime = time;
      updateReadout();
    }
  }
  function setCenter(point) {
    if (tracking) {
      clearMarker();
      say("Center changed. Pick the marker again to resume automatic tracking.");
    }
    science.setCenter(point);
    center = point;
    updateControls();
  }
  el("centerBtn").onclick = () => {
    if (selection) cancelPick();
    setCenter({ x: 0.5, y: 0.5 });
    stage.focus();
    say("Center reset to the middle of the image. Drag the crosshair to the axle.");
  };
  function pointerPosition(event) {
    const rect = stage.getBoundingClientRect();
    const clamp = (value) => Math.max(0, Math.min(1, value));
    return { x: clamp((event.clientX - rect.left) / rect.width), y: clamp((event.clientY - rect.top) / rect.height) };
  }
  function magnify(point) {
    const lens = el("loupe");
    lens.hidden = false;
    lens.style.right = point.x < 0.5 ? "8px" : "auto";
    lens.style.left = point.x < 0.5 ? "auto" : "8px";
    const context = lens.getContext("2d");
    const size = Math.min(lab.videoWidth, lab.videoHeight) / 9;
    context.fillStyle = "#10171a";
    context.fillRect(0, 0, 112, 112);
    context.drawImage(lab, point.x * lab.videoWidth - size / 2, point.y * lab.videoHeight - size / 2, size, size, 0, 0, 112, 112);
    context.fillStyle = "white";
    context.fillRect(55, 42, 2, 28);
    context.fillRect(42, 55, 28, 2);
  }
  stage.onpointerdown = (event) => {
    if (!editing() || !event.isPrimary || event.button !== 0) return;
    stage.setPointerCapture(event.pointerId);
    drag = event.pointerId;
    if (!selection) {
      const point = pointerPosition(event);
      setCenter(point);
      magnify(point);
    }
  };
  stage.onpointermove = (event) => {
    if (drag !== event.pointerId || !editing()) return;
    const point = pointerPosition(event);
    if (selection) locate(el("crosshair"), point);
    else {
      setCenter(point);
      magnify(point);
    }
  };
  stage.onpointerup = (event) => {
    if (event.pointerId === drag && editing() && selection) pick(pointerPosition(event));
  };
  stage.onlostpointercapture = () => {
    drag = null;
    el("loupe").hidden = true;
  };
  stage.onkeydown = (event) => {
    if (!editing()) return;
    if (selection && event.key === "Escape") {
      cancelPick();
      el("markerPickBtn").focus();
      return;
    }
    if (selection && ["Enter", " "].includes(event.key)) {
      event.preventDefault();
      pick(cursor);
      return;
    }
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!delta) return;
    event.preventDefault();
    const point = selection ? cursor : center;
    const step = event.shiftKey ? 10 : 1;
    cursor = {
      x: Math.max(0, Math.min(1, point.x + delta[0] * step / lab.videoWidth)),
      y: Math.max(0, Math.min(1, point.y + delta[1] * step / lab.videoHeight))
    };
    if (selection) locate(el("crosshair"), cursor);
    else setCenter(cursor);
  };
  function setRatio() {
    if (kind && lab.videoWidth && lab.videoHeight) {
      views.style.setProperty("--ratio", lab.videoWidth / lab.videoHeight);
    } else views.style.removeProperty("--ratio");
  }
  lab.onresize = setRatio;
  var source = createSource(lab, {
    onPending(type) {
      el("stopBtn").hidden = false;
      el("stopBtn").textContent = "Cancel";
      say(type === "camera" ? "Opening camera\u2026" : "Opening video\u2026");
    },
    onReady(type) {
      if (!render) render = createRenderer(output);
      kind = type;
      center = { x: 0.5, y: 0.5 };
      if (kind === "demo") {
        demoSettings = [rpm.value, clockwise.checked];
        rpm.value = "6";
        clockwise.checked = true;
      }
      science = createScience({ center });
      lastTime = void 0;
      document.body.classList.add("active");
      el("sourceName").textContent = { camera: "Live camera", file: "Video file", demo: "Demo" }[kind];
      el("stopBtn").textContent = kind === "demo" ? "Exit demo" : "Stop video";
      el("demoBtn").hidden = kind === "demo";
      record.disabled = !canRecord || !!stopRecording;
      setRatio();
      openPanel("calibrate");
      if (kind === "demo") say("The disk turns clockwise at 6 RPM. Try Auto tracking with the orange dot.");
    },
    onFrame(time) {
      if (lastTime === void 0) science.setRate(signedRate(), time);
      lastTime = time;
      if (tracking) track(time);
      render(lab, center, science.phaseAtTime(time));
    },
    onStop() {
      stopRecording?.();
      clearMarker();
      if (demoSettings) {
        rpm.value = demoSettings[0];
        el(demoSettings[1] ? "directionCW" : "directionCCW").checked = true;
        demoSettings = null;
      }
      science = null;
      kind = null;
      center = { x: 0.5, y: 0.5 };
      panel = "source";
      if (views.classList.contains("present")) el("exitPresentation").click();
      record.disabled = true;
      document.body.classList.remove("active");
      el("sourceName").textContent = "Demo preview";
      el("stopBtn").hidden = true;
      el("demoBtn").hidden = false;
      setRatio();
      setFocus(false);
      updateControls();
    },
    onError: say
  });
  function start(type, file) {
    if (!rpm.checkValidity()) {
      openPanel("calibrate");
      setMode("manual");
      rpm.reportValidity();
      return;
    }
    source.start(type, file);
  }
  el("cameraBtn").onclick = () => start("camera");
  el("fileBtn").onclick = () => el("fileInput").click();
  el("demoBtn").onclick = () => start("demo");
  el("fileInput").onchange = (event) => {
    const file = event.target.files[0];
    if (file) start("file", file);
    event.target.value = "";
  };
  el("stopBtn").onclick = () => {
    source.stop();
    mode = "manual";
    updateControls();
    say("Choose a source to start again.");
  };
  function exportVideo(blob) {
    if (downloadURL) URL.revokeObjectURL(downloadURL);
    downloadURL = URL.createObjectURL(blob);
    download.href = downloadURL;
    download.download = "DIYrotate-" + (/* @__PURE__ */ new Date()).toISOString().replace(/:/g, "-") + (blob.type.includes("mp4") ? ".mp4" : ".webm");
    download.hidden = false;
    say("Recording ready. Export the video before starting another recording.");
  }
  if (!canRecord) record.textContent = "Recording unavailable";
  record.onclick = () => {
    if (stopRecording) {
      stopRecording();
      record.disabled = true;
      return;
    }
    try {
      stopRecording = recordCanvas(output, exportVideo, () => {
        stopRecording = null;
        record.textContent = "Record rotating view";
        record.classList.remove("recording");
        record.disabled = !kind || !canRecord;
      }, say);
      record.textContent = "Stop recording";
      record.classList.add("recording");
      say("Recording the rotating frame without audio.");
    } catch (error) {
      say("Recording unavailable. " + error.message);
    }
  };
  function presentation(enabled) {
    views.classList.toggle("present", enabled);
    el("exitPresentation").hidden = !enabled;
    updateControls();
    el(enabled ? "exitPresentation" : "fullscreenBtn").focus();
  }
  el("fullscreenBtn").onclick = async () => {
    if (selection) cancelPick();
    presentation(true);
    try {
      await views.requestFullscreen();
    } catch {
      el("exitPresentation").focus();
    }
  };
  el("exitPresentation").onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else presentation(false);
  };
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement) presentation(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && views.classList.contains("present") && !document.fullscreenElement) presentation(false);
  });
  output.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    source.stop();
    render = null;
    say("Graphics interrupted. Restart the source when graphics recover.");
  });
  window.addEventListener("pagehide", () => source.stop());
  updateControls();
})();
