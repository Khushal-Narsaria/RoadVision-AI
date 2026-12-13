import { describe, expect, it } from 'vitest';
import { canTransition, priorityCompare, reportCode, suggestSeverity } from '../lib/workflow';

describe('workflow', () => {
  it('only allows the documented transitions', () => {
    expect(canTransition('reported', 'verified')).toBe(true);
    expect(canTransition('reported', 'resolved')).toBe(false);
    expect(canTransition('resolved', 'in_progress')).toBe(true);
  });
  it('formats report codes like the API', () => {
    expect(reportCode(42)).toBe('RV-00042');
  });
  it('orders the queue by severity then age', () => {
    const a = { severity: 'minor', created_at: '2026-01-01' };
    const b = { severity: 'critical', created_at: '2026-01-05' };
    const c = { severity: 'critical', created_at: '2026-01-02' };
    expect([a, b, c].sort(priorityCompare)).toEqual([c, b, a]);
  });
  it('suggests severity from box size and type, not confidence', () => {
    const big = { box: [0, 0, 400, 300], damage_type: 'pothole', confidence: 0.3 };
    const small = { box: [0, 0, 40, 30], damage_type: 'transverse_crack', confidence: 0.99 };
    expect(suggestSeverity(big, 1000, 1000)).toBe('critical');
    expect(suggestSeverity(small, 1000, 1000)).toBe('minor');
    expect(suggestSeverity(null, 1, 1)).toBeNull();
  });
});
