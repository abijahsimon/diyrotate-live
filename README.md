# DIYrotate

## Live classroom viewer

Open [DIYrotate Live](https://abijahsimon.github.io/diyrotate-live/) or open **[index.html](index.html)** locally and select **Try a demo**. At 6 clockwise RPM, the orange dot travels around the laboratory view and stays in place in the rotating view. Change the speed to zero to compare. The checked-in viewer runs directly from disk and processes camera frames and recordings on the device.

1. Mount the camera above the platform, looking straight down. Choose **Use camera** and allow video access, or choose a browser-readable movie. The RPM and direction describe the platform as seen in the laboratory view.
2. In **Calibrate**, drag the crosshair to the axle in the laboratory view. A magnifier appears while you drag. **Recenter** returns it to the middle. Use the arrow keys for one-pixel adjustments, or hold Shift for ten pixels. Enter the platform speed in revolutions per minute. A fixed mark on the rim should appear stationary in the rotating view.
3. For automatic synchronization, attach one distinctly colored dot near the rim. Choose **Auto tracking**, then **Pick marker**, then select it on the frozen laboratory image. Keyboard users can move the crosshair and press Enter. The rotating view continues live. If the marker disappears, the viewer uses the entered RPM until the marker returns. The measured RPM and direction come from marker motion over the last second. **Manual RPM** returns to the speed you entered.
4. Choose **Observe** to hide setup controls and guides. **Compare** shows both frames. **Focus** enlarges the rotating frame. **Present** fills the screen with the current view. Use **Exit presentation** to return. Select **Record rotating view** to capture the corrected view, stop recording, then select **Export video**. The browser chooses a supported silent WebM or MP4 format. Recordings stay in memory until downloaded. Download before recording another take or closing the page.

**Exit demo** restores the previous manual settings. The viewer needs WebGL. Camera permission, supported input codecs, fullscreen and recording depend on the browser. If camera access is restricted for local files, serve the same static folder over HTTPS or localhost. The built-in demo works without camera permission. For slow-motion movies, use the RPM observed in *playback time*.

### Implementation and checks

The phase calculation and marker tracker in [science.js](science.js) accept numeric timestamps in seconds, normalized centers and RGBA pixels. Native camera and graphics adapters can reuse these conventions. The [source adapter](source.js) handles camera, file and demo lifetimes, the [renderer](renderer.js) applies the pixel-space inverse mapping, and the [recorder](recording.js) captures the corrected surface. Manual correction integrates signed RPM against media time. At constant frame rate this gives the Python angle of six degrees per RPM per elapsed second. Out-of-frame regions are black. The two views retain the same crop and pivot.

Marker synchronization measures the bearing of a colored patch on a circular orbit. A fixed overhead camera, stable center and a unique marker color are important. Tilting the camera makes the orbit elliptical. Several similar-colored objects on the same ring can make the measurement ambiguous. This tracking measures platform angle. The original particle trajectories, masks and paraboloid simulations remain available in the [original DIYrotate repository](https://github.com/DIYnamics/DIYrotate).

The browser loads the bundled script so opening a file works offline. From the repository root, rebuild it after editing the modules and run the science checks:

```sh
npx --yes esbuild@0.25.12 app.js --bundle --outfile=viewer.js
node --test science.test.mjs
```

With Node Playwright and Chrome installed, run `node tests/browser-workflow.cjs` for the simulated-camera, marker, recording, file playback, fullscreen and responsive workflow. For the movie comparison, copy the original repository’s sample_movies directory beside index.html. With Python OpenCV, NumPy, Node Playwright and Chromium installed, run `python3 tests/compare_webgl_opencv.py` to compare WebGL output against the original OpenCV affine rotation on decoded laboratory and synthetic frames.

