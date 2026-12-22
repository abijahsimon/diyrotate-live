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
    // Step the actual demo clock through a stop and reversal. Inspect the
    // rim screw and ball in both rendered views before WebGL clears the buffer.
    const result = await page.evaluate(() => {
      const raf = window.requestAnimationFrame
      const now = performance.now
      let draw
      window.requestAnimationFrame = fn => { draw = fn; return 0 }
      performance.now = () => 0
      const canvas = document.createElement('canvas')
      canvas.width = 768
      canvas.height = 512
      const ctx = canvas.getContext('2d')
      function sample(view, radius, degrees, ball = false) {
        const angle = degrees * Math.PI / 180
        ctx.drawImage(view,0,0)
        const pixels = ctx.getImageData(Math.round(384+radius*Math.cos(angle))-5,
          Math.round(256+radius*Math.sin(angle))-5,10,10).data
        let count = 0
        for (let i=0; i<pixels.length; i+=4) {
          if (ball ? pixels[i]>205 && pixels[i+2]<100 : pixels[i]>125) count++
        }
        return count > 8
      }
      function quadrants(view, degrees) {
        ctx.drawImage(view, 0, 0)
        return [45,135,225,315].map(offset => {
          const angle = (degrees + offset) * Math.PI / 180
          const x = Math.round(384 + 154*Math.cos(angle))
          const y = Math.round(256 + 154*Math.sin(angle))
          const [r,g,b] = ctx.getImageData(x,y,1,1).data
          if (b > r && b > g) return 'blue'
          if (g > r) return 'green'
          return g > 120 ? 'yellow' : 'red'
        }).join() === 'yellow,green,blue,red'
      }
      function step(ms, degrees, nextRate) {
        draw(ms)
        const radius = 49 * ms / 1000
        const checks = [
          quadrants(demoCanvas,degrees), quadrants(correctedCanvas,0),
          sample(demoCanvas,204,degrees), sample(correctedCanvas,204,0),
          sample(demoCanvas,radius,0,true), sample(correctedCanvas,radius,-degrees,true)
        ]
        rpmInput.value = nextRate
        rpmInput.dispatchEvent(new Event('input'))
        return checks
      }
      try {
        demoBtn.click()
        return [step(1000,36,0), step(1500,36,-12), step(2500,-36,3), step(3500,-18,0)]
      } finally {
        changeBtn.click()
        performance.now = now
        window.requestAnimationFrame = raf
      }
    })
    assert.deepEqual(result, Array.from({length:4}, () => Array(6).fill(true)))

    assert.equal(await page.locator('.stage > :visible').count(), 0)
    const sizes = await page.locator('.surface').evaluateAll(nodes => nodes.map(n => [n.clientWidth,n.clientHeight]))
    assert.deepEqual(sizes[0], sizes[1])
    assert.ok(await page.locator('#playback').isHidden())
    assert.equal(await page.locator('.classroom').getAttribute('href'), 'https://diynamics.science/')
    const speed = page.locator('#rpmInput')
    await speed.fill('-6.5')
    await speed.press('ArrowDown')
    assert.equal(await speed.inputValue(), '-6.6')
    await click('rpmPlus')
    assert.equal(await speed.inputValue(), '-6.5')
    await click('rpmMinus')
    await click('demoBtn')
    await page.waitForFunction(() => correctedCanvas.width === 768)
    assert.equal(await speed.inputValue(), '6')
    await page.waitForFunction(() => {
      const pixel = demoCanvas.getContext('2d').getImageData(555,256,1,1).data
      return pixel[0]>225 && pixel[1]>190 && pixel[2]>90 && pixel[2]<145
    })
    await click('recordBtn')
    await page.waitForTimeout(450)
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
          // The yellow quadrant can look gold after encoding. A straight
          // trail also has dark outlines on both sides of its centerline.
          if (!rotating) {
            const outline = dy => ctx.getImageData(x,y+dy,1,1).data[1]
            if (g - Math.max(outline(-4),outline(3)) < 45) return false
          }
          return r > 190 && g > 160 && r > b + 55
        })
      }
      return [samples(document.querySelector('#demoCanvas'), false),
        samples(video, true), samples(video, false)]
    })
    assert.deepEqual(traces, [[true,true,true], [true,true,true], [false,false,false]])
    await click('pauseBtn')
    assert.equal(await page.locator('#pauseBtn').getAttribute('aria-pressed'),'true')
    await shot('demo')
    await click('pauseBtn')
    await page.locator('#labStage').click({position: {x: 310, y: 190}})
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
    await click('changeBtn')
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
    for (const [width,height] of [[390,844],[667,375],[844,390],[320,640]]) {
      await page.setViewportSize({width,height})
      await shot('file-'+width)
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth))
    }
    await page.setViewportSize({width:1440,height:900})
    await click('cropEnabled')
    await page.locator('#cropSize').press('End')
    assert.ok((await guide.boundingBox()).width > sizes[1][0])
    await page.locator('#zoom').press('End')
    await page.waitForFunction(() => {
      const gl = correctedCanvas.getContext('webgl')
      const program = gl.getParameter(gl.CURRENT_PROGRAM)
      return gl.getUniform(program,gl.getUniformLocation(program,'view'))[2] === 4
    })
    await page.locator('#labStage').click({position:{x:210,y:130}})
    const point = await page.evaluate(()=>[pivot.style.left,correctedPivot.style.left])
    assert.equal(point[0],point[1])
    assert.ok(Math.abs(parseFloat(point[0])-21000/sizes[0][0])<.1)
    await shot('zoom')
    await click('recenterBtn')
    await page.locator('#zoom').press('Home')
    await click('cropEnabled')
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
    await click('changeBtn')
    await click('cameraBtn')
    await page.waitForFunction(() => labVideo.srcObject?.getVideoTracks()[0]?.label && !recordBtn.disabled)
    assert.ok(await guide.isHidden())
    assert.ok(await page.locator('#demoCanvas').first().isHidden())
    await click('pauseBtn')
    assert.ok(await page.evaluate(()=>labVideo.paused))
    await page.locator('#zoom').press('End')
    await click('cropEnabled')
    await shot('camera')
    for (const [width,height] of [[320,640],[390,844],[844,390],[667,375],[768,1024]]) {
      await page.setViewportSize({width,height})
      await shot('camera-'+width)
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    }
    await click('pauseBtn')
    assert.ok(await page.evaluate(()=>!labVideo.paused))
    await page.evaluate(() => { window.testTrack = labVideo.srcObject.getVideoTracks()[0] })
    await click('changeBtn')
    assert.equal(await page.evaluate(() => window.testTrack.readyState), 'ended')
    await click('demoBtn')
    for (const width of [320, 370, 390, 441, 750, 751, 768, 980, 981, 1024, 1161, 1280, 1600]) {
      await page.setViewportSize({width, height: width < 1000 ? 844 : width > 1500 ? 992 : 900})
      await shot('view-' + width)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Overflow at ' + width)
      const bounds = await guide.boundingBox()
      assert.ok(Math.abs(bounds.width - bounds.height) < 1)
    }
    await click('changeBtn')
    assert.deepEqual(errors, [])
    console.log('Blank equal views, signed speed, crop, recording, seeking, replay, camera, both fullscreen modes and responsive checks passed.')
  } finally {
    await browser.close()
  }
}
run().catch(error => { console.error(error); process.exitCode = 1 })
