import { describe, expect, it } from 'vitest';
import fx from '../../backend/tests/fixtures/yolo_parity.json';
import { MODEL_NAMES, nms, postprocess } from '../lib/yolo';

function tensor(rows) {
  const n = rows.length;
  const data = new Float32Array(9 * n);
  rows.forEach(([cx, cy, w, h, cls, score], i) => {
    data[i] = cx;
    data[n + i] = cy;
    data[2 * n + i] = w;
    data[3 * n + i] = h;
    data[(4 + cls) * n + i] = score;
  });
  return data;
}

describe('YOLO post-processing', () => {
  it('matches the Python detector on the shared fixture', () => {
    const out = postprocess(tensor(fx.rows), fx.rows.length, MODEL_NAMES, fx.scale, fx.pad_x, fx.pad_y, fx.width, fx.height);
    expect(out).toEqual(fx.expected);
  });
  it('suppresses overlaps only within a class', () => {
    const boxes = [[0, 0, 10, 10], [1, 1, 10, 10], [0, 0, 10, 10]];
    expect(nms(boxes, [0.9, 0.8, 0.7], [0, 0, 1])).toEqual([0, 2]);
  });
});
