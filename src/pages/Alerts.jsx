import { AlertOctagon, Clock, MapPinned } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { Async, Card, Empty, PageHeader } from '../components/ui';
import { useAsync } from '../hooks/useAsync';
import { timeAgo } from '../lib/format';
import { SLA_HOURS } from '../lib/stats';

const ICON = { overdue: Clock, critical: AlertOctagon, cluster: MapPinned };

export default function Alerts() {
  const state = useAsync(() => api.alerts());
  return (
    <>
      <PageHeader title="Alerts" subtitle="Derived from live reports: overdue against target times, new critical damage, and clusters." />
      <Card>
        <Async state={state} label="Loading alerts">
          {(alerts) => alerts.length ? (
            <ul className="alert-list">
              {alerts.map((a) => {
                const Icon = ICON[a.kind];
                return (
                  <li key={a.id} className={`alert alert-${a.kind}`}>
                    <Link to={`/reports/${a.report_ids[0]}`}>
                      <Icon size={18} aria-hidden="true" />
                      <strong>{a.title}</strong>
                      <span className="muted">{a.message}</span>
                      <span className="muted small">{a.report_ids.length > 1 ? `${a.report_ids.length} reports · ` : ''}{timeAgo(a.at)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : <Empty title="No alerts">Nothing is overdue, critical or clustered.</Empty>}
        </Async>
      </Card>
      <p className="hint">Target times: critical {SLA_HOURS.critical / 24} days, severe {SLA_HOURS.severe / 24}, moderate {SLA_HOURS.moderate / 24}, minor {SLA_HOURS.minor / 24}. Clusters are 3 or more open reports in the same ~1 km grid cell.</p>
    </>
  );
}
