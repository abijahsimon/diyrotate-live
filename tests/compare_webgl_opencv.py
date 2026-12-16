"""Compare renderer.js against OpenCV. Requires cv2, numpy, Node and Playwright.
Run: python3 web/tests/compare_webgl_opencv.py [--out DIR] [--playwright MODULE]
Set PLAYWRIGHT_MODULE to the installed Playwright module if not on Node's path.
"""
import argparse
import json
import os
from pathlib import Path
import subprocess
import tempfile

import cv2
import numpy as np

parser = argparse.ArgumentParser()
parser.add_argument('--out', type=Path)
parser.add_argument('--playwright', default=os.environ.get('PLAYWRIGHT_MODULE', 'playwright'))
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
out = args.out or Path(tempfile.mkdtemp(prefix='diyrotate-compare-'))
out.mkdir(parents=True, exist_ok=True)
cases = []
for path in sorted((root / 'sample_movies').glob('*.avi')):
    cap = cv2.VideoCapture(str(path))
    count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    if not cap.isOpened() or count < 1:
        print('SKIP unreadable or empty:', path.name)
        cap.release()
        continue
    for n in sorted(set([min(7, count-1), count//3, 2*count//3])):
        cap.set(cv2.CAP_PROP_POS_FRAMES, n)
        ok, frame = cap.read()
        if not ok:
            raise RuntimeError(f'Cannot decode {path.name} frame {n}')
        h, w = frame.shape[:2]
        for rpm in (-6, 6):
            phase = rpm * 2 * np.pi / 60 * n / fps
            matrix = cv2.getRotationMatrix2D(((w-1)/2, (h-1)/2), np.degrees(phase), 1)
            ref = cv2.warpAffine(frame, matrix, (w, h), flags=cv2.INTER_LINEAR,
                                 borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0))
            name = f'{path.stem}_{n}_{rpm:+d}'
            cv2.imwrite(str(out / f'{name}_src.png'), frame)
            cv2.imwrite(str(out / f'{name}_ref.png'), ref)
            cases.append(dict(name=name, phase=float(phase)))
    cap.release()
if not cases:
    raise RuntimeError('No readable frames')
(out / 'cases.json').write_text(json.dumps(cases))
subprocess.run(['node', str(Path(__file__).with_name('render_webgl.cjs')), str(out),
                str(root / 'renderer.js'), args.playwright], check=True)
errors = []
for case in cases:
    name = case['name']
    ref = cv2.imread(str(out / f'{name}_ref.png'))
    actual = cv2.imread(str(out / f'{name}_webgl.png'))
    if actual is None or actual.shape != ref.shape:
        raise RuntimeError(f'Missing or mismatched WebGL output: {name}')
    diff = np.abs(actual.astype(np.float32) - ref.astype(np.float32))
    mae = float(diff.mean())
    errors.append(mae)
    print(f'{name}: MAE={mae:.3f}')
print(f'{len(errors)} comparisons; mean MAE={np.mean(errors):.3f}; max={max(errors):.3f}; evidence={out}')
# Edge interpolation differs at the image boundary; report full frame error.
if max(errors) > 8:
    raise SystemExit('WebGL reference error exceeds 8 intensity levels')
