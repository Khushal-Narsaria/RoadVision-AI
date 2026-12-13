import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { Async, Card, Empty, PageHeader, SeverityBadge, StatusBadge } from '../components/ui';
import { useAsync } from '../hooks/useAsync';
import { timeAgo } from '../lib/format';
import { isOverdue } from '../lib/stats';
import { DAMAGE_LABELS, STATUSES, STATUS_LABELS, priorityCompare } from '../lib/workflow';

export default function Queue() {
  const state = useAsync(() => api.listReports({ limit: 500 }));
  const [status, setStatus] = useState('open');
  const [q, setQ] = useState('');

  const filter = useMemo(() => (rows) => {
    const needle = q.trim().toLowerCase();
    return rows
      .filter((r) => (status === 'open' ? ['reported', 'verified', 'in_progress'].includes(r.status) : status === 'all' || r.status === status))
      .filter((r) => !needle || `${r.address} ${r.code} ${r.description}`.toLowerCase().includes(needle))
      .sort(priorityCompare);
  }, [status, q]);
  const [nowSec] = useState(() => Date.now() / 1000);

  return (
    <>
      <PageHeader title="Work queue" subtitle="Most severe first, then oldest. Open a report to verify, assign or close it." />
      <div className="toolbar">
        <div className="field inline">
          <label htmlFor="qstatus">Status</label>
          <select id="qstatus" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="open">All open</option>
            {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
            <option value="all">Everything</option>
          </select>
        </div>
        <div className="field inline grow">
          <label htmlFor="qsearch">Search</label>
          <input id="qsearch" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Street, code or description" />
        </div>
      </div>
      <Card>
        <Async state={state} label="Loading the queue">
          {(rows) => {
            const list = filter(rows);
            if (!list.length) return <Empty title="Queue is clear">No reports match these filters.</Empty>;
            return (
              <div className="table-wrap">
                <table className="table">
                  <caption className="sr-only">Reports in priority order</caption>
                  <thead>
                    <tr><th scope="col">Report</th><th scope="col" className="hide-sm">Location</th><th scope="col">Severity</th><th scope="col">Status</th><th scope="col">Filed</th></tr>
                  </thead>
                  <tbody>
                    {list.map((r) => (
                      <tr key={r.id}>
                        <td><Link to={`/reports/${r.id}`}>{DAMAGE_LABELS[r.damage_type]}</Link> <span className="mono muted">{r.code}</span><span className="hint block show-sm">{r.address}</span></td>
                        <td className="hide-sm">{r.address || "—"}</td>
                        <td><SeverityBadge severity={r.severity} /></td>
                        <td><StatusBadge status={r.status} />{r.assigned_team && <span className="hint block">{r.assigned_team}</span>}</td>
                        <td>{timeAgo(r.created_at)}{isOverdue(r, nowSec) && <span className="tag-overdue">Past target</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }}
        </Async>
      </Card>
    </>
  );
}
