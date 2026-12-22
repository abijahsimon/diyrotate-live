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
    uniform vec3 crop, view; // output pivot x, y and magnification
    varying vec2 uv;
    void main() {
      if (crop.z > 0.0 && length((uv - crop.xy) * size) > crop.z) {
        gl_FragColor = vec4(0., 0., 0., 1.);
        return;
      }
      vec2 p = (uv - view.xy) * size / view.z;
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
    const uniforms = Object.fromEntries(["size", "center", "rotation", "crop", "view"].map((key) => [key, gl.getUniformLocation(program, key)]));
    return function render2(video, center2, phase, crop2 = null, pivot2 = center2, zoom2 = 1) {
      const width = video.videoWidth ?? video.width;
      const height = video.videoHeight ?? video.height;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.uniform2f(uniforms.size, width, height);
      gl.uniform3f(uniforms.crop, crop2?.x ?? 0, crop2?.y ?? 0, crop2 ? crop2.radius * Math.min(width, height) : 0);
      gl.uniform3f(uniforms.view, pivot2.x, pivot2.y, zoom2);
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
    let marker = null, lost = false;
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
      lost = false;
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
      lost = false;
    }
    function updateFrame(rgba, width, height, { timeSeconds = anchorTime, colorTolerance = 48 } = {}) {
      const predicted = phaseAtTime(timeSeconds);
      const missing = () => {
        lost = true;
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
      const reacquired = lost;
      lost = false;
      return { found: true, lost, reacquired, point: { x: (cx + x) / width, y: (cy + y) / height }, phase: anchorPhase };
    }
    return { phaseAtTime, setRate, setMarker, resetMarker, updateFrame, setCenter(point) {
      center2 = { ...point };
    } };
  }

  // demo.js
  var art;
  function makeArt() {
    if (art) return art;
    const backdrop = document.createElement("canvas");
    backdrop.width = 768;
    backdrop.height = 512;
    const bg = backdrop.getContext("2d");
    const disk = document.createElement("canvas");
    disk.width = disk.height = 400;
    const d = disk.getContext("2d");
    const tau = 2 * Math.PI;
    const shade = bg.createRadialGradient(384, 256, 40, 384, 256, 510);
    shade.addColorStop(0, "#123c41");
    shade.addColorStop(1, "#09272e");
    bg.fillStyle = shade;
    bg.fillRect(0, 0, 768, 512);
    bg.strokeStyle = "rgba(44, 126, 132, .42)";
    bg.lineWidth = 1;
    bg.beginPath();
    for (let x = 0; x < 768; x += 32) {
      bg.moveTo(x + 0.5, 0);
      bg.lineTo(x + 0.5, 512);
    }
    for (let y = 0; y < 512; y += 32) {
      bg.moveTo(0, y + 0.5);
      bg.lineTo(768, y + 0.5);
    }
    bg.stroke();
    d.translate(200, 200);
    const metal = d.createLinearGradient(-150, -190, 150, 190);
    metal.addColorStop(0, "#087971");
    metal.addColorStop(0.32, "#096b63");
    metal.addColorStop(0.65, "#075b55");
    metal.addColorStop(1, "#03443f");
    d.beginPath();
    d.arc(0, 0, 190, 0, tau);
    d.fillStyle = metal;
    d.shadowColor = "#001719bb";
    d.shadowBlur = 7;
    d.shadowOffsetY = 4;
    d.fill();
    d.shadowColor = "transparent";
    d.save();
    d.clip();
    const quadrants = [
      [-200, -200, "#2781e3", "#144ba4"],
      [0, -200, "#f14a42", "#be2232"],
      [-200, 0, "#21b574", "#008149"],
      [0, 0, "#ffdc39", "#e7a611"]
    ];
    for (const [x, y, base, edge] of quadrants) {
      const color = d.createRadialGradient(0, 0, 0, 0, 0, 193);
      color.addColorStop(0, base);
      color.addColorStop(1, edge);
      d.fillStyle = color;
      d.fillRect(x, y, 200, 200);
    }
    d.restore();
    const grain = document.createElement("canvas");
    grain.width = grain.height = 400;
    const g = grain.getContext("2d");
    const pixels = g.createImageData(400, 400);
    let seed = 1937;
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = Math.imul(seed, 1664525) + 1013904223 >>> 0;
      const v = seed >>> 24;
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = v;
      pixels.data[i + 3] = 14;
    }
    g.putImageData(pixels, 0, 0);
    d.save();
    d.clip();
    d.drawImage(grain, -200, -200);
    d.restore();
    function ring(radius, color, width) {
      d.beginPath();
      d.arc(0, 0, radius, 0, tau);
      d.strokeStyle = color;
      d.lineWidth = width;
      d.stroke();
    }
    ring(189, "#ffffff80", 1.5);
    ring(187, "rgba(1, 43, 40, .65)", 1);
    for (const r of [42, 80, 118]) ring(r, "#ffffffd9", 1.25);
    d.strokeStyle = "rgba(207, 232, 219, .63)";
    d.lineWidth = 0.7;
    d.beginPath();
    d.moveTo(-127, 0);
    d.lineTo(127, 0);
    d.moveTo(0, -127);
    d.lineTo(0, 127);
    d.stroke();
    d.fillStyle = "#ffffff";
    for (let i = 0; i < 144; i++) {
      d.save();
      d.rotate(i * tau / 144);
      const major = i % 36 === 0, medium = i % 6 === 0;
      d.fillRect(
        major ? 134 : medium ? 141 : 149,
        major ? -1.15 : -0.65,
        major ? 24 : medium ? 16 : 8,
        major ? 2.3 : 1.3
      );
      d.restore();
    }
    for (let i = 0; i < 4; i++) {
      d.save();
      d.rotate(i * tau / 4);
      const screw = d.createRadialGradient(174, -2, 0.3, 176, 0, 7);
      screw.addColorStop(0, "#e5e3ca");
      screw.addColorStop(0.48, "#a8b9a9");
      screw.addColorStop(0.72, "#59665c");
      screw.addColorStop(1, "#173c36");
      d.fillStyle = screw;
      d.beginPath();
      d.arc(176, 0, 7, 0, tau);
      d.fill();
      d.fillStyle = "#344941";
      d.fillRect(173, -0.7, 6, 1.4);
      d.restore();
    }
    art = { backdrop, disk };
    return art;
  }
  function paint(ctx, angle) {
    const { backdrop, disk } = makeArt();
    ctx.drawImage(backdrop, 0, 0);
    ctx.save();
    ctx.translate(384, 256);
    ctx.scale(1.16, 1.16);
    ctx.rotate(angle);
    ctx.drawImage(disk, -200, -200);
    ctx.restore();
  }
  var flight = 4;
  function demoClock(seconds) {
    const cycle = flight + 1;
    const start = Math.floor(seconds / cycle) * flight;
    return { time: start + Math.min(seconds % cycle, flight), start };
  }
  var launch = (t) => ({ x: 384 + 49 * t, y: 256 });
  function relativePosition(point, pivot2, phase) {
    const x = point.x - pivot2.x, y = point.y - pivot2.y;
    const c = Math.cos(phase), s = Math.sin(phase);
    return { x: pivot2.x + c * x + s * y, y: pivot2.y - s * x + c * y };
  }
  function drawTrail(ctx, points) {
    const ball = points[points.length - 1];
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (const point of points) ctx.lineTo(point.x, point.y);
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.strokeStyle = "#092f34b3";
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.strokeStyle = "#ffdd78";
    ctx.lineWidth = 4.5;
    ctx.stroke();
    const fill = ctx.createRadialGradient(ball.x - 5, ball.y - 6, 1, ball.x, ball.y, 14);
    fill.addColorStop(0, "#fff6cd");
    fill.addColorStop(0.37, "#ffaf37");
    fill.addColorStop(0.78, "#fa711b");
    fill.addColorStop(1, "#b83c07");
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, 13, 0, 2 * Math.PI);
    ctx.fillStyle = fill;
    ctx.shadowColor = "#001d20";
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 3;
    ctx.fill();
    ctx.restore();
  }
  function createDemo(canvas) {
    const lab2 = canvas.getContext("2d");
    const frame = document.createElement("canvas");
    frame.width = canvas.width;
    frame.height = canvas.height;
    const ctx = frame.getContext("2d");
    let lastStart, phases = [];
    return (time, start, center2, phaseAtTime) => {
      const elapsed = time - start;
      const phase = phaseAtTime(time);
      if (start !== lastStart) {
        phases = [];
        lastStart = start;
      }
      const origin = { x: center2.x * canvas.width, y: center2.y * canvas.height };
      const ball = launch(elapsed);
      while (phases.length / 60 < elapsed) {
        phases.push(phaseAtTime(start + phases.length / 60));
      }
      const trail = phases.map((angle, i) => relativePosition(launch(i / 60), origin, angle));
      trail.push(relativePosition(ball, origin, phase));
      paint(lab2, phase);
      ctx.drawImage(canvas, 0, 0);
      drawTrail(lab2, [launch(0), ball]);
      ctx.save();
      ctx.translate(origin.x, origin.y);
      ctx.rotate(phase);
      ctx.translate(-origin.x, -origin.y);
      drawTrail(ctx, trail);
      ctx.restore();
      return frame;
    };
  }

  // source.js
  function createSource(video, { onPending, onReady, onFrame, onStop, onError }) {
    let generation = 0;
    let release = () => {
    };
    let frameId = null;
    const hasVideoCallback = typeof video.requestVideoFrameCallback === "function";
    let demoId = null;
    let pausedAt = null, held = 0;
    function togglePause() {
      const now = performance.now();
      if (pausedAt === null) pausedAt = now;
      else {
        held += now - pausedAt;
        pausedAt = null;
      }
      return pausedAt !== null;
    }
    function stop() {
      pausedAt = null;
      held = 0;
      generation++;
      if (demoId !== null) cancelAnimationFrame(demoId);
      demoId = null;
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
    async function start(kind2, file) {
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
            if (!video.paused && !video.seeking && video.readyState >= 2 && time !== previousTime) {
              onFrame(time);
              previousTime = time;
            }
            frameId = hasVideoCallback ? video.requestVideoFrameCallback(next) : requestAnimationFrame(next);
          } catch (error) {
            fail(error.message);
          }
        };
        if (kind2 === "demo") {
          let animate = function(now) {
            if (id !== generation) return;
            const clock2 = demoClock(Math.max(0, (pausedAt ?? now) - start2 - held) / 1e3);
            try {
              onFrame(clock2.time, clock2.start);
              demoId = requestAnimationFrame(animate);
            } catch (error) {
              fail(error.message);
            }
          };
          onReady(kind2);
          const start2 = performance.now();
          animate(start2);
          return;
        }
        if (kind2 === "file") {
          const url = URL.createObjectURL(file);
          release = () => URL.revokeObjectURL(url);
          video.src = url;
        } else {
          if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera access is unavailable here. Open the viewer directly on this device or over HTTPS.");
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }
          });
          if (id !== generation) {
            stream.getTracks().forEach((track) => track.stop());
            return;
          }
          release = () => stream.getTracks().forEach((track) => track.stop());
          stream.getVideoTracks()[0].onended = () => fail("Camera disconnected.");
          video.srcObject = stream;
        }
        video.onerror = () => fail("This video could not be decoded. Try an MP4 or WebM file.");
        if (kind2 !== "file") video.onended = () => fail("Video finished.");
        await video.play();
        if (id !== generation) return;
        onReady(kind2);
        let previousTime = -1;
        next();
      } catch (error) {
        fail(error.name === "NotAllowedError" ? "Camera permission was denied. Allow camera access, open a video, or try the demo." : error.message);
      }
    }
    return { start, stop, togglePause };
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
  var views = document.querySelector(".views");
  var lab = el("labVideo");
  var stage = el("labStage");
  var output = el("correctedCanvas");
  var rpm = el("rpmInput");
  var cropEnabled = el("cropEnabled");
  var size = el("cropSize");
  var guide = el("cropGuide");
  var record = el("recordBtn");
  var download = el("exportLink");
  var canRecord = typeof MediaRecorder !== "undefined" && !!output.captureStream;
  var playback = el("playback");
  var play = el("playBtn");
  var seek = el("seek");
  var zoom = el("zoom");
  var pause = el("pauseBtn");
  var change = el("changeBtn");
  var anchor = { x: 0.5, y: 0.5 };
  var pivot = { ...anchor };
  var filename = "";
  function updateZoom() {
    const z = zoom.valueAsNumber;
    for (const axis of ["x", "y"]) {
      if (z > 1) {
        const projected = anchor[axis] + (center[axis] - anchor[axis]) * z;
        if (projected < 0 || projected > 1) anchor[axis] = center[axis];
      }
    }
    lab.style.transformOrigin = anchor.x * 100 + "% " + anchor.y * 100 + "%";
    lab.style.transform = "scale(" + z + ")";
    el("zoomValue").textContent = z + "\xD7";
    zoom.setAttribute("aria-valuetext", z + " times");
    setCenter(center);
  }
  zoom.oninput = updateZoom;
  var demo;
  var kind = null;
  var demoSpeed = null;
  var render;
  var science;
  var lastTime;
  var stopRecording;
  var downloadURL;
  var center = { x: 0.5, y: 0.5 };
  var crop = { x: 0.5, y: 0.5, radius: size.valueAsNumber / 200 };
  var followsPivot = true;
  var clamp = (n, low, high) => Math.max(low, Math.min(high, n));
  function say(message) {
    el("statusText").textContent = message;
  }
  function locate(element, point) {
    element.style.left = point.x * 100 + "%";
    element.style.top = point.y * 100 + "%";
  }
  function updateCrop() {
    const width = kind && !demo ? lab.videoWidth : 768;
    const height = kind && !demo ? lab.videoHeight : 512;
    if (!width || !height) return;
    const enabled = cropEnabled.checked;
    guide.hidden = size.disabled = !enabled;
    size.setAttribute("aria-valuetext", size.value + "% of shorter side");
    crop.radius = size.valueAsNumber / 200;
    const radius = crop.radius * Math.min(width, height);
    const target = followsPivot ? pivot : crop;
    crop.x = clamp(target.x, 0, 1);
    crop.y = clamp(target.y, 0, 1);
    locate(guide, crop);
    guide.style.width = 2 * radius / width * 100 + "%";
    const clip = enabled ? "circle(" + radius / Math.hypot(width, height) * Math.SQRT2 * 100 + "% at " + crop.x * 100 + "% " + crop.y * 100 + "%)" : "";
    output.style.clipPath = clip;
    el("correctedPivot").hidden = enabled && Math.hypot((pivot.x - crop.x) * width, (pivot.y - crop.y) * height) > radius;
    redrawPaused();
  }
  function setCenter(point) {
    center = point;
    const z = zoom.valueAsNumber;
    if (z === 1) anchor = { ...center };
    pivot = { x: anchor.x + (point.x - anchor.x) * z, y: anchor.y + (point.y - anchor.y) * z };
    locate(el("pivot"), pivot);
    locate(el("correctedPivot"), pivot);
    updateCrop();
  }
  function recenter() {
    followsPivot = true;
    center = anchor = { x: 0.5, y: 0.5 };
    updateZoom();
  }
  el("recenterBtn").onclick = recenter;
  cropEnabled.onchange = size.oninput = updateCrop;
  function imagePoint(event, surface) {
    const rect = surface.getBoundingClientRect();
    return {
      x: clamp((event.clientX - rect.left) / rect.width, 0, 1),
      y: clamp((event.clientY - rect.top) / rect.height, 0, 1)
    };
  }
  function dragOn(element, begin) {
    element.onpointerdown = (event) => {
      if (event.button !== 0 || !event.isPrimary || views.classList.contains("present")) return;
      element.setPointerCapture(event.pointerId);
      const move = begin(event);
      element.onpointermove = (next) => {
        if (next.pointerId === event.pointerId) move(next);
      };
    };
    element.onlostpointercapture = () => {
      element.onpointermove = null;
    };
  }
  dragOn(stage, (event) => {
    const move = (next) => setCenter(imagePoint(next, demo ? stage : lab));
    move(event);
    return move;
  });
  dragOn(guide, (event) => {
    const surface = el("canvasStage");
    const rect = surface.getBoundingClientRect();
    const start = imagePoint(event, surface);
    const origin = { ...crop };
    const resize = event.target !== guide;
    return (next) => {
      const point = imagePoint(next, surface);
      if (resize) {
        const dx = (point.x - origin.x) * rect.width;
        const dy = (point.y - origin.y) * rect.height;
        size.value = 200 * Math.hypot(dx, dy) / Math.min(rect.width, rect.height);
      } else {
        followsPivot = false;
        crop.x = origin.x + point.x - start.x;
        crop.y = origin.y + point.y - start.y;
      }
      updateCrop();
    };
  });
  function arrowMove(event, point, change2) {
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!delta) return;
    event.preventDefault();
    const step = event.shiftKey ? 10 : 1;
    change2({
      x: clamp(point.x + delta[0] * step / (lab.videoWidth || 768), 0, 1),
      y: clamp(point.y + delta[1] * step / (lab.videoHeight || 512), 0, 1)
    });
  }
  stage.onkeydown = (event) => arrowMove(event, center, (point) => {
    const z = zoom.valueAsNumber;
    for (const axis of ["x", "y"]) {
      const lower = anchor[axis] * (1 - 1 / z);
      point[axis] = clamp(point[axis], lower, lower + 1 / z);
    }
    setCenter(point);
  });
  guide.onkeydown = (event) => arrowMove(event, crop, (point) => {
    followsPivot = false;
    Object.assign(crop, point);
    updateCrop();
  });
  function changeRate() {
    if (!rpm.validity.valid) return;
    science?.setRate(rpm.valueAsNumber, kind === "file" ? 0 : lastTime ?? 0);
    redrawPaused();
  }
  rpm.oninput = changeRate;
  rpm.onchange = () => rpm.reportValidity();
  function stepRate(step) {
    rpm.value = Number(((rpm.valueAsNumber || 0) + step).toFixed(8));
    changeRate();
  }
  el("rpmMinus").onclick = () => stepRate(-0.1);
  el("rpmPlus").onclick = () => stepRate(0.1);
  rpm.onkeydown = (event) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const step = event.shiftKey ? 1 : 0.1;
    stepRate(event.key === "ArrowUp" ? step : -step);
  };
  function updateRatio() {
    views.style.setProperty("--ratio", lab.videoWidth && kind && !demo ? lab.videoWidth / lab.videoHeight : 1.5);
    updateCrop();
  }
  lab.onresize = updateRatio;
  function updateSourceControls(pending2) {
    playback.hidden = kind !== "file";
    stage.tabIndex = kind ? 0 : -1;
    cropEnabled.disabled = el("recenterBtn").disabled = !kind;
    if (!playback.hidden) syncPlayback();
    change.hidden = el("sourceName").hidden = !kind && !pending2;
    change.textContent = pending2 ? "Cancel" : demo ? "Exit demo" : kind === "camera" ? "Stop camera" : "Change source";
    el("sourceName").textContent = pending2 ? "Opening\u2026" : demo ? "Coriolis demo" : kind === "file" ? filename : "Live camera";
    document.body.dataset.source = kind || "";
    pause.hidden = kind === "file";
    pause.disabled = !kind;
    pauseLabel(false);
    zoom.disabled = !kind || !!demo;
    for (const id of ["cameraBtn", "fileBtn", "demoBtn"]) el(id).disabled = !!pending2;
    document.body.classList.toggle("playing", !!kind);
    document.body.classList.toggle("demo", kind === "demo");
    record.disabled = !kind || !canRecord || !!stopRecording;
  }
  change.onclick = () => {
    source.stop();
    el("cameraBtn").focus();
  };
  function pauseLabel(paused) {
    pause.title = paused ? "Resume" : "Pause";
    pause.setAttribute("aria-label", pause.title);
    pause.setAttribute("aria-pressed", String(paused));
  }
  pause.onclick = async () => {
    if (demo) return pauseLabel(source.togglePause());
    if (kind !== "camera") return;
    if (!lab.paused) lab.pause();
    else {
      try {
        await lab.play();
      } catch {
        if (kind === "camera") say("Unable to resume the camera.");
      }
    }
    if (kind === "camera") pauseLabel(lab.paused);
  };
  function clock(seconds) {
    const tenths = Math.floor(seconds * 10);
    return Math.floor(tenths / 600) + ":" + String(Math.floor(tenths / 10) % 60).padStart(2, "0") + "." + tenths % 10;
  }
  function syncPlayback() {
    if (kind !== "file") return;
    const duration = Number.isFinite(lab.duration) ? lab.duration : lab.seekable.length ? lab.seekable.end(lab.seekable.length - 1) : 0;
    seek.disabled = !(duration > 0 && Number.isFinite(duration));
    seek.max = seek.disabled ? 0 : duration;
    seek.value = lab.currentTime;
    const label = clock(lab.currentTime) + " / " + (seek.disabled ? "\u2013:\u2013\u2013" : clock(duration));
    el("timeLabel").textContent = label;
    seek.setAttribute("aria-valuetext", label);
    play.textContent = lab.ended ? "Replay" : lab.paused ? "Play" : "Pause";
  }
  function redrawPaused() {
    if (!kind || demo || !lab.paused || lab.readyState < 2 || lab.seeking) return;
    renderFrame(lab, kind === "file" ? lab.currentTime : lastTime ?? 0);
  }
  function renderFrame(frame, time) {
    render(frame, center, science.phaseAtTime(time), cropEnabled.checked ? crop : null, pivot, zoom.valueAsNumber);
  }
  play.onclick = () => {
    if (lab.paused) lab.play().catch(() => {
      if (kind === "file") say("Unable to play this video.");
    });
    else lab.pause();
  };
  seek.oninput = () => {
    lab.pause();
    lab.currentTime = seek.valueAsNumber;
    syncPlayback();
  };
  lab.ontimeupdate = lab.ondurationchange = lab.onplay = syncPlayback;
  lab.onseeked = lab.onpause = () => {
    syncPlayback();
    redrawPaused();
  };
  lab.addEventListener("ended", () => {
    if (kind === "file") {
      stopRecording?.();
      syncPlayback();
    }
  });
  var pending = null;
  var source = createSource(lab, {
    onPending(type) {
      pending = type;
      updateSourceControls(type);
      say(type === "camera" ? "Opening camera\u2026" : "Opening video\u2026");
    },
    onReady(type) {
      if (!render) render = createRenderer(output);
      pending = null;
      kind = type;
      if (kind === "demo") {
        demo = createDemo(el("demoCanvas"));
        demoSpeed = rpm.value;
        rpm.value = "6";
      }
      science = createScience({ rateRpm: type === "file" ? rpm.valueAsNumber : 0 });
      lastTime = void 0;
      cropEnabled.checked = kind === "demo";
      size.value = size.defaultValue;
      recenter();
      updateRatio();
      updateSourceControls();
      say(demo ? "Change the disk speed above. Try 0 rpm to stop it or a negative speed to reverse it." : "");
    },
    onFrame(time, launchTime) {
      if (kind !== "file" && lastTime === void 0) science.setRate(rpm.validity.valid ? rpm.valueAsNumber : 0, time);
      lastTime = time;
      const frame = demo ? demo(time, launchTime, center, science.phaseAtTime) : lab;
      renderFrame(frame, time);
    },
    onStop() {
      stopRecording?.();
      demo = null;
      if (demoSpeed !== null) rpm.value = demoSpeed;
      demoSpeed = null;
      pending = kind = science = null;
      zoom.value = 1;
      cropEnabled.checked = false;
      size.value = size.defaultValue;
      recenter();
      updateRatio();
      updateSourceControls();
      say("");
    },
    onError: say
  });
  function choose(type) {
    if ((pending || kind) === type) {
      source.stop();
      return;
    }
    if (!rpm.reportValidity()) return;
    if (type === "file") el("fileInput").click();
    else source.start(type);
  }
  el("cameraBtn").onclick = () => choose("camera");
  el("fileBtn").onclick = () => choose("file");
  el("demoBtn").onclick = () => choose("demo");
  el("fileInput").onchange = (event) => {
    const file = event.target.files[0];
    if (file) {
      filename = file.name;
      source.start("file", file);
    }
    event.target.value = "";
  };
  function recordLabel(label, recording) {
    record.setAttribute("aria-label", label);
    record.title = label;
    el("recordText").textContent = recording ? "Stop" : "Record";
    record.setAttribute("aria-pressed", String(recording));
  }
  function exportVideo(blob) {
    if (downloadURL) URL.revokeObjectURL(downloadURL);
    downloadURL = URL.createObjectURL(blob);
    download.href = downloadURL;
    const extension = blob.type.includes("mp4") ? ".mp4" : ".webm";
    download.download = "DIYrotate-" + (/* @__PURE__ */ new Date()).toISOString().replace(/:/g, "-") + extension;
    download.hidden = false;
    say("Recording ready to export.");
  }
  if (!canRecord) recordLabel("Recording unavailable in this browser", false);
  record.onclick = () => {
    if (stopRecording) {
      record.disabled = true;
      stopRecording();
      return;
    }
    try {
      stopRecording = recordCanvas(output, exportVideo, () => {
        stopRecording = null;
        recordLabel("Record rotating view", false);
        record.disabled = !kind;
      }, say);
      recordLabel("Stop recording", true);
      say("Recording the rotating frame.");
    } catch (error) {
      say("Recording unavailable. " + error.message);
    }
  };
  var expanders = [el("fullscreenBtn"), el("rotatingBtn")];
  function present(button) {
    views.classList.toggle("present", !!button);
    views.classList.toggle("solo", button === expanders[1]);
    for (const control of expanders) {
      const target = control === expanders[0] ? "both frames" : "rotating frame";
      control.title = control === button ? "Exit fullscreen" : "Show " + target + " fullscreen";
      control.setAttribute("aria-label", control.title);
    }
  }
  for (const button of expanders) {
    button.onclick = async () => {
      if (document.fullscreenElement) return document.exitFullscreen();
      if (views.classList.contains("present")) return present(null);
      present(button);
      try {
        await views.requestFullscreen();
      } catch {
        button.focus();
      }
    };
  }
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement) present(null);
  });
  updateSourceControls();
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !document.fullscreenElement) present(false);
  });
  output.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    source.stop();
    render = null;
    say("Graphics interrupted. Restart the source when graphics recover.");
  });
  window.addEventListener("pagehide", () => source.stop());
  recenter();
})();
