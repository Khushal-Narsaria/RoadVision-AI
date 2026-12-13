// YOLOv8 post-processing, a port of backend/app/detector.py.
// backend/tests/fixtures/yolo_parity.json checks both give the same boxes.

export const INPUT_SIZE = 640;
export const CONF_THRESHOLD = 0.25;
export const IOU_THRESHOLD = 0.45;
export const MODEL_NAMES = ['alligator crack', 'transverse crack', 'longitudinal crack', 'other corruption', 'Pothole'];

const CLASS_MAP = {
  'alligator crack': ['alligator_crack', 'Alligator crack'],
  'transverse crack': ['transverse_crack', 'Transverse crack'],
  'longitudinal crack': ['longitudinal_crack', 'Longitudinal crack'],
  'other corruption': ['surface_damage', 'Surface damage'],
  pothole: ['pothole', 'Pothole'],
};

const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;

function iou(a, b) {
  const w = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]));
  const h = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const inter = w * h;
  const union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter;
  return inter / Math.max(union, 1e-9);
}

/** Class-aware greedy NMS. Returns kept indices. */
export function nms(boxes, scores, classes, thr = IOU_THRESHOLD) {
  let order = scores.map((_, i) => i).sort((a, b) => scores[b] - scores[a]);
  const keep = [];
  while (order.length) {
    const i = order[0];
    keep.push(i);
    order = order.slice(1).filter((j) => !(classes[j] === classes[i] && iou(boxes[i], boxes[j]) > thr));
  }
  return keep;
}

/**
 * @param data Float32Array of shape (1, 4 + nc, n), row-major
 */
export function postprocess(data, n, names, scale, padX, padY, width, height, conf = CONF_THRESHOLD) {
  const nc = names.length;
  const boxes = [];
  const scores = [];
  const classes = [];
  for (let i = 0; i < n; i += 1) {
    let best = 0;
    let cls = 0;
    for (let c = 0; c < nc; c += 1) {
      const s = data[(4 + c) * n + i];
      if (s > best) {
        best = s;
        cls = c;
      }
    }
    if (best < conf) continue;
    const cx = data[i];
    const cy = data[n + i];
    const w = data[2 * n + i];
    const h = data[3 * n + i];
    const clamp = (v, max) => Math.min(Math.max(v, 0), max);
    boxes.push([
      clamp((cx - w / 2 - padX) / scale, width),
      clamp((cy - h / 2 - padY) / scale, height),
      clamp((cx + w / 2 - padX) / scale, width),
      clamp((cy + h / 2 - padY) / scale, height),
    ]);
    scores.push(best);
    classes.push(cls);
  }
  return nms(boxes, scores, classes)
    .map((i) => {
      const raw = names[classes[i]].toLowerCase();
      const [key, label] = CLASS_MAP[raw] || ['other', raw];
      return {
        box: boxes[i].map((v) => round(v, 1)),
        confidence: round(Math.fround(scores[i]), 4),
        label,
        damage_type: key,
      };
    })
    .sort((a, b) => b.confidence - a.confidence);
}

let sessionPromise = null;

async function getSession() {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const ort = await import('onnxruntime-web/wasm');
      const base = import.meta.env.BASE_URL;
      ort.env.wasm.numThreads = 1; // GitHub Pages is not cross-origin isolated
      const session = await ort.InferenceSession.create(`${base}models/road-damage.onnx`);
      return { ort, session };
    })().catch((err) => {
      sessionPromise = null;
      throw err;
    });
  }
  return sessionPromise;
}

/** Run the model in the browser on an ImageBitmap/HTMLImageElement/canvas. */
export async function detectInBrowser(source) {
  const { ort, session } = await getSession();
  const width = source.naturalWidth || source.videoWidth || source.width;
  const height = source.naturalHeight || source.videoHeight || source.height;
  const scale = Math.min(INPUT_SIZE / width, INPUT_SIZE / height);
  const nw = Math.round(width * scale);
  const nh = Math.round(height * scale);
  const padX = Math.floor((INPUT_SIZE - nw) / 2);
  const padY = Math.floor((INPUT_SIZE - nh) / 2);
  const canvas = document.createElement('canvas');
  canvas.width = INPUT_SIZE;
  canvas.height = INPUT_SIZE;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgb(114,114,114)';
  ctx.fillRect(0, 0, INPUT_SIZE, INPUT_SIZE);
  ctx.drawImage(source, padX, padY, nw, nh);
  const px = ctx.getImageData(0, 0, INPUT_SIZE, INPUT_SIZE).data;
  const area = INPUT_SIZE * INPUT_SIZE;
  const input = new Float32Array(3 * area);
  for (let i = 0; i < area; i += 1) {
    input[i] = px[i * 4] / 255;
    input[area + i] = px[i * 4 + 1] / 255;
    input[2 * area + i] = px[i * 4 + 2] / 255;
  }
  const feeds = { [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, INPUT_SIZE, INPUT_SIZE]) };
  const out = (await session.run(feeds))[session.outputNames[0]];
  const detections = postprocess(out.data, out.dims[2], MODEL_NAMES, scale, padX, padY, width, height);
  return { width, height, detections };
}
