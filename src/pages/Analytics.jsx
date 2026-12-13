import { api } from '../api';
import { SeverityBars, TimelineChart, TypeChart } from '../components/Charts';
import { Async, Card, PageHeader, Stat } from '../components/ui';
import { useAsync } from '../hooks/useAsync';
import { formatHours } from '../lib/format';
import { STATUSES, STATUS_LABELS } from '../lib/workflow';

export default function Analytics() {
  const state = useAsync(() => api.summary());
  return (
    <>
      <PageHeader title="Analytics" subtitle="Computed from every report on record. No sample or invented figures." />
      <Async state={state} label="Loading analytics">
        {(s) => (
          <div className="bento">
            <div className="stats-row span-all">
              <Stat label="All reports" value={s.totals.total} />
              <Stat label="Resolved" value={s.totals.resolved} tone="good" />
              <Stat label="Median time to fix" value={formatHours(s.resolution.median_hours)} />
              <Stat label="Mean time to fix" value={formatHours(s.resolution.mean_hours)} />
            </div>
            <Card title="Six-month trend" className="span-2"><TimelineChart timeline={s.timeline} /></Card>
            <Card title="Status breakdown">
              <dl className="facts">
                {STATUSES.map((st) => <div key={st}><dt>{STATUS_LABELS[st]}</dt><dd className="num">{s.by_status[st]}</dd></div>)}
              </dl>
            </Card>
            <Card title="Damage types (excluding rejected)" className="span-2"><TypeChart byType={s.by_type} /></Card>
            <Card title="Open by severity"><SeverityBars counts={s.by_severity_open} /></Card>
            <Card title="Hotspots" className="span-all">
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th scope="col">Area (worst report)</th><th scope="col">Open</th><th scope="col">Critical</th><th scope="col">Centre</th></tr></thead>
                  <tbody>
                    {s.hotspots.map((h) => (
                      <tr key={h.cell}><td>{h.label}</td><td className="num">{h.open}</td><td className="num">{h.critical}</td><td className="mono muted">{h.lat}, {h.lng}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}
      </Async>
    </>
  );
}
