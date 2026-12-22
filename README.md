# DIYrotate

## Live classroom viewer

Open **[index.html](index.html)** in a desktop browser and select **Try demo**. The orange ball moves from the center at constant velocity without horizontal forces. Its gold trail is straight in the laboratory and curves in the rotating frame. Both clocks pause for a second after each four-second launch. The disk starts at 6 rpm clockwise. The speed input controls the disk and the rotating frame together. Try zero for two straight trails or −6 for the opposite curvature on the next launch. The checked-in viewer runs directly from disk and processes camera frames and recordings on the device.

1. Choose **Try demo** to see the rotating disk with calibration ticks. **Exit demo** returns to source selection and restores your previous speed. The camera only starts when you choose **Use camera**. Mount it directly above the platform, or select **Open video** to open a local clip. Drag the timeline to pause and seek both views together. Use the arrow keys on the timeline for fine adjustments. Press **Play** to resume or **Replay** at the end.
2. Enter the platform's speed as seen by the camera in **rpm**. Positive values are clockwise, negative values counterclockwise, and zero stops correction. With the speed field focused, use Up or Down to change it by 0.1, or Shift with either key to change it by 1.
3. Click or drag on the axle in **Laboratory frame**. With that view focused, use the arrow keys for one-pixel adjustments, or hold Shift for ten pixels. A fixed point on the rim should appear stationary in **Rotating frame**. For cameras and clips, choose the axle at 1×, then use **Zoom** to enlarge both images around it up to 4×. Digital zoom affects the recorded view but adds no detail. Return to 1× to see the full image. Pausing a camera freezes the display while the stream stays open. **Stop camera** releases the device.
4. **Circle crop** starts off for camera input and local movies. Switch it on to mask the corrected view. Drag the white handles or move the **Size** slider to resize the circle. Drag inside the circle or focus it and press the arrow keys to move it independently of the axle. The diameter can reach 300% of the shorter image dimension. Only the part inside the image is visible. Use the slider to bring hidden handles back. **Recenter** resets both centers.
5. Use the fullscreen icon beside **Laboratory frame** to present both views without guides. The fullscreen icon beside **Rotating frame** expands just that view. The timeline stays available in either mode. Use the Record button in **Rotating frame** to start recording. Press the stop square, then **Export video**. The browser chooses a supported silent WebM or MP4 format. The recording includes the mask with black outside the circle and excludes editing guides. Save it before recording another take or closing the page.

The viewer needs WebGL. Camera permission, supported input codecs, fullscreen and recording depend on the browser. If camera access is restricted for local files, serve the same static folder over HTTPS or localhost. The built-in demo works without camera permission. For slow-motion movies, use the RPM observed in *playback time*.

### Coriolis demonstration

The ball models an ideal frictionless particle. Each trail sample rotates the displacement from the pivot by the negative of the viewing angle **at that sample's time**. Rotating a complete straight trail by a single angle would leave it straight. With the default pivot and speed, after t seconds on the first launch the displacement is (49t, 0) in the lab and (49t cos(πt/5), −49t sin(πt/5)) in the rotating frame, in pixels with y increasing downward. The apparent acceleration in the uniformly rotating frame includes both Coriolis and centrifugal terms.

The disk and the rotating view share one angle integrated from the signed speed. At 0 rpm the disk stops at its current orientation. At −6 rpm the disk turns counterclockwise once every ten seconds. With the pivot on the axle, the disk markings remain stationary in the rotating view at every speed. A mid-flight change affects the rest of the trajectory while preserving the earlier trail. Compare complete launches at constant speeds to see the curvature change. During changes in angular velocity the observer also experiences an Euler acceleration. Moving the pivot simulates a different axis and will no longer stabilize the disk.

The modeled ball travels 196 pixels in four seconds, ending just inside the rim. At 6 rpm the frame has turned 144° and the trail bends upward on the first launch. The one-second hold and repeated launches are teaching aids. A rolling marble in contact with a spinning disk can experience friction and torque. Its real path can differ from this free-particle example.

### Implementation and checks

The phase calculation and marker tracker in [science.js](science.js) accept numeric timestamps in seconds, normalized centers and RGBA pixels. Native camera and graphics adapters can reuse these conventions. The [source adapter](source.js) handles camera, file and demo lifetimes, the [renderer](renderer.js) applies the pixel-space inverse mapping, and the [recorder](recording.js) captures the corrected surface. For files, correction uses the signed RPM and the time since the start of the clip, so seeking to the same time gives the same angle. Live input integrates signed RPM against media time. At constant frame rate this gives the Python angle of six degrees per RPM per elapsed second. Out-of-frame regions are black. Both views share the same pivot. Only the corrected view uses the optional circle mask.

The viewer uses manual speed control. Marker tracking remains in the science module for future use. The original particle trajectories, masks and paraboloid simulations remain available in the [original DIYrotate repository](https://github.com/DIYnamics/DIYrotate).

The browser loads the bundled script so opening a file works offline. From the repository root, rebuild it after editing the modules and run the science checks:

```sh
npx --yes esbuild@0.25.12 app.js --bundle --outfile=viewer.js
node --test science.test.mjs
```

After rebuilding, refresh the style.css and viewer.js query strings in index.html with the first 12 hexadecimal characters of each file’s SHA-256 hash to avoid mixing cached releases.

With Node Playwright and Chrome installed, run `node tests/browser-workflow.cjs` for the simulated-camera, signed speed, circular crop, recording, file playback, fullscreen and responsive workflow. For the movie comparison, copy the original repository’s sample_movies directory beside index.html. With Python OpenCV, NumPy, Node Playwright and Chromium installed, run `python3 tests/compare_webgl_opencv.py` to compare WebGL output against the original OpenCV affine rotation on decoded laboratory and synthetic frames.

