const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const path = require('node:path')
const fs = require('node:fs')
const os = require('node:os')
const assert = require('node:assert/strict')
const evidence = fs.mkdtempSync(path.join(os.tmpdir(), 'diyrotate-workflow-'))

async function run() {
  console.log(evidence)
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--enable-unsafe-swiftshader']
  })
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 900}})
    page.setDefaultTimeout(7000)
    const errors = []
    const click = id => page.locator('#' + id).click()
    const shot = name => page.screenshot({path: path.join(evidence, name + '.png'), fullPage: true})
    page.on('pageerror', error => errors.push(error.message))
    page.on('request', req => { if (/^https?:/.test(req.url())) errors.push(req.url()) })
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href)
    await shot('start')
    assert.equal(await page.locator('.stage > :visible').count(), 0)
    const sizes = await page.locator('.surface').evaluateAll(nodes => nodes.map(n => [n.clientWidth,n.clientHeight]))
    assert.deepEqual(sizes[0], sizes[1])
    assert.ok(await page.locator('#playback').isHidden())
    assert.equal(await page.locator('.classroom').getAttribute('href'), 'https://diynamics.science/')
    const speed = page.locator('#rpmInput')
    await speed.fill('-6.5')
    await speed.press('ArrowDown')
    assert.equal(await speed.inputValue(), '-6.6')
    await click('demoBtn')
    await page.waitForFunction(() => correctedCanvas.width === 768)
    assert.equal(await speed.inputValue(), '6')
    await page.waitForTimeout(3400)
    await click('recordBtn')
    await page.waitForTimeout(700)
    await click('recordBtn')
    await page.locator('#exportLink').waitFor()
    // At 6 rev/min, the first three seconds are at -36°, -72° and -108°.
    // Check the lab canvas and the decoded export, including the WebGL pass.
    const traces = await page.evaluate(async () => {
      const video = document.createElement('video')
      video.src = exportLink.href
      video.muted = true
      await video.play()
      video.pause()
      const canvas = document.createElement('canvas')
      canvas.width = 768
      canvas.height = 512
      const ctx = canvas.getContext('2d')
      const samples = (image, rotating) => {
        ctx.drawImage(image, 0, 0)
        return [1,2,3].map(t => {
          const angle = rotating ? -t * Math.PI / 5 : 0
          const x = Math.floor(384 + 49*t*Math.cos(angle))
          const y = Math.floor(256 + 49*t*Math.sin(angle))
          const [r,g,b] = ctx.getImageData(x,y,1,1).data
          return r > 175 && g > 140 && r > b + 55
        })
      }
      return [samples(document.querySelector('#demoCanvas'), false),
        samples(video, true), samples(video, false)]
    })
    assert.deepEqual(traces, [[true,true,true], [true,true,true], [false,false,false]])
    await shot('demo')
    await page.locator('#labStage').click({position: {x: 122, y: 96}})
    const initial = await page.locator('#pivot').boundingBox()
    await page.locator('#labStage').press('Shift+ArrowRight')
    assert.ok((await page.locator('#pivot').boundingBox()).x > initial.x)
    await click('recenterBtn')
    assert.equal(await page.locator('#pivot').evaluate(node => node.style.left), '50%')
    await click('cropEnabled')
    assert.ok(await page.locator('#cropGuide').isHidden())
    assert.ok(await page.locator('#cropSize').isDisabled())
    await click('cropEnabled')
    const guide = page.locator('#cropGuide')
    const before = await guide.boundingBox()
    await page.locator('#cropSize').press('ArrowLeft')
    assert.ok((await guide.boundingBox()).width < before.width)
    const handle = await page.locator('#cropGuide .east').boundingBox()
    await page.mouse.move(handle.x + handle.width/2, handle.y + handle.height/2)
    await page.mouse.down()
    await page.mouse.move(handle.x - 18, handle.y + handle.height/2, {steps: 3})
    await page.mouse.up()
    assert.ok((await guide.boundingBox()).width < before.width - 40)
    const smaller = await guide.boundingBox()
    await page.mouse.move(smaller.x + smaller.width/2, smaller.y + smaller.height/2)
    await page.mouse.down()
    await page.mouse.move(smaller.x + smaller.width/2 + 32, smaller.y + smaller.height/2)
    await page.mouse.up()
    assert.ok((await guide.boundingBox()).x > smaller.x + 30)
    assert.equal(await page.locator('#pivot').evaluate(node => node.style.left), '50%')
    await click('recenterBtn')
    await click('fullscreenBtn')
    await page.waitForFunction(() => !!document.fullscreenElement)
    await shot('fullscreen')
    await click('fullscreenBtn')
    await page.waitForFunction(() => !document.fullscreenElement)
    await click('recordBtn')
    await page.waitForTimeout(1400)
    await click('recordBtn')
    await page.locator('#exportLink').waitFor()
    const [download] = await Promise.all([page.waitForEvent('download'), click('exportLink')])
    const file = path.join(evidence, download.suggestedFilename())
    await download.saveAs(file)
    assert.ok(fs.statSync(file).size > 1000)
    await click('demoBtn')
    assert.equal(await speed.inputValue(), '-6.6')
    const [picker] = await Promise.all([page.waitForEvent('filechooser'), click('fileBtn')])
    await picker.setFiles(file)
    await page.waitForFunction(() => labVideo.videoWidth === 768 && !labVideo.srcObject && !recordBtn.disabled)
    const samples = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 768
      canvas.height = 512
      const ctx = canvas.getContext('2d')
      ctx.drawImage(labVideo, 0, 0)
      const pixel = (x,y) => [...ctx.getImageData(x,y,1,1).data].slice(0,3)
      return [pixel(10,10), pixel(384,256)]
    })
    assert.ok(Math.max(...samples[0]) < 12 && Math.max(...samples[1]) > 35)
    await click('playBtn')
    await page.waitForFunction(() => labVideo.paused && !seek.disabled)
    await shot('file')
    const slider = page.locator('#seek')
    const box = await slider.boundingBox()
    for (const fraction of [.7, .2, .7]) {
      await slider.click({position: {x: box.width * fraction, y: box.height/2}})
      await page.waitForFunction(f => labVideo.paused && !labVideo.seeking &&
        Math.abs(labVideo.currentTime / Number(seek.max) - f) < .06, fraction)
      await page.waitForFunction(() => {
        const gl = correctedCanvas.getContext('webgl')
        const program = gl.getParameter(gl.CURRENT_PROGRAM)
        const [c,s] = gl.getUniform(program, gl.getUniformLocation(program, 'rotation'))
        const angle = labVideo.currentTime * rpmInput.valueAsNumber * Math.PI / 30
        return Math.hypot(c - Math.cos(angle), s - Math.sin(angle)) < 1e-5
      })
    }
    await click('rotatingBtn')
    await page.waitForFunction(() => !!document.fullscreenElement)
    assert.ok(await page.locator('#labStage').isHidden())
    assert.ok(await slider.isVisible())
    assert.ok((await page.locator('#canvasStage').boundingBox()).width > sizes[0][0])
    await shot('solo')
    await slider.press('ArrowRight')
    await click('rotatingBtn')
    await page.waitForFunction(() => !document.fullscreenElement)
    await click('playBtn')
    await page.waitForFunction(() => labVideo.ended && playBtn.textContent === 'Replay')
    await click('playBtn')
    await page.waitForFunction(() => !labVideo.paused && labVideo.currentTime < .5)
    await click('cameraBtn')
    await page.waitForFunction(() => labVideo.srcObject?.getVideoTracks()[0]?.label && !recordBtn.disabled)
    assert.ok(await guide.isHidden())
    assert.ok(await page.locator('#demoCanvas').first().isHidden())
    await shot('camera')
    await page.evaluate(() => { window.testTrack = labVideo.srcObject.getVideoTracks()[0] })
    await click('cameraBtn')
    assert.equal(await page.evaluate(() => window.testTrack.readyState), 'ended')
    await click('demoBtn')
    for (const width of [320, 370, 390, 441, 750, 751, 768, 980, 981, 1024, 1161, 1280, 1600]) {
      await page.setViewportSize({width, height: width < 1000 ? 844 : width > 1500 ? 992 : 900})
      await shot('view-' + width)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Overflow at ' + width)
      const bounds = await guide.boundingBox()
      assert.ok(Math.abs(bounds.width - bounds.height) < 1)
    }
    await click('demoBtn')
    assert.deepEqual(errors, [])
    console.log('Blank equal views, signed speed, crop, recording, seeking, replay, camera, both fullscreen modes and responsive checks passed.')
  } finally {
    await browser.close()
  }
}
run().catch(error => { console.error(error); process.exitCode = 1 })
