import test from 'node:test';
import assert from 'node:assert/strict';
import { createScience, createRateMeter } from './science.js';

test('measured rate unwraps signed bearings at irregular times without a dial prediction', () => {
  for (const rpm of [-47, 32]) {
    const meter = createRateMeter();
    const times = [0, .037, .11, .18, .29, .36, .49, .62, .79, .94, 1.1, 1.27];
    let rate;
    for (const t of times) {
      const p = 2.9 + rpm * 2 * Math.PI / 60 * t;
      rate = meter.sample(Math.atan2(Math.sin(p), Math.cos(p)), t);
      if (t < .25) assert.equal(rate, null);
    }
    assert.ok(Math.abs(rate - rpm) < 1e-9);
  }
});

test('rolling measurement follows drift and reversal and resets across gaps', () => {
  const meter = createRateMeter();
  let rate;
  for (let i = 0; i <= 100; i++) {
    const t = i / 20;
    // A gradual acceleration followed by a reversal at t=2.
    const phase = t < 2 ? .3*t*t : 1.2 - 1.8*(t-2);
    rate = meter.sample(Math.atan2(Math.sin(phase), Math.cos(phase)), t);
    if (i === 30) assert.ok(Math.abs(rate - .6 * 60 / (2*Math.PI)) < 1e-9);
  }
  assert.ok(Math.abs(rate + 1.8 * 60 / (2*Math.PI)) < 1e-9);
  assert.equal(meter.sample(0, 6), null);
  assert.equal(meter.sample(.1, 6.1), null);
  meter.reset();
  assert.equal(meter.sample(2, 0), null);
  assert.equal(meter.sample(NaN, .1), null);
  assert.equal(meter.sample(3, .2), null);
});

test('timestamps and signed-rate changes preserve phase continuity', () => {
  const s = createScience({ rateRpm: 60 });
  assert.ok(Math.abs(s.phaseAtTime(1) - 2*Math.PI) < 1e-10);
  const before = s.phaseAtTime(2);
  s.setRate(-30, 2);
  assert.equal(s.phaseAtTime(2), before);
  assert.ok(Math.abs(s.phaseAtTime(3) - (before-Math.PI)) < 1e-10);
});

function frame(w,h, point, color=[240,20,30]) {
  const d = new Uint8ClampedArray(w*h*4);
  for (let i=0;i<w*h;i++) d[i*4+3]=255;
  if (point) { const i=(point.y*w+point.x)*4; d.set([...color,255],i); }
  return d;
}
test('sampled marker tracks, reports loss, reacquires, and anchors phase', () => {
  const s=createScience({rateRpm:0,center:{x:.5,y:.5}}), w=50,h=50;
  s.setMarker({x:20/49,y:25/49},frame(w,h,{x:20,y:25}),w,h,10);
  const moved=s.updateFrame(frame(w,h,{x:21,y:25}),w,h,{timeSeconds:11});
  assert.equal(moved.found,true); assert.equal(moved.reacquired,false);
  const lost=s.updateFrame(frame(w,h,null),w,h,{timeSeconds:12});
  assert.equal(lost.lost,true); assert.ok(Math.abs(lost.phase-s.phaseAtTime(12))<1e-10);
  const returned=s.updateFrame(frame(w,h,{x:19,y:25}),w,h,{timeSeconds:13});
  assert.equal(returned.reacquired,true); assert.equal(returned.found,true);
  assert.ok(Math.abs(returned.phase-s.phaseAtTime(13))<1e-10);
  const phase=s.phaseAtTime(14); s.resetMarker(14); assert.equal(s.phaseAtTime(14),phase);
});

test('an off-center disk on a widescreen sensor stays locked through reversal and a missing frame', () => {
  const width=241, height=121, cx=99, cy=50, radius=40
  const s=createScience({rateRpm:0,center:{x:(cx+.5)/width,y:(cy+.5)/height}})
  const pixel=(angle)=>({x:cx+Math.round(radius*Math.cos(angle)),y:cy+Math.round(radius*Math.sin(angle))})
  const startAngle=Math.PI/2, first=pixel(startAngle)
  s.setMarker({x:(first.x+.5)/width,y:(first.y+.5)/height},frame(width,height,first),width,height,5)
  assert.equal(s.phaseAtTime(5),0)
  for (const [index, delta] of [0,.22,.73,1.04,.66,-.35].entries()) {
    const timeSeconds=5+index*.041
    if(index===3) s.updateFrame(frame(width,height,null),width,height,{timeSeconds:timeSeconds-.01})
    const result=s.updateFrame(frame(width,height,pixel(startAngle+delta)),width,height,{timeSeconds})
    assert.ok(result.found)
    assert.equal(result.reacquired,index===3)
    assert.ok(Math.abs(result.phase-delta)<.02)
  }
})
