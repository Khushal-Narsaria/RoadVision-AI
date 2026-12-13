// Browser-only demo backend for the static GitHub Pages build.
// Implements the same calls as api/http.js, persisting to localStorage.
// Accounts here are a demo convenience: passwords are PBKDF2-hashed, but
// everything lives in this browser and is not a security boundary.

import seed from '../../backend/app/seed_reports.json';
import { alerts as computeAlerts, summary as computeSummary } from '../lib/stats';
import { DAMAGE_TYPES, SEVERITIES, TRANSITIONS, reportCode } from '../lib/workflow';

const DB_KEY = 'rv-demo-db-v1';
const SESSION_KEY = 'rv-demo-session';
const PHOTO_PREFIX = 'rv-demo-photo-';
export const DEMO_PASSWORD = 'roadvision-demo';
const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function hashPassword(password, salt) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 100000 },
    key,
    256,
  );
  return hex(bits);
}

const newSalt = () => hex(crypto.getRandomValues(new Uint8Array(16)));

function fail(message, status) {
  const err = new Error(message);
  err.status = status;
  return err;
}

/** Status events implied by a seed record (mirrors seed_history in backend/app/seed.py). */
function seedHistory(item, created) {
  const at = (ms) => new Date(created + ms).toISOString();
  if (item.status === 'rejected') return [['rejected', at(6 * HOUR), item.reject_note || 'Not actionable']];
  if (item.status === 'reported') return [];
  const out = [['verified', at(4 * HOUR), 'Verified from photo and location']];
  if (item.status === 'verified') return out;
  out.push(['in_progress', at(20 * HOUR), `Assigned to ${item.team || 'crew'}`]);
  if (item.status === 'resolved') out.push(['resolved', at(item.resolved_after_days * DAY), 'Repair completed']);
  return out;
}

export async function buildSeed(now = Date.now()) {
  const users = [];
  for (const [i, u] of seed.users.entries()) {
    const salt = newSalt();
    users.push({ id: i + 1, key: u.key, email: u.email, name: u.name, role: u.role, salt, hash: await hashPassword(DEMO_PASSWORD, salt) });
  }
  const byKey = Object.fromEntries(users.map((u) => [u.key, u]));
  const authority = byKey.authority;
  const reports = [];
  const events = [];
  seed.reports.forEach((item, i) => {
    const id = i + 1;
    const created = now - item.days_ago * DAY;
    const createdIso = new Date(created).toISOString();
    const history = seedHistory(item, created);
    const last = history.length ? history[history.length - 1][1] : createdIso;
    reports.push({
      id,
      reporter_id: byKey[item.by].id,
      damage_type: item.type,
      severity: item.severity,
      status: item.status,
      lat: item.lat,
      lng: item.lng,
      address: item.address,
      description: item.description,
      ai_label: null,
      ai_confidence: null,
      assigned_team: item.team || null,
      has_photo: false,
      created_at: createdIso,
      updated_at: last,
      resolved_at: item.status === 'resolved' ? last : null,
    });
    events.push({ report_id: id, from_status: null, to_status: 'reported', note: 'Report submitted', actor_id: byKey[item.by].id, created_at: createdIso });
    let prev = 'reported';
    for (const [to, at, note] of history) {
      events.push({ report_id: id, from_status: prev, to_status: to, note, actor_id: authority.id, created_at: at });
      prev = to;
    }
  });
  return { users, reports, events, nextReportId: reports.length + 1, nextUserId: users.length + 1 };
}

const defaultBlobToDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

async function defaultDetect(blob) {
  const { detectInBrowser } = await import('../lib/yolo');
  const bitmap = await createImageBitmap(blob);
  try {
    return await detectInBrowser(bitmap);
  } finally {
    bitmap.close?.();
  }
}

