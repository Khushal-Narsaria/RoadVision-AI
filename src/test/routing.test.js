import { describe, expect, it, vi } from 'vitest';
import { distanceToPolyline, haversine } from '../lib/geo';
import { hazardsOnRoute, planSafeRoute, rankRoutes } from '../lib/routing';

const line = [[13.0, 80.0], [13.0, 80.01]];
const report = (lat, lng, severity, status = 'reported') => ({ id: lat, lat, lng, severity, status });

describe('geo', () => {
  it('measures about 1.08 km per 0.01 deg longitude at 13N', () => {
    expect(haversine([13, 80], [13, 80.01])).toBeGreaterThan(1070);
    expect(haversine([13, 80], [13, 80.01])).toBeLessThan(1090);
  });
  it('measures distance to a polyline', () => {
    expect(distanceToPolyline([13.0002, 80.005], line)).toBeCloseTo(22.2, 0);
  });
});

describe('hazard-aware routing', () => {
  it('counts only open reports near the line', () => {
    const hs = hazardsOnRoute(line, [report(13.0002, 80.005, 'severe'), report(13.01, 80.005, 'critical'), report(13.0001, 80.002, 'critical', 'resolved')]);
    expect(hs).toHaveLength(1);
  });
  it('prefers the safer route unless it is far slower', () => {
    const reports = [report(13.0, 80.005, 'critical')];
    const fast = { line, duration: 100, distance: 1000 };
    const safe = { line: [[13.01, 80.0], [13.01, 80.01]], duration: 140, distance: 1300 };
    const slow = { line: [[13.02, 80.0], [13.02, 80.01]], duration: 400, distance: 4000 };
    const ranked = rankRoutes([fast, safe, slow], reports);
    expect(ranked[0].duration).toBe(140);
    expect(ranked).toHaveLength(2);
    expect(ranked[1].risk).toBe(8);
  });
  it('asks OSRM for detours around the worst hazard', async () => {
    const route = (coords, duration) => ({ geometry: { coordinates: coords.map(([a, b]) => [b, a]) }, duration, distance: duration * 10 });
    const fetchImpl = vi.fn(async (url) => {
      const detour = url.split(';').length === 3;
      return { ok: true, json: async () => ({ code: 'Ok', routes: [detour ? route([[13.01, 80], [13.01, 80.01]], 120) : route(line, 100)] }) };
    });
    const ranked = await planSafeRoute([13, 80], [13, 80.01], [report(13.0, 80.005, 'severe')], { fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(ranked[0].source).toBe('detour');
    expect(ranked[0].risk).toBe(0);
  });
});
