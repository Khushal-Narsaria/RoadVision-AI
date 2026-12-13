import { ArrowRight, PlusCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { SeverityBars, TimelineChart } from '../components/Charts';
import ReportRow from '../components/ReportRow';
import { Async, Card, Empty, PageHeader, Stat } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useAsync } from '../hooks/useAsync';
import { formatHours, timeAgo } from '../lib/format';

function CitizenOverview({ user }) {
  const state = useAsync(() => Promise.all([api.myStats(), api.summary(), api.listReports({ mine: true, limit: 5 })]));
  return (
    <>
      <PageHeader
        title={`Hello, ${user.name.split(' ')[0]}`}
        subtitle="Your reports and how the city is keeping up."
        actions={<Link className="btn btn-primary" to="/report"><PlusCircle size={18} aria-hidden="true" /> Report damage</Link>}
      />
      <Async state={state} label="Loading your overview">
        {([mine, city, recent]) => (
          <div className="bento">
            <div className="stats-row span-all">
              <Stat label="Reports you filed" value={mine.totals.total} />
              <Stat label="Still open" value={mine.totals.open} />
              <Stat label="Fixed" value={mine.totals.resolved} tone="good" />
              <Stat label="City median fix time" value={formatHours(city.resolution.median_hours)} hint={`over ${city.resolution.count} repairs`} />
            </div>
            <Card title="Your latest reports" className="span-2" action={<Link to="/my-reports" className="link-more">All <ArrowRight size={14} aria-hidden="true" /></Link>}>
              {recent.length ? (
                <ul className="report-list">{recent.map((r) => <ReportRow key={r.id} report={r} />)}</ul>
              ) : (
                <Empty title="No reports yet" to="/report" cta="Report your first pothole">Spotted damage on your commute? It takes a minute.</Empty>
              )}
            </Card>
            <Card title="Open damage in the city">
              <p className="big-num num">{city.totals.open}</p>
              <p className="muted">{city.totals.critical_open} critical · {city.totals.overdue} past target</p>
              <SeverityBars counts={city.by_severity_open} />
            </Card>
          </div>
        )}
      </Async>
    </>
  );
}

function AuthorityOverview() {
  const state = useAsync(() => Promise.all([api.summary(), api.alerts()]));
  return (
    <>
      <PageHeader title="City overview" subtitle="Live figures from every report in the system." />
      <Async state={state} label="Loading city figures">
        {([s, alerts]) => (
          <div className="bento">
            <div className="stats-row span-all">
              <Stat label="Open reports" value={s.totals.open} />
              <Stat label="Critical, open" value={s.totals.critical_open} tone="bad" />
              <Stat label="Past target time" value={s.totals.overdue} tone={s.totals.overdue ? 'warn' : undefined} />
              <Stat label="Resolution rate" value={`${s.totals.resolution_rate}%`} hint={`median fix ${formatHours(s.resolution.median_hours)}`} tone="good" />
            </div>
            <Card title="Reported vs resolved" className="span-2">
              <TimelineChart timeline={s.timeline} />
            </Card>
            <Card title="Open by severity">
              <SeverityBars counts={s.by_severity_open} />
            </Card>
            <Card title="Needs attention" className="span-2" action={<Link to="/alerts" className="link-more">All alerts <ArrowRight size={14} aria-hidden="true" /></Link>}>
              {alerts.length ? (
                <ul className="alert-list">
                  {alerts.slice(0, 4).map((a) => (
                    <li key={a.id} className={`alert alert-${a.kind}`}>
                      <Link to={`/reports/${a.report_ids[0]}`}>
                        <strong>{a.title}</strong>
                        <span className="muted">{a.message}</span>
                        <span className="muted small">{timeAgo(a.at)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty title="Nothing urgent">No overdue, critical or clustered reports.</Empty>
              )}
            </Card>
            <Card title="Hotspots (about 1 km cells)">
              <ol className="hotspots">
                {s.hotspots.slice(0, 5).map((h) => (
                  <li key={h.cell}>
                    <span>{h.label}</span>
                    <span className="num muted">{h.open} open{h.critical ? `, ${h.critical} critical` : ''}</span>
                  </li>
                ))}
              </ol>
            </Card>
          </div>
        )}
      </Async>
    </>
  );
}

export default function Overview() {
  const { user } = useAuth();
  return user.role === 'authority' ? <AuthorityOverview /> : <CitizenOverview user={user} />;
}
