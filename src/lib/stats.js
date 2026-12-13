// Port of backend/app/stats.py for the browser demo store.
// tests/fixtures/stats_parity.json keeps the two implementations in step.

const SEVERITIES = ['minor', 'moderate', 'severe', 'critical'];
const STATUSES = ['reported', 'verified', 'in_progress', 'resolved', 'rejected'];
const OPEN = ['reported', 'verified', 'in_progress'];
const RANK = Object.fromEntries(SEVERITIES.map((s, i) => [s, i]));
export const SLA_HOURS = { critical: 48, severe: 120, moderate: 336, minor: 720 };
const CLUSTER_MIN = 3;
const HOTSPOT_LIMIT = 6;
const TIMELINE_MONTHS = 6;

const round1 = (x) => Math.floor(x * 10 + 0.5) / 10;
const round5 = (x) => Math.round(x * 1e5) / 1e5;
const ts = (v) => (v instanceof Date ? v.getTime() : Date.parse(v)) / 1000;
const pad2 = (n) => String(n).padStart(2, '0');

export const cellKey = (lat, lng) => `${Math.floor(lat * 100)}:${Math.floor(lng * 100)}`;

function monthKey(sec) {
  const d = new Date(sec * 1000);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`;
}

function lastMonths(nowSec, n) {
  const d = new Date(nowSec * 1000);
  let y = d.getUTCFullYear();
  let m = d.getUTCMonth() + 1;
  const keys = [];
  for (let i = 0; i < n; i += 1) {
    keys.push(`${y}-${pad2(m)}`);
    m -= 1;
    if (m === 0) {
      y -= 1;
      m = 12;
    }
  }
  return keys.reverse();
}

function count(items, keyFn) {
  const out = new Map();
  for (const it of items) {
    const k = keyFn(it);
    out.set(k, (out.get(k) || 0) + 1);
  }
  return out;
}

export function isOverdue(r, nowSec) {
  if (!OPEN.includes(r.status)) return false;
  return (nowSec - ts(r.created_at)) / 3600 > SLA_HOURS[r.severity];
}

function groupCells(reports) {
  const cells = new Map();
  for (const r of reports) {
    const k = cellKey(r.lat, r.lng);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(r);
  }
  return cells;
}

const maxBy = (items, keyFn) =>
  items.reduce((best, it) => {
    const a = keyFn(it);
    const b = keyFn(best);
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] > b[i]) return it;
      if (a[i] < b[i]) return best;
    }
    return best;
  });

export function summary(reports, now = new Date()) {
  const nowSec = ts(now);
  const open = reports.filter((r) => OPEN.includes(r.status));
  const valid = reports.filter((r) => r.status !== 'rejected');
  const resolved = reports.filter((r) => r.status === 'resolved' && r.resolved_at);

  const hours = resolved.map((r) => (ts(r.resolved_at) - ts(r.created_at)) / 3600).sort((a, b) => a - b);
  let resolution = { count: 0, median_hours: null, mean_hours: null };
  if (hours.length) {
    const mid = Math.floor(hours.length / 2);
    const median = hours.length % 2 ? hours[mid] : (hours[mid - 1] + hours[mid]) / 2;
    resolution = {
      count: hours.length,
      median_hours: round1(median),
      mean_hours: round1(hours.reduce((a, b) => a + b, 0) / hours.length),
    };
  }

  const months = lastMonths(nowSec, TIMELINE_MONTHS);
  const repM = count(valid, (r) => monthKey(ts(r.created_at)));
  const resM = count(resolved, (r) => monthKey(ts(r.resolved_at)));
  const timeline = months.map((k) => ({ month: k, reported: repM.get(k) || 0, resolved: resM.get(k) || 0 }));

  const hotspots = [];
  for (const [key, items] of groupCells(open)) {
    const worst = maxBy(items, (r) => [RANK[r.severity], ts(r.created_at)]);
    hotspots.push({
      cell: key,
      label: worst.address || 'Unnamed location',
      lat: round5(items.reduce((a, r) => a + r.lat, 0) / items.length),
      lng: round5(items.reduce((a, r) => a + r.lng, 0) / items.length),
      open: items.length,
      critical: items.filter((r) => r.severity === 'critical').length,
    });
  }
  hotspots.sort((a, b) => b.open - a.open || b.critical - a.critical || (a.cell < b.cell ? -1 : a.cell > b.cell ? 1 : 0));

  const byType = [...count(valid, (r) => r.damage_type)].sort(
    (a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1),
  );

  return {
    totals: {
      total: reports.length,
      open: open.length,
      resolved: resolved.length,
      rejected: reports.length - valid.length,
      critical_open: open.filter((r) => r.severity === 'critical').length,
      overdue: open.filter((r) => isOverdue(r, nowSec)).length,
      resolution_rate: valid.length ? round1((100 * resolved.length) / valid.length) : 0,
    },
    by_status: Object.fromEntries(STATUSES.map((s) => [s, reports.filter((r) => r.status === s).length])),
    by_severity_open: Object.fromEntries(SEVERITIES.map((s) => [s, open.filter((r) => r.severity === s).length])),
    by_type: Object.fromEntries(byType),
    resolution,
    timeline,
    hotspots: hotspots.slice(0, HOTSPOT_LIMIT),
  };
}

export function alerts(reports, now = new Date()) {
  const nowSec = ts(now);
  const out = [];
  const open = reports.filter((r) => OPEN.includes(r.status));
  for (const r of open) {
    const ageH = (nowSec - ts(r.created_at)) / 3600;
    const where = r.address || 'Unnamed location';
    if (isOverdue(r, nowSec)) {
      out.push({
        id: `overdue-${r.id}`,
        kind: 'overdue',
        report_ids: [r.id],
        severity: r.severity,
        title: `Overdue ${r.severity} report`,
        message: `${where} has been open ${round1(ageH / 24).toFixed(1)} days (target ${Math.floor(SLA_HOURS[r.severity] / 24)} days).`,
        at: r.created_at,
      });
    } else if (r.severity === 'critical') {
      out.push({
        id: `critical-${r.id}`,
        kind: 'critical',
        report_ids: [r.id],
        severity: 'critical',
        title: 'Critical damage reported',
        message: `${where} needs action within ${SLA_HOURS.critical} hours.`,
        at: r.created_at,
      });
    }
  }
  const cells = [...groupCells(open)].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  for (const [key, items] of cells) {
    if (items.length >= CLUSTER_MIN) {
      const latest = maxBy(items, (r) => [ts(r.created_at)]);
      const worst = maxBy(items, (r) => [RANK[r.severity]]);
      out.push({
        id: `cluster-${key}`,
        kind: 'cluster',
        report_ids: items.map((r) => r.id).sort((a, b) => a - b),
        severity: worst.severity,
        title: `${items.length} open reports within about 1 km`,
        message: `Damage is clustering around ${worst.address || 'one area'}.`,
        at: latest.created_at,
      });
    }
  }
  const order = { overdue: 0, critical: 1, cluster: 2 };
  out.sort((a, b) => order[a.kind] - order[b.kind] || ts(b.at) - ts(a.at));
  return out;
}
