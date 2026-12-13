import { describe, expect, it } from 'vitest';
import fx from '../../backend/tests/fixtures/stats_parity.json';
import { alerts, isOverdue, summary } from '../lib/stats';

describe('stats parity with backend/app/stats.py', () => {
  it('summary matches the Python output', () => {
    expect(summary(fx.reports, new Date(fx.now))).toEqual(fx.expected_summary);
  });
  it('alerts match the Python output', () => {
    expect(alerts(fx.reports, new Date(fx.now))).toEqual(fx.expected_alerts);
  });
  it('overdue respects the SLA and closed reports', () => {
    const r = { status: 'reported', severity: 'critical', created_at: '2026-01-01T00:00:00Z' };
    expect(isOverdue(r, Date.parse('2026-01-02T23:00:00Z') / 1000)).toBe(false);
    expect(isOverdue(r, Date.parse('2026-01-03T01:00:00Z') / 1000)).toBe(true);
    expect(isOverdue({ ...r, status: 'resolved' }, Date.parse('2027-01-01T00:00:00Z') / 1000)).toBe(false);
  });
  it('handles no reports', () => {
    const s = summary([], new Date('2026-01-15T00:00:00Z'));
    expect(s.totals.total).toBe(0);
    expect(s.timeline.map((m) => m.month)).toEqual(['2025-08', '2025-09', '2025-10', '2025-11', '2025-12', '2026-01']);
  });
});
