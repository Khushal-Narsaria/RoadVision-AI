import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import BaseMap, { ReportMarker } from '../components/BaseMap';
import { Async, PageHeader, SeverityBadge, StatusBadge } from '../components/ui';
import { useAsync } from '../hooks/useAsync';
import { DAMAGE_LABELS, OPEN_STATUSES, SEVERITIES, SEVERITY_LABELS } from '../lib/workflow';

export default function CityMap() {
  const state = useAsync(() => api.listReports({ limit: 500 }));
  const [showClosed, setShowClosed] = useState(false);
  const [sev, setSev] = useState(SEVERITIES);
  const [selected, setSelected] = useState(null);
  const toggle = (s) => setSev((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));

  return (
    <>
      <PageHeader title="City map" subtitle="Every report, sized and coloured by severity. Tap a marker for details." />
      <Async state={state} label="Loading reports">
        {(rows) => {
          const shown = rows.filter((r) => sev.includes(r.severity) && (showClosed || OPEN_STATUSES.includes(r.status)));
          return (
            <div className="map-layout">
              <div className="filters" role="group" aria-label="Map filters">
                {SEVERITIES.map((s) => (
                  <label key={s} className={`chip sev-${s}`}>
                    <input type="checkbox" checked={sev.includes(s)} onChange={() => toggle(s)} />
                    <span className="dot" aria-hidden="true" /> {SEVERITY_LABELS[s]}
                  </label>
                ))}
                <label className="chip">
                  <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} /> Show resolved and rejected
                </label>
                <span className="muted small" aria-live="polite">{shown.length} shown</span>
              </div>
              <BaseMap label="Map of road damage reports" className="map-lg">
                {shown.map((r) => <ReportMarker key={r.id} report={r} onSelect={setSelected} />)}
              </BaseMap>
              {selected && (
                <aside className="card map-detail" aria-live="polite">
                  <p><strong>{DAMAGE_LABELS[selected.damage_type]}</strong> <span className="mono muted">{selected.code}</span></p>
                  <p className="muted">{selected.address}</p>
                  <div className="row"><SeverityBadge severity={selected.severity} /><StatusBadge status={selected.status} /></div>
                  <Link className="btn btn-ghost btn-sm" to={`/reports/${selected.id}`}>Open report</Link>
                </aside>
              )}
            </div>
          );
        }}
      </Async>
    </>
  );
}
