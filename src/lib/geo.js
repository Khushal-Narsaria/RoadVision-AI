// Small geometry helpers for hazard-aware routing. Coordinates are [lat, lng].

const R = 6371000; // metres
const toRad = (d) => (d * Math.PI) / 180;

export function haversine([lat1, lng1], [lat2, lng2]) {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Distance in metres from point p to segment a-b (equirectangular, fine at city scale). */
export function pointToSegment(p, a, b) {
  const k = Math.cos(toRad(p[0]));
  const ax = a[1] * k;
  const ay = a[0];
  const bx = b[1] * k;
  const by = b[0];
  const px = p[1] * k;
  const py = p[0];
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const proj = [ay + t * dy, (ax + t * dx) / k];
  return haversine(p, proj);
}

export function distanceToPolyline(p, line) {
  if (!line.length) return Infinity;
  if (line.length === 1) return haversine(p, line[0]);
  let best = Infinity;
  for (let i = 1; i < line.length; i += 1) {
    best = Math.min(best, pointToSegment(p, line[i - 1], line[i]));
  }
  return best;
}

/** A point `metres` to the side of the a→b direction, passing through `p`. */
export function offsetPerpendicular(p, a, b, metres) {
  const k = Math.cos(toRad(p[0]));
  const dx = (b[1] - a[1]) * k;
  const dy = b[0] - a[0];
  const len = Math.hypot(dx, dy) || 1;
  const deg = metres / 111320;
  const nx = -dy / len;
  const ny = dx / len;
  return [p[0] + ny * deg, p[1] + (nx * deg) / k];
}