export function createDemoApi({
  storage = window.localStorage,
  blobToDataUrl = defaultBlobToDataUrl,
  detect = defaultDetect,
  now = () => Date.now(),
} = {}) {
  let db = null;

  async function load() {
    if (db) return db;
    const raw = storage.getItem(DB_KEY);
    db = raw ? JSON.parse(raw) : await buildSeed(now());
    if (!raw) save();
    return db;
  }

  function save() {
    try {
      storage.setItem(DB_KEY, JSON.stringify(db));
    } catch {
      throw fail('Browser storage is full. Reset the demo data in Settings to free space.', 507);
    }
  }

  async function currentUser() {
    await load();
    const id = Number(storage.getItem(SESSION_KEY));
    return db.users.find((u) => u.id === id) || null;
  }

  async function requireUser() {
    const user = await currentUser();
    if (!user) throw fail('Sign in required', 401);
    return user;
  }

  const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, role: u.role });

  function toOut(r, viewer, withEvents = false) {
    const out = { ...r, code: reportCode(r.id), is_mine: Boolean(viewer && viewer.id === r.reporter_id) };
    delete out.reporter_id;
    out.photo_url = r.has_photo ? `demo:${r.id}` : null;
    if (withEvents) {
      out.events = db.events
        .filter((e) => e.report_id === r.id)
        .map((e) => ({
          from_status: e.from_status,
          to_status: e.to_status,
          note: e.note,
          actor_name: db.users.find((u) => u.id === e.actor_id)?.name || null,
          created_at: e.created_at,
        }));
    }
    return out;
  }

  const OPEN = ['reported', 'verified', 'in_progress'];

  return {
    mode: 'demo',
    hasSession: () => Boolean(storage.getItem(SESSION_KEY)),

    async login(email, password) {
      await load();
      const user = db.users.find((u) => u.email === String(email).trim().toLowerCase());
      const ok = user && (await hashPassword(password, user.salt)) === user.hash;
      if (!ok) throw fail('Email or password is incorrect', 401);
      storage.setItem(SESSION_KEY, String(user.id));
      return publicUser(user);
    },

    async register({ email, name, password, invite_code: invite }) {
      await load();
      const clean = String(email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) throw fail('Enter a valid email address', 422);
      if (!name || name.trim().length < 2) throw fail('Name must be at least 2 characters', 422);
      if (!password || password.length < 8) throw fail('Password must be at least 8 characters', 422);
      if (invite) throw fail('Authority sign-up needs the hosted API. Use the demo authority account instead.', 403);
      if (db.users.some((u) => u.email === clean)) throw fail('An account with this email already exists', 409);
      const salt = newSalt();
      const user = { id: db.nextUserId++, email: clean, name: name.trim(), role: 'citizen', salt, hash: await hashPassword(password, salt) };
      db.users.push(user);
      save();
      storage.setItem(SESSION_KEY, String(user.id));
      return publicUser(user);
    },

    async me() {
      return publicUser(await requireUser());
    },

    async logout() {
      storage.removeItem(SESSION_KEY);
    },

    async listReports({ status, severity, mine, open, limit = 200 } = {}) {
      const viewer = await currentUser();
      if (mine && !viewer) throw fail('Sign in required', 401);
      const st = status && [].concat(status);
      const sv = severity && [].concat(severity);
      return db.reports
        .filter((r) => (!st || st.includes(r.status)) && (!sv || sv.includes(r.severity)))
        .filter((r) => !open || OPEN.includes(r.status))
        .filter((r) => !mine || r.reporter_id === viewer.id)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, limit)
        .map((r) => toOut(r, viewer));
    },

    async getReport(id) {
      const viewer = await currentUser();
      const r = db.reports.find((x) => x.id === Number(id));
      if (!r) throw fail('Report not found', 404);
      return toOut(r, viewer, true);
    },

    async createReport({ photo, lat, lng, severity, damage_type: type, address = '', description = '', ai_label = null, ai_confidence = null }) {
      const user = await requireUser();
      if (!photo) throw fail('A photo is required', 422);
      if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) throw fail('Location is out of range', 422);
      if (!SEVERITIES.includes(severity)) throw fail('Choose a severity', 422);
      if (!DAMAGE_TYPES.includes(type)) throw fail('Choose a damage type', 422);
      if (description.length > 1000 || address.length > 200) throw fail('Text is too long', 422);
      const id = db.nextReportId;
      const dataUrl = await blobToDataUrl(photo);
      try {
        storage.setItem(PHOTO_PREFIX + id, dataUrl);
      } catch {
        throw fail('Browser storage is full. Reset the demo data in Settings to free space.', 507);
      }
      const at = new Date(now()).toISOString();
      const report = {
        id,
        reporter_id: user.id,
        damage_type: type,
        severity,
        status: 'reported',
        lat: Number(lat),
        lng: Number(lng),
        address: address.trim(),
        description: description.trim(),
        ai_label,
        ai_confidence,
        assigned_team: null,
        has_photo: true,
        created_at: at,
        updated_at: at,
        resolved_at: null,
      };
      db.nextReportId += 1;
      db.reports.push(report);
      db.events.push({ report_id: id, from_status: null, to_status: 'reported', note: 'Report submitted', actor_id: user.id, created_at: at });
      save();
      return toOut(report, user, true);
    },

    async updateStatus(id, { status, note = '', assigned_team: team }) {
      const user = await requireUser();
      if (user.role !== 'authority') throw fail('Authority role required', 403);
      const r = db.reports.find((x) => x.id === Number(id));
      if (!r) throw fail('Report not found', 404);
      if (!(TRANSITIONS[r.status] || []).includes(status)) throw fail(`Cannot move from ${r.status} to ${status}`, 409);
      if (status === 'in_progress' && !(team || r.assigned_team)) throw fail('Assign a crew before starting work', 422);
      const at = new Date(now()).toISOString();
      db.events.push({ report_id: r.id, from_status: r.status, to_status: status, note: note.trim(), actor_id: user.id, created_at: at });
      r.status = status;
      if (team) r.assigned_team = team.trim();
      r.resolved_at = status === 'resolved' ? at : null;
      r.updated_at = at;
      save();
      return toOut(r, user, true);
    },

    async withdraw(id) {
      const user = await requireUser();
      const r = db.reports.find((x) => x.id === Number(id));
      if (!r) throw fail('Report not found', 404);
      if (r.reporter_id !== user.id && user.role !== 'authority') throw fail('You can only withdraw your own reports', 403);
      if (r.status !== 'reported') throw fail("Only reports that are still 'reported' can be withdrawn", 409);
      db.reports = db.reports.filter((x) => x.id !== r.id);
      db.events = db.events.filter((e) => e.report_id !== r.id);
      storage.removeItem(PHOTO_PREFIX + r.id);
      save();
      return null;
    },

    async summary() {
      await load();
      return computeSummary(db.reports, new Date(now()));
    },

    async alerts() {
      const user = await requireUser();
      if (user.role !== 'authority') throw fail('Authority role required', 403);
      return computeAlerts(db.reports, new Date(now()));
    },

    async myStats() {
      const user = await requireUser();
      return computeSummary(db.reports.filter((r) => r.reporter_id === user.id), new Date(now()));
    },

    detect,

    photoUrl: (r) => (r.has_photo ? storage.getItem(PHOTO_PREFIX + r.id) : null),

    async resetDemo() {
      for (const r of (await load()).reports) storage.removeItem(PHOTO_PREFIX + r.id);
      storage.removeItem(DB_KEY);
      storage.removeItem(SESSION_KEY);
      db = null;
    },
  };
}
