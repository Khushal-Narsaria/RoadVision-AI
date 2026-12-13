import { beforeEach, describe, expect, it } from 'vitest';
import { createDemoApi, DEMO_PASSWORD } from '../api/demoStore';

class MemoryStorage {
  constructor() { this.m = new Map(); }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}

let storage;
let api;
const make = () => createDemoApi({ storage, blobToDataUrl: async () => 'data:image/jpeg;base64,AAAA', detect: async () => ({ detections: [] }) });

beforeEach(() => {
  storage = new MemoryStorage();
  api = make();
});

describe('demo store', () => {
  it('seeds the shared demo data and stats', async () => {
    expect(await api.listReports()).toHaveLength(24);
    const s = await api.summary();
    expect(s.totals.total).toBe(24);
    expect(s.totals.open).toBe(8);
  });

  it('rejects wrong passwords and keeps the session', async () => {
    await expect(api.login('citizen@example.com', 'nope')).rejects.toThrow(/incorrect/);
    const u = await api.login('Citizen@Example.com', DEMO_PASSWORD);
    expect(u.role).toBe('citizen');
    expect((await make().me()).email).toBe('citizen@example.com');
  });

  it('runs the full report lifecycle with role checks', async () => {
    await api.login('citizen@example.com', DEMO_PASSWORD);
    await expect(api.createReport({ lat: 13, lng: 80, severity: 'minor', damage_type: 'pothole' })).rejects.toThrow(/photo/);
    const r = await api.createReport({ photo: {}, lat: 13.05, lng: 80.25, severity: 'severe', damage_type: 'pothole', address: ' X ' });
    expect(r.code).toBe('RV-00025');
    expect(r.is_mine).toBe(true);
    expect(api.photoUrl(r)).toMatch(/^data:image/);
    await expect(api.updateStatus(r.id, { status: 'verified' })).rejects.toThrow(/Authority/);

    await api.login('authority@example.com', DEMO_PASSWORD);
    await expect(api.updateStatus(r.id, { status: 'resolved' })).rejects.toThrow(/Cannot move/);
    await api.updateStatus(r.id, { status: 'verified' });
    await expect(api.updateStatus(r.id, { status: 'in_progress' })).rejects.toThrow(/crew/);
    await api.updateStatus(r.id, { status: 'in_progress', assigned_team: 'Crew 4' });
    const done = await api.updateStatus(r.id, { status: 'resolved', note: 'Patched' });
    expect(done.events.map((e) => e.to_status)).toEqual(['reported', 'verified', 'in_progress', 'resolved']);
    expect(done.resolved_at).toBeTruthy();
    expect((await api.alerts()).length).toBeGreaterThan(0);
  });

  it('registers citizens and blocks duplicate emails and authority sign-up', async () => {
    await api.register({ email: 'new@example.com', name: 'Asha', password: 'longenough' });
    expect((await api.me()).role).toBe('citizen');
    await expect(api.register({ email: 'new@example.com', name: 'Asha', password: 'longenough' })).rejects.toThrow(/exists/);
    await expect(api.register({ email: 'x@example.com', name: 'X Y', password: 'longenough', invite_code: 'a' })).rejects.toThrow(/API/);
    await expect(api.register({ email: 'bad', name: 'X Y', password: 'longenough' })).rejects.toThrow(/valid email/);
  });

  it('lets citizens withdraw only untouched reports and resets', async () => {
    await api.login('citizen@example.com', DEMO_PASSWORD);
    const r = await api.createReport({ photo: {}, lat: 13, lng: 80, severity: 'minor', damage_type: 'other' });
    await api.withdraw(r.id);
    await expect(api.getReport(r.id)).rejects.toThrow(/not found/);
    await api.resetDemo();
    expect(api.hasSession()).toBe(false);
    expect(await api.listReports()).toHaveLength(24);
  });
});
