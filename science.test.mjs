import test from 'node:test';
import assert from 'node:assert/strict';
import { createScience } from './science.js';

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

import {launch, relativePosition, demoClock} from './demo.js'

test('demo launch is inertial and preserves radius in either rotating frame', () => {
  const origin = launch(0)
  for (const rpm of [-6, 0, 6]) {
    const science = createScience({rateRpm:rpm})
    for (const t of [0, .37, 1, 2.5, 4]) {
      assert.deepEqual(launch(t), {x:384 + 49*t, y:256})
      const r = relativePosition(launch(t), origin, science.phaseAtTime(t))
      assert.ok(Math.abs(Math.hypot(r.x-384,r.y-256)-49*t)<1e-9)
      if (!rpm) assert.deepEqual(r,launch(t))
      if (t===2.5) {
        assert.ok(Math.abs(r.y - (256-Math.sign(rpm)*122.5))<1e-9)
      }
    }
  }
  assert.deepEqual(demoClock(4.75), {time:4,start:0})
  assert.deepEqual(demoClock(5), {time:4,start:4})
})

test('rotating acceleration equals Coriolis plus centrifugal at constant speed', () => {
  const h = .0001
  for (const w of [-Math.PI/5, Math.PI/5]) {
    const point = t => relativePosition(launch(t),launch(0),w*t)
    for (const t of [.1,1.25,3.9]) {
      const a = point(t-h), b = point(t), c = point(t+h)
      const vx=(c.x-a.x)/(2*h), vy=(c.y-a.y)/(2*h)
      const ax=(c.x-2*b.x+a.x)/(h*h), ay=(c.y-2*b.y+a.y)/(h*h)
      assert.ok(Math.abs(ax - (2*w*vy + w*w*(b.x-384))) < .0001)
      assert.ok(Math.abs(ay - (-2*w*vx + w*w*(b.y-256))) < .0001)
    }
  }
})
