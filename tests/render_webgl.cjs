// Render the exact OpenCV-decoded PNGs through the production WebGL shader.
const fs = require('node:fs');
const path = require('node:path');
const [out, renderer, moduleName] = process.argv.slice(2);
const {chromium} = require(moduleName);
const cases = JSON.parse(fs.readFileSync(path.join(out, 'cases.json')));
(async () => {
  let browser;
  try {
    browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE || undefined, args: ['--enable-webgl', '--use-angle=swiftshader']});
    const page = await browser.newPage();
    await page.route('http://shader.test/**', async route => {
      const name = new URL(route.request().url()).pathname.slice(1);
      if (!name) return route.fulfill({contentType: 'text/html', body: '<!doctype html><title>Shader comparison</title>'});
      if (name === 'renderer.js') return route.fulfill({contentType: 'text/javascript', body: fs.readFileSync(renderer)});
      if (/^[\w+.-]+_src\.png$/.test(name)) return route.fulfill({contentType: 'image/png', body: fs.readFileSync(path.join(out, name))});
      return route.fulfill({status: 404});
    });
    await page.goto('http://shader.test/');
    for (const item of cases) {
      const png = await page.evaluate(async ({name, phase}) => {
        const {createRenderer} = await import('/renderer.js');
        const image = new Image();
        image.src = '/' + name + '_src.png';
        await image.decode();
        Object.defineProperties(image, {videoWidth: {value: image.width}, videoHeight: {value: image.height}});
        const canvas = document.createElement('canvas');
        createRenderer(canvas)(image, {x: 0.5, y: 0.5}, phase);
        return canvas.toDataURL('image/png').split(',')[1];
      }, item);
      fs.writeFileSync(path.join(out, item.name + '_webgl.png'), Buffer.from(png, 'base64'));
    }
  } finally {
    if (browser) await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
