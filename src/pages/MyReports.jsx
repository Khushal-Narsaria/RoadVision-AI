import { PlusCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import ReportRow from '../components/ReportRow';
import { Async, Card, Empty, PageHeader } from '../components/ui';
import { useAsync } from '../hooks/useAsync';

export default function MyReports() {
  const state = useAsync(() => api.listReports({ mine: true }));
  return (
    <>
      <PageHeader title="My reports" subtitle="Everything you have filed, newest first."
        actions={<Link className="btn btn-primary" to="/report"><PlusCircle size={18} aria-hidden="true" /> New report</Link>} />
      <Card>
        <Async state={state} label="Loading your reports">
          {(rows) => rows.length ? <ul className="report-list">{rows.map((r) => <ReportRow key={r.id} report={r} />)}</ul>
            : <Empty title="You have not filed any reports" to="/report" cta="Report damage" />}
        </Async>
      </Card>
    </>
  );
}
