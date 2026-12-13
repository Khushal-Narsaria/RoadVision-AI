import { useState } from 'react';
import { Marker, Polyline } from 'react-leaflet';
import L from 'leaflet';
import { api } from '../api';
import BaseMap, { ReportMarker } from '../components/BaseMap';
import { Card, PageHeader, SeverityBadge } from '../components/ui';
import { useAsync } from '../hooks/useAsync';
import { HAZARD_RADIUS_M, planSafeRoute } from '../lib/routing';
import { DAMAGE_LABELS } from '../lib/workflow';

const icon = (cls) => L.divIcon({ className: `pin ${cls}`, html: '<span></span>', iconSize: [24, 24], iconAnchor: [12, 24] });
const PLACES = [
  { name: 'Chennai Central', at: [13.0827, 80.2757] },
  { name: 'Guindy', at: [13.0067, 80.2206] },
  { name: 'T. Nagar', at: [13.0418, 80.2341] },
  { name: 'Anna Nagar', at: [13.085, 80.2101] },
  { name: 'Marina Beach', at: [13.05, 80.2824] },
];
const km = (m) => `${(m / 1000).toFixed(1)} km`;
const mins = (s) => `${Math.round(s / 60)} min`;

export default function SafeRoute() {
  const reports = useAsync(() => api.listReports({ open: true, limit: 500 }));
  const [start, setStart] = useState(null);
  const [end, setEnd] = useState(null);
  const [plan, setPlan] = useState({ status: 'idle', routes: [] });
  const [chosen, setChosen] = useState(0);

  const click = (p) => {
    if (!start || (start && end)) { setStart(p); setEnd(null); setPlan({ status: 'idle', routes: [] }); }
    else setEnd(p);
  };
  const pick = (setter) => (e) => { const p = PLACES[e.target.value]; if (p) setter(p.at); };

  async function run() {
    setPlan({ status: 'running', routes: [] });
    try {
      const routes = await planSafeRoute(start, end, reports.data || []);
      setPlan({ status: 'done', routes });
      setChosen(0);
    } catch (err) {
      setPlan({ status: 'error', message: err.message, routes: [] });
    }
  }

  const route = plan.routes[chosen];
  return (
    <>
      <PageHeader title="Safer route" subtitle={`Compares driving routes and counts open damage reports within ${HAZARD_RADIUS_M} m of each.`} />
      <div className="route-grid">
        <Card title="Plan">
          <div className="form">
            <div className="field">
              <label htmlFor="from">From</label>
              <select id="from" onChange={pick(setStart)} defaultValue="">
                <option value="" disabled>{start ? 'Point on map' : 'Choose or tap the map'}</option>
                {PLACES.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="to">To</label>
              <select id="to" onChange={pick(setEnd)} defaultValue="">
                <option value="" disabled>{end ? 'Point on map' : 'Choose or tap the map'}</option>
                {PLACES.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}
              </select>
            </div>
            <p className="hint">Or tap the map: first tap sets the start, second the end.</p>
            <button type="button" className="btn btn-primary" disabled={!start || !end || plan.status === 'running' || reports.loading} onClick={run}>
              {plan.status === 'running' ? 'Comparing routes…' : 'Find the safer route'}
            </button>
            {plan.status === 'error' && <p className="form-error" role="alert">Routing failed: {plan.message}</p>}
          </div>
          {plan.status === 'done' && (
            <ol className="route-list" aria-label="Routes, safest first">
              {plan.routes.map((r, i) => (
                <li key={i}>
                  <button type="button" className={`route-option ${i === chosen ? 'is-active' : ''}`} aria-pressed={i === chosen} onClick={() => setChosen(i)}>
                    <strong>{i === 0 ? 'Recommended' : `Option ${i + 1}`}{r.isFastest ? ' · fastest' : ''}</strong>
                    <span className="num">{km(r.distance)} · {mins(r.duration)}</span>
                    <span className={r.hazards.length ? 'warn-text' : 'ok-text'}>{r.hazards.length ? `${r.hazards.length} reported hazards on route` : 'No open reports on route'}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
          {route?.hazards.length > 0 && (
            <ul className="hazard-list">
              {route.hazards.map(({ report: h, distance }) => (
                <li key={h.id}><SeverityBadge severity={h.severity} /> {DAMAGE_LABELS[h.damage_type]}, {h.address} <span className="muted">({Math.round(distance)} m)</span></li>
              ))}
            </ul>
          )}
        </Card>
        <BaseMap label="Route map. Tap to set start and end points." onClick={click} className="map-lg"
          fit={route ? route.line : start && end ? [start, end] : undefined}>
          {(reports.data || []).map((r) => <ReportMarker key={r.id} report={r} />)}
          {plan.routes.map((r, i) => i !== chosen && <Polyline key={i} positions={r.line} pathOptions={{ className: 'route-alt' }} />)}
          {route && <Polyline positions={route.line} pathOptions={{ className: 'route-main' }} />}
          {start && <Marker position={start} icon={icon('pin-start')} />}
          {end && <Marker position={end} icon={icon('pin-end')} />}
        </BaseMap>
      </div>
      <p className="hint">Routes come from the public OSRM demo server (OpenStreetMap data, fair-use limits). Risk weights: minor 1, moderate 2, severe 4, critical 8; routes over 60% slower than the fastest are not suggested.</p>
    </>
  );
}
