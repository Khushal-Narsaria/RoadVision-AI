// Hazard-aware route choice on top of the public OSRM demo router.
// OSRM gives candidate driving routes; we score each against open damage reports.

import { distanceToPolyline, offsetPerpendicular } from './geo';
import { isOpen } from './workflow';

export const OSRM_URL = 'https://router.project-osrm.org';
export const HAZARD_RADIUS_M = 40;
export const SEVERITY_WEIGHT = { minor: 1, moderate: 2, severe: 4, critical: 8 };
export const MAX_SLOWDOWN = 1.6; // never suggest a route 60% slower than the fastest

/** Which open reports lie within HAZARD_RADIUS_M of a route line. */
export function hazardsOnRoute(line, reports, radius = HAZARD_RADIUS_M) {
  return reports
    .filter((r) => isOpen(r.status))
    .map((r) => ({ report: r, distance: distanceToPolyline([r.lat, r.lng], line) }))
    .filter((h) => h.distance <= radius)
    .sort((a, b) => a.distance - b.distance);
}

export function riskScore(hazards) {
  return hazards.reduce((sum, h) => sum + SEVERITY_WEIGHT[h.report.severity], 0);
}

/**
 * Rank candidate routes: lowest hazard score first, then fastest.
 * Routes much slower than the fastest are dropped unless nothing else is left.
 */
export function rankRoutes(candidates, reports) {
  if (!candidates.length) return [];
  const fastest = Math.min(...candidates.map((c) => c.duration));
  const scored = candidates.map((c) => {
    const hazards = hazardsOnRoute(c.line, reports);
    return { ...c, hazards, risk: riskScore(hazards) };
  });
  const viable = scored.filter((c) => c.duration <= fastest * MAX_SLOWDOWN);
  const pool = viable.length ? viable : scored;
  pool.sort((a, b) => a.risk - b.risk || a.duration - b.duration);
  return pool.map((c, i) => ({ ...c, rank: i, isFastest: c.duration === fastest }));
}

function toCandidate(route, source) {
  return {
    source,
    line: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
    distance: route.distance,
    duration: route.duration,
  };
}

async function osrm(points, { alternatives = false, fetchImpl = fetch, signal } = {}) {
  const coords = points.map(([lat, lng]) => `${lng.toFixed(6)},${lat.toFixed(6)}`).join(';');
  const url = `${OSRM_URL}/route/v1/driving/${coords}?overview=full&geometries=geojson&alternatives=${alternatives ? 3 : 'false'}`;
  const res = await fetchImpl(url, { signal });
  if (!res.ok) throw new Error(`Routing service answered ${res.status}`);
  const body = await res.json();
  if (body.code !== 'Ok') throw new Error(body.message || 'No route found');
  return body.routes;
}

/** Drop near-identical candidates (same length within 1%). */
function dedupe(cands) {
  const out = [];
  for (const c of cands) {
    if (!out.some((o) => Math.abs(o.distance - c.distance) / o.distance < 0.01)) out.push(c);
  }
  return out;
}

/**
 * Fetch OSRM alternatives, plus two detours around the worst hazard on the
 * fastest route (via points offset to either side), then rank them all.
 */
export async function planSafeRoute(start, end, reports, { fetchImpl = fetch, signal } = {}) {
  const base = (await osrm([start, end], { alternatives: true, fetchImpl, signal })).map((r, i) =>
    toCandidate(r, i === 0 ? 'fastest' : 'alternative'),
  );
  const candidates = [...base];
  const worst = hazardsOnRoute(base[0].line, reports).sort(
    (a, b) => SEVERITY_WEIGHT[b.report.severity] - SEVERITY_WEIGHT[a.report.severity],
  )[0];
  if (worst) {
    const p = [worst.report.lat, worst.report.lng];
    for (const side of [1, -1]) {
      const via = offsetPerpendicular(p, start, end, side * 450);
      try {
        const [route] = await osrm([start, via, end], { fetchImpl, signal });
        if (route) candidates.push(toCandidate(route, 'detour'));
      } catch {
        // A failed detour is not fatal: we still have the base candidates.
      }
    }
  }
  return rankRoutes(dedupe(candidates), reports);
}
