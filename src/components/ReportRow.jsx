import { ChevronRight, MapPin } from 'lucide-react';
import { Link } from 'react-router-dom';
import { timeAgo } from '../lib/format';
import { DAMAGE_LABELS, reportCode } from '../lib/workflow';
import { SeverityBadge, StatusBadge } from './ui';

export default function ReportRow({ report }) {
  return (
    <li>
      <Link className="report-row" to={`/reports/${report.id}`}>
        <div className="report-row-main">
          <p className="report-row-title">
            {DAMAGE_LABELS[report.damage_type]} <span className="mono muted">{report.code || reportCode(report.id)}</span>
          </p>
          <p className="report-row-meta muted">
            <MapPin size={14} aria-hidden="true" /> {report.address || `${report.lat.toFixed(4)}, ${report.lng.toFixed(4)}`}
            <span aria-hidden="true">·</span> {timeAgo(report.created_at)}
          </p>
        </div>
        <div className="report-row-badges">
          <SeverityBadge severity={report.severity} />
          <StatusBadge status={report.status} />
        </div>
        <ChevronRight className="report-row-chev" size={18} aria-hidden="true" />
      </Link>
    </li>
  );
}
